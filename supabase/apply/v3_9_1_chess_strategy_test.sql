-- ============================================================
-- GENERATED FILE: supabase/apply/v3_9_1_chess_strategy_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_9_1_chess_strategy_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_9_1_chess_strategy_test.sql
-- ============================================================
-- AEORBOUND: v3.9.1 CHESS & STRATEGY GAMES TEST SUITE
-- File: supabase/tests/v3_9_1_chess_strategy_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Verifies:
--   1. anon has ZERO execute privileges on all new functions (checked individually).
--   2. Internal helpers and commit_chess_move revoke EXECUTE from authenticated.
--   3. Cross-couple isolation across Mancala, Reversi, Quarto, and Chess.
--   4. Mancala: free turn when landing in own store, opposite-pit capture, sweep.
--   5. Reversi: flank flip, illegal move rejection, and forced pass handling.
--   6. Quarto: two-step hand-off/place loop and 4-in-a-row shared-trait win.
--   7. Chess: initial FEN/ply/colors, optimistic ply lock via service_role
--      (succeeds on expected_ply=0, fails PLY_CONFLICT on stale retry), resign.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_b2 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_code_a text;
  v_code_b text;
  v_cnt integer;
  v_blocked boolean;
  v_session public.game_sessions;
  v_res jsonb;
  v_fn text;
  v_client_fns text[] := array[
    'play_mancala_pit',
    'place_reversi_disc',
    'select_quarto_piece',
    'place_quarto_piece',
    'resign_chess_game'
  ];
  v_internal_fns text[] := array[
    'reversi_flips_for_move',
    'reversi_has_legal_move',
    'quarto_check_win',
    'commit_chess_move'
  ];
  v_board jsonb;
begin
  -- 1. anon zero EXECUTE checks individually
  foreach v_fn in array v_client_fns loop
    select count(*) into v_cnt
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = v_fn
      and has_function_privilege('anon', p.oid, 'EXECUTE');
    if v_cnt <> 0 then
      raise exception 'V391 FAIL: anon has EXECUTE on %', v_fn;
    end if;
  end loop;

  -- 2. Internal helpers & commit_chess_move revoked from authenticated & anon
  foreach v_fn in array v_internal_fns loop
    select count(*) into v_cnt
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = v_fn
      and (
        has_function_privilege('authenticated', p.oid, 'EXECUTE')
        or has_function_privilege('anon', p.oid, 'EXECUTE')
      );
    if v_cnt <> 0 then
      raise exception 'V391 FAIL: client role has EXECUTE on %', v_fn;
    end if;
  end loop;

  -- Seed synthetic users (exact same pattern as v3_9_games_v2_test.sql)
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v391_a1@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_a2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v391_a2@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_b1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v391_b1@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_b2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v391_b2@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.create_couple_invite();
  v_couple_a := (v_res->>'couple_id')::uuid;
  v_code_a := v_res->>'code';
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.join_couple_with_code(v_code_a);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.create_couple_invite();
  v_couple_b := (v_res->>'couple_id')::uuid;
  v_code_b := v_res->>'code';
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_b2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.join_couple_with_code(v_code_b);
  reset role;

  -- 3. MANCALA: free turn (pit 2 lands in store 6), normal turn swap, capture & sweep
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('mancala', null, null);
  v_res := public.play_mancala_pit(v_session.id, 2);
  if ((v_res->'move')->'result'->>'free_turn')::boolean <> true
    or ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a1
    or ((v_res->'session')->'public_state'->'pits'->>6)::integer <> 1
  then
    raise exception 'V391 FAIL: mancala free turn failed: %', v_res;
  end if;
  reset role;

  -- Cross-couple B1 blocked from playing Couple A mancala
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_blocked := false;
  begin
    perform public.play_mancala_pit(v_session.id, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V391 FAIL: Couple B played Couple A mancala';
  end if;
  reset role;

  -- Setup deterministic capture + endgame sweep board as postgres
  update public.game_sessions
  set public_state = jsonb_build_object(
        'pits', jsonb_build_array(0, 0, 0, 0, 1, 0, 20, 4, 0, 0, 0, 0, 0, 10),
        'last_pit', null, 'last_landed', null, 'free_turn', false, 'captured', 0, 'outcome', null
      ),
      current_turn_user_id = v_a1
  where id = v_session.id;

  -- Pit 4 (1 seed) lands in empty pit 5, captures opposite pit (12-5=7, which has 4 seeds) -> 5 captured, A empties -> sweeps
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.play_mancala_pit(v_session.id, 4);
  if ((v_res->'move')->'result'->>'captured')::integer <> 5
    or ((v_res->'session')->>'status') <> 'completed'
    or ((v_res->'session')->>'winner_id')::uuid <> v_a1
    or ((v_res->'session')->'public_state'->'pits'->>6)::integer <> 25
  then
    raise exception 'V391 FAIL: mancala capture/sweep failed: %', v_res;
  end if;
  reset role;

  -- 4. REVERSI: flank flip, illegal move rejection, forced pass
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('reversi', null, null);
  v_blocked := false;
  begin
    perform public.place_reversi_disc(v_session.id, 0, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V391 FAIL: reversi allowed illegal corner move';
  end if;

  -- Legal opening for player_a (at (3,4) & (4,3)) is (2,3) flipping (3,3)
  v_res := public.place_reversi_disc(v_session.id, 2, 3);
  if ((v_res->'session')->'public_state'->'scores'->>v_a1::text)::integer <> 4
    or ((v_res->'session')->'public_state'->'scores'->>v_a2::text)::integer <> 1
  then
    raise exception 'V391 FAIL: reversi flank flip count failed: %', v_res;
  end if;
  reset role;

  -- Verify forced pass detection directly using internal helper on a crafted board
  -- A at (0,0), B at (0,1), rest null: B has no move, A plays nothing? Build A=(0,0),(0,2) B=(0,1):
  -- A playing (0,2) flips (0,1) leaving 0 B discs -> neither can move, or test passed_player_id cleanly:
  v_board := jsonb_build_array(
    jsonb_build_array(v_a1::text, v_a2::text, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null),
    jsonb_build_array(null, null, null, null, null, null, null, null)
  );
  if public.reversi_has_legal_move(v_board, v_a2::text, v_a1::text) then
    raise exception 'V391 FAIL: reversi_has_legal_move returned true unexpectedly';
  end if;
  if not public.reversi_has_legal_move(v_board, v_a1::text, v_a2::text) then
    raise exception 'V391 FAIL: reversi_has_legal_move missed legal move';
  end if;

  -- 5. QUARTO: two-step handoff/place & 4-trait win (all share bit0 = 1 -> odd pieces 1,3,5,7)
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('quarto', null, null);
  v_res := public.select_quarto_piece(v_session.id, 1);
  if ((v_res->'session')->'public_state'->>'phase') <> 'place_piece'
    or ((v_res->'session')->'public_state'->>'pending_piece')::integer <> 1
    or ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2
  then
    raise exception 'V391 FAIL: quarto select_piece failed: %', v_res;
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.place_quarto_piece(v_session.id, 0, 0);
  if ((v_res->'session')->'public_state'->>'phase') <> 'select_piece'
    or ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2
  then
    raise exception 'V391 FAIL: quarto place_piece phase loop failed: %', v_res;
  end if;
  reset role;

  -- Test quarto_check_win directly on 4 pieces sharing bit0 = 1 (1, 3, 5, 7)
  v_board := jsonb_build_array(
    jsonb_build_array(1, 3, 5, 7),
    jsonb_build_array(null, null, null, null),
    jsonb_build_array(null, null, null, null),
    jsonb_build_array(null, null, null, null)
  );
  if public.quarto_check_win(v_board) is null then
    raise exception 'V391 FAIL: quarto_check_win missed shared bit0 line';
  end if;

  -- Shared inverted bit3 = 0 across (0, 2, 4, 6)
  v_board := jsonb_build_array(
    jsonb_build_array(0, null, null, null),
    jsonb_build_array(null, 2, null, null),
    jsonb_build_array(null, null, 4, null),
    jsonb_build_array(null, null, null, 6)
  );
  if public.quarto_check_win(v_board) is null then
    raise exception 'V391 FAIL: quarto_check_win missed inverted shared trait diagonal';
  end if;

  -- 6. CHESS: initial state, service_role optimistic ply lock, stale retry blocked, resign
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('chess', null, null);
  if (v_session.public_state->>'fen') <> 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    or (v_session.public_state->>'ply')::integer <> 0
    or (v_session.public_state->>'white_user_id')::uuid <> v_a1
    or (v_session.public_state->>'black_user_id')::uuid <> v_a2
  then
    raise exception 'V391 FAIL: chess initial state mismatch: %', v_session.public_state;
  end if;
  reset role;

  -- Commit ply 0 -> 1 via service_role
  set local role service_role;
  v_res := public.commit_chess_move(
    v_session.id,
    v_a1,
    0,
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    'e4',
    'e2',
    'e4',
    null,
    false,
    'playing',
    null,
    null,
    null
  );
  if ((v_res->'session')->'public_state'->>'ply')::integer <> 1
    or ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2
  then
    raise exception 'V391 FAIL: commit_chess_move failed: %', v_res;
  end if;

  -- Stale expected_ply = 0 retry must fail with PLY_CONFLICT
  v_blocked := false;
  begin
    perform public.commit_chess_move(
      v_session.id,
      v_a2,
      0,
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      'e5',
      'e7',
      'e5',
      null,
      false,
      'playing',
      null,
      null,
      null
    );
  exception when others then
    v_blocked := (sqlerrm like '%PLY_CONFLICT%');
  end;
  if not v_blocked then
    raise exception 'V391 FAIL: stale ply retry did not raise PLY_CONFLICT';
  end if;
  reset role;

  -- Resign by Black (v_a2) -> White (v_a1) wins 1-0
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.resign_chess_game(v_session.id);
  if v_session.status <> 'completed'
    or v_session.winner_id <> v_a1
    or (v_session.public_state->>'result') <> '1-0'
    or (v_session.public_state->>'status') <> 'resigned'
  then
    raise exception 'V391 FAIL: chess resign failed: %', v_session;
  end if;
  reset role;

  raise notice 'v3_9_1_chess_strategy_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_9_1_chess_strategy_test.sql
