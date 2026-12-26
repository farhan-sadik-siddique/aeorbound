-- ============================================================
-- GENERATED FILE: supabase/apply/v2_7_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v2_7_i18n_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_7_i18n_test.sql
-- ============================================================
-- AEORBOUND: TRANSACTIONAL TEST FOR STAGE 2.7 I18N & BOOKMARKS
-- File: supabase/tests/v2_7_i18n_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_couple uuid := gen_random_uuid();
  v_cnt int;
  v_lang text;
  v_digits boolean;
  v_failed boolean;
begin
  -- 1. Verify guide_bookmarks is NOT in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'guide_bookmarks';
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: guide_bookmarks must not be in supabase_realtime';
  end if;

  -- Seed synthetic couple and two users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     'i27_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"I1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     'i27_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"I2"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (v_a1, 'I1'), (v_a2, 'I2')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone) values (v_couple, 'Asia/Dhaka');
  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple, 'I18N Test')
  on conflict (couple_id) do nothing;
  insert into public.couple_members (couple_id, user_id)
  values (v_couple, v_a1), (v_couple, v_a2);

  -- 2. Verify defaults for User A1
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select language, bengali_digits into v_lang, v_digits
  from public.profiles
  where id = v_a1;
  if v_lang <> 'en' or v_digits <> false then
    raise exception 'Unexpected profile defaults: language=%, bengali_digits=%', v_lang, v_digits;
  end if;

  -- 3. Valid language update succeeds; invalid language value rejected
  update public.profiles
  set language = 'bn', bengali_digits = true
  where id = v_a1;

  select language, bengali_digits into v_lang, v_digits
  from public.profiles
  where id = v_a1;
  if v_lang <> 'bn' or v_digits <> true then
    raise exception 'Expected updated language=bn and bengali_digits=true, got %, %', v_lang, v_digits;
  end if;

  v_failed := false;
  begin
    update public.profiles set language = 'fr' where id = v_a1;
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected profiles_language_check to reject unsupported language fr';
  end if;

  -- 4. Owner A1 inserts and reads own bookmark; blank guide_id rejected
  insert into public.guide_bookmarks (user_id, guide_id)
  values (v_a1, 'menstrual-cycle');

  select count(*) into v_cnt
  from public.guide_bookmarks
  where user_id = v_a1 and guide_id = 'menstrual-cycle';
  if v_cnt <> 1 then
    raise exception 'Expected owner A1 to see own bookmark, got %', v_cnt;
  end if;

  v_failed := false;
  begin
    insert into public.guide_bookmarks (user_id, guide_id)
    values (v_a1, '   ');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected blank guide_id to be rejected by check constraint';
  end if;

  -- 5. UPDATE grant on guide_bookmarks is denied for authenticated
  v_failed := false;
  begin
    update public.guide_bookmarks
    set guide_id = 'pcos'
    where user_id = v_a1 and guide_id = 'menstrual-cycle';
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: authenticated unexpectedly has UPDATE on guide_bookmarks';
  end if;

  -- 6. Partner A2 cannot read, insert for A1, or delete A1's bookmark
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt
  from public.guide_bookmarks
  where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: Partner A2 read Partner A1 guide_bookmarks (count=%)', v_cnt;
  end if;

  v_failed := false;
  begin
    insert into public.guide_bookmarks (user_id, guide_id)
    values (v_a1, 'pcos');
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: Partner A2 inserted bookmark owned by Partner A1';
  end if;

  delete from public.guide_bookmarks where user_id = v_a1;

  -- Confirm A1 bookmark still exists and A1 can delete it
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt
  from public.guide_bookmarks
  where user_id = v_a1 and guide_id = 'menstrual-cycle';
  if v_cnt <> 1 then
    raise exception 'SECURITY FAILURE: Partner A2 deleted Partner A1 bookmark';
  end if;

  delete from public.guide_bookmarks
  where user_id = v_a1 and guide_id = 'menstrual-cycle';

  select count(*) into v_cnt
  from public.guide_bookmarks
  where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'Expected owner A1 to delete own bookmark, remaining=%', v_cnt;
  end if;

  reset role;
  raise notice 'v2_7_i18n_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v2_7_i18n_test.sql
