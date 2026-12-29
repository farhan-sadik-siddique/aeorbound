-- ============================================================
-- GENERATED FILE: supabase/apply/v3_7_1_service_role_grants_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_7_1_service_role_grants_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_7_1_service_role_grants_test.sql
begin;

do $$
begin
  if not has_table_privilege('service_role', 'public.couple_members', 'SELECT') then
    raise exception 'FAIL: service_role lacks SELECT on public.couple_members';
  end if;

  if not has_table_privilege('service_role', 'public.notification_preferences', 'SELECT') then
    raise exception 'FAIL: service_role lacks SELECT on public.notification_preferences';
  end if;

  if not (
    has_table_privilege('service_role', 'public.push_subscriptions', 'SELECT')
    and has_table_privilege('service_role', 'public.push_subscriptions', 'INSERT')
    and has_table_privilege('service_role', 'public.push_subscriptions', 'UPDATE')
    and has_table_privilege('service_role', 'public.push_subscriptions', 'DELETE')
  ) then
    raise exception 'FAIL: service_role lacks CRUD privileges on public.push_subscriptions';
  end if;

  if not (
    has_table_privilege('service_role', 'public.push_log', 'SELECT')
    and has_table_privilege('service_role', 'public.push_log', 'INSERT')
    and has_table_privilege('service_role', 'public.push_log', 'DELETE')
  ) then
    raise exception 'FAIL: service_role lacks SELECT/INSERT/DELETE on public.push_log';
  end if;

  if not has_function_privilege('service_role', 'public.is_in_quiet_hours(uuid, timestamptz)', 'EXECUTE') then
    raise exception 'FAIL: service_role lacks EXECUTE on public.is_in_quiet_hours(uuid, timestamptz)';
  end if;

  if not has_function_privilege('service_role', 'public.prune_old_push_logs()', 'EXECUTE') then
    raise exception 'FAIL: service_role lacks EXECUTE on public.prune_old_push_logs()';
  end if;

  if has_table_privilege('anon', 'public.couple_members', 'SELECT')
    or has_table_privilege('anon', 'public.notification_preferences', 'SELECT')
    or has_table_privilege('anon', 'public.push_subscriptions', 'SELECT')
    or has_table_privilege('anon', 'public.push_log', 'SELECT') then
    raise exception 'FAIL: anon unexpectedly gained table privileges';
  end if;
end
$$;

rollback;
-- <<< END supabase/tests/v3_7_1_service_role_grants_test.sql
