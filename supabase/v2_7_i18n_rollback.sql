-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.7 I18N & GUIDE BOOKMARKS
-- File: supabase/v2_7_i18n_rollback.sql
--
-- Reverses supabase/v2_7_i18n.sql cleanly.
-- ============================================================

begin;

drop table if exists public.guide_bookmarks;

alter table public.profiles
  drop constraint if exists profiles_language_check;

alter table public.profiles
  drop column if exists bengali_digits,
  drop column if exists language;

commit;
