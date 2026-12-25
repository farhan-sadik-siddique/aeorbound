-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.6.2 BUCKET LIST CRDT
-- File: supabase/v2_6_crdt_rollback.sql
-- ============================================================

begin;

revoke execute on function public.bucket_merge(jsonb) from authenticated;
drop function if exists public.bucket_merge(jsonb);

drop index if exists public.idx_bucket_items_couple_pos_key;

alter table public.bucket_items
  drop column if exists deleted_hlc,
  drop column if exists added_hlc,
  drop column if exists position_hlc,
  drop column if exists status_hlc,
  drop column if exists notes_hlc,
  drop column if exists title_hlc,
  drop column if exists position_key;

commit;
