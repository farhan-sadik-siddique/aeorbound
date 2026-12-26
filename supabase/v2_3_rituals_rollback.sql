-- ============================================================
-- ROLLBACK: supabase/v2_3_rituals.sql
-- ============================================================

begin;

do $$
begin
  alter publication supabase_realtime drop table public.goodnight_notes;
exception when undefined_object then
  null;
end $$;

drop function if exists public.goodnight_streak(uuid);
drop function if exists public.get_weekly_reflection_pair(date);
drop table if exists public.user_settings;
drop table if exists public.goodnight_notes;
drop table if exists public.weekly_reflections;
drop function if exists public.both_submitted_weekly_reflection(uuid, date);

commit;
