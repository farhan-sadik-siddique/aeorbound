-- ============================================================
-- AEORBOUND: STAGE 2.3.5 MONTHLY REVIEW AND AGREEMENTS
-- File: supabase/v2_3_reviews.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.monthly_reviews uses the same reveal-together rule as
--     weekly_reflections: direct select is strictly owner-only; partner fields
--     are returned only via get_monthly_review_pair() after both submit; both
--     rows lock once both submit. NOT in supabase_realtime.
--   - public.agreements is active only after both partners confirm.
--     All agreement mutations run through SECURITY DEFINER RPCs.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.monthly_reviews (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  went_well text not null check (char_length(went_well) <= 600),
  was_hard text not null check (char_length(was_hard) <= 600),
  intention text not null check (char_length(intention) <= 300),
  submitted_at timestamptz not null default now(),
  constraint monthly_reviews_unique unique (user_id, month)
);

create index if not exists idx_monthly_reviews_couple_month
  on public.monthly_reviews (couple_id, month desc);

create table if not exists public.agreements (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null check (char_length(trim(body)) between 1 and 800),
  agreed_on date,
  review_on date not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'reviewed', 'retired')),
  supersedes_id uuid references public.agreements(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_agreements_couple_status
  on public.agreements (couple_id, status, review_on asc);

create table if not exists public.agreement_confirmations (
  agreement_id uuid not null references public.agreements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (agreement_id, user_id)
);

-- ------------------------------------------------------------
-- 2. HELPER: both_submitted_monthly_review
-- ------------------------------------------------------------
create or replace function public.both_submitted_monthly_review(
  p_couple uuid,
  p_month date
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_couple is not null and p_couple = public.my_couple_id() then
      (
        select count(distinct mr.user_id)
        from public.monthly_reviews mr
        where mr.couple_id = p_couple
          and mr.month = p_month
      ) >= 2
    else false
  end;
$$;

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.monthly_reviews enable row level security;
alter table public.agreements enable row level security;
alter table public.agreement_confirmations enable row level security;

drop policy if exists "monthly_reviews_select_own" on public.monthly_reviews;
create policy "monthly_reviews_select_own" on public.monthly_reviews
  for select using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "monthly_reviews_insert_own" on public.monthly_reviews;
create policy "monthly_reviews_insert_own" on public.monthly_reviews
  for insert with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_monthly_review(couple_id, month)
  );

drop policy if exists "monthly_reviews_update_unlocked" on public.monthly_reviews;
create policy "monthly_reviews_update_unlocked" on public.monthly_reviews
  for update
  using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_monthly_review(couple_id, month)
  )
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_monthly_review(couple_id, month)
  );

drop policy if exists "agreements_select" on public.agreements;
create policy "agreements_select" on public.agreements
  for select using (couple_id = public.my_couple_id());

drop policy if exists "agreement_confirmations_select" on public.agreement_confirmations;
create policy "agreement_confirmations_select" on public.agreement_confirmations
  for select using (
    exists (
      select 1
      from public.agreements a
      where a.id = agreement_confirmations.agreement_id
        and a.couple_id = public.my_couple_id()
    )
  );

-- ------------------------------------------------------------
-- 4. RPC: get_monthly_review_pair(p_month)
-- ------------------------------------------------------------
create or replace function public.get_monthly_review_pair(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_mine public.monthly_reviews;
  v_partner public.monthly_reviews;
  v_partner_submitted boolean := false;
  v_both boolean := false;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if extract(day from p_month) <> 1 then
    raise exception 'month must be the first day of the month';
  end if;

  select * into v_mine
  from public.monthly_reviews mr
  where mr.couple_id = v_couple
    and mr.user_id = v_uid
    and mr.month = p_month;

  select * into v_partner
  from public.monthly_reviews mr
  where mr.couple_id = v_couple
    and mr.user_id <> v_uid
    and mr.month = p_month
  limit 1;

  v_partner_submitted := (v_partner.id is not null);
  v_both := (v_mine.id is not null and v_partner_submitted);

  return jsonb_build_object(
    'month', p_month,
    'both_submitted', v_both,
    'partner_submitted', v_partner_submitted,
    'my_review', case when v_mine.id is null then null else to_jsonb(v_mine) end,
    'partner_review', case when v_both then to_jsonb(v_partner) else null end
  );
end;
$$;

-- ------------------------------------------------------------
-- 5. AGREEMENT RPCs (active only after both confirm)
-- ------------------------------------------------------------
create or replace function public.create_agreement(
  p_title text,
  p_body text,
  p_review_on date,
  p_supersedes_id uuid default null
)
returns public.agreements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_title text := trim(coalesce(p_title, ''));
  v_body text := trim(coalesce(p_body, ''));
  v_row public.agreements;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if char_length(v_title) < 1 or char_length(v_title) > 120 then
    raise exception 'title must be between 1 and 120 characters';
  end if;

  if char_length(v_body) < 1 or char_length(v_body) > 800 then
    raise exception 'body must be between 1 and 800 characters';
  end if;

  if p_review_on is null then
    raise exception 'review_on is required';
  end if;

  if p_supersedes_id is not null then
    if not exists (
      select 1 from public.agreements a
      where a.id = p_supersedes_id
        and a.couple_id = v_couple
    ) then
      raise exception 'Superseded agreement not found for this couple';
    end if;
  end if;

  insert into public.agreements (
    couple_id,
    title,
    body,
    review_on,
    status,
    supersedes_id,
    created_by
  ) values (
    v_couple,
    v_title,
    v_body,
    p_review_on,
    'draft',
    p_supersedes_id,
    v_uid
  )
  returning * into v_row;

  insert into public.agreement_confirmations (agreement_id, user_id)
  values (v_row.id, v_uid);

  return v_row;
end;
$$;

create or replace function public.confirm_agreement(p_agreement uuid)
returns public.agreements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_row public.agreements;
  v_count int := 0;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_row
  from public.agreements a
  where a.id = p_agreement
  for update;

  if v_row.id is null or v_row.couple_id <> v_couple then
    raise exception 'Agreement not found for this couple';
  end if;

  if v_row.status <> 'draft' then
    raise exception 'Agreement is no longer waiting for confirmation';
  end if;

  insert into public.agreement_confirmations (agreement_id, user_id)
  values (p_agreement, v_uid)
  on conflict (agreement_id, user_id) do nothing;

  select count(distinct ac.user_id) into v_count
  from public.agreement_confirmations ac
  join public.couple_members cm
    on cm.user_id = ac.user_id
   and cm.couple_id = v_couple
  where ac.agreement_id = p_agreement;

  if v_count >= 2 then
    update public.agreements
    set
      status = 'active',
      agreed_on = public.couple_today(v_couple),
      updated_at = now()
    where id = p_agreement
    returning * into v_row;

    if v_row.supersedes_id is not null then
      update public.agreements
      set status = 'reviewed', updated_at = now()
      where id = v_row.supersedes_id
        and couple_id = v_couple;
    end if;
  end if;

  return v_row;
end;
$$;

create or replace function public.retire_agreement(p_agreement uuid)
returns public.agreements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_row public.agreements;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_row
  from public.agreements a
  where a.id = p_agreement
  for update;

  if v_row.id is null or v_row.couple_id <> v_couple then
    raise exception 'Agreement not found for this couple';
  end if;

  update public.agreements
  set status = 'retired', updated_at = now()
  where id = p_agreement
  returning * into v_row;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.monthly_reviews from public, anon, authenticated;
revoke all on table public.agreements from public, anon, authenticated;
revoke all on table public.agreement_confirmations from public, anon, authenticated;

grant select, insert, update on table public.monthly_reviews to authenticated;
grant select on table public.agreements to authenticated;
grant select on table public.agreement_confirmations to authenticated;

revoke all on function public.both_submitted_monthly_review(uuid, date) from public, anon, authenticated;
revoke all on function public.get_monthly_review_pair(date) from public, anon, authenticated;
revoke all on function public.create_agreement(text, text, date, uuid) from public, anon, authenticated;
revoke all on function public.confirm_agreement(uuid) from public, anon, authenticated;
revoke all on function public.retire_agreement(uuid) from public, anon, authenticated;

grant execute on function public.both_submitted_monthly_review(uuid, date) to authenticated;
grant execute on function public.get_monthly_review_pair(date) to authenticated;
grant execute on function public.create_agreement(text, text, date, uuid) to authenticated;
grant execute on function public.confirm_agreement(uuid) to authenticated;
grant execute on function public.retire_agreement(uuid) to authenticated;

commit;
