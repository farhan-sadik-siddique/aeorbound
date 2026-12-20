-- ============================================================
-- GENERATED FILE: supabase/apply/v2_1_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (2):
--   - supabase/v2_1_events.sql
--   - supabase/v2_1_quality.sql
-- ============================================================
-- >>> START supabase/v2_1_events.sql
-- ============================================================
-- AEORBOUND: STAGE 2.1.1 EVENT LOG AND MODEL CONSENT
-- File: supabase/v2_1_events.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Visibility audit from supabase/royal.sql:
--   - public.cycle_events: select using (public.is_same_couple(owner_id)) -> 'couple'
--   - public.symptom_logs: select using (public.is_same_couple(owner_id)) -> 'couple'
--   - public.checkins: select using (public.is_same_couple(owner_id)) -> 'couple'
--   - public.daily_answers: blind reveal hides text; completion metadata -> 'couple'
--   - public.sealed_letters: envelope hides text; unlock_date metadata -> 'couple'
--
-- Neither public.events nor public.model_consent is added to the Realtime
-- publication because public.events supports visibility = 'owner' rows and
-- public.model_consent is owner-only.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. EVENT TYPE REGISTRY (seeded from shared/event_registry.json)
-- ------------------------------------------------------------
create table if not exists public.event_types (
  event_type text not null,
  schema_version smallint not null,
  visibility text not null check (visibility in ('couple', 'owner')),
  allowed_payload_keys text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (event_type, schema_version)
);

insert into public.event_types (event_type, schema_version, visibility, allowed_payload_keys)
values
  ('pulse_logged', 1, 'couple', array['mood', 'energy', 'social_battery']),
  ('signal_sent', 1, 'couple', array['preset_id']),
  ('daily_question_shown', 1, 'couple', array['prompt_id']),
  ('daily_question_answered', 1, 'couple', array['prompt_id', 'hours_to_answer']),
  ('cycle_event_logged', 1, 'couple', array['kind', 'event_date']),
  ('symptom_logged', 1, 'couple', array['tag_ids']),
  ('recommendation_shown', 1, 'couple', array['surface', 'item_id', 'policy']),
  ('recommendation_chosen', 1, 'couple', array['surface', 'item_id']),
  ('choice_made', 1, 'couple', array['surface', 'offered_ids', 'chosen_id']),
  ('card_drawn', 1, 'couple', array['card_id', 'deck']),
  ('attunement_guessed', 1, 'couple', array['question_id', 'correct']),
  ('letter_locked', 1, 'couple', array['unlock_date']),
  ('letter_opened', 1, 'couple', array[]::text[])
on conflict (event_type, schema_version) do update set
  visibility = excluded.visibility,
  allowed_payload_keys = excluded.allowed_payload_keys;

-- ------------------------------------------------------------
-- 2. APPEND-ONLY EVENTS TABLE
-- ------------------------------------------------------------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  schema_version smallint not null,
  occurred_at timestamptz not null,
  local_date date not null,
  visibility text not null check (visibility in ('couple', 'owner')),
  payload jsonb not null default '{}'::jsonb,
  client_event_id uuid not null,
  created_at timestamptz not null default now(),
  constraint events_unique_couple_client_id unique (couple_id, client_event_id),
  constraint events_type_fk foreign key (event_type, schema_version)
    references public.event_types (event_type, schema_version),
  constraint events_payload_is_object check (jsonb_typeof(payload) = 'object'),
  constraint events_payload_size check (octet_length(payload::text) <= 2048)
);

create index if not exists idx_events_couple_local_date
  on public.events (couple_id, local_date desc);
create index if not exists idx_events_couple_type_date
  on public.events (couple_id, event_type, local_date desc);
create index if not exists idx_events_actor_date
  on public.events (actor_id, local_date desc);

-- ------------------------------------------------------------
-- 3. MODEL CONSENT TABLE (default off, owner-only RLS)
-- ------------------------------------------------------------
create table if not exists public.model_consent (
  user_id uuid not null references public.profiles(id) on delete cascade,
  model_key text not null check (
    model_key in (
      'cycle_forecast',
      'card_picker',
      'preference_ranking',
      'attunement_schedule',
      'pattern_findings',
      'change_detection'
    )
  ),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, model_key)
);

-- ------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (least privilege)
-- ------------------------------------------------------------
alter table public.event_types enable row level security;
alter table public.events enable row level security;
alter table public.model_consent enable row level security;

drop policy if exists "event_types_select" on public.event_types;
create policy "event_types_select" on public.event_types
  for select using (auth.uid() is not null);

drop policy if exists "events_select" on public.events;
create policy "events_select" on public.events
  for select using (
    actor_id = auth.uid()
    or (
      visibility = 'couple'
      and couple_id = public.my_couple_id()
    )
  );

drop policy if exists "model_consent_select_own" on public.model_consent;
create policy "model_consent_select_own" on public.model_consent
  for select using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 5. SECURITY DEFINER RPCS
-- ------------------------------------------------------------
create or replace function public.record_event(
  p_type text,
  p_version smallint,
  p_payload jsonb,
  p_client_event_id uuid,
  p_occurred_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_existing_id uuid;
  v_visibility text;
  v_allowed_keys text[];
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  v_key text;
  v_val jsonb;
  v_elem jsonb;
  v_tz text;
  v_local_date date;
  v_inserted_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required to record events';
  end if;

  if v_couple is null then
    raise exception 'Must be paired in a couple to record events';
  end if;

  if p_client_event_id is null then
    raise exception 'client_event_id is required';
  end if;

  if p_occurred_at is null then
    raise exception 'occurred_at is required';
  end if;

  if p_occurred_at > now() + interval '5 minutes' then
    raise exception 'occurred_at cannot be more than 5 minutes in the future';
  end if;

  if p_occurred_at < now() - interval '30 days' then
    raise exception 'occurred_at cannot be older than 30 days';
  end if;

  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'Event payload must be a JSON object';
  end if;

  if octet_length(v_payload::text) > 2048 then
    raise exception 'Event payload exceeds 2048 bytes';
  end if;

  select et.visibility, et.allowed_payload_keys
  into v_visibility, v_allowed_keys
  from public.event_types et
  where et.event_type = p_type
    and et.schema_version = p_version;

  if not found then
    raise exception 'Unknown event type or schema version: % v%', p_type, p_version;
  end if;

  -- Idempotency check: return existing event id for repeated (couple_id, client_event_id)
  select e.id into v_existing_id
  from public.events e
  where e.couple_id = v_couple
    and e.client_event_id = p_client_event_id;

  if v_existing_id is not null then
    return v_existing_id;
  end if;

  -- Reject unknown keys and strings exceeding 64 characters
  for v_key, v_val in select * from jsonb_each(v_payload) loop
    if not (v_key = any(v_allowed_keys)) then
      raise exception 'Unknown payload key % for event type %', v_key, p_type;
    end if;

    if jsonb_typeof(v_val) = 'string' and char_length(v_val #>> '{}') > 64 then
      raise exception 'Payload string value for % exceeds 64 characters', v_key;
    end if;

    if jsonb_typeof(v_val) = 'array' then
      for v_elem in select * from jsonb_array_elements(v_val) loop
        if jsonb_typeof(v_elem) = 'string' and char_length(v_elem #>> '{}') > 64 then
          raise exception 'Payload array string value for % exceeds 64 characters', v_key;
        end if;
      end loop;
    end if;
  end loop;

  -- Event-specific structural checks
  if p_type = 'pulse_logged' then
    if not (v_payload ? 'mood' and v_payload ? 'energy' and v_payload ? 'social_battery') then
      raise exception 'pulse_logged requires mood, energy, and social_battery';
    end if;
    for v_key in select unnest(array['mood', 'energy', 'social_battery']) loop
      v_val := v_payload -> v_key;
      if jsonb_typeof(v_val) <> 'number'
         or ((v_val #>> '{}')::numeric <> trunc((v_val #>> '{}')::numeric))
         or ((v_val #>> '{}')::numeric < 1 or (v_val #>> '{}')::numeric > 10) then
        raise exception 'pulse_logged.% must be an integer between 1 and 10', v_key;
      end if;
    end loop;
  elsif p_type = 'symptom_logged' then
    if v_payload ? 'tag_ids' then
      if jsonb_typeof(v_payload -> 'tag_ids') <> 'array' then
        raise exception 'symptom_logged.tag_ids must be an array';
      end if;
      if jsonb_array_length(v_payload -> 'tag_ids') > 10 then
        raise exception 'symptom_logged.tag_ids allows at most 10 items';
      end if;
    end if;
  elsif p_type = 'choice_made' then
    if not (v_payload ? 'surface' and v_payload ? 'offered_ids' and v_payload ? 'chosen_id') then
      raise exception 'choice_made requires surface, offered_ids, and chosen_id';
    end if;
    if (v_payload ->> 'surface') not in ('compass', 'accord') then
      raise exception 'choice_made.surface must be compass or accord';
    end if;
    if jsonb_typeof(v_payload -> 'offered_ids') <> 'array' then
      raise exception 'choice_made.offered_ids must be an array';
    end if;
    if jsonb_array_length(v_payload -> 'offered_ids') > 12 then
      raise exception 'choice_made.offered_ids allows at most 12 items';
    end if;
  elsif p_type = 'daily_question_answered' then
    if v_payload ? 'hours_to_answer' then
      v_val := v_payload -> 'hours_to_answer';
      if jsonb_typeof(v_val) <> 'number' or ((v_val #>> '{}')::numeric < 0) then
        raise exception 'daily_question_answered.hours_to_answer must be a non-negative number';
      end if;
    end if;
  elsif p_type = 'attunement_guessed' then
    if v_payload ? 'correct' and jsonb_typeof(v_payload -> 'correct') <> 'boolean' then
      raise exception 'attunement_guessed.correct must be a boolean';
    end if;
  end if;

  select coalesce(c.timezone, 'Asia/Dhaka')
  into v_tz
  from public.couples c
  where c.id = v_couple;

  v_local_date := (p_occurred_at at time zone v_tz)::date;

  insert into public.events (
    couple_id,
    actor_id,
    event_type,
    schema_version,
    occurred_at,
    local_date,
    visibility,
    payload,
    client_event_id
  ) values (
    v_couple,
    v_actor,
    p_type,
    p_version,
    p_occurred_at,
    v_local_date,
    v_visibility,
    v_payload,
    p_client_event_id
  )
  on conflict (couple_id, client_event_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is not null then
    return v_inserted_id;
  end if;

  select e.id into v_existing_id
  from public.events e
  where e.couple_id = v_couple
    and e.client_event_id = p_client_event_id;

  return v_existing_id;
end;
$$;

create or replace function public.set_model_consent(
  p_key text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  if p_enabled is null then
    raise exception 'enabled boolean is required';
  end if;

  if p_key not in (
    'cycle_forecast',
    'card_picker',
    'preference_ranking',
    'attunement_schedule',
    'pattern_findings',
    'change_detection'
  ) then
    raise exception 'Unknown model key: %', p_key;
  end if;

  insert into public.model_consent (user_id, model_key, enabled, updated_at)
  values (v_user, p_key, p_enabled, now())
  on conflict (user_id, model_key) do update set
    enabled = excluded.enabled,
    updated_at = now();
end;
$$;

create or replace function public.has_model_consent(
  p_user uuid,
  p_key text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select mc.enabled
      from public.model_consent mc
      where mc.user_id = p_user
        and mc.model_key = p_key
        and (
          p_user = auth.uid()
          or public.is_same_couple(p_user)
        )
    ),
    false
  );
$$;

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (append-only events, owner-only consent)
-- ------------------------------------------------------------
revoke all on table public.event_types from public, anon, authenticated;
revoke all on table public.events from public, anon, authenticated;
revoke all on table public.model_consent from public, anon, authenticated;

grant select on table public.event_types to authenticated;
grant select on table public.events to authenticated;
grant select on table public.model_consent to authenticated;

revoke execute on function public.record_event(text, smallint, jsonb, uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.set_model_consent(text, boolean) from public, anon, authenticated;
revoke execute on function public.has_model_consent(uuid, text) from public, anon, authenticated;

grant execute on function public.record_event(text, smallint, jsonb, uuid, timestamptz) to authenticated;
grant execute on function public.set_model_consent(text, boolean) to authenticated;
grant execute on function public.has_model_consent(uuid, text) to authenticated;

-- ------------------------------------------------------------
-- 7. IDEMPOTENT BACKFILL (deterministic client_event_id via md5)
-- ------------------------------------------------------------
insert into public.events (
  couple_id, actor_id, event_type, schema_version,
  occurred_at, local_date, visibility, payload, client_event_id
)
select
  cm.couple_id,
  ci.owner_id,
  'pulse_logged',
  1,
  ci.created_at,
  ci.checkin_date,
  'couple',
  jsonb_build_object(
    'mood', ci.mood,
    'energy', ci.energy,
    'social_battery', ci.social_battery
  ),
  md5('checkins:' || ci.id::text)::uuid
from public.checkins ci
join public.couple_members cm on cm.user_id = ci.owner_id
on conflict (couple_id, client_event_id) do nothing;

insert into public.events (
  couple_id, actor_id, event_type, schema_version,
  occurred_at, local_date, visibility, payload, client_event_id
)
select
  cm.couple_id,
  ce.owner_id,
  'cycle_event_logged',
  1,
  ce.created_at,
  ce.start_date,
  'couple',
  jsonb_build_object(
    'kind', left(coalesce(ce.flow, 'period_start'), 64),
    'event_date', ce.start_date::text
  ),
  md5('cycle_events:' || ce.id::text)::uuid
from public.cycle_events ce
join public.couple_members cm on cm.user_id = ce.owner_id
on conflict (couple_id, client_event_id) do nothing;

insert into public.events (
  couple_id, actor_id, event_type, schema_version,
  occurred_at, local_date, visibility, payload, client_event_id
)
select
  cm.couple_id,
  sl.owner_id,
  'symptom_logged',
  1,
  sl.created_at,
  sl.log_date,
  'couple',
  jsonb_build_object(
    'tag_ids',
    coalesce(
      (select jsonb_agg(left(t, 64)) from unnest(sl.symptoms[1:10]) as t),
      '[]'::jsonb
    )
  ),
  md5('symptom_logs:' || sl.id::text)::uuid
from public.symptom_logs sl
join public.couple_members cm on cm.user_id = sl.owner_id
on conflict (couple_id, client_event_id) do nothing;

insert into public.events (
  couple_id, actor_id, event_type, schema_version,
  occurred_at, local_date, visibility, payload, client_event_id
)
select
  da.couple_id,
  da.author_id,
  'daily_question_answered',
  1,
  da.created_at,
  da.prompt_date,
  'couple',
  jsonb_build_object(
    'prompt_id', 'daily_' || da.prompt_date::text,
    'hours_to_answer',
    round(
      greatest(
        0,
        extract(
          epoch from (
            da.created_at - (da.prompt_date::timestamp at time zone coalesce(c.timezone, 'Asia/Dhaka'))
          )
        ) / 3600.0
      )::numeric,
      2
    )
  ),
  md5('daily_answers:' || da.id::text)::uuid
from public.daily_answers da
join public.couples c on c.id = da.couple_id
on conflict (couple_id, client_event_id) do nothing;

commit;
-- <<< END supabase/v2_1_events.sql

-- >>> START supabase/v2_1_quality.sql
-- ============================================================
-- AEORBOUND: STAGE 2.1.2 DATA QUALITY REPORT
-- File: supabase/v2_1_quality.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Adds couple-scoped data_quality_report(p_days int default 30).
-- ============================================================

begin;

create or replace function public.data_quality_report(
  p_days int default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_today date;
  v_start date;
  v_counts_by_type jsonb;
  v_total_events int;
  v_active_days_by_partner jsonb;
  v_pulse_days_by_partner jsonb;
  v_distinct_pulse_days int;
  v_longest_gap int;
  v_last_event_at timestamptz;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  if v_couple is null then
    raise exception 'Must be paired in a couple';
  end if;

  if p_days is null or p_days < 1 or p_days > 365 then
    raise exception 'p_days must be between 1 and 365';
  end if;

  v_today := public.couple_today(v_couple);
  v_start := v_today - (p_days - 1);

  with visible as (
    select
      e.actor_id,
      e.event_type,
      e.local_date,
      e.occurred_at
    from public.events e
    where e.couple_id = v_couple
      and e.local_date between v_start and v_today
      and (e.actor_id = v_actor or e.visibility = 'couple')
  )
  select
    count(*)::int,
    max(occurred_at)
  into v_total_events, v_last_event_at
  from visible;

  with visible as (
    select e.event_type
    from public.events e
    where e.couple_id = v_couple
      and e.local_date between v_start and v_today
      and (e.actor_id = v_actor or e.visibility = 'couple')
  ),
  grouped as (
    select event_type, count(*)::int as cnt
    from visible
    group by event_type
  )
  select coalesce(jsonb_object_agg(event_type, cnt order by event_type), '{}'::jsonb)
  into v_counts_by_type
  from grouped;

  with visible as (
    select distinct e.actor_id, e.local_date
    from public.events e
    where e.couple_id = v_couple
      and e.local_date between v_start and v_today
      and (e.actor_id = v_actor or e.visibility = 'couple')
  ),
  grouped as (
    select actor_id::text as aid, count(*)::int as cnt
    from visible
    group by actor_id
  )
  select coalesce(jsonb_object_agg(aid, cnt order by aid), '{}'::jsonb)
  into v_active_days_by_partner
  from grouped;

  with pulses as (
    select distinct e.actor_id, e.local_date
    from public.events e
    where e.couple_id = v_couple
      and e.event_type = 'pulse_logged'
      and e.local_date between v_start and v_today
      and (e.actor_id = v_actor or e.visibility = 'couple')
  ),
  grouped as (
    select actor_id::text as aid, count(*)::int as cnt
    from pulses
    group by actor_id
  )
  select
    coalesce(jsonb_object_agg(aid, cnt order by aid), '{}'::jsonb),
    (select count(distinct local_date)::int from pulses)
  into v_pulse_days_by_partner, v_distinct_pulse_days
  from grouped;

  -- Compute longest run of consecutive days with zero visible events in [v_start, v_today].
  with all_days as (
    select d::date as day
    from generate_series(v_start, v_today, interval '1 day') as d
  ),
  active_days as (
    select distinct e.local_date as day
    from public.events e
    where e.couple_id = v_couple
      and e.local_date between v_start and v_today
      and (e.actor_id = v_actor or e.visibility = 'couple')
  ),
  missing_days as (
    select
      ad.day,
      (ad.day - (row_number() over (order by ad.day))::int) as grp
    from all_days ad
    left join active_days act on act.day = ad.day
    where act.day is null
  ),
  runs as (
    select count(*)::int as run_len
    from missing_days
    group by grp
  )
  select coalesce(max(run_len), 0)::int
  into v_longest_gap
  from runs;

  return jsonb_build_object(
    'window_days', p_days,
    'start_date', v_start::text,
    'end_date', v_today::text,
    'total_events', coalesce(v_total_events, 0),
    'counts_by_type', coalesce(v_counts_by_type, '{}'::jsonb),
    'active_days_by_partner', coalesce(v_active_days_by_partner, '{}'::jsonb),
    'pulse_days_by_partner', coalesce(v_pulse_days_by_partner, '{}'::jsonb),
    'pulse_days_share', round((coalesce(v_distinct_pulse_days, 0)::numeric / p_days::numeric), 4),
    'longest_gap_days', coalesce(v_longest_gap, 0),
    'last_event_at', v_last_event_at
  );
end;
$$;

revoke execute on function public.data_quality_report(int) from public, anon, authenticated;
grant execute on function public.data_quality_report(int) to authenticated;

commit;
-- <<< END supabase/v2_1_quality.sql
