-- ============================================================
-- OUR LITTLE VAULT — ROYAL EDITION SQL (SAFE TO RUN ONCE OR RE-RUN)
-- Works cleanly on top of Pass 1/2 OR on a brand-new Supabase project.
-- ============================================================

-- 1. BASE TABLES (IF NOT ALREADY CREATED)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  birthday date,
  timezone text not null default 'Asia/Dhaka',
  cycle_module_enabled boolean not null default true,
  irregular_cycle_mode boolean not null default false,
  know_me jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists phase_playbooks jsonb not null default '{}'::jsonb;

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (couple_id, user_id)
);

create table if not exists public.invites (
  code text primary key,
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.partner_manuals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  section_key text not null,
  title text not null,
  items text[] not null default '{}',
  is_shared boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (owner_id, section_key)
);

create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  checkin_date date not null default current_date,
  mood int not null check (mood between 1 and 5),
  energy int not null check (energy between 1 and 5),
  social_battery int not null check (social_battery between 1 and 5),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (owner_id, checkin_date)
);

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  milestone_date date not null,
  category text not null default 'milestone',
  recurring boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  link text,
  budget text,
  occasion text,
  notes text,
  purchased boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.cycle_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  start_date date not null,
  end_date date,
  flow text check (flow in ('light', 'medium', 'heavy', 'spotting')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.symptom_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  log_date date not null default current_date,
  symptoms text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  unique (owner_id, log_date)
);

-- 2. NEW ROYAL TABLES
create table if not exists public.couple_settings (
  couple_id uuid primary key references public.couples(id) on delete cascade,
  couple_title text not null default 'Our Little Vault',
  anniversary_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.sparks (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  spark_key text not null,
  title text not null,
  message text,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_answers (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  prompt_date date not null default current_date,
  prompt_text text not null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  answer text not null,
  created_at timestamptz not null default now(),
  unique (couple_id, prompt_date, author_id)
);

create table if not exists public.sealed_letters (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  unlock_date date not null,
  created_at timestamptz not null default now()
);

create table if not exists public.love_jar_notes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  redeemed_at timestamptz,
  redeemed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.wheel_options (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  category text not null default 'date',
  label text not null,
  created_at timestamptz not null default now()
);

-- 3. HELPER FUNCTIONS
create or replace function public.my_couple_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select couple_id from public.couple_members where user_id = auth.uid() limit 1;
$$;

create or replace function public.is_same_couple(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_user = auth.uid()
    or (
      public.my_couple_id() is not null
      and exists (
        select 1 from public.couple_members
        where couple_id = public.my_couple_id()
          and user_id = target_user
      )
    );
$$;

create or replace function public.has_answered_daily_prompt(p_couple uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.daily_answers
    where couple_id = p_couple
      and prompt_date = p_date
      and author_id = auth.uid()
  );
$$;

create or replace function public.partner_answered_today(p_date date default current_date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.daily_answers
    where couple_id = public.my_couple_id()
      and prompt_date = p_date
      and author_id <> auth.uid()
  );
$$;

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
set search_path = public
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

-- 4. PAIRING & LEAVE FUNCTIONS (FIXED FOR BOTH CREATING CODES)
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
set search_path = public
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
  if mine is not null and (select count(*) from public.couple_members where couple_id = mine) >= 2 then
    raise exception 'You are already paired';
  end if;
  if (select count(*) from public.couple_members where couple_id = v.couple_id) <> 1 then
    raise exception 'That space is already full';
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
set search_path = public
as $$
declare
  c uuid := public.my_couple_id();
begin
  if c is null then return; end if;
  delete from public.invites where couple_id = c;
  delete from public.couple_members where couple_id = c;
end;
$$;

-- 5. AUTO-SEED NEW USERS
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    split_part(new.email, '@', 1)
  );

  insert into public.profiles (id, display_name)
  values (new.id, v_name)
  on conflict (id) do nothing;

  insert into public.partner_manuals (owner_id, section_key, title, items, is_shared)
  values
    (new.id, 'stress_signs', 'How stress shows up for me', '{}', true),
    (new.id, 'what_helps', 'What helps when I am overwhelmed', '{}', true),
    (new.id, 'what_doesnt', 'What does not help', '{}', true),
    (new.id, 'when_low', 'What I need when my battery is low', '{}', true),
    (new.id, 'feeling_loved', 'What makes me feel loved', '{}', true)
  on conflict (owner_id, section_key) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 6. ROW-LEVEL SECURITY — EXCLUSIVE TO YOUR COUPLE (NO TOGGLE FRICTION)
alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.invites enable row level security;
alter table public.partner_manuals enable row level security;
alter table public.checkins enable row level security;
alter table public.milestones enable row level security;
alter table public.vault_items enable row level security;
alter table public.cycle_events enable row level security;
alter table public.symptom_logs enable row level security;
alter table public.couple_settings enable row level security;
alter table public.sparks enable row level security;
alter table public.daily_answers enable row level security;
alter table public.sealed_letters enable row level security;
alter table public.love_jar_notes enable row level security;
alter table public.coupons enable row level security;
alter table public.wheel_options enable row level security;

-- Profiles
drop policy if exists "profiles_select" on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_select" on public.profiles for select using (public.is_same_couple(id));
create policy "profiles_update" on public.profiles for update using (id = auth.uid());

-- Couples / Members / Invites
drop policy if exists "couples_select" on public.couples;
drop policy if exists "couple_members_select" on public.couple_members;
drop policy if exists "invites_select_own" on public.invites;
create policy "couples_select" on public.couples for select using (id = public.my_couple_id());
create policy "couple_members_select" on public.couple_members for select using (couple_id = public.my_couple_id());
create policy "invites_select_own" on public.invites for select using (created_by = auth.uid());

-- Partner Manuals (shared effortlessly between the two of you)
drop policy if exists "manuals_select" on public.partner_manuals;
drop policy if exists "manuals_insert" on public.partner_manuals;
drop policy if exists "manuals_update" on public.partner_manuals;
drop policy if exists "manuals_delete" on public.partner_manuals;
create policy "manuals_select" on public.partner_manuals for select using (public.is_same_couple(owner_id));
create policy "manuals_insert" on public.partner_manuals for insert with check (owner_id = auth.uid());
create policy "manuals_update" on public.partner_manuals for update using (owner_id = auth.uid());
create policy "manuals_delete" on public.partner_manuals for delete using (owner_id = auth.uid());

-- Check-ins
drop policy if exists "checkins_select" on public.checkins;
drop policy if exists "checkins_insert" on public.checkins;
drop policy if exists "checkins_update" on public.checkins;
drop policy if exists "checkins_delete" on public.checkins;
create policy "checkins_select" on public.checkins for select using (public.is_same_couple(owner_id));
create policy "checkins_insert" on public.checkins for insert with check (owner_id = auth.uid());
create policy "checkins_update" on public.checkins for update using (owner_id = auth.uid());
create policy "checkins_delete" on public.checkins for delete using (owner_id = auth.uid());

-- Cycle & Symptoms (shared between you two)
drop policy if exists "cycle_select" on public.cycle_events;
drop policy if exists "cycle_write" on public.cycle_events;
create policy "cycle_select" on public.cycle_events for select using (public.is_same_couple(owner_id));
create policy "cycle_write" on public.cycle_events for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "symptoms_select" on public.symptom_logs;
drop policy if exists "symptoms_write" on public.symptom_logs;
create policy "symptoms_select" on public.symptom_logs for select using (public.is_same_couple(owner_id));
create policy "symptoms_write" on public.symptom_logs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Secret Gift Vault (STRICTLY OWNER ONLY so surprises stay secret!)
drop policy if exists "vault_owner_only" on public.vault_items;
create policy "vault_owner_only" on public.vault_items for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Shared Couple Tables
drop policy if exists "milestones_all" on public.milestones;
create policy "milestones_all" on public.milestones for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id());

drop policy if exists "couple_settings_all" on public.couple_settings;
create policy "couple_settings_all" on public.couple_settings for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id());

drop policy if exists "sparks_all" on public.sparks;
create policy "sparks_all" on public.sparks for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id() and sender_id = auth.uid());

drop policy if exists "love_jar_all" on public.love_jar_notes;
create policy "love_jar_all" on public.love_jar_notes for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id() and author_id = auth.uid());

drop policy if exists "coupons_all" on public.coupons;
create policy "coupons_all" on public.coupons for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id());

drop policy if exists "wheel_options_all" on public.wheel_options;
create policy "wheel_options_all" on public.wheel_options for all
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id());

-- Tonight's Question (DB-ENFORCED BLIND REVEAL)
drop policy if exists "daily_answers_select" on public.daily_answers;
drop policy if exists "daily_answers_write" on public.daily_answers;
create policy "daily_answers_select" on public.daily_answers for select using (
  author_id = auth.uid()
  or (
    couple_id = public.my_couple_id()
    and public.has_answered_daily_prompt(couple_id, prompt_date)
  )
);
create policy "daily_answers_write" on public.daily_answers for all
  using (author_id = auth.uid() and couple_id = public.my_couple_id())
  with check (author_id = auth.uid() and couple_id = public.my_couple_id());

-- Sealed Letters (DB-ENFORCED TIME LOCK)
drop policy if exists "sealed_letters_select" on public.sealed_letters;
drop policy if exists "sealed_letters_write" on public.sealed_letters;
create policy "sealed_letters_select" on public.sealed_letters for select using (
  sender_id = auth.uid()
  or (
    couple_id = public.my_couple_id()
    and current_date >= unlock_date
  )
);
create policy "sealed_letters_write" on public.sealed_letters for all
  using (sender_id = auth.uid() and couple_id = public.my_couple_id())
  with check (sender_id = auth.uid() and couple_id = public.my_couple_id());

-- 7. EXPLICIT GRANTS FOR NEW SUPABASE PROJECTS
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- 8. REALTIME PUBLICATION (IDEMPOTENT)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'sparks',
    'daily_answers',
    'sealed_letters',
    'love_jar_notes',
    'coupons',
    'wheel_options',
    'couple_settings',
    'checkins',
    'milestones'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
