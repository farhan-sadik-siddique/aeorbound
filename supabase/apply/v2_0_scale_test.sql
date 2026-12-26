-- ============================================================
-- GENERATED FILE: supabase/apply/v2_0_scale_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v2_0_scale_1_10_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_0_scale_1_10_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.0 PULSE SCALE 1 TO 10 VERIFICATION SUITE
-- File: supabase/tests/v2_0_scale_1_10_test.sql
--
-- Runs entirely inside a transaction that ends with ROLLBACK.
-- Uses synthetic users on @example.invalid only; leaves zero rows behind.
--
-- Covers:
--   1. Named constraints checkins_mood_scale_1_10, checkins_energy_scale_1_10,
--      checkins_social_battery_scale_1_10 exist and no legacy 1..5 constraint remains.
--   2. Values 1 and 10 are accepted for all three columns.
--   3. Values 0 and 11 are rejected with check_violation for each of the three columns.
-- ============================================================

begin;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_expected_constraints text[] := array[
    'checkins_mood_scale_1_10',
    'checkins_energy_scale_1_10',
    'checkins_social_battery_scale_1_10'
  ];
  v_con text;
  v_found int;
  v_stale int;
  v_rejected boolean;
  v_col text;
  v_val int;
begin
  -- 1. Verify named constraints exist and legacy 1..5 constraints are gone
  foreach v_con in array v_expected_constraints loop
    select count(*) into v_found
    from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = v_con;
    if v_found <> 1 then
      raise exception 'FAIL: expected constraint % to exist on public.checkins', v_con;
    end if;
  end loop;

  select count(*) into v_stale
  from pg_constraint
  where conrelid = 'public.checkins'::regclass
    and contype = 'c'
    and conname not in (
      'checkins_mood_scale_1_10',
      'checkins_energy_scale_1_10',
      'checkins_social_battery_scale_1_10'
    )
    and pg_get_constraintdef(oid) ~* '\y(mood|energy|social_battery)\y.*(>=\s*1|<=\s*5|between\s+1\s+and\s+5)'
    and pg_get_constraintdef(oid) ~* '\y5\y'
    and pg_get_constraintdef(oid) !~* '\y10\y';

  if v_stale <> 0 then
    raise exception 'FAIL: found % stale 1 to 5 constraint(s) on public.checkins', v_stale;
  end if;

  -- Create synthetic auth user (fires handle_new_user trigger)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
    'v2_scale_test_' || v_user::text || '@example.invalid', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Scale Test"}'::jsonb, now(), now()
  );

  -- Run checks as authenticated synthetic user
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);

  -- 2. Boundary values 1 and 10 accepted for all three columns
  insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
  values (v_user, '2026-01-01', 1, 1, 1);

  insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
  values (v_user, '2026-01-02', 10, 10, 10);

  -- 3. Out-of-range values 0 and 11 rejected for each column individually
  foreach v_col in array array['mood', 'energy', 'social_battery'] loop
    foreach v_val in array array[0, 11] loop
      v_rejected := false;
      begin
        if v_col = 'mood' then
          insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
          values (v_user, '2026-01-03', v_val, 5, 5);
        elsif v_col = 'energy' then
          insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
          values (v_user, '2026-01-03', 5, v_val, 5);
        else
          insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
          values (v_user, '2026-01-03', 5, 5, v_val);
        end if;
      exception
        when check_violation then
          v_rejected := true;
      end;

      if not v_rejected then
        raise exception 'FAIL: expected check_violation for %.% = %', 'public.checkins', v_col, v_val;
      end if;
    end loop;
  end loop;

  reset role;
  raise notice 'PASS: v2_0_scale_1_10_test.sql passed all checks.';
end;
$$;

rollback;
-- <<< END supabase/tests/v2_0_scale_1_10_test.sql
