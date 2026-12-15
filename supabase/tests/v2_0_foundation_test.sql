-- ============================================================
-- AEORBOUND — STAGE 2.0 FOUNDATION VERIFICATION SUITE
-- File: supabase/tests/v2_0_foundation_test.sql
--
-- Runs entirely inside a transaction that ends with ROLLBACK.
-- Uses synthetic users only; leaves zero rows behind.
--
-- Covers:
--   TEST 1: Letter locked at 23:59 Dhaka / open at 00:00 Dhaka
--           (exact Asia/Dhaka boundary + live RLS/envelope check + midnight-straddle switch)
--   TEST 2: Blind reveal on daily_answers, partner_answered_today() default null,
--           and owner-only Private Drawer (vault_items)
--   TEST 3: Timezone validation (rejects invalid/blank/posix/right timezones),
--           direct UPDATE of couples.timezone blocked, unpaired callers blocked
--   TEST 4: Cross-couple isolation (Couple B user cannot read Couple A letters,
--           envelopes, daily answers, vault items, or query Couple A's couple_today)
--   TEST 5: Behavioural tests for pairing RPCs (join_couple_with_code & leave_couple_space):
--           happy path, own code, reused code, expired code, already paired, leaving a space
--   TEST 6: anon & PUBLIC lock-down, handle_new_user() trigger safety, and SECURITY DEFINER
--           search_path verification across all functions in public
--   TEST 7: Authenticated CRUD smoke test across all 17 granted tables (SELECT/INSERT/UPDATE/DELETE)
--   TEST 8: Default privileges prevent future functions from inheriting PUBLIC/anon/authenticated EXECUTE
-- ============================================================

begin;

do $$
declare
  -- Synthetic users (no real data)
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_solo uuid := gen_random_uuid();
  v_p1 uuid := gen_random_uuid();
  v_p2 uuid := gen_random_uuid();
  v_p3 uuid := gen_random_uuid();

  v_couple_a uuid;
  v_couple_b uuid;
  v_couple_pair uuid;
  v_joined_id uuid;

  v_invite jsonb;
  v_code text;
  v_expired_code text := 'EXP999';

  v_today_dhaka date;
  v_locked_letter_id uuid;
  v_open_letter_id uuid;
  v_straddle_letter_id uuid;
  v_vault_id uuid;
  v_row_id uuid;

  v_tz_a text;
  v_tz_before text;
  v_tz_after text;
  v_date_before date;
  v_date_after date;

  v_cnt int;
  v_bool boolean;
  v_text text;
  v_date date;
  v_bad_fn_count int;
  v_bad_tbl_count int;
  v_missing_sp_count int;
  v_d_2359 date;
  v_d_0000 date;
  v_d_utc date;
begin
  -- ----------------------------------------------------------
  -- SETUP: Insert synthetic auth.users (fires handle_new_user trigger)
  -- ----------------------------------------------------------
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v2_test_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v2_test_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v2_test_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test B1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_solo, 'authenticated', 'authenticated',
      'v2_test_solo_' || v_solo::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test Solo"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_p1, 'authenticated', 'authenticated',
      'v2_test_p1_' || v_p1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test P1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_p2, 'authenticated', 'authenticated',
      'v2_test_p2_' || v_p2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test P2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_p3, 'authenticated', 'authenticated',
      'v2_test_p3_' || v_p3::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Test P3"}'::jsonb, now(), now()
    );

  -- Verify trigger seeded profiles despite handle_new_user() EXECUTE being revoked from client roles
  select count(*) into v_cnt
  from public.profiles
  where id in (v_a1, v_a2, v_b1, v_solo, v_p1, v_p2, v_p3);
  if v_cnt <> 7 then
    raise exception 'FAIL: handle_new_user trigger did not create all 7 synthetic profiles (got %)', v_cnt;
  end if;

  -- Create Couple A (default timezone = Asia/Dhaka) and Couple B
  insert into public.couples default values returning id, timezone into v_couple_a, v_tz_a;
  if v_tz_a <> 'Asia/Dhaka' then
    raise exception 'FAIL: default couples.timezone expected Asia/Dhaka, got %', v_tz_a;
  end if;

  insert into public.couples default values returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- ----------------------------------------------------------
  -- TEST 1: Letter locked at 23:59 Dhaka / open at 00:00 Dhaka
  -- ----------------------------------------------------------
  select
    (timestamptz '2026-06-15 17:59:59+00' at time zone c.timezone)::date,
    (timestamptz '2026-06-15 18:00:00+00' at time zone c.timezone)::date,
    (timestamptz '2026-06-15 18:00:00+00' at time zone 'UTC')::date
  into v_d_2359, v_d_0000, v_d_utc
  from public.couples c
  where c.id = v_couple_a;

  if not (v_d_2359 < date '2026-06-16') then
    raise exception 'FAIL: letter should be locked at 23:59:59 Dhaka (computed date %)', v_d_2359;
  end if;
  if not (v_d_0000 >= date '2026-06-16' and v_d_utc = date '2026-06-15') then
    raise exception 'FAIL: letter should be open at 00:00:00 Dhaka while UTC is still previous day (dhaka=%, utc=%)', v_d_0000, v_d_utc;
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  v_today_dhaka := public.couple_today(v_couple_a);
  if v_today_dhaka is distinct from (now() at time zone 'Asia/Dhaka')::date then
    raise exception 'FAIL: couple_today(v_couple_a) mismatch for Asia/Dhaka (got %)', v_today_dhaka;
  end if;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'Tomorrow Dhaka Letter', 'Secret future body', v_today_dhaka + 1)
  returning id into v_locked_letter_id;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'Today Dhaka Letter', 'Unlocked today body', v_today_dhaka)
  returning id into v_open_letter_id;

  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today_dhaka, 'Test prompt', v_a1, 'A1 secret answer');

  insert into public.vault_items (owner_id, title, notes)
  values (v_a1, 'Surprise Gift', 'Private drawer note')
  returning id into v_vault_id;

  -- Sender A1 can see both own letters
  select count(*) into v_cnt from public.sealed_letters where id in (v_locked_letter_id, v_open_letter_id);
  if v_cnt <> 2 then
    raise exception 'FAIL: sender should read both own sealed letters (got %)', v_cnt;
  end if;

  -- Switch to partner A2 (same couple)
  perform set_config('request.jwt.claim.sub', v_a2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.sealed_letters where id = v_locked_letter_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: partner A2 must NOT read locked letter before Dhaka midnight';
  end if;

  select count(*) into v_cnt from public.sealed_letters where id = v_open_letter_id;
  if v_cnt <> 1 then
    raise exception 'FAIL: partner A2 MUST read unlocked letter on/after Dhaka midnight';
  end if;

  select is_unlocked into v_bool from public.get_sealed_letter_envelopes() where id = v_locked_letter_id;
  if v_bool is distinct from false then
    raise exception 'FAIL: locked letter envelope must report is_unlocked = false (got %)', v_bool;
  end if;

  select is_unlocked into v_bool from public.get_sealed_letter_envelopes() where id = v_open_letter_id;
  if v_bool is distinct from true then
    raise exception 'FAIL: open letter envelope must report is_unlocked = true (got %)', v_bool;
  end if;

  -- Live RLS + envelope midnight-straddle test at current now()
  reset role;
  select name, (now() at time zone name)::date
  into v_tz_before, v_date_before
  from pg_catalog.pg_timezone_names
  where name not like 'posix/%' and name not like 'right/%'
  order by utc_offset asc
  limit 1;

  select name, (now() at time zone name)::date
  into v_tz_after, v_date_after
  from pg_catalog.pg_timezone_names
  where name not like 'posix/%' and name not like 'right/%'
    and (now() at time zone name)::date = v_date_before + 1
  order by utc_offset asc
  limit 1;

  if v_tz_before is null or v_tz_after is null then
    raise exception 'FAIL: could not pick midnight-straddling timezones';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  v_text := public.set_couple_timezone(v_tz_before);
  if v_text <> v_tz_before then
    raise exception 'FAIL: set_couple_timezone returned %, expected %', v_text, v_tz_before;
  end if;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'Midnight Boundary Letter', 'Boundary body', v_date_after)
  returning id into v_straddle_letter_id;

  perform set_config('request.jwt.claim.sub', v_a2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2::text, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.sealed_letters where id = v_straddle_letter_id;
  select is_unlocked into v_bool from public.get_sealed_letter_envelopes() where id = v_straddle_letter_id;
  if v_cnt <> 0 or v_bool is distinct from false then
    raise exception 'FAIL: boundary letter must be locked before midnight (rows=%, is_unlocked=%)', v_cnt, v_bool;
  end if;

  perform public.set_couple_timezone(v_tz_after);

  select count(*) into v_cnt from public.sealed_letters where id = v_straddle_letter_id;
  select is_unlocked into v_bool from public.get_sealed_letter_envelopes() where id = v_straddle_letter_id;
  if v_cnt <> 1 or v_bool is distinct from true then
    raise exception 'FAIL: boundary letter must unlock after midnight in couple timezone (rows=%, is_unlocked=%)', v_cnt, v_bool;
  end if;

  perform public.set_couple_timezone('Asia/Dhaka');

  -- ----------------------------------------------------------
  -- TEST 2: Blind reveal, partner_answered_today() default, and Private Drawer
  -- ----------------------------------------------------------
  select count(*) into v_cnt from public.daily_answers where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: blind reveal violated — partner A2 read unrevealed answer';
  end if;

  select public.partner_answered_today() into v_bool;
  if v_bool is distinct from true then
    raise exception 'FAIL: partner_answered_today() with default null expected true, got %', v_bool;
  end if;

  select count(*) into v_cnt from public.vault_items where id = v_vault_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: partner A2 must NOT read A1 private vault item';
  end if;

  -- ----------------------------------------------------------
  -- TEST 3: Invalid/posix/right timezone rejected + direct UPDATE blocked
  -- ----------------------------------------------------------
  begin
    perform public.set_couple_timezone('Mars/Olympus_Mons');
    raise exception 'FAIL: invalid timezone was not rejected';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid timezone%' then raise; end if;
  end;

  begin
    perform public.set_couple_timezone('posix/Asia/Dhaka');
    raise exception 'FAIL: posix/ timezone alias was not rejected';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid timezone%' then raise; end if;
  end;

  begin
    perform public.set_couple_timezone('right/Asia/Dhaka');
    raise exception 'FAIL: right/ timezone alias was not rejected';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid timezone%' then raise; end if;
  end;

  begin
    perform public.set_couple_timezone('   ');
    raise exception 'FAIL: blank timezone was not rejected';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid timezone%' then raise; end if;
  end;

  begin
    update public.couples set timezone = 'UTC' where id = v_couple_a;
    raise exception 'FAIL: direct UPDATE on public.couples must be blocked';
  exception when insufficient_privilege then
    null;
  end;

  perform set_config('request.jwt.claim.sub', v_solo::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_solo::text, 'role', 'authenticated')::text, true);

  begin
    perform public.set_couple_timezone('UTC');
    raise exception 'FAIL: unpaired user must not call set_couple_timezone';
  exception when raise_exception then
    if sqlerrm not ilike '%Not in a couple space%' then raise; end if;
  end;

  -- ----------------------------------------------------------
  -- TEST 4: Cross-couple isolation (User B1 in Couple B vs Couple A)
  -- ----------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_b1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);

  -- couple_today(other_couple_id) must return NULL for non-members
  select public.couple_today(v_couple_a) into v_date;
  if v_date is not null then
    raise exception 'FAIL: couple_today(v_couple_a) leaked date % to non-member B1', v_date;
  end if;

  select count(*) into v_cnt from public.sealed_letters where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: cross-couple user B1 read Couple A sealed_letters (count=%)', v_cnt;
  end if;

  select count(*) into v_cnt
  from public.get_sealed_letter_envelopes()
  where id in (v_locked_letter_id, v_open_letter_id, v_straddle_letter_id);
  if v_cnt <> 0 then
    raise exception 'FAIL: cross-couple user B1 saw Couple A letter envelopes (count=%)', v_cnt;
  end if;

  select count(*) into v_cnt from public.daily_answers where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: cross-couple user B1 read Couple A daily_answers (count=%)', v_cnt;
  end if;

  select count(*) into v_cnt from public.vault_items where id = v_vault_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: cross-couple user B1 read Couple A vault_items (count=%)', v_cnt;
  end if;

  perform public.set_couple_timezone('UTC');
  reset role;
  select timezone into v_tz_a from public.couples where id = v_couple_a;
  if v_tz_a <> 'Asia/Dhaka' then
    raise exception 'FAIL: Couple B timezone update mutated Couple A (got %)', v_tz_a;
  end if;

  -- ----------------------------------------------------------
  -- TEST 5: Behavioural tests for pairing RPCs
  --         (happy path, own code, reused code, expired code, already paired, leaving space)
  -- ----------------------------------------------------------
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_p1::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_p1::text, 'role', 'authenticated')::text, true);

  v_invite := public.create_couple_invite();
  v_couple_pair := (v_invite->>'couple_id')::uuid;
  v_code := v_invite->>'code';
  if v_couple_pair is null or length(v_code) <> 6 then
    raise exception 'FAIL: create_couple_invite returned unexpected payload %', v_invite;
  end if;

  -- 5a. Own code rejected
  begin
    perform public.join_couple_with_code(v_code);
    raise exception 'FAIL: user joined using their own invite code';
  exception when raise_exception then
    if sqlerrm not ilike '%That is your own code%' then raise; end if;
  end;

  -- 5b. Expired code rejected
  reset role;
  insert into public.invites (code, couple_id, created_by, expires_at)
  values (v_expired_code, v_couple_pair, v_p1, now() - interval '1 minute');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_p2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_p2::text, 'role', 'authenticated')::text, true);

  begin
    perform public.join_couple_with_code(v_expired_code);
    raise exception 'FAIL: expired invite code was accepted';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid or expired code%' then raise; end if;
  end;

  -- 5c. Happy path: P2 joins P1's space with valid code (lowercase/padded input tested too)
  v_joined_id := public.join_couple_with_code('  ' || lower(v_code) || '  ');
  if v_joined_id <> v_couple_pair then
    raise exception 'FAIL: join_couple_with_code returned %, expected %', v_joined_id, v_couple_pair;
  end if;

  select count(*) into v_cnt from public.couple_members where couple_id = v_couple_pair;
  if v_cnt <> 2 then
    raise exception 'FAIL: expected 2 couple_members after join, got %', v_cnt;
  end if;

  -- 5d. Reused code rejected
  perform set_config('request.jwt.claim.sub', v_p3::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_p3::text, 'role', 'authenticated')::text, true);

  begin
    perform public.join_couple_with_code(v_code);
    raise exception 'FAIL: reused invite code was accepted';
  exception when raise_exception then
    if sqlerrm not ilike '%Invalid or expired code%' then raise; end if;
  end;

  -- 5e. Already paired user cannot join another open space
  v_invite := public.create_couple_invite();
  v_code := v_invite->>'code';

  perform set_config('request.jwt.claim.sub', v_p2::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_p2::text, 'role', 'authenticated')::text, true);

  begin
    perform public.join_couple_with_code(v_code);
    raise exception 'FAIL: already-paired user was allowed to join another space';
  exception when raise_exception then
    if sqlerrm not ilike '%You are already paired%' then raise; end if;
  end;

  -- 5f. Leaving a space clears members & invites and resets partner_manuals.is_shared
  perform public.leave_couple_space();

  reset role;
  select count(*) into v_cnt from public.couple_members where couple_id = v_couple_pair;
  if v_cnt <> 0 then
    raise exception 'FAIL: leave_couple_space did not remove couple_members (remaining=%)', v_cnt;
  end if;

  select count(*) into v_cnt from public.invites where couple_id = v_couple_pair;
  if v_cnt <> 0 then
    raise exception 'FAIL: leave_couple_space did not delete invites (remaining=%)', v_cnt;
  end if;

  select count(*) into v_cnt
  from public.partner_manuals
  where owner_id in (v_p1, v_p2) and is_shared = true;
  if v_cnt <> 0 then
    raise exception 'FAIL: leave_couple_space did not reset partner_manuals.is_shared to false';
  end if;

  -- ----------------------------------------------------------
  -- TEST 6: anon/PUBLIC lock-down, handle_new_user() trigger safety,
  --         and SECURITY DEFINER search_path check
  -- ----------------------------------------------------------
  select count(*) into v_bad_fn_count
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind in ('f', 'p')
    and not exists (
      select 1 from pg_catalog.pg_depend d
      where d.classid = 'pg_catalog.pg_proc'::regclass
        and d.objid = p.oid
        and d.deptype = 'e'
    )
    and (
      pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')
      or pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
    );

  if v_bad_fn_count <> 0 then
    raise exception 'FAIL: % public routines are still executable by PUBLIC or anon', v_bad_fn_count;
  end if;

  if pg_catalog.has_function_privilege('public', 'public.handle_new_user()', 'EXECUTE')
     or pg_catalog.has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE') then
    raise exception 'FAIL: handle_new_user() must not be executable by public, anon, or authenticated';
  end if;

  -- Every SECURITY DEFINER routine in public must have search_path configured
  select count(*) into v_missing_sp_count
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef = true
    and not exists (
      select 1 from pg_catalog.pg_depend d
      where d.classid = 'pg_catalog.pg_proc'::regclass
        and d.objid = p.oid
        and d.deptype = 'e'
    )
    and (
      p.proconfig is null
      or not exists (
        select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%'
      )
    );

  if v_missing_sp_count <> 0 then
    raise exception 'FAIL: % SECURITY DEFINER functions in public lack search_path', v_missing_sp_count;
  end if;

  select count(*) into v_bad_tbl_count
  from information_schema.role_table_grants
  where table_schema = 'public'
    and (
      grantee in ('PUBLIC', 'anon')
      or (
        table_name in ('sharing_permissions', 'audit_log', 'right_now_events')
        and grantee = 'authenticated'
      )
      or (
        grantee = 'authenticated'
        and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')
      )
    );

  if v_bad_tbl_count <> 0 then
    raise exception 'FAIL: found % disallowed table grants (anon/PUBLIC, legacy tables, or TRUNCATE/REFERENCES/TRIGGER)', v_bad_tbl_count;
  end if;

  set local role anon;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}'::text, true);

  begin perform public.my_couple_id(); raise exception 'FAIL: anon executed my_couple_id'; exception when insufficient_privilege then null; end;
  begin perform public.is_same_couple(v_a1); raise exception 'FAIL: anon executed is_same_couple'; exception when insufficient_privilege then null; end;
  begin perform public.has_answered_daily_prompt(v_couple_a, v_today_dhaka); raise exception 'FAIL: anon executed has_answered_daily_prompt'; exception when insufficient_privilege then null; end;
  begin perform public.partner_answered_today(); raise exception 'FAIL: anon executed partner_answered_today'; exception when insufficient_privilege then null; end;
  begin perform * from public.get_sealed_letter_envelopes(); raise exception 'FAIL: anon executed get_sealed_letter_envelopes'; exception when insufficient_privilege then null; end;
  begin perform public.create_couple_invite(); raise exception 'FAIL: anon executed create_couple_invite'; exception when insufficient_privilege then null; end;
  begin perform public.join_couple_with_code('ABCDEF'); raise exception 'FAIL: anon executed join_couple_with_code'; exception when insufficient_privilege then null; end;
  begin perform public.leave_couple_space(); raise exception 'FAIL: anon executed leave_couple_space'; exception when insufficient_privilege then null; end;
  begin perform public.couple_today(v_couple_a); raise exception 'FAIL: anon executed couple_today'; exception when insufficient_privilege then null; end;
  begin perform public.set_couple_timezone('Asia/Dhaka'); raise exception 'FAIL: anon executed set_couple_timezone'; exception when insufficient_privilege then null; end;

  -- ----------------------------------------------------------
  -- TEST 7: Authenticated CRUD smoke test across all 17 granted tables
  -- ----------------------------------------------------------
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);

  -- Read-only tables (SELECT succeeds)
  perform 1 from public.couples where id = v_couple_a;
  perform 1 from public.couple_members where couple_id = v_couple_a;
  perform 1 from public.invites where created_by = v_a1;

  -- profiles (SELECT + UPDATE succeed; INSERT/DELETE blocked)
  perform 1 from public.profiles where id = v_a1;
  update public.profiles set display_name = 'Smoke A1' where id = v_a1;
  begin
    delete from public.profiles where id = v_a1;
    raise exception 'FAIL: authenticated should not have DELETE on profiles';
  exception when insufficient_privilege then null;
  end;

  -- 1. couple_settings
  insert into public.couple_settings (couple_id, couple_title) values (v_couple_a, 'Smoke Title') returning couple_id into v_row_id;
  update public.couple_settings set couple_title = 'Smoke Title 2' where couple_id = v_row_id;
  delete from public.couple_settings where couple_id = v_row_id;

  -- 2. sparks
  insert into public.sparks (couple_id, sender_id, spark_key, title) values (v_couple_a, v_a1, 'miss', 'Smoke Spark') returning id into v_row_id;
  update public.sparks set title = 'Smoke Spark 2' where id = v_row_id;
  delete from public.sparks where id = v_row_id;

  -- 3. partner_manuals
  insert into public.partner_manuals (owner_id, section_key, title) values (v_a1, 'smoke_key', 'Smoke Manual') returning id into v_row_id;
  update public.partner_manuals set title = 'Smoke Manual 2' where id = v_row_id;
  delete from public.partner_manuals where id = v_row_id;

  -- 4. checkins
  insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery) values (v_a1, date '2026-06-15', 4, 4, 4) returning id into v_row_id;
  update public.checkins set mood = 5 where id = v_row_id;
  delete from public.checkins where id = v_row_id;

  -- 5. daily_answers
  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer) values (v_couple_a, date '2026-06-14', 'Smoke Q', v_a1, 'Smoke A') returning id into v_row_id;
  update public.daily_answers set answer = 'Smoke A2' where id = v_row_id;
  delete from public.daily_answers where id = v_row_id;

  -- 6. sealed_letters
  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date) values (v_couple_a, v_a1, 'Smoke L', 'Body', date '2026-06-20') returning id into v_row_id;
  update public.sealed_letters set title = 'Smoke L2' where id = v_row_id;
  delete from public.sealed_letters where id = v_row_id;

  -- 7. love_jar_notes
  insert into public.love_jar_notes (couple_id, author_id, note) values (v_couple_a, v_a1, 'Smoke Note') returning id into v_row_id;
  update public.love_jar_notes set note = 'Smoke Note 2' where id = v_row_id;
  delete from public.love_jar_notes where id = v_row_id;

  -- 8. coupons
  insert into public.coupons (couple_id, created_by, title) values (v_couple_a, v_a1, 'Smoke Coupon') returning id into v_row_id;
  update public.coupons set title = 'Smoke Coupon 2' where id = v_row_id;
  delete from public.coupons where id = v_row_id;

  -- 9. wheel_options
  insert into public.wheel_options (couple_id, label) values (v_couple_a, 'Smoke Option') returning id into v_row_id;
  update public.wheel_options set label = 'Smoke Option 2' where id = v_row_id;
  delete from public.wheel_options where id = v_row_id;

  -- 10. milestones
  insert into public.milestones (couple_id, created_by, title, milestone_date) values (v_couple_a, v_a1, 'Smoke Milestone', date '2026-06-15') returning id into v_row_id;
  update public.milestones set title = 'Smoke Milestone 2' where id = v_row_id;
  delete from public.milestones where id = v_row_id;

  -- 11. vault_items
  insert into public.vault_items (owner_id, title) values (v_a1, 'Smoke Vault') returning id into v_row_id;
  update public.vault_items set title = 'Smoke Vault 2' where id = v_row_id;
  delete from public.vault_items where id = v_row_id;

  -- 12. cycle_events
  insert into public.cycle_events (owner_id, start_date, flow) values (v_a1, date '2026-06-01', 'medium') returning id into v_row_id;
  update public.cycle_events set flow = 'light' where id = v_row_id;
  delete from public.cycle_events where id = v_row_id;

  -- 13. symptom_logs
  insert into public.symptom_logs (owner_id, log_date, symptoms) values (v_a1, date '2026-06-15', array['tired']) returning id into v_row_id;
  update public.symptom_logs set notes = 'Smoke note' where id = v_row_id;
  delete from public.symptom_logs where id = v_row_id;

  -- ----------------------------------------------------------
  -- TEST 8: Default privileges prevent future functions from inheriting EXECUTE
  -- ----------------------------------------------------------
  reset role;
  execute 'create function public._v2_0_default_priv_probe() returns int language sql as ''select 1''';

  if pg_catalog.has_function_privilege('public', 'public._v2_0_default_priv_probe()', 'EXECUTE')
     or pg_catalog.has_function_privilege('anon', 'public._v2_0_default_priv_probe()', 'EXECUTE')
     or pg_catalog.has_function_privilege('authenticated', 'public._v2_0_default_priv_probe()', 'EXECUTE') then
    raise exception 'FAIL: future function inherited EXECUTE for public, anon, or authenticated';
  end if;

  raise notice 'ALL STAGE 2.0 FOUNDATION TESTS PASSED';
end $$;

rollback;
