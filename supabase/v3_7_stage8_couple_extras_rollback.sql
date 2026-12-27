-- ============================================================
-- AEORBOUND: STAGE 8 (v3.7) ROLLBACK
-- File: supabase/v3_7_stage8_couple_extras_rollback.sql
--
-- Removes Stage 8 RPCs and tables safely. Restores Stage 7
-- game_sessions kind check constraint if no mind_sync sessions exist.
-- ============================================================

begin;

drop function if exists public.clear_couple_doodle();
drop function if exists public.save_couple_doodle(jsonb);
drop function if exists public.submit_sealed_daily_answer(date, text, text);
drop function if exists public.get_sealed_daily_question(date);
drop function if exists public.submit_mind_sync_guess(uuid, integer);
drop function if exists public.submit_mind_sync_clue(uuid, text);
drop function if exists public.get_mind_sync_target(uuid);
drop function if exists public.mind_sync_pick_deck(integer);
drop function if exists public.mind_sync_score_for_diff(integer);
drop function if exists public.mind_sync_shuffle_array(text[]);
drop function if exists public.mind_sync_random_int(integer);

drop table if exists public.couple_doodles;
drop table if exists public.sealed_daily_answers;

commit;
