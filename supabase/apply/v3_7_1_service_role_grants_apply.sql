-- ============================================================
-- GENERATED FILE: supabase/apply/v3_7_1_service_role_grants_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_7_1_service_role_grants.sql
-- ============================================================
-- >>> START supabase/v3_7_1_service_role_grants.sql
begin;

grant select on table public.couple_members to service_role;
grant select on table public.notification_preferences to service_role;
grant select, insert, update, delete on table public.push_subscriptions to service_role;
grant select, insert, delete on table public.push_log to service_role;
grant execute on function public.is_in_quiet_hours(uuid, timestamptz) to service_role;
grant execute on function public.prune_old_push_logs() to service_role;

commit;
-- <<< END supabase/v3_7_1_service_role_grants.sql
