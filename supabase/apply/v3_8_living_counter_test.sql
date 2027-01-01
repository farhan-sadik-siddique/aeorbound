-- ============================================================
-- GENERATED FILE: supabase/apply/v3_8_living_counter_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_8_living_counter_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_8_living_counter_test.sql
-- ============================================================
-- AEORBOUND v3.8 TEST: LIVING ANNIVERSARY COUNTER
-- Synthetic users on @example.invalid only. Always rolls back.
-- Verifies:
--   1. relationship_started_at (timestamptz) and time_zone (text) exist and
--      are nullable.
--   2. Existing couple_settings rows remain NULL (no fabricated values).
--   3. Invalid time_zone values fail couple_settings_time_zone_format.
--   4. Cross-couple isolation under RLS (Couple C cannot read or update
--      Couple A's anniversary fields).
--   5. anon has zero privileges on public.couple_settings.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_c1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_c uuid;
  v_type text;
  v_nullable text;
  v_started timestamptz;
  v_tz text;
  v_cnt integer;
  v_blocked boolean;
begin
  -- 1. Schema and nullability assertions
  select data_type, is_nullable
    into v_type, v_nullable
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'couple_settings'
     and column_name = 'relationship_started_at';

  if v_type is distinct from 'timestamp with time zone' or v_nullable is distinct from 'YES' then
    raise exception 'FAIL: relationship_started_at must be nullable timestamptz (got %, nullable=%)', v_type, v_nullable;
  end if;

  select data_type, is_nullable
    into v_type, v_nullable
    from information_schema.columns
   where table_schema = 'public'
     and table_name = 'couple_settings'
     and column_name = 'time_zone';

  if v_type is distinct from 'text' or v_nullable is distinct from 'YES' then
    raise exception 'FAIL: time_zone must be nullable text (got %, nullable=%)', v_type, v_nullable;
  end if;

  -- 2. anon denied
  if has_table_privilege('anon', 'public.couple_settings', 'SELECT')
    or has_table_privilege('anon', 'public.couple_settings', 'INSERT')
    or has_table_privilege('anon', 'public.couple_settings', 'UPDATE')
    or has_table_privilege('anon', 'public.couple_settings', 'DELETE') then
    raise exception 'FAIL: anon unexpectedly has privileges on public.couple_settings';
  end if;

  -- 3. Synthetic couples with existing anniversary_date only
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     'lc-a1-' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('display_name', 'A1'), now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     'lc-c1-' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('display_name', 'C1'), now(), now());

  insert into public.profiles (id, display_name)
  values
    (v_a1, 'A1'),
    (v_c1, 'C1')
  on conflict (id) do update set display_name = excluded.display_name;

  insert into public.couples default values returning id into v_couple_a;
  insert into public.couple_members (couple_id, user_id) values (v_couple_a, v_a1);

  insert into public.couples default values returning id into v_couple_c;
  insert into public.couple_members (couple_id, user_id) values (v_couple_c, v_c1);

  insert into public.couple_settings (couple_id, couple_title, anniversary_date)
  values
    (v_couple_a, 'Couple A', date '2024-02-29'),
    (v_couple_c, 'Couple C', date '2023-06-15');

  -- Confirm new columns stay NULL for rows inserted with anniversary_date only
  select relationship_started_at, time_zone
    into v_started, v_tz
    from public.couple_settings
   where couple_id = v_couple_a;

  if v_started is not null or v_tz is not null then
    raise exception 'FAIL: existing row fabricated relationship_started_at or time_zone';
  end if;

  -- 4. Couple A updates its own exact timestamp and valid IANA time zone
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  update public.couple_settings
     set relationship_started_at = timestamptz '2024-02-29T14:30:00Z',
         time_zone = 'Asia/Dhaka'
   where couple_id = v_couple_a;

  get diagnostics v_cnt = row_count;
  if v_cnt <> 1 then
    raise exception 'FAIL: Couple A could not update its own couple_settings (rows=%)', v_cnt;
  end if;

  -- Invalid time_zone must fail CHECK constraint
  v_blocked := false;
  begin
    update public.couple_settings
       set time_zone = '   '
     where couple_id = v_couple_a;
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: blank time_zone bypassed CHECK constraint';
  end if;

  v_blocked := false;
  begin
    update public.couple_settings
       set time_zone = 'Bad;Drop Table'
     where couple_id = v_couple_a;
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: invalid characters in time_zone bypassed CHECK constraint';
  end if;

  -- 5. Cross-couple isolation: Couple C cannot read or update Couple A
  perform set_config('request.jwt.claim.sub', v_c1::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_c1::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt
    from public.couple_settings
   where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: Couple C read Couple A couple_settings';
  end if;

  update public.couple_settings
     set relationship_started_at = timestamptz '2020-01-01T00:00:00Z',
         time_zone = 'UTC'
   where couple_id = v_couple_a;

  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL: Couple C updated Couple A couple_settings';
  end if;

  reset role;
end
$$;

rollback;
-- <<< END supabase/tests/v3_8_living_counter_test.sql
