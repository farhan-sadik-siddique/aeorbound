-- ============================================================
-- GENERATED FILE: supabase/apply/v2_5_1_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v2_5_1_hardening.sql
-- ============================================================
-- >>> START supabase/v2_5_1_hardening.sql
-- ============================================================
-- AEORBOUND: STAGE 2.5.1 BLIND-REVEAL POST-REVEAL LOCK HARDENING
-- File: supabase/v2_5_1_hardening.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Does NOT modify supabase/royal.sql or any frozen Stage 2.0 SQL file.
--
-- Hardened tables:
--   1. public.daily_answers: replaces daily_answers_write (for all) with
--      separate insert, update, and delete policies. Updates and deletes
--      are allowed ONLY when public.partner_answered_today(prompt_date)
--      is false.
--   2. public.attunement_answers: locks subject answer updates once a
--      partner has submitted a guess for that question in
--      public.attunement_guesses.
--
-- Already locked (audited, no change required):
--   - public.weekly_reflections (update gated by not both_submitted_weekly_reflection; no delete grant)
--   - public.monthly_reviews (update gated by not both_submitted_monthly_review; no delete grant)
--   - public.accord_votes (update gated by session status = 'open'; no delete grant)
--   - public.repair_entries (select-only grant for authenticated; RPC-enforced status gate)
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. public.daily_answers: lock post-reveal updates and deletes
-- ------------------------------------------------------------
drop policy if exists "daily_answers_write" on public.daily_answers;
drop policy if exists "daily_answers_insert" on public.daily_answers;
drop policy if exists "daily_answers_update" on public.daily_answers;
drop policy if exists "daily_answers_delete" on public.daily_answers;

create policy "daily_answers_insert" on public.daily_answers
  for insert
  with check (
    author_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

create policy "daily_answers_update" on public.daily_answers
  for update
  using (
    author_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.partner_answered_today(prompt_date)
  )
  with check (
    author_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.partner_answered_today(prompt_date)
  );

create policy "daily_answers_delete" on public.daily_answers
  for delete
  using (
    author_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.partner_answered_today(prompt_date)
  );

-- ------------------------------------------------------------
-- 2. public.attunement_answers: lock updates after partner guess
-- ------------------------------------------------------------
drop policy if exists "attunement_answers_update_own" on public.attunement_answers;

create policy "attunement_answers_update_own" on public.attunement_answers
  for update
  using (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not exists (
      select 1
      from public.attunement_guesses g
      where g.couple_id = attunement_answers.couple_id
        and g.subject_id = attunement_answers.subject_id
        and g.question_id = attunement_answers.question_id
    )
  )
  with check (
    subject_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not exists (
      select 1
      from public.attunement_guesses g
      where g.couple_id = attunement_answers.couple_id
        and g.subject_id = attunement_answers.subject_id
        and g.question_id = attunement_answers.question_id
    )
  );

commit;
-- <<< END supabase/v2_5_1_hardening.sql
