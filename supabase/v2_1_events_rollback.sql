-- ============================================================
-- AEORBOUND: STAGE 2.1.1 EVENT LOG AND MODEL CONSENT ROLLBACK
-- File: supabase/v2_1_events_rollback.sql
--
-- Drops Stage 2.1.1 functions and tables. WARNING: rolling back
-- deletes recorded events and model consent preferences.
-- Idempotent: safe to run once or re-run.
-- ============================================================

begin;

drop function if exists public.has_model_consent(uuid, text);
drop function if exists public.set_model_consent(text, boolean);
drop function if exists public.record_event(text, smallint, jsonb, uuid, timestamptz);

drop table if exists public.model_consent;
drop table if exists public.events;
drop table if exists public.event_types;

commit;
