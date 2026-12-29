-- ============================================================
-- GENERATED FILE: supabase/apply/v3_8_living_counter_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_8_living_counter.sql
-- ============================================================
-- >>> START supabase/v3_8_living_counter.sql
-- ============================================================
-- AEORBOUND v3.8: LIVING ANNIVERSARY COUNTER
-- Adds optional exact start timestamp and IANA time zone to
-- public.couple_settings without backfilling or inventing values
-- for existing couples.
-- ============================================================

begin;

alter table public.couple_settings
  add column if not exists relationship_started_at timestamptz,
  add column if not exists time_zone text;

alter table public.couple_settings
  drop constraint if exists couple_settings_time_zone_format;

alter table public.couple_settings
  add constraint couple_settings_time_zone_format
  check (
    time_zone is null
    or (
      length(btrim(time_zone)) between 1 and 80
      and time_zone ~ '^[A-Za-z0-9_+\-/]+$'
    )
  );

-- Explicit least-privilege posture: keep anon denied and align authenticated
-- with the existing couple_settings_all RLS policy (couple_id = my_couple_id()).
revoke all on table public.couple_settings from anon;
grant select, insert, update, delete on table public.couple_settings to authenticated;

comment on column public.couple_settings.relationship_started_at is
  'Optional exact start timestamp chosen by the couple. Remains NULL unless explicitly saved.';
comment on column public.couple_settings.time_zone is
  'Optional IANA time zone (for example Asia/Dhaka) used for consistent milestone calculations.';

commit;
-- <<< END supabase/v3_8_living_counter.sql
