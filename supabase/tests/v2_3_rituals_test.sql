-- ============================================================
-- AEORBOUND: STAGE 2.3.2 RITUALS TESTS
-- File: supabase/tests/v2_3_rituals_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_week date := '2026-12-14'; -- Monday
  v_today_a date;
  v_cnt int;
  v_res jsonb;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_rit_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_rit_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_rit_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Realtime check: goodnight_notes IN, weekly_reflections and user_settings OUT
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'goodnight_notes';
  if v_cnt <> 1 then
    raise exception 'FAIL: goodnight_notes must be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('weekly_reflections', 'user_settings');
  if v_cnt <> 0 then
    raise exception 'FAIL: weekly_reflections and user_settings must not be in supabase_realtime';
  end if;

  -- 2. Weekly reflection blind reveal and lock after both submit
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Non-Monday rejected
  v_failed := false;
  begin
    insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
    values (v_couple_a, v_a1, '2026-12-15', 'a', 'b', 'c');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: non-Monday week_start must fail';
  end if;

  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_week, 'Calm dinners', 'Busy week', 'Rest more');

  -- Editable before partner submits
  update public.weekly_reflections
  set intention = 'Protect quiet mornings'
  where user_id = v_a1 and week_start = v_week;

  -- A2 cannot read A1's reflection directly or via RPC before submitting
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.weekly_reflections where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'FAIL: A2 directly read A1 weekly reflection';
  end if;

  v_res := public.get_weekly_reflection_pair(v_week);
  if (v_res->>'partner_submitted')::boolean <> true
     or (v_res->>'both_submitted')::boolean <> false
     or (v_res->'partner_reflection') <> 'null'::jsonb then
    raise exception 'FAIL: partner reflection leaked before A2 submitted: %', v_res;
  end if;

  -- A2 submits -> both revealed and locked
  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_week, 'Good walk', 'Late nights', 'Sleep earlier');

  v_res := public.get_weekly_reflection_pair(v_week);
  if (v_res->>'both_submitted')::boolean <> true
     or (v_res->'partner_reflection'->>'went_well') <> 'Calm dinners' then
    raise exception 'FAIL: both reflections should be revealed after both submit: %', v_res;
  end if;

  -- Editing after both submit is blocked (0 rows updated or RLS error)
  update public.weekly_reflections
  set went_well = 'TAMPERED'
  where user_id = v_a2 and week_start = v_week;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL: reflection must be locked after both submit';
  end if;

  -- 3. Goodnight notes and streak across midnight
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_today_a := public.couple_today(v_couple_a);

  -- Old best run of 3 days (today-10, today-9, today-8)
  insert into public.goodnight_notes (couple_id, user_id, night_date, note) values
    (v_couple_a, v_a1, v_today_a - 10, 'Night 1'),
    (v_couple_a, v_a1, v_today_a - 9, 'Night 2'),
    (v_couple_a, v_a1, v_today_a - 8, 'Night 3'),
    (v_couple_a, v_a1, v_today_a - 2, 'Two nights ago'),
    (v_couple_a, v_a1, v_today_a - 1, 'Last night');

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  insert into public.goodnight_notes (couple_id, user_id, night_date, note) values
    (v_couple_a, v_a2, v_today_a - 10, 'Night 1'),
    (v_couple_a, v_a2, v_today_a - 9, 'Night 2'),
    (v_couple_a, v_a2, v_today_a - 8, 'Night 3'),
    (v_couple_a, v_a2, v_today_a - 2, 'Two nights ago'),
    (v_couple_a, v_a2, v_today_a - 1, 'Last night');

  -- Tonight still open -> current run is 2 (anchored at yesterday), best run is 3
  v_res := public.goodnight_streak(v_couple_a);
  if (v_res->>'current_run')::int <> 2 or (v_res->>'best_run')::int <> 3 then
    raise exception 'FAIL: unexpected streak before tonight completes: %', v_res;
  end if;

  -- User settings owner-only
  insert into public.user_settings (user_id, hide_streaks) values (v_a2, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.user_settings where user_id = v_a2;
  if v_cnt <> 0 then
    raise exception 'FAIL: A1 read A2 user_settings';
  end if;

  -- 4. Timezone change test: both_submitted_weekly_reflection refuses cross-couple probe
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  if public.both_submitted_weekly_reflection(v_couple_a, v_week) then
    raise exception 'FAIL: B1 probed couple A weekly reflection state';
  end if;

  reset role;
  raise notice 'PASS: v2_3_rituals_test.sql passed all assertions';
end $$;

rollback;
