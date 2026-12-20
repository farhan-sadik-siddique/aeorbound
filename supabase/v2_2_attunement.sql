-- ============================================================
-- AEORBOUND: STAGE 2.2.3 ATTUNEMENT
-- File: supabase/v2_2_attunement.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.attunement_answers is STRICTLY SUBJECT-ONLY on select/insert/update.
--   - public.attunement_guesses is couple-visible on select, insert ONLY via RPC.
--   - submit_attunement_guess checks same couple and not self, checks the subject
--     has answered, computes correctness, records the guess, and returns
--     {correct, answer_option, round}.
--   - attunement_partner_ready_questions returns ONLY question_id strings (never
--     answer_option) so the guesser knows which questions can be guessed.
--   - Neither table is added to the Realtime publication.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.attunement_answers (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  subject_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null check (char_length(trim(question_id)) between 1 and 64),
  answer_option smallint not null check (answer_option between 0 and 3),
  answered_at timestamptz not null default now(),
  constraint attunement_answers_unique unique (subject_id, question_id)
);

create table if not exists public.attunement_guesses (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  guesser_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null check (char_length(trim(question_id)) between 1 and 64),
  round int not null check (round >= 1),
  guess_option smallint not null check (guess_option between 0 and 3),
  correct boolean not null,
  guessed_at timestamptz not null default now(),
  constraint attunement_guesses_unique unique (guesser_id, subject_id, question_id, round),
  constraint attunement_guesses_not_self check (guesser_id <> subject_id)
);

create index if not exists idx_attunement_answers_couple_subject
  on public.attunement_answers (couple_id, subject_id);
create index if not exists idx_attunement_guesses_couple_guesser
  on public.attunement_guesses (couple_id, guesser_id, guessed_at desc);

-- ------------------------------------------------------------
-- 2. ROW-LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.attunement_answers enable row level security;
alter table public.attunement_guesses enable row level security;

drop policy if exists "attunement_answers_select_own" on public.attunement_answers;
create policy "attunement_answers_select_own" on public.attunement_answers
  for select using (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "attunement_answers_insert_own" on public.attunement_answers;
create policy "attunement_answers_insert_own" on public.attunement_answers
  for insert with check (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "attunement_answers_update_own" on public.attunement_answers;
create policy "attunement_answers_update_own" on public.attunement_answers
  for update
  using (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
  )
  with check (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "attunement_guesses_select_couple" on public.attunement_guesses;
create policy "attunement_guesses_select_couple" on public.attunement_guesses
  for select using (couple_id = public.my_couple_id());

-- ------------------------------------------------------------
-- 3. RPC: submit_attunement_guess(p_subject, p_question, p_guess)
-- ------------------------------------------------------------
create or replace function public.submit_attunement_guess(
  p_subject uuid,
  p_question text,
  p_guess smallint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_question text := trim(coalesce(p_question, ''));
  v_answer smallint;
  v_correct boolean;
  v_next_round int;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if p_subject is null or p_subject = v_uid then
    raise exception 'You cannot guess your own answer';
  end if;

  if not public.is_same_couple(p_subject) then
    raise exception 'Subject is not in your couple';
  end if;

  if char_length(v_question) = 0 or char_length(v_question) > 64 then
    raise exception 'Invalid question id';
  end if;

  if p_guess is null or p_guess < 0 or p_guess > 3 then
    raise exception 'Guess option must be between 0 and 3';
  end if;

  select a.answer_option
    into v_answer
  from public.attunement_answers a
  where a.subject_id = p_subject
    and a.couple_id = v_couple
    and a.question_id = v_question;

  if v_answer is null then
    raise exception 'Your partner has not answered this question yet';
  end if;

  select coalesce(max(g.round), 0) + 1
    into v_next_round
  from public.attunement_guesses g
  where g.guesser_id = v_uid
    and g.subject_id = p_subject
    and g.question_id = v_question;

  v_correct := (p_guess = v_answer);

  insert into public.attunement_guesses (
    couple_id,
    guesser_id,
    subject_id,
    question_id,
    round,
    guess_option,
    correct
  )
  values (
    v_couple,
    v_uid,
    p_subject,
    v_question,
    v_next_round,
    p_guess,
    v_correct
  );

  return jsonb_build_object(
    'correct', v_correct,
    'answer_option', v_answer,
    'round', v_next_round
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. RPC: attunement_partner_ready_questions()
--    Returns ONLY question_ids answered by the partner (never answer_option).
-- ------------------------------------------------------------
create or replace function public.attunement_partner_ready_questions()
returns table (question_id text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
begin
  if v_uid is null or v_couple is null then
    return;
  end if;

  return query
  select a.question_id
  from public.attunement_answers a
  where a.couple_id = v_couple
    and a.subject_id <> v_uid
  order by a.question_id asc;
end;
$$;

-- ------------------------------------------------------------
-- 5. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.attunement_answers from public, anon, authenticated;
revoke all on table public.attunement_guesses from public, anon, authenticated;

grant select, insert, update on table public.attunement_answers to authenticated;
grant select on table public.attunement_guesses to authenticated;

revoke all on function public.submit_attunement_guess(uuid, text, smallint) from public, anon, authenticated;
revoke all on function public.attunement_partner_ready_questions() from public, anon, authenticated;

grant execute on function public.submit_attunement_guess(uuid, text, smallint) to authenticated;
grant execute on function public.attunement_partner_ready_questions() to authenticated;

commit;
