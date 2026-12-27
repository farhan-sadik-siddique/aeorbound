-- ============================================================
-- GENERATED FILE: supabase/apply/v3_5_stage6_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_5_stage6_ransom_ludo.sql
-- ============================================================
-- >>> START supabase/v3_5_stage6_ransom_ludo.sql
-- ============================================================
-- AEORBOUND: STAGE 6 (v3.5) RANSOM LUDO
-- File: supabase/v3_5_stage6_ransom_ludo.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Supabase Dashboard verification steps for aeorbound-dev:
--   1. Run supabase/apply/v3_5_stage6_apply.sql in SQL Editor.
--   2. Run supabase/apply/v3_5_stage6_test.sql in SQL Editor (rolls back).
--   3. Confirm supabase/tests/schema_lint.sql passes with zero errors.
--   4. Confirm supabase/tests/generated_cross_couple_attack_test.sql passes.
--   5. Keep game_sessions, game_moves, and game_secrets out of
--      supabase_realtime. Live turn pings reuse the private
--      games-<couple_id> Broadcast channel from Stage 5.
--
-- Board model (quick 2-player 8x8 border board):
--   - 28-square outer ring (0..27), clockwise.
--   - Player A start: 4, Player B start: 18 (opposite sides).
--   - Safe squares: 4, 11, 18, 25 (cannot capture on these).
--   - 4-square private home stretch per player: positions 28..31.
--   - Exact finish position: 32 (overshooting is illegal).
--   - 3 tokens per player:
--       -1 = yard (needs a 6 to enter at position 0)
--       -2 = ransom hold (captured; accept ransom prompt to return
--            to yard -1, or roll a 6 to break out free to position 0)
--       0..27 = outer ring relative to player start
--       28..31 = private home stretch (safe from capture)
--       32 = finished
--
-- Security & anti-cheat rules:
--   - Dice rolls use extensions.gen_random_bytes with rejection sampling
--     (byte < 252, then (byte % 6) + 1) inside roll_ludo_die(uuid).
--     Clients never supply roll values.
--   - Every mutating RPC is SECURITY DEFINER with
--     set search_path = public, pg_temp and locks the session row
--     with SELECT ... FOR UPDATE.
--   - Internal helpers (ludo_roll_die, ludo_legal_tokens) revoke EXECUTE
--     from public, anon, and authenticated.
--   - create_game_session now accepts 'buried_treasure' and 'ransom_ludo'
--     while keeping 'our_little_empire' reserved for Stage 7.
--   - Bonus turns: rolling a 6 (max 2 consecutive; 3rd consecutive 6
--     forfeits the turn) and capturing a partner token.
--   - Rewards reuse Stage 5 claim_game_reward() and Stage 1 public.coupons
--     without modifying coupons RLS.
-- ============================================================

begin;

-- Ensure pgcrypto exists in extensions schema for CSPRNG dice rolls.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------
-- 1. INTERNAL HELPERS (zero client EXECUTE privileges)
-- ------------------------------------------------------------

-- Unbiased 1..6 CSPRNG die roll using rejection sampling.
-- 252 is the largest multiple of 6 below 256, eliminating modulo bias.
create or replace function public.ludo_roll_die()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_bytes bytea;
  v_idx integer;
  v_byte integer;
begin
  loop
    v_bytes := extensions.gen_random_bytes(8);
    for v_idx in 0..7 loop
      v_byte := get_byte(v_bytes, v_idx);
      if v_byte < 252 then
        return (v_byte % 6) + 1;
      end if;
    end loop;
  end loop;
end;
$$;

-- Returns sorted JSONB array of token indices (0..2) that can legally move
-- given the player's current 3-element token position array and die roll.
create or replace function public.ludo_legal_tokens(
  p_tokens jsonb,
  p_die integer
)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_idx integer;
  v_pos integer;
  v_legal jsonb := '[]'::jsonb;
begin
  if p_die is null or p_die < 1 or p_die > 6 then
    return v_legal;
  end if;

  if p_tokens is null or jsonb_typeof(p_tokens) <> 'array' or jsonb_array_length(p_tokens) <> 3 then
    return v_legal;
  end if;

  for v_idx in 0..2 loop
    v_pos := (p_tokens->>v_idx)::integer;
    if v_pos in (-1, -2) then
      if p_die = 6 then
        v_legal := v_legal || to_jsonb(v_idx);
      end if;
    elsif v_pos >= 0 and v_pos < 32 and (v_pos + p_die) <= 32 then
      v_legal := v_legal || to_jsonb(v_idx);
    end if;
  end loop;

  return v_legal;
end;
$$;

-- ------------------------------------------------------------
-- 2. EXTEND create_game_session TO SUPPORT 'ransom_ludo'
--    ('our_little_empire' remains reserved for Stage 7.)
-- ------------------------------------------------------------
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
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before starting a game';
  end if;

  if p_kind is null or p_kind not in ('buried_treasure', 'ransom_ludo') then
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
      couple_id,
      kind,
      status,
      created_by,
      player_a,
      player_b,
      current_turn_user_id,
      winner_id,
      turn_number,
      config,
      public_state,
      reward_title,
      reward_description
    ) values (
      v_couple_id,
      'buried_treasure',
      'setup',
      v_uid,
      v_uid,
      v_partner_id,
      null,
      null,
      0,
      jsonb_build_object('grid_size', 6, 'spots_per_player', 3),
      jsonb_build_object(
        'locked_players', '[]'::jsonb,
        'found_counts', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
        'revealed_boards', null
      ),
      v_title,
      v_desc
    )
    returning * into v_session;
  else
    insert into public.game_sessions (
      couple_id,
      kind,
      status,
      created_by,
      player_a,
      player_b,
      current_turn_user_id,
      winner_id,
      turn_number,
      config,
      public_state,
      reward_title,
      reward_description,
      started_at
    ) values (
      v_couple_id,
      'ransom_ludo',
      'active',
      v_uid,
      v_uid,
      v_partner_id,
      v_uid,
      null,
      0,
      jsonb_build_object(
        'track_length', 28,
        'home_length', 4,
        'tokens_per_player', 3,
        'safe_squares', jsonb_build_array(4, 11, 18, 25),
        'start_squares', jsonb_build_object(
          v_uid::text, 4,
          v_partner_id::text, 18
        )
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
      v_title,
      v_desc,
      now()
    )
    returning * into v_session;
  end if;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 3. ROLL SERVER-GENERATED DIE (no client-supplied roll value)
-- ------------------------------------------------------------
create or replace function public.roll_ludo_die(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_opponent_id uuid;
  v_state jsonb;
  v_phase text;
  v_my_tokens jsonb;
  v_prev_sixes integer;
  v_next_sixes integer;
  v_die integer;
  v_legal jsonb;
  v_forfeited boolean := false;
  v_auto_passed boolean := false;
  v_next_turn integer;
  v_next_phase text;
  v_next_player uuid;
  v_next_die jsonb;
  v_next_legal jsonb;
  v_result jsonb;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'ransom_ludo' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_phase := coalesce(v_state->>'phase', 'awaiting_roll');

  if v_phase <> 'awaiting_roll' or jsonb_typeof(v_state->'pending_die') = 'number' then
    raise exception 'Roll is not allowed right now';
  end if;

  v_opponent_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_my_tokens := coalesce(v_state->'tokens'->(v_uid::text), jsonb_build_array(-1, -1, -1));
  v_prev_sixes := coalesce((v_state->>'consecutive_sixes')::integer, 0);

  v_die := public.ludo_roll_die();

  if v_die = 6 then
    v_next_sixes := v_prev_sixes + 1;
  else
    v_next_sixes := 0;
  end if;

  if v_next_sixes >= 3 then
    -- 3rd consecutive 6 forfeits the turn to prevent infinite loops.
    v_forfeited := true;
    v_auto_passed := true;
    v_legal := '[]'::jsonb;
    v_next_phase := 'awaiting_roll';
    v_next_player := v_opponent_id;
    v_next_die := 'null'::jsonb;
    v_next_legal := '[]'::jsonb;
    v_next_sixes := 0;
  else
    v_legal := public.ludo_legal_tokens(v_my_tokens, v_die);
    if jsonb_array_length(v_legal) = 0 then
      v_auto_passed := true;
      v_next_phase := 'awaiting_roll';
      v_next_player := v_opponent_id;
      v_next_die := 'null'::jsonb;
      v_next_legal := '[]'::jsonb;
      v_next_sixes := 0;
    else
      v_next_phase := 'awaiting_move';
      v_next_player := v_uid;
      v_next_die := to_jsonb(v_die);
      v_next_legal := v_legal;
    end if;
  end if;

  v_next_turn := v_session.turn_number + 1;
  v_result := jsonb_build_object(
    'die', v_die,
    'forfeited', v_forfeited,
    'reason', case when v_forfeited then 'three_sixes' else null end,
    'legal_tokens', v_legal,
    'auto_passed', v_auto_passed
  );

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'roll',
    '{}'::jsonb,
    v_result
  )
  returning * into v_move;

  v_state := jsonb_set(v_state, '{phase}', to_jsonb(v_next_phase), true);
  v_state := jsonb_set(v_state, '{pending_die}', v_next_die, true);
  v_state := jsonb_set(v_state, '{legal_tokens}', v_next_legal, true);
  v_state := jsonb_set(v_state, '{consecutive_sixes}', to_jsonb(v_next_sixes), true);
  v_state := jsonb_set(
    v_state,
    '{last_roll}',
    jsonb_build_object(
      'actor_id', v_uid,
      'die', v_die,
      'forfeited', v_forfeited,
      'auto_passed', v_auto_passed,
      'turn_number', v_next_turn
    ),
    true
  );

  update public.game_sessions
  set
    current_turn_user_id = v_next_player,
    turn_number = v_next_turn,
    updated_at = now(),
    public_state = v_state
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. MOVE A LEGAL TOKEN (exact-finish, safe squares, captures)
-- ------------------------------------------------------------
create or replace function public.move_ludo_token(
  p_session_id uuid,
  p_token_index integer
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
  v_opponent_id uuid;
  v_state jsonb;
  v_phase text;
  v_die integer;
  v_my_tokens jsonb;
  v_opp_tokens jsonb;
  v_my_start integer;
  v_opp_start integer;
  v_cur_pos integer;
  v_new_pos integer;
  v_breakout boolean := false;
  v_finished boolean := false;
  v_global_sq integer;
  v_safe_squares integer[] := array[4, 11, 18, 25];
  v_idx integer;
  v_opp_pos integer;
  v_opp_global integer;
  v_captured jsonb := '[]'::jsonb;
  v_held_ransoms jsonb;
  v_victim_ransoms jsonb;
  v_my_ransoms jsonb;
  v_all_done boolean := true;
  v_won boolean := false;
  v_bonus_turn boolean := false;
  v_next_phase text;
  v_next_player uuid;
  v_next_sixes integer;
  v_next_turn integer;
  v_result jsonb;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  if p_token_index is null or p_token_index not in (0, 1, 2) then
    raise exception 'Token index must be 0, 1, or 2';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'ransom_ludo' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_phase := coalesce(v_state->>'phase', 'awaiting_roll');

  if v_phase <> 'awaiting_move' or jsonb_typeof(v_state->'pending_die') <> 'number' then
    raise exception 'Roll the die before moving a token';
  end if;

  v_die := (v_state->>'pending_die')::integer;
  if v_die < 1 or v_die > 6 then
    raise exception 'Invalid pending die value';
  end if;

  v_opponent_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_my_tokens := coalesce(v_state->'tokens'->(v_uid::text), jsonb_build_array(-1, -1, -1));
  v_opp_tokens := coalesce(v_state->'tokens'->(v_opponent_id::text), jsonb_build_array(-1, -1, -1));
  v_my_start := coalesce((v_session.config->'start_squares'->>(v_uid::text))::integer, case when v_session.player_a = v_uid then 4 else 18 end);
  v_opp_start := coalesce((v_session.config->'start_squares'->>(v_opponent_id::text))::integer, case when v_session.player_a = v_opponent_id then 4 else 18 end);
  v_held_ransoms := coalesce(v_state->'held_ransoms', '{}'::jsonb);
  v_next_sixes := coalesce((v_state->>'consecutive_sixes')::integer, 0);

  v_cur_pos := (v_my_tokens->>p_token_index)::integer;

  if v_cur_pos = -1 then
    if v_die <> 6 then
      raise exception 'Need a 6 to move a token out of yard';
    end if;
    v_new_pos := 0;
  elsif v_cur_pos = -2 then
    if v_die <> 6 then
      raise exception 'Need a 6 to break out of ransom hold';
    end if;
    v_new_pos := 0;
    v_breakout := true;
  elsif v_cur_pos >= 0 and v_cur_pos < 32 then
    if v_cur_pos + v_die > 32 then
      raise exception 'Exact roll required to reach home';
    end if;
    v_new_pos := v_cur_pos + v_die;
  else
    raise exception 'Token is already finished';
  end if;

  v_finished := (v_new_pos = 32);
  v_my_tokens := jsonb_set(v_my_tokens, array[p_token_index::text], to_jsonb(v_new_pos), false);

  -- Clear held ransom entry on free breakout with a 6.
  if v_breakout then
    v_my_ransoms := coalesce(v_held_ransoms->(v_uid::text), '{}'::jsonb) - (p_token_index::text);
    v_held_ransoms := jsonb_set(v_held_ransoms, array[v_uid::text], v_my_ransoms, true);
  end if;

  -- Check captures strictly on outer non-safe squares (0..27 relative).
  if v_new_pos >= 0 and v_new_pos <= 27 then
    v_global_sq := (v_my_start + v_new_pos) % 28;
    if not (v_global_sq = any(v_safe_squares)) then
      v_victim_ransoms := coalesce(v_held_ransoms->(v_opponent_id::text), '{}'::jsonb);
      for v_idx in 0..2 loop
        v_opp_pos := (v_opp_tokens->>v_idx)::integer;
        if v_opp_pos >= 0 and v_opp_pos <= 27 then
          v_opp_global := (v_opp_start + v_opp_pos) % 28;
          if v_opp_global = v_global_sq then
            v_opp_tokens := jsonb_set(v_opp_tokens, array[v_idx::text], to_jsonb(-2), false);
            v_captured := v_captured || to_jsonb(v_idx);
            v_victim_ransoms := jsonb_set(
              v_victim_ransoms,
              array[v_idx::text],
              jsonb_build_object(
                'status', 'pending_prompt',
                'prompt', null,
                'set_by', v_uid,
                'square', v_global_sq,
                'at', now()
              ),
              true
            );
          end if;
        end if;
      end loop;
      if jsonb_array_length(v_captured) > 0 then
        v_held_ransoms := jsonb_set(v_held_ransoms, array[v_opponent_id::text], v_victim_ransoms, true);
      end if;
    end if;
  end if;

  -- Check win condition: all 3 tokens reached home (32).
  for v_idx in 0..2 loop
    if (v_my_tokens->>v_idx)::integer <> 32 then
      v_all_done := false;
    end if;
  end loop;
  v_won := v_all_done;

  v_state := jsonb_set(v_state, array['tokens', v_uid::text], v_my_tokens, true);
  v_state := jsonb_set(v_state, array['tokens', v_opponent_id::text], v_opp_tokens, true);
  v_state := jsonb_set(v_state, '{held_ransoms}', v_held_ransoms, true);
  v_state := jsonb_set(v_state, '{pending_die}', 'null'::jsonb, true);
  v_state := jsonb_set(v_state, '{legal_tokens}', '[]'::jsonb, true);

  if v_won then
    v_next_phase := 'completed';
    v_next_player := null;
    v_next_sixes := 0;
    v_bonus_turn := false;
    v_state := jsonb_set(v_state, '{pending_ransom}', 'null'::jsonb, true);
  elsif jsonb_array_length(v_captured) > 0 then
    v_next_phase := 'awaiting_ransom_prompt';
    v_next_player := v_uid;
    v_bonus_turn := true;
    v_state := jsonb_set(
      v_state,
      '{pending_ransom}',
      jsonb_build_object(
        'victim_id', v_opponent_id,
        'token_indices', v_captured,
        'square', v_global_sq
      ),
      true
    );
  elsif v_die = 6 then
    v_next_phase := 'awaiting_roll';
    v_next_player := v_uid;
    v_bonus_turn := true;
    v_state := jsonb_set(v_state, '{pending_ransom}', 'null'::jsonb, true);
  else
    v_next_phase := 'awaiting_roll';
    v_next_player := v_opponent_id;
    v_next_sixes := 0;
    v_bonus_turn := false;
    v_state := jsonb_set(v_state, '{pending_ransom}', 'null'::jsonb, true);
  end if;

  v_state := jsonb_set(v_state, '{phase}', to_jsonb(v_next_phase), true);
  v_state := jsonb_set(v_state, '{consecutive_sixes}', to_jsonb(v_next_sixes), true);

  v_next_turn := v_session.turn_number + 1;
  v_result := jsonb_build_object(
    'from_pos', v_cur_pos,
    'to_pos', v_new_pos,
    'die', v_die,
    'breakout', v_breakout,
    'finished', v_finished,
    'captured_tokens', v_captured,
    'bonus_turn', v_bonus_turn,
    'won', v_won
  );

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'move',
    jsonb_build_object('token_index', p_token_index, 'die', v_die),
    v_result
  )
  returning * into v_move;

  update public.game_sessions
  set
    status = case when v_won then 'completed' else 'active' end,
    current_turn_user_id = v_next_player,
    winner_id = case when v_won then v_uid else null end,
    turn_number = v_next_turn,
    completed_at = case when v_won then now() else null end,
    updated_at = now(),
    public_state = v_state
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- ------------------------------------------------------------
-- 5. SET RANSOM PROMPT AFTER A CAPTURE (keeps capture bonus turn)
-- ------------------------------------------------------------
create or replace function public.set_ludo_ransom(
  p_session_id uuid,
  p_prompt text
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
  v_pending jsonb;
  v_victim_id uuid;
  v_indices jsonb;
  v_prompt text;
  v_held_ransoms jsonb;
  v_victim_ransoms jsonb;
  v_elem jsonb;
  v_idx_text text;
  v_existing jsonb;
  v_log jsonb;
  v_new_log jsonb := '[]'::jsonb;
  v_log_len integer;
  v_start_offset integer;
  v_i integer;
  v_next_turn integer;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  v_prompt := nullif(btrim(coalesce(p_prompt, '')), '');
  if v_prompt is null then
    raise exception 'Ransom prompt is required';
  end if;
  if char_length(v_prompt) > 120 then
    raise exception 'Ransom prompt must be 120 characters or fewer';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'ransom_ludo' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_ransom_prompt' then
    raise exception 'No ransom prompt is pending';
  end if;

  v_pending := v_state->'pending_ransom';
  if v_pending is null or jsonb_typeof(v_pending) <> 'object' then
    raise exception 'Pending ransom state is missing';
  end if;

  v_victim_id := (v_pending->>'victim_id')::uuid;
  v_indices := coalesce(v_pending->'token_indices', '[]'::jsonb);
  v_held_ransoms := coalesce(v_state->'held_ransoms', '{}'::jsonb);
  v_victim_ransoms := coalesce(v_held_ransoms->(v_victim_id::text), '{}'::jsonb);

  for v_elem in select * from jsonb_array_elements(v_indices)
  loop
    v_idx_text := v_elem #>> '{}';
    v_existing := coalesce(v_victim_ransoms->v_idx_text, '{}'::jsonb);
    v_victim_ransoms := jsonb_set(
      v_victim_ransoms,
      array[v_idx_text],
      v_existing || jsonb_build_object(
        'status', 'held',
        'prompt', v_prompt,
        'set_by', v_uid,
        'set_at', now()
      ),
      true
    );
  end loop;

  v_held_ransoms := jsonb_set(v_held_ransoms, array[v_victim_id::text], v_victim_ransoms, true);

  v_log := coalesce(v_state->'ransom_log', '[]'::jsonb);
  v_log := v_log || jsonb_build_array(
    jsonb_build_object(
      'action', 'set',
      'by_id', v_uid,
      'victim_id', v_victim_id,
      'token_indices', v_indices,
      'prompt', v_prompt,
      'at', now()
    )
  );
  v_log_len := jsonb_array_length(v_log);
  v_start_offset := greatest(0, v_log_len - 20);
  for v_i in v_start_offset..(v_log_len - 1) loop
    v_new_log := v_new_log || jsonb_build_array(v_log->v_i);
  end loop;

  v_state := jsonb_set(v_state, '{held_ransoms}', v_held_ransoms, true);
  v_state := jsonb_set(v_state, '{ransom_log}', v_new_log, true);
  v_state := jsonb_set(v_state, '{pending_ransom}', 'null'::jsonb, true);
  v_state := jsonb_set(v_state, '{phase}', to_jsonb('awaiting_roll'::text), true);

  v_next_turn := v_session.turn_number + 1;

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'ransom_set',
    jsonb_build_object('prompt', v_prompt, 'token_indices', v_indices),
    jsonb_build_object('victim_id', v_victim_id, 'status', 'held')
  )
  returning * into v_move;

  update public.game_sessions
  set
    turn_number = v_next_turn,
    updated_at = now(),
    public_state = v_state
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- ------------------------------------------------------------
-- 6. ACCEPT/FULFILL RANSOM PROMPT TO RELEASE TOKEN TO YARD (-1)
-- ------------------------------------------------------------
create or replace function public.release_ludo_ransom(
  p_session_id uuid,
  p_token_index integer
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
  v_my_tokens jsonb;
  v_cur_pos integer;
  v_held_ransoms jsonb;
  v_my_ransoms jsonb;
  v_entry jsonb;
  v_prompt text;
  v_log jsonb;
  v_new_log jsonb := '[]'::jsonb;
  v_log_len integer;
  v_start_offset integer;
  v_i integer;
  v_next_turn integer;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  if p_token_index is null or p_token_index not in (0, 1, 2) then
    raise exception 'Token index must be 0, 1, or 2';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'ransom_ludo' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_roll' then
    raise exception 'Ransom can only be accepted before rolling';
  end if;

  v_my_tokens := coalesce(v_state->'tokens'->(v_uid::text), jsonb_build_array(-1, -1, -1));
  v_cur_pos := (v_my_tokens->>p_token_index)::integer;
  if v_cur_pos <> -2 then
    raise exception 'Token is not in ransom hold';
  end if;

  v_held_ransoms := coalesce(v_state->'held_ransoms', '{}'::jsonb);
  v_my_ransoms := coalesce(v_held_ransoms->(v_uid::text), '{}'::jsonb);
  v_entry := v_my_ransoms->(p_token_index::text);
  if v_entry is null or coalesce(v_entry->>'status', '') <> 'held' then
    raise exception 'Waiting for partner to set the ransom prompt';
  end if;

  v_prompt := v_entry->>'prompt';
  v_my_tokens := jsonb_set(v_my_tokens, array[p_token_index::text], to_jsonb(-1), false);
  v_my_ransoms := v_my_ransoms - (p_token_index::text);
  v_held_ransoms := jsonb_set(v_held_ransoms, array[v_uid::text], v_my_ransoms, true);

  v_log := coalesce(v_state->'ransom_log', '[]'::jsonb);
  v_log := v_log || jsonb_build_array(
    jsonb_build_object(
      'action', 'accepted',
      'by_id', v_uid,
      'victim_id', v_uid,
      'token_indices', jsonb_build_array(p_token_index),
      'prompt', v_prompt,
      'at', now()
    )
  );
  v_log_len := jsonb_array_length(v_log);
  v_start_offset := greatest(0, v_log_len - 20);
  for v_i in v_start_offset..(v_log_len - 1) loop
    v_new_log := v_new_log || jsonb_build_array(v_log->v_i);
  end loop;

  v_state := jsonb_set(v_state, array['tokens', v_uid::text], v_my_tokens, true);
  v_state := jsonb_set(v_state, '{held_ransoms}', v_held_ransoms, true);
  v_state := jsonb_set(v_state, '{ransom_log}', v_new_log, true);

  v_next_turn := v_session.turn_number + 1;

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'ransom_release',
    jsonb_build_object('token_index', p_token_index),
    jsonb_build_object('to_pos', -1, 'prompt', v_prompt)
  )
  returning * into v_move;

  update public.game_sessions
  set
    turn_number = v_next_turn,
    updated_at = now(),
    public_state = v_state
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- ------------------------------------------------------------
-- 7. EXPLICIT FUNCTION GRANTS (zero public, zero anon)
-- ------------------------------------------------------------
revoke all on function public.ludo_roll_die() from public, anon, authenticated;
revoke all on function public.ludo_legal_tokens(jsonb, integer) from public, anon, authenticated;

revoke all on function public.roll_ludo_die(uuid) from public, anon, authenticated;
revoke all on function public.move_ludo_token(uuid, integer) from public, anon, authenticated;
revoke all on function public.set_ludo_ransom(uuid, text) from public, anon, authenticated;
revoke all on function public.release_ludo_ransom(uuid, integer) from public, anon, authenticated;

grant execute on function public.roll_ludo_die(uuid) to authenticated;
grant execute on function public.move_ludo_token(uuid, integer) to authenticated;
grant execute on function public.set_ludo_ransom(uuid, text) to authenticated;
grant execute on function public.release_ludo_ransom(uuid, integer) to authenticated;

-- Re-assert Stage 5 grant on create_game_session (replaced above).
revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
grant execute on function public.create_game_session(text, text, text) to authenticated;

commit;
-- <<< END supabase/v3_5_stage6_ransom_ludo.sql
