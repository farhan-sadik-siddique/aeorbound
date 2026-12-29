begin;

revoke select on table public.couple_members from service_role;
revoke select on table public.notification_preferences from service_role;
revoke select, insert, update, delete on table public.push_subscriptions from service_role;
revoke select, insert, delete on table public.push_log from service_role;
revoke execute on function public.is_in_quiet_hours(uuid, timestamptz) from service_role;

commit;
