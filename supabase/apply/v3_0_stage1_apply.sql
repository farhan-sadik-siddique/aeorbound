-- ============================================================
-- GENERATED FILE: supabase/apply/v3_0_stage1_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_0_stage1_rls_hardening.sql
-- ============================================================
-- >>> START supabase/v3_0_stage1_rls_hardening.sql
-- ============================================================
-- AEORBOUND: STAGE 1 (v3.0) AUTH, PAIRING, E2EE & RLS HARDENING
-- File: supabase/v3_0_stage1_rls_hardening.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on a scratch project.
--
-- Changes:
--   1. Adds pg_temp to search_path on the 5 remaining royal.sql
--      SECURITY DEFINER functions.
--   2. Upgrades create_couple_invite() to use CSPRNG bytes from
--      pgcrypto (extensions schema) with unbiased 32-char selection
--      and PK collision retry.
--   3. Hardens join_couple_with_code() to revoke sibling unused
--      invites for the joined couple, remove orphan empty solo
--      couples, and re-link the caller's user_keys and
--      push_subscriptions rows to the newly joined couple.
--   4. Hardens leave_couple_space() to clear couple_id on
--      departing members' push_subscriptions so they remain
--      manageable/deletable under RLS.
--   5. Keeps user_keys readable by its owner while unpaired
--      (strictly owner-only, never exposed to partners or others).
--   6. Splits coupons, sparks, and love_jar_notes policies from
--      broad FOR ALL into explicit SELECT/INSERT/UPDATE/DELETE
--      checks enforcing created_by / sender_id / author_id.
--   7. Re-applies explicit least-privilege grants (never grants
--      to public or anon).
-- ============================================================

begin;

-- Ensure pgcrypto is available in extensions schema for CSPRNG invite codes.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------
-- 1. HARDEN search_path ON REMAINING royal.sql SECURITY DEFINER FUNCTIONS
-- ------------------------------------------------------------
alter function public.my_couple_id()
  set search_path = public, pg_temp;

alter function public.is_same_couple(uuid)
  set search_path = public, pg_temp;

alter function public.has_answered_daily_prompt(uuid, date)
  set search_path = public, pg_temp;

alter function public.handle_new_user()
  set search_path = public, pg_temp;

-- ------------------------------------------------------------
-- 2. CSPRNG INVITE CODE GENERATION WITH COLLISION RETRY
-- ------------------------------------------------------------
create or replace function public.create_couple_invite()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_couple_id uuid;
  v_member_count int;
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  v_expires timestamptz := now() + interval '24 hours';
  v_attempt int;
  i int;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select couple_id into v_couple_id
  from public.couple_members
  where user_id = auth.uid()
  limit 1;

  if v_couple_id is not null then
    select count(*) into v_member_count
    from public.couple_members
    where couple_id = v_couple_id;

    if v_member_count >= 2 then
      raise exception 'Your vault already has two partners';
    end if;
  else
    insert into public.couples default values returning id into v_couple_id;
    insert into public.couple_members (couple_id, user_id) values (v_couple_id, auth.uid());
  end if;

  for v_attempt in 1..10 loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    -- Alphabet length is 32, so masking with 31 gives uniform selection with zero modulo bias.
    for i in 0..5 loop
      v_code := v_code || substr(v_chars, (get_byte(v_bytes, i) & 31) + 1, 1);
    end loop;

    begin
      insert into public.invites (code, couple_id, created_by, expires_at)
      values (v_code, v_couple_id, auth.uid(), v_expires);

      return jsonb_build_object(
        'couple_id', v_couple_id,
        'code', v_code,
        'expires_at', v_expires
      );
    exception when unique_violation then
      null;
    end;
  end loop;

  raise exception 'Could not generate a unique invite code; please try again';
end;
$$;

-- ------------------------------------------------------------
-- 3. HARDEN join_couple_with_code()
--    - Revokes other unused invites for the joined couple
--    - Deletes orphan empty solo couples left behind by the joiner
--    - Re-links joiner's own user_keys and push_subscriptions to v.couple_id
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
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v
  from public.invites
  where code = upper(trim(invite_code))
    and used_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Invalid or expired code';
  end if;

  perform 1 from public.couples where id = v.couple_id for update;

  if mine = v.couple_id then
    raise exception 'That is your own code';
  end if;

  if mine is not null and (select count(*) from public.couple_members where couple_id = mine) >= 2 then
    raise exception 'You are already paired';
  end if;

  if (select count(*) from public.couple_members where couple_id = v.couple_id) <> 1 then
    raise exception 'That space is not available';
  end if;

  delete from public.couple_members where user_id = auth.uid();
  delete from public.invites where created_by = auth.uid();

  -- Remove orphan solo couple row if no members remain.
  if mine is not null
     and mine <> v.couple_id
     and not exists (select 1 from public.couple_members where couple_id = mine) then
    delete from public.invites where couple_id = mine;
    delete from public.couples where id = mine;
  end if;

  insert into public.couple_members (couple_id, user_id)
  values (v.couple_id, auth.uid());

  update public.invites
  set used_at = now()
  where code = v.code;

  -- Revoke any sibling unused invites for the now-paired couple.
  delete from public.invites
  where couple_id = v.couple_id
    and code <> v.code
    and used_at is null;

  -- Keep the joining user's own E2EE key bundle and push subscriptions aligned with the new couple.
  if to_regclass('public.user_keys') is not null then
    update public.user_keys
    set couple_id = v.couple_id,
        updated_at = now()
    where user_id = auth.uid();
  end if;

  if to_regclass('public.push_subscriptions') is not null then
    update public.push_subscriptions
    set couple_id = v.couple_id
    where user_id = auth.uid();
  end if;

  return v.couple_id;
end;
$$;

-- ------------------------------------------------------------
-- 4. HARDEN leave_couple_space()
--    - Clears couple_id on departing members' push_subscriptions
--      so RLS still lets them manage or delete their own devices.
-- ------------------------------------------------------------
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
  if c is null then
    return;
  end if;

  select array_agg(user_id) into ids
  from public.couple_members
  where couple_id = c;

  delete from public.invites where couple_id = c;
  delete from public.couple_members where couple_id = c;

  if ids is not null then
    if to_regclass('public.sharing_permissions') is not null then
      execute 'update public.sharing_permissions set level = ''private'' where owner_id = any($1)' using ids;
    end if;

    update public.partner_manuals
    set is_shared = false
    where owner_id = any(ids);

    if to_regclass('public.push_subscriptions') is not null then
      update public.push_subscriptions
      set couple_id = null
      where user_id = any(ids)
        and couple_id = c;
    end if;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 5. RE-PAIR SAFE OWNER-ONLY user_keys RLS
--    - SELECT remains strictly user_id = auth.uid() even when unpaired.
--    - INSERT/UPDATE still enforce couple_id = public.my_couple_id()
--      so a user can never spoof another couple's couple_id.
-- ------------------------------------------------------------
drop policy if exists "user_keys_select_own" on public.user_keys;
create policy "user_keys_select_own" on public.user_keys
  for select using (user_id = auth.uid());

drop policy if exists "user_keys_update_own" on public.user_keys;
create policy "user_keys_update_own" on public.user_keys
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

-- ------------------------------------------------------------
-- 6. EXPLICIT OWNERSHIP POLICIES ON sparks, love_jar_notes, coupons
-- ------------------------------------------------------------

-- Sparks: both partners read; only sender inserts, updates, or deletes own rows.
drop policy if exists "sparks_all" on public.sparks;
drop policy if exists "sparks_select" on public.sparks;
drop policy if exists "sparks_insert" on public.sparks;
drop policy if exists "sparks_update" on public.sparks;
drop policy if exists "sparks_delete" on public.sparks;

create policy "sparks_select" on public.sparks
  for select using (couple_id = public.my_couple_id());

create policy "sparks_insert" on public.sparks
  for insert with check (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
  );

create policy "sparks_update" on public.sparks
  for update using (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
  )
  with check (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
  );

create policy "sparks_delete" on public.sparks
  for delete using (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
  );

-- Love jar notes: both partners read; partner draws via mark_reason_drawn() RPC;
-- only author inserts, updates, or deletes own rows directly.
drop policy if exists "love_jar_all" on public.love_jar_notes;
drop policy if exists "love_jar_select" on public.love_jar_notes;
drop policy if exists "love_jar_insert" on public.love_jar_notes;
drop policy if exists "love_jar_update" on public.love_jar_notes;
drop policy if exists "love_jar_delete" on public.love_jar_notes;

create policy "love_jar_select" on public.love_jar_notes
  for select using (couple_id = public.my_couple_id());

create policy "love_jar_insert" on public.love_jar_notes
  for insert with check (
    couple_id = public.my_couple_id()
    and author_id = auth.uid()
  );

create policy "love_jar_update" on public.love_jar_notes
  for update using (
    couple_id = public.my_couple_id()
    and author_id = auth.uid()
  )
  with check (
    couple_id = public.my_couple_id()
    and author_id = auth.uid()
  );

create policy "love_jar_delete" on public.love_jar_notes
  for delete using (
    couple_id = public.my_couple_id()
    and author_id = auth.uid()
  );

-- Coupons: both partners read and redeem; INSERT enforces created_by = auth.uid();
-- UPDATE forbids forging redeemed_by as the partner; DELETE restricted to creator.
drop policy if exists "coupons_all" on public.coupons;
drop policy if exists "coupons_select" on public.coupons;
drop policy if exists "coupons_insert" on public.coupons;
drop policy if exists "coupons_update" on public.coupons;
drop policy if exists "coupons_delete" on public.coupons;

create policy "coupons_select" on public.coupons
  for select using (couple_id = public.my_couple_id());

create policy "coupons_insert" on public.coupons
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

create policy "coupons_update" on public.coupons
  for update using (couple_id = public.my_couple_id())
  with check (
    couple_id = public.my_couple_id()
    and (redeemed_by is null or redeemed_by = auth.uid())
  );

create policy "coupons_delete" on public.coupons
  for delete using (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
  );

-- ------------------------------------------------------------
-- 7. EXPLICIT FUNCTION GRANTS (object by object; zero anon grants)
-- ------------------------------------------------------------
revoke all on function public.create_couple_invite() from public, anon, authenticated;
revoke all on function public.join_couple_with_code(text) from public, anon, authenticated;
revoke all on function public.leave_couple_space() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.create_couple_invite() to authenticated;
grant execute on function public.join_couple_with_code(text) to authenticated;
grant execute on function public.leave_couple_space() to authenticated;

commit;
-- <<< END supabase/v3_0_stage1_rls_hardening.sql
