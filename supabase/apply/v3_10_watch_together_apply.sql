-- ============================================================
-- GENERATED FILE: supabase/apply/v3_10_watch_together_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_10_watch_together.sql
-- ============================================================
-- >>> START supabase/v3_10_watch_together.sql
-- ============================================================
-- AEORBOUND: v3.4 WATCH TOGETHER REALTIME POLICIES
-- File: supabase/v3_10_watch_together.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Authorizes couple-scoped private Realtime Broadcast and Presence
-- messages on topic watch-<couple_id> for authenticated members only.
-- Zero anon privileges and zero new tables.
-- ============================================================

begin;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "watch_realtime_select" on realtime.messages';
    execute $policy$
      create policy "watch_realtime_select" on realtime.messages
        for select to authenticated
        using (
          extension in ('broadcast', 'presence')
          and public.my_couple_id() is not null
          and realtime.topic() = ('watch-' || public.my_couple_id()::text)
        )
    $policy$;

    execute 'drop policy if exists "watch_realtime_insert" on realtime.messages';
    execute $policy$
      create policy "watch_realtime_insert" on realtime.messages
        for insert to authenticated
        with check (
          extension in ('broadcast', 'presence')
          and public.my_couple_id() is not null
          and realtime.topic() = ('watch-' || public.my_couple_id()::text)
        )
    $policy$;
  end if;
end $$;

commit;
-- <<< END supabase/v3_10_watch_together.sql
