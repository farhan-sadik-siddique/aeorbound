-- ============================================================
-- ROLLBACK: supabase/v2_3_repair.sql
-- ============================================================

begin;

drop function if exists public.get_repair_thread_state(uuid);
drop function if exists public.abandon_repair_thread(uuid);
drop function if exists public.record_repair_outcome(uuid, text);
drop function if exists public.confirm_repair_step(uuid);
drop function if exists public.propose_repair_step(uuid, text, date);
drop function if exists public.submit_repair_entry(uuid, text, text);
drop function if exists public.start_repair_thread(int);

drop table if exists public.repair_confirmations;
drop table if exists public.repair_entries;
drop table if exists public.repair_threads;

commit;
