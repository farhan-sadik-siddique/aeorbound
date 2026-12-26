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
