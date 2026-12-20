-- ============================================================
-- AEORBOUND: STAGE 2.2.2 ACCORD
-- File: supabase/v2_2_accord.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.accord_sessions and public.accord_items are couple-visible.
--   - public.accord_votes is STRICTLY OWNER-ONLY on select (voter_id = auth.uid()).
--   - public.accord_results(p_session) returns my_vote, partner_voted, and matched.
--     A partner's "no" is never revealed and never distinguished from "not voted".
--   - None of these tables are added to the Realtime publication.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------
create table if not exists public.accord_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  kind text not null check (kind in ('movie', 'cafe', 'date')),
  title text not null check (char_length(trim(title)) between 1 and 80),
  status text not null default 'open' check (status in ('open', 'closed')),
  chosen_item_id uuid,
  closed_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.accord_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.accord_sessions(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  normalized_label text not null,
  added_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint accord_items_unique_label unique (session_id, normalized_label)
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'accord_sessions_chosen_item_fk'
      and conrelid = 'public.accord_sessions'::regclass
  ) then
    alter table public.accord_sessions
      add constraint accord_sessions_chosen_item_fk
      foreign key (chosen_item_id) references public.accord_items(id) on delete set null;
  end if;
end $$;

create table if not exists public.accord_votes (
  item_id uuid not null references public.accord_items(id) on delete cascade,
  voter_id uuid not null references public.profiles(id) on delete cascade,
  vote text not null check (vote in ('yes', 'no')),
  voted_at timestamptz not null default now(),
  primary key (item_id, voter_id)
);

create index if not exists idx_accord_sessions_couple_created
  on public.accord_sessions (couple_id, created_at desc);
create index if not exists idx_accord_items_session
  on public.accord_items (session_id, created_at asc);

-- ------------------------------------------------------------
-- 2. NORMALIZE ITEM LABEL TRIGGER
-- ------------------------------------------------------------
create or replace function public.accord_normalize_item_label()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.label := trim(new.label);
  new.normalized_label := lower(regexp_replace(new.label, '\s+', ' ', 'g'));
  return new;
end;
$$;

drop trigger if exists trg_accord_items_normalize on public.accord_items;
create trigger trg_accord_items_normalize
  before insert or update of label on public.accord_items
  for each row execute function public.accord_normalize_item_label();

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY
-- ------------------------------------------------------------
alter table public.accord_sessions enable row level security;
alter table public.accord_items enable row level security;
alter table public.accord_votes enable row level security;

drop policy if exists "accord_sessions_select" on public.accord_sessions;
create policy "accord_sessions_select" on public.accord_sessions
  for select using (couple_id = public.my_couple_id());

drop policy if exists "accord_sessions_insert" on public.accord_sessions;
create policy "accord_sessions_insert" on public.accord_sessions
  for insert with check (
    couple_id = public.my_couple_id()
    and created_by = auth.uid()
    and status = 'open'
    and chosen_item_id is null
  );

drop policy if exists "accord_items_select" on public.accord_items;
create policy "accord_items_select" on public.accord_items
  for select using (
    exists (
      select 1
      from public.accord_sessions s
      where s.id = accord_items.session_id
        and s.couple_id = public.my_couple_id()
    )
  );

drop policy if exists "accord_items_insert" on public.accord_items;
create policy "accord_items_insert" on public.accord_items
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1
      from public.accord_sessions s
      where s.id = accord_items.session_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

-- Votes: each person can ONLY select, insert, or update their own rows while open.
drop policy if exists "accord_votes_select_own" on public.accord_votes;
create policy "accord_votes_select_own" on public.accord_votes
  for select using (voter_id = auth.uid());

drop policy if exists "accord_votes_insert_own" on public.accord_votes;
create policy "accord_votes_insert_own" on public.accord_votes
  for insert with check (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

drop policy if exists "accord_votes_update_own" on public.accord_votes;
create policy "accord_votes_update_own" on public.accord_votes
  for update
  using (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  )
  with check (
    voter_id = auth.uid()
    and exists (
      select 1
      from public.accord_items i
      join public.accord_sessions s on s.id = i.session_id
      where i.id = accord_votes.item_id
        and s.couple_id = public.my_couple_id()
        and s.status = 'open'
    )
  );

-- ------------------------------------------------------------
-- 4. RPC: accord_results(p_session)
-- ------------------------------------------------------------
create or replace function public.accord_results(p_session uuid)
returns table (
  item_id uuid,
  label text,
  my_vote text,
  partner_voted boolean,
  matched boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_session_couple uuid;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select s.couple_id
    into v_session_couple
  from public.accord_sessions s
  where s.id = p_session;

  if v_session_couple is null or v_session_couple <> v_couple then
    raise exception 'Accord session not found for this couple';
  end if;

  return query
  select
    i.id as item_id,
    i.label,
    my_v.vote as my_vote,
    (partner_v.voter_id is not null) as partner_voted,
    coalesce(my_v.vote = 'yes' and partner_v.vote = 'yes', false) as matched
  from public.accord_items i
  left join public.accord_votes my_v
    on my_v.item_id = i.id
   and my_v.voter_id = v_uid
  left join lateral (
    select v.voter_id, v.vote
    from public.accord_votes v
    join public.couple_members cm
      on cm.user_id = v.voter_id
     and cm.couple_id = v_couple
    where v.item_id = i.id
      and v.voter_id <> v_uid
    limit 1
  ) partner_v on true
  where i.session_id = p_session
  order by i.created_at asc, i.id asc;
end;
$$;

-- ------------------------------------------------------------
-- 5. RPC: close_accord_session(p_session, p_chosen_item)
-- ------------------------------------------------------------
create or replace function public.close_accord_session(
  p_session uuid,
  p_chosen_item uuid default null
)
returns public.accord_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_session public.accord_sessions;
  v_yes_count int := 0;
begin
  if v_uid is null or v_couple is null then
    raise exception 'Not authenticated or not paired in a couple';
  end if;

  select *
    into v_session
  from public.accord_sessions s
  where s.id = p_session
  for update;

  if v_session.id is null or v_session.couple_id <> v_couple then
    raise exception 'Accord session not found for this couple';
  end if;

  if v_session.status <> 'open' then
    raise exception 'Accord session is already closed';
  end if;

  if p_chosen_item is not null then
    select count(distinct v.voter_id)
      into v_yes_count
    from public.accord_items i
    join public.accord_votes v on v.item_id = i.id
    join public.couple_members cm
      on cm.user_id = v.voter_id
     and cm.couple_id = v_couple
    where i.id = p_chosen_item
      and i.session_id = p_session
      and v.vote = 'yes';

    if v_yes_count < 2 then
      raise exception 'Chosen item must be a mutual match';
    end if;
  end if;

  update public.accord_sessions
  set
    status = 'closed',
    chosen_item_id = p_chosen_item,
    closed_at = now()
  where id = p_session
  returning * into v_session;

  return v_session;
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.accord_sessions from public, anon, authenticated;
revoke all on table public.accord_items from public, anon, authenticated;
revoke all on table public.accord_votes from public, anon, authenticated;

grant select, insert on table public.accord_sessions to authenticated;
grant select, insert on table public.accord_items to authenticated;
grant select, insert, update on table public.accord_votes to authenticated;

revoke all on function public.accord_normalize_item_label() from public, anon, authenticated;
revoke all on function public.accord_results(uuid) from public, anon, authenticated;
revoke all on function public.close_accord_session(uuid, uuid) from public, anon, authenticated;

grant execute on function public.accord_results(uuid) to authenticated;
grant execute on function public.close_accord_session(uuid, uuid) to authenticated;

commit;
