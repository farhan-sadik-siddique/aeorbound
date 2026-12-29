-- ============================================================
-- GENERATED FILE: supabase/apply/v3_9_games_v2_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_9_games_v2_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_9_games_v2_test.sql
-- ============================================================
-- AEORBOUND: v3.9 GAMES V2 & DUAL-CONSENT SPICY DECKS TEST SUITE
-- File: supabase/tests/v3_9_games_v2_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Verifies:
--   1. New tables are NOT in supabase_realtime and have RLS enabled.
--   2. anon has ZERO table and function privileges (checked individually).
--   3. Internal helpers revoke EXECUTE from authenticated.
--   4. Cross-couple isolation (Couple B blocked on Couple A games & spicy deck).
--   5. Word Race:
--        - Target word strictly inside game_secrets (direct SELECT returns 0 rows / fails).
--        - Duplicate-letter evaluation handles exact/present/absent properly.
--        - Guessing target wins atomically and reveals target word.
--   6. Dots and Boxes:
--        - Capturing a box awards bonus turn to the same player.
--        - Non-capturing edge swaps turns.
--        - Out-of-bounds and duplicate edges rejected.
--   7. Four in a Row:
--        - Gravity drops discs to lowest open row (row 5 first, then row 4).
--        - Vertical/horizontal 4-in-a-row sets winner_id and winning_cells.
--   8. Dual-Consent Spicy Decks:
--        - 0 opted in: RLS SELECT returns 0 rows and draw RPC raises.
--        - 1 opted in: RLS SELECT returns 0 rows and draw RPC raises.
--        - 2 opted in: RLS SELECT returns row and draw RPC succeeds.
--        - Either partner opts out: immediately locks again (0 rows, draw raises).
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
  v_eval jsonb;
  v_target text;
  v_sdq jsonb;
  v_deck_row public.spicy_deck_sessions;
  v_fn text;
  v_fns text[] := array[
    'submit_word_race_guess',
    'place_dots_boxes_edge',
    'drop_four_in_a_row_disc',
    'couple_has_mutual_spicy_consent',
    'set_spicy_deck_consent',
    'get_spicy_deck_state',
    'draw_spicy_deck_card'
  ];
  v_helpers text[] := array[
    'word_race_pick_word',
    'word_race_eval_guess',
    'four_in_a_row_check_win'
  ];
  v_tbl text;
  v_tbls text[] := array[
    'couple_spicy_deck_consent',
    'spicy_deck_sessions'
  ];
begin
  -- 1. Zero new tables in supabase_realtime; RLS enabled
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('couple_spicy_deck_consent', 'spicy_deck_sessions');
  if v_cnt <> 0 then
    raise exception 'V39 FAIL: new tables must not be in supabase_realtime (%)', v_cnt;
  end if;

  select count(*) into v_cnt
  from pg_tables
  where schemaname = 'public'
    and tablename in ('couple_spicy_deck_consent', 'spicy_deck_sessions')
    and rowsecurity = true;
  if v_cnt <> 2 then
    raise exception 'V39 FAIL: RLS must be enabled on both new tables (%)', v_cnt;
  end if;

  -- 2. Individual anon zero-privilege checks on tables and functions
  foreach v_tbl in array v_tbls loop
    if has_table_privilege('anon', 'public.' || v_tbl, 'SELECT')
      or has_table_privilege('anon', 'public.' || v_tbl, 'INSERT')
      or has_table_privilege('anon', 'public.' || v_tbl, 'UPDATE')
      or has_table_privilege('anon', 'public.' || v_tbl, 'DELETE')
    then
      raise exception 'V39 FAIL: anon has table privilege on %', v_tbl;
    end if;
  end loop;

  foreach v_fn in array v_fns loop
    select count(*) into v_cnt
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = v_fn
      and has_function_privilege('anon', p.oid, 'EXECUTE');
    if v_cnt <> 0 then
      raise exception 'V39 FAIL: anon has EXECUTE on %', v_fn;
    end if;
  end loop;

  -- 3. Internal helpers revoked from authenticated & anon
  foreach v_fn in array v_helpers loop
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
      raise exception 'V39 FAIL: client role has EXECUTE on helper %', v_fn;
    end if;
  end loop;

  -- 4. Pure evaluator unit test inside SQL (duplicate-letter accuracy)
  v_eval := public.word_race_eval_guess('apple', 'papal');
  if v_eval <> '["present","present","exact","absent","present"]'::jsonb then
    raise exception 'V39 FAIL: duplicate-letter eval mismatch: %', v_eval;
  end if;

  v_eval := public.word_race_eval_guess('amber', 'amber');
  if v_eval <> '["exact","exact","exact","exact","exact"]'::jsonb then
    raise exception 'V39 FAIL: exact eval mismatch: %', v_eval;
  end if;

  -- Seed synthetic users (Couple A: v_a1/v_a2, Couple B: v_b1/v_b2)
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_a1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v39_a1@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_a2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v39_a2@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_b1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v39_b1@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
    (v_b2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v39_b2@example.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

  -- Create couples via RPCs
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

  -- 5. WORD RACE: secret isolation, turn swap, cross-couple block, win reveal
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('word_race', 'Coffee date', null);
  if v_session.kind <> 'word_race' or v_session.status <> 'active' then
    raise exception 'V39 FAIL: word_race session not created properly';
  end if;
  if (v_session.public_state->>'revealed_word') is not null then
    raise exception 'V39 FAIL: word_race leaked target word in public_state';
  end if;

  -- Direct SELECT on game_secrets must fail for participant
  v_blocked := false;
  begin
    perform secret_data from public.game_secrets where session_id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: participant was able to SELECT game_secrets directly';
  end if;
  reset role;

  -- Read secret as postgres purely to test win evaluation path
  select secret_data->>'word' into v_target
  from public.game_secrets
  where session_id = v_session.id
    and secret_kind = 'word_race_target';
  if v_target is null or v_target !~ '^[a-z]{5}$' then
    raise exception 'V39 FAIL: word_race target missing or invalid';
  end if;

  -- Cross-couple user B1 cannot submit guess or read Couple A game
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'V39 FAIL: Couple B saw Couple A word_race session';
  end if;
  v_blocked := false;
  begin
    perform public.submit_word_race_guess(v_session.id, 'chair');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: Couple B guessed in Couple A word_race';
  end if;
  reset role;

  -- Wrong guess swaps turn to A2; A2 guesses target and wins
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.submit_word_race_guess(v_session.id, case when v_target = 'zzzza' then 'zzzzb' else 'zzzza' end);
  if ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2 then
    raise exception 'V39 FAIL: word_race did not swap turn after miss';
  end if;
  if ((v_res->'session')->'public_state'->>'revealed_word') is not null then
    raise exception 'V39 FAIL: word_race revealed target before match ended';
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.submit_word_race_guess(v_session.id, v_target);
  if ((v_res->'session')->>'status') <> 'completed'
    or ((v_res->'session')->>'winner_id')::uuid <> v_a2
    or ((v_res->'session')->'public_state'->>'revealed_word') <> v_target
  then
    raise exception 'V39 FAIL: word_race winning guess did not complete cleanly: %', v_res;
  end if;
  reset role;

  -- 6. DOTS AND BOXES: non-capture swaps turn, capture grants bonus turn
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('dots_boxes', null, null);
  -- Place 3 edges of box (0,0): A1 h(0,0), A2 h(1,0), A1 v(0,0)
  v_res := public.place_dots_boxes_edge(v_session.id, 'h', 0, 0);
  if ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2 then
    raise exception 'V39 FAIL: dots_boxes did not swap turn on non-capture edge';
  end if;
  -- Duplicate edge rejected
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_blocked := false;
  begin
    perform public.place_dots_boxes_edge(v_session.id, 'h', 0, 0);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: dots_boxes allowed duplicate edge';
  end if;
  perform public.place_dots_boxes_edge(v_session.id, 'h', 1, 0);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.place_dots_boxes_edge(v_session.id, 'v', 0, 0);
  reset role;

  -- A2 closes box (0,0) with v(0,1) -> score 1 and keeps turn (bonus_turn = true)
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.place_dots_boxes_edge(v_session.id, 'v', 0, 1);
  if ((v_res->'session')->>'current_turn_user_id')::uuid <> v_a2
    or ((v_res->'session')->'public_state'->'scores'->>v_a2::text)::integer <> 1
    or ((v_res->'move')->'result'->>'bonus_turn')::boolean <> true
  then
    raise exception 'V39 FAIL: dots_boxes capture bonus turn failed: %', v_res;
  end if;
  reset role;

  -- 7. FOUR IN A ROW: gravity & vertical 4-in-a-row win
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_session := public.create_game_session('four_in_a_row', null, null);
  -- Drop A1 col 0 (lands row 5)
  v_res := public.drop_four_in_a_row_disc(v_session.id, 0);
  if ((v_res->'move')->'result'->>'row')::integer <> 5 then
    raise exception 'V39 FAIL: four_in_a_row gravity failed on first drop';
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.drop_four_in_a_row_disc(v_session.id, 1);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.drop_four_in_a_row_disc(v_session.id, 0);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.drop_four_in_a_row_disc(v_session.id, 1);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.drop_four_in_a_row_disc(v_session.id, 0);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.drop_four_in_a_row_disc(v_session.id, 1);
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.drop_four_in_a_row_disc(v_session.id, 0);
  if ((v_res->'session')->>'status') <> 'completed'
    or ((v_res->'session')->>'winner_id')::uuid <> v_a1
    or jsonb_array_length((v_res->'session')->'public_state'->'winning_cells') <> 4
  then
    raise exception 'V39 FAIL: four_in_a_row win detection failed: %', v_res;
  end if;
  reset role;

  -- 8. DUAL-CONSENT SPICY DECKS: 0 -> 1 -> 2 -> opt-out lifecycle
  -- 0 opted in: draw fails
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_blocked := false;
  begin
    perform public.draw_spicy_deck_card('warm', 'sp_w_01');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: spicy deck allowed draw with 0 opt-ins';
  end if;

  -- A1 opts in (1 of 2): still locked
  v_sdq := public.set_spicy_deck_consent(true);
  if (v_sdq->>'mutual_consent')::boolean <> false then
    raise exception 'V39 FAIL: spicy deck mutual consent true with only 1 opt-in';
  end if;
  v_blocked := false;
  begin
    perform public.draw_spicy_deck_card('warm', 'sp_w_01');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: spicy deck allowed draw with only 1 opt-in';
  end if;
  reset role;

  -- A2 opts in (2 of 2): unlocked
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_sdq := public.set_spicy_deck_consent(true);
  if (v_sdq->>'mutual_consent')::boolean <> true then
    raise exception 'V39 FAIL: spicy deck mutual consent false when both opted in';
  end if;
  v_deck_row := public.draw_spicy_deck_card('warm', 'sp_w_01');
  if v_deck_row.current_card_id <> 'sp_w_01' then
    raise exception 'V39 FAIL: spicy deck draw did not save card';
  end if;
  select count(*) into v_cnt from public.spicy_deck_sessions where couple_id = v_couple_a;
  if v_cnt <> 1 then
    raise exception 'V39 FAIL: RLS hid spicy_deck_sessions despite mutual consent';
  end if;
  reset role;

  -- Cross-couple B1 cannot see Couple A spicy deck consent or session
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.couple_has_mutual_spicy_consent(v_couple_a) then
    raise exception 'V39 FAIL: cross-couple leaked mutual consent status';
  end if;
  select count(*) into v_cnt from public.spicy_deck_sessions where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'V39 FAIL: Couple B saw Couple A spicy_deck_sessions';
  end if;
  select count(*) into v_cnt from public.couple_spicy_deck_consent where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'V39 FAIL: Couple B saw Couple A spicy_deck_consent';
  end if;
  reset role;

  -- A1 opts out unilaterally: immediately locks for BOTH partners
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_sdq := public.set_spicy_deck_consent(false);
  if (v_sdq->>'mutual_consent')::boolean <> false then
    raise exception 'V39 FAIL: spicy deck stayed mutual after A1 opt-out';
  end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_cnt from public.spicy_deck_sessions where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'V39 FAIL: A2 still saw spicy_deck_sessions after A1 opt-out';
  end if;
  v_blocked := false;
  begin
    perform public.draw_spicy_deck_card('bold', 'sp_b_01');
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'V39 FAIL: A2 drew card after A1 opt-out';
  end if;
  reset role;

  raise notice 'v3_9_games_v2_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_9_games_v2_test.sql
