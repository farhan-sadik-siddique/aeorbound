-- ============================================================
-- GENERATED FILE: supabase/apply/v2_8_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v2_8_push.sql
-- ============================================================
-- >>> START supabase/v2_8_push.sql
-- ============================================================
-- AEORBOUND: STAGE 2.8 THEME PREFERENCES, WEB PUSH & KEEP-ALIVE
-- File: supabase/v2_8_push.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy and security rules:
--   - public.profiles.theme and public.profiles.paper_grain are
--     per-person settings (never stored on couple_settings).
--   - public.push_subscriptions is owner-only RLS, checks
--     couple_id against public.my_couple_id(), and is NOT in
--     supabase_realtime.
--   - public.notification_preferences is owner-only RLS with
--     show_details defaulting to false, and is NOT in
--     supabase_realtime.
--   - public.push_log contains zero message, name, or entry
--     content columns, is owner-only select (no client writes),
--     prunes after 14 days, and is NOT in supabase_realtime.
--   - public.is_in_quiet_hours blocks cross-user probes when
--     auth.uid() is set.
--   - public.keep_alive_ping returns true and reads zero tables.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. PER-PERSON THEME & PAPER GRAIN ON public.profiles
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists theme text not null default 'nocturne';

alter table public.profiles
  add column if not exists paper_grain boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_theme_check'
  ) then
    alter table public.profiles
      add constraint profiles_theme_check
      check (theme in ('nocturne', 'vellum', 'verdigris', 'ember', 'system'));
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. OWNER-ONLY PUSH SUBSCRIPTIONS (no Realtime)
-- ------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  couple_id uuid references public.couples(id) on delete set null,
  endpoint text not null check (char_length(trim(endpoint)) between 1 and 2048),
  p256dh text not null check (char_length(trim(p256dh)) between 1 and 512),
  auth text not null check (char_length(trim(auth)) between 1 and 512),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists idx_push_subscriptions_user_enabled
  on public.push_subscriptions (user_id, enabled);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select using (
    user_id = auth.uid()
    and (couple_id is null or couple_id = public.my_couple_id())
  );

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert with check (
    user_id = auth.uid()
    and (couple_id is null or couple_id = public.my_couple_id())
  );

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update using (
    user_id = auth.uid()
    and (couple_id is null or couple_id = public.my_couple_id())
  ) with check (
    user_id = auth.uid()
    and (couple_id is null or couple_id = public.my_couple_id())
  );

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete using (
    user_id = auth.uid()
    and (couple_id is null or couple_id = public.my_couple_id())
  );

revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

-- ------------------------------------------------------------
-- 3. OWNER-ONLY NOTIFICATION PREFERENCES (no Realtime)
-- ------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  signal_enabled boolean not null default true,
  letter_unlock_enabled boolean not null default true,
  daily_answer_enabled boolean not null default false,
  repair_revisit_enabled boolean not null default false,
  quiet_start time,
  quiet_end time,
  show_details boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

drop policy if exists "notification_preferences_select_own" on public.notification_preferences;
create policy "notification_preferences_select_own" on public.notification_preferences
  for select using (user_id = auth.uid());

drop policy if exists "notification_preferences_insert_own" on public.notification_preferences;
create policy "notification_preferences_insert_own" on public.notification_preferences
  for insert with check (user_id = auth.uid());

drop policy if exists "notification_preferences_update_own" on public.notification_preferences;
create policy "notification_preferences_update_own" on public.notification_preferences
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notification_preferences_delete_own" on public.notification_preferences;
create policy "notification_preferences_delete_own" on public.notification_preferences
  for delete using (user_id = auth.uid());

revoke all on table public.notification_preferences from public, anon, authenticated;
grant select, insert, update, delete on table public.notification_preferences to authenticated;

-- ------------------------------------------------------------
-- 4. CONTENT-FREE PUSH LOG (owner-only select, no Realtime)
-- ------------------------------------------------------------
create table if not exists public.push_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('signal', 'letter_unlock', 'daily_answer', 'repair_revisit')),
  status text not null check (status in ('sent', 'skipped_quiet', 'skipped_pref', 'failed', 'pruned')),
  http_status integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_log_created_at
  on public.push_log (created_at);

create index if not exists idx_push_log_user_created
  on public.push_log (user_id, created_at desc);

alter table public.push_log enable row level security;

drop policy if exists "push_log_select_own" on public.push_log;
create policy "push_log_select_own" on public.push_log
  for select using (user_id = auth.uid());

revoke all on table public.push_log from public, anon, authenticated;
grant select on table public.push_log to authenticated;

-- ------------------------------------------------------------
-- 5. RETENTION HELPER: PRUNE push_log ROWS OLDER THAN 14 DAYS
-- ------------------------------------------------------------
create or replace function public.prune_old_push_logs()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.push_log
  where created_at < now() - interval '14 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.prune_old_push_logs() from public, anon, authenticated;
grant execute on function public.prune_old_push_logs() to service_role;

-- ------------------------------------------------------------
-- 6. QUIET HOURS HELPER (couple timezone, handles midnight wrap)
-- ------------------------------------------------------------
create or replace function public.is_in_quiet_hours(
  p_user_id uuid,
  p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_quiet_start time;
  v_quiet_end time;
  v_tz text;
  v_local_time time;
begin
  if p_user_id is null then
    return false;
  end if;

  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'not authorized';
  end if;

  select np.quiet_start, np.quiet_end
    into v_quiet_start, v_quiet_end
  from public.notification_preferences np
  where np.user_id = p_user_id;

  if not found or v_quiet_start is null or v_quiet_end is null or v_quiet_start = v_quiet_end then
    return false;
  end if;

  select coalesce(c.timezone, 'Asia/Dhaka')
    into v_tz
  from public.couple_members cm
  join public.couples c on c.id = cm.couple_id
  where cm.user_id = p_user_id
  limit 1;

  v_tz := coalesce(v_tz, 'Asia/Dhaka');
  v_local_time := (coalesce(p_at, now()) at time zone v_tz)::time;

  if v_quiet_start < v_quiet_end then
    return v_local_time >= v_quiet_start and v_local_time < v_quiet_end;
  else
    -- Overnight window crossing midnight (for example 22:00 to 07:00).
    return v_local_time >= v_quiet_start or v_local_time < v_quiet_end;
  end if;
end;
$$;

revoke all on function public.is_in_quiet_hours(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.is_in_quiet_hours(uuid, timestamptz) to authenticated, service_role;

-- ------------------------------------------------------------
-- 7. LIGHTWEIGHT KEEP-ALIVE RPC (reads zero tables)
-- ------------------------------------------------------------
create or replace function public.keep_alive_ping()
returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select true;
$$;

revoke all on function public.keep_alive_ping() from public, anon, authenticated;
grant execute on function public.keep_alive_ping() to anon, authenticated;

commit;
-- <<< END supabase/v2_8_push.sql
