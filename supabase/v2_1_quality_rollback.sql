-- ============================================================
-- AEORBOUND: STAGE 2.1.2 DATA QUALITY REPORT ROLLBACK
-- File: supabase/v2_1_quality_rollback.sql
--
-- Idempotent: safe to run once or re-run.
-- ============================================================

begin;

drop function if exists public.data_quality_report(int);

commit;
