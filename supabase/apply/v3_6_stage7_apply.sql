-- ============================================================
-- GENERATED FILE: supabase/apply/v3_6_stage7_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_6_stage7_empire.sql
-- ============================================================
-- >>> START supabase/v3_6_stage7_empire.sql
-- ============================================================
-- AEORBOUND: STAGE 7 (v3.6) OUR LITTLE EMPIRE
-- File: supabase/v3_6_stage7_empire.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Supabase Dashboard verification steps for aeorbound-dev:
--   1. Run supabase/apply/v3_6_stage7_apply.sql in SQL Editor.
--   2. Run supabase/apply/v3_6_stage7_test.sql in SQL Editor (rolls back).
--   3. Confirm supabase/tests/schema_lint.sql passes with zero errors.
--   4. Confirm supabase/tests/generated_cross_couple_attack_test.sql passes.
--   5. Keep game_sessions, game_moves, and game_secrets out of
--      supabase_realtime. Live turn pings reuse the private
--      games-<couple_id> Broadcast channel from Stage 5.
--
-- Board model (16-tile 5x5 perimeter loop, indices 0..15):
--   - 0: Start / Payday Corner (+200 on pass or land)
--   - 1, 2, 4, 5, 7, 9, 11, 12, 14, 15: 10 upgradeable properties (L1..L3)
--   - 3, 10: Match card tiles (shuffled deck in game_secrets)
--   - 6, 13: Surprise card tiles (shuffled deck in game_secrets)
--   - 8: Pause Garden rest tile (+40 tea stipend)
--
-- Economy & win condition:
--   - Starting cash: 600 each
--   - Start pass/land bonus: +200
--   - Rest stipend: +40
--   - Target net worth (cash + property/upgrade investment): 1600
--   - Bankruptcy: unable to pay rent or fixed card fee -> opponent wins
--   - Turn cap: 32 resolved turns (16 per player) -> deterministic tie-breaker:
--     net worth -> cash -> properties owned -> player_b
--
-- Security & anti-cheat rules:
--   - Dice rolls and Fisher-Yates deck shuffles use unbiased rejection
--     sampling over extensions.gen_random_bytes. Clients never supply
--     roll values, card ids, prices, rents, or cash deltas.
--   - Shuffled Match and Surprise decks live strictly in public.game_secrets
--     (zero RLS policies, zero client privileges).
--   - Every mutating RPC is SECURITY DEFINER with
--     set search_path = public, pg_temp and locks the session row
--     with SELECT ... FOR UPDATE.
--   - All internal helpers revoke EXECUTE from public, anon, authenticated.
--   - create_game_session now accepts all three hub games:
--     'buried_treasure', 'ransom_ludo', and 'our_little_empire'.
--   - Rewards reuse Stage 5 claim_game_reward() and Stage 1 public.coupons
--     without modifying coupons RLS.
-- ============================================================

begin;

-- Ensure pgcrypto exists in extensions schema for CSPRNG randomness.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------
-- 1. INTERNAL HELPERS (zero client EXECUTE privileges)
-- ------------------------------------------------------------

-- Unbiased integer in [0, p_max - 1] using rejection sampling over
-- extensions.gen_random_bytes. Supports 1 <= p_max <= 256.
create or replace function public.empire_random_int(p_max integer)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer;
  v_bytes bytea;
  v_idx integer;
  v_byte integer;
begin
  if p_max is null or p_max < 1 or p_max > 256 then
    raise exception 'empire_random_int p_max must be between 1 and 256';
  end if;

  if p_max = 1 then
    return 0;
  end if;

  v_limit := 256 - (256 % p_max);

  loop
    v_bytes := extensions.gen_random_bytes(8);
    for v_idx in 0..7 loop
      v_byte := get_byte(v_bytes, v_idx);
      if v_byte < v_limit then
        return v_byte % p_max;
      end if;
    end loop;
  end loop;
end;
$$;

-- Unbiased Fisher-Yates shuffle over a text array using empire_random_int.
create or replace function public.empire_shuffle_array(p_items text[])
returns text[]
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_arr text[] := p_items;
  v_len integer := coalesce(array_length(p_items, 1), 0);
  v_i integer;
  v_j integer;
  v_tmp text;
begin
  if v_len <= 1 then
    return coalesce(v_arr, array[]::text[]);
  end if;

  for v_i in reverse v_len..2 loop
    v_j := public.empire_random_int(v_i) + 1;
    if v_j <> v_i then
      v_tmp := v_arr[v_i];
      v_arr[v_i] := v_arr[v_j];
      v_arr[v_j] := v_tmp;
    end if;
  end loop;

  return v_arr;
end;
$$;

-- Authoritative server-side metadata for all 16 board tiles (0..15).
create or replace function public.empire_tile_meta(p_index integer)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
begin
  case p_index
    when 0 then
      return jsonb_build_object('index', 0, 'kind', 'start', 'bonus', 200);
    when 1 then
      return jsonb_build_object(
        'index', 1, 'kind', 'property', 'price', 120,
        'rents', jsonb_build_array(50, 100, 170),
        'upgrades', jsonb_build_array(80, 120)
      );
    when 2 then
      return jsonb_build_object(
        'index', 2, 'kind', 'property', 'price', 140,
        'rents', jsonb_build_array(60, 120, 200),
        'upgrades', jsonb_build_array(90, 130)
      );
    when 3 then
      return jsonb_build_object('index', 3, 'kind', 'match');
    when 4 then
      return jsonb_build_object(
        'index', 4, 'kind', 'property', 'price', 160,
        'rents', jsonb_build_array(70, 140, 230),
        'upgrades', jsonb_build_array(100, 140)
      );
    when 5 then
      return jsonb_build_object(
        'index', 5, 'kind', 'property', 'price', 180,
        'rents', jsonb_build_array(80, 160, 260),
        'upgrades', jsonb_build_array(110, 150)
      );
    when 6 then
      return jsonb_build_object('index', 6, 'kind', 'surprise');
    when 7 then
      return jsonb_build_object(
        'index', 7, 'kind', 'property', 'price', 200,
        'rents', jsonb_build_array(90, 180, 290),
        'upgrades', jsonb_build_array(120, 160)
      );
    when 8 then
      return jsonb_build_object('index', 8, 'kind', 'rest', 'bonus', 40);
    when 9 then
      return jsonb_build_object(
        'index', 9, 'kind', 'property', 'price', 220,
        'rents', jsonb_build_array(100, 200, 320),
        'upgrades', jsonb_build_array(130, 170)
      );
    when 10 then
      return jsonb_build_object('index', 10, 'kind', 'match');
    when 11 then
      return jsonb_build_object(
        'index', 11, 'kind', 'property', 'price', 240,
        'rents', jsonb_build_array(110, 220, 350),
        'upgrades', jsonb_build_array(140, 180)
      );
    when 12 then
      return jsonb_build_object(
        'index', 12, 'kind', 'property', 'price', 260,
        'rents', jsonb_build_array(120, 240, 380),
        'upgrades', jsonb_build_array(150, 190)
      );
    when 13 then
      return jsonb_build_object('index', 13, 'kind', 'surprise');
    when 14 then
      return jsonb_build_object(
        'index', 14, 'kind', 'property', 'price', 280,
        'rents', jsonb_build_array(130, 260, 410),
        'upgrades', jsonb_build_array(160, 200)
      );
    when 15 then
      return jsonb_build_object(
        'index', 15, 'kind', 'property', 'price', 300,
        'rents', jsonb_build_array(140, 280, 440),
        'upgrades', jsonb_build_array(170, 210)
      );
    else
      raise exception 'Invalid Empire tile index: %', p_index;
  end case;
end;
$$;

-- Sum of invested property value + cash for a player.
create or replace function public.empire_net_worth(
  p_cash integer,
  p_properties jsonb,
  p_owner text
)
returns integer
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_val integer := coalesce(p_cash, 0);
  v_rec record;
begin
  if p_properties is null or jsonb_typeof(p_properties) <> 'object' then
    return v_val;
  end if;

  for v_rec in select key, value from jsonb_each(p_properties) loop
    if v_rec.value->>'owner' = p_owner then
      v_val := v_val + coalesce((v_rec.value->>'invested')::integer, 0);
    end if;
  end loop;

  return v_val;
end;
$$;

-- Number of properties owned by a player.
create or replace function public.empire_property_count(
  p_properties jsonb,
  p_owner text
)
returns integer
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_cnt integer := 0;
  v_rec record;
begin
  if p_properties is null or jsonb_typeof(p_properties) <> 'object' then
    return 0;
  end if;

  for v_rec in select key, value from jsonb_each(p_properties) loop
    if v_rec.value->>'owner' = p_owner then
      v_cnt := v_cnt + 1;
    end if;
  end loop;

  return v_cnt;
end;
$$;

-- Draw next card from a hidden deck row in public.game_secrets, auto-reshuffling
-- with unbiased CSPRNG Fisher-Yates when exhausted.
create or replace function public.empire_draw_card(
  p_session_id uuid,
  p_couple_id uuid,
  p_player_a uuid,
  p_deck_kind text
)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_base_cards text[];
  v_secret public.game_secrets;
  v_deck jsonb;
  v_index integer;
  v_len integer;
  v_card text;
  v_shuffled text[];
begin
  if p_deck_kind = 'empire_match_deck' then
    v_base_cards := array['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'];
  elsif p_deck_kind = 'empire_surprise_deck' then
    v_base_cards := array['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
  else
    raise exception 'Unknown Empire deck kind: %', p_deck_kind;
  end if;

  select * into v_secret
  from public.game_secrets
  where session_id = p_session_id
    and owner_id = p_player_a
    and secret_kind = p_deck_kind
  for update;

  if not found then
    v_shuffled := public.empire_shuffle_array(v_base_cards);
    v_card := v_shuffled[1];
    insert into public.game_secrets (
      session_id,
      couple_id,
      owner_id,
      secret_kind,
      secret_data
    ) values (
      p_session_id,
      p_couple_id,
      p_player_a,
      p_deck_kind,
      jsonb_build_object(
        'deck', to_jsonb(v_shuffled),
        'index', 1,
        'reshuffles', 0
      )
    )
    on conflict (session_id, owner_id, secret_kind) do update
    set secret_data = excluded.secret_data,
        locked_at = now();
    return v_card;
  end if;

  v_deck := coalesce(v_secret.secret_data->'deck', '[]'::jsonb);
  v_index := coalesce((v_secret.secret_data->>'index')::integer, 0);
  v_len := case when jsonb_typeof(v_deck) = 'array' then jsonb_array_length(v_deck) else 0 end;

  if v_len = 0 or v_index >= v_len then
    v_shuffled := public.empire_shuffle_array(v_base_cards);
    v_card := v_shuffled[1];
    update public.game_secrets
    set secret_data = jsonb_build_object(
          'deck', to_jsonb(v_shuffled),
          'index', 1,
          'reshuffles', coalesce((v_secret.secret_data->>'reshuffles')::integer, 0) + 1
        ),
        locked_at = now()
    where id = v_secret.id;
    return v_card;
  end if;

  v_card := v_deck->>v_index;
  update public.game_secrets
  set secret_data = jsonb_set(v_secret.secret_data, '{index}', to_jsonb(v_index + 1), true)
  where id = v_secret.id;

  return v_card;
end;
$$;

-- Append a concise event entry to public_state.log (keeps latest 20 entries).
create or replace function public.empire_append_log(
  p_state jsonb,
  p_entry jsonb
)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_log jsonb := coalesce(p_state->'log', '[]'::jsonb);
  v_len integer;
  v_start integer;
  v_i integer;
  v_out jsonb := '[]'::jsonb;
begin
  v_log := v_log || jsonb_build_array(p_entry);
  v_len := jsonb_array_length(v_log);
  v_start := greatest(0, v_len - 20);
  for v_i in v_start..(v_len - 1) loop
    v_out := v_out || jsonb_build_array(v_log->v_i);
  end loop;
  return jsonb_set(p_state, '{log}', v_out, true);
end;
$$;

-- Evaluate net worth standings and deterministic win condition:
--   1. Bankruptcy -> non-bankrupt player wins immediately
--   2. Target net worth reached (>= p_target) -> winner via tie-breaker
--   3. Turn cap reached (>= p_turn_cap) -> winner via tie-breaker
-- Tie-breaker: net worth -> cash -> properties owned -> player_b.
create or replace function public.empire_evaluate_winner(
  p_state jsonb,
  p_player_a uuid,
  p_player_b uuid,
  p_turns_taken integer,
  p_target integer,
  p_turn_cap integer,
  p_bankrupt_id uuid default null
)
returns jsonb
language plpgsql
immutable
security definer
set search_path = public, pg_temp
as $$
declare
  v_a_key text := p_player_a::text;
  v_b_key text := p_player_b::text;
  v_cash_a integer := coalesce((p_state->'cash'->>v_a_key)::integer, 0);
  v_cash_b integer := coalesce((p_state->'cash'->>v_b_key)::integer, 0);
  v_props jsonb := coalesce(p_state->'properties', '{}'::jsonb);
  v_nw_a integer := public.empire_net_worth(v_cash_a, v_props, v_a_key);
  v_nw_b integer := public.empire_net_worth(v_cash_b, v_props, v_b_key);
  v_cnt_a integer := public.empire_property_count(v_props, v_a_key);
  v_cnt_b integer := public.empire_property_count(v_props, v_b_key);
  v_winner uuid := null;
  v_reason text := null;
begin
  if p_bankrupt_id is not null then
    v_winner := case when p_bankrupt_id = p_player_a then p_player_b else p_player_a end;
    v_reason := 'bankruptcy';
  elsif v_nw_a >= p_target or v_nw_b >= p_target then
    v_reason := 'net_worth_goal';
    if v_nw_a > v_nw_b then
      v_winner := p_player_a;
    elsif v_nw_b > v_nw_a then
      v_winner := p_player_b;
    elsif v_cash_a > v_cash_b then
      v_winner := p_player_a;
    elsif v_cash_b > v_cash_a then
      v_winner := p_player_b;
    elsif v_cnt_a > v_cnt_b then
      v_winner := p_player_a;
    else
      v_winner := p_player_b;
    end if;
  elsif p_turns_taken >= p_turn_cap then
    v_reason := 'turn_cap';
    if v_nw_a > v_nw_b then
      v_winner := p_player_a;
    elsif v_nw_b > v_nw_a then
      v_winner := p_player_b;
    elsif v_cash_a > v_cash_b then
      v_winner := p_player_a;
    elsif v_cash_b > v_cash_a then
      v_winner := p_player_b;
    elsif v_cnt_a > v_cnt_b then
      v_winner := p_player_a;
    else
      v_winner := p_player_b;
    end if;
  end if;

  return jsonb_build_object(
    'winner_id', v_winner,
    'win_reason', v_reason,
    'net_worth', jsonb_build_object(v_a_key, v_nw_a, v_b_key, v_nw_b),
    'property_counts', jsonb_build_object(v_a_key, v_cnt_a, v_b_key, v_cnt_b)
  );
end;
$$;

-- Apply end-of-turn bookkeeping, recompute net_worth, check win condition,
-- persist game_moves row, and update game_sessions row.
create or replace function public.empire_finalize_turn(
  p_session public.game_sessions,
  p_actor_id uuid,
  p_state jsonb,
  p_move_type text,
  p_payload jsonb,
  p_result jsonb,
  p_bankrupt_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_target integer := coalesce((p_session.config->>'target_net_worth')::integer, 1600);
  v_turn_cap integer := coalesce((p_session.config->>'turn_cap')::integer, 32);
  v_turns_taken integer := coalesce((p_state->>'turns_taken')::integer, 0) + 1;
  v_opponent_id uuid := case when p_session.player_a = p_actor_id then p_session.player_b else p_session.player_a end;
  v_eval jsonb;
  v_winner_id uuid;
  v_win_reason text;
  v_next_turn integer := p_session.turn_number + 1;
  v_status text := 'active';
  v_next_player uuid := v_opponent_id;
  v_completed_at timestamptz := null;
  v_state jsonb := p_state;
  v_move public.game_moves;
  v_session public.game_sessions;
  v_result jsonb := p_result;
begin
  v_state := jsonb_set(v_state, '{turns_taken}', to_jsonb(v_turns_taken), true);
  v_state := jsonb_set(v_state, '{pending_tile}', 'null'::jsonb, true);
  v_state := jsonb_set(v_state, '{pending_action}', 'null'::jsonb, true);

  v_eval := public.empire_evaluate_winner(
    v_state,
    p_session.player_a,
    p_session.player_b,
    v_turns_taken,
    v_target,
    v_turn_cap,
    p_bankrupt_id
  );

  v_state := jsonb_set(v_state, '{net_worth}', v_eval->'net_worth', true);
  v_win_reason := nullif(v_eval->>'win_reason', '');

  if v_eval->>'winner_id' is not null then
    v_winner_id := (v_eval->>'winner_id')::uuid;
    v_status := 'completed';
    v_next_player := null;
    v_completed_at := now();
    v_state := jsonb_set(v_state, '{phase}', '"completed"'::jsonb, true);
    v_state := jsonb_set(v_state, '{win_reason}', to_jsonb(v_win_reason), true);
    v_result := v_result || jsonb_build_object(
      'won', true,
      'winner_id', v_winner_id,
      'win_reason', v_win_reason
    );
  else
    v_winner_id := null;
    v_state := jsonb_set(v_state, '{phase}', '"awaiting_roll"'::jsonb, true);
    v_result := v_result || jsonb_build_object('won', false);
  end if;

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session.id,
    p_session.couple_id,
    p_actor_id,
    v_next_turn,
    p_move_type,
    coalesce(p_payload, '{}'::jsonb),
    v_result
  )
  returning * into v_move;

  update public.game_sessions
  set
    status = v_status,
    current_turn_user_id = v_next_player,
    winner_id = v_winner_id,
    turn_number = v_next_turn,
    public_state = v_state,
    completed_at = v_completed_at,
    updated_at = now()
  where id = p_session.id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- ------------------------------------------------------------
-- 2. EXTEND create_game_session TO SUPPORT ALL 3 HUB GAMES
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
  v_match_deck text[];
  v_surprise_deck text[];
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before starting a game';
  end if;

  if p_kind is null or p_kind not in ('buried_treasure', 'ransom_ludo', 'our_little_empire') then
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
  elsif p_kind = 'ransom_ludo' then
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
      'our_little_empire',
      'active',
      v_uid,
      v_uid,
      v_partner_id,
      v_uid,
      null,
      0,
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
      v_title,
      v_desc,
      now()
    )
    returning * into v_session;

    -- Initialize CSPRNG-shuffled hidden Match and Surprise decks in game_secrets.
    v_match_deck := public.empire_shuffle_array(array['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
    v_surprise_deck := public.empire_shuffle_array(array['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']);

    insert into public.game_secrets (
      session_id,
      couple_id,
      owner_id,
      secret_kind,
      secret_data
    ) values
      (
        v_session.id,
        v_couple_id,
        v_uid,
        'empire_match_deck',
        jsonb_build_object('deck', to_jsonb(v_match_deck), 'index', 0, 'reshuffles', 0)
      ),
      (
        v_session.id,
        v_couple_id,
        v_uid,
        'empire_surprise_deck',
        jsonb_build_object('deck', to_jsonb(v_surprise_deck), 'index', 0, 'reshuffles', 0)
      );
  end if;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 3. ROLL SERVER DIE & RESOLVE LANDING TILE
-- ------------------------------------------------------------
create or replace function public.roll_empire_turn(p_session_id uuid)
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
  v_my_key text;
  v_opp_key text;
  v_state jsonb;
  v_phase text;
  v_start_bonus integer;
  v_rest_bonus integer;
  v_old_pos integer;
  v_die integer;
  v_sum integer;
  v_new_pos integer;
  v_passed_start boolean := false;
  v_cash_me integer;
  v_cash_opp integer;
  v_props jsonb;
  v_tile jsonb;
  v_tile_kind text;
  v_prop jsonb;
  v_price integer;
  v_level integer;
  v_rent integer;
  v_upgrade_cost integer;
  v_paid integer;
  v_bankrupt_id uuid := null;
  v_card_id text;
  v_card_delta_me integer := 0;
  v_card_delta_opp integer := 0;
  v_card_note text := null;
  v_card_upgraded_tile integer := null;
  v_min_level integer;
  v_rec record;
  v_owned_cnt integer;
  v_fee integer;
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

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'our_little_empire' then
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
  if v_phase <> 'awaiting_roll' then
    raise exception 'Finish your current tile decision before rolling again';
  end if;

  v_opponent_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;
  v_my_key := v_uid::text;
  v_opp_key := v_opponent_id::text;
  v_start_bonus := coalesce((v_session.config->>'start_bonus')::integer, 200);
  v_rest_bonus := coalesce((v_session.config->>'rest_bonus')::integer, 40);

  v_old_pos := coalesce((v_state->'positions'->>v_my_key)::integer, 0);
  v_cash_me := coalesce((v_state->'cash'->>v_my_key)::integer, 0);
  v_cash_opp := coalesce((v_state->'cash'->>v_opp_key)::integer, 0);
  v_props := coalesce(v_state->'properties', '{}'::jsonb);

  -- Unbiased CSPRNG die roll (1..6).
  v_die := public.empire_random_int(6) + 1;
  v_sum := v_old_pos + v_die;
  if v_sum >= 16 then
    v_passed_start := true;
    v_cash_me := v_cash_me + v_start_bonus;
  end if;
  v_new_pos := v_sum % 16;

  v_state := jsonb_set(v_state, array['positions', v_my_key], to_jsonb(v_new_pos), true);
  v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash_me), true);
  v_state := jsonb_set(
    v_state,
    '{last_roll}',
    jsonb_build_object(
      'actor_id', v_uid,
      'die', v_die,
      'from_tile', v_old_pos,
      'to_tile', v_new_pos,
      'passed_start', v_passed_start
    ),
    true
  );

  v_tile := public.empire_tile_meta(v_new_pos);
  v_tile_kind := v_tile->>'kind';
  v_result := jsonb_build_object(
    'die', v_die,
    'from_tile', v_old_pos,
    'to_tile', v_new_pos,
    'tile_kind', v_tile_kind,
    'passed_start', v_passed_start
  );

  -- Case A: Start / Payday tile (bonus already credited when v_sum >= 16)
  if v_tile_kind = 'start' then
    v_state := public.empire_append_log(
      v_state,
      jsonb_build_object('actor_id', v_uid, 'event', 'start', 'tile', v_new_pos, 'die', v_die, 'amount', case when v_passed_start then v_start_bonus else 0 end)
    );
    return public.empire_finalize_turn(
      v_session, v_uid, v_state, 'roll_start',
      jsonb_build_object('tile', v_new_pos),
      v_result, null
    );
  end if;

  -- Case B: Pause Garden (rest tile with cozy tea stipend)
  if v_tile_kind = 'rest' then
    v_cash_me := v_cash_me + v_rest_bonus;
    v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash_me), true);
    v_state := public.empire_append_log(
      v_state,
      jsonb_build_object('actor_id', v_uid, 'event', 'rest', 'tile', v_new_pos, 'die', v_die, 'amount', v_rest_bonus)
    );
    return public.empire_finalize_turn(
      v_session, v_uid, v_state, 'roll_rest',
      jsonb_build_object('tile', v_new_pos),
      v_result || jsonb_build_object('amount', v_rest_bonus), null
    );
  end if;

  -- Case C: Match or Surprise hidden card deck
  if v_tile_kind in ('match', 'surprise') then
    v_card_id := public.empire_draw_card(
      v_session.id,
      v_session.couple_id,
      v_session.player_a,
      case when v_tile_kind = 'match' then 'empire_match_deck' else 'empire_surprise_deck' end
    );

    if v_card_id = 'm1' then
      v_card_delta_me := 90;
      v_card_delta_opp := 90;
    elsif v_card_id = 'm2' then
      v_card_delta_me := 120;
    elsif v_card_id = 'm3' then
      v_card_delta_me := 100;
      v_card_delta_opp := 50;
    elsif v_card_id = 'm4' then
      v_card_delta_me := 140;
    elsif v_card_id = 'm5' then
      v_card_delta_me := 110;
      v_card_delta_opp := 110;
    elsif v_card_id = 'm6' then
      -- Move to Payday Corner and collect Start bonus
      v_new_pos := 0;
      v_state := jsonb_set(v_state, array['positions', v_my_key], to_jsonb(0), true);
      v_card_delta_me := v_start_bonus;
      v_card_note := 'moved_start';
    elsif v_card_id = 'm7' then
      -- Free upgrade on lowest-level owned property below level 3, else +100
      v_min_level := 99;
      for v_rec in select key, value from jsonb_each(v_props) loop
        if v_rec.value->>'owner' = v_my_key and coalesce((v_rec.value->>'level')::integer, 1) < 3 then
          if coalesce((v_rec.value->>'level')::integer, 1) < v_min_level
             or (coalesce((v_rec.value->>'level')::integer, 1) = v_min_level
                 and (v_card_upgraded_tile is null or v_rec.key::integer < v_card_upgraded_tile)) then
            v_min_level := coalesce((v_rec.value->>'level')::integer, 1);
            v_card_upgraded_tile := v_rec.key::integer;
          end if;
        end if;
      end loop;
      if v_card_upgraded_tile is not null then
        v_prop := v_props->(v_card_upgraded_tile::text);
        v_level := coalesce((v_prop->>'level')::integer, 1);
        v_upgrade_cost := (public.empire_tile_meta(v_card_upgraded_tile)->'upgrades'->>(v_level - 1))::integer;
        v_prop := jsonb_set(v_prop, '{level}', to_jsonb(v_level + 1), true);
        v_prop := jsonb_set(v_prop, '{invested}', to_jsonb(coalesce((v_prop->>'invested')::integer, 0) + v_upgrade_cost), true);
        v_props := jsonb_set(v_props, array[v_card_upgraded_tile::text], v_prop, true);
        v_state := jsonb_set(v_state, '{properties}', v_props, true);
        v_card_note := 'free_upgrade';
      else
        v_card_delta_me := 100;
      end if;
    elsif v_card_id = 'm8' then
      v_card_delta_me := 80;
      v_card_delta_opp := 40;
    elsif v_card_id = 's1' then
      v_card_delta_me := 150;
    elsif v_card_id = 's2' then
      if v_cash_me < 100 then
        v_card_delta_me := -v_cash_me;
        v_bankrupt_id := v_uid;
      else
        v_card_delta_me := -100;
      end if;
    elsif v_card_id = 's3' then
      if v_cash_me < 80 then
        v_paid := v_cash_me;
        v_card_delta_me := -v_paid;
        v_card_delta_opp := v_paid;
        v_bankrupt_id := v_uid;
      else
        v_card_delta_me := -80;
        v_card_delta_opp := 80;
      end if;
    elsif v_card_id = 's4' then
      -- Capped transfer from partner so off-turn player is never bankrupted.
      v_paid := least(v_cash_opp, 80);
      v_card_delta_me := v_paid;
      v_card_delta_opp := -v_paid;
    elsif v_card_id = 's5' then
      -- Shortcut to Pause Garden (tile 8); collect Start bonus if wrapping past 0.
      if v_new_pos > 8 then
        v_card_delta_me := v_start_bonus + v_rest_bonus;
        v_card_note := 'moved_rest_passed_start';
      else
        v_card_delta_me := v_rest_bonus;
        v_card_note := 'moved_rest';
      end if;
      v_new_pos := 8;
      v_state := jsonb_set(v_state, array['positions', v_my_key], to_jsonb(8), true);
    elsif v_card_id = 's6' then
      v_new_pos := 0;
      v_state := jsonb_set(v_state, array['positions', v_my_key], to_jsonb(0), true);
      v_card_delta_me := v_start_bonus;
      v_card_note := 'moved_start';
    elsif v_card_id = 's7' then
      v_owned_cnt := public.empire_property_count(v_props, v_my_key);
      v_card_delta_me := greatest(60, v_owned_cnt * 40);
    elsif v_card_id = 's8' then
      v_owned_cnt := public.empire_property_count(v_props, v_my_key);
      v_fee := least(120, greatest(30, v_owned_cnt * 30));
      if v_cash_me < v_fee then
        v_card_delta_me := -v_cash_me;
        v_bankrupt_id := v_uid;
      else
        v_card_delta_me := -v_fee;
      end if;
    end if;

    v_cash_me := greatest(0, v_cash_me + v_card_delta_me);
    v_cash_opp := greatest(0, v_cash_opp + v_card_delta_opp);
    v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash_me), true);
    v_state := jsonb_set(v_state, array['cash', v_opp_key], to_jsonb(v_cash_opp), true);
    v_state := jsonb_set(
      v_state,
      '{last_card}',
      jsonb_build_object(
        'actor_id', v_uid,
        'deck', v_tile_kind,
        'card_id', v_card_id,
        'delta_actor', v_card_delta_me,
        'delta_partner', v_card_delta_opp,
        'note', v_card_note,
        'upgraded_tile', v_card_upgraded_tile
      ),
      true
    );

    v_state := public.empire_append_log(
      v_state,
      jsonb_build_object(
        'actor_id', v_uid,
        'event', 'card',
        'deck', v_tile_kind,
        'card_id', v_card_id,
        'tile', v_new_pos,
        'die', v_die,
        'amount', v_card_delta_me,
        'partner_amount', v_card_delta_opp
      )
    );

    return public.empire_finalize_turn(
      v_session, v_uid, v_state, 'roll_card',
      jsonb_build_object('tile', v_new_pos),
      v_result || jsonb_build_object(
        'card_id', v_card_id,
        'deck', v_tile_kind,
        'delta_actor', v_card_delta_me,
        'delta_partner', v_card_delta_opp,
        'upgraded_tile', v_card_upgraded_tile
      ),
      v_bankrupt_id
    );
  end if;

  -- Case D: Property tile
  v_prop := v_props->(v_new_pos::text);
  v_price := (v_tile->>'price')::integer;

  -- Subcase D1: Unowned property
  if v_prop is null then
    if v_cash_me >= v_price then
      v_state := jsonb_set(v_state, '{phase}', '"awaiting_decision"'::jsonb, true);
      v_state := jsonb_set(v_state, '{pending_tile}', to_jsonb(v_new_pos), true);
      v_state := jsonb_set(v_state, '{pending_action}', '"buy"'::jsonb, true);
      v_state := jsonb_set(
        v_state,
        '{net_worth}',
        jsonb_build_object(
          v_session.player_a::text,
          public.empire_net_worth(
            coalesce((v_state->'cash'->>v_session.player_a::text)::integer, 0),
            v_props,
            v_session.player_a::text
          ),
          v_session.player_b::text,
          public.empire_net_worth(
            coalesce((v_state->'cash'->>v_session.player_b::text)::integer, 0),
            v_props,
            v_session.player_b::text
          )
        ),
        true
      );

      v_next_turn := v_session.turn_number + 1;
      insert into public.game_moves (
        session_id, couple_id, actor_id, turn_number, move_type, payload, result
      ) values (
        v_session.id, v_session.couple_id, v_uid, v_next_turn, 'roll',
        jsonb_build_object('tile', v_new_pos),
        v_result || jsonb_build_object('pending_action', 'buy', 'price', v_price)
      )
      returning * into v_move;

      update public.game_sessions
      set turn_number = v_next_turn,
          public_state = v_state,
          updated_at = now()
      where id = v_session.id
      returning * into v_session;

      return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
    end if;

    v_state := public.empire_append_log(
      v_state,
      jsonb_build_object('actor_id', v_uid, 'event', 'cannot_afford', 'tile', v_new_pos, 'die', v_die, 'amount', v_price)
    );
    return public.empire_finalize_turn(
      v_session, v_uid, v_state, 'roll_pass',
      jsonb_build_object('tile', v_new_pos),
      v_result || jsonb_build_object('skipped_reason', 'insufficient_cash'), null
    );
  end if;

  -- Subcase D2: Own property (offer upgrade if below L3 and affordable)
  if v_prop->>'owner' = v_my_key then
    v_level := coalesce((v_prop->>'level')::integer, 1);
    if v_level < 3 then
      v_upgrade_cost := (v_tile->'upgrades'->>(v_level - 1))::integer;
      if v_cash_me >= v_upgrade_cost then
        v_state := jsonb_set(v_state, '{phase}', '"awaiting_decision"'::jsonb, true);
        v_state := jsonb_set(v_state, '{pending_tile}', to_jsonb(v_new_pos), true);
        v_state := jsonb_set(v_state, '{pending_action}', '"upgrade"'::jsonb, true);
        v_state := jsonb_set(
          v_state,
          '{net_worth}',
          jsonb_build_object(
            v_session.player_a::text,
            public.empire_net_worth(
              coalesce((v_state->'cash'->>v_session.player_a::text)::integer, 0),
              v_props,
              v_session.player_a::text
            ),
            v_session.player_b::text,
            public.empire_net_worth(
              coalesce((v_state->'cash'->>v_session.player_b::text)::integer, 0),
              v_props,
              v_session.player_b::text
            )
          ),
          true
        );

        v_next_turn := v_session.turn_number + 1;
        insert into public.game_moves (
          session_id, couple_id, actor_id, turn_number, move_type, payload, result
        ) values (
          v_session.id, v_session.couple_id, v_uid, v_next_turn, 'roll',
          jsonb_build_object('tile', v_new_pos),
          v_result || jsonb_build_object('pending_action', 'upgrade', 'upgrade_cost', v_upgrade_cost, 'current_level', v_level)
        )
        returning * into v_move;

        update public.game_sessions
        set turn_number = v_next_turn,
            public_state = v_state,
            updated_at = now()
        where id = v_session.id
        returning * into v_session;

        return jsonb_build_object('session', to_jsonb(v_session), 'move', to_jsonb(v_move));
      end if;
    end if;

    v_state := public.empire_append_log(
      v_state,
      jsonb_build_object('actor_id', v_uid, 'event', 'own_tile', 'tile', v_new_pos, 'die', v_die, 'level', v_level)
    );
    return public.empire_finalize_turn(
      v_session, v_uid, v_state, 'roll_own',
      jsonb_build_object('tile', v_new_pos),
      v_result || jsonb_build_object('level', v_level), null
    );
  end if;

  -- Subcase D3: Opponent property -> pay rent (or go bankrupt)
  v_level := coalesce((v_prop->>'level')::integer, 1);
  v_rent := (v_tile->'rents'->>(v_level - 1))::integer;
  if v_cash_me < v_rent then
    v_paid := v_cash_me;
    v_bankrupt_id := v_uid;
  else
    v_paid := v_rent;
  end if;

  v_cash_me := v_cash_me - v_paid;
  v_cash_opp := v_cash_opp + v_paid;
  v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash_me), true);
  v_state := jsonb_set(v_state, array['cash', v_opp_key], to_jsonb(v_cash_opp), true);
  v_state := public.empire_append_log(
    v_state,
    jsonb_build_object(
      'actor_id', v_uid,
      'event', case when v_bankrupt_id is not null then 'bankrupt' else 'rent' end,
      'tile', v_new_pos,
      'die', v_die,
      'amount', v_paid,
      'rent_due', v_rent,
      'to_id', v_opponent_id
    )
  );

  return public.empire_finalize_turn(
    v_session, v_uid, v_state, 'roll_rent',
    jsonb_build_object('tile', v_new_pos),
    v_result || jsonb_build_object('rent_due', v_rent, 'rent_paid', v_paid, 'bankrupt', v_bankrupt_id is not null),
    v_bankrupt_id
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. BUY UNOWNED PROPERTY
-- ------------------------------------------------------------
create or replace function public.buy_empire_property(p_session_id uuid)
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
  v_tile_idx integer;
  v_tile jsonb;
  v_props jsonb;
  v_my_key text;
  v_cash integer;
  v_price integer;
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

  if v_session.kind <> 'our_little_empire' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_decision'
     or coalesce(v_state->>'pending_action', '') <> 'buy' then
    raise exception 'No property purchase is pending';
  end if;

  v_tile_idx := (v_state->>'pending_tile')::integer;
  v_tile := public.empire_tile_meta(v_tile_idx);
  if v_tile->>'kind' <> 'property' then
    raise exception 'Pending tile is not purchasable';
  end if;

  v_props := coalesce(v_state->'properties', '{}'::jsonb);
  if v_props ? (v_tile_idx::text) then
    raise exception 'Property is already owned';
  end if;

  v_my_key := v_uid::text;
  v_price := (v_tile->>'price')::integer;
  v_cash := coalesce((v_state->'cash'->>v_my_key)::integer, 0);
  if v_cash < v_price then
    raise exception 'Insufficient coins to buy this property';
  end if;

  v_cash := v_cash - v_price;
  v_props := jsonb_set(
    v_props,
    array[v_tile_idx::text],
    jsonb_build_object('owner', v_uid, 'level', 1, 'invested', v_price),
    true
  );

  v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash), true);
  v_state := jsonb_set(v_state, '{properties}', v_props, true);
  v_state := public.empire_append_log(
    v_state,
    jsonb_build_object('actor_id', v_uid, 'event', 'buy', 'tile', v_tile_idx, 'amount', v_price, 'level', 1)
  );

  return public.empire_finalize_turn(
    v_session, v_uid, v_state, 'buy',
    jsonb_build_object('tile', v_tile_idx),
    jsonb_build_object('tile', v_tile_idx, 'price', v_price, 'level', 1),
    null
  );
end;
$$;

-- ------------------------------------------------------------
-- 5. UPGRADE OWN PROPERTY (L1 -> L2, L2 -> L3)
-- ------------------------------------------------------------
create or replace function public.upgrade_empire_property(p_session_id uuid)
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
  v_tile_idx integer;
  v_tile jsonb;
  v_props jsonb;
  v_prop jsonb;
  v_my_key text;
  v_cash integer;
  v_level integer;
  v_cost integer;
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

  if v_session.kind <> 'our_little_empire' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_decision'
     or coalesce(v_state->>'pending_action', '') <> 'upgrade' then
    raise exception 'No property upgrade is pending';
  end if;

  v_tile_idx := (v_state->>'pending_tile')::integer;
  v_tile := public.empire_tile_meta(v_tile_idx);
  v_props := coalesce(v_state->'properties', '{}'::jsonb);
  v_prop := v_props->(v_tile_idx::text);
  v_my_key := v_uid::text;

  if v_prop is null or v_prop->>'owner' is distinct from v_my_key then
    raise exception 'You do not own this property';
  end if;

  v_level := coalesce((v_prop->>'level')::integer, 1);
  if v_level >= 3 then
    raise exception 'Property is already at max level';
  end if;

  v_cost := (v_tile->'upgrades'->>(v_level - 1))::integer;
  v_cash := coalesce((v_state->'cash'->>v_my_key)::integer, 0);
  if v_cash < v_cost then
    raise exception 'Insufficient coins to upgrade this property';
  end if;

  v_cash := v_cash - v_cost;
  v_prop := jsonb_set(v_prop, '{level}', to_jsonb(v_level + 1), true);
  v_prop := jsonb_set(v_prop, '{invested}', to_jsonb(coalesce((v_prop->>'invested')::integer, 0) + v_cost), true);
  v_props := jsonb_set(v_props, array[v_tile_idx::text], v_prop, true);

  v_state := jsonb_set(v_state, array['cash', v_my_key], to_jsonb(v_cash), true);
  v_state := jsonb_set(v_state, '{properties}', v_props, true);
  v_state := public.empire_append_log(
    v_state,
    jsonb_build_object('actor_id', v_uid, 'event', 'upgrade', 'tile', v_tile_idx, 'amount', v_cost, 'level', v_level + 1)
  );

  return public.empire_finalize_turn(
    v_session, v_uid, v_state, 'upgrade',
    jsonb_build_object('tile', v_tile_idx),
    jsonb_build_object('tile', v_tile_idx, 'cost', v_cost, 'level', v_level + 1),
    null
  );
end;
$$;

-- ------------------------------------------------------------
-- 6. SKIP PENDING BUY/UPGRADE DECISION
-- ------------------------------------------------------------
create or replace function public.skip_empire_action(p_session_id uuid)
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
  v_tile_idx integer;
  v_pending_action text;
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

  if v_session.kind <> 'our_little_empire' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_decision' then
    raise exception 'No property decision is pending';
  end if;

  v_tile_idx := (v_state->>'pending_tile')::integer;
  v_pending_action := coalesce(v_state->>'pending_action', 'buy');
  v_state := public.empire_append_log(
    v_state,
    jsonb_build_object('actor_id', v_uid, 'event', 'skip', 'tile', v_tile_idx, 'action', v_pending_action)
  );

  return public.empire_finalize_turn(
    v_session, v_uid, v_state, 'skip',
    jsonb_build_object('tile', v_tile_idx, 'action', v_pending_action),
    jsonb_build_object('tile', v_tile_idx, 'skipped', v_pending_action),
    null
  );
end;
$$;

-- ------------------------------------------------------------
-- 7. EXPLICIT FUNCTION GRANTS (zero public, zero anon)
--    All internal helpers strictly revoked from client roles.
-- ------------------------------------------------------------
revoke all on function public.empire_random_int(integer) from public, anon, authenticated;
revoke all on function public.empire_shuffle_array(text[]) from public, anon, authenticated;
revoke all on function public.empire_tile_meta(integer) from public, anon, authenticated;
revoke all on function public.empire_net_worth(integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.empire_property_count(jsonb, text) from public, anon, authenticated;
revoke all on function public.empire_draw_card(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.empire_append_log(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.empire_evaluate_winner(jsonb, uuid, uuid, integer, integer, integer, uuid) from public, anon, authenticated;
revoke all on function public.empire_finalize_turn(public.game_sessions, uuid, jsonb, text, jsonb, jsonb, uuid) from public, anon, authenticated;

revoke all on function public.roll_empire_turn(uuid) from public, anon, authenticated;
revoke all on function public.buy_empire_property(uuid) from public, anon, authenticated;
revoke all on function public.upgrade_empire_property(uuid) from public, anon, authenticated;
revoke all on function public.skip_empire_action(uuid) from public, anon, authenticated;

grant execute on function public.roll_empire_turn(uuid) to authenticated;
grant execute on function public.buy_empire_property(uuid) to authenticated;
grant execute on function public.upgrade_empire_property(uuid) to authenticated;
grant execute on function public.skip_empire_action(uuid) to authenticated;

-- Re-assert Stage 5 grant on create_game_session (replaced above).
revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
grant execute on function public.create_game_session(text, text, text) to authenticated;

commit;
-- <<< END supabase/v3_6_stage7_empire.sql
