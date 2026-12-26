-- ============================================================
-- ROLLBACK: supabase/v2_2_accord.sql
-- ============================================================

begin;

drop function if exists public.close_accord_session(uuid, uuid);
drop function if exists public.accord_results(uuid);
drop trigger if exists trg_accord_items_normalize on public.accord_items;
drop function if exists public.accord_normalize_item_label();

alter table if exists public.accord_sessions
  drop constraint if exists accord_sessions_chosen_item_fk;

drop table if exists public.accord_votes;
drop table if exists public.accord_items;
drop table if exists public.accord_sessions;

commit;
