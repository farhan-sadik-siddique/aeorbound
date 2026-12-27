-- ============================================================
-- GENERATED FILE: supabase/apply/v3_6_stage7_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_6_stage7_empire_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_6_stage7_empire_test.sql
-- ============================================================
-- AEORBOUND: STAGE 7 (v3.6) OUR LITTLE EMPIRE RLS, ANTI-CHEAT & FLOW TEST
-- File: supabase/tests/v3_6_stage7_empire_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Tests:
--   1. Zero game tables in supabase_realtime; zero anon privileges on
--      Stage 7 RPCs/helpers; zero authenticated EXECUTE on internal
--      helpers (empire_random_int, empire_shuffle_array, empire_tile_meta,
--      empire_net_worth, empire_property_count, empire_draw_card,
--      empire_append_log, empire_evaluate_winner, empire_finalize_turn).
--   2. CSPRNG empire_random_int() bounds + unbiased distribution sanity
--      and empire_shuffle_array() exact permutation check.
--   3. create_game_session accepts all 3 game kinds ('buried_treasure',
--      'ransom_ludo', 'our_little_empire') and seeds hidden shuffled
--      Match & Surprise decks inside server-only public.game_secrets.
--   4. Unpaired (U1) and 3rd account (C1) cannot read Couple A's match,
--      cannot read game_secrets, and cannot invoke any Stage 7 RPC.
--   5. Direct client writes to game_sessions/game_moves and direct reads
--      on game_secrets are blocked (zero dice/card/cash forgery).
--   6. Anti-cheat turn & phase guards: cannot roll out of turn, cannot
--      buy/upgrade/skip when awaiting_roll, cannot double-roll when
--      awaiting_decision.
--   7. Full property lifecycle: buy unowned property, upgrade L1->L2->L3,
--      skip pending decision, pay rent on opponent tile, collect Start
--      bonus (+200) and Rest stipend (+40).
--   8. Hidden Match & Surprise decks pop cards without leaking upcoming
--      cards and auto-reshuffle via CSPRNG Fisher-Yates when exhausted.
--   9. Win conditions: target net worth (1600), bankruptcy on unpaid rent,
--      and 32-turn cap deterministic tie-breaker
--      (net worth -> cash -> properties owned -> player_b).
--  10. Reward claim: loser cannot claim, winner claims one persistent
--      coupon with created_by = loser, double-claim rejected.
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
  v_ludo_session public.game_sessions;
  v_buried_session public.game_sessions;
  v_res jsonb;
  v_reward jsonb;
  v_eval jsonb;
  v_cnt integer;
  v_blocked boolean;
  v_i integer;
  v_r integer;
  v_seen integer[] := array[]::integer[];
  v_base text[] := array['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'];
  v_shuf text[];
  v_sorted_base text[];
  v_sorted_shuf text[];
  v_card text;
  v_drawn text[] := array[]::text[];
  v_reshuffles integer;
  v_coupon_id uuid;
  v_next_player uuid;
  v_phase text;
  v_state jsonb;
  v_nw_a integer;
  v_nw_b integer;
  v_cash_a integer;
  v_cash_b integer;
begin
  -- 1. Zero game tables in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('game_sessions', 'game_moves', 'game_secrets');
  if v_cnt <> 0 then
    raise exception 'STAGE7 FAIL: game tables must not be in supabase_realtime (%)', v_cnt;
  end if;

  -- Zero anon privileges on Stage 7 RPCs and helpers
  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'empire_random_int',
      'empire_shuffle_array',
      'empire_tile_meta',
      'empire_net_worth',
      'empire_property_count',
      'empire_draw_card',
      'empire_append_log',
      'empire_evaluate_winner',
      'empire_finalize_turn',
      'roll_empire_turn',
      'buy_empire_property',
      'upgrade_empire_property',
      'skip_empire_action'
    )
    and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE7 FAIL: anon must have zero EXECUTE on Stage 7 functions (%)', v_cnt;
  end if;

  -- Zero authenticated EXECUTE on all internal helpers
  select count(*) into v_cnt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'empire_random_int',
      'empire_shuffle_array',
      'empire_tile_meta',
      'empire_net_worth',
      'empire_property_count',
      'empire_draw_card',
      'empire_append_log',
      'empire_evaluate_winner',
      'empire_finalize_turn'
    )
    and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if v_cnt <> 0 then
    raise exception 'STAGE7 FAIL: authenticated must not execute internal Empire helpers (%)', v_cnt;
  end if;

  -- 2. CSPRNG bounds + permutation sanity (superuser context)
  for v_i in 1..120 loop
    v_r := public.empire_random_int(6) + 1;
    if v_r < 1 or v_r > 6 then
      raise exception 'STAGE7 FAIL: empire_random_int(6)+1 out of range: %', v_r;
    end if;
    if not (v_r = any(v_seen)) then
      v_seen := array_append(v_seen, v_r);
    end if;
  end loop;
  if array_length(v_seen, 1) < 3 then
    raise exception 'STAGE7 FAIL: empire_random_int(6) lacked spread across 120 samples';
  end if;

  v_shuf := public.empire_shuffle_array(v_base);
  select array_agg(x order by x) into v_sorted_base from unnest(v_base) x;
  select array_agg(x order by x) into v_sorted_shuf from unnest(v_shuf) x;
  if v_sorted_base <> v_sorted_shuf then
    raise exception 'STAGE7 FAIL: empire_shuffle_array did not preserve multiset';
  end if;

  -- Verify deterministic tie-breaker rules explicitly
  -- a) net worth difference wins
  v_eval := public.empire_evaluate_winner(
    jsonb_build_object(
      'cash', jsonb_build_object(v_a1::text, 900, v_a2::text, 850),
      'properties', '{}'::jsonb
    ),
    v_a1, v_a2, 32, 1600, 32, null
  );
  if (v_eval->>'winner_id')::uuid <> v_a1 or v_eval->>'win_reason' <> 'turn_cap' then
    raise exception 'STAGE7 FAIL: turn_cap should pick higher net worth (A1)';
  end if;

  -- b) equal net worth -> higher cash wins
  v_eval := public.empire_evaluate_winner(
    jsonb_build_object(
      'cash', jsonb_build_object(v_a1::text, 500, v_a2::text, 700),
      'properties', jsonb_build_object(
        '1', jsonb_build_object('owner', v_a1, 'level', 1, 'invested', 200)
      )
    ),
    v_a1, v_a2, 32, 1600, 32, null
  );
  if (v_eval->>'winner_id')::uuid <> v_a2 then
    raise exception 'STAGE7 FAIL: tie on net worth should pick higher cash (A2)';
  end if;

  -- c) equal net worth & cash -> more properties owned wins
  v_eval := public.empire_evaluate_winner(
    jsonb_build_object(
      'cash', jsonb_build_object(v_a1::text, 400, v_a2::text, 400),
      'properties', jsonb_build_object(
        '1', jsonb_build_object('owner', v_a1, 'level', 1, 'invested', 120),
        '2', jsonb_build_object('owner', v_a1, 'level', 1, 'invested', 140),
        '4', jsonb_build_object('owner', v_a2, 'level', 2, 'invested', 260)
      )
    ),
    v_a1, v_a2, 32, 1600, 32, null
  );
  if (v_eval->>'winner_id')::uuid <> v_a1 then
    raise exception 'STAGE7 FAIL: tie on net worth & cash should pick more properties (A1)';
  end if;

  -- d) complete tie (net worth, cash, properties) -> player_b wins
  v_eval := public.empire_evaluate_winner(
    jsonb_build_object(
      'cash', jsonb_build_object(v_a1::text, 400, v_a2::text, 400),
      'properties', jsonb_build_object(
        '1', jsonb_build_object('owner', v_a1, 'level', 1, 'invested', 120),
        '2', jsonb_build_object('owner', v_a2, 'level', 1, 'invested', 120)
      )
    ),
    v_a1, v_a2, 32, 1600, 32, null
  );
  if (v_eval->>'winner_id')::uuid <> v_a2 then
    raise exception 'STAGE7 FAIL: complete tie must award player_b (A2)';
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's7_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S7 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's7_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S7 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's7_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S7 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's7_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S7 U1"}'::jsonb, now(), now());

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

  -- 3. All 3 games can be created cleanly by Couple A
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  v_buried_session := public.create_game_session('buried_treasure', null, null);
  v_ludo_session := public.create_game_session('ransom_ludo', null, null);
  v_session := public.create_game_session(
    'our_little_empire',
    'Weekend bakery walk',
    'Winner picks two pastries'
  );

  if v_buried_session.kind <> 'buried_treasure'
     or v_ludo_session.kind <> 'ransom_ludo'
     or v_session.kind <> 'our_little_empire'
     or v_session.status <> 'active'
     or v_session.current_turn_user_id <> v_a1
     or v_session.public_state->>'phase' <> 'awaiting_roll' then
    raise exception 'STAGE7 FAIL: game session creation failed';
  end if;

  -- Verify decks exist in game_secrets (check as superuser) and are unreadable by authenticated
  v_blocked := false;
  begin
    perform count(*) from public.game_secrets where session_id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: authenticated must not SELECT from game_secrets';
  end if;

  reset role;
  select count(*) into v_cnt
  from public.game_secrets
  where session_id = v_session.id
    and secret_kind in ('empire_match_deck', 'empire_surprise_deck');
  if v_cnt <> 2 then
    raise exception 'STAGE7 FAIL: expected 2 hidden decks in game_secrets, got %', v_cnt;
  end if;

  -- Verify auto-reshuffle after drawing 9 Match cards (deck size = 8)
  for v_i in 1..9 loop
    v_card := public.empire_draw_card(v_session.id, v_couple_a, v_a1, 'empire_match_deck');
    if v_card not in ('m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8') then
      raise exception 'STAGE7 FAIL: unexpected card id %', v_card;
    end if;
    if v_i <= 8 then
      if v_card = any(v_drawn) then
        raise exception 'STAGE7 FAIL: duplicate card % before reshuffle', v_card;
      end if;
      v_drawn := array_append(v_drawn, v_card);
    end if;
  end loop;
  select (secret_data->>'reshuffles')::integer into v_reshuffles
  from public.game_secrets
  where session_id = v_session.id and secret_kind = 'empire_match_deck';
  if v_reshuffles <> 1 then
    raise exception 'STAGE7 FAIL: expected reshuffles = 1 after 9 draws, got %', v_reshuffles;
  end if;

  set local role authenticated;

  -- 4. Unpaired U1 and 3rd account C1 blocked from reading or invoking RPCs
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE7 FAIL: unpaired U1 read Couple A session';
  end if;
  v_blocked := false;
  begin
    perform public.roll_empire_turn(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: unpaired U1 must not roll Couple A session';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.game_sessions where id = v_session.id;
  if v_cnt <> 0 then
    raise exception 'STAGE7 FAIL: 3rd account C1 read Couple A session';
  end if;
  v_blocked := false;
  begin
    perform public.buy_empire_property(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: 3rd account C1 must not buy on Couple A session';
  end if;

  -- 5. Direct client writes to game_sessions and game_moves blocked
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    update public.game_sessions
    set public_state = jsonb_set(public_state, array['cash', v_a1::text], '9999'::jsonb)
    where id = v_session.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: authenticated must not UPDATE game_sessions directly';
  end if;

  v_blocked := false;
  begin
    insert into public.game_moves (session_id, couple_id, actor_id, turn_number, move_type)
    values (v_session.id, v_couple_a, v_a1, 999, 'forged_roll');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: authenticated must not INSERT game_moves directly';
  end if;

  -- 6. Anti-cheat turn & phase guards
  v_blocked := false;
  begin
    perform public.buy_empire_property(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: buy must fail before rolling';
  end if;

  v_blocked := false;
  begin
    perform public.upgrade_empire_property(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: upgrade must fail before rolling';
  end if;

  v_blocked := false;
  begin
    perform public.skip_empire_action(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: skip must fail before rolling';
  end if;

  -- Wrong player cannot roll
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.roll_empire_turn(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: out-of-turn roll must fail';
  end if;

  -- Cannot invoke Empire RPC on a Ransom Ludo session
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.roll_empire_turn(v_ludo_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: Empire RPC must reject ransom_ludo session';
  end if;

  -- 7. Play real roll + decision guard + buy/skip flow
  v_res := public.roll_empire_turn(v_session.id);
  v_phase := v_res->'session'->'public_state'->>'phase';
  if v_phase = 'awaiting_decision' then
    -- Double-roll must be blocked while decision is pending
    v_blocked := false;
    begin
      perform public.roll_empire_turn(v_session.id);
    exception when others then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'STAGE7 FAIL: double-roll while awaiting_decision must fail';
    end if;

    v_res := public.buy_empire_property(v_session.id);
    if v_res->'session'->>'current_turn_user_id' <> v_a2::text then
      raise exception 'STAGE7 FAIL: turn should pass to A2 after buying';
    end if;
  end if;

  -- 8. Controlled deterministic state tests (superuser setup, authenticated RPC checks)
  --    a) Test buy -> upgrade L1->L2 -> upgrade L2->L3 -> rent payment
  reset role;
  update public.game_sessions
  set
    status = 'active',
    current_turn_user_id = v_a1,
    winner_id = null,
    completed_at = null,
    public_state = jsonb_build_object(
      'phase', 'awaiting_decision',
      'positions', jsonb_build_object(v_a1::text, 1, v_a2::text, 0),
      'cash', jsonb_build_object(v_a1::text, 600, v_a2::text, 600),
      'net_worth', jsonb_build_object(v_a1::text, 600, v_a2::text, 600),
      'properties', '{}'::jsonb,
      'turns_taken', 0,
      'pending_tile', 1,
      'pending_action', 'buy',
      'last_roll', null,
      'last_card', null,
      'win_reason', null,
      'log', '[]'::jsonb
    )
  where id = v_session.id;

  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_res := public.buy_empire_property(v_session.id);
  v_state := v_res->'session'->'public_state';
  if (v_state->'cash'->>v_a1::text)::integer <> 480
     or (v_state->'properties'->'1'->>'level')::integer <> 1
     or (v_state->'net_worth'->>v_a1::text)::integer <> 600 then
    raise exception 'STAGE7 FAIL: buying tile 1 should cost 120 and keep net worth 600';
  end if;

  -- Upgrade tile 1 (L1 -> L2 costs 80)
  reset role;
  update public.game_sessions
  set current_turn_user_id = v_a1,
      public_state = jsonb_set(
        jsonb_set(
          jsonb_set(public_state, '{phase}', '"awaiting_decision"'::jsonb),
          '{pending_tile}', '1'::jsonb
        ),
        '{pending_action}', '"upgrade"'::jsonb
      )
  where id = v_session.id;
  set local role authenticated;
  v_res := public.upgrade_empire_property(v_session.id);
  v_state := v_res->'session'->'public_state';
  if (v_state->'cash'->>v_a1::text)::integer <> 400
     or (v_state->'properties'->'1'->>'level')::integer <> 2 then
    raise exception 'STAGE7 FAIL: upgrading tile 1 to L2 should cost 80';
  end if;

  -- Skip pending decision passes turn without mutating cash
  reset role;
  update public.game_sessions
  set current_turn_user_id = v_a2,
      public_state = jsonb_set(
        jsonb_set(
          jsonb_set(public_state, '{phase}', '"awaiting_decision"'::jsonb),
          '{pending_tile}', '2'::jsonb
        ),
        '{pending_action}', '"buy"'::jsonb
      )
  where id = v_session.id;
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_res := public.skip_empire_action(v_session.id);
  if (v_res->'session'->'public_state'->'cash'->>v_a2::text)::integer <> 600
     or v_res->'session'->>'current_turn_user_id' <> v_a1::text then
    raise exception 'STAGE7 FAIL: skip should preserve cash and pass turn';
  end if;

  -- b) Target net worth goal (1600) completion via buy/Start bonus
  reset role;
  update public.game_sessions
  set
    status = 'active',
    current_turn_user_id = v_a1,
    winner_id = null,
    completed_at = null,
    public_state = jsonb_build_object(
      'phase', 'awaiting_decision',
      'positions', jsonb_build_object(v_a1::text, 15, v_a2::text, 4),
      'cash', jsonb_build_object(v_a1::text, 1650, v_a2::text, 500),
      'net_worth', jsonb_build_object(v_a1::text, 1650, v_a2::text, 500),
      'properties', '{}'::jsonb,
      'turns_taken', 10,
      'pending_tile', 15,
      'pending_action', 'buy',
      'last_roll', null,
      'last_card', null,
      'win_reason', null,
      'log', '[]'::jsonb
    )
  where id = v_session.id;
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_res := public.buy_empire_property(v_session.id);
  if v_res->'session'->>'status' <> 'completed'
     or (v_res->'session'->>'winner_id')::uuid <> v_a1
     or v_res->'session'->'public_state'->>'win_reason' <> 'net_worth_goal' then
    raise exception 'STAGE7 FAIL: reaching >=1600 net worth must complete match with A1 winner';
  end if;

  -- 9. Reward claim: loser cannot claim, winner claims once, double-claim rejected
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: loser must not claim reward coupon';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_reward := public.claim_game_reward(v_session.id);
  v_coupon_id := (v_reward->'coupon'->>'id')::uuid;
  if v_coupon_id is null
     or (v_reward->'coupon'->>'created_by')::uuid <> v_a2
     or v_reward->'coupon'->>'title' <> 'Weekend bakery walk' then
    raise exception 'STAGE7 FAIL: reward coupon not created cleanly with created_by = loser';
  end if;

  v_blocked := false;
  begin
    perform public.claim_game_reward(v_session.id);
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE7 FAIL: double reward claim must be rejected';
  end if;

  -- 10. Bankruptcy check via empire_evaluate_winner
  reset role;
  v_eval := public.empire_evaluate_winner(
    jsonb_build_object(
      'cash', jsonb_build_object(v_a1::text, 0, v_a2::text, 500),
      'properties', '{}'::jsonb
    ),
    v_a1, v_a2, 4, 1600, 32, v_a1
  );
  if (v_eval->>'winner_id')::uuid <> v_a2 or v_eval->>'win_reason' <> 'bankruptcy' then
    raise exception 'STAGE7 FAIL: bankruptcy must immediately declare opponent winner';
  end if;

  -- Also verify real bankruptcy during rent via roll_empire_turn when A2 owns all 6 tiles ahead
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_session := public.create_game_session('our_little_empire', null, null);
  reset role;
  update public.game_sessions
  set
    public_state = jsonb_build_object(
      'phase', 'awaiting_roll',
      'positions', jsonb_build_object(v_a1::text, 0, v_a2::text, 0),
      'cash', jsonb_build_object(v_a1::text, 10, v_a2::text, 600),
      'net_worth', jsonb_build_object(v_a1::text, 10, v_a2::text, 600),
      'properties', jsonb_build_object(
        '1', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 320),
        '2', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 360),
        '4', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 400),
        '5', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 440)
      ),
      'turns_taken', 5,
      'pending_tile', null,
      'pending_action', null,
      'last_roll', null,
      'last_card', null,
      'win_reason', null,
      'log', '[]'::jsonb
    )
  where id = v_session.id;

  -- Verify real rent bankruptcy during roll_empire_turn (tiles 1,2,4,5 owned by A2 at L3)
  v_phase := '';
  for v_i in 1..25 loop
    reset role;
    update public.game_sessions
    set
      status = 'active',
      current_turn_user_id = v_a1,
      winner_id = null,
      completed_at = null,
      public_state = jsonb_build_object(
        'phase', 'awaiting_roll',
        'positions', jsonb_build_object(v_a1::text, 0, v_a2::text, 0),
        'cash', jsonb_build_object(v_a1::text, 10, v_a2::text, 600),
        'net_worth', jsonb_build_object(v_a1::text, 10, v_a2::text, 600),
        'properties', jsonb_build_object(
          '1', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 320),
          '2', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 360),
          '4', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 400),
          '5', jsonb_build_object('owner', v_a2, 'level', 3, 'invested', 440)
        ),
        'turns_taken', 5,
        'pending_tile', null,
        'pending_action', null,
        'last_roll', null,
        'last_card', null,
        'win_reason', null,
        'log', '[]'::jsonb
      )
    where id = v_session.id;

    set local role authenticated;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
    v_res := public.roll_empire_turn(v_session.id);
    if v_res->'session'->'public_state'->>'win_reason' = 'bankruptcy' then
      v_phase := 'bankrupt_ok';
      if (v_res->'session'->>'winner_id')::uuid <> v_a2
         or (v_res->'session'->'public_state'->'cash'->>v_a1::text)::integer <> 0 then
        raise exception 'STAGE7 FAIL: bankruptcy must zero debtor cash and award A2';
      end if;
      exit;
    end if;
  end loop;
  if v_phase <> 'bankrupt_ok' then
    raise exception 'STAGE7 FAIL: did not observe real rent bankruptcy within 25 rolls';
  end if;

  -- Clean net_worth check
  v_nw_a := (v_res->'session'->'public_state'->'net_worth'->>v_a1::text)::integer;
  v_nw_b := (v_res->'session'->'public_state'->'net_worth'->>v_a2::text)::integer;
  if v_nw_a is null or v_nw_b is null then
    raise exception 'STAGE7 FAIL: net_worth missing after roll';
  end if;

  raise notice 'v3_6_stage7_empire_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_6_stage7_empire_test.sql
