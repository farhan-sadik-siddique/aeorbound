-- ============================================================
-- AEORBOUND: ROLLBACK FOR v3.4 WATCH TOGETHER REALTIME POLICIES
-- File: supabase/v3_10_watch_together_rollback.sql
--
-- Reverts guarded realtime.messages policies for watch-*.
-- ============================================================

begin;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "watch_realtime_select" on realtime.messages';
    execute 'drop policy if exists "watch_realtime_insert" on realtime.messages';
  end if;
end $$;

commit;
