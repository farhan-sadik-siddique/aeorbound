-- ============================================================
-- GENERATED FILE: supabase/apply/v3_7_stage8_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_7_stage8_couple_extras_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_7_stage8_couple_extras_test.sql
-- ============================================================
-- AEORBOUND: STAGE 8 (v3.7) SECURITY & FEATURE TEST SUITE
-- File: supabase/tests/v3_7_stage8_couple_extras_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Verifies:
--   1. Stage 8 tables are NOT in supabase_realtime and have RLS enabled.
--   2. anon has zero privileges on Stage 8 tables and RPCs.
--   3. Internal mind_sync_* helpers revoke EXECUTE from authenticated.
--   4. Unpaired (U1) and cross-couple (C1) users are blocked on all Stage 8
--      tables and RPCs.
--   5. Mind-Sync Spectrum:
--        - Hidden target stored strictly in game_secrets (never in public_state).
--        - Clue giver can read target; Guesser is REJECTED before guess lock.
--        - Clue submission validates length and swaps turn to guesser.
--        - Guess lock reveals target, scores 0..4 by proximity, alternates roles
--          for 5 rounds, picks a deterministic winner, and lets winner claim
--          staked reward coupon.
--   6. Sealed Daily Question:
--        - Partner B submits first; Partner A sees partner_answered=true,
--          revealed=false, partner_answer=null (both RPC and direct SELECT).
--        - Once Partner A submits, BOTH partners see revealed=true and both
--          answer texts simultaneously.
--        - Post-reveal edits are rejected.
--   7. Shared Doodle Canvas:
--        - Validates color token allowlist, stroke size bounds, and 64 KiB cap.
--        - Rejects direct client INSERT/UPDATE/DELETE.
--        - Cross-couple and unpaired users cannot read/write Couple A doodle.
--        - Clear resets strokes to empty array and increments revision.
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
  v_target_res jsonb;
  v_target_val integer;
  v_clue_res jsonb;
  v_guess_res jsonb;
  v_round integer;
  v_giver uuid;
  v_guesser uuid;
  v_guess_val integer;
  v_reward jsonb;
  v_sdq_date date := date '2026-12-27';
  v_sdq jsonb;
  v_doodle public.couple_doodles;
  v_big_strokes jsonb;
  v_cnt integer;
  v_blocked boolean;
begin
  -- 1. Zero Stage 8 tables in supabase_realtime; RLS enabled on both new tables
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('sealed_daily_answers', 'couple_doodles', 'game_sessions', 'game_moves', 'game_secrets');
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: Stage 8 tables must not be in supabase_realtime (%)', v_cnt;
  end if;

  select count(*) into v_cnt
  from pg_tables
  where schemaname = 'public'
    and tablename in ('sealed_daily_answers', 'couple_doodles')
    and rowsecurity = true;
  if v_cnt <> 2 then
    raise exception 'STAGE8 FAIL: RLS must be enabled on sealed_daily_answers and couple_doodles';
  end if;

  -- 2. Zero anon privileges on Stage 8 tables & RPCs
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name in ('sealed_daily_answers', 'couple_doodles');
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: anon has table privileges on Stage 8 tables (%)', v_cnt;
  end if;

  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'get_mind_sync_target',
      'submit_mind_sync_clue',
      'submit_mind_sync_guess',
      'get_sealed_daily_question',
      'submit_sealed_daily_answer',
      'save_couple_doodle',
      'clear_couple_doodle'
    )
    and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: anon has EXECUTE on Stage 8 RPCs (%)', v_cnt;
  end if;

  -- 3. Internal helpers revoked from authenticated
  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'mind_sync_random_int',
      'mind_sync_shuffle_array',
      'mind_sync_score_for_diff',
      'mind_sync_pick_deck'
    )
    and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: authenticated must not execute mind_sync internal helpers (%)', v_cnt;
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's8_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S8 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's8_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S8 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's8_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S8 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's8_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S8 U1"}'::jsonb, now(), now());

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

  -- ============================================================
  -- TEST A: MIND-SYNC SPECTRUM (secret isolation & 5-round flow)
  -- ============================================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_session := public.create_game_session('mind_sync', 'Chai date', 'Evening walk and tea.');

  if v_session.kind <> 'mind_sync' or v_session.status <> 'active' then
    raise exception 'STAGE8 FAIL: unexpected mind_sync session init';
  end if;

  if (v_session.public_state ? 'target') then
    raise exception 'STAGE8 FAIL: secret target leaked in public_state';
  end if;

  -- Guesser (A2) MUST NOT read secret target before guess lock
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.get_mind_sync_target(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: guesser read hidden Mind-Sync target';
  end if;

  -- Direct SELECT on game_secrets must fail for guesser
  v_blocked := false;
  begin
    perform count(*) from public.game_secrets where session_id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: client queried game_secrets directly';
  end if;

  -- Cross-couple (C1) and unpaired (U1) cannot read target or submit clue/guess
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.get_mind_sync_target(v_session.id);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: cross-couple read Mind-Sync target';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.submit_mind_sync_clue(v_session.id, 'leak');
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: unpaired user submitted Mind-Sync clue';
  end if;

  -- Play through all 5 alternating rounds
  for v_round in 1..5 loop
    v_giver := (v_session.public_state->>'clue_giver_id')::uuid;
    v_guesser := (v_session.public_state->>'guesser_id')::uuid;

    -- Clue giver fetches hidden target
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_giver::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
    v_target_res := public.get_mind_sync_target(v_session.id);
    v_target_val := (v_target_res->>'target')::integer;
    if v_target_val < 0 or v_target_val > 100 then
      raise exception 'STAGE8 FAIL: mind_sync target out of bounds: %', v_target_val;
    end if;

    -- Clue giver submits clue
    v_clue_res := public.submit_mind_sync_clue(v_session.id, 'Hint round ' || v_round::text);
    v_session := jsonb_populate_record(null::public.game_sessions, v_clue_res->'session');

    -- Guesser still CANNOT fetch hidden target even after clue is submitted
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_guesser::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
    v_blocked := false;
    begin
      perform public.get_mind_sync_target(v_session.id);
    exception when raise_exception then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'STAGE8 FAIL: guesser read hidden target during awaiting_guess';
    end if;

    -- Round 1 exact hit (4 pts), others intentionally offset to verify scoring
    if v_round = 1 then
      v_guess_val := v_target_val;
    else
      v_guess_val := case when v_target_val > 50 then v_target_val - 10 else v_target_val + 10 end;
    end if;

    v_guess_res := public.submit_mind_sync_guess(v_session.id, v_guess_val);
    v_session := jsonb_populate_record(null::public.game_sessions, v_guess_res->'session');

    if v_round = 1 and (v_guess_res->'reveal'->>'points')::integer <> 4 then
      raise exception 'STAGE8 FAIL: exact guess should score 4 points, got %', v_guess_res->'reveal'->>'points';
    end if;
    if v_round > 1 and (v_guess_res->'reveal'->>'points')::integer <> 2 then
      raise exception 'STAGE8 FAIL: diff=10 guess should score 2 points, got %', v_guess_res->'reveal'->>'points';
    end if;
  end loop;

  if v_session.status <> 'completed' or v_session.winner_id is null then
    raise exception 'STAGE8 FAIL: mind_sync match did not complete with winner after 5 rounds';
  end if;

  -- Winner can claim reward coupon
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_session.winner_id::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_reward := public.claim_game_reward(v_session.id);
  if v_reward->'coupon'->>'id' is null then
    raise exception 'STAGE8 FAIL: winner failed to claim mind_sync reward coupon';
  end if;

  -- ============================================================
  -- TEST B: SEALED DAILY QUESTION (server-enforced mutual reveal)
  -- ============================================================
  -- Partner B (A2) answers first
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_sdq := public.submit_sealed_daily_answer(v_sdq_date, 'sdq01', 'Partner B secret answer text');
  if (v_sdq->>'revealed')::boolean <> false or (v_sdq->>'partner_answered')::boolean <> false then
    raise exception 'STAGE8 FAIL: B should not see revealed after only B answered';
  end if;

  -- Partner A checks BEFORE submitting: must see partner_answered=true, revealed=false, partner_answer=null
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_sdq := public.get_sealed_daily_question(v_sdq_date);
  if (v_sdq->>'partner_answered')::boolean <> true
     or (v_sdq->>'revealed')::boolean <> false
     or (v_sdq->>'partner_answer') is not null then
    raise exception 'STAGE8 FAIL: Partner A leaked Partner B answer before submitting: %', v_sdq;
  end if;

  -- Direct SELECT by Partner A MUST return 0 rows (cannot bypass RPC)
  select count(*) into v_cnt
  from public.sealed_daily_answers
  where couple_id = v_couple_a and question_date = v_sdq_date;
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: Partner A read Partner B row directly via SELECT (%)', v_cnt;
  end if;

  -- Direct INSERT by authenticated must fail
  v_blocked := false;
  begin
    insert into public.sealed_daily_answers (couple_id, question_date, prompt_id, author_id, answer)
    values (v_couple_a, v_sdq_date, 'sdq01', v_a1, 'direct write');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: authenticated inserted directly into sealed_daily_answers';
  end if;

  -- Cross-couple (C1) and unpaired (U1) cannot read Couple A daily answers
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt
  from public.sealed_daily_answers
  where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: cross-couple read sealed_daily_answers';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.get_sealed_daily_question(v_sdq_date);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: unpaired user called get_sealed_daily_question';
  end if;

  -- Partner A submits -> BOTH answers unlock simultaneously
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_sdq := public.submit_sealed_daily_answer(v_sdq_date, 'sdq01', 'Partner A answer text');
  if (v_sdq->>'revealed')::boolean <> true
     or (v_sdq->>'partner_answer') <> 'Partner B secret answer text'
     or (v_sdq->>'my_answer') <> 'Partner A answer text' then
    raise exception 'STAGE8 FAIL: mutual reveal failed for A: %', v_sdq;
  end if;

  -- Partner B reads and also sees both answers
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_sdq := public.get_sealed_daily_question(v_sdq_date);
  if (v_sdq->>'revealed')::boolean <> true
     or (v_sdq->>'partner_answer') <> 'Partner A answer text' then
    raise exception 'STAGE8 FAIL: mutual reveal failed for B: %', v_sdq;
  end if;

  -- Editing after reveal must be blocked
  v_blocked := false;
  begin
    perform public.submit_sealed_daily_answer(v_sdq_date, 'sdq01', 'Edited too late');
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: post-reveal edit should be rejected';
  end if;

  -- ============================================================
  -- TEST C: SHARED DOODLE CANVAS (validation, size cap, isolation)
  -- ============================================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  -- Invalid raw hex color token rejected
  v_blocked := false;
  begin
    perform public.save_couple_doodle('[{"color":"#ff0000","size":4,"points":[[10,10,0.5]]}]'::jsonb);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: raw hex color should be rejected in couple_doodles';
  end if;

  -- Oversized >64 KiB payload rejected
  select jsonb_agg(jsonb_build_object(
    'color', 'ink',
    'size', 4,
    'points', (select jsonb_agg(jsonb_build_array(x, x, 0.5)) from generate_series(1, 200) x)
  ))
  into v_big_strokes
  from generate_series(1, 40) s;

  v_blocked := false;
  begin
    perform public.save_couple_doodle(v_big_strokes);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: oversized doodle payload (>64 KiB) should be rejected';
  end if;

  -- Valid doodle save succeeds and Partner A2 can read it
  v_doodle := public.save_couple_doodle(
    '[{"color":"accent","size":5,"points":[[12,18,0.5],[48,62,0.7]]}]'::jsonb
  );
  if v_doodle.stroke_count <> 1 or v_doodle.revision <> 1 then
    raise exception 'STAGE8 FAIL: unexpected initial doodle row';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.couple_doodles where couple_id = v_couple_a;
  if v_cnt <> 1 then
    raise exception 'STAGE8 FAIL: partner A2 could not read shared doodle';
  end if;

  -- Direct client update on couple_doodles blocked
  v_blocked := false;
  begin
    update public.couple_doodles set stroke_count = 0 where couple_id = v_couple_a;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: authenticated updated couple_doodles directly';
  end if;

  -- Cross-couple C1 cannot see Couple A doodle
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.couple_doodles where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'STAGE8 FAIL: cross-couple read Couple A doodle';
  end if;

  -- Unpaired U1 cannot save/clear doodle
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.save_couple_doodle('[]'::jsonb);
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: unpaired user saved a doodle';
  end if;

  v_blocked := false;
  begin
    perform public.clear_couple_doodle();
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE8 FAIL: unpaired user cleared a doodle';
  end if;

  -- Partner A2 clears doodle cleanly
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_doodle := public.clear_couple_doodle();
  if v_doodle.stroke_count <> 0 or v_doodle.revision <> 2 then
    raise exception 'STAGE8 FAIL: clear_couple_doodle did not reset strokes and bump revision';
  end if;

  reset role;
  raise notice 'v3_7_stage8_couple_extras_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_7_stage8_couple_extras_test.sql
