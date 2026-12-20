-- ============================================================
-- AEORBOUND: STAGE 2.3.1 TIMELINE AND ON THIS DAY
-- File: supabase/v2_3_timeline.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.timeline_entries is couple-visible with soft delete via deleted_at.
--   - timeline_feed() is SECURITY INVOKER and relies on RLS. Locked letters,
--     letter title/body text, Private Drawer items, unrevealed answers,
--     reflections, reviews, and Repair data never appear.
--   - public.timeline_entries is added to supabase_realtime (all rows are
--     couple-visible).
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLE
-- ------------------------------------------------------------
create table if not exists public.timeline_entries (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  entry_date date not null,
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_timeline_entries_couple_date
  on public.timeline_entries (couple_id, entry_date desc)
  where deleted_at is null;

create or replace function public.timeline_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_timeline_entries_updated_at on public.timeline_entries;
create trigger trg_timeline_entries_updated_at
  before update on public.timeline_entries
  for each row execute function public.timeline_touch_updated_at();

-- ------------------------------------------------------------
-- 2. ROW-LEVEL SECURITY (soft delete only, no DELETE grant)
-- ------------------------------------------------------------
alter table public.timeline_entries enable row level security;

drop policy if exists "timeline_entries_select" on public.timeline_entries;
create policy "timeline_entries_select" on public.timeline_entries
  for select using (couple_id = public.my_couple_id());

drop policy if exists "timeline_entries_insert" on public.timeline_entries;
create policy "timeline_entries_insert" on public.timeline_entries
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

drop policy if exists "timeline_entries_update" on public.timeline_entries;
create policy "timeline_entries_update" on public.timeline_entries
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- ------------------------------------------------------------
-- 3. FUNCTION: timeline_feed(p_from, p_to) (SECURITY INVOKER)
-- ------------------------------------------------------------
create or replace function public.timeline_feed(
  p_from date,
  p_to date
)
returns table (
  kind text,
  item_date date,
  title text,
  ref_id uuid
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with my_couple as (
    select c.id, c.timezone
    from public.couples c
    where c.id = public.my_couple_id()
  ),
  combined as (
    select
      'entry'::text as kind,
      te.entry_date as item_date,
      te.title as title,
      te.id as ref_id
    from public.timeline_entries te
    join my_couple mc on mc.id = te.couple_id
    where te.deleted_at is null
      and te.entry_date between p_from and p_to

    union all

    select
      'milestone'::text as kind,
      m.milestone_date as item_date,
      m.title as title,
      m.id as ref_id
    from public.milestones m
    join my_couple mc on mc.id = m.couple_id
    where m.milestone_date between p_from and p_to

    union all

    -- Unlocked letters only: sender and unlock date metadata, never letter title or body.
    select
      'letter'::text as kind,
      sl.unlock_date as item_date,
      ('Letter from ' || coalesce(p.display_name, 'partner'))::text as title,
      sl.id as ref_id
    from public.sealed_letters sl
    join my_couple mc on mc.id = sl.couple_id
    left join public.profiles p on p.id = sl.sender_id
    where public.couple_today(sl.couple_id) >= sl.unlock_date
      and sl.unlock_date between p_from and p_to

    union all

    select
      'bucket'::text as kind,
      (bi.done_at at time zone mc.timezone)::date as item_date,
      bi.title as title,
      bi.id as ref_id
    from public.bucket_items bi
    join my_couple mc on mc.id = bi.couple_id
    where bi.deleted_at is null
      and bi.status = 'done'
      and bi.done_at is not null
      and (bi.done_at at time zone mc.timezone)::date between p_from and p_to

    union all

    select
      'promise'::text as kind,
      (cp.redeemed_at at time zone mc.timezone)::date as item_date,
      cp.title as title,
      cp.id as ref_id
    from public.coupons cp
    join my_couple mc on mc.id = cp.couple_id
    where cp.redeemed_at is not null
      and (cp.redeemed_at at time zone mc.timezone)::date between p_from and p_to

    union all

    select
      'fund'::text as kind,
      (df.updated_at at time zone mc.timezone)::date as item_date,
      df.title as title,
      df.id as ref_id
    from public.dream_funds df
    join my_couple mc on mc.id = df.couple_id
    where df.deleted_at is null
      and df.status = 'reached'
      and (df.updated_at at time zone mc.timezone)::date between p_from and p_to
  )
  select combined.kind, combined.item_date, combined.title, combined.ref_id
  from combined
  order by combined.item_date desc, combined.kind asc, combined.ref_id asc;
$$;

-- ------------------------------------------------------------
-- 4. FUNCTION: on_this_day(p_date) (SECURITY INVOKER)
-- ------------------------------------------------------------
create or replace function public.on_this_day(
  p_date date default null
)
returns table (
  kind text,
  item_date date,
  title text,
  ref_id uuid
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with ref_date as (
    select coalesce(p_date, public.couple_today(public.my_couple_id())) as target_date
  )
  select tf.kind, tf.item_date, tf.title, tf.ref_id
  from ref_date rd
  join lateral public.timeline_feed('1900-01-01'::date, (rd.target_date - 1)) tf on true
  where rd.target_date is not null
    and extract(month from tf.item_date) = extract(month from rd.target_date)
    and extract(day from tf.item_date) = extract(day from rd.target_date)
    and extract(year from tf.item_date) < extract(year from rd.target_date)
  order by tf.item_date desc, tf.kind asc, tf.ref_id asc;
$$;

-- ------------------------------------------------------------
-- 5. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.timeline_entries from public, anon, authenticated;
grant select, insert, update on table public.timeline_entries to authenticated;

revoke all on function public.timeline_touch_updated_at() from public, anon, authenticated;
revoke all on function public.timeline_feed(date, date) from public, anon, authenticated;
revoke all on function public.on_this_day(date) from public, anon, authenticated;

grant execute on function public.timeline_feed(date, date) to authenticated;
grant execute on function public.on_this_day(date) to authenticated;

-- ------------------------------------------------------------
-- 6. REALTIME PUBLICATION (all rows are couple-visible)
-- ------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.timeline_entries;
exception when duplicate_object then
  null;
end $$;

commit;
