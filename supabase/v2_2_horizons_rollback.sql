-- ============================================================
-- ROLLBACK: supabase/v2_2_horizons.sql
-- ============================================================

begin;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'dream_contributions',
    'dream_funds',
    'bucket_items'
  ] loop
    begin
      execute format('alter publication supabase_realtime drop table public.%I', tbl);
    exception when undefined_object then
      null;
    end;
  end loop;
end $$;

drop trigger if exists trg_dream_contributions_couple on public.dream_contributions;
drop trigger if exists trg_dream_funds_updated_at on public.dream_funds;
drop trigger if exists trg_bucket_items_updated_at on public.bucket_items;
drop function if exists public.horizons_check_contribution_couple();
drop function if exists public.horizons_touch_updated_at();

drop table if exists public.dream_contributions;
drop table if exists public.dream_funds;
drop table if exists public.bucket_items;

commit;
