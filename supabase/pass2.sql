-- Run once, after the Pass 1 script.
-- 1. New Supabase projects need explicit grants. RLS still decides which rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- 2. Joining works even if you already made your own (empty) space.
create or replace function public.join_couple_with_code(invite_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v record; mine uuid := public.my_couple_id();
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v from invites where code = upper(trim(invite_code))
    and used_at is null and expires_at > now() for update;
  if not found then raise exception 'Invalid or expired code'; end if;
  perform 1 from couples where id = v.couple_id for update;
  if mine = v.couple_id then raise exception 'That is your own code'; end if;
  if (select count(*) from couple_members where couple_id = mine) >= 2 then
    raise exception 'You are already paired'; end if;
  if (select count(*) from couple_members where couple_id = v.couple_id) <> 1 then
    raise exception 'That space is not available'; end if;
  delete from couple_members where user_id = auth.uid();
  delete from invites where created_by = auth.uid();
  insert into couple_members (couple_id, user_id) values (v.couple_id, auth.uid());
  update invites set used_at = now() where code = v.code;
  return v.couple_id;
end $$;

-- 3. Leaving closes the space and resets sharing, so nothing carries to a new partner.
create or replace function public.leave_couple_space()
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := public.my_couple_id(); ids uuid[];
begin
  if c is null then return; end if;
  select array_agg(user_id) into ids from couple_members where couple_id = c;
  delete from invites where couple_id = c;
  delete from couple_members where couple_id = c;
  update sharing_permissions set level = 'private' where owner_id = any(ids);
  update partner_manuals set is_shared = false where owner_id = any(ids);
end $$;

