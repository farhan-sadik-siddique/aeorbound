-- ============================================================
-- AEORBOUND — STAGE 2.0 FOUNDATION ROLLBACK (v2_0_foundation_rollback.sql)
-- Reverses Stage 2.0 timezone changes and restores pre-2.0 authenticated
-- table/function grants so v1 client queries keep working in an emergency.
--
-- What stays in place after rollback:
--   - The pass2.sql bodies of join_couple_with_code() and leave_couple_space()
--     (already live before Stage 2.0).
--   - Revocations on anon/PUBLIC and the hardened ALTER DEFAULT PRIVILEGES rules.
--
-- WARNING:
--   1. Restores UTC current_date checks on sealed_letters and partner_answered_today().
--   2. Drops public.couples.timezone (discarding any saved custom couple timezones).
--   3. Re-applies blanket authenticated grants from royal.sql/pass2.sql.
--      Use ONLY for emergency recovery; never run during normal deployments.
-- ============================================================

begin;

-- 1. Restore sealed_letters_select RLS policy to UTC current_date
drop policy if exists "sealed_letters_select" on public.sealed_letters;
create policy "sealed_letters_select" on public.sealed_letters for select using (
  sender_id = auth.uid()
  or (
    couple_id = public.my_couple_id()
    and current_date >= unlock_date
  )
);

-- 2. Restore get_sealed_letter_envelopes() to UTC current_date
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
    (current_date >= sl.unlock_date) as is_unlocked
  from public.sealed_letters sl
  where sl.couple_id = public.my_couple_id()
  order by sl.unlock_date asc, sl.created_at desc;
$$;

-- 3. Restore partner_answered_today(date default current_date)
drop function if exists public.partner_answered_today(date);
create function public.partner_answered_today(p_date date default current_date)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.daily_answers
    where couple_id = public.my_couple_id()
      and prompt_date = p_date
      and author_id <> auth.uid()
  );
$$;

-- 4. Drop Stage 2.0 timezone RPC and helper
drop function if exists public.set_couple_timezone(text);
drop function if exists public.couple_today(uuid);

-- 5. Remove couples.timezone column added by v2_0_foundation.sql
alter table public.couples
  drop column if exists timezone;

-- 6. Restore pre-2.0 authenticated grants from royal.sql / pass2.sql
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

commit;
