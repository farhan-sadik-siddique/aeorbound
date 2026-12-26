-- ============================================================
-- ROLLBACK: supabase/v2_3_timeline.sql
-- ============================================================

begin;

do $$
begin
  alter publication supabase_realtime drop table public.timeline_entries;
exception when undefined_object then
  null;
end $$;

drop function if exists public.on_this_day(date);
drop function if exists public.timeline_feed(date, date);
drop trigger if exists trg_timeline_entries_updated_at on public.timeline_entries;
drop function if exists public.timeline_touch_updated_at();
drop table if exists public.timeline_entries;

commit;
