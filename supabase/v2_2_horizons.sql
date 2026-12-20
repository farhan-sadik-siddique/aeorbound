-- ============================================================
-- AEORBOUND: STAGE 2.2.4 HORIZONS (BUCKET LIST & DREAM FUNDS)
-- File: supabase/v2_2_horizons.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Client-created UUIDs are accepted on all three tables (needed for CRDT in 2.6).
-- Soft delete via deleted_at only; no hard delete grants.
-- All three tables are fully couple-visible, so they are added to Realtime.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  position double precision not null default 0,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.dream_funds (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  target_minor bigint not null check (target_minor > 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  due_on date,
  status text not null default 'open' check (status in ('open', 'reached', 'archived')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.dream_contributions (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.dream_funds(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  amount_minor bigint not null check (amount_minor <> 0),
  contributed_by uuid not null references public.profiles(id) on delete cascade,
  contributed_on date not null,
  note text check (note is null or char_length(note) <= 140),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_bucket_items_couple_pos
  on public.bucket_items (couple_id, position asc)
  where deleted_at is null;
create index if not exists idx_dream_funds_couple_created
  on public.dream_funds (couple_id, created_at desc)
  where deleted_at is null;
create index if not exists idx_dream_contributions_fund_date
  on public.dream_contributions (fund_id, contributed_on desc)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 2. TRIGGERS (updated_at + cross-couple fund guard)
-- ------------------------------------------------------------
create or replace function public.horizons_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_bucket_items_updated_at on public.bucket_items;
create trigger trg_bucket_items_updated_at
  before update on public.bucket_items
  for each row execute function public.horizons_touch_updated_at();

drop trigger if exists trg_dream_funds_updated_at on public.dream_funds;
create trigger trg_dream_funds_updated_at
  before update on public.dream_funds
  for each row execute function public.horizons_touch_updated_at();

create or replace function public.horizons_check_contribution_couple()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_fund_couple uuid;
begin
  select f.couple_id
    into v_fund_couple
  from public.dream_funds f
  where f.id = new.fund_id;

  if v_fund_couple is null or v_fund_couple <> new.couple_id then
    raise exception 'Contribution couple_id must match the target fund';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_dream_contributions_couple on public.dream_contributions;
create trigger trg_dream_contributions_couple
  before insert or update of fund_id, couple_id on public.dream_contributions
  for each row execute function public.horizons_check_contribution_couple();

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY (couple-visible, soft delete only)
-- ------------------------------------------------------------
alter table public.bucket_items enable row level security;
alter table public.dream_funds enable row level security;
alter table public.dream_contributions enable row level security;

drop policy if exists "bucket_items_select" on public.bucket_items;
create policy "bucket_items_select" on public.bucket_items
  for select using (couple_id = public.my_couple_id());

drop policy if exists "bucket_items_insert" on public.bucket_items;
create policy "bucket_items_insert" on public.bucket_items
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

drop policy if exists "bucket_items_update" on public.bucket_items;
create policy "bucket_items_update" on public.bucket_items
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

drop policy if exists "dream_funds_select" on public.dream_funds;
create policy "dream_funds_select" on public.dream_funds
  for select using (couple_id = public.my_couple_id());

drop policy if exists "dream_funds_insert" on public.dream_funds;
create policy "dream_funds_insert" on public.dream_funds
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

drop policy if exists "dream_funds_update" on public.dream_funds;
create policy "dream_funds_update" on public.dream_funds
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

drop policy if exists "dream_contributions_select" on public.dream_contributions;
create policy "dream_contributions_select" on public.dream_contributions
  for select using (couple_id = public.my_couple_id());

drop policy if exists "dream_contributions_insert" on public.dream_contributions;
create policy "dream_contributions_insert" on public.dream_contributions
  for insert with check (
    couple_id = public.my_couple_id()
    and contributed_by = auth.uid()
    and exists (
      select 1
      from public.dream_funds f
      where f.id = dream_contributions.fund_id
        and f.couple_id = public.my_couple_id()
    )
  );

drop policy if exists "dream_contributions_update" on public.dream_contributions;
create policy "dream_contributions_update" on public.dream_contributions
  for update
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- ------------------------------------------------------------
-- 4. EXPLICIT GRANTS (no delete grants: soft delete via deleted_at)
-- ------------------------------------------------------------
revoke all on table public.bucket_items from public, anon, authenticated;
revoke all on table public.dream_funds from public, anon, authenticated;
revoke all on table public.dream_contributions from public, anon, authenticated;

grant select, insert, update on table public.bucket_items to authenticated;
grant select, insert, update on table public.dream_funds to authenticated;
grant select, insert, update on table public.dream_contributions to authenticated;

revoke all on function public.horizons_touch_updated_at() from public, anon, authenticated;
revoke all on function public.horizons_check_contribution_couple() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 5. REALTIME PUBLICATION (all rows are couple-visible)
-- ------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'bucket_items',
    'dream_funds',
    'dream_contributions'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

commit;
