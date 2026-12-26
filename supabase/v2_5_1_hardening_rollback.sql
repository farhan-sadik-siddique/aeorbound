-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.5.1 BLIND-REVEAL HARDENING
-- File: supabase/v2_5_1_hardening_rollback.sql
--
-- Restores the prior policies on daily_answers and attunement_answers.
-- ============================================================

begin;

drop policy if exists "daily_answers_insert" on public.daily_answers;
drop policy if exists "daily_answers_update" on public.daily_answers;
drop policy if exists "daily_answers_delete" on public.daily_answers;
drop policy if exists "daily_answers_write" on public.daily_answers;

create policy "daily_answers_write" on public.daily_answers
  for all
  using (author_id = auth.uid() and couple_id = public.my_couple_id())
  with check (author_id = auth.uid() and couple_id = public.my_couple_id());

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

commit;
