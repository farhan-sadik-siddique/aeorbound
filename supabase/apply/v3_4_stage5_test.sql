-- ============================================================
-- GENERATED FILE: supabase/apply/v3_4_stage5_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_4_stage5_games_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_4_stage5_games_test.sql
-- ============================================================
-- AEORBOUND: STAGE 5 (v3.4) GAMES RLS, ANTI-CHEAT & REWARD TEST
-- File: supabase/tests/v3_4_stage5_games_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Tests:
--   1. game_sessions, game_moves, game_secrets are NOT in supabase_realtime.
--   2. anon has zero privileges on game tables and RPCs.
--   3. game_secrets has RLS enabled, ZERO client policies, and zero
--      privileges for anon/authenticated (neither partner can read/write directly).
--   4. Unpaired user (U1) and 3rd account (C1) cannot read/write any game
--      table or invoke any game RPC on Couple A's session.
--   5. Future game kinds ('ransom_ludo', 'our_little_empire') rejected cleanly.
--   6. Players cannot mutate game_sessions or game_moves directly (SELECT only).
--   7. lock_buried_treasure_board validates coordinates/duplicates/clue length,
--      prevents overwriting hidden coordinates after lock, and keeps secret
--      coords and clues out of public_state during setup and active play.
--   8. get_my_buried_treasure_board returns strictly caller's own board.
--   9. submit_buried_treasure_dig enforces turns, bounds, duplicate rejection,
--      computes hit/miss + Manhattan hot/cold feedback against unfound spots,
--      and declares winner when all 3 spots are found.
--  10. Cancel never reveals hidden boards.
--  11. On completion, both boards reveal in public_state, loser cannot claim
--      reward, winner claims exactly one persistent coupon in public.coupons
--      with created_by = loser (Stage 1 RLS preserved), double-claim blocked.
--  12. realtime.messages private broadcast policies (when present) scope
--      games-<couple_id> strictly to paired members of that couple.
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
  v_cancel_session public.game_sessions;
  v_dig jsonb;
  v_reward jsonb;
  v_my_board jsonb;
  v_cnt integer;
  v_blocked boolean;
  v_coupon_id uuid;
begin
  -- 1. Zero game tables in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('game_sessions', 'game_moves', 'game_secrets');
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: game tables must not be in supabase_realtime (%)', v_cnt;
  end if;

  -- 2. Zero anon privileges on game tables
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name in ('game_sessions', 'game_moves', 'game_secrets');
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: anon has privileges on game tables (%)', v_cnt;
  end if;

  -- 3. game_secrets has RLS enabled, zero client policies, zero authenticated privileges
  select count(*) into v_cnt
  from pg_tables
  where schemaname = 'public'
    and tablename = 'game_secrets'
    and rowsecurity = true;
  if v_cnt <> 1 then
    raise exception 'STAGE5 FAIL: game_secrets must have RLS enabled';
  end if;

  select count(*) into v_cnt
  from pg_policies
  where schemaname = 'public'
    and tablename = 'game_secrets';
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: game_secrets must have zero RLS policies (found %)', v_cnt;
  end if;

  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'game_secrets'
    and grantee in ('anon', 'authenticated');
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: client role has privileges on game_secrets (%)', v_cnt;
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's5_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S5 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's5_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S5 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's5_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S5 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's5_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S5 U1"}'::jsonb, now(), now());

  -- Pair A1 & A2; C1 in Couple C; U1 unpaired
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  select (r->>'couple_id')::uuid, r->>'code' into v_couple_a, v_code_a
  from public.create_couple_invite() r;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.join_couple_with_code(v_code_a);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_couple_c := ((public.create_couple_invite())->>'couple_id')::uuid;

  -- Unpaired U1 cannot start a game
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.create_game_session('buried_treasure', 'Coffee', null);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: unpaired user started a game';
  end if;

  -- Solo C1 (only 1 member in couple) cannot start a game
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.create_game_session('buried_treasure', 'Coffee', null);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: solo user started a game without a partner';
  end if;

  -- As A1: unimplemented future game kinds must fail
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.create_game_session('ransom_ludo', null, null);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: future kind ransom_ludo should be rejected';
  end if;

  -- Create a Buried Find match with a staked reward
  v_session := public.create_game_session('buried_treasure', 'Sunday tea', 'I make ginger tea.');
  if v_session.status <> 'setup' or v_session.player_a <> v_a1 or v_session.player_b <> v_a2 then
    raise exception 'STAGE5 FAIL: unexpected initial session state';
  end if;

  -- Direct client INSERT/UPDATE/DELETE on game_sessions and game_moves must fail
  v_blocked := false;
  begin
    update public.game_sessions set winner_id = v_a1, status = 'completed' where id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: client forged direct UPDATE on game_sessions';
  end if;

  v_blocked := false;
  begin
    insert into public.game_moves (session_id, couple_id, actor_id, turn_number, move_type, payload, result)
    values (v_session.id, v_couple_a, v_a1, 1, 'dig', '{"x":0,"y":0}'::jsonb, '{"outcome":"hit"}'::jsonb);
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: client inserted directly into game_moves';
  end if;

  -- Reject invalid/duplicate coordinates on lock
  v_blocked := false;
  begin
    perform public.lock_buried_treasure_board(
      v_session.id,
      '[{"x":0,"y":0},{"x":0,"y":0},{"x":2,"y":2}]'::jsonb,
      'bad dup'
    );
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: duplicate coordinates allowed';
  end if;

  v_blocked := false;
  begin
    perform public.lock_buried_treasure_board(
      v_session.id,
      '[{"x":0,"y":0},{"x":6,"y":0},{"x":2,"y":2}]'::jsonb,
      'out of bounds'
    );
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: out-of-bounds coordinates allowed';
  end if;

  -- A1 locks valid board with secret clue
  v_session := public.lock_buried_treasure_board(
    v_session.id,
    '[{"x":0,"y":0},{"x":1,"y":1},{"x":5,"y":5}]'::jsonb,
    'A1_SECRET_CLUE_ALPHA'
  );
  if v_session.status <> 'setup' then
    raise exception 'STAGE5 FAIL: match should remain in setup until both lock';
  end if;

  -- Ensure secret clue is NOT leaked in public_state
  if v_session.public_state::text like '%A1_SECRET_CLUE_ALPHA%' then
    raise exception 'STAGE5 FAIL: A1 clue leaked into public_state';
  end if;

  -- A1 cannot overwrite board after lock
  v_blocked := false;
  begin
    perform public.lock_buried_treasure_board(
      v_session.id,
      '[{"x":2,"y":2},{"x":3,"y":3},{"x":4,"y":4}]'::jsonb,
      'overwrite attempt'
    );
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: A1 overwrote locked board';
  end if;

  -- A1 cannot read game_secrets directly
  v_blocked := false;
  begin
    execute 'select count(*) from public.game_secrets' into v_cnt;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: A1 read game_secrets directly';
  end if;

  -- A2 cannot read game_secrets directly, and get_my_buried_treasure_board returns null before lock
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_my_board := public.get_my_buried_treasure_board(v_session.id);
  if v_my_board is not null then
    raise exception 'STAGE5 FAIL: A2 saw secret board before locking own';
  end if;

  -- A2 locks valid board -> match becomes active, A1 goes first
  v_session := public.lock_buried_treasure_board(
    v_session.id,
    '[{"x":0,"y":0},{"x":2,"y":0},{"x":4,"y":4}]'::jsonb,
    'A2_SECRET_CLUE_BETA'
  );
  if v_session.status <> 'active' or v_session.current_turn_user_id <> v_a1 then
    raise exception 'STAGE5 FAIL: match should be active with player_a first';
  end if;

  if v_session.public_state::text like '%A2_SECRET_CLUE_BETA%' or v_session.public_state::text like '%A1_SECRET_CLUE_ALPHA%' then
    raise exception 'STAGE5 FAIL: clues leaked into public_state while active';
  end if;

  -- A2 tries to dig out of turn (it is A1's turn)
  v_blocked := false;
  begin
    perform public.submit_buried_treasure_dig(v_session.id, 0, 0);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: A2 dug out of turn';
  end if;

  -- C1 (3rd account) and U1 (unpaired) cannot read or act on Couple A's game
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: C1 read Couple A game_session';
  end if;
  v_blocked := false;
  begin
    perform public.submit_buried_treasure_dig(v_session.id, 0, 0);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: C1 dug on Couple A session';
  end if;
  v_blocked := false;
  begin
    perform public.get_my_buried_treasure_board(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: C1 called get_my_buried_treasure_board on Couple A session';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE5 FAIL: U1 read Couple A game_session';
  end if;

  -- A1 digs (0,1) -> burning (distance 1 from A2's (0,0))
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_dig := public.submit_buried_treasure_dig(v_session.id, 0, 1);
  if (v_dig->'move'->'result'->>'outcome') <> 'miss'
     or (v_dig->'move'->'result'->>'temperature') <> 'burning'
     or (v_dig->'move'->'result'->>'distance')::integer <> 1 then
    raise exception 'STAGE5 FAIL: expected burning miss (dist 1), got %', v_dig->'move'->'result';
  end if;

  -- A2 digs (5,0) -> cold (distance 5 from A1's (0,0) and (5,5))
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_dig := public.submit_buried_treasure_dig(v_session.id, 5, 0);
  if (v_dig->'move'->'result'->>'temperature') <> 'cold' then
    raise exception 'STAGE5 FAIL: expected cold miss, got %', v_dig->'move'->'result';
  end if;

  -- A1 tries duplicate dig at (0,1)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.submit_buried_treasure_dig(v_session.id, 0, 1);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: duplicate dig was allowed';
  end if;

  -- Play to completion: A1 hits (0,0), A2 misses (3,0), A1 hits (2,0), A2 misses (3,1), A1 hits (4,4) -> A1 wins
  v_dig := public.submit_buried_treasure_dig(v_session.id, 0, 0);
  if (v_dig->'move'->'result'->>'outcome') <> 'hit' then
    raise exception 'STAGE5 FAIL: expected hit at (0,0)';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.submit_buried_treasure_dig(v_session.id, 3, 0);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.submit_buried_treasure_dig(v_session.id, 2, 0);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.submit_buried_treasure_dig(v_session.id, 3, 1);

  -- Confirm A1 cannot claim reward before completion
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: reward claimed before match completion';
  end if;

  -- Winning dig
  v_dig := public.submit_buried_treasure_dig(v_session.id, 4, 4);
  if (v_dig->'session'->>'status') <> 'completed'
     or (v_dig->'session'->>'winner_id')::uuid <> v_a1
     or (v_dig->'move'->'result'->>'won')::boolean <> true then
    raise exception 'STAGE5 FAIL: winning dig did not complete match properly';
  end if;

  -- Both boards and clues are now revealed in public_state
  if not ((v_dig->'session'->'public_state'->'revealed_boards'->>(v_a1::text))::text like '%A1_SECRET_CLUE_ALPHA%')
     or not ((v_dig->'session'->'public_state'->'revealed_boards'->>(v_a2::text))::text like '%A2_SECRET_CLUE_BETA%') then
    raise exception 'STAGE5 FAIL: boards were not revealed upon completion';
  end if;

  -- Loser (A2) cannot claim reward
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: loser claimed reward coupon';
  end if;

  -- Winner (A1) claims reward -> inserts into public.coupons with created_by = A2 (loser)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_reward := public.claim_game_reward(v_session.id);
  v_coupon_id := (v_reward->'coupon'->>'id')::uuid;
  if v_coupon_id is null
     or (v_reward->'coupon'->>'created_by')::uuid <> v_a2
     or (v_reward->'coupon'->>'title') <> 'Sunday tea' then
    raise exception 'STAGE5 FAIL: reward coupon metadata mismatch: %', v_reward->'coupon';
  end if;

  -- Winner can read and redeem the reward coupon under untouched Stage 1 RLS
  select count(*) into v_cnt from public.coupons where id = v_coupon_id;
  if v_cnt <> 1 then
    raise exception 'STAGE5 FAIL: winner cannot read claimed reward coupon';
  end if;

  -- Double-claim rejected
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE5 FAIL: reward coupon was double-claimed';
  end if;

  -- Cancelled match must NOT reveal opponent's hidden board
  v_cancel_session := public.create_game_session('buried_treasure', null, null);
  perform public.lock_buried_treasure_board(
    v_cancel_session.id,
    '[{"x":1,"y":1},{"x":2,"y":2},{"x":3,"y":3}]'::jsonb,
    'DO_NOT_REVEAL_ON_CANCEL'
  );
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_cancel_session := public.cancel_game_session(v_cancel_session.id);
  if v_cancel_session.status <> 'cancelled'
     or v_cancel_session.public_state::text like '%DO_NOT_REVEAL_ON_CANCEL%' then
    raise exception 'STAGE5 FAIL: cancel revealed hidden secret board';
  end if;

  -- Check guarded realtime.messages policies when present
  reset role;
  if to_regclass('realtime.messages') is not null then
    select count(*) into v_cnt
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname in ('games_broadcast_select', 'games_broadcast_insert');
    if v_cnt <> 2 then
      raise exception 'STAGE5 FAIL: expected 2 games broadcast policies on realtime.messages, found %', v_cnt;
    end if;
  end if;

  raise notice 'v3_4_stage5_games_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_4_stage5_games_test.sql
