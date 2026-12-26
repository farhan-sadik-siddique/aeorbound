-- ============================================================
-- ROLLBACK: supabase/v2_3_reviews.sql
-- ============================================================

begin;

drop function if exists public.retire_agreement(uuid);
drop function if exists public.confirm_agreement(uuid);
drop function if exists public.create_agreement(text, text, date, uuid);
drop function if exists public.get_monthly_review_pair(date);

drop table if exists public.agreement_confirmations;
drop table if exists public.agreements;
drop table if exists public.monthly_reviews;
drop function if exists public.both_submitted_monthly_review(uuid, date);

commit;
