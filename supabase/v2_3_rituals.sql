-- ============================================================
-- AEORBOUND: STAGE 2.3.2 WEEKLY REFLECTIONS AND GOODNIGHT RITUALS
-- File: supabase/v2_3_rituals.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.weekly_reflections is STRICTLY owner-only on direct select.
--     Partner text is returned only by get_weekly_reflection_pair() after both
--     partners submit, and both rows become locked to edits once both submit.
--     NOT in supabase_realtime.
--   - public.goodnight_notes is couple-visible at once and added to
--     supabase_realtime.
--   - public.user_settings is owner-only. NOT in supabase_realtime.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.weekly_reflections (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  went_well text not null check (char_length(went_well) <= 600),
  was_hard text not null check (char_length(was_hard) <= 600),
  intention text not null check (char_length(intention) <= 300),
  submitted_at timestamptz not null default now(),
  constraint weekly_reflections_unique unique (user_id, week_start)
);

create index if not exists idx_weekly_reflections_couple_week
  on public.weekly_reflections (couple_id, week_start desc);

create table if not exists public.goodnight_notes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  night_date date not null,
  note text check (note is null or char_length(note) <= 140),
  created_at timestamptz not null default now(),
  constraint goodnight_notes_unique unique (user_id, night_date)
);

create index if not exists idx_goodnight_notes_couple_date
  on public.goodnight_notes (couple_id, night_date desc);

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  hide_streaks boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2. HELPER: both_submitted_weekly_reflection (avoids RLS recursion)
-- ------------------------------------------------------------
create or replace function public.both_submitted_weekly_reflection(
  p_couple uuid,
  p_week_start date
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
        select count(distinct wr.user_id)
        from public.weekly_reflections wr
        where wr.couple_id = p_couple
          and wr.week_start = p_week_start
      ) >= 2
    else false
  end;
$$;

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.weekly_reflections enable row level security;
alter table public.goodnight_notes enable row level security;
alter table public.user_settings enable row level security;

-- Weekly reflections: direct select is strictly owner-only.
-- Edits are allowed only while the partner has not submitted yet.
drop policy if exists "weekly_reflections_select_own" on public.weekly_reflections;
create policy "weekly_reflections_select_own" on public.weekly_reflections
  for select using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "weekly_reflections_insert_own" on public.weekly_reflections;
create policy "weekly_reflections_insert_own" on public.weekly_reflections
  for insert with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_weekly_reflection(couple_id, week_start)
  );

drop policy if exists "weekly_reflections_update_unlocked" on public.weekly_reflections;
create policy "weekly_reflections_update_unlocked" on public.weekly_reflections
  for update
  using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_weekly_reflection(couple_id, week_start)
  )
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
    and not public.both_submitted_weekly_reflection(couple_id, week_start)
  );

-- Goodnight notes: visible to both partners at once.
drop policy if exists "goodnight_notes_select" on public.goodnight_notes;
create policy "goodnight_notes_select" on public.goodnight_notes
  for select using (couple_id = public.my_couple_id());

drop policy if exists "goodnight_notes_insert_own" on public.goodnight_notes;
create policy "goodnight_notes_insert_own" on public.goodnight_notes
  for insert with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "goodnight_notes_update_own" on public.goodnight_notes;
create policy "goodnight_notes_update_own" on public.goodnight_notes
  for update
  using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  )
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

-- User settings: strictly owner-only.
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own" on public.user_settings
  for select using (user_id = auth.uid());

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own" on public.user_settings
  for insert with check (user_id = auth.uid());

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own" on public.user_settings
  for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ------------------------------------------------------------
-- 4. RPC: get_weekly_reflection_pair(p_week_start)
--    Returns partner reflection ONLY after both partners submit.
-- ------------------------------------------------------------
create or replace function public.get_weekly_reflection_pair(p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_mine public.weekly_reflections;
  v_partner public.weekly_reflections;
  v_partner_submitted boolean := false;
  v_both boolean := false;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if extract(isodow from p_week_start) <> 1 then
    raise exception 'week_start must be a Monday';
  end if;

  select * into v_mine
  from public.weekly_reflections wr
  where wr.couple_id = v_couple
    and wr.user_id = v_uid
    and wr.week_start = p_week_start;

  select * into v_partner
  from public.weekly_reflections wr
  where wr.couple_id = v_couple
    and wr.user_id <> v_uid
    and wr.week_start = p_week_start
  limit 1;

  v_partner_submitted := (v_partner.id is not null);
  v_both := (v_mine.id is not null and v_partner_submitted);

  return jsonb_build_object(
    'week_start', p_week_start,
    'both_submitted', v_both,
    'partner_submitted', v_partner_submitted,
    'my_reflection', case
      when v_mine.id is null then null
      else to_jsonb(v_mine)
    end,
    'partner_reflection', case
      when v_both then to_jsonb(v_partner)
      else null
    end
  );
end;
$$;

-- ------------------------------------------------------------
-- 5. RPC: goodnight_streak(p_couple)
--    Counts consecutive nights where both partners posted.
-- ------------------------------------------------------------
create or replace function public.goodnight_streak(p_couple uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_couple uuid := public.my_couple_id();
  v_today date;
  v_current int := 0;
  v_best int := 0;
  v_run int := 0;
  v_prev date := null;
  v_check date;
  v_rec record;
begin
  if v_couple is null or p_couple is null or p_couple <> v_couple then
    raise exception 'Couple not found for caller';
  end if;

  v_today := public.couple_today(v_couple);

  -- Compute best consecutive run across all dates with both partners.
  for v_rec in
    select gn.night_date
    from public.goodnight_notes gn
    where gn.couple_id = v_couple
    group by gn.night_date
    having count(distinct gn.user_id) >= 2
    order by gn.night_date asc
  loop
    if v_prev is not null and v_rec.night_date = v_prev + 1 then
      v_run := v_run + 1;
    else
      v_run := 1;
    end if;
    if v_run > v_best then
      v_best := v_run;
    end if;
    v_prev := v_rec.night_date;
  end loop;

  -- Compute current run anchored at today, or yesterday if tonight is still open.
  if exists (
    select 1
    from public.goodnight_notes gn
    where gn.couple_id = v_couple
      and gn.night_date = v_today
    group by gn.night_date
    having count(distinct gn.user_id) >= 2
  ) then
    v_check := v_today;
  else
    v_check := v_today - 1;
  end if;

  while exists (
    select 1
    from public.goodnight_notes gn
    where gn.couple_id = v_couple
      and gn.night_date = v_check
    group by gn.night_date
    having count(distinct gn.user_id) >= 2
  ) loop
    v_current := v_current + 1;
    v_check := v_check - 1;
  end loop;

  return jsonb_build_object(
    'current_run', v_current,
    'best_run', v_best,
    'today_date', v_today
  );
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.weekly_reflections from public, anon, authenticated;
revoke all on table public.goodnight_notes from public, anon, authenticated;
revoke all on table public.user_settings from public, anon, authenticated;

grant select, insert, update on table public.weekly_reflections to authenticated;
grant select, insert, update on table public.goodnight_notes to authenticated;
grant select, insert, update on table public.user_settings to authenticated;

revoke all on function public.both_submitted_weekly_reflection(uuid, date) from public, anon, authenticated;
revoke all on function public.get_weekly_reflection_pair(date) from public, anon, authenticated;
revoke all on function public.goodnight_streak(uuid) from public, anon, authenticated;

grant execute on function public.both_submitted_weekly_reflection(uuid, date) to authenticated;
grant execute on function public.get_weekly_reflection_pair(date) to authenticated;
grant execute on function public.goodnight_streak(uuid) to authenticated;

-- ------------------------------------------------------------
-- 7. REALTIME PUBLICATION (goodnight_notes ONLY)
-- ------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.goodnight_notes;
exception when duplicate_object then
  null;
end $$;

commit;
