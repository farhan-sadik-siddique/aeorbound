-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 6 (v3.5) RANSOM LUDO
-- File: supabase/v3_5_stage6_ransom_ludo_rollback.sql
--
-- Drops Stage 6 RPCs and internal helpers, and restores
-- public.create_game_session to Stage 5 behavior ('buried_treasure'
-- only). Preserves Stage 5 tables, Stage 1 coupons, and Stage 5 RPCs.
-- ============================================================

begin;

drop function if exists public.release_ludo_ransom(uuid, integer);
drop function if exists public.set_ludo_ransom(uuid, text);
drop function if exists public.move_ludo_token(uuid, integer);
drop function if exists public.roll_ludo_die(uuid);
drop function if exists public.ludo_legal_tokens(jsonb, integer);
drop function if exists public.ludo_roll_die();

-- Restore Stage 5 create_game_session ('buried_treasure' only).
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

revoke all on function public.create_game_session(text, text, text) from public, anon, authenticated;
grant execute on function public.create_game_session(text, text, text) to authenticated;

commit;
