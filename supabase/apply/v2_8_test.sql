-- ============================================================
-- GENERATED FILE: supabase/apply/v2_8_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v2_8_push_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_8_push_test.sql
-- ============================================================
-- AEORBOUND: TRANSACTIONAL TEST FOR STAGE 2.8 THEMES & PUSH
-- File: supabase/tests/v2_8_push_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid := gen_random_uuid();
  v_couple_b uuid := gen_random_uuid();
  v_sub_a1 uuid;
  v_cnt integer;
  v_pruned integer;
  v_theme text;
  v_grain boolean;
  v_sig boolean;
  v_let boolean;
  v_ans boolean;
  v_rep boolean;
  v_det boolean;
  v_quiet boolean;
  v_ping boolean;
  v_failed boolean;
begin
  -- 1. Verify none of the Stage 2.8 tables are in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('push_subscriptions', 'notification_preferences', 'push_log');
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: Stage 2.8 push tables must not be in supabase_realtime';
  end if;

  -- Seed two synthetic couples and three users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     'p28_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"P1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     'p28_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"P2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
     'p28_b1_' || v_b1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"B1"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (v_a1, 'P1'), (v_a2, 'P2'), (v_b1, 'B1')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone)
  values (v_couple_a, 'Asia/Dhaka'), (v_couple_b, 'UTC');

  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'Push Test A'), (v_couple_b, 'Push Test B')
  on conflict (couple_id) do nothing;

  insert into public.couple_members (couple_id, user_id)
  values (v_couple_a, v_a1), (v_couple_a, v_a2), (v_couple_b, v_b1);

  -- Seed push_log rows (one stale > 14 days, one recent) as owner/admin role
  insert into public.push_log (user_id, kind, status, http_status, created_at)
  values
    (v_a1, 'signal', 'sent', 201, now() - interval '15 days'),
    (v_a1, 'letter_unlock', 'sent', 201, now() - interval '2 days');

  -- 2. Verify profiles.theme and profiles.paper_grain defaults and check constraint
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select theme, paper_grain into v_theme, v_grain
  from public.profiles
  where id = v_a1;
  if v_theme <> 'nocturne' or v_grain <> false then
    raise exception 'Unexpected profile theme defaults: theme=%, paper_grain=%', v_theme, v_grain;
  end if;

  update public.profiles set theme = 'system', paper_grain = true where id = v_a1;
  select theme, paper_grain into v_theme, v_grain from public.profiles where id = v_a1;
  if v_theme <> 'system' or v_grain <> true then
    raise exception 'Expected updated theme=system and paper_grain=true, got %, %', v_theme, v_grain;
  end if;

  v_failed := false;
  begin
    update public.profiles set theme = 'neon' where id = v_a1;
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected profiles_theme_check to reject invalid theme neon';
  end if;

  -- 3. Verify notification_preferences defaults and owner-only insert/update
  insert into public.notification_preferences (user_id)
  values (v_a1);

  select signal_enabled, letter_unlock_enabled, daily_answer_enabled, repair_revisit_enabled, show_details
    into v_sig, v_let, v_ans, v_rep, v_det
  from public.notification_preferences
  where user_id = v_a1;
  if v_sig <> true or v_let <> true or v_ans <> false or v_rep <> false or v_det <> false then
    raise exception 'Unexpected notification preference defaults: %, %, %, %, %', v_sig, v_let, v_ans, v_rep, v_det;
  end if;

  -- 4. Verify push_subscriptions insert works for own couple and rejects spoofed couple_id
  insert into public.push_subscriptions (user_id, couple_id, endpoint, p256dh, auth)
  values (v_a1, v_couple_a, 'https://push.example.invalid/a1-device-1', 'p256dh_a1', 'auth_a1')
  returning id into v_sub_a1;

  v_failed := false;
  begin
    insert into public.push_subscriptions (user_id, couple_id, endpoint, p256dh, auth)
    values (v_a1, v_couple_b, 'https://push.example.invalid/spoof', 'p256dh_x', 'auth_x');
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: spoofed couple_id accepted on push_subscriptions';
  end if;

  -- 5. Verify push_log is readable by owner and not writable by authenticated
  select count(*) into v_cnt from public.push_log where user_id = v_a1;
  if v_cnt <> 2 then
    raise exception 'Expected owner A1 to read 2 push_log rows, got %', v_cnt;
  end if;

  v_failed := false;
  begin
    insert into public.push_log (user_id, kind, status) values (v_a1, 'signal', 'sent');
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: authenticated unexpectedly inserted into push_log';
  end if;

  v_failed := false;
  begin
    delete from public.push_log where user_id = v_a1;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: authenticated unexpectedly deleted from push_log';
  end if;

  -- 6. Verify authenticated cannot execute prune_old_push_logs
  v_failed := false;
  begin
    perform public.prune_old_push_logs();
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: authenticated unexpectedly executed prune_old_push_logs';
  end if;

  -- 7. Verify keep_alive_ping works for authenticated and anon
  select public.keep_alive_ping() into v_ping;
  if v_ping is distinct from true then
    raise exception 'Expected keep_alive_ping() to return true for authenticated';
  end if;

  -- 8. Verify quiet hours: overnight wrap (22:00 to 07:00) in Asia/Dhaka (UTC+6)
  --    2026-06-15 17:00 UTC = 23:00 Asia/Dhaka (inside quiet hours)
  --    2026-06-15 06:00 UTC = 12:00 Asia/Dhaka (outside quiet hours)
  --    2026-06-15 00:30 UTC = 06:30 Asia/Dhaka (inside quiet hours after midnight)
  update public.notification_preferences
  set quiet_start = '22:00'::time, quiet_end = '07:00'::time
  where user_id = v_a1;

  if public.is_in_quiet_hours(v_a1, '2026-06-15T17:00:00Z'::timestamptz) <> true then
    raise exception 'Expected 23:00 Asia/Dhaka to be inside overnight quiet hours 22:00 to 07:00';
  end if;
  if public.is_in_quiet_hours(v_a1, '2026-06-15T00:30:00Z'::timestamptz) <> true then
    raise exception 'Expected 06:30 Asia/Dhaka to be inside overnight quiet hours 22:00 to 07:00';
  end if;
  if public.is_in_quiet_hours(v_a1, '2026-06-15T06:00:00Z'::timestamptz) <> false then
    raise exception 'Expected 12:00 Asia/Dhaka to be outside overnight quiet hours 22:00 to 07:00';
  end if;

  -- 9. Partner A2 cannot read/modify A1 rows or probe A1 quiet hours
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from public.push_subscriptions where id = v_sub_a1;
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: Partner A2 read Partner A1 push_subscriptions';
  end if;

  select count(*) into v_cnt from public.notification_preferences where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: Partner A2 read Partner A1 notification_preferences';
  end if;

  select count(*) into v_cnt from public.push_log where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'SECURITY FAILURE: Partner A2 read Partner A1 push_log';
  end if;

  delete from public.push_subscriptions where id = v_sub_a1;

  v_failed := false;
  begin
    v_quiet := public.is_in_quiet_hours(v_a1, '2026-06-15T17:00:00Z'::timestamptz);
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: Partner A2 probed Partner A1 quiet hours (got %)', v_quiet;
  end if;

  -- 10. Couple timezone change shifts quiet-hours evaluation immediately
  --     Switching couple A from Asia/Dhaka (UTC+6) to America/New_York (EDT, UTC-4 in June):
  --     2026-06-15 17:00 UTC becomes 13:00 EDT (outside 22:00 to 07:00)
  --     2026-06-15 03:00 UTC becomes 23:00 EDT previous evening (inside 22:00 to 07:00)
  reset role;
  update public.couples set timezone = 'America/New_York' where id = v_couple_a;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from public.push_subscriptions where id = v_sub_a1;
  if v_cnt <> 1 then
    raise exception 'SECURITY FAILURE: Partner A2 deleted Partner A1 push_subscription';
  end if;

  if public.is_in_quiet_hours(v_a1, '2026-06-15T17:00:00Z'::timestamptz) <> false then
    raise exception 'Expected 13:00 EDT after timezone shift to be outside quiet hours';
  end if;
  if public.is_in_quiet_hours(v_a1, '2026-06-15T03:00:00Z'::timestamptz) <> true then
    raise exception 'Expected 23:00 EDT after timezone shift to be inside quiet hours';
  end if;

  -- 11. Verify keep_alive_ping works for anon
  reset role;
  set local role anon;
  select public.keep_alive_ping() into v_ping;
  if v_ping is distinct from true then
    raise exception 'Expected keep_alive_ping() to return true for anon';
  end if;

  -- 12. Verify prune_old_push_logs deletes only rows older than 14 days
  reset role;
  select public.prune_old_push_logs() into v_pruned;
  if v_pruned < 1 then
    raise exception 'Expected prune_old_push_logs() to delete at least 1 stale row, got %', v_pruned;
  end if;

  select count(*) into v_cnt from public.push_log where user_id = v_a1;
  if v_cnt <> 1 then
    raise exception 'Expected 1 recent push_log row to remain for A1 after prune, got %', v_cnt;
  end if;

  -- 13. Confirm service_role context (auth.uid() is null) can call is_in_quiet_hours
  perform set_config('request.jwt.claims', '', true);
  if public.is_in_quiet_hours(v_a1, '2026-06-15T03:00:00Z'::timestamptz) <> true then
    raise exception 'Expected service_role call to is_in_quiet_hours to succeed';
  end if;

  raise notice 'v2_8_push_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v2_8_push_test.sql
