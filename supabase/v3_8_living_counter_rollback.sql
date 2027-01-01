-- ============================================================
-- AEORBOUND v3.8 ROLLBACK: LIVING ANNIVERSARY COUNTER
-- Reverses supabase/v3_8_living_counter.sql cleanly.
-- ============================================================

begin;

alter table public.couple_settings
  drop constraint if exists couple_settings_time_zone_format;

alter table public.couple_settings
  drop column if exists time_zone,
  drop column if exists relationship_started_at;

commit;
