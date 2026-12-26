-- ============================================================
-- GENERATED FILE: supabase/apply/v2_3_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (4):
--   - supabase/v2_3_timeline.sql
--   - supabase/v2_3_rituals.sql
--   - supabase/v2_3_repair.sql
--   - supabase/v2_3_reviews.sql
-- ============================================================
-- >>> START supabase/v2_3_timeline.sql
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
-- <<< END supabase/v2_3_timeline.sql

-- >>> START supabase/v2_3_rituals.sql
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
-- <<< END supabase/v2_3_rituals.sql

-- >>> START supabase/v2_3_repair.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.4 REPAIR
-- File: supabase/v2_3_repair.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy and safety rules:
--   - NEVER in events, shared exports, search indexes, or any model.
--   - NONE of these tables are in supabase_realtime.
--   - No direct client insert, update, or delete grants. Every state transition
--     is enforced inside SECURITY DEFINER RPCs.
--   - One open thread per couple.
--   - Entries can be submitted only after cooling_until.
--   - Each author can read only their own entry until both submit.
--   - Next step can be proposed only after reveal and requires both confirmations.
--   - revisit_on must be 1 to 30 days after agreement (in couple timezone).
--   - Either partner can abandon an open thread at any time with no explanation.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.repair_threads (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  started_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'cooling_off' check (
    status in ('cooling_off', 'writing', 'revealed', 'agreed', 'closed', 'abandoned')
  ),
  cooling_until timestamptz not null,
  agreed_step text check (agreed_step is null or char_length(trim(agreed_step)) between 1 and 300),
  proposed_by uuid references public.profiles(id) on delete set null,
  revisit_on date,
  outcome text check (outcome is null or outcome in ('worked', 'partly', 'not_yet')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_repair_one_open_per_couple
  on public.repair_threads (couple_id)
  where status in ('cooling_off', 'writing', 'revealed', 'agreed');

create index if not exists idx_repair_threads_couple_created
  on public.repair_threads (couple_id, created_at desc);

create table if not exists public.repair_entries (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.repair_threads(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  what_happened text not null check (char_length(trim(what_happened)) between 1 and 1500),
  what_needed text not null check (char_length(trim(what_needed)) between 1 and 1000),
  submitted_at timestamptz not null default now(),
  constraint repair_entries_unique unique (thread_id, author_id)
);

create table if not exists public.repair_confirmations (
  thread_id uuid not null references public.repair_threads(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

-- ------------------------------------------------------------
-- 2. ROW-LEVEL SECURITY (read-only; mutations strictly via RPC)
-- ------------------------------------------------------------
alter table public.repair_threads enable row level security;
alter table public.repair_entries enable row level security;
alter table public.repair_confirmations enable row level security;

drop policy if exists "repair_threads_select" on public.repair_threads;
create policy "repair_threads_select" on public.repair_threads
  for select using (couple_id = public.my_couple_id());

-- Direct select on repair_entries is strictly author-only.
-- Partner entry is read ONLY through get_repair_thread_state() after both submit.
drop policy if exists "repair_entries_select_own" on public.repair_entries;
create policy "repair_entries_select_own" on public.repair_entries
  for select using (
    author_id = auth.uid()
    and exists (
      select 1
      from public.repair_threads rt
      where rt.id = repair_entries.thread_id
        and rt.couple_id = public.my_couple_id()
    )
  );

drop policy if exists "repair_confirmations_select" on public.repair_confirmations;
create policy "repair_confirmations_select" on public.repair_confirmations
  for select using (
    exists (
      select 1
      from public.repair_threads rt
      where rt.id = repair_confirmations.thread_id
        and rt.couple_id = public.my_couple_id()
    )
  );

-- ------------------------------------------------------------
-- 3. RPCs (SECURITY DEFINER, strict state machine)
-- ------------------------------------------------------------
create or replace function public.start_repair_thread(p_cooling_hours int)
returns public.repair_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if p_cooling_hours not in (1, 6, 24) then
    raise exception 'Cooling-off period must be 1, 6, or 24 hours';
  end if;

  if exists (
    select 1
    from public.repair_threads rt
    where rt.couple_id = v_couple
      and rt.status in ('cooling_off', 'writing', 'revealed', 'agreed')
  ) then
    raise exception 'A repair thread is already open for this couple';
  end if;

  insert into public.repair_threads (
    couple_id,
    started_by,
    status,
    cooling_until
  ) values (
    v_couple,
    v_uid,
    'cooling_off',
    now() + make_interval(hours => p_cooling_hours)
  )
  returning * into v_thread;

  return v_thread;
end;
$$;

create or replace function public.submit_repair_entry(
  p_thread uuid,
  p_what_happened text,
  p_what_needed text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
  v_happened text := trim(coalesce(p_what_happened, ''));
  v_needed text := trim(coalesce(p_what_needed, ''));
  v_entry_count int := 0;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread
  for update;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  if v_thread.status not in ('cooling_off', 'writing') then
    raise exception 'Entries cannot be submitted in status %', v_thread.status;
  end if;

  if now() < v_thread.cooling_until then
    raise exception 'Cooling-off period has not ended yet';
  end if;

  if char_length(v_happened) < 1 or char_length(v_happened) > 1500 then
    raise exception 'what_happened must be between 1 and 1500 characters';
  end if;

  if char_length(v_needed) < 1 or char_length(v_needed) > 1000 then
    raise exception 'what_needed must be between 1 and 1000 characters';
  end if;

  insert into public.repair_entries (
    thread_id,
    author_id,
    what_happened,
    what_needed
  ) values (
    p_thread,
    v_uid,
    v_happened,
    v_needed
  )
  on conflict (thread_id, author_id) do update set
    what_happened = excluded.what_happened,
    what_needed = excluded.what_needed,
    submitted_at = now();

  select count(distinct re.author_id) into v_entry_count
  from public.repair_entries re
  where re.thread_id = p_thread;

  if v_entry_count >= 2 then
    update public.repair_threads
    set status = 'revealed', updated_at = now()
    where id = p_thread
    returning * into v_thread;
  else
    update public.repair_threads
    set status = 'writing', updated_at = now()
    where id = p_thread
    returning * into v_thread;
  end if;

  return jsonb_build_object(
    'status', v_thread.status,
    'both_submitted', (v_entry_count >= 2)
  );
end;
$$;

create or replace function public.propose_repair_step(
  p_thread uuid,
  p_agreed_step text,
  p_revisit_on date
)
returns public.repair_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_today date;
  v_step text := trim(coalesce(p_agreed_step, ''));
  v_thread public.repair_threads;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread
  for update;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  if v_thread.status <> 'revealed' then
    raise exception 'A next step can be proposed only after both entries are revealed';
  end if;

  if char_length(v_step) < 1 or char_length(v_step) > 300 then
    raise exception 'agreed_step must be between 1 and 300 characters';
  end if;

  v_today := public.couple_today(v_couple);
  if p_revisit_on is null or p_revisit_on < (v_today + 1) or p_revisit_on > (v_today + 30) then
    raise exception 'revisit_on must be between 1 and 30 days from today';
  end if;

  update public.repair_threads
  set
    agreed_step = v_step,
    revisit_on = p_revisit_on,
    proposed_by = v_uid,
    updated_at = now()
  where id = p_thread
  returning * into v_thread;

  delete from public.repair_confirmations where thread_id = p_thread;
  insert into public.repair_confirmations (thread_id, user_id)
  values (p_thread, v_uid);

  return v_thread;
end;
$$;

create or replace function public.confirm_repair_step(p_thread uuid)
returns public.repair_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
  v_confirm_count int := 0;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread
  for update;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  if v_thread.status <> 'revealed' or v_thread.agreed_step is null then
    raise exception 'No proposed step is waiting for confirmation';
  end if;

  insert into public.repair_confirmations (thread_id, user_id)
  values (p_thread, v_uid)
  on conflict (thread_id, user_id) do nothing;

  select count(distinct rc.user_id) into v_confirm_count
  from public.repair_confirmations rc
  join public.couple_members cm
    on cm.user_id = rc.user_id
   and cm.couple_id = v_couple
  where rc.thread_id = p_thread;

  if v_confirm_count >= 2 then
    update public.repair_threads
    set status = 'agreed', updated_at = now()
    where id = p_thread
    returning * into v_thread;
  end if;

  return v_thread;
end;
$$;

create or replace function public.record_repair_outcome(
  p_thread uuid,
  p_outcome text
)
returns public.repair_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  if p_outcome not in ('worked', 'partly', 'not_yet') then
    raise exception 'Invalid outcome value';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread
  for update;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  if v_thread.status <> 'agreed' then
    raise exception 'Outcome can be recorded only for an agreed thread';
  end if;

  update public.repair_threads
  set
    outcome = p_outcome,
    status = 'closed',
    updated_at = now()
  where id = p_thread
  returning * into v_thread;

  return v_thread;
end;
$$;

create or replace function public.abandon_repair_thread(p_thread uuid)
returns public.repair_threads
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread
  for update;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  if v_thread.status not in ('cooling_off', 'writing', 'revealed', 'agreed') then
    raise exception 'Repair thread is already ended';
  end if;

  update public.repair_threads
  set status = 'abandoned', updated_at = now()
  where id = p_thread
  returning * into v_thread;

  return v_thread;
end;
$$;

create or replace function public.get_repair_thread_state(p_thread uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_thread public.repair_threads;
  v_mine public.repair_entries;
  v_partner public.repair_entries;
  v_both boolean := false;
  v_partner_submitted boolean := false;
  v_confirmations uuid[];
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select * into v_thread
  from public.repair_threads rt
  where rt.id = p_thread;

  if v_thread.id is null or v_thread.couple_id <> v_couple then
    raise exception 'Repair thread not found for this couple';
  end if;

  select * into v_mine
  from public.repair_entries re
  where re.thread_id = p_thread
    and re.author_id = v_uid;

  select * into v_partner
  from public.repair_entries re
  where re.thread_id = p_thread
    and re.author_id <> v_uid
  limit 1;

  v_partner_submitted := (v_partner.id is not null);
  v_both := (v_mine.id is not null and v_partner_submitted);

  select coalesce(array_agg(rc.user_id), array[]::uuid[])
    into v_confirmations
  from public.repair_confirmations rc
  where rc.thread_id = p_thread;

  return jsonb_build_object(
    'thread', to_jsonb(v_thread),
    'my_entry', case when v_mine.id is null then null else to_jsonb(v_mine) end,
    'partner_submitted', v_partner_submitted,
    'both_submitted', v_both,
    'partner_entry', case when v_both then to_jsonb(v_partner) else null end,
    'confirmations', to_jsonb(v_confirmations)
  );
end;
$$;

-- ------------------------------------------------------------
-- 4. EXPLICIT GRANTS (no direct client write grants on any Repair table)
-- ------------------------------------------------------------
revoke all on table public.repair_threads from public, anon, authenticated;
revoke all on table public.repair_entries from public, anon, authenticated;
revoke all on table public.repair_confirmations from public, anon, authenticated;

grant select on table public.repair_threads to authenticated;
grant select on table public.repair_entries to authenticated;
grant select on table public.repair_confirmations to authenticated;

revoke all on function public.start_repair_thread(int) from public, anon, authenticated;
revoke all on function public.submit_repair_entry(uuid, text, text) from public, anon, authenticated;
revoke all on function public.propose_repair_step(uuid, text, date) from public, anon, authenticated;
revoke all on function public.confirm_repair_step(uuid) from public, anon, authenticated;
revoke all on function public.record_repair_outcome(uuid, text) from public, anon, authenticated;
revoke all on function public.abandon_repair_thread(uuid) from public, anon, authenticated;
revoke all on function public.get_repair_thread_state(uuid) from public, anon, authenticated;

grant execute on function public.start_repair_thread(int) to authenticated;
grant execute on function public.submit_repair_entry(uuid, text, text) to authenticated;
grant execute on function public.propose_repair_step(uuid, text, date) to authenticated;
grant execute on function public.confirm_repair_step(uuid) to authenticated;
grant execute on function public.record_repair_outcome(uuid, text) to authenticated;
grant execute on function public.abandon_repair_thread(uuid) to authenticated;
grant execute on function public.get_repair_thread_state(uuid) to authenticated;

commit;
-- <<< END supabase/v2_3_repair.sql

-- >>> START supabase/v2_3_reviews.sql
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
-- <<< END supabase/v2_3_reviews.sql
