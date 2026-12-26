-- ============================================================
-- ROLLBACK: supabase/v2_2_attunement.sql
-- ============================================================

begin;

drop function if exists public.attunement_partner_ready_questions();
drop function if exists public.submit_attunement_guess(uuid, text, smallint);
drop table if exists public.attunement_guesses;
drop table if exists public.attunement_answers;

commit;
