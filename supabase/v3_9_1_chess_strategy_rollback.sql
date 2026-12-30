-- ============================================================
-- AEORBOUND: v3.9.1 CHESS & STRATEGY GAMES ROLLBACK
-- File: supabase/v3_9_1_chess_strategy_rollback.sql
-- Reverts v3_9_1_chess_strategy.sql cleanly if needed on aeorbound-dev.
-- ============================================================

begin;

drop function if exists public.commit_chess_move(uuid, uuid, integer, text, text, text, text, text, boolean, text, text, uuid, text);
drop function if exists public.resign_chess_game(uuid);
drop function if exists public.place_quarto_piece(uuid, integer, integer);
drop function if exists public.select_quarto_piece(uuid, integer);
drop function if exists public.place_reversi_disc(uuid, integer, integer);
drop function if exists public.play_mancala_pit(uuid, integer);

drop function if exists public.quarto_check_win(jsonb);
drop function if exists public.reversi_has_legal_move(jsonb, text, text);
drop function if exists public.reversi_flips_for_move(jsonb, integer, integer, text, text);

-- Restore v3.9 7-game kind constraint (only succeeds if no v3.9.1 game rows exist).
alter table public.game_sessions
  drop constraint if exists game_sessions_kind_check;

alter table public.game_sessions
  add constraint game_sessions_kind_check check (
    kind in (
      'buried_treasure',
      'ransom_ludo',
      'our_little_empire',
      'mind_sync',
      'word_race',
      'dots_boxes',
      'four_in_a_row'
    )
  );

commit;
