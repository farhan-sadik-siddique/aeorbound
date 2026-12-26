-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.8 THEME & WEB PUSH SCHEMA
-- File: supabase/v2_8_push_rollback.sql
-- ============================================================

begin;

drop function if exists public.keep_alive_ping();
drop function if exists public.is_in_quiet_hours(uuid, timestamptz);
drop function if exists public.prune_old_push_logs();

drop table if exists public.push_log;
drop table if exists public.notification_preferences;
drop table if exists public.push_subscriptions;

alter table public.profiles
  drop constraint if exists profiles_theme_check;

alter table public.profiles
  drop column if exists paper_grain;

alter table public.profiles
  drop column if exists theme;

commit;
