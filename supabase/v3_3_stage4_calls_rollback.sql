-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 4 (v3.3) CALLS
-- File: supabase/v3_3_stage4_calls_rollback.sql
--
-- Reverts public.calls, its triggers, and the guarded
-- realtime.messages private Broadcast policies for calls-*.
-- ============================================================

begin;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "calls_broadcast_select" on realtime.messages';
    execute 'drop policy if exists "calls_broadcast_insert" on realtime.messages';
  end if;
end $$;

drop table if exists public.calls;

drop function if exists public.calls_before_insert();
drop function if exists public.calls_before_update();

commit;
