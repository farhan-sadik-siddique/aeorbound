-- ============================================================
-- GENERATED FILE: supabase/apply/v2_1_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (2):
--   - supabase/tests/v2_1_events_test.sql
--   - supabase/tests/v2_1_quality_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_1_events_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.1.1 EVENT LOG AND MODEL CONSENT TESTS
-- File: supabase/tests/v2_1_events_test.sql
--
-- Runs entirely inside a transaction ending with ROLLBACK.
-- Uses synthetic users on @example.invalid only; leaves zero rows behind.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_event_id_1 uuid;
  v_event_id_2 uuid;
  v_client_id uuid := gen_random_uuid();
  v_owner_event_id uuid := gen_random_uuid();
  v_backfill_cid uuid;
  v_checkin_id uuid;
  v_cnt int;
  v_cnt_after int;
  v_bool boolean;
  v_failed boolean;
  v_big_payload jsonb;
  v_long_str text := repeat('x', 65);
  v_missing_sp int;
  v_bad_grants int;
begin
  -- Synthetic users (no real data)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v21_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v21_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v21_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Verify registry has all 13 event types (v1) and no Repair type
  select count(*) into v_cnt from public.event_types where schema_version = 1;
  if v_cnt <> 13 then
    raise exception 'FAIL: expected 13 seeded event types, found %', v_cnt;
  end if;

  select count(*) into v_cnt from public.event_types where event_type ilike '%repair%';
  if v_cnt <> 0 then
    raise exception 'FAIL: event_types must never include repair events';
  end if;

  -- 2. Verify SECURITY DEFINER search_path and anon lock-down
  select count(*) into v_missing_sp
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('record_event', 'set_model_consent', 'has_model_consent')
    and (
      not p.prosecdef
      or not coalesce('search_path=public, pg_temp' = any(p.proconfig), false)
    );
  if v_missing_sp <> 0 then
    raise exception 'FAIL: Stage 2.1.1 RPC missing SECURITY DEFINER or search_path';
  end if;

  select count(*) into v_bad_grants
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('event_types', 'events', 'model_consent')
    and grantee in ('PUBLIC', 'anon');
  if v_bad_grants <> 0 then
    raise exception 'FAIL: PUBLIC or anon holds grants on Stage 2.1.1 tables';
  end if;

  -- 3. Switch to A1 (authenticated)
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  -- Happy path + idempotency
  select public.record_event(
    'pulse_logged',
    1::smallint,
    '{"mood": 7, "energy": 6, "social_battery": 4}'::jsonb,
    v_client_id,
    now()
  ) into v_event_id_1;

  select public.record_event(
    'pulse_logged',
    1::smallint,
    '{"mood": 7, "energy": 6, "social_battery": 4}'::jsonb,
    v_client_id,
    now()
  ) into v_event_id_2;

  if v_event_id_1 is null or v_event_id_1 <> v_event_id_2 then
    raise exception 'FAIL: record_event idempotency violated';
  end if;

  -- Rejection rules
  -- (a) unknown type
  v_failed := false;
  begin
    perform public.record_event('unknown_type', 1::smallint, '{}'::jsonb, gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: unknown type accepted'; end if;

  -- (b) unknown version
  v_failed := false;
  begin
    perform public.record_event('pulse_logged', 99::smallint, '{"mood":5,"energy":5,"social_battery":5}'::jsonb, gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: unknown version accepted'; end if;

  -- (c) unknown payload key
  v_failed := false;
  begin
    perform public.record_event('signal_sent', 1::smallint, '{"preset_id":"hug","extra":"nope"}'::jsonb, gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: unknown key accepted'; end if;

  -- (d) string value > 64 chars
  v_failed := false;
  begin
    perform public.record_event('signal_sent', 1::smallint, jsonb_build_object('preset_id', v_long_str), gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: string > 64 chars accepted'; end if;

  -- (e) payload > 2048 bytes
  v_big_payload := jsonb_build_object(
    'offered_ids',
    (select jsonb_agg(repeat('a', 60) || i::text) from generate_series(1, 40) as i),
    'surface', 'compass',
    'chosen_id', 'x'
  );
  v_failed := false;
  begin
    perform public.record_event('choice_made', 1::smallint, v_big_payload, gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: payload > 2 KB accepted'; end if;

  -- (f) occurred_at > 5 minutes in the future
  v_failed := false;
  begin
    perform public.record_event('letter_opened', 1::smallint, '{}'::jsonb, gen_random_uuid(), now() + interval '10 minutes');
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: future timestamp > 5m accepted'; end if;

  -- (g) occurred_at older than 30 days
  v_failed := false;
  begin
    perform public.record_event('letter_opened', 1::smallint, '{}'::jsonb, gen_random_uuid(), now() - interval '31 days');
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: past timestamp > 30d accepted'; end if;

  -- (h) pulse_logged out of 1..10 range
  v_failed := false;
  begin
    perform public.record_event('pulse_logged', 1::smallint, '{"mood":11,"energy":5,"social_battery":5}'::jsonb, gen_random_uuid(), now());
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: mood 11 accepted'; end if;

  -- (i) symptom_logged > 10 tags
  v_failed := false;
  begin
    perform public.record_event(
      'symptom_logged',
      1::smallint,
      jsonb_build_object('tag_ids', (select jsonb_agg('t' || i::text) from generate_series(1, 11) as i)),
      gen_random_uuid(),
      now()
    );
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: > 10 symptom tags accepted'; end if;

  -- (j) choice_made > 12 offered_ids and bad surface
  v_failed := false;
  begin
    perform public.record_event(
      'choice_made',
      1::smallint,
      jsonb_build_object(
        'surface', 'compass',
        'offered_ids', (select jsonb_agg('i' || i::text) from generate_series(1, 13) as i),
        'chosen_id', 'i1'
      ),
      gen_random_uuid(),
      now()
    );
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: > 12 offered_ids accepted'; end if;

  v_failed := false;
  begin
    perform public.record_event(
      'choice_made',
      1::smallint,
      '{"surface":"other","offered_ids":["a"],"chosen_id":"a"}'::jsonb,
      gen_random_uuid(),
      now()
    );
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: invalid choice surface accepted'; end if;

  -- (k) daily_question_answered negative hours_to_answer
  v_failed := false;
  begin
    perform public.record_event(
      'daily_question_answered',
      1::smallint,
      '{"prompt_id":"daily_2026-12-20","hours_to_answer":-1}'::jsonb,
      gen_random_uuid(),
      now()
    );
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: negative hours_to_answer accepted'; end if;

  -- (l) attunement_guessed non-boolean correct
  v_failed := false;
  begin
    perform public.record_event(
      'attunement_guessed',
      1::smallint,
      '{"question_id":"q1","correct":"yes"}'::jsonb,
      gen_random_uuid(),
      now()
    );
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: non-boolean attunement_guessed.correct accepted'; end if;

  -- Append-only: direct client INSERT, UPDATE, DELETE on events must fail
  v_failed := false;
  begin
    insert into public.events (couple_id, actor_id, event_type, schema_version, occurred_at, local_date, visibility, payload, client_event_id)
    values (v_couple_a, v_a1, 'letter_opened', 1, now(), current_date, 'couple', '{}'::jsonb, gen_random_uuid());
  exception when insufficient_privilege then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: client INSERT into events succeeded'; end if;

  v_failed := false;
  begin
    update public.events set event_type = 'letter_opened' where id = v_event_id_1;
  exception when insufficient_privilege then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: client UPDATE on events succeeded'; end if;

  v_failed := false;
  begin
    delete from public.events where id = v_event_id_1;
  exception when insufficient_privilege then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: client DELETE on events succeeded'; end if;

  -- Model consent default off and set/has
  select public.has_model_consent(v_a1, 'cycle_forecast') into v_bool;
  if v_bool is distinct from false then
    raise exception 'FAIL: model consent did not default to false';
  end if;

  perform public.set_model_consent('cycle_forecast', true);
  select public.has_model_consent(v_a1, 'cycle_forecast') into v_bool;
  if v_bool is distinct from true then
    raise exception 'FAIL: set_model_consent did not enable cycle_forecast';
  end if;

  -- Invalid model key rejected
  v_failed := false;
  begin
    perform public.set_model_consent('unknown_model', true);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: unknown model key accepted'; end if;

  -- Insert owner-only event as postgres to verify partner A2 cannot read it
  reset role;
  insert into public.events (
    id, couple_id, actor_id, event_type, schema_version,
    occurred_at, local_date, visibility, payload, client_event_id
  ) values (
    v_owner_event_id, v_couple_a, v_a1, 'letter_opened', 1,
    now(), (now() at time zone 'Asia/Dhaka')::date, 'owner', '{}'::jsonb, gen_random_uuid()
  );

  -- Switch to A2 (same couple): sees couple event, does NOT see A1 owner event or model_consent row
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.events where id = v_event_id_1;
  if v_cnt <> 1 then
    raise exception 'FAIL: partner A2 could not read couple-visible event';
  end if;

  select count(*) into v_cnt from public.events where id = v_owner_event_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: partner A2 read owner-only event';
  end if;

  select count(*) into v_cnt from public.model_consent where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'FAIL: partner A2 read A1 model_consent row directly';
  end if;

  -- Switch to B1 (other couple): sees zero Couple A events, consent probe returns false
  perform set_config('request.jwt.claim.sub', v_b1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.events where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: cross-couple isolation violated on public.events';
  end if;

  select public.has_model_consent(v_a1, 'cycle_forecast') into v_bool;
  if v_bool is distinct from false then
    raise exception 'FAIL: cross-couple has_model_consent leaked opt-in status';
  end if;

  -- 4. Deterministic backfill idempotency check
  reset role;
  insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
  values (v_a1, '2026-12-19', 8, 7, 5)
  returning id into v_checkin_id;

  v_backfill_cid := md5('checkins:' || v_checkin_id::text)::uuid;

  insert into public.events (
    couple_id, actor_id, event_type, schema_version,
    occurred_at, local_date, visibility, payload, client_event_id
  )
  select
    cm.couple_id, ci.owner_id, 'pulse_logged', 1,
    ci.created_at, ci.checkin_date, 'couple',
    jsonb_build_object('mood', ci.mood, 'energy', ci.energy, 'social_battery', ci.social_battery),
    md5('checkins:' || ci.id::text)::uuid
  from public.checkins ci
  join public.couple_members cm on cm.user_id = ci.owner_id
  where ci.id = v_checkin_id
  on conflict (couple_id, client_event_id) do nothing;

  select count(*) into v_cnt from public.events where couple_id = v_couple_a and client_event_id = v_backfill_cid;

  -- Run identical backfill a second time
  insert into public.events (
    couple_id, actor_id, event_type, schema_version,
    occurred_at, local_date, visibility, payload, client_event_id
  )
  select
    cm.couple_id, ci.owner_id, 'pulse_logged', 1,
    ci.created_at, ci.checkin_date, 'couple',
    jsonb_build_object('mood', ci.mood, 'energy', ci.energy, 'social_battery', ci.social_battery),
    md5('checkins:' || ci.id::text)::uuid
  from public.checkins ci
  join public.couple_members cm on cm.user_id = ci.owner_id
  where ci.id = v_checkin_id
  on conflict (couple_id, client_event_id) do nothing;

  select count(*) into v_cnt_after from public.events where couple_id = v_couple_a and client_event_id = v_backfill_cid;

  if v_cnt <> 1 or v_cnt_after <> 1 then
    raise exception 'FAIL: backfill not idempotent (first=%, second=%)', v_cnt, v_cnt_after;
  end if;

  raise notice 'PASS: v2_1_events_test.sql passed all checks.';
end;
$$;

rollback;
-- <<< END supabase/tests/v2_1_events_test.sql

-- >>> START supabase/tests/v2_1_quality_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.1.2 DATA QUALITY REPORT TESTS
-- File: supabase/tests/v2_1_quality_test.sql
--
-- Runs entirely inside a transaction ending with ROLLBACK.
-- Uses synthetic users on @example.invalid only; leaves zero rows behind.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_today_a date;
  v_report jsonb;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v21q_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Quality A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v21q_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Quality A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v21q_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Quality B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  v_today_a := (now() at time zone 'Asia/Dhaka')::date;

  -- Switch to A1: empty 7-day window
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  v_report := public.data_quality_report(7);
  if (v_report ->> 'total_events')::int <> 0
     or (v_report ->> 'longest_gap_days')::int <> 7
     or (v_report ->> 'pulse_days_share')::numeric <> 0
     or (v_report -> 'last_event_at') <> 'null'::jsonb then
    raise exception 'FAIL: unexpected empty 7-day report: %', v_report;
  end if;

  -- Invalid window rejected
  v_failed := false;
  begin
    perform public.data_quality_report(0);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: p_days = 0 accepted'; end if;

  v_failed := false;
  begin
    perform public.data_quality_report(366);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: p_days = 366 accepted'; end if;

  -- Insert events: A1 pulse today, A2 pulse 3 days ago, A1 owner-only event 1 day ago
  reset role;
  insert into public.events (
    couple_id, actor_id, event_type, schema_version,
    occurred_at, local_date, visibility, payload, client_event_id
  ) values
    (v_couple_a, v_a1, 'pulse_logged', 1, now(), v_today_a, 'couple', '{"mood":7,"energy":6,"social_battery":5}'::jsonb, gen_random_uuid()),
    (v_couple_a, v_a2, 'pulse_logged', 1, now() - interval '3 days', v_today_a - 3, 'couple', '{"mood":6,"energy":5,"social_battery":6}'::jsonb, gen_random_uuid()),
    (v_couple_a, v_a1, 'letter_opened', 1, now() - interval '1 day', v_today_a - 1, 'owner', '{}'::jsonb, gen_random_uuid());

  -- Check 1-day window as A1
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  v_report := public.data_quality_report(1);
  if (v_report ->> 'total_events')::int <> 1
     or (v_report ->> 'longest_gap_days')::int <> 0
     or (v_report ->> 'pulse_days_share')::numeric <> 1 then
    raise exception 'FAIL: unexpected 1-day report: %', v_report;
  end if;

  -- Check 5-day window as A1 (sees all 3 events: days -3, -1, 0 -> gaps at -4 (1) and -2 (1))
  v_report := public.data_quality_report(5);
  if (v_report ->> 'total_events')::int <> 3
     or (v_report -> 'counts_by_type' ->> 'pulse_logged')::int <> 2
     or (v_report -> 'counts_by_type' ->> 'letter_opened')::int <> 1
     or (v_report ->> 'longest_gap_days')::int <> 1 then
    raise exception 'FAIL: unexpected 5-day report for A1: %', v_report;
  end if;

  -- Check 5-day window as A2 (does NOT see A1 owner-only event at day -1 -> gap is days -2..-1 = 2)
  perform set_config('request.jwt.claim.sub', v_a2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);

  v_report := public.data_quality_report(5);
  if (v_report ->> 'total_events')::int <> 2
     or (v_report -> 'counts_by_type' ? 'letter_opened')
     or (v_report ->> 'longest_gap_days')::int <> 2 then
    raise exception 'FAIL: unexpected 5-day report for A2 (owner leak?): %', v_report;
  end if;

  -- Cross-couple isolation: B1 sees 0 events
  perform set_config('request.jwt.claim.sub', v_b1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);

  v_report := public.data_quality_report(30);
  if (v_report ->> 'total_events')::int <> 0
     or (v_report ->> 'longest_gap_days')::int <> 30 then
    raise exception 'FAIL: cross-couple leak in data_quality_report: %', v_report;
  end if;

  raise notice 'PASS: v2_1_quality_test.sql passed all checks.';
end;
$$;

rollback;
-- <<< END supabase/tests/v2_1_quality_test.sql
