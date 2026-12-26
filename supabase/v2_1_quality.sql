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
