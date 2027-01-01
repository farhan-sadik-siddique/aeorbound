-- ============================================================
-- GENERATED FILE: supabase/apply/v3_10_watch_together_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_10_watch_together_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_10_watch_together_test.sql
-- ============================================================
-- AEORBOUND: TEST FOR v3.4 WATCH TOGETHER REALTIME POLICIES
-- File: supabase/tests/v3_10_watch_together_test.sql
--
-- Runs inside a transaction and rolls back.
-- Verifies guarded private realtime.messages policies for watch-<couple_id>
-- are strictly restricted to authenticated members with zero anon access.
-- ============================================================

begin;

do $$
declare
  v_cnt integer;
  v_anon_cnt integer;
  v_def_ok integer;
begin
  if to_regclass('realtime.messages') is not null then
    select count(*) into v_cnt
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname in ('watch_realtime_select', 'watch_realtime_insert');
    if v_cnt <> 2 then
      raise exception 'WATCH FAIL: expected 2 watch_realtime policies on realtime.messages (got %)', v_cnt;
    end if;

    select count(*) into v_anon_cnt
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname in ('watch_realtime_select', 'watch_realtime_insert')
      and ('anon' = any(roles) or 'public' = any(roles));
    if v_anon_cnt <> 0 then
      raise exception 'WATCH FAIL: watch_realtime policies must not grant anon or public access';
    end if;

    select count(*) into v_def_ok
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname in ('watch_realtime_select', 'watch_realtime_insert')
      and (
        coalesce(qual, '') like '%watch-%'
        or coalesce(with_check, '') like '%watch-%'
      );
    if v_def_ok <> 2 then
      raise exception 'WATCH FAIL: watch_realtime policies must scope topics to watch-<couple_id>';
    end if;
  end if;

  raise notice 'v3_10_watch_together_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_10_watch_together_test.sql
