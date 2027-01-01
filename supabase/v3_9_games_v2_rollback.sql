-- ============================================================
-- AEORBOUND: v3.9 GAMES V2 ROLLBACK
-- File: supabase/v3_9_games_v2_rollback.sql
-- Reverts v3_9_games_v2.sql cleanly if needed on aeorbound-dev.
-- ============================================================

begin;

drop function if exists public.draw_spicy_deck_card(text, text);
drop function if exists public.get_spicy_deck_state();
drop function if exists public.set_spicy_deck_consent(boolean);
drop function if exists public.drop_four_in_a_row_disc(uuid, integer);
drop function if exists public.place_dots_boxes_edge(uuid, text, integer, integer);
drop function if exists public.submit_word_race_guess(uuid, text);

drop table if exists public.spicy_deck_sessions;
drop function if exists public.couple_has_mutual_spicy_consent(uuid);
drop table if exists public.couple_spicy_deck_consent;

drop function if exists public.four_in_a_row_check_win(jsonb, text);
drop function if exists public.word_race_eval_guess(text, text);
drop function if exists public.word_race_pick_word();

-- Restore v3.7 4-game kind constraint (only succeeds if no v3.9 game rows exist).
alter table public.game_sessions
  drop constraint if exists game_sessions_kind_check;

alter table public.game_sessions
  add constraint game_sessions_kind_check check (
    kind in ('buried_treasure', 'ransom_ludo', 'our_little_empire', 'mind_sync')
  );

commit;
