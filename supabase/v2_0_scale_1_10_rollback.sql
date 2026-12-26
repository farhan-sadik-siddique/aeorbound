-- ============================================================
-- AEORBOUND: STAGE 2.0 PULSE SCALE 1 TO 10 ROLLBACK
-- File: supabase/v2_0_scale_1_10_rollback.sql
--
-- WARNING: Rolling back from 1..10 to 1..5 loses precision (detail).
-- Values are converted with greatest(1, round(value / 2.0))::int, so
-- distinct values such as 5 and 6 or 7 and 8 collapse onto the same
-- integer. Idempotent: safe to run once or re-run.
-- ============================================================

begin;

do $$
declare
  v_has_new boolean;
  v_new_constraints text[];
  v_con text;
  v_has_old_mood boolean;
  v_has_old_energy boolean;
  v_has_old_battery boolean;
  v_updated_rows int := 0;
begin
  select array_agg(conname order by conname)
  into v_new_constraints
  from pg_constraint
  where conrelid = 'public.checkins'::regclass
    and contype = 'c'
    and conname in (
      'checkins_mood_scale_1_10',
      'checkins_energy_scale_1_10',
      'checkins_social_battery_scale_1_10'
    );

  v_has_new := coalesce(array_length(v_new_constraints, 1), 0) > 0;

  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_mood_check'
  ) into v_has_old_mood;

  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_energy_check'
  ) into v_has_old_energy;

  select exists (
    select 1 from pg_constraint
    where conrelid = 'public.checkins'::regclass
      and contype = 'c'
      and conname = 'checkins_social_battery_check'
  ) into v_has_old_battery;

  if not v_has_new and v_has_old_mood and v_has_old_energy and v_has_old_battery then
    raise notice 'checkins 1 to 10 scale rollback already applied; no changes made.';
    return;
  end if;

  if v_has_new then
    foreach v_con in array v_new_constraints loop
      execute format('alter table public.checkins drop constraint %I', v_con);
    end loop;

    update public.checkins
    set
      mood = greatest(1, round(mood / 2.0))::int,
      energy = greatest(1, round(energy / 2.0))::int,
      social_battery = greatest(1, round(social_battery / 2.0))::int;
    get diagnostics v_updated_rows = row_count;
    raise notice 'Converted % checkins row(s) back to 1 to 5 (precision lost).', v_updated_rows;
  end if;

  if not v_has_old_mood then
    alter table public.checkins
      add constraint checkins_mood_check check (mood between 1 and 5);
  end if;

  if not v_has_old_energy then
    alter table public.checkins
      add constraint checkins_energy_check check (energy between 1 and 5);
  end if;

  if not v_has_old_battery then
    alter table public.checkins
      add constraint checkins_social_battery_check check (social_battery between 1 and 5);
  end if;

  raise notice 'checkins 1 to 5 constraints restored.';
end;
$$;

commit;
