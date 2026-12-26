-- ============================================================
-- GENERATED FILE: supabase/apply/v2_0_scale_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v2_0_scale_1_10.sql
-- ============================================================
-- >>> START supabase/v2_0_scale_1_10.sql
-- ============================================================
-- AEORBOUND: STAGE 2.0 PULSE SCALE 1 TO 10 MIGRATION
-- File: supabase/v2_0_scale_1_10.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Widens mood, energy, and social_battery check constraints on
-- public.checkins from 1..5 to 1..10, and doubles existing 1..5
-- values exactly once so old and new entries keep the same meaning.
-- ============================================================

begin;

do $$
declare
  v_old_constraints text[];
  v_con text;
  v_has_mood_10 boolean;
  v_has_energy_10 boolean;
  v_has_battery_10 boolean;
  v_all_new boolean;
  v_over_five int;
  v_updated_rows int := 0;
begin
  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_mood_scale_1_10'
  ) into v_has_mood_10;

  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_energy_scale_1_10'
  ) into v_has_energy_10;

  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_social_battery_scale_1_10'
  ) into v_has_battery_10;

  v_all_new := v_has_mood_10 and v_has_energy_10 and v_has_battery_10;

  -- Locate any existing 1-to-5 check constraints on mood, energy, or social_battery
  -- by definition rather than guessed constraint names.
  select array_agg(conname order by conname)
  into v_old_constraints
  from pg_constraint
  where conrelid = 'public.checkins'::regclass
    and contype = 'c'
    and conname not in (
      'checkins_mood_scale_1_10',
      'checkins_energy_scale_1_10',
      'checkins_social_battery_scale_1_10'
    )
    and (
      pg_get_constraintdef(oid) ~* '\y(mood|energy|social_battery)\y.*(>=\s*1|<=\s*5|between\s+1\s+and\s+5)'
      and pg_get_constraintdef(oid) ~* '\y5\y'
      and pg_get_constraintdef(oid) !~* '\y10\y'
    );

  if v_all_new and coalesce(array_length(v_old_constraints, 1), 0) = 0 then
    raise notice 'checkins 1 to 10 scale migration already applied; no changes made.';
    return;
  end if;

  if coalesce(array_length(v_old_constraints, 1), 0) > 0 then
    if v_all_new then
      -- Unexpected mixed state: drop stale 1..5 constraints without re-scaling rows.
      foreach v_con in array v_old_constraints loop
        execute format('alter table public.checkins drop constraint %I', v_con);
      end loop;
      raise notice 'Dropped stale 1 to 5 constraints without re-scaling rows.';
      return;
    end if;

    -- Guard against double-scaling if any row already exceeds 5.
    select count(*) into v_over_five
    from public.checkins
    where mood > 5 or energy > 5 or social_battery > 5;

    if v_over_five > 0 then
      raise exception 'Aborting scale migration: found % row(s) with values > 5 while 1 to 5 constraints still exist.', v_over_five;
    end if;

    foreach v_con in array v_old_constraints loop
      execute format('alter table public.checkins drop constraint %I', v_con);
    end loop;

    update public.checkins
    set
      mood = mood * 2,
      energy = energy * 2,
      social_battery = social_battery * 2;
    get diagnostics v_updated_rows = row_count;
    raise notice 'Scaled % existing checkins row(s) from 1 to 5 onto 1 to 10.', v_updated_rows;
  end if;

  if not v_has_mood_10 then
    alter table public.checkins
      add constraint checkins_mood_scale_1_10 check (mood between 1 and 10);
  end if;

  if not v_has_energy_10 then
    alter table public.checkins
      add constraint checkins_energy_scale_1_10 check (energy between 1 and 10);
  end if;

  if not v_has_battery_10 then
    alter table public.checkins
      add constraint checkins_social_battery_scale_1_10 check (social_battery between 1 and 10);
  end if;

  raise notice 'checkins 1 to 10 scale constraints are in place.';
end;
$$;

commit;
-- <<< END supabase/v2_0_scale_1_10.sql
