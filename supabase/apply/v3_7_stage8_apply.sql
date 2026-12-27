-- ============================================================
-- GENERATED FILE: supabase/apply/v3_7_stage8_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_7_stage8_couple_extras.sql
-- ============================================================
-- >>> START supabase/v3_7_stage8_couple_extras.sql
-- ============================================================
-- AEORBOUND: STAGE 8 (v3.7) COUPLE EXTRAS
--   1. Mind-Sync Spectrum (4th game in Games Hub)
--   2. Sealed Daily Question (server-enforced mutual reveal)
--   3. Shared Doodle Canvas (size-capped stroke JSON)
-- File: supabase/v3_7_stage8_couple_extras.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Supabase Dashboard verification steps for aeorbound-dev:
--   1. Run supabase/apply/v3_7_stage8_apply.sql in SQL Editor.
--   2. Run supabase/apply/v3_7_stage8_test.sql in SQL Editor (rolls back).
--   3. Confirm supabase/tests/schema_lint.sql passes with zero errors.
--   4. Confirm supabase/tests/generated_cross_couple_attack_test.sql passes.
--   5. Keep game_sessions, game_moves, game_secrets, sealed_daily_answers,
--      and couple_doodles OUT of supabase_realtime.
--
-- Security rules:
--   - Mind-Sync secret targets (0..100) live strictly in public.game_secrets
--     (zero RLS policies, zero client privileges). Only get_mind_sync_target()
--     exposes the current round target and strictly to the round's clue giver.
--   - Sealed Daily Question uses strict owner-only direct SELECT on
--     public.sealed_daily_answers and zero direct client writes. Partner
--     answer text is returned ONLY inside get_sealed_daily_question() and
--     submit_sealed_daily_answer() after both partners submit for that day.
--   - Shared Doodle Canvas allows SELECT for paired couple members and routes
--     all writes through save_couple_doodle() / clear_couple_doodle() with
--     semantic color token allowlisting, stroke limits, and a 64 KiB cap.
-- ============================================================

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------
-- 1. MIND-SYNC INTERNAL HELPERS (zero client EXECUTE privileges)
-- ------------------------------------------------------------

create or replace function public.mind_sync_random_int(p_max integer)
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
    raise exception 'mind_sync_random_int p_max must be between 1 and 256';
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

create or replace function public.mind_sync_shuffle_array(p_items text[])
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
    v_j := public.mind_sync_random_int(v_i) + 1;
    if v_j <> v_i then
      v_tmp := v_arr[v_i];
      v_arr[v_i] := v_arr[v_j];
      v_arr[v_j] := v_tmp;
    end if;
  end loop;

  return v_arr;
end;
$$;

create or replace function public.mind_sync_score_for_diff(p_diff integer)
returns integer
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_diff <= 3 then 4
    when p_diff <= 8 then 3
    when p_diff <= 14 then 2
    when p_diff <= 22 then 1
    else 0
  end;
$$;

create or replace function public.mind_sync_pick_deck(p_count integer)
returns text[]
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_all text[] := array[
    'ms01', 'ms02', 'ms03', 'ms04', 'ms05', 'ms06',
    'ms07', 'ms08', 'ms09', 'ms10', 'ms11', 'ms12',
    'ms13', 'ms14', 'ms15', 'ms16', 'ms17', 'ms18',
    'ms19', 'ms20', 'ms21', 'ms22', 'ms23', 'ms24'
  ];
  v_shuffled text[];
begin
  v_shuffled := public.mind_sync_shuffle_array(v_all);
  return v_shuffled[1:greatest(1, least(p_count, array_length(v_all, 1)))];
end;
$$;

-- ------------------------------------------------------------
-- 2. EXTEND game_sessions.kind & create_game_session FOR 'mind_sync'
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
      kind in ('buried_treasure', 'ransom_ludo', 'our_little_empire', 'mind_sync')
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
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before starting a game';
  end if;

  if p_kind is null or p_kind not in ('buried_treasure', 'ransom_ludo', 'our_little_empire', 'mind_sync') then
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
  else
    -- mind_sync: 5 alternating rounds, hidden target 0..100 strictly in game_secrets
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
  end if;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 3. MIND-SYNC AUTHORIZED RPCs
-- ------------------------------------------------------------

-- 3a. Clue Giver reads the current round's hidden target (0..100).
--     Guesser, cross-couple, and unpaired callers are always rejected.
create or replace function public.get_mind_sync_target(p_session_id uuid)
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
  v_round integer;
  v_phase text;
  v_clue_giver uuid;
  v_secret jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'mind_sync' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  v_phase := coalesce(v_state->>'phase', '');
  v_round := coalesce((v_state->>'round')::integer, 0);
  v_clue_giver := nullif(v_state->>'clue_giver_id', '')::uuid;

  if v_phase not in ('awaiting_clue', 'awaiting_guess') then
    raise exception 'No active hidden target for this round';
  end if;

  if v_clue_giver is distinct from v_uid then
    raise exception 'Only the clue giver can view the hidden target';
  end if;

  select secret_data into v_secret
  from public.game_secrets
  where session_id = p_session_id
    and owner_id = v_uid
    and secret_kind = 'mind_sync_round_' || v_round::text;

  if v_secret is null then
    raise exception 'Hidden target not found for this round';
  end if;

  return jsonb_build_object(
    'round', v_round,
    'card_id', v_state->>'card_id',
    'target', (v_secret->>'target')::integer
  );
end;
$$;

-- 3b. Clue Giver submits a short clue and hands the dial to the Guesser.
create or replace function public.submit_mind_sync_clue(
  p_session_id uuid,
  p_clue text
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
  v_round integer;
  v_clue_giver uuid;
  v_guesser uuid;
  v_clue text;
  v_next_turn integer;
  v_move public.game_moves;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  v_clue := nullif(btrim(coalesce(p_clue, '')), '');
  if v_clue is null or char_length(v_clue) > 80 then
    raise exception 'Clue must be between 1 and 80 characters';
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

  if v_session.kind <> 'mind_sync' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_clue' then
    raise exception 'Clue is not expected right now';
  end if;

  v_clue_giver := nullif(v_state->>'clue_giver_id', '')::uuid;
  v_guesser := nullif(v_state->>'guesser_id', '')::uuid;
  v_round := coalesce((v_state->>'round')::integer, 1);

  if v_clue_giver is distinct from v_uid or v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Only the clue giver can submit a clue';
  end if;

  v_state := jsonb_set(v_state, '{clue}', to_jsonb(v_clue), true);
  v_state := jsonb_set(v_state, '{phase}', '"awaiting_guess"'::jsonb, true);
  v_next_turn := v_session.turn_number + 1;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    p_session_id, v_couple_id, v_uid, v_next_turn, 'clue',
    jsonb_build_object('round', v_round, 'clue', v_clue),
    jsonb_build_object('phase', 'awaiting_guess')
  )
  returning * into v_move;

  update public.game_sessions
  set
    turn_number = v_next_turn,
    current_turn_user_id = v_guesser,
    public_state = v_state,
    updated_at = now()
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- 3c. Guesser locks in a guess (0..100). Server reveals the secret target,
--     scores 0..4 points by proximity, rotates roles for the next round
--     (with a fresh CSPRNG secret target), or completes match after round 5.
create or replace function public.submit_mind_sync_guess(
  p_session_id uuid,
  p_guess integer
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
  v_round integer;
  v_total_rounds integer;
  v_clue_giver uuid;
  v_guesser uuid;
  v_card_id text;
  v_clue text;
  v_target integer;
  v_diff integer;
  v_points integer;
  v_score_g integer;
  v_bullseyes_g integer;
  v_total_diff_g integer;
  v_team_score integer;
  v_reveal jsonb;
  v_rounds jsonb;
  v_next_turn integer;
  v_move public.game_moves;
  v_completed boolean;
  v_next_round integer;
  v_next_card text;
  v_next_target integer;
  v_score_a integer;
  v_score_b integer;
  v_bull_a integer;
  v_bull_b integer;
  v_diff_a integer;
  v_diff_b integer;
  v_winner uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  if p_guess is null or p_guess < 0 or p_guess > 100 then
    raise exception 'Guess must be an integer between 0 and 100';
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

  if v_session.kind <> 'mind_sync' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  v_state := coalesce(v_session.public_state, '{}'::jsonb);
  if coalesce(v_state->>'phase', '') <> 'awaiting_guess' then
    raise exception 'Guess is not expected right now';
  end if;

  v_clue_giver := nullif(v_state->>'clue_giver_id', '')::uuid;
  v_guesser := nullif(v_state->>'guesser_id', '')::uuid;
  v_round := coalesce((v_state->>'round')::integer, 1);
  v_total_rounds := coalesce((v_state->>'total_rounds')::integer, 5);
  v_card_id := v_state->>'card_id';
  v_clue := v_state->>'clue';

  if v_guesser is distinct from v_uid or v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Only the guesser can lock in a guess';
  end if;

  select (secret_data->>'target')::integer into v_target
  from public.game_secrets
  where session_id = p_session_id
    and owner_id = v_clue_giver
    and secret_kind = 'mind_sync_round_' || v_round::text;

  if v_target is null then
    raise exception 'Hidden target not found for this round';
  end if;

  v_diff := abs(v_target - p_guess);
  v_points := public.mind_sync_score_for_diff(v_diff);

  v_score_g := coalesce((v_state->'scores'->>v_guesser::text)::integer, 0) + v_points;
  v_bullseyes_g := coalesce((v_state->'bullseyes'->>v_guesser::text)::integer, 0)
    + case when v_points = 4 then 1 else 0 end;
  v_total_diff_g := coalesce((v_state->'total_diff'->>v_guesser::text)::integer, 0) + v_diff;
  v_team_score := coalesce((v_state->>'team_score')::integer, 0) + v_points;

  v_reveal := jsonb_build_object(
    'round', v_round,
    'card_id', v_card_id,
    'clue_giver_id', v_clue_giver::text,
    'guesser_id', v_guesser::text,
    'clue', v_clue,
    'target', v_target,
    'guess', p_guess,
    'diff', v_diff,
    'points', v_points
  );

  v_rounds := coalesce(v_state->'rounds', '[]'::jsonb) || jsonb_build_array(v_reveal);

  v_state := jsonb_set(v_state, array['scores', v_guesser::text], to_jsonb(v_score_g), true);
  v_state := jsonb_set(v_state, array['bullseyes', v_guesser::text], to_jsonb(v_bullseyes_g), true);
  v_state := jsonb_set(v_state, array['total_diff', v_guesser::text], to_jsonb(v_total_diff_g), true);
  v_state := jsonb_set(v_state, '{team_score}', to_jsonb(v_team_score), true);
  v_state := jsonb_set(v_state, '{last_reveal}', v_reveal, true);
  v_state := jsonb_set(v_state, '{rounds}', v_rounds, true);

  v_completed := v_round >= v_total_rounds;
  v_next_turn := v_session.turn_number + 1;

  insert into public.game_moves (
    session_id, couple_id, actor_id, turn_number, move_type, payload, result
  ) values (
    p_session_id, v_couple_id, v_uid, v_next_turn, 'guess',
    jsonb_build_object('round', v_round, 'guess', p_guess),
    v_reveal
  )
  returning * into v_move;

  if v_completed then
    v_score_a := coalesce((v_state->'scores'->>v_session.player_a::text)::integer, 0);
    v_score_b := coalesce((v_state->'scores'->>v_session.player_b::text)::integer, 0);
    v_bull_a := coalesce((v_state->'bullseyes'->>v_session.player_a::text)::integer, 0);
    v_bull_b := coalesce((v_state->'bullseyes'->>v_session.player_b::text)::integer, 0);
    v_diff_a := coalesce((v_state->'total_diff'->>v_session.player_a::text)::integer, 0);
    v_diff_b := coalesce((v_state->'total_diff'->>v_session.player_b::text)::integer, 0);

    if v_score_a > v_score_b then
      v_winner := v_session.player_a;
    elsif v_score_b > v_score_a then
      v_winner := v_session.player_b;
    elsif v_bull_a > v_bull_b then
      v_winner := v_session.player_a;
    elsif v_bull_b > v_bull_a then
      v_winner := v_session.player_b;
    elsif v_diff_a < v_diff_b then
      v_winner := v_session.player_a;
    elsif v_diff_b < v_diff_a then
      v_winner := v_session.player_b;
    else
      v_winner := v_session.player_b;
    end if;

    v_state := jsonb_set(v_state, '{phase}', '"completed"'::jsonb, true);
    v_state := jsonb_set(v_state, '{clue}', 'null'::jsonb, true);

    update public.game_sessions
    set
      status = 'completed',
      current_turn_user_id = null,
      winner_id = v_winner,
      turn_number = v_next_turn,
      public_state = v_state,
      completed_at = now(),
      updated_at = now()
    where id = p_session_id
    returning * into v_session;
  else
    v_next_round := v_round + 1;
    v_next_card := coalesce(v_state->'deck'->>(v_next_round - 1), 'ms01');
    v_next_target := public.mind_sync_random_int(101);

    -- Swap roles: previous guesser becomes the next clue giver.
    insert into public.game_secrets (session_id, couple_id, owner_id, secret_kind, secret_data)
    values (
      p_session_id,
      v_couple_id,
      v_guesser,
      'mind_sync_round_' || v_next_round::text,
      jsonb_build_object('target', v_next_target)
    );

    v_state := jsonb_set(v_state, '{phase}', '"awaiting_clue"'::jsonb, true);
    v_state := jsonb_set(v_state, '{round}', to_jsonb(v_next_round), true);
    v_state := jsonb_set(v_state, '{card_id}', to_jsonb(v_next_card), true);
    v_state := jsonb_set(v_state, '{clue_giver_id}', to_jsonb(v_guesser::text), true);
    v_state := jsonb_set(v_state, '{guesser_id}', to_jsonb(v_clue_giver::text), true);
    v_state := jsonb_set(v_state, '{clue}', 'null'::jsonb, true);

    update public.game_sessions
    set
      current_turn_user_id = v_guesser,
      turn_number = v_next_turn,
      public_state = v_state,
      updated_at = now()
    where id = p_session_id
    returning * into v_session;
  end if;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move),
    'reveal', v_reveal
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. SEALED DAILY QUESTION (server-enforced mutual reveal)
--    Direct SELECT is strictly owner-only. Zero direct client writes.
--    Partner answer text is returned ONLY by RPC once both submit.
-- ------------------------------------------------------------

create table if not exists public.sealed_daily_answers (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  question_date date not null,
  prompt_id text not null check (char_length(prompt_id) between 1 and 40),
  author_id uuid not null references public.profiles(id) on delete cascade,
  answer text not null check (char_length(btrim(answer)) between 1 and 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sealed_daily_answers_unique_day_author unique (couple_id, question_date, author_id)
);

create index if not exists idx_sealed_daily_answers_couple_date
  on public.sealed_daily_answers (couple_id, question_date desc);

alter table public.sealed_daily_answers enable row level security;

drop policy if exists "sealed_daily_answers_select_own" on public.sealed_daily_answers;
create policy "sealed_daily_answers_select_own" on public.sealed_daily_answers
  for select to authenticated
  using (
    couple_id = public.my_couple_id()
    and author_id = auth.uid()
  );

revoke all on table public.sealed_daily_answers from public, anon, authenticated;
grant select on table public.sealed_daily_answers to authenticated;
grant select, insert, update, delete on table public.sealed_daily_answers to service_role;

create or replace function public.get_sealed_daily_question(p_question_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_date date;
  v_my_row public.sealed_daily_answers;
  v_has_mine boolean := false;
  v_partner_answered boolean := false;
  v_partner_answer text := null;
  v_partner_at timestamptz := null;
  v_prompt_id text := null;
  v_revealed boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  v_date := coalesce(p_question_date, public.couple_today(v_couple_id));

  select * into v_my_row
  from public.sealed_daily_answers
  where couple_id = v_couple_id
    and question_date = v_date
    and author_id = v_uid;

  v_has_mine := found;
  if v_has_mine then
    v_prompt_id := v_my_row.prompt_id;
  end if;

  select exists (
    select 1
    from public.sealed_daily_answers
    where couple_id = v_couple_id
      and question_date = v_date
      and author_id <> v_uid
  ) into v_partner_answered;

  v_revealed := v_has_mine and v_partner_answered;

  -- Strictly withhold partner answer text until BOTH partners have submitted.
  if v_revealed then
    select answer, updated_at, coalesce(v_prompt_id, prompt_id)
      into v_partner_answer, v_partner_at, v_prompt_id
    from public.sealed_daily_answers
    where couple_id = v_couple_id
      and question_date = v_date
      and author_id <> v_uid
    limit 1;
  end if;

  return jsonb_build_object(
    'question_date', v_date::text,
    'prompt_id', v_prompt_id,
    'my_answer', case when v_has_mine then v_my_row.answer else null end,
    'my_answered_at', case when v_has_mine then v_my_row.updated_at else null end,
    'partner_answered', v_partner_answered,
    'revealed', v_revealed,
    'partner_answer', v_partner_answer,
    'partner_answered_at', v_partner_at
  );
end;
$$;

create or replace function public.submit_sealed_daily_answer(
  p_question_date date,
  p_prompt_id text,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_member_count integer;
  v_date date;
  v_prompt_id text;
  v_answer text;
  v_has_mine boolean := false;
  v_partner_answered boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before answering the daily question';
  end if;

  select count(*) into v_member_count
  from public.couple_members
  where couple_id = v_couple_id;

  if v_member_count <> 2 then
    raise exception 'A paired couple of two is required';
  end if;

  v_date := coalesce(p_question_date, public.couple_today(v_couple_id));
  v_prompt_id := nullif(btrim(coalesce(p_prompt_id, '')), '');
  if v_prompt_id is null or char_length(v_prompt_id) > 40 then
    raise exception 'Invalid prompt id';
  end if;

  v_answer := nullif(btrim(coalesce(p_answer, '')), '');
  if v_answer is null or char_length(v_answer) > 600 then
    raise exception 'Answer must be between 1 and 600 characters';
  end if;

  -- Serialize same-day mutual reveal checks per couple/date.
  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text || ':sdq:' || v_date::text, 0));

  select exists (
    select 1
    from public.sealed_daily_answers
    where couple_id = v_couple_id
      and question_date = v_date
      and author_id = v_uid
  ) into v_has_mine;

  select exists (
    select 1
    from public.sealed_daily_answers
    where couple_id = v_couple_id
      and question_date = v_date
      and author_id <> v_uid
  ) into v_partner_answered;

  if v_has_mine and v_partner_answered then
    raise exception 'Answers are already revealed and locked for this day';
  end if;

  insert into public.sealed_daily_answers (
    couple_id, question_date, prompt_id, author_id, answer, created_at, updated_at
  ) values (
    v_couple_id, v_date, v_prompt_id, v_uid, v_answer, now(), now()
  )
  on conflict (couple_id, question_date, author_id)
  do update set
    prompt_id = excluded.prompt_id,
    answer = excluded.answer,
    updated_at = now();

  return public.get_sealed_daily_question(v_date);
end;
$$;

-- ------------------------------------------------------------
-- 5. SHARED DOODLE CANVAS (couple-scoped, size-capped stroke JSON)
-- ------------------------------------------------------------

create table if not exists public.couple_doodles (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  updated_by uuid not null references public.profiles(id) on delete cascade,
  strokes jsonb not null default '[]'::jsonb,
  stroke_count integer not null default 0 check (stroke_count >= 0 and stroke_count <= 250),
  revision integer not null default 1 check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint couple_doodles_unique_couple unique (couple_id),
  constraint couple_doodles_strokes_array check (jsonb_typeof(strokes) = 'array'),
  constraint couple_doodles_strokes_size_cap check (octet_length(strokes::text) <= 65536)
);

alter table public.couple_doodles enable row level security;

drop policy if exists "couple_doodles_select" on public.couple_doodles;
create policy "couple_doodles_select" on public.couple_doodles
  for select to authenticated
  using (couple_id = public.my_couple_id());

revoke all on table public.couple_doodles from public, anon, authenticated;
grant select on table public.couple_doodles to authenticated;
grant select, insert, update, delete on table public.couple_doodles to service_role;

create or replace function public.save_couple_doodle(p_strokes jsonb)
returns public.couple_doodles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_count integer;
  v_bytes integer;
  v_stroke jsonb;
  v_color text;
  v_size numeric;
  v_points jsonb;
  v_pt_count integer;
  v_row public.couple_doodles;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before saving a doodle';
  end if;

  if p_strokes is null or jsonb_typeof(p_strokes) <> 'array' then
    raise exception 'Strokes must be a JSON array';
  end if;

  v_count := jsonb_array_length(p_strokes);
  if v_count > 250 then
    raise exception 'Too many strokes (maximum 250)';
  end if;

  v_bytes := octet_length(p_strokes::text);
  if v_bytes > 65536 then
    raise exception 'Doodle exceeds the 64 KiB storage limit';
  end if;

  for v_stroke in select * from jsonb_array_elements(p_strokes)
  loop
    if jsonb_typeof(v_stroke) <> 'object' then
      raise exception 'Each stroke must be an object';
    end if;

    v_color := v_stroke->>'color';
    if v_color is null or v_color not in ('ink', 'accent', 'rose', 'teal', 'amber', 'violet') then
      raise exception 'Invalid stroke color token';
    end if;

    if jsonb_typeof(v_stroke->'size') <> 'number' then
      raise exception 'Stroke size must be a number';
    end if;
    v_size := (v_stroke->>'size')::numeric;
    if v_size < 1 or v_size > 24 then
      raise exception 'Stroke size must be between 1 and 24';
    end if;

    v_points := v_stroke->'points';
    if v_points is null or jsonb_typeof(v_points) <> 'array' then
      raise exception 'Stroke points must be an array';
    end if;
    v_pt_count := jsonb_array_length(v_points);
    if v_pt_count < 1 or v_pt_count > 500 then
      raise exception 'Each stroke must have between 1 and 500 points';
    end if;
  end loop;

  insert into public.couple_doodles (
    couple_id, updated_by, strokes, stroke_count, revision, created_at, updated_at
  ) values (
    v_couple_id, v_uid, p_strokes, v_count, 1, now(), now()
  )
  on conflict (couple_id)
  do update set
    updated_by = v_uid,
    strokes = excluded.strokes,
    stroke_count = excluded.stroke_count,
    revision = public.couple_doodles.revision + 1,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.clear_couple_doodle()
returns public.couple_doodles
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_row public.couple_doodles;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before clearing the doodle';
  end if;

  insert into public.couple_doodles (
    couple_id, updated_by, strokes, stroke_count, revision, created_at, updated_at
  ) values (
    v_couple_id, v_uid, '[]'::jsonb, 0, 1, now(), now()
  )
  on conflict (couple_id)
  do update set
    updated_by = v_uid,
    strokes = '[]'::jsonb,
    stroke_count = 0,
    revision = public.couple_doodles.revision + 1,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT FUNCTION GRANTS (zero public, zero anon)
-- ------------------------------------------------------------
revoke all on function public.mind_sync_random_int(integer) from public, anon, authenticated;
revoke all on function public.mind_sync_shuffle_array(text[]) from public, anon, authenticated;
revoke all on function public.mind_sync_score_for_diff(integer) from public, anon, authenticated;
revoke all on function public.mind_sync_pick_deck(integer) from public, anon, authenticated;

revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
revoke all on function public.get_mind_sync_target(uuid) from public, anon, authenticated;
revoke all on function public.submit_mind_sync_clue(uuid, text) from public, anon, authenticated;
revoke all on function public.submit_mind_sync_guess(uuid, integer) from public, anon, authenticated;
revoke all on function public.get_sealed_daily_question(date) from public, anon, authenticated;
revoke all on function public.submit_sealed_daily_answer(date, text, text) from public, anon, authenticated;
revoke all on function public.save_couple_doodle(jsonb) from public, anon, authenticated;
revoke all on function public.clear_couple_doodle() from public, anon, authenticated;

grant execute on function public.create_game_session(text, text, text) to authenticated;
grant execute on function public.get_mind_sync_target(uuid) to authenticated;
grant execute on function public.submit_mind_sync_clue(uuid, text) to authenticated;
grant execute on function public.submit_mind_sync_guess(uuid, integer) to authenticated;
grant execute on function public.get_sealed_daily_question(date) to authenticated;
grant execute on function public.submit_sealed_daily_answer(date, text, text) to authenticated;
grant execute on function public.save_couple_doodle(jsonb) to authenticated;
grant execute on function public.clear_couple_doodle() to authenticated;

commit;
-- <<< END supabase/v3_7_stage8_couple_extras.sql
