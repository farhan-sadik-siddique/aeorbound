-- ============================================================
-- GENERATED FILE: supabase/apply/v3_9_1_chess_strategy_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_9_1_chess_strategy.sql
-- ============================================================
-- >>> START supabase/v3_9_1_chess_strategy.sql
-- ============================================================
-- AEORBOUND: v3.2b (v3.9.1) STRATEGY GAMES & EDGE-VALIDATED CHESS
--   1. Mancala (2x6 pits + 2 stores, free turn, opposite capture, sweep)
--   2. Reversi (8x8 board, 8-direction flank flip, forced pass)
--   3. Quarto (4x4 board, 16 pieces with 4 binary traits, two-step turn)
--   4. Chess (FEN state, optimistic ply lock via service_role RPC, resign)
-- File: supabase/v3_9_1_chess_strategy.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Security rules:
--   - Direct client writes to game_sessions and game_moves remain revoked.
--   - Strategy moves run strictly via SECURITY DEFINER RPCs with pinned
--     search_path = public, pg_temp verifying auth.uid() and couple membership.
--   - Chess moves commit strictly through commit_chess_move(), revoked from
--     public/anon/authenticated and granted exclusively to service_role for
--     the chess-move Edge Function with optimistic ply concurrency control.
--   - anon has ZERO privileges on every table and function.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. INTERNAL HELPERS (zero client EXECUTE privileges)
-- ------------------------------------------------------------

create or replace function public.reversi_flips_for_move(
  p_board jsonb,
  p_row integer,
  p_col integer,
  p_player text,
  p_opp text
)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_dirs integer[][] := array[
    array[-1, -1], array[-1, 0], array[-1, 1],
    array[0, -1],                array[0, 1],
    array[1, -1],  array[1, 0],  array[1, 1]
  ];
  v_i integer;
  v_dr integer;
  v_dc integer;
  v_nr integer;
  v_nc integer;
  v_val text;
  v_line jsonb;
  v_flips jsonb := '[]'::jsonb;
begin
  if p_row < 0 or p_row > 7 or p_col < 0 or p_col > 7 then
    return '[]'::jsonb;
  end if;

  if jsonb_typeof((p_board->p_row)->p_col) <> 'null' then
    return '[]'::jsonb;
  end if;

  for v_i in 1..8 loop
    v_dr := v_dirs[v_i][1];
    v_dc := v_dirs[v_i][2];
    v_nr := p_row + v_dr;
    v_nc := p_col + v_dc;
    v_line := '[]'::jsonb;

    while v_nr >= 0 and v_nr <= 7 and v_nc >= 0 and v_nc <= 7 loop
      v_val := (p_board->v_nr)->>v_nc;
      if v_val = p_opp then
        v_line := v_line || jsonb_build_array(jsonb_build_array(v_nr, v_nc));
        v_nr := v_nr + v_dr;
        v_nc := v_nc + v_dc;
      elsif v_val = p_player then
        if jsonb_array_length(v_line) > 0 then
          v_flips := v_flips || v_line;
        end if;
        exit;
      else
        exit;
      end if;
    end loop;
  end loop;

  return v_flips;
end;
$$;

create or replace function public.reversi_has_legal_move(
  p_board jsonb,
  p_player text,
  p_opp text
)
returns boolean
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_r integer;
  v_c integer;
begin
  for v_r in 0..7 loop
    for v_c in 0..7 loop
      if jsonb_typeof((p_board->v_r)->v_c) = 'null' then
        if jsonb_array_length(public.reversi_flips_for_move(p_board, v_r, v_c, p_player, p_opp)) > 0 then
          return true;
        end if;
      end if;
    end loop;
  end loop;
  return false;
end;
$$;

create or replace function public.quarto_check_win(p_board jsonb)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_lines integer[][][] := array[
    -- Rows
    array[array[0,0], array[0,1], array[0,2], array[0,3]],
    array[array[1,0], array[1,1], array[1,2], array[1,3]],
    array[array[2,0], array[2,1], array[2,2], array[2,3]],
    array[array[3,0], array[3,1], array[3,2], array[3,3]],
    -- Columns
    array[array[0,0], array[1,0], array[2,0], array[3,0]],
    array[array[0,1], array[1,1], array[2,1], array[3,1]],
    array[array[0,2], array[1,2], array[2,2], array[3,2]],
    array[array[0,3], array[1,3], array[2,3], array[3,3]],
    -- Diagonals
    array[array[0,0], array[1,1], array[2,2], array[3,3]],
    array[array[0,3], array[1,2], array[2,1], array[3,0]]
  ];
  v_l integer;
  v_a text;
  v_b text;
  v_c text;
  v_d text;
  v_ia integer;
  v_ib integer;
  v_ic integer;
  v_id integer;
begin
  for v_l in 1..10 loop
    v_a := (p_board->v_lines[v_l][1][1])->>v_lines[v_l][1][2];
    v_b := (p_board->v_lines[v_l][2][1])->>v_lines[v_l][2][2];
    v_c := (p_board->v_lines[v_l][3][1])->>v_lines[v_l][3][2];
    v_d := (p_board->v_lines[v_l][4][1])->>v_lines[v_l][4][2];

    if v_a is null or v_b is null or v_c is null or v_d is null then
      continue;
    end if;

    v_ia := v_a::integer;
    v_ib := v_b::integer;
    v_ic := v_c::integer;
    v_id := v_d::integer;

    if ((v_ia & v_ib & v_ic & v_id) <> 0)
      or (((~v_ia & ~v_ib & ~v_ic & ~v_id) & 15) <> 0)
    then
      return jsonb_build_array(
        jsonb_build_array(v_lines[v_l][1][1], v_lines[v_l][1][2]),
        jsonb_build_array(v_lines[v_l][2][1], v_lines[v_l][2][2]),
        jsonb_build_array(v_lines[v_l][3][1], v_lines[v_l][3][2]),
        jsonb_build_array(v_lines[v_l][4][1], v_lines[v_l][4][2])
      );
    end if;
  end loop;

  return null;
end;
$$;

-- ------------------------------------------------------------
-- 2. EXTEND game_sessions.kind & create_game_session
-- ------------------------------------------------------------
do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'game_sessions'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%kind%'
      and pg_get_constraintdef(c.oid) ilike '%buried_treasure%'
  loop
    execute format('alter table public.game_sessions drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.game_sessions
    add constraint game_sessions_kind_check check (
      kind in (
        'buried_treasure',
        'ransom_ludo',
        'our_little_empire',
        'mind_sync',
        'word_race',
        'dots_boxes',
        'four_in_a_row',
        'mancala',
        'reversi',
        'quarto',
        'chess'
      )
    );
end $$;

create or replace function public.create_game_session(
  p_kind text,
  p_reward_title text default null,
  p_reward_description text default null
)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_partner_id uuid;
  v_member_count integer;
  v_title text;
  v_desc text;
  v_session public.game_sessions;
  v_match_deck text[];
  v_surprise_deck text[];
  v_ms_deck text[];
  v_ms_target integer;
  v_wr_word text;
  v_empty_row jsonb;
  v_fia_board jsonb;
  v_rev_empty jsonb;
  v_rev_board jsonb;
  v_q_empty jsonb;
  v_q_board jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before starting a game';
  end if;

  if p_kind is null or p_kind not in (
    'buried_treasure',
    'ransom_ludo',
    'our_little_empire',
    'mind_sync',
    'word_race',
    'dots_boxes',
    'four_in_a_row',
    'mancala',
    'reversi',
    'quarto',
    'chess'
  ) then
    raise exception 'Game kind is not yet available';
  end if;

  select count(*) into v_member_count
  from public.couple_members
  where couple_id = v_couple_id;

  if v_member_count <> 2 then
    raise exception 'A paired couple of two is required to play';
  end if;

  select user_id into v_partner_id
  from public.couple_members
  where couple_id = v_couple_id
    and user_id <> v_uid
  limit 1;

  if v_partner_id is null then
    raise exception 'Partner not found in couple';
  end if;

  v_title := nullif(btrim(coalesce(p_reward_title, '')), '');
  if v_title is not null and char_length(v_title) > 80 then
    raise exception 'Reward title must be 80 characters or fewer';
  end if;

  if v_title is null then
    v_desc := null;
  else
    v_desc := nullif(btrim(coalesce(p_reward_description, '')), '');
    if v_desc is not null and char_length(v_desc) > 240 then
      raise exception 'Reward description must be 240 characters or fewer';
    end if;
  end if;

  if p_kind = 'buried_treasure' then
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description
    ) values (
      v_couple_id, 'buried_treasure', 'setup', v_uid, v_uid, v_partner_id,
      null, null, 0,
      jsonb_build_object('grid_size', 6, 'spots_per_player', 3),
      jsonb_build_object(
        'locked_players', '[]'::jsonb,
        'found_counts', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'revealed_boards', null
      ),
      v_title, v_desc
    )
    returning * into v_session;
  elsif p_kind = 'ransom_ludo' then
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'ransom_ludo', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object(
        'track_length', 28,
        'home_length', 4,
        'tokens_per_player', 3,
        'safe_squares', jsonb_build_array(4, 11, 18, 25),
        'start_squares', jsonb_build_object(v_uid::text, 4, v_partner_id::text, 18)
      ),
      jsonb_build_object(
        'phase', 'awaiting_roll',
        'tokens', jsonb_build_object(
          v_uid::text, jsonb_build_array(-1, -1, -1),
          v_partner_id::text, jsonb_build_array(-1, -1, -1)
        ),
        'pending_die', null,
        'legal_tokens', '[]'::jsonb,
        'consecutive_sixes', 0,
        'pending_ransom', null,
        'held_ransoms', '{}'::jsonb,
        'ransom_log', '[]'::jsonb,
        'last_roll', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  elsif p_kind = 'our_little_empire' then
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'our_little_empire', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object(
        'board_size', 16,
        'starting_cash', 600,
        'start_bonus', 200,
        'rest_bonus', 40,
        'target_net_worth', 1600,
        'turn_cap', 32,
        'max_level', 3
      ),
      jsonb_build_object(
        'phase', 'awaiting_roll',
        'positions', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'cash', jsonb_build_object(v_uid::text, 600, v_partner_id::text, 600),
        'net_worth', jsonb_build_object(v_uid::text, 600, v_partner_id::text, 600),
        'properties', '{}'::jsonb,
        'turns_taken', 0,
        'pending_tile', null,
        'pending_action', null,
        'last_roll', null,
        'last_card', null,
        'win_reason', null,
        'log', '[]'::jsonb
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;

    v_match_deck := public.empire_shuffle_array(array['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
    v_surprise_deck := public.empire_shuffle_array(array['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']);

    insert into public.game_secrets (session_id, couple_id, owner_id, secret_kind, secret_data)
    values
      (
        v_session.id, v_couple_id, v_uid, 'empire_match_deck',
        jsonb_build_object('deck', to_jsonb(v_match_deck), 'index', 0, 'reshuffles', 0)
      ),
      (
        v_session.id, v_couple_id, v_uid, 'empire_surprise_deck',
        jsonb_build_object('deck', to_jsonb(v_surprise_deck), 'index', 0, 'reshuffles', 0)
      );
  elsif p_kind = 'mind_sync' then
    v_ms_deck := public.mind_sync_pick_deck(5);
    v_ms_target := public.mind_sync_random_int(101);

    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'mind_sync', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('total_rounds', 5, 'max_value', 100),
      jsonb_build_object(
        'phase', 'awaiting_clue',
        'round', 1,
        'total_rounds', 5,
        'deck', to_jsonb(v_ms_deck),
        'card_id', v_ms_deck[1],
        'clue_giver_id', v_uid::text,
        'guesser_id', v_partner_id::text,
        'clue', null,
        'scores', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'bullseyes', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'total_diff', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'team_score', 0,
        'last_reveal', null,
        'rounds', '[]'::jsonb
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;

    insert into public.game_secrets (session_id, couple_id, owner_id, secret_kind, secret_data)
    values (
      v_session.id,
      v_couple_id,
      v_uid,
      'mind_sync_round_1',
      jsonb_build_object('target', v_ms_target)
    );
  elsif p_kind = 'word_race' then
    v_wr_word := public.word_race_pick_word();

    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'word_race', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('word_length', 5, 'max_guesses', 6),
      jsonb_build_object(
        'phase', 'playing',
        'word_length', 5,
        'max_guesses', 6,
        'guesses', '[]'::jsonb,
        'revealed_word', null,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;

    insert into public.game_secrets (session_id, couple_id, owner_id, secret_kind, secret_data)
    values (
      v_session.id,
      v_couple_id,
      v_uid,
      'word_race_target',
      jsonb_build_object('word', v_wr_word)
    );
  elsif p_kind = 'dots_boxes' then
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'dots_boxes', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('rows', 4, 'cols', 4),
      jsonb_build_object(
        'rows', 4,
        'cols', 4,
        'h_edges', '{}'::jsonb,
        'v_edges', '{}'::jsonb,
        'boxes', '{}'::jsonb,
        'scores', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'last_edge', null,
        'last_closed_boxes', '[]'::jsonb,
        'bonus_turn', false,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  elsif p_kind = 'four_in_a_row' then
    v_empty_row := jsonb_build_array(null, null, null, null, null, null, null);
    v_fia_board := jsonb_build_array(
      v_empty_row, v_empty_row, v_empty_row, v_empty_row, v_empty_row, v_empty_row
    );

    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'four_in_a_row', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('rows', 6, 'cols', 7),
      jsonb_build_object(
        'rows', 6,
        'cols', 7,
        'board', v_fia_board,
        'last_move', null,
        'winning_cells', null,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  elsif p_kind = 'mancala' then
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'mancala', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('pits_per_side', 6, 'seeds_per_pit', 4),
      jsonb_build_object(
        'pits', jsonb_build_array(4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0),
        'last_pit', null,
        'last_landed', null,
        'free_turn', false,
        'captured', 0,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  elsif p_kind = 'reversi' then
    v_rev_empty := jsonb_build_array(null, null, null, null, null, null, null, null);
    v_rev_board := jsonb_build_array(
      v_rev_empty,
      v_rev_empty,
      v_rev_empty,
      jsonb_build_array(null, null, null, v_partner_id::text, v_uid::text, null, null, null),
      jsonb_build_array(null, null, null, v_uid::text, v_partner_id::text, null, null, null),
      v_rev_empty,
      v_rev_empty,
      v_rev_empty
    );

    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'reversi', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('rows', 8, 'cols', 8),
      jsonb_build_object(
        'board', v_rev_board,
        'scores', jsonb_build_object(v_uid::text, 2, v_partner_id::text, 2),
        'last_move', null,
        'last_flips', '[]'::jsonb,
        'passed_player_id', null,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  elsif p_kind = 'quarto' then
    v_q_empty := jsonb_build_array(null, null, null, null);
    v_q_board := jsonb_build_array(v_q_empty, v_q_empty, v_q_empty, v_q_empty);

    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'quarto', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('rows', 4, 'cols', 4, 'pieces', 16),
      jsonb_build_object(
        'phase', 'select_piece',
        'board', v_q_board,
        'available_pieces', jsonb_build_array(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15),
        'pending_piece', null,
        'last_move', null,
        'winning_cells', null,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  else
    -- chess: player_a plays White, player_b plays Black
    insert into public.game_sessions (
      couple_id, kind, status, created_by, player_a, player_b,
      current_turn_user_id, winner_id, turn_number, config, public_state,
      reward_title, reward_description, started_at
    ) values (
      v_couple_id, 'chess', 'active', v_uid, v_uid, v_partner_id,
      v_uid, null, 0,
      jsonb_build_object('variant', 'standard'),
      jsonb_build_object(
        'fen', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        'ply', 0,
        'white_user_id', v_uid::text,
        'black_user_id', v_partner_id::text,
        'history', '[]'::jsonb,
        'in_check', false,
        'status', 'playing',
        'result', null,
        'last_move', null,
        'outcome', null
      ),
      v_title, v_desc, now()
    )
    returning * into v_session;
  end if;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 3. MANCALA RPC
-- ------------------------------------------------------------

create or replace function public.play_mancala_pit(
  p_session_id uuid,
  p_pit integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_state jsonb;
  v_pits integer[] := array[]::integer[];
  v_i integer;
  v_is_a boolean;
  v_my_store integer;
  v_opp_store integer;
  v_seeds integer;
  v_idx integer;
  v_opp_pit integer;
  v_captured integer := 0;
  v_free_turn boolean := false;
  v_sum_a integer := 0;
  v_sum_b integer := 0;
  v_partner_id uuid;
  v_next_turn integer;
  v_winner uuid;
  v_outcome text;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before playing';
  end if;

  if p_pit is null or p_pit < 0 or p_pit > 12 or p_pit = 6 then
    raise exception 'Invalid pit index';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'mancala'
  for update;

  if not found then
    raise exception 'Mancala session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_is_a := (v_session.player_a = v_uid);
  if v_is_a and (p_pit < 0 or p_pit > 5) then
    raise exception 'You can only sow from your own pits (0..5)';
  end if;
  if (not v_is_a) and (p_pit < 7 or p_pit > 12) then
    raise exception 'You can only sow from your own pits (7..12)';
  end if;

  v_my_store := case when v_is_a then 6 else 13 end;
  v_opp_store := case when v_is_a then 13 else 6 end;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  for v_i in 0..13 loop
    v_pits := array_append(v_pits, coalesce((v_state->'pits'->>v_i)::integer, 0));
  end loop;

  v_seeds := v_pits[p_pit + 1];
  if v_seeds <= 0 then
    raise exception 'Selected pit is empty';
  end if;

  v_pits[p_pit + 1] := 0;
  v_idx := p_pit;

  while v_seeds > 0 loop
    v_idx := (v_idx + 1) % 14;
    if v_idx = v_opp_store then
      continue;
    end if;
    v_pits[v_idx + 1] := v_pits[v_idx + 1] + 1;
    v_seeds := v_seeds - 1;
  end loop;

  -- Opposite-pit capture if last seed landed in an empty owned pit.
  if ((v_is_a and v_idx >= 0 and v_idx <= 5) or ((not v_is_a) and v_idx >= 7 and v_idx <= 12))
    and v_pits[v_idx + 1] = 1
  then
    v_opp_pit := 12 - v_idx;
    if v_pits[v_opp_pit + 1] > 0 then
      v_captured := v_pits[v_opp_pit + 1] + 1;
      v_pits[v_my_store + 1] := v_pits[v_my_store + 1] + v_captured;
      v_pits[v_idx + 1] := 0;
      v_pits[v_opp_pit + 1] := 0;
    end if;
  end if;

  v_free_turn := (v_idx = v_my_store);

  -- Check endgame sweep.
  for v_i in 0..5 loop
    v_sum_a := v_sum_a + v_pits[v_i + 1];
  end loop;
  for v_i in 7..12 loop
    v_sum_b := v_sum_b + v_pits[v_i + 1];
  end loop;

  v_partner_id := case when v_is_a then v_session.player_b else v_session.player_a end;
  v_next_turn := v_session.turn_number + 1;

  if v_sum_a = 0 or v_sum_b = 0 then
    v_pits[7] := v_pits[7] + v_sum_a;
    v_pits[14] := v_pits[14] + v_sum_b;
    for v_i in 0..5 loop
      v_pits[v_i + 1] := 0;
    end loop;
    for v_i in 7..12 loop
      v_pits[v_i + 1] := 0;
    end loop;

    if v_pits[7] > v_pits[14] then
      v_winner := v_session.player_a;
      v_outcome := 'win';
    elsif v_pits[14] > v_pits[7] then
      v_winner := v_session.player_b;
      v_outcome := 'win';
    else
      v_winner := null;
      v_outcome := 'draw';
    end if;

    v_state := jsonb_build_object(
      'pits', to_jsonb(v_pits),
      'last_pit', p_pit,
      'last_landed', v_idx,
      'free_turn', false,
      'captured', v_captured,
      'outcome', v_outcome
    );

    update public.game_sessions
    set
      status = 'completed',
      winner_id = v_winner,
      current_turn_user_id = null,
      turn_number = v_next_turn,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  else
    v_state := jsonb_build_object(
      'pits', to_jsonb(v_pits),
      'last_pit', p_pit,
      'last_landed', v_idx,
      'free_turn', v_free_turn,
      'captured', v_captured,
      'outcome', null
    );

    update public.game_sessions
    set
      current_turn_user_id = case when v_free_turn then v_uid else v_partner_id end,
      turn_number = v_next_turn,
      public_state = v_state,
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  end if;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'sow',
    jsonb_build_object('pit', p_pit),
    jsonb_build_object('last_landed', v_idx, 'free_turn', v_free_turn, 'captured', v_captured)
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 4. REVERSI RPC
-- ------------------------------------------------------------

create or replace function public.place_reversi_disc(
  p_session_id uuid,
  p_row integer,
  p_col integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_state jsonb;
  v_board jsonb;
  v_partner_id uuid;
  v_flips jsonb;
  v_flip jsonb;
  v_r integer;
  v_c integer;
  v_val text;
  v_count_a integer := 0;
  v_count_b integer := 0;
  v_partner_can boolean;
  v_me_can boolean;
  v_passed uuid := null;
  v_next_player uuid;
  v_next_turn integer;
  v_winner uuid;
  v_outcome text;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before playing';
  end if;

  if p_row is null or p_col is null or p_row < 0 or p_row > 7 or p_col < 0 or p_col > 7 then
    raise exception 'Coordinates must be between 0 and 7';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'reversi'
  for update;

  if not found then
    raise exception 'Reversi session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_partner_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_board := v_state->'board';

  v_flips := public.reversi_flips_for_move(v_board, p_row, p_col, v_uid::text, v_partner_id::text);
  if jsonb_array_length(v_flips) = 0 then
    raise exception 'Illegal Reversi move';
  end if;

  v_board := jsonb_set(v_board, array[p_row::text, p_col::text], to_jsonb(v_uid::text));
  for v_flip in select * from jsonb_array_elements(v_flips) loop
    v_board := jsonb_set(
      v_board,
      array[(v_flip->>0), (v_flip->>1)],
      to_jsonb(v_uid::text)
    );
  end loop;

  for v_r in 0..7 loop
    for v_c in 0..7 loop
      v_val := (v_board->v_r)->>v_c;
      if v_val = v_session.player_a::text then
        v_count_a := v_count_a + 1;
      elsif v_val = v_session.player_b::text then
        v_count_b := v_count_b + 1;
      end if;
    end loop;
  end loop;

  v_partner_can := public.reversi_has_legal_move(v_board, v_partner_id::text, v_uid::text);
  v_me_can := public.reversi_has_legal_move(v_board, v_uid::text, v_partner_id::text);
  v_next_turn := v_session.turn_number + 1;

  if (not v_partner_can) and (not v_me_can) then
    if v_count_a > v_count_b then
      v_winner := v_session.player_a;
      v_outcome := 'win';
    elsif v_count_b > v_count_a then
      v_winner := v_session.player_b;
      v_outcome := 'win';
    else
      v_winner := null;
      v_outcome := 'draw';
    end if;

    v_state := jsonb_build_object(
      'board', v_board,
      'scores', jsonb_build_object(v_session.player_a::text, v_count_a, v_session.player_b::text, v_count_b),
      'last_move', jsonb_build_object('row', p_row, 'col', p_col, 'by', v_uid::text),
      'last_flips', v_flips,
      'passed_player_id', null,
      'outcome', v_outcome
    );

    update public.game_sessions
    set
      status = 'completed',
      winner_id = v_winner,
      current_turn_user_id = null,
      turn_number = v_next_turn,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  else
    if v_partner_can then
      v_next_player := v_partner_id;
      v_passed := null;
    else
      v_next_player := v_uid;
      v_passed := v_partner_id;
    end if;

    v_state := jsonb_build_object(
      'board', v_board,
      'scores', jsonb_build_object(v_session.player_a::text, v_count_a, v_session.player_b::text, v_count_b),
      'last_move', jsonb_build_object('row', p_row, 'col', p_col, 'by', v_uid::text),
      'last_flips', v_flips,
      'passed_player_id', case when v_passed is not null then to_jsonb(v_passed::text) else 'null'::jsonb end,
      'outcome', null
    );

    update public.game_sessions
    set
      current_turn_user_id = v_next_player,
      turn_number = v_next_turn,
      public_state = v_state,
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  end if;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'place',
    jsonb_build_object('row', p_row, 'col', p_col),
    jsonb_build_object('flips', v_flips, 'passed_player_id', v_passed)
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 5. QUARTO RPCs (two-step turn loop)
-- ------------------------------------------------------------

create or replace function public.select_quarto_piece(
  p_session_id uuid,
  p_piece integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_state jsonb;
  v_avail jsonb;
  v_next_avail jsonb := '[]'::jsonb;
  v_item jsonb;
  v_found boolean := false;
  v_partner_id uuid;
  v_next_turn integer;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before playing';
  end if;

  if p_piece is null or p_piece < 0 or p_piece > 15 then
    raise exception 'Piece must be between 0 and 15';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'quarto'
  for update;

  if not found then
    raise exception 'Quarto session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if (v_state->>'phase') <> 'select_piece' then
    raise exception 'Place the handed piece before choosing the next one';
  end if;

  v_avail := coalesce(v_state->'available_pieces', '[]'::jsonb);
  for v_item in select * from jsonb_array_elements(v_avail) loop
    if (v_item::text)::integer = p_piece and not v_found then
      v_found := true;
    else
      v_next_avail := v_next_avail || jsonb_build_array(v_item);
    end if;
  end loop;

  if not v_found then
    raise exception 'Selected piece is no longer available';
  end if;

  v_partner_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_next_turn := v_session.turn_number + 1;

  v_state := jsonb_set(v_state, '{phase}', to_jsonb('place_piece'::text));
  v_state := jsonb_set(v_state, '{available_pieces}', v_next_avail);
  v_state := jsonb_set(v_state, '{pending_piece}', to_jsonb(p_piece));

  update public.game_sessions
  set
    current_turn_user_id = v_partner_id,
    turn_number = v_next_turn,
    public_state = v_state,
    updated_at = now()
  where id = v_session.id
  returning * into v_session;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'select_piece',
    jsonb_build_object('piece', p_piece),
    jsonb_build_object('handed_to', v_partner_id)
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

create or replace function public.place_quarto_piece(
  p_session_id uuid,
  p_row integer,
  p_col integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_state jsonb;
  v_board jsonb;
  v_piece integer;
  v_win_cells jsonb;
  v_remaining integer;
  v_next_turn integer;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before playing';
  end if;

  if p_row is null or p_col is null or p_row < 0 or p_row > 3 or p_col < 0 or p_col > 3 then
    raise exception 'Coordinates must be between 0 and 3';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'quarto'
  for update;

  if not found then
    raise exception 'Quarto session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if (v_state->>'phase') <> 'place_piece' then
    raise exception 'No piece has been handed to you yet';
  end if;

  v_piece := (v_state->>'pending_piece')::integer;
  v_board := v_state->'board';

  if jsonb_typeof((v_board->p_row)->p_col) <> 'null' then
    raise exception 'Square is already occupied';
  end if;

  v_board := jsonb_set(v_board, array[p_row::text, p_col::text], to_jsonb(v_piece));
  v_win_cells := public.quarto_check_win(v_board);
  v_remaining := jsonb_array_length(coalesce(v_state->'available_pieces', '[]'::jsonb));
  v_next_turn := v_session.turn_number + 1;

  v_state := jsonb_set(v_state, '{board}', v_board);
  v_state := jsonb_set(v_state, '{pending_piece}', 'null'::jsonb);
  v_state := jsonb_set(v_state, '{last_move}', jsonb_build_object('row', p_row, 'col', p_col, 'piece', v_piece, 'by', v_uid::text));

  if v_win_cells is not null then
    v_state := jsonb_set(v_state, '{winning_cells}', v_win_cells);
    v_state := jsonb_set(v_state, '{outcome}', to_jsonb('win'::text));

    update public.game_sessions
    set
      status = 'completed',
      winner_id = v_uid,
      current_turn_user_id = null,
      turn_number = v_next_turn,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  elsif v_remaining = 0 then
    v_state := jsonb_set(v_state, '{outcome}', to_jsonb('draw'::text));

    update public.game_sessions
    set
      status = 'completed',
      winner_id = null,
      current_turn_user_id = null,
      turn_number = v_next_turn,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  else
    -- Same player now selects the next piece for the opponent.
    v_state := jsonb_set(v_state, '{phase}', to_jsonb('select_piece'::text));

    update public.game_sessions
    set
      current_turn_user_id = v_uid,
      turn_number = v_next_turn,
      public_state = v_state,
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  end if;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'place_piece',
    jsonb_build_object('row', p_row, 'col', p_col, 'piece', v_piece),
    jsonb_build_object('won', v_win_cells is not null, 'draw', (v_win_cells is null and v_remaining = 0))
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 6. CHESS RPCs (resign for client, commit strictly for service_role)
-- ------------------------------------------------------------

create or replace function public.resign_chess_game(p_session_id uuid)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_state jsonb;
  v_opponent uuid;
  v_result text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before resigning';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'chess'
  for update;

  if not found then
    raise exception 'Chess session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if (v_state->>'white_user_id') = v_uid::text then
    v_opponent := (v_state->>'black_user_id')::uuid;
    v_result := '0-1';
  elsif (v_state->>'black_user_id') = v_uid::text then
    v_opponent := (v_state->>'white_user_id')::uuid;
    v_result := '1-0';
  else
    raise exception 'Not a player in this chess match';
  end if;

  v_state := jsonb_set(v_state, '{status}', to_jsonb('resigned'::text));
  v_state := jsonb_set(v_state, '{result}', to_jsonb(v_result));
  v_state := jsonb_set(v_state, '{outcome}', to_jsonb('win'::text));

  update public.game_sessions
  set
    status = 'completed',
    winner_id = v_opponent,
    current_turn_user_id = null,
    public_state = v_state,
    completed_at = now(),
    updated_at = now()
  where id = v_session.id
  returning * into v_session;

  return v_session;
end;
$$;

-- Strictly service_role-only atomic chess commit with optimistic ply lock.
create or replace function public.commit_chess_move(
  p_session_id uuid,
  p_actor_id uuid,
  p_expected_ply integer,
  p_next_fen text,
  p_san text,
  p_from text,
  p_to text,
  p_promotion text default null,
  p_in_check boolean default false,
  p_next_status text default 'playing',
  p_result text default null,
  p_winner_id uuid default null,
  p_outcome text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.game_sessions;
  v_state jsonb;
  v_current_ply integer;
  v_next_ply integer;
  v_opponent uuid;
  v_history jsonb;
  v_is_finished boolean;
  v_move public.game_moves;
begin
  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and kind = 'chess'
  for update;

  if not found then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if v_session.status <> 'active' then
    raise exception 'SESSION_NOT_ACTIVE';
  end if;

  if v_session.current_turn_user_id <> p_actor_id then
    raise exception 'NOT_YOUR_TURN';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_current_ply := coalesce((v_state->>'ply')::integer, 0);

  if v_current_ply <> p_expected_ply then
    raise exception 'PLY_CONFLICT';
  end if;

  v_next_ply := v_current_ply + 1;
  v_history := coalesce(v_state->'history', '[]'::jsonb) || jsonb_build_array(p_san);
  v_opponent := case when v_session.player_a = p_actor_id then v_session.player_b else v_session.player_a end;
  v_is_finished := p_next_status in ('checkmate', 'stalemate', 'draw', 'threefold', 'insufficient_material');

  v_state := jsonb_set(v_state, '{fen}', to_jsonb(p_next_fen));
  v_state := jsonb_set(v_state, '{ply}', to_jsonb(v_next_ply));
  v_state := jsonb_set(v_state, '{history}', v_history);
  v_state := jsonb_set(v_state, '{in_check}', to_jsonb(coalesce(p_in_check, false)));
  v_state := jsonb_set(v_state, '{status}', to_jsonb(p_next_status));
  v_state := jsonb_set(v_state, '{result}', case when p_result is null then 'null'::jsonb else to_jsonb(p_result) end);
  v_state := jsonb_set(v_state, '{outcome}', case when p_outcome is null then 'null'::jsonb else to_jsonb(p_outcome) end);
  v_state := jsonb_set(
    v_state,
    '{last_move}',
    jsonb_build_object(
      'from', p_from,
      'to', p_to,
      'san', p_san,
      'promotion', p_promotion,
      'by', p_actor_id::text
    )
  );

  if v_is_finished then
    update public.game_sessions
    set
      status = 'completed',
      winner_id = p_winner_id,
      current_turn_user_id = null,
      turn_number = v_next_ply,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  else
    update public.game_sessions
    set
      current_turn_user_id = v_opponent,
      turn_number = v_next_ply,
      public_state = v_state,
      updated_at = now()
    where id = v_session.id
    returning * into v_session;
  end if;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_session.couple_id,
    p_actor_id,
    v_next_ply,
    'chess_move',
    jsonb_build_object('from', p_from, 'to', p_to, 'promotion', p_promotion),
    jsonb_build_object('san', p_san, 'fen', p_next_fen, 'in_check', coalesce(p_in_check, false), 'status', p_next_status)
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 7. EXPLICIT GRANTS (zero public, zero anon; service_role scoped)
-- ------------------------------------------------------------
grant select on table public.couple_members to service_role;
grant select, update on table public.game_sessions to service_role;
grant select, insert on table public.game_moves to service_role;

revoke all on function public.reversi_flips_for_move(jsonb, integer, integer, text, text) from public, anon, authenticated;
revoke all on function public.reversi_has_legal_move(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.quarto_check_win(jsonb) from public, anon, authenticated;
revoke all on function public.commit_chess_move(uuid, uuid, integer, text, text, text, text, text, boolean, text, text, uuid, text) from public, anon, authenticated;

revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
revoke all on function public.play_mancala_pit(uuid, integer) from public, anon, authenticated;
revoke all on function public.place_reversi_disc(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.select_quarto_piece(uuid, integer) from public, anon, authenticated;
revoke all on function public.place_quarto_piece(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.resign_chess_game(uuid) from public, anon, authenticated;

grant execute on function public.create_game_session(text, text, text) to authenticated;
grant execute on function public.play_mancala_pit(uuid, integer) to authenticated;
grant execute on function public.place_reversi_disc(uuid, integer, integer) to authenticated;
grant execute on function public.select_quarto_piece(uuid, integer) to authenticated;
grant execute on function public.place_quarto_piece(uuid, integer, integer) to authenticated;
grant execute on function public.resign_chess_game(uuid) to authenticated;

grant execute on function public.commit_chess_move(uuid, uuid, integer, text, text, text, text, text, boolean, text, text, uuid, text) to service_role;

commit;
-- <<< END supabase/v3_9_1_chess_strategy.sql
