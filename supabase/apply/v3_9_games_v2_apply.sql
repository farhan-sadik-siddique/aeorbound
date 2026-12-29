-- ============================================================
-- GENERATED FILE: supabase/apply/v3_9_games_v2_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_9_games_v2.sql
-- ============================================================
-- >>> START supabase/v3_9_games_v2.sql
-- ============================================================
-- AEORBOUND: v3.2a (v3.9) RPC GAMES EXPANSION & DUAL-CONSENT SPICY DECKS
--   1. Word Race (5-letter hidden target strictly in game_secrets)
--   2. Dots and Boxes (4x4 boxes / 5x5 dots, bonus turn on capture)
--   3. Four in a Row (6x7 gravity grid, 4-in-a-row win detection)
--   4. Dual-Consent Spicy Decks (strict mutual-consent RLS gate)
-- File: supabase/v3_9_games_v2.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Security rules:
--   - Word Race target words live strictly in public.game_secrets
--     (zero RLS policies, zero client privileges) until match completion.
--   - All game moves execute strictly through SECURITY DEFINER RPCs
--     with pinned search_path = public, pg_temp verifying auth.uid()
--     and couple membership.
--   - Spicy Deck session reads are strictly blocked by RLS unless BOTH
--     partners in the couple currently have opted_in = true.
--   - Either partner can opt out unilaterally at any time, immediately
--     revoking access for both partners.
--   - Keep all game and spicy deck tables OUT of supabase_realtime.
--   - anon has ZERO privileges on every new table and function.
-- ============================================================

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------
-- 1. INTERNAL HELPERS (zero client EXECUTE privileges)
-- ------------------------------------------------------------

create or replace function public.word_race_pick_word()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_words text[] := array[
    'amber', 'apple', 'bloom', 'bread', 'brief', 'brush', 'cabin', 'chair',
    'charm', 'chess', 'clean', 'clear', 'cloud', 'coast', 'coral', 'crane',
    'crisp', 'dance', 'dream', 'drift', 'earth', 'ember', 'feast', 'flame',
    'flora', 'frame', 'fresh', 'garden', 'glint', 'grace', 'grain', 'grove',
    'harbor', 'heart', 'honey', 'house', 'ivory', 'jewel', 'laugh', 'lemon',
    'light', 'linen', 'lodge', 'maple', 'match', 'melon', 'mirth', 'music',
    'night', 'north', 'notes', 'novel', 'ocean', 'olive', 'orbit', 'panel',
    'paper', 'party', 'patch', 'pause', 'peach', 'pearl', 'petal', 'piano',
    'pilot', 'plant', 'plate', 'plaza', 'porch', 'prism', 'pulse', 'quiet',
    'quilt', 'radio', 'rainy', 'ridge', 'river', 'route', 'sable', 'satin',
    'scale', 'scarf', 'scent', 'shade', 'shell', 'shine', 'shore', 'sight',
    'smile', 'smoke', 'snack', 'snowy', 'solar', 'sound', 'south', 'space',
    'spice', 'spire', 'spoon', 'sport', 'stack', 'stage', 'stamp', 'stand',
    'stars', 'steam', 'steel', 'stone', 'store', 'storm', 'story', 'stove',
    'sugar', 'sunny', 'sweet', 'swift', 'swing', 'table', 'tempo', 'terra',
    'theme', 'thorn', 'tiger', 'toast', 'token', 'tower', 'trace', 'track',
    'trail', 'train', 'trend', 'tulip', 'ultra', 'union', 'unity', 'valor',
    'vault', 'velvet', 'verse', 'video', 'villa', 'vivid', 'voice', 'waltz',
    'watch', 'water', 'waves', 'wheat', 'wheel', 'while', 'white', 'widen',
    'wings', 'woods', 'world', 'write', 'yacht', 'youth'
  ];
  v_five text[] := array[]::text[];
  v_w text;
  v_idx integer;
begin
  -- Filter defensively to strictly 5-letter lowercase ASCII words.
  foreach v_w in array v_words loop
    if v_w ~ '^[a-z]{5}$' then
      v_five := array_append(v_five, v_w);
    end if;
  end loop;

  v_idx := public.mind_sync_random_int(array_length(v_five, 1)) + 1;
  return v_five[v_idx];
end;
$$;

-- Two-pass Word Race evaluator handling duplicate letters accurately.
create or replace function public.word_race_eval_guess(p_target text, p_guess text)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_statuses text[] := array['absent', 'absent', 'absent', 'absent', 'absent'];
  v_used boolean[] := array[false, false, false, false, false];
  v_i integer;
  v_j integer;
  v_t char(1);
  v_g char(1);
begin
  -- Pass 1: exact positional matches.
  for v_i in 1..5 loop
    v_t := substr(p_target, v_i, 1);
    v_g := substr(p_guess, v_i, 1);
    if v_g = v_t then
      v_statuses[v_i] := 'exact';
      v_used[v_i] := true;
    end if;
  end loop;

  -- Pass 2: present-but-misplaced matches consuming remaining target letters.
  for v_i in 1..5 loop
    if v_statuses[v_i] = 'exact' then
      continue;
    end if;
    v_g := substr(p_guess, v_i, 1);
    for v_j in 1..5 loop
      if not v_used[v_j] and substr(p_target, v_j, 1) = v_g then
        v_statuses[v_i] := 'present';
        v_used[v_j] := true;
        exit;
      end if;
    end loop;
  end loop;

  return to_jsonb(v_statuses);
end;
$$;

create or replace function public.four_in_a_row_check_win(p_board jsonb, p_player text)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_r integer;
  v_c integer;
  v_k integer;
  v_dr integer;
  v_dc integer;
  v_dirs integer[][] := array[
    array[0, 1],
    array[1, 0],
    array[1, 1],
    array[1, -1]
  ];
  v_ok boolean;
  v_nr integer;
  v_nc integer;
  v_val text;
  v_cells jsonb;
begin
  for v_r in 0..5 loop
    for v_c in 0..6 loop
      v_val := (p_board->v_r)->>v_c;
      if v_val is distinct from p_player then
        continue;
      end if;

      for v_k in 1..4 loop
        v_dr := v_dirs[v_k][1];
        v_dc := v_dirs[v_k][2];
        v_ok := true;
        v_cells := jsonb_build_array(jsonb_build_array(v_r, v_c));

        for v_step in 1..3 loop
          v_nr := v_r + v_dr * v_step;
          v_nc := v_c + v_dc * v_step;
          if v_nr < 0 or v_nr > 5 or v_nc < 0 or v_nc > 6 then
            v_ok := false;
            exit;
          end if;
          if ((p_board->v_nr)->>v_nc) is distinct from p_player then
            v_ok := false;
            exit;
          end if;
          v_cells := v_cells || jsonb_build_array(jsonb_build_array(v_nr, v_nc));
        end loop;

        if v_ok then
          return v_cells;
        end if;
      end loop;
    end loop;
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
        'four_in_a_row'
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
    'four_in_a_row'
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
  else
    -- four_in_a_row: 6 rows x 7 columns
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
  end if;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 3. WORD RACE RPC
-- ------------------------------------------------------------

create or replace function public.submit_word_race_guess(
  p_session_id uuid,
  p_guess text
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
  v_guess text := lower(btrim(coalesce(p_guess, '')));
  v_target text;
  v_statuses jsonb;
  v_guesses jsonb;
  v_max_guesses integer;
  v_next_turn integer;
  v_partner_id uuid;
  v_won boolean;
  v_exhausted boolean;
  v_entry jsonb;
  v_state jsonb;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before playing';
  end if;

  if v_guess !~ '^[a-z]{5}$' then
    raise exception 'Guess must be exactly 5 English letters';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'word_race'
  for update;

  if not found then
    raise exception 'Word Race session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  select secret_data->>'word' into v_target
  from public.game_secrets
  where session_id = v_session.id
    and secret_kind = 'word_race_target'
  limit 1;

  if v_target is null or v_target !~ '^[a-z]{5}$' then
    raise exception 'Word Race secret target missing';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_guesses := coalesce(v_state->'guesses', '[]'::jsonb);
  v_max_guesses := coalesce((v_state->>'max_guesses')::integer, 6);
  v_statuses := public.word_race_eval_guess(v_target, v_guess);
  v_next_turn := v_session.turn_number + 1;
  v_partner_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;

  v_entry := jsonb_build_object(
    'by', v_uid::text,
    'word', v_guess,
    'statuses', v_statuses,
    'turn', v_next_turn
  );
  v_guesses := v_guesses || jsonb_build_array(v_entry);

  v_won := (v_guess = v_target);
  v_exhausted := (jsonb_array_length(v_guesses) >= v_max_guesses);

  if v_won then
    v_state := jsonb_set(v_state, '{guesses}', v_guesses);
    v_state := jsonb_set(v_state, '{phase}', to_jsonb('completed'::text));
    v_state := jsonb_set(v_state, '{outcome}', to_jsonb('win'::text));
    v_state := jsonb_set(v_state, '{revealed_word}', to_jsonb(v_target));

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
  elsif v_exhausted then
    v_state := jsonb_set(v_state, '{guesses}', v_guesses);
    v_state := jsonb_set(v_state, '{phase}', to_jsonb('completed'::text));
    v_state := jsonb_set(v_state, '{outcome}', to_jsonb('draw'::text));
    v_state := jsonb_set(v_state, '{revealed_word}', to_jsonb(v_target));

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
    v_state := jsonb_set(v_state, '{guesses}', v_guesses);

    update public.game_sessions
    set
      current_turn_user_id = v_partner_id,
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
    'guess',
    jsonb_build_object('word', v_guess),
    jsonb_build_object('statuses', v_statuses, 'won', v_won, 'exhausted', v_exhausted)
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 4. DOTS AND BOXES RPC (4x4 boxes / 5x5 dots)
-- ------------------------------------------------------------

create or replace function public.place_dots_boxes_edge(
  p_session_id uuid,
  p_orient text,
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
  v_rows integer;
  v_cols integer;
  v_h jsonb;
  v_v jsonb;
  v_boxes jsonb;
  v_scores jsonb;
  v_key text;
  v_closed jsonb := '[]'::jsonb;
  v_closed_count integer := 0;
  v_bkey text;
  v_cand_r integer[];
  v_cand_c integer[];
  v_idx integer;
  v_br integer;
  v_bc integer;
  v_partner_id uuid;
  v_next_turn integer;
  v_next_player uuid;
  v_my_score integer;
  v_partner_score integer;
  v_total_boxes integer;
  v_done boolean;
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

  if p_orient is null or p_orient not in ('h', 'v') then
    raise exception 'Edge orientation must be h or v';
  end if;

  if p_row is null or p_col is null then
    raise exception 'Edge coordinates are required';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'dots_boxes'
  for update;

  if not found then
    raise exception 'Dots and Boxes session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_rows := coalesce((v_state->>'rows')::integer, 4);
  v_cols := coalesce((v_state->>'cols')::integer, 4);
  v_h := coalesce(v_state->'h_edges', '{}'::jsonb);
  v_v := coalesce(v_state->'v_edges', '{}'::jsonb);
  v_boxes := coalesce(v_state->'boxes', '{}'::jsonb);
  v_scores := coalesce(v_state->'scores', '{}'::jsonb);
  v_key := p_row::text || ',' || p_col::text;

  if p_orient = 'h' then
    if p_row < 0 or p_row > v_rows or p_col < 0 or p_col >= v_cols then
      raise exception 'Horizontal edge out of bounds';
    end if;
    if v_h ? v_key then
      raise exception 'Edge already drawn';
    end if;
    v_h := jsonb_set(v_h, array[v_key], to_jsonb(v_uid::text));
    v_cand_r := array[p_row - 1, p_row];
    v_cand_c := array[p_col, p_col];
  else
    if p_row < 0 or p_row >= v_rows or p_col < 0 or p_col > v_cols then
      raise exception 'Vertical edge out of bounds';
    end if;
    if v_v ? v_key then
      raise exception 'Edge already drawn';
    end if;
    v_v := jsonb_set(v_v, array[v_key], to_jsonb(v_uid::text));
    v_cand_r := array[p_row, p_row];
    v_cand_c := array[p_col - 1, p_col];
  end if;

  for v_idx in 1..2 loop
    v_br := v_cand_r[v_idx];
    v_bc := v_cand_c[v_idx];
    if v_br >= 0 and v_br < v_rows and v_bc >= 0 and v_bc < v_cols then
      v_bkey := v_br::text || ',' || v_bc::text;
      if not (v_boxes ? v_bkey)
        and (v_h ? (v_br::text || ',' || v_bc::text))
        and (v_h ? ((v_br + 1)::text || ',' || v_bc::text))
        and (v_v ? (v_br::text || ',' || v_bc::text))
        and (v_v ? (v_br::text || ',' || (v_bc + 1)::text))
      then
        v_boxes := jsonb_set(v_boxes, array[v_bkey], to_jsonb(v_uid::text));
        v_closed := v_closed || jsonb_build_array(v_bkey);
        v_closed_count := v_closed_count + 1;
      end if;
    end if;
  end loop;

  v_partner_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_my_score := coalesce((v_scores->>v_uid::text)::integer, 0) + v_closed_count;
  v_partner_score := coalesce((v_scores->>v_partner_id::text)::integer, 0);
  v_scores := jsonb_build_object(v_uid::text, v_my_score, v_partner_id::text, v_partner_score);

  v_total_boxes := v_rows * v_cols;
  v_done := ((v_my_score + v_partner_score) >= v_total_boxes);
  v_next_turn := v_session.turn_number + 1;

  v_state := jsonb_set(v_state, '{h_edges}', v_h);
  v_state := jsonb_set(v_state, '{v_edges}', v_v);
  v_state := jsonb_set(v_state, '{boxes}', v_boxes);
  v_state := jsonb_set(v_state, '{scores}', v_scores);
  v_state := jsonb_set(v_state, '{last_edge}', jsonb_build_object('orient', p_orient, 'row', p_row, 'col', p_col, 'by', v_uid::text));
  v_state := jsonb_set(v_state, '{last_closed_boxes}', v_closed);
  v_state := jsonb_set(v_state, '{bonus_turn}', to_jsonb(v_closed_count > 0 and not v_done));

  if v_done then
    if v_my_score > v_partner_score then
      v_winner := v_uid;
      v_outcome := 'win';
    elsif v_partner_score > v_my_score then
      v_winner := v_partner_id;
      v_outcome := 'win';
    else
      v_winner := null;
      v_outcome := 'draw';
    end if;
    v_state := jsonb_set(v_state, '{outcome}', to_jsonb(v_outcome));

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
    -- Bonus turn when closing at least one box.
    v_next_player := case when v_closed_count > 0 then v_uid else v_partner_id end;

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
    'edge',
    jsonb_build_object('orient', p_orient, 'row', p_row, 'col', p_col),
    jsonb_build_object('closed_boxes', v_closed, 'bonus_turn', (v_closed_count > 0 and not v_done))
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 5. FOUR IN A ROW RPC (6x7 gravity grid)
-- ------------------------------------------------------------

create or replace function public.drop_four_in_a_row_disc(
  p_session_id uuid,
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
  v_r integer;
  v_drop_row integer := -1;
  v_win_cells jsonb;
  v_is_draw boolean := true;
  v_c integer;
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

  if p_col is null or p_col < 0 or p_col > 6 then
    raise exception 'Column must be between 0 and 6';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
    and couple_id = v_couple_id
    and kind = 'four_in_a_row'
  for update;

  if not found then
    raise exception 'Four in a Row session not found';
  end if;

  if v_session.status <> 'active' then
    raise exception 'This match is not active';
  end if;

  if v_session.current_turn_user_id <> v_uid then
    raise exception 'It is not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_board := v_state->'board';

  -- Find lowest empty row (gravity: row 5 is bottom, row 0 is top).
  for v_r in reverse 5..0 loop
    if jsonb_typeof((v_board->v_r)->p_col) = 'null' then
      v_drop_row := v_r;
      exit;
    end if;
  end loop;

  if v_drop_row < 0 then
    raise exception 'Column is full';
  end if;

  v_board := jsonb_set(v_board, array[v_drop_row::text, p_col::text], to_jsonb(v_uid::text));
  v_win_cells := public.four_in_a_row_check_win(v_board, v_uid::text);

  v_partner_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_next_turn := v_session.turn_number + 1;

  v_state := jsonb_set(v_state, '{board}', v_board);
  v_state := jsonb_set(v_state, '{last_move}', jsonb_build_object('row', v_drop_row, 'col', p_col, 'by', v_uid::text));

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
  else
    for v_c in 0..6 loop
      if jsonb_typeof((v_board->0)->v_c) = 'null' then
        v_is_draw := false;
        exit;
      end if;
    end loop;

    if v_is_draw then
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
      update public.game_sessions
      set
        current_turn_user_id = v_partner_id,
        turn_number = v_next_turn,
        public_state = v_state,
        updated_at = now()
      where id = v_session.id
      returning * into v_session;
    end if;
  end if;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    v_session.id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'drop',
    jsonb_build_object('col', p_col),
    jsonb_build_object('row', v_drop_row, 'won', v_win_cells is not null, 'draw', (v_win_cells is null and v_is_draw))
  )
  returning * into v_move;

  return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
end;
$$;

-- ------------------------------------------------------------
-- 6. DUAL-CONSENT SPICY DECKS (RLS-ENFORCED)
-- ------------------------------------------------------------

create table if not exists public.couple_spicy_deck_consent (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  opted_in boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (couple_id, user_id)
);

alter table public.couple_spicy_deck_consent enable row level security;

revoke all on table public.couple_spicy_deck_consent from public, anon, authenticated;
grant select on table public.couple_spicy_deck_consent to authenticated;

drop policy if exists couple_spicy_deck_consent_select on public.couple_spicy_deck_consent;
create policy couple_spicy_deck_consent_select
  on public.couple_spicy_deck_consent
  for select
  to authenticated
  using (couple_id = public.my_couple_id());

create or replace function public.couple_has_mutual_spicy_consent(p_couple_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_members integer;
  v_opted integer;
begin
  -- Return false for unauthenticated callers or non-members so consent state never leaks.
  if v_uid is null or p_couple_id is null then
    return false;
  end if;

  if not exists (
    select 1
    from public.couple_members
    where couple_id = p_couple_id
      and user_id = v_uid
  ) then
    return false;
  end if;

  select count(*) into v_members
  from public.couple_members
  where couple_id = p_couple_id;

  if v_members <> 2 then
    return false;
  end if;

  select count(*) into v_opted
  from public.couple_spicy_deck_consent c
  join public.couple_members m
    on m.couple_id = c.couple_id
   and m.user_id = c.user_id
  where c.couple_id = p_couple_id
    and c.opted_in = true;

  return v_opted = 2;
end;
$$;

create table if not exists public.spicy_deck_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null unique references public.couples(id) on delete cascade,
  level text not null default 'warm' check (level in ('warm', 'bold', 'deep')),
  current_card_id text,
  drawn_card_ids text[] not null default array[]::text[],
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.spicy_deck_sessions enable row level security;

revoke all on table public.spicy_deck_sessions from public, anon, authenticated;
grant select on table public.spicy_deck_sessions to authenticated;

drop policy if exists spicy_deck_sessions_select on public.spicy_deck_sessions;
create policy spicy_deck_sessions_select
  on public.spicy_deck_sessions
  for select
  to authenticated
  using (
    couple_id = public.my_couple_id()
    and public.couple_has_mutual_spicy_consent(couple_id)
  );

create or replace function public.set_spicy_deck_consent(p_opted_in boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_partner_opted boolean := false;
  v_mutual boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before updating preferences';
  end if;

  if p_opted_in is null then
    raise exception 'Opt-in value is required';
  end if;

  insert into public.couple_spicy_deck_consent (couple_id, user_id, opted_in, updated_at)
  values (v_couple_id, v_uid, p_opted_in, now())
  on conflict (couple_id, user_id)
  do update set
    opted_in = excluded.opted_in,
    updated_at = now();

  select coalesce(c.opted_in, false) into v_partner_opted
  from public.couple_members m
  left join public.couple_spicy_deck_consent c
    on c.couple_id = m.couple_id
   and c.user_id = m.user_id
  where m.couple_id = v_couple_id
    and m.user_id <> v_uid
  limit 1;

  v_mutual := public.couple_has_mutual_spicy_consent(v_couple_id);

  return jsonb_build_object(
    'couple_id', v_couple_id,
    'my_opted_in', p_opted_in,
    'partner_opted_in', coalesce(v_partner_opted, false),
    'mutual_consent', v_mutual
  );
end;
$$;

create or replace function public.get_spicy_deck_state()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_my_opted boolean := false;
  v_partner_opted boolean := false;
  v_mutual boolean := false;
  v_session public.spicy_deck_sessions;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before opening decks';
  end if;

  select coalesce(opted_in, false) into v_my_opted
  from public.couple_spicy_deck_consent
  where couple_id = v_couple_id
    and user_id = v_uid;

  select coalesce(c.opted_in, false) into v_partner_opted
  from public.couple_members m
  left join public.couple_spicy_deck_consent c
    on c.couple_id = m.couple_id
   and c.user_id = m.user_id
  where m.couple_id = v_couple_id
    and m.user_id <> v_uid
  limit 1;

  v_mutual := public.couple_has_mutual_spicy_consent(v_couple_id);

  if v_mutual then
    select * into v_session
    from public.spicy_deck_sessions
    where couple_id = v_couple_id;
  end if;

  return jsonb_build_object(
    'couple_id', v_couple_id,
    'my_opted_in', coalesce(v_my_opted, false),
    'partner_opted_in', coalesce(v_partner_opted, false),
    'mutual_consent', v_mutual,
    'session', case when v_mutual and v_session.id is not null then to_jsonb(v_session) else null end
  );
end;
$$;

create or replace function public.draw_spicy_deck_card(
  p_level text,
  p_card_id text
)
returns public.spicy_deck_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_level text := lower(btrim(coalesce(p_level, '')));
  v_card text := btrim(coalesce(p_card_id, ''));
  v_row public.spicy_deck_sessions;
  v_existing text[];
  v_next_ids text[];
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before opening decks';
  end if;

  if not public.couple_has_mutual_spicy_consent(v_couple_id) then
    raise exception 'Mutual opt-in from both partners is required';
  end if;

  if v_level not in ('warm', 'bold', 'deep') then
    raise exception 'Invalid deck intensity level';
  end if;

  if v_card !~ '^[a-zA-Z0-9_-]{1,40}$' then
    raise exception 'Invalid card identifier';
  end if;

  select drawn_card_ids into v_existing
  from public.spicy_deck_sessions
  where couple_id = v_couple_id
  for update;

  v_next_ids := array_append(coalesce(v_existing, array[]::text[]), v_card);
  if array_length(v_next_ids, 1) > 60 then
    v_next_ids := v_next_ids[(array_length(v_next_ids, 1) - 59):array_length(v_next_ids, 1)];
  end if;

  insert into public.spicy_deck_sessions (
    couple_id, level, current_card_id, drawn_card_ids, updated_by, updated_at
  ) values (
    v_couple_id, v_level, v_card, v_next_ids, v_uid, now()
  )
  on conflict (couple_id)
  do update set
    level = excluded.level,
    current_card_id = excluded.current_card_id,
    drawn_card_ids = excluded.drawn_card_ids,
    updated_by = v_uid,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- 7. EXPLICIT FUNCTION GRANTS (zero public, zero anon)
-- ------------------------------------------------------------
revoke all on function public.word_race_pick_word() from public, anon, authenticated;
revoke all on function public.word_race_eval_guess(text, text) from public, anon, authenticated;
revoke all on function public.four_in_a_row_check_win(jsonb, text) from public, anon, authenticated;

revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
revoke all on function public.submit_word_race_guess(uuid, text) from public, anon, authenticated;
revoke all on function public.place_dots_boxes_edge(uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.drop_four_in_a_row_disc(uuid, integer) from public, anon, authenticated;
revoke all on function public.couple_has_mutual_spicy_consent(uuid) from public, anon, authenticated;
revoke all on function public.set_spicy_deck_consent(boolean) from public, anon, authenticated;
revoke all on function public.get_spicy_deck_state() from public, anon, authenticated;
revoke all on function public.draw_spicy_deck_card(text, text) from public, anon, authenticated;

grant execute on function public.create_game_session(text, text, text) to authenticated;
grant execute on function public.submit_word_race_guess(uuid, text) to authenticated;
grant execute on function public.place_dots_boxes_edge(uuid, text, integer, integer) to authenticated;
grant execute on function public.drop_four_in_a_row_disc(uuid, integer) to authenticated;
grant execute on function public.couple_has_mutual_spicy_consent(uuid) to authenticated;
grant execute on function public.set_spicy_deck_consent(boolean) to authenticated;
grant execute on function public.get_spicy_deck_state() to authenticated;
grant execute on function public.draw_spicy_deck_card(text, text) to authenticated;

commit;
-- <<< END supabase/v3_9_games_v2.sql
