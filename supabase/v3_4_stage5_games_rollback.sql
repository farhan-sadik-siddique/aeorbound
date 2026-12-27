-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 5 (v3.4) GAMES HUB
-- File: supabase/v3_4_stage5_games_rollback.sql
--
-- Reverts game tables, RPCs, and guarded realtime.messages
-- private Broadcast policies for games-*. Leaves Stage 1
-- public.coupons untouched.
-- ============================================================

begin;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "games_broadcast_select" on realtime.messages';
    execute 'drop policy if exists "games_broadcast_insert" on realtime.messages';
  end if;
end $$;

drop function if exists public.claim_game_reward(uuid);
drop function if exists public.cancel_game_session(uuid);
drop function if exists public.get_my_buried_treasure_board(uuid);
drop function if exists public.submit_buried_treasure_dig(uuid, integer, integer);
drop function if exists public.lock_buried_treasure_board(uuid, jsonb, text);
drop function if exists public.create_game_session(text, text, text);

drop table if exists public.game_secrets;
drop table if exists public.game_moves;
drop table if exists public.game_sessions;

commit;
