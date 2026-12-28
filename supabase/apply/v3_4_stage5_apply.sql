-- ============================================================
-- GENERATED FILE: supabase/apply/v3_4_stage5_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_4_stage5_games.sql
-- ============================================================
-- >>> START supabase/v3_4_stage5_games.sql
-- ============================================================
-- AEORBOUND: STAGE 5 (v3.4) SHARED GAMES HUB & BURIED TREASURE
-- File: supabase/v3_4_stage5_games.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Supabase Dashboard verification steps for aeorbound-dev:
--   1. Run supabase/apply/v3_4_stage5_apply.sql in SQL Editor.
--   2. Run supabase/apply/v3_4_stage5_test.sql in SQL Editor (rolls back).
--   3. Confirm supabase/tests/schema_lint.sql passes with zero errors.
--   4. Project Settings -> Realtime -> keep private channels enabled so
--      authorized private Broadcast topic games-<couple_id> connects.
--      Do NOT add game_sessions, game_moves, or game_secrets to the
--      supabase_realtime publication.
--
-- Security & anti-cheat rules:
--   - public.game_sessions and public.game_moves are shared across
--     Stages 5-7 ('buried_treasure', 'ransom_ludo', 'our_little_empire').
--     Clients have SELECT only, strictly scoped to paired couple members.
--     Zero client INSERT, UPDATE, or DELETE privileges exist.
--   - public.game_secrets is strictly server-only:
--     RLS enabled, ZERO client RLS policies, ALL privileges revoked
--     from public, anon, and authenticated. Only SECURITY DEFINER RPCs
--     (with set search_path = public, pg_temp) or service_role access it.
--   - Hidden Buried Find coordinates AND optional clues live exclusively
--     inside public.game_secrets until match completion (cancel never
--     reveals opponent spots).
--   - All state transitions execute inside hardened SECURITY DEFINER RPCs
--     under row locks (FOR UPDATE) with strict turn checks, coordinate
--     validation, duplicate-dig rejection, and single-claim reward payout
--     into public.coupons (without modifying Stage 1 coupons RLS).
--   - None of the game tables are added to supabase_realtime.
--   - realtime.messages RLS (guarded) scopes private Broadcast channel
--     games-<couple_id> strictly to paired members of that couple.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. SHARED GAME SESSIONS TABLE (Stages 5-7 foundation)
-- ------------------------------------------------------------
create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  kind text not null check (
    kind in ('buried_treasure', 'ransom_ludo', 'our_little_empire')
  ),
  status text not null default 'setup' check (
    status in ('setup', 'active', 'completed', 'cancelled')
  ),
  created_by uuid not null references public.profiles(id) on delete cascade,
  player_a uuid not null references public.profiles(id) on delete cascade,
  player_b uuid not null references public.profiles(id) on delete cascade,
  current_turn_user_id uuid references public.profiles(id) on delete set null,
  winner_id uuid references public.profiles(id) on delete set null,
  turn_number integer not null default 0 check (turn_number >= 0),
  config jsonb not null default '{}'::jsonb,
  public_state jsonb not null default '{}'::jsonb,
  reward_title text check (reward_title is null or char_length(reward_title) <= 80),
  reward_description text check (reward_description is null or char_length(reward_description) <= 240),
  reward_coupon_id uuid references public.coupons(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint game_sessions_distinct_players check (player_a <> player_b),
  constraint game_sessions_valid_turn_player check (
    current_turn_user_id is null or current_turn_user_id in (player_a, player_b)
  ),
  constraint game_sessions_valid_winner check (
    winner_id is null or winner_id in (player_a, player_b)
  )
);

create index if not exists idx_game_sessions_couple_updated
  on public.game_sessions (couple_id, updated_at desc);

create index if not exists idx_game_sessions_couple_kind_status
  on public.game_sessions (couple_id, kind, status);

-- ------------------------------------------------------------
-- 2. SHARED APPEND-ONLY GAME MOVES TABLE (Stages 5-7 foundation)
-- ------------------------------------------------------------
create table if not exists public.game_moves (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  turn_number integer not null check (turn_number >= 1),
  move_type text not null check (char_length(move_type) between 1 and 40),
  payload jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint game_moves_unique_turn unique (session_id, turn_number)
);

create index if not exists idx_game_moves_session_turn
  on public.game_moves (session_id, turn_number asc);

create index if not exists idx_game_moves_couple
  on public.game_moves (couple_id);

create unique index if not exists idx_game_moves_unique_dig
  on public.game_moves (session_id, actor_id, (payload->>'x'), (payload->>'y'))
  where move_type = 'dig';

-- ------------------------------------------------------------
-- 3. STRICTLY SERVER-ONLY GAME SECRETS TABLE
--    Zero client RLS policies. Zero anon/authenticated privileges.
-- ------------------------------------------------------------
create table if not exists public.game_secrets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  secret_kind text not null check (char_length(secret_kind) between 1 and 40),
  secret_data jsonb not null default '{}'::jsonb,
  locked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint game_secrets_unique_owner_kind unique (session_id, owner_id, secret_kind)
);

create index if not exists idx_game_secrets_session_owner
  on public.game_secrets (session_id, owner_id);

-- ------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY & LEAST-PRIVILEGE GRANTS
-- ------------------------------------------------------------
alter table public.game_sessions enable row level security;
alter table public.game_moves enable row level security;
alter table public.game_secrets enable row level security;

-- Drop any pre-existing policies on game tables before recreating.
drop policy if exists "game_sessions_select" on public.game_sessions;
create policy "game_sessions_select" on public.game_sessions
  for select to authenticated
  using (
    couple_id = public.my_couple_id()
    and auth.uid() in (player_a, player_b)
  );

drop policy if exists "game_moves_select" on public.game_moves;
create policy "game_moves_select" on public.game_moves
  for select to authenticated
  using (
    couple_id = public.my_couple_id()
    and exists (
      select 1
      from public.game_sessions s
      where s.id = session_id
        and s.couple_id = public.my_couple_id()
        and auth.uid() in (s.player_a, s.player_b)
    )
  );

-- Explicitly ensure zero policies exist on public.game_secrets.
do $$
declare
  v_pol record;
begin
  for v_pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'game_secrets'
  loop
    execute format('drop policy if exists %I on public.game_secrets', v_pol.policyname);
  end loop;
end $$;

revoke all on table public.game_sessions from public, anon, authenticated;
grant select on table public.game_sessions to authenticated;
grant select, insert, update, delete on table public.game_sessions to service_role;

revoke all on table public.game_moves from public, anon, authenticated;
grant select on table public.game_moves to authenticated;
grant select, insert, update, delete on table public.game_moves to service_role;

-- Zero client privileges on game_secrets (not even SELECT).
revoke all on table public.game_secrets from public, anon, authenticated;
grant select, insert, update, delete on table public.game_secrets to service_role;

-- ------------------------------------------------------------
-- 5. HARDENED SECURITY DEFINER RPCs
-- ------------------------------------------------------------

-- 5a. Create a new match session (Stage 5 supports 'buried_treasure').
create or replace function public.create_game_session(
  p_kind text,
  p_reward_title text default null,
  p_reward_description text default null
)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_partner_id uuid;
  v_member_count integer;
  v_title text;
  v_desc text;
  v_session public.game_sessions;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Pair with a partner before starting a game';
  end if;

  if p_kind is distinct from 'buried_treasure' then
    raise exception 'Game kind is not yet available';
  end if;

  select count(*) into v_member_count
  from public.couple_members
  where couple_id = v_couple_id;

  if v_member_count <> 2 then
    raise exception 'A paired couple of two is required to play';
  end if;

  select user_id into v_partner_id
  from public.couple_members
  where couple_id = v_couple_id
    and user_id <> v_uid
  limit 1;

  if v_partner_id is null then
    raise exception 'Partner not found in couple';
  end if;

  v_title := nullif(btrim(coalesce(p_reward_title, '')), '');
  if v_title is not null and char_length(v_title) > 80 then
    raise exception 'Reward title must be 80 characters or fewer';
  end if;

  if v_title is null then
    v_desc := null;
  else
    v_desc := nullif(btrim(coalesce(p_reward_description, '')), '');
    if v_desc is not null and char_length(v_desc) > 240 then
      raise exception 'Reward description must be 240 characters or fewer';
    end if;
  end if;

  insert into public.game_sessions (
    couple_id,
    kind,
    status,
    created_by,
    player_a,
    player_b,
    current_turn_user_id,
    winner_id,
    turn_number,
    config,
    public_state,
    reward_title,
    reward_description
  ) values (
    v_couple_id,
    'buried_treasure',
    'setup',
    v_uid,
    v_uid,
    v_partner_id,
    null,
    null,
    0,
    jsonb_build_object('grid_size', 6, 'spots_per_player', 3),
    jsonb_build_object(
      'locked_players', '[]'::jsonb,
      'found_counts', jsonb_build_object(v_uid::text, 0, v_partner_id::text, 0),
      'revealed_boards', null
    ),
    v_title,
    v_desc
  )
  returning * into v_session;

  return v_session;
end;
$$;

-- 5b. Lock a player's hidden coordinates and optional clue strictly inside game_secrets.
--     Cannot be overwritten once locked. Activates match when both partners lock.
create or replace function public.lock_buried_treasure_board(
  p_session_id uuid,
  p_spots jsonb,
  p_clue text default null
)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_grid_size integer;
  v_required integer;
  v_elem jsonb;
  v_x_raw text;
  v_y_raw text;
  v_x integer;
  v_y integer;
  v_seen text[] := array[]::text[];
  v_key text;
  v_normalized jsonb := '[]'::jsonb;
  v_clue text;
  v_locked jsonb;
  v_both_locked boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'buried_treasure' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'setup' then
    raise exception 'Boards can only be locked during setup';
  end if;

  if exists (
    select 1
    from public.game_secrets
    where session_id = p_session_id
      and owner_id = v_uid
      and secret_kind = 'buried_treasure_board'
  ) then
    raise exception 'Board already locked';
  end if;

  v_grid_size := coalesce((v_session.config->>'grid_size')::integer, 6);
  v_required := coalesce((v_session.config->>'spots_per_player')::integer, 3);

  if p_spots is null or jsonb_typeof(p_spots) <> 'array' then
    raise exception 'Spots must be a JSON array';
  end if;

  if jsonb_array_length(p_spots) <> v_required then
    raise exception 'Exactly % spots must be selected', v_required;
  end if;

  for v_elem in select * from jsonb_array_elements(p_spots)
  loop
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'Each spot must be an object with integer x and y';
    end if;

    if jsonb_typeof(v_elem->'x') <> 'number' or jsonb_typeof(v_elem->'y') <> 'number' then
      raise exception 'Coordinates must be integers';
    end if;

    v_x_raw := v_elem->>'x';
    v_y_raw := v_elem->>'y';

    if v_x_raw !~ '^[0-9]+$' or v_y_raw !~ '^[0-9]+$' then
      raise exception 'Coordinates must be non-negative integers';
    end if;

    v_x := v_x_raw::integer;
    v_y := v_y_raw::integer;

    if v_x < 0 or v_x >= v_grid_size or v_y < 0 or v_y >= v_grid_size then
      raise exception 'Coordinates must be within 0..%', v_grid_size - 1;
    end if;

    v_key := v_x::text || ',' || v_y::text;
    if v_key = any(v_seen) then
      raise exception 'Duplicate hidden spot coordinates are not allowed';
    end if;

    v_seen := array_append(v_seen, v_key);
    v_normalized := v_normalized || jsonb_build_array(jsonb_build_object('x', v_x, 'y', v_y));
  end loop;

  v_clue := nullif(btrim(coalesce(p_clue, '')), '');
  if v_clue is not null and char_length(v_clue) > 140 then
    raise exception 'Clue must be 140 characters or fewer';
  end if;

  insert into public.game_secrets (
    session_id,
    couple_id,
    owner_id,
    secret_kind,
    secret_data,
    locked_at
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    'buried_treasure_board',
    jsonb_build_object('spots', v_normalized, 'clue', v_clue),
    now()
  );

  select coalesce(
    jsonb_agg(owner_id::text order by locked_at asc),
    '[]'::jsonb
  ) into v_locked
  from public.game_secrets
  where session_id = p_session_id
    and secret_kind = 'buried_treasure_board';

  v_both_locked := jsonb_array_length(v_locked) >= 2;

  update public.game_sessions
  set
    status = case when v_both_locked then 'active' else 'setup' end,
    current_turn_user_id = case when v_both_locked then player_a else null end,
    started_at = case when v_both_locked then now() else started_at end,
    updated_at = now(),
    public_state = jsonb_set(
      coalesce(public_state, '{}'::jsonb),
      '{locked_players}',
      v_locked,
      true
    )
  where id = p_session_id
  returning * into v_session;

  return v_session;
end;
$$;

-- 5c. Submit a validated dig move. Computes hit/miss + Manhattan proximity
--     against remaining unfound opponent spots, detects win, and reveals
--     both boards only on completion.
create or replace function public.submit_buried_treasure_dig(
  p_session_id uuid,
  p_x integer,
  p_y integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_opponent_id uuid;
  v_grid_size integer;
  v_required integer;
  v_opp_secret jsonb;
  v_my_secret jsonb;
  v_prev_hits text[] := array[]::text[];
  v_spot jsonb;
  v_sx integer;
  v_sy integer;
  v_skey text;
  v_is_hit boolean := false;
  v_min_dist integer;
  v_dist integer;
  v_temperature text;
  v_found_count integer := 0;
  v_remaining_count integer;
  v_won boolean := false;
  v_next_turn integer;
  v_new_public_state jsonb;
  v_move public.game_moves;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'buried_treasure' then
    raise exception 'Invalid game kind for this action';
  end if;

  if v_session.status <> 'active' then
    raise exception 'Game session is not active';
  end if;

  if v_session.current_turn_user_id is distinct from v_uid then
    raise exception 'Not your turn';
  end if;

  v_grid_size := coalesce((v_session.config->>'grid_size')::integer, 6);
  v_required := coalesce((v_session.config->>'spots_per_player')::integer, 3);

  if p_x is null or p_y is null or p_x < 0 or p_x >= v_grid_size or p_y < 0 or p_y >= v_grid_size then
    raise exception 'Dig coordinates are out of bounds';
  end if;

  if exists (
    select 1
    from public.game_moves
    where session_id = p_session_id
      and actor_id = v_uid
      and move_type = 'dig'
      and (payload->>'x')::integer = p_x
      and (payload->>'y')::integer = p_y
  ) then
    raise exception 'Square already dug';
  end if;

  v_opponent_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;

  select secret_data into v_opp_secret
  from public.game_secrets
  where session_id = p_session_id
    and owner_id = v_opponent_id
    and secret_kind = 'buried_treasure_board';

  if v_opp_secret is null then
    raise exception 'Opponent board is not ready';
  end if;

  select coalesce(array_agg((payload->>'x') || ',' || (payload->>'y')), array[]::text[])
  into v_prev_hits
  from public.game_moves
  where session_id = p_session_id
    and actor_id = v_uid
    and move_type = 'dig'
    and (result->>'outcome') = 'hit';

  for v_spot in select * from jsonb_array_elements(v_opp_secret->'spots')
  loop
    v_sx := (v_spot->>'x')::integer;
    v_sy := (v_spot->>'y')::integer;
    v_skey := v_sx::text || ',' || v_sy::text;

    if v_skey = any(v_prev_hits) then
      v_found_count := v_found_count + 1;
      continue;
    end if;

    if v_sx = p_x and v_sy = p_y then
      v_is_hit := true;
    else
      v_dist := abs(v_sx - p_x) + abs(v_sy - p_y);
      if v_min_dist is null or v_dist < v_min_dist then
        v_min_dist := v_dist;
      end if;
    end if;
  end loop;

  if v_is_hit then
    v_found_count := v_found_count + 1;
    v_min_dist := 0;
    v_temperature := 'hit';
  elsif v_min_dist = 1 then
    v_temperature := 'burning';
  elsif v_min_dist = 2 then
    v_temperature := 'warm';
  elsif v_min_dist = 3 then
    v_temperature := 'cool';
  else
    v_min_dist := coalesce(v_min_dist, v_grid_size * 2);
    v_temperature := 'cold';
  end if;

  v_remaining_count := greatest(0, v_required - v_found_count);
  v_won := v_remaining_count = 0;
  v_next_turn := v_session.turn_number + 1;

  v_result := jsonb_build_object(
    'outcome', case when v_is_hit then 'hit' else 'miss' end,
    'distance', v_min_dist,
    'temperature', v_temperature,
    'found_count', v_found_count,
    'remaining_count', v_remaining_count,
    'won', v_won
  );

  insert into public.game_moves (
    session_id,
    couple_id,
    actor_id,
    turn_number,
    move_type,
    payload,
    result
  ) values (
    p_session_id,
    v_couple_id,
    v_uid,
    v_next_turn,
    'dig',
    jsonb_build_object('x', p_x, 'y', p_y),
    v_result
  )
  returning * into v_move;

  v_new_public_state := jsonb_set(
    coalesce(v_session.public_state, '{}'::jsonb),
    array['found_counts', v_uid::text],
    to_jsonb(v_found_count),
    true
  );

  if v_won then
    select secret_data into v_my_secret
    from public.game_secrets
    where session_id = p_session_id
      and owner_id = v_uid
      and secret_kind = 'buried_treasure_board';

    v_new_public_state := jsonb_set(
      v_new_public_state,
      '{revealed_boards}',
      jsonb_build_object(
        v_uid::text, v_my_secret,
        v_opponent_id::text, v_opp_secret
      ),
      true
    );
  end if;

  update public.game_sessions
  set
    status = case when v_won then 'completed' else 'active' end,
    current_turn_user_id = case when v_won then null else v_opponent_id end,
    winner_id = case when v_won then v_uid else null end,
    turn_number = v_next_turn,
    completed_at = case when v_won then now() else null end,
    updated_at = now(),
    public_state = v_new_public_state
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'move', to_jsonb(v_move)
  );
end;
$$;

-- 5d. Return ONLY the caller's own hidden board from game_secrets.
--     Never reads or returns the partner's row.
create or replace function public.get_my_buried_treasure_board(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_secret jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.kind <> 'buried_treasure' then
    raise exception 'Invalid game kind for this action';
  end if;

  select secret_data into v_secret
  from public.game_secrets
  where session_id = p_session_id
    and owner_id = v_uid
    and secret_kind = 'buried_treasure_board';

  return v_secret;
end;
$$;

-- 5e. Cancel a setup or active match WITHOUT revealing hidden boards.
create or replace function public.cancel_game_session(p_session_id uuid)
returns public.game_sessions
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.status not in ('setup', 'active') then
    raise exception 'Only setup or active matches can be cancelled';
  end if;

  update public.game_sessions
  set
    status = 'cancelled',
    current_turn_user_id = null,
    completed_at = now(),
    updated_at = now()
  where id = p_session_id
  returning * into v_session;

  return v_session;
end;
$$;

-- 5f. Winner claims the staked reward coupon into public.coupons once.
--     created_by is set to the losing partner so Stage 1 coupons RLS
--     (and PlayTab's redemption UX) remain completely untouched.
create or replace function public.claim_game_reward(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_couple_id uuid := public.my_couple_id();
  v_session public.game_sessions;
  v_loser_id uuid;
  v_coupon public.coupons;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_couple_id is null then
    raise exception 'Not paired';
  end if;

  select * into v_session
  from public.game_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.couple_id <> v_couple_id
     or v_uid not in (v_session.player_a, v_session.player_b) then
    raise exception 'Game session not found';
  end if;

  if v_session.status <> 'completed' then
    raise exception 'Match is not completed';
  end if;

  if v_session.winner_id is distinct from v_uid then
    raise exception 'Only the winner can claim the reward';
  end if;

  if v_session.reward_title is null or btrim(v_session.reward_title) = '' then
    raise exception 'No reward was staked on this match';
  end if;

  if v_session.reward_coupon_id is not null then
    raise exception 'Reward coupon was already claimed';
  end if;

  v_loser_id := case when v_session.player_a = v_uid then v_session.player_b else v_session.player_a end;

  insert into public.coupons (
    couple_id,
    created_by,
    title,
    description
  ) values (
    v_session.couple_id,
    v_loser_id,
    v_session.reward_title,
    v_session.reward_description
  )
  returning * into v_coupon;

  update public.game_sessions
  set
    reward_coupon_id = v_coupon.id,
    updated_at = now()
  where id = p_session_id
  returning * into v_session;

  return jsonb_build_object(
    'session', to_jsonb(v_session),
    'coupon', to_jsonb(v_coupon)
  );
end;
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT FUNCTION GRANTS (zero public, zero anon)
-- ------------------------------------------------------------
revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
revoke all on function public.lock_buried_treasure_board(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.submit_buried_treasure_dig(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.get_my_buried_treasure_board(uuid) from public, anon, authenticated;
revoke all on function public.cancel_game_session(uuid) from public, anon, authenticated;
revoke all on function public.claim_game_reward(uuid) from public, anon, authenticated;

grant execute on function public.create_game_session(text, text, text) to authenticated;
grant execute on function public.lock_buried_treasure_board(uuid, jsonb, text) to authenticated;
grant execute on function public.submit_buried_treasure_dig(uuid, integer, integer) to authenticated;
grant execute on function public.get_my_buried_treasure_board(uuid) to authenticated;
grant execute on function public.cancel_game_session(uuid) to authenticated;
grant execute on function public.claim_game_reward(uuid) to authenticated;

-- ------------------------------------------------------------
-- 7. PRIVATE REALTIME BROADCAST RLS FOR games-<couple_id>
--    Guarded with to_regclass so minimal Postgres test setups
--    without the Supabase realtime schema replay cleanly.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "games_broadcast_select" on realtime.messages';
    execute $policy$
      create policy "games_broadcast_select" on realtime.messages
        for select to authenticated
        using (
          extension = 'broadcast'
          and public.my_couple_id() is not null
          and realtime.topic() = ('games-' || public.my_couple_id()::text)
        )
    $policy$;

    execute 'drop policy if exists "games_broadcast_insert" on realtime.messages';
    execute $policy$
      create policy "games_broadcast_insert" on realtime.messages
        for insert to authenticated
        with check (
          extension = 'broadcast'
          and public.my_couple_id() is not null
          and realtime.topic() = ('games-' || public.my_couple_id()::text)
        )
    $policy$;
  end if;
end $$;

commit;
-- <<< END supabase/v3_4_stage5_games.sql
