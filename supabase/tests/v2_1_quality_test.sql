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
