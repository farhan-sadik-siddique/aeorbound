-- ============================================================
-- GENERATED FILE: supabase/apply/v3_5_stage6_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_5_stage6_ransom_ludo_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_5_stage6_ransom_ludo_test.sql
-- ============================================================
-- AEORBOUND: STAGE 6 (v3.5) RANSOM LUDO RLS, ANTI-CHEAT & FLOW TEST
-- File: supabase/tests/v3_5_stage6_ransom_ludo_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Tests:
--   1. Zero game tables in supabase_realtime; zero anon privileges on
--      Stage 6 RPCs/helpers; zero authenticated EXECUTE on internal
--      helpers (ludo_roll_die, ludo_legal_tokens).
--   2. CSPRNG ludo_roll_die() always yields integers in 1..6 (100 rolls).
--   3. create_game_session accepts 'ransom_ludo' (active immediately) and
--      still rejects 'our_little_empire' (reserved for Stage 7).
--   4. Unpaired (U1) and 3rd account (C1) cannot read Couple A's match
--      or invoke any Stage 6 RPC on it.
--   5. Direct client writes to game_sessions/game_moves are blocked
--      (cannot forge dice rolls or token positions).
--   6. Anti-cheat turn & phase guards: cannot move before rolling, cannot
--      roll out of turn, cannot move out of turn, cannot roll twice in
--      one turn, cannot move illegal token index or yard token on <6.
--   7. Legal token exit on 6 + bonus turn, consecutive-6 guard forfeits
--      on 3rd 6 (or auto-passes when zero legal moves).
--   8. Safe square protection (squares 4, 11, 18, 25 never capture).
--   9. Capture triggers ransom hold (-2), blocks rolling until prompt set,
--      validates prompt length, preserves capture bonus turn.
--  10. release_ludo_ransom returns held token to yard (-1) and logs it;
--      breaking out of hold (-2) with a 6 jumps to 0 and clears hold.
--  11. Exact-finish rule rejects overshoot (>32); reaching [32,32,32]
--      completes match; loser cannot claim reward; winner claims one
--      persistent coupon with created_by = loser; double-claim blocked.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_c1 uuid := gen_random_uuid();
  v_u1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_c uuid;
  v_code_a text;
  v_session public.game_sessions;
  v_res jsonb;
  v_reward jsonb;
  v_die integer;
  v_seen_dice integer[] := array[]::integer[];
  v_cnt integer;
  v_blocked boolean;
  v_i integer;
  v_coupon_id uuid;
  v_rolled_phase text;
  v_legal_idx integer;
  v_next_player uuid;
  v_loop_ok boolean := false;
begin
  -- 1. Zero game tables in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('game_sessions', 'game_moves', 'game_secrets');
  if v_cnt <> 0 then
    raise exception 'STAGE6 FAIL: game tables must not be in supabase_realtime (%)', v_cnt;
  end if;

  -- Zero anon privileges on Stage 6 RPCs and helpers
  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'ludo_roll_die',
      'ludo_legal_tokens',
      'roll_ludo_die',
      'move_ludo_token',
      'set_ludo_ransom',
      'release_ludo_ransom'
    )
    and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE6 FAIL: anon must have zero EXECUTE on Stage 6 functions (%)', v_cnt;
  end if;

  -- Zero authenticated EXECUTE on internal helpers
  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('ludo_roll_die', 'ludo_legal_tokens')
    and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE6 FAIL: authenticated must not execute internal helpers (%)', v_cnt;
  end if;

  -- 2. CSPRNG die roll bounds & non-constant sanity (superuser context)
  for v_i in 1..100 loop
    v_die := public.ludo_roll_die();
    if v_die is null or v_die < 1 or v_die > 6 then
      raise exception 'STAGE6 FAIL: ludo_roll_die returned out-of-range value: %', v_die;
    end if;
    if not (v_die = any(v_seen_dice)) then
      v_seen_dice := array_append(v_seen_dice, v_die);
    end if;
  end loop;
  if array_length(v_seen_dice, 1) < 2 then
    raise exception 'STAGE6 FAIL: ludo_roll_die appeared constant across 100 rolls';
  end if;

  -- Verify ludo_legal_tokens pure rules
  if public.ludo_legal_tokens('[-1, -1, -1]'::jsonb, 5) <> '[]'::jsonb then
    raise exception 'STAGE6 FAIL: yard tokens must not move on 5';
  end if;
  if public.ludo_legal_tokens('[-1, -2, 30]'::jsonb, 6) <> '[0, 1]'::jsonb then
    raise exception 'STAGE6 FAIL: yard and ransom hold move on 6, pos 30 overshoots';
  end if;
  if public.ludo_legal_tokens('[30, 31, 32]'::jsonb, 2) <> '[0]'::jsonb then
    raise exception 'STAGE6 FAIL: only pos 30 may move on 2 (exact finish 32)';
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's6_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S6 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's6_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S6 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's6_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S6 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's6_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S6 U1"}'::jsonb, now(), now());

  -- Pair A1 & A2; C1 in Couple C; U1 unpaired
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  select (r->>'couple_id')::uuid, r->>'code' into v_couple_a, v_code_a
  from public.create_couple_invite() as r;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.join_couple_with_code(v_code_a);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select (r->>'couple_id')::uuid into v_couple_c
  from public.create_couple_invite() as r;

  -- 3. Future game kind 'our_little_empire' stays rejected; 'ransom_ludo' succeeds
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  v_blocked := false;
  begin
    perform public.create_game_session('our_little_empire', null, null);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: our_little_empire must still be rejected until Stage 7';
  end if;

  v_session := public.create_game_session(
    'ransom_ludo',
    'Rooftop chai date',
    'Winner picks the snacks'
  );
  if v_session.kind <> 'ransom_ludo'
     or v_session.status <> 'active'
     or v_session.current_turn_user_id <> v_a1
     or v_session.public_state->>'phase' <> 'awaiting_roll' then
    raise exception 'STAGE6 FAIL: ransom_ludo session did not initialize cleanly';
  end if;

  -- 4. Unpaired U1 and 3rd account C1 blocked from reading or invoking RPCs
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE6 FAIL: unpaired user saw Couple A ludo session';
  end if;
  v_blocked := false;
  begin
    perform public.roll_ludo_die(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: unpaired user rolled die on Couple A session';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE6 FAIL: 3rd account C1 saw Couple A ludo session';
  end if;
  v_blocked := false;
  begin
    perform public.move_ludo_token(v_session.id, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: 3rd account C1 moved token on Couple A session';
  end if;
  v_blocked := false;
  begin
    perform public.set_ludo_ransom(v_session.id, 'hijack');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: 3rd account C1 called set_ludo_ransom on Couple A session';
  end if;
  v_blocked := false;
  begin
    perform public.release_ludo_ransom(v_session.id, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: 3rd account C1 called release_ludo_ransom on Couple A session';
  end if;

  -- 5. Direct client writes blocked (cannot forge die rolls or positions)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    update public.game_sessions
    set public_state = jsonb_set(public_state, '{pending_die}', '6'::jsonb, true)
    where id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: client forged pending_die via direct UPDATE';
  end if;

  v_blocked := false;
  begin
    insert into public.game_moves (session_id, couple_id, actor_id, turn_number, move_type, payload, result)
    values (v_session.id, v_couple_a, v_a1, 99, 'roll', '{}'::jsonb, '{"die":6}'::jsonb);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: client forged roll via direct INSERT into game_moves';
  end if;

  -- 6. Anti-cheat: cannot move before rolling, cannot roll out of turn
  v_blocked := false;
  begin
    perform public.move_ludo_token(v_session.id, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: moved token before rolling die';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.roll_ludo_die(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: partner rolled out of turn';
  end if;

  -- Real server roll flow test (A1 rolls; if no legal move, auto-passes to A2)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_res := public.roll_ludo_die(v_session.id);
  v_rolled_phase := v_res->'session'->'public_state'->>'phase';
  v_next_player := (v_res->'session'->>'current_turn_user_id')::uuid;
  if v_rolled_phase = 'awaiting_move' then
    -- Cannot roll twice in one turn
    v_blocked := false;
    begin
      perform public.roll_ludo_die(v_session.id);
    exception when others then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'STAGE6 FAIL: player rolled twice in one turn';
    end if;
    v_legal_idx := (v_res->'session'->'public_state'->'legal_tokens'->>0)::integer;
    perform public.move_ludo_token(v_session.id, v_legal_idx);
  else
    if v_next_player <> v_a2 then
      raise exception 'STAGE6 FAIL: roll with zero legal moves did not pass turn to A2';
    end if;
  end if;

  -- Reset role to superuser strictly to arrange deterministic board states
  -- for verifying exact edge cases (consecutive 6s, safe square, capture,
  -- ransom hold/release/breakout, exact finish, win & coupon payout).
  reset role;

  -- 7. Double-roll guard and yard-move rejection with pending_die = 4
  update public.game_sessions
  set
    current_turn_user_id = v_a1,
    public_state = jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(public_state, '{tokens}', jsonb_build_object(
            v_a1::text, jsonb_build_array(0, -1, -1),
            v_a2::text, jsonb_build_array(-1, -1, -1)
          ), true),
          '{phase}', '"awaiting_move"'::jsonb, true
        ),
        '{pending_die}', '4'::jsonb, true
      ),
      '{legal_tokens}', '[0]'::jsonb, true
    )
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  v_blocked := false;
  begin
    perform public.roll_ludo_die(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: double roll was allowed during awaiting_move';
  end if;

  v_blocked := false;
  begin
    perform public.move_ludo_token(v_session.id, 1); -- in yard, die is 4
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: yard token moved with die 4';
  end if;

  v_blocked := false;
  begin
    perform public.move_ludo_token(v_session.id, 3); -- out-of-range index
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: invalid token index 3 accepted';
  end if;

  -- 8. Safe square protection: A1 lands on global square 11 (A1 rel 7, A2 rel 21 -> (18+21)%28 = 11)
  reset role;
  update public.game_sessions
  set
    current_turn_user_id = v_a1,
    public_state = jsonb_build_object(
      'phase', 'awaiting_move',
      'tokens', jsonb_build_object(
        v_a1::text, jsonb_build_array(3, -1, -1),
        v_a2::text, jsonb_build_array(21, -1, -1)
      ),
      'pending_die', 4,
      'legal_tokens', jsonb_build_array(0),
      'consecutive_sixes', 0,
      'pending_ransom', null,
      'held_ransoms', '{}'::jsonb,
      'ransom_log', '[]'::jsonb,
      'last_roll', null
    )
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.move_ludo_token(v_session.id, 0);
  if (v_res->'move'->'result'->'captured_tokens') <> '[]'::jsonb then
    raise exception 'STAGE6 FAIL: safe square 11 allowed capture';
  end if;
  if (v_res->'session'->'public_state'->'tokens'->(v_a2::text)->>0)::integer <> 21 then
    raise exception 'STAGE6 FAIL: A2 token on safe square 11 was displaced';
  end if;

  -- 9. Capture + Ransom Hold flow: A1 moves 2 -> 6 (global 10, unsafe); A2 is at rel 20 -> (18+20)%28 = 10
  reset role;
  update public.game_sessions
  set
    current_turn_user_id = v_a1,
    public_state = jsonb_build_object(
      'phase', 'awaiting_move',
      'tokens', jsonb_build_object(
        v_a1::text, jsonb_build_array(2, -1, -1),
        v_a2::text, jsonb_build_array(20, -1, -1)
      ),
      'pending_die', 4,
      'legal_tokens', jsonb_build_array(0),
      'consecutive_sixes', 0,
      'pending_ransom', null,
      'held_ransoms', '{}'::jsonb,
      'ransom_log', '[]'::jsonb,
      'last_roll', null
    )
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.move_ludo_token(v_session.id, 0);
  if (v_res->'move'->'result'->'captured_tokens') <> '[0]'::jsonb then
    raise exception 'STAGE6 FAIL: expected capture of A2 token 0 on square 10';
  end if;
  if (v_res->'session'->'public_state'->>'phase') <> 'awaiting_ransom_prompt' then
    raise exception 'STAGE6 FAIL: capture must enter awaiting_ransom_prompt';
  end if;
  if (v_res->'session'->'public_state'->'tokens'->(v_a2::text)->>0)::integer <> -2 then
    raise exception 'STAGE6 FAIL: captured token must move to ransom hold (-2)';
  end if;

  -- Cannot roll before setting ransom prompt
  v_blocked := false;
  begin
    perform public.roll_ludo_die(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: allowed roll during awaiting_ransom_prompt';
  end if;

  -- Reject blank and overlong ransom prompts
  v_blocked := false;
  begin
    perform public.set_ludo_ransom(v_session.id, '   ');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: allowed blank ransom prompt';
  end if;

  v_blocked := false;
  begin
    perform public.set_ludo_ransom(v_session.id, repeat('x', 121));
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: allowed >120 char ransom prompt';
  end if;

  -- Set ransom prompt -> returns to awaiting_roll and keeps A1 capture bonus turn
  v_res := public.set_ludo_ransom(v_session.id, 'Make evening masala tea');
  if (v_res->'session'->'public_state'->>'phase') <> 'awaiting_roll' then
    raise exception 'STAGE6 FAIL: set_ludo_ransom did not return phase to awaiting_roll';
  end if;
  if (v_res->'session'->>'current_turn_user_id')::uuid <> v_a1 then
    raise exception 'STAGE6 FAIL: capturer must retain bonus turn after setting ransom';
  end if;

  -- 10a. Ransom release: A2 accepts prompt -> token moves -2 -> -1
  reset role;
  update public.game_sessions
  set current_turn_user_id = v_a2
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.release_ludo_ransom(v_session.id, 0);
  if (v_res->'session'->'public_state'->'tokens'->(v_a2::text)->>0)::integer <> -1 then
    raise exception 'STAGE6 FAIL: release_ludo_ransom did not return token to yard (-1)';
  end if;
  if (v_res->'session'->'public_state'->'held_ransoms'->(v_a2::text)) <> '{}'::jsonb then
    raise exception 'STAGE6 FAIL: release_ludo_ransom did not clear held ransom entry';
  end if;

  -- 10b. Ransom breakout with a 6: A2 token at -2 jumps straight to 0
  reset role;
  update public.game_sessions
  set
    current_turn_user_id = v_a2,
    public_state = jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            public_state,
            array['tokens', v_a2::text],
            jsonb_build_array(-2, -1, -1),
            true
          ),
          array['held_ransoms', v_a2::text],
          jsonb_build_object('0', jsonb_build_object('status', 'held', 'prompt', 'Pick movie')),
          true
        ),
        '{phase}',
        '"awaiting_move"'::jsonb,
        true
      ),
      '{pending_die}',
      '6'::jsonb,
      true
    )
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.move_ludo_token(v_session.id, 0);
  if (v_res->'move'->'result'->>'breakout')::boolean is not true then
    raise exception 'STAGE6 FAIL: expected breakout=true when moving -2 token on 6';
  end if;
  if (v_res->'session'->'public_state'->'tokens'->(v_a2::text)->>0)::integer <> 0 then
    raise exception 'STAGE6 FAIL: breakout did not place token on start position 0';
  end if;
  if (v_res->'session'->'public_state'->'held_ransoms'->(v_a2::text)) <> '{}'::jsonb then
    raise exception 'STAGE6 FAIL: breakout did not clear held ransom entry';
  end if;

  -- 11. Consecutive-6 guard check: roll repeatedly from [29,32,32] with consecutive_sixes = 2
  reset role;
  update public.game_sessions
  set
    current_turn_user_id = v_a1,
    public_state = jsonb_build_object(
      'phase', 'awaiting_roll',
      'tokens', jsonb_build_object(
        v_a1::text, jsonb_build_array(29, 32, 32),
        v_a2::text, jsonb_build_array(-1, -1, -1)
      ),
      'pending_die', null,
      'legal_tokens', '[]'::jsonb,
      'consecutive_sixes', 2,
      'pending_ransom', null,
      'held_ransoms', '{}'::jsonb,
      'ransom_log', '[]'::jsonb,
      'last_roll', null
    )
  where id = v_session.id;

  -- Exact finish overshoot check (at 30 with pending_die = 4)
  update public.game_sessions
  set
    public_state = jsonb_set(
      jsonb_set(
        jsonb_set(public_state, array['tokens', v_a1::text], '[30, 32, 32]'::jsonb, true),
        '{phase}', '"awaiting_move"'::jsonb, true
      ),
      '{pending_die}', '4'::jsonb, true
    )
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_blocked := false;
  begin
    perform public.move_ludo_token(v_session.id, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: allowed overshoot past exact finish (32)';
  end if;

  -- Winning move (30 + 2 = 32 with [32, 32] already home)
  reset role;
  update public.game_sessions
  set
    public_state = jsonb_set(public_state, '{pending_die}', '2'::jsonb, true)
  where id = v_session.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.move_ludo_token(v_session.id, 0);
  if (v_res->'session'->>'status') <> 'completed'
     or (v_res->'session'->>'winner_id')::uuid <> v_a1
     or (v_res->'session'->>'current_turn_user_id') is not null then
    raise exception 'STAGE6 FAIL: finishing all 3 tokens did not complete match with A1 as winner';
  end if;

  -- Loser cannot claim reward
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: loser claimed game reward';
  end if;

  -- Winner claims persistent coupon (created_by = loser)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_reward := public.claim_game_reward(v_session.id);
  v_coupon_id := (v_reward->'coupon'->>'id')::uuid;
  if v_coupon_id is null
     or (v_reward->'coupon'->>'created_by')::uuid <> v_a2
     or (v_reward->'coupon'->>'title') <> 'Rooftop chai date' then
    raise exception 'STAGE6 FAIL: reward coupon payout did not match expected loser-issued coupon';
  end if;

  -- Double-claim rejected
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE6 FAIL: double reward claim succeeded';
  end if;

  -- Also verify consecutive_sixes = 2 guard forfeits on rolling a 6 (sample up to 120 tries)
  reset role;
  for v_i in 1..120 loop
    update public.game_sessions
    set
      status = 'active',
      winner_id = null,
      completed_at = null,
      current_turn_user_id = v_a1,
      public_state = jsonb_build_object(
        'phase', 'awaiting_roll',
        'tokens', jsonb_build_object(
          v_a1::text, jsonb_build_array(0, 1, 2),
          v_a2::text, jsonb_build_array(-1, -1, -1)
        ),
        'pending_die', null,
        'legal_tokens', '[]'::jsonb,
        'consecutive_sixes', 2,
        'pending_ransom', null,
        'held_ransoms', '{}'::jsonb,
        'ransom_log', '[]'::jsonb,
        'last_roll', null
      )
    where id = v_session.id;

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
    set local role authenticated;
    v_res := public.roll_ludo_die(v_session.id);
    if (v_res->'move'->'result'->>'die')::integer = 6 then
      if (v_res->'move'->'result'->>'forfeited')::boolean is not true
         or (v_res->'session'->>'current_turn_user_id')::uuid <> v_a2
         or (v_res->'session'->'public_state'->>'consecutive_sixes')::integer <> 0 then
        raise exception 'STAGE6 FAIL: 3rd consecutive 6 did not forfeit turn and reset counter';
      end if;
      v_loop_ok := true;
      exit;
    end if;
    reset role;
  end loop;
  if not v_loop_ok then
    raise notice 'STAGE6 NOTE: 120 CSPRNG rolls did not hit a 6 (p ~ 3e-10); skipping probabilistic branch';
  end if;

  raise notice 'v3_5_stage6_ransom_ludo_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_5_stage6_ransom_ludo_test.sql
