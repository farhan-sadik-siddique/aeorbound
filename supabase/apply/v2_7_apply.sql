-- ============================================================
-- GENERATED FILE: supabase/apply/v2_7_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v2_7_i18n.sql
-- ============================================================
-- >>> START supabase/v2_7_i18n.sql
-- ============================================================
-- AEORBOUND: STAGE 2.7 I18N PREFERENCES & GUIDE BOOKMARKS
-- File: supabase/v2_7_i18n.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.profiles.language and public.profiles.bengali_digits are
--     per-person settings (never stored on couple_settings).
--   - public.guide_bookmarks is strictly owner-only (select, insert,
--     delete where user_id = auth.uid(); no update grant).
--   - public.guide_bookmarks is NOT added to supabase_realtime.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. PER-PERSON LANGUAGE PREFERENCES ON public.profiles
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists language text not null default 'en';

alter table public.profiles
  add column if not exists bengali_digits boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_language_check'
  ) then
    alter table public.profiles
      add constraint profiles_language_check
      check (language in ('en', 'bn'));
  end if;
end $$;

-- ------------------------------------------------------------
-- 2. OWNER-ONLY GUIDE BOOKMARKS (no update grant, no Realtime)
-- ------------------------------------------------------------
create table if not exists public.guide_bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  guide_id text not null check (char_length(trim(guide_id)) between 1 and 64),
  created_at timestamptz not null default now(),
  primary key (user_id, guide_id)
);

alter table public.guide_bookmarks enable row level security;

drop policy if exists "guide_bookmarks_select_own" on public.guide_bookmarks;
create policy "guide_bookmarks_select_own" on public.guide_bookmarks
  for select using (user_id = auth.uid());

drop policy if exists "guide_bookmarks_insert_own" on public.guide_bookmarks;
create policy "guide_bookmarks_insert_own" on public.guide_bookmarks
  for insert with check (user_id = auth.uid());

drop policy if exists "guide_bookmarks_delete_own" on public.guide_bookmarks;
create policy "guide_bookmarks_delete_own" on public.guide_bookmarks
  for delete using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 3. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.guide_bookmarks from public, anon, authenticated;
grant select, insert, delete on table public.guide_bookmarks to authenticated;

commit;
-- <<< END supabase/v2_7_i18n.sql
