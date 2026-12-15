-- ============================================================
-- AEORBOUND — STAGE 2.0 FOUNDATION MIGRATION (v2_0_foundation.sql)
-- Additive and idempotent: safe to run once or re-run.
-- Supersedes pass2.sql; do not run pass2.sql again.
--
-- Prerequisites: supabase/royal.sql must already be applied.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- PART A: COUPLE TIMEZONE
-- ------------------------------------------------------------

-- 1. Store IANA timezone per couple (defaults to Asia/Dhaka)
alter table public.couples
  add column if not exists timezone text not null default 'Asia/Dhaka';

-- Ensure no client UPDATE policy exists on public.couples
-- (direct UPDATE is also blocked via table grants in Part B).
drop policy if exists "couples_update" on public.couples;

-- 2. Compute "today" in a couple's timezone.
-- Takes p_couple explicitly (does not rely on auth.uid() for row lookup) so it is safe
-- inside RLS, and returns NULL unless p_couple matches the caller's own couple.
create or replace function public.couple_today(p_couple uuid)
returns date
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_couple is not null and p_couple = public.my_couple_id() then
      (
        now() at time zone coalesce(
          (select c.timezone from public.couples c where c.id = p_couple),
          'Asia/Dhaka'
        )
      )::date
    else null
  end;
$$;

-- 3. Authenticated couple members update timezone only through this validated RPC.
-- Rejects posix/* and right/* aliases so only canonical IANA zone names are stored.
create or replace function public.set_couple_timezone(p_timezone text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_couple_id uuid := public.my_couple_id();
  v_tz text := nullif(trim(p_timezone), '');
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not in a couple space';
  end if;

  if v_tz is null
     or v_tz like 'posix/%'
     or v_tz like 'right/%'
     or not exists (
       select 1
       from pg_catalog.pg_timezone_names
       where name = v_tz
         and name not like 'posix/%'
         and name not like 'right/%'
     ) then
    raise exception 'Invalid timezone: %', coalesce(p_timezone, '<null>');
  end if;

  update public.couples
  set timezone = v_tz
  where id = v_couple_id;

  return v_tz;
end;
$$;

-- 4. Replace UTC current_date with couple_today(couple_id) in sealed letters RPC & RLS
create or replace function public.get_sealed_letter_envelopes()
returns table (
  id uuid,
  sender_id uuid,
  title text,
  unlock_date date,
  created_at timestamptz,
  is_unlocked boolean
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    sl.id,
    sl.sender_id,
    sl.title,
    sl.unlock_date,
    sl.created_at,
    (public.couple_today(sl.couple_id) >= sl.unlock_date) as is_unlocked
  from public.sealed_letters sl
  where sl.couple_id = public.my_couple_id()
  order by sl.unlock_date asc, sl.created_at desc;
$$;

drop policy if exists "sealed_letters_select" on public.sealed_letters;
create policy "sealed_letters_select" on public.sealed_letters for select using (
  sender_id = auth.uid()
  or (
    couple_id = public.my_couple_id()
    and public.couple_today(couple_id) >= unlock_date
  )
);

-- 5. Replace UTC current_date default in partner_answered_today()
-- Drop & recreate so changing the default from current_date to null always succeeds.
-- Explicit EXECUTE grant is applied in Part B below.
drop function if exists public.partner_answered_today(date);
create function public.partner_answered_today(p_date date default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.daily_answers
    where couple_id = public.my_couple_id()
      and prompt_date = coalesce(p_date, public.couple_today(public.my_couple_id()))
      and author_id <> auth.uid()
  );
$$;

-- ------------------------------------------------------------
-- PART B.6: SOURCE-OF-TRUTH PAIRING FUNCTIONS
-- Supersedes pass2.sql; do not run pass2.sql again.
-- ------------------------------------------------------------

create or replace function public.join_couple_with_code(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v record;
  mine uuid := public.my_couple_id();
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v from public.invites
  where code = upper(trim(invite_code))
    and used_at is null
    and expires_at > now()
  for update;
  if not found then raise exception 'Invalid or expired code'; end if;
  perform 1 from public.couples where id = v.couple_id for update;
  if mine = v.couple_id then raise exception 'That is your own code'; end if;
  if (select count(*) from public.couple_members where couple_id = mine) >= 2 then
    raise exception 'You are already paired';
  end if;
  if (select count(*) from public.couple_members where couple_id = v.couple_id) <> 1 then
    raise exception 'That space is not available';
  end if;
  delete from public.couple_members where user_id = auth.uid();
  delete from public.invites where created_by = auth.uid();
  insert into public.couple_members (couple_id, user_id) values (v.couple_id, auth.uid());
  update public.invites set used_at = now() where code = v.code;
  return v.couple_id;
end;
$$;

create or replace function public.leave_couple_space()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c uuid := public.my_couple_id();
  ids uuid[];
begin
  if c is null then return; end if;
  select array_agg(user_id) into ids from public.couple_members where couple_id = c;
  delete from public.invites where couple_id = c;
  delete from public.couple_members where couple_id = c;
  -- Guard legacy Pass 1 table so leave_couple_space() works on both Pass 1/2 and fresh royal.sql DBs.
  if to_regclass('public.sharing_permissions') is not null then
    execute 'update public.sharing_permissions set level = ''private'' where owner_id = any($1)' using ids;
  end if;
  update public.partner_manuals set is_shared = false where owner_id = any(ids);
end;
$$;

-- ------------------------------------------------------------
-- PART B.2 & B.3: EXPLICIT FUNCTION PERMISSIONS
-- ------------------------------------------------------------

-- Revoke EXECUTE from PUBLIC, anon, and authenticated on every non-extension routine in public
-- (including any legacy Pass 1 helpers such as partner_can_read, get_partner_cycle_summary,
-- and log_permission_change if present).
do $$
declare
  fn record;
begin
  for fn in
    select
      p.oid,
      p.proname,
      pg_catalog.pg_get_function_identity_arguments(p.oid) as args
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and not exists (
        select 1
        from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass
          and d.objid = p.oid
          and d.deptype = 'e'
      )
  loop
    execute format(
      'revoke execute on routine public.%I(%s) from public, anon, authenticated',
      fn.proname,
      fn.args
    );
  end loop;
end $$;

-- Explicitly revoke trigger function handle_new_user from all client roles
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Grant EXECUTE explicitly, object by object, ONLY to authenticated for client RPCs and RLS helpers
grant execute on function public.my_couple_id() to authenticated;
grant execute on function public.is_same_couple(uuid) to authenticated;
grant execute on function public.has_answered_daily_prompt(uuid, date) to authenticated;
grant execute on function public.partner_answered_today(date) to authenticated;
grant execute on function public.get_sealed_letter_envelopes() to authenticated;
grant execute on function public.create_couple_invite() to authenticated;
grant execute on function public.join_couple_with_code(text) to authenticated;
grant execute on function public.leave_couple_space() to authenticated;
grant execute on function public.couple_today(uuid) to authenticated;
grant execute on function public.set_couple_timezone(text) to authenticated;

-- ------------------------------------------------------------
-- PART B.4: EXPLICIT TABLE PERMISSIONS
-- ------------------------------------------------------------

grant usage on schema public to authenticated;

-- Clear all blanket grants (including anon's TRUNCATE / REFERENCES / TRIGGER
-- and any grants on legacy tables sharing_permissions, audit_log, right_now_events).
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

-- Read-only tables for clients (mutations happen via SECURITY DEFINER RPCs;
-- keeping UPDATE revoked on public.couples blocks direct couples.timezone edits).
grant select on table public.couples to authenticated;
grant select on table public.couple_members to authenticated;
grant select on table public.invites to authenticated;

-- Profile rows are seeded by handle_new_user() trigger; clients read and update only.
grant select, update on table public.profiles to authenticated;

-- Active feature tables (row visibility and ownership enforced by RLS).
grant select, insert, update, delete on table public.couple_settings to authenticated;
grant select, insert, update, delete on table public.sparks to authenticated;
grant select, insert, update, delete on table public.partner_manuals to authenticated;
grant select, insert, update, delete on table public.checkins to authenticated;
grant select, insert, update, delete on table public.daily_answers to authenticated;
grant select, insert, update, delete on table public.sealed_letters to authenticated;
grant select, insert, update, delete on table public.love_jar_notes to authenticated;
grant select, insert, update, delete on table public.coupons to authenticated;
grant select, insert, update, delete on table public.wheel_options to authenticated;
grant select, insert, update, delete on table public.milestones to authenticated;
grant select, insert, update, delete on table public.vault_items to authenticated;
grant select, insert, update, delete on table public.cycle_events to authenticated;
grant select, insert, update, delete on table public.symptom_logs to authenticated;

-- Legacy tables intentionally receive NO grants for public, anon, or authenticated:
--   public.sharing_permissions
--   public.audit_log
--   public.right_now_events

-- ------------------------------------------------------------
-- PART B.5: DEFAULT PRIVILEGES FOR FUTURE OBJECTS
-- ------------------------------------------------------------

-- Global revoke is required because PostgreSQL grants EXECUTE on new functions
-- to PUBLIC globally, which a schema-scoped revoke alone does not remove.
-- Note: before Stage 2.5's pgvector extension install, verify vector functions/operators
-- remain usable by authenticated.
alter default privileges
  revoke execute on functions from public, anon, authenticated;

alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;

alter default privileges in schema public
  revoke all on tables from public, anon, authenticated;

alter default privileges in schema public
  revoke all on sequences from public, anon, authenticated;

-- Attempt to revoke Supabase's own supabase_admin default ACLs in public.
-- On hosted Supabase, postgres is not a member of supabase_admin, so insufficient_privilege
-- is caught and logged as a notice rather than failing the migration.
do $$
begin
  begin
    execute 'alter default privileges for role supabase_admin in schema public revoke execute on functions from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from public, anon, authenticated';
  exception when insufficient_privilege then
    raise notice 'Could not alter default privileges for role supabase_admin (insufficient_privilege as %). Default privileges for % are locked down; keep granting/revoking explicitly on every future migration.', current_user, current_user;
  end;
end $$;

commit;
