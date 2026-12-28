-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 1 (v3.0) RLS HARDENING
-- File: supabase/v3_0_stage1_rls_hardening_rollback.sql
--
-- Restores v2.0.0 policies and pairing functions.
-- ============================================================

begin;

-- 1. Restore user_keys policies from v2_6_encryption.sql
drop policy if exists "user_keys_select_own" on public.user_keys;
create policy "user_keys_select_own" on public.user_keys
  for select using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "user_keys_update_own" on public.user_keys;
create policy "user_keys_update_own" on public.user_keys
  for update using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  )
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

-- 2. Restore sparks, love_jar_notes, coupons policies from royal.sql
drop policy if exists "sparks_select" on public.sparks;
drop policy if exists "sparks_insert" on public.sparks;
drop policy if exists "sparks_update" on public.sparks;
drop policy if exists "sparks_delete" on public.sparks;
drop policy if exists "sparks_all" on public.sparks;
create policy "sparks_all" on public.sparks for all
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id() and sender_id = auth.uid());

drop policy if exists "love_jar_select" on public.love_jar_notes;
drop policy if exists "love_jar_insert" on public.love_jar_notes;
drop policy if exists "love_jar_update" on public.love_jar_notes;
drop policy if exists "love_jar_delete" on public.love_jar_notes;
drop policy if exists "love_jar_all" on public.love_jar_notes;
create policy "love_jar_all" on public.love_jar_notes for all
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id() and author_id = auth.uid());

drop policy if exists "coupons_select" on public.coupons;
drop policy if exists "coupons_insert" on public.coupons;
drop policy if exists "coupons_update" on public.coupons;
drop policy if exists "coupons_delete" on public.coupons;
drop policy if exists "coupons_all" on public.coupons;
create policy "coupons_all" on public.coupons for all
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- 3. Restore v2_0_foundation.sql pairing functions
create or replace function public.create_couple_invite()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_couple_id uuid;
  v_member_count int;
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_expires timestamptz := now() + interval '24 hours';
  i int;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;

  select couple_id into v_couple_id
  from public.couple_members
  where user_id = auth.uid()
  limit 1;

  if v_couple_id is not null then
    select count(*) into v_member_count from public.couple_members where couple_id = v_couple_id;
    if v_member_count >= 2 then raise exception 'Your vault already has two partners'; end if;
  else
    insert into public.couples default values returning id into v_couple_id;
    insert into public.couple_members (couple_id, user_id) values (v_couple_id, auth.uid());
  end if;

  for i in 1..6 loop
    v_code := v_code || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
  end loop;

  insert into public.invites (code, couple_id, created_by, expires_at)
  values (v_code, v_couple_id, auth.uid(), v_expires);

  return jsonb_build_object('couple_id', v_couple_id, 'code', v_code, 'expires_at', v_expires);
end;
$$;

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
  if to_regclass('public.sharing_permissions') is not null then
    execute 'update public.sharing_permissions set level = ''private'' where owner_id = any($1)' using ids;
  end if;
  update public.partner_manuals set is_shared = false where owner_id = any(ids);
end;
$$;

revoke all on function public.create_couple_invite() from public, anon, authenticated;
revoke all on function public.join_couple_with_code(text) from public, anon, authenticated;
revoke all on function public.leave_couple_space() from public, anon, authenticated;

grant execute on function public.create_couple_invite() to authenticated;
grant execute on function public.join_couple_with_code(text) to authenticated;
grant execute on function public.leave_couple_space() to authenticated;

commit;
