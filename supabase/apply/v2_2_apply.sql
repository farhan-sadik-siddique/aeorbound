-- ============================================================
-- GENERATED FILE: supabase/apply/v2_2_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (3):
--   - supabase/v2_2_accord.sql
--   - supabase/v2_2_attunement.sql
--   - supabase/v2_2_horizons.sql
-- ============================================================
-- >>> START supabase/v2_2_accord.sql
-- ============================================================
-- AEORBOUND: STAGE 2.2.2 ACCORD
-- File: supabase/v2_2_accord.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.accord_sessions and public.accord_items are couple-visible.
--   - public.accord_votes is STRICTLY OWNER-ONLY on select (voter_id = auth.uid()).
--   - public.accord_results(p_session) returns my_vote, partner_voted, and matched.
--     A partner's "no" is never revealed and never distinguished from "not voted".
--   - None of these tables are added to the Realtime publication.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.accord_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  kind text not null check (kind in ('movie', 'cafe', 'date')),
  title text not null check (char_length(trim(title)) between 1 and 80),
  status text not null default 'open' check (status in ('open', 'closed')),
  chosen_item_id uuid,
  closed_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.accord_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.accord_sessions(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  normalized_label text not null,
  added_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint accord_items_unique_label unique (session_id, normalized_label)
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'accord_sessions_chosen_item_fk'
      and conrelid = 'public.accord_sessions'::regclass
  ) then
    alter table public.accord_sessions
      add constraint accord_sessions_chosen_item_fk
      foreign key (chosen_item_id) references public.accord_items(id) on delete set null;
  end if;
end $$;

create table if not exists public.accord_votes (
  item_id uuid not null references public.accord_items(id) on delete cascade,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  vote text not null check (vote in ('yes', 'no')),
  voted_at timestamptz not null default now(),
  primary key (item_id, voter_id)
);

create index if not exists idx_accord_sessions_couple_created
  on public.accord_sessions (couple_id, created_at desc);
create index if not exists idx_accord_items_session
  on public.accord_items (session_id, created_at asc);

-- ------------------------------------------------------------
-- 2. NORMALIZE ITEM LABEL TRIGGER
-- ------------------------------------------------------------
create or replace function public.accord_normalize_item_label()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.label := trim(new.label);
  new.normalized_label := lower(regexp_replace(new.label, '\s+', ' ', 'g'));
  return new;
end;
$$;

drop trigger if exists trg_accord_items_normalize on public.accord_items;
create trigger trg_accord_items_normalize
  before insert or update of label on public.accord_items
  for each row execute function public.accord_normalize_item_label();

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.accord_sessions enable row level security;
alter table public.accord_items enable row level security;
alter table public.accord_votes enable row level security;

drop policy if exists "accord_sessions_select" on public.accord_sessions;
create policy "accord_sessions_select" on public.accord_sessions
  for select using (couple_id = public.my_couple_id());

drop policy if exists "accord_sessions_insert" on public.accord_sessions;
create policy "accord_sessions_insert" on public.accord_sessions
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
    and status = 'open'
    and chosen_item_id is null
  );

drop policy if exists "accord_items_select" on public.accord_items;
create policy "accord_items_select" on public.accord_items
  for select using (
    exists (
      select 1
      from public.accord_sessions s
      where s.id = accord_items.session_id
        and s.couple_id = public.my_couple_id()
    )
  );

drop policy if exists "accord_items_insert" on public.accord_items;
create policy "accord_items_insert" on public.accord_items
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1
      from public.accord_sessions s
      where s.id = accord_items.session_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

-- Votes: each person can ONLY select, insert, or update their own rows while open.
drop policy if exists "accord_votes_select_own" on public.accord_votes;
create policy "accord_votes_select_own" on public.accord_votes
  for select using (voter_id = auth.uid());

drop policy if exists "accord_votes_insert_own" on public.accord_votes;
create policy "accord_votes_insert_own" on public.accord_votes
  for insert with check (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

drop policy if exists "accord_votes_update_own" on public.accord_votes;
create policy "accord_votes_update_own" on public.accord_votes
  for update
  using (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  )
  with check (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

-- ------------------------------------------------------------
-- 4. RPC: accord_results(p_session)
-- ------------------------------------------------------------
create or replace function public.accord_results(p_session uuid)
returns table (
  item_id uuid,
  label text,
  my_vote text,
  partner_voted boolean,
  matched boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_session_couple uuid;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select s.couple_id
    into v_session_couple
  from public.accord_sessions s
  where s.id = p_session;

  if v_session_couple is null or v_session_couple <> v_couple then
    raise exception 'Accord session not found for this couple';
  end if;

  return query
  select
    i.id as item_id,
    i.label,
    my_v.vote as my_vote,
    (partner_v.voter_id is not null) as partner_voted,
    coalesce(my_v.vote = 'yes' and partner_v.vote = 'yes', false) as matched
  from public.accord_items i
  left join public.accord_votes my_v
    on my_v.item_id = i.id
   and my_v.voter_id = v_uid
  left join lateral (
    select v.voter_id, v.vote
    from public.accord_votes v
    join public.couple_members cm
      on cm.user_id = v.voter_id
     and cm.couple_id = v_couple
    where v.item_id = i.id
      and v.voter_id <> v_uid
    limit 1
  ) partner_v on true
  where i.session_id = p_session
  order by i.created_at asc, i.id asc;
end;
$$;

-- ------------------------------------------------------------
-- 5. RPC: close_accord_session(p_session, p_chosen_item)
-- ------------------------------------------------------------
create or replace function public.close_accord_session(
  p_session uuid,
  p_chosen_item uuid default null
)
returns public.accord_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_session public.accord_sessions;
  v_yes_count int := 0;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select *
    into v_session
  from public.accord_sessions s
  where s.id = p_session
  for update;

  if v_session.id is null or v_session.couple_id <> v_couple then
    raise exception 'Accord session not found for this couple';
  end if;

  if v_session.status <> 'open' then
    raise exception 'Accord session is already closed';
  end if;

  if p_chosen_item is not null then
    select count(distinct v.voter_id)
      into v_yes_count
    from public.accord_items i
    join public.accord_votes v on v.item_id = i.id
    join public.couple_members cm
      on cm.user_id = v.voter_id
     and cm.couple_id = v_couple
    where i.id = p_chosen_item
      and i.session_id = p_session
      and v.vote = 'yes';

    if v_yes_count < 2 then
      raise exception 'Chosen item must be a mutual match';
    end if;
  end if;

  update public.accord_sessions
  set
    status = 'closed',
    chosen_item_id = p_chosen_item,
    closed_at = now()
  where id = p_session
  returning * into v_session;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.accord_sessions from public, anon, authenticated;
revoke all on table public.accord_items from public, anon, authenticated;
revoke all on table public.accord_votes from public, anon, authenticated;

grant select, insert on table public.accord_sessions to authenticated;
grant select, insert on table public.accord_items to authenticated;
grant select, insert, update on table public.accord_votes to authenticated;

revoke all on function public.accord_normalize_item_label() from public, anon, authenticated;
revoke all on function public.accord_results(uuid) from public, anon, authenticated;
revoke all on function public.close_accord_session(uuid, uuid) from public, anon, authenticated;

grant execute on function public.accord_results(uuid) to authenticated;
grant execute on function public.close_accord_session(uuid, uuid) to authenticated;

commit;
-- <<< END supabase/v2_2_accord.sql

-- >>> START supabase/v2_2_attunement.sql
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
-- <<< END supabase/v2_2_attunement.sql

-- >>> START supabase/v2_2_horizons.sql
-- ============================================================
-- AEORBOUND: STAGE 2.2.4 HORIZONS (BUCKET LIST & DREAM FUNDS)
-- File: supabase/v2_2_horizons.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Client-created UUIDs are accepted on all three tables (needed for CRDT in 2.6).
-- Soft delete via deleted_at only; no hard delete grants.
-- All three tables are fully couple-visible, so they are added to Realtime.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  position double precision not null default 0,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.dream_funds (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  target_minor bigint not null check (target_minor > 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  due_on date,
  status text not null default 'open' check (status in ('open', 'reached', 'archived')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.dream_contributions (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.dream_funds(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  amount_minor bigint not null check (amount_minor <> 0),
  contributed_by uuid not null references public.profiles(id) on delete cascade,
  contributed_on date not null,
  note text check (note is null or char_length(note) <= 140),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_bucket_items_couple_pos
  on public.bucket_items (couple_id, position asc)
  where deleted_at is null;
create index if not exists idx_dream_funds_couple_created
  on public.dream_funds (couple_id, created_at desc)
  where deleted_at is null;
create index if not exists idx_dream_contributions_fund_date
  on public.dream_contributions (fund_id, contributed_on desc)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 2. TRIGGERS (updated_at + cross-couple fund guard)
-- ------------------------------------------------------------
create or replace function public.horizons_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_bucket_items_updated_at on public.bucket_items;
create trigger trg_bucket_items_updated_at
  before update on public.bucket_items
  for each row execute function public.horizons_touch_updated_at();

drop trigger if exists trg_dream_funds_updated_at on public.dream_funds;
create trigger trg_dream_funds_updated_at
  before update on public.dream_funds
  for each row execute function public.horizons_touch_updated_at();

create or replace function public.horizons_check_contribution_couple()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_fund_couple uuid;
begin
  select f.couple_id
    into v_fund_couple
  from public.dream_funds f
  where f.id = new.fund_id;

  if v_fund_couple is null or v_fund_couple <> new.couple_id then
    raise exception 'Contribution couple_id must match the target fund';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_dream_contributions_couple on public.dream_contributions;
create trigger trg_dream_contributions_couple
  before insert or update of fund_id, couple_id on public.dream_contributions
  for each row execute function public.horizons_check_contribution_couple();

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY (couple-visible, soft delete only)
-- ------------------------------------------------------------
alter table public.bucket_items enable row level security;
alter table public.dream_funds enable row level security;
alter table public.dream_contributions enable row level security;

drop policy if exists "bucket_items_select" on public.bucket_items;
create policy "bucket_items_select" on public.bucket_items
  for select using (couple_id = public.my_couple_id());

drop policy if exists "bucket_items_insert" on public.bucket_items;
create policy "bucket_items_insert" on public.bucket_items
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

drop policy if exists "bucket_items_update" on public.bucket_items;
create policy "bucket_items_update" on public.bucket_items
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

drop policy if exists "dream_funds_select" on public.dream_funds;
create policy "dream_funds_select" on public.dream_funds
  for select using (couple_id = public.my_couple_id());

drop policy if exists "dream_funds_insert" on public.dream_funds;
create policy "dream_funds_insert" on public.dream_funds
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

drop policy if exists "dream_funds_update" on public.dream_funds;
create policy "dream_funds_update" on public.dream_funds
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

drop policy if exists "dream_contributions_select" on public.dream_contributions;
create policy "dream_contributions_select" on public.dream_contributions
  for select using (couple_id = public.my_couple_id());

drop policy if exists "dream_contributions_insert" on public.dream_contributions;
create policy "dream_contributions_insert" on public.dream_contributions
  for insert with check (
    couple_id = public.my_couple_id()
    and contributed_by = auth.uid()
    and exists (
      select 1
      from public.dream_funds f
      where f.id = dream_contributions.fund_id
        and f.couple_id = public.my_couple_id()
    )
  );

drop policy if exists "dream_contributions_update" on public.dream_contributions;
create policy "dream_contributions_update" on public.dream_contributions
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- ------------------------------------------------------------
-- 4. EXPLICIT GRANTS (no delete grants: soft delete via deleted_at)
-- ------------------------------------------------------------
revoke all on table public.bucket_items from public, anon, authenticated;
revoke all on table public.dream_funds from public, anon, authenticated;
revoke all on table public.dream_contributions from public, anon, authenticated;

grant select, insert, update on table public.bucket_items to authenticated;
grant select, insert, update on table public.dream_funds to authenticated;
grant select, insert, update on table public.dream_contributions to authenticated;

revoke all on function public.horizons_touch_updated_at() from public, anon, authenticated;
revoke all on function public.horizons_check_contribution_couple() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 5. REALTIME PUBLICATION (all rows are couple-visible)
-- ------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'bucket_items',
    'dream_funds',
    'dream_contributions'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

commit;
-- <<< END supabase/v2_2_horizons.sql
