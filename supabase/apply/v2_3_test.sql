-- ============================================================
-- GENERATED FILE: supabase/apply/v2_3_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (5):
--   - supabase/tests/v2_3_timeline_test.sql
--   - supabase/tests/v2_3_rituals_test.sql
--   - supabase/tests/v2_3_repair_test.sql
--   - supabase/tests/v2_3_reviews_test.sql
--   - supabase/tests/v2_3_isolation_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_3_timeline_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.1 TIMELINE AND ON THIS DAY TESTS
-- File: supabase/tests/v2_3_timeline_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_today_a date;
  v_entry_id uuid := gen_random_uuid();
  v_locked_letter_id uuid;
  v_unlocked_letter_id uuid;
  v_cnt int;
  v_title text;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_tl_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_tl_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_tl_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Check timeline_entries is in supabase_realtime and no DELETE grant exists
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'timeline_entries';
  if v_cnt <> 1 then
    raise exception 'FAIL: timeline_entries must be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'timeline_entries'
    and grantee = 'authenticated'
    and privilege_type = 'DELETE';
  if v_cnt <> 0 then
    raise exception 'FAIL: timeline_entries must not grant DELETE to authenticated';
  end if;

  -- 2. Seed couple A data as A1
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_today_a := public.couple_today(v_couple_a);

  -- Earlier-year timeline entry for On This Day
  insert into public.timeline_entries (id, couple_id, entry_date, title, body, created_by)
  values (v_entry_id, v_couple_a, (v_today_a - interval '1 year')::date, 'First train ride', 'Clear morning', v_a1);

  -- Locked future letter (must NEVER appear even to sender in timeline_feed)
  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'HIDDEN_LOCKED_TITLE', 'HIDDEN_LOCKED_BODY', v_today_a + 10)
  returning id into v_locked_letter_id;

  -- Unlocked letter (title/body must NEVER appear; only sender + date)
  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'PRIVATE_LETTER_TITLE', 'PRIVATE_LETTER_BODY', v_today_a - 1)
  returning id into v_unlocked_letter_id;

  -- Private Drawer item (must NEVER appear)
  insert into public.vault_items (owner_id, title, notes)
  values (v_a1, 'SECRET_DRAWER_ITEM', 'Hidden gift idea');

  -- Unrevealed daily answer (must NEVER appear)
  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today_a, 'Prompt', v_a1, 'UNREVEALED_ANSWER');

  -- Verify locked letter, drawer item, and unrevealed answer are absent
  select count(*) into v_cnt
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30)
  where ref_id = v_locked_letter_id
     or title ilike '%HIDDEN_LOCKED%'
     or title ilike '%PRIVATE_LETTER%'
     or title ilike '%SECRET_DRAWER%'
     or title ilike '%UNREVEALED_ANSWER%';
  if v_cnt <> 0 then
    raise exception 'FAIL: sensitive data leaked into timeline_feed (%)', v_cnt;
  end if;

  -- Verify unlocked letter shows sender label only
  select tf.title into v_title
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30) tf
  where tf.kind = 'letter'
    and tf.ref_id = v_unlocked_letter_id;
  if v_title <> 'Letter from Timeline A1' then
    raise exception 'FAIL: unexpected unlocked letter timeline title: %', v_title;
  end if;

  -- Verify On This Day returns earlier-year matching calendar day, not today
  select count(*) into v_cnt
  from public.on_this_day(v_today_a)
  where ref_id = v_entry_id;
  if v_cnt <> 1 then
    raise exception 'FAIL: on_this_day missed earlier-year entry';
  end if;

  -- Day after should NOT match that entry
  select count(*) into v_cnt
  from public.on_this_day(v_today_a + 1)
  where ref_id = v_entry_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: on_this_day matched wrong date';
  end if;

  -- Soft delete hides entry from timeline_feed
  update public.timeline_entries set deleted_at = now() where id = v_entry_id;
  select count(*) into v_cnt
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30)
  where ref_id = v_entry_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: soft-deleted entry still appeared in timeline_feed';
  end if;

  -- Hard delete must fail
  v_failed := false;
  begin
    delete from public.timeline_entries where id = v_entry_id;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: hard delete on timeline_entries must fail';
  end if;

  -- Cross-couple B1 sees zero items from couple A
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.timeline_feed('2000-01-01'::date, v_today_a + 30);
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 saw couple A timeline items (%)', v_cnt;
  end if;

  reset role;
  raise notice 'PASS: v2_3_timeline_test.sql passed all assertions';
end $$;

rollback;
-- <<< END supabase/tests/v2_3_timeline_test.sql

-- >>> START supabase/tests/v2_3_rituals_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.2 RITUALS TESTS
-- File: supabase/tests/v2_3_rituals_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_week date := '2026-12-14'; -- Monday
  v_today_a date;
  v_cnt int;
  v_res jsonb;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_rit_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_rit_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_rit_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Ritual B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Realtime check: goodnight_notes IN, weekly_reflections and user_settings OUT
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'goodnight_notes';
  if v_cnt <> 1 then
    raise exception 'FAIL: goodnight_notes must be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('weekly_reflections', 'user_settings');
  if v_cnt <> 0 then
    raise exception 'FAIL: weekly_reflections and user_settings must not be in supabase_realtime';
  end if;

  -- 2. Weekly reflection blind reveal and lock after both submit
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Non-Monday rejected
  v_failed := false;
  begin
    insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
    values (v_couple_a, v_a1, '2026-12-15', 'a', 'b', 'c');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: non-Monday week_start must fail';
  end if;

  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_week, 'Calm dinners', 'Busy week', 'Rest more');

  -- Editable before partner submits
  update public.weekly_reflections
  set intention = 'Protect quiet mornings'
  where user_id = v_a1 and week_start = v_week;

  -- A2 cannot read A1's reflection directly or via RPC before submitting
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.weekly_reflections where user_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'FAIL: A2 directly read A1 weekly reflection';
  end if;

  v_res := public.get_weekly_reflection_pair(v_week);
  if (v_res->>'partner_submitted')::boolean <> true
     or (v_res->>'both_submitted')::boolean <> false
     or (v_res->'partner_reflection') <> 'null'::jsonb then
    raise exception 'FAIL: partner reflection leaked before A2 submitted: %', v_res;
  end if;

  -- A2 submits -> both revealed and locked
  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_week, 'Good walk', 'Late nights', 'Sleep earlier');

  v_res := public.get_weekly_reflection_pair(v_week);
  if (v_res->>'both_submitted')::boolean <> true
     or (v_res->'partner_reflection'->>'went_well') <> 'Calm dinners' then
    raise exception 'FAIL: both reflections should be revealed after both submit: %', v_res;
  end if;

  -- Editing after both submit is blocked (0 rows updated or RLS error)
  update public.weekly_reflections
  set went_well = 'TAMPERED'
  where user_id = v_a2 and week_start = v_week;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL: reflection must be locked after both submit';
  end if;

  -- 3. Goodnight notes and streak across midnight
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_today_a := public.couple_today(v_couple_a);

  -- Old best run of 3 days (today-10, today-9, today-8)
  insert into public.goodnight_notes (couple_id, user_id, night_date, note) values
    (v_couple_a, v_a1, v_today_a - 10, 'Night 1'),
    (v_couple_a, v_a1, v_today_a - 9, 'Night 2'),
    (v_couple_a, v_a1, v_today_a - 8, 'Night 3'),
    (v_couple_a, v_a1, v_today_a - 2, 'Two nights ago'),
    (v_couple_a, v_a1, v_today_a - 1, 'Last night');

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  insert into public.goodnight_notes (couple_id, user_id, night_date, note) values
    (v_couple_a, v_a2, v_today_a - 10, 'Night 1'),
    (v_couple_a, v_a2, v_today_a - 9, 'Night 2'),
    (v_couple_a, v_a2, v_today_a - 8, 'Night 3'),
    (v_couple_a, v_a2, v_today_a - 2, 'Two nights ago'),
    (v_couple_a, v_a2, v_today_a - 1, 'Last night');

  -- Tonight still open -> current run is 2 (anchored at yesterday), best run is 3
  v_res := public.goodnight_streak(v_couple_a);
  if (v_res->>'current_run')::int <> 2 or (v_res->>'best_run')::int <> 3 then
    raise exception 'FAIL: unexpected streak before tonight completes: %', v_res;
  end if;

  -- User settings owner-only
  insert into public.user_settings (user_id, hide_streaks) values (v_a2, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.user_settings where user_id = v_a2;
  if v_cnt <> 0 then
    raise exception 'FAIL: A1 read A2 user_settings';
  end if;

  -- 4. Timezone change test: both_submitted_weekly_reflection refuses cross-couple probe
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  if public.both_submitted_weekly_reflection(v_couple_a, v_week) then
    raise exception 'FAIL: B1 probed couple A weekly reflection state';
  end if;

  reset role;
  raise notice 'PASS: v2_3_rituals_test.sql passed all assertions';
end $$;

rollback;
-- <<< END supabase/tests/v2_3_rituals_test.sql

-- >>> START supabase/tests/v2_3_repair_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.4 REPAIR TESTS
-- File: supabase/tests/v2_3_repair_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- Tests every state transition and every RLS/privacy rule.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_thread public.repair_threads;
  v_thread_2 public.repair_threads;
  v_today_a date;
  v_res jsonb;
  v_cnt int;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_rep_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Repair A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_rep_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Repair A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_rep_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Repair B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Verify NONE of the Repair tables are in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('repair_threads', 'repair_entries', 'repair_confirmations');
  if v_cnt <> 0 then
    raise exception 'FAIL: Repair tables must never be in supabase_realtime';
  end if;

  -- 2. Verify no direct write grants for authenticated or any grant for anon
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('repair_threads', 'repair_entries', 'repair_confirmations')
    and (
      grantee = 'anon'
      or (grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
    );
  if v_cnt <> 0 then
    raise exception 'FAIL: unexpected grants on Repair tables (%)', v_cnt;
  end if;

  -- 3. Start thread (1 hour cooling off); reject invalid hour choice and second open thread
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_today_a := public.couple_today(v_couple_a);

  v_failed := false;
  begin
    perform public.start_repair_thread(2);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: start_repair_thread must reject invalid cooling hours';
  end if;

  v_thread := public.start_repair_thread(1);
  if v_thread.status <> 'cooling_off' then
    raise exception 'FAIL: new repair thread should start in cooling_off';
  end if;

  v_failed := false;
  begin
    perform public.start_repair_thread(6);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: only one open repair thread allowed per couple';
  end if;

  -- Writing before cooling_until must fail
  v_failed := false;
  begin
    perform public.submit_repair_entry(v_thread.id, 'Too early', 'Need pause');
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: entry must be blocked during cooling_off';
  end if;

  -- Advance cooling_until into the past as owner/postgres to test writing phase
  reset role;
  update public.repair_threads set cooling_until = now() - interval '1 minute' where id = v_thread.id;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);

  -- A1 submits first entry -> status = writing, partner cannot see it
  v_res := public.submit_repair_entry(v_thread.id, 'Felt rushed', 'More time to answer');
  if (v_res->>'status') <> 'writing' or (v_res->>'both_submitted')::boolean <> false then
    raise exception 'FAIL: expected writing after first entry: %', v_res;
  end if;

  -- Proposing step before reveal must fail
  v_failed := false;
  begin
    perform public.propose_repair_step(v_thread.id, 'Check in Sunday', v_today_a + 3);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: propose_repair_step must fail before reveal';
  end if;

  -- A2 checks direct select and RPC before submitting -> cannot see A1 text
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.repair_entries where thread_id = v_thread.id;
  if v_cnt <> 0 then
    raise exception 'FAIL: A2 directly read A1 repair entry';
  end if;

  v_res := public.get_repair_thread_state(v_thread.id);
  if (v_res->>'partner_submitted')::boolean <> true
     or (v_res->>'both_submitted')::boolean <> false
     or (v_res->'partner_entry') <> 'null'::jsonb then
    raise exception 'FAIL: A1 repair entry leaked via RPC: %', v_res;
  end if;

  -- A2 submits second entry -> revealed
  v_res := public.submit_repair_entry(v_thread.id, 'Missed the cue', 'Clear signal');
  if (v_res->>'status') <> 'revealed' or (v_res->>'both_submitted')::boolean <> true then
    raise exception 'FAIL: expected revealed after both submit: %', v_res;
  end if;

  v_res := public.get_repair_thread_state(v_thread.id);
  if (v_res->'partner_entry'->>'what_happened') <> 'Felt rushed' then
    raise exception 'FAIL: partner entry missing after reveal: %', v_res;
  end if;

  -- revisit_on bounds (1 to 30 days)
  v_failed := false;
  begin
    perform public.propose_repair_step(v_thread.id, 'Step', v_today_a);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: revisit_on today must fail';
  end if;

  v_failed := false;
  begin
    perform public.propose_repair_step(v_thread.id, 'Step', v_today_a + 31);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: revisit_on +31 must fail';
  end if;

  v_thread := public.propose_repair_step(v_thread.id, 'Talk over dinner Sunday', v_today_a + 7);
  if v_thread.status <> 'revealed' then
    raise exception 'FAIL: step should stay revealed until partner confirms';
  end if;

  -- A1 confirms -> agreed
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_thread := public.confirm_repair_step(v_thread.id);
  if v_thread.status <> 'agreed' then
    raise exception 'FAIL: thread should become agreed after both confirm';
  end if;

  -- Record outcome -> closed
  v_thread := public.record_repair_outcome(v_thread.id, 'worked');
  if v_thread.status <> 'closed' or v_thread.outcome <> 'worked' then
    raise exception 'FAIL: expected closed/worked after outcome';
  end if;

  -- New thread can be opened and abandoned by partner with no explanation
  v_thread_2 := public.start_repair_thread(6);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  v_thread_2 := public.abandon_repair_thread(v_thread_2.id);
  if v_thread_2.status <> 'abandoned' then
    raise exception 'FAIL: expected abandoned status';
  end if;

  -- Cross-couple B1 blocked
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  v_failed := false;
  begin
    perform public.get_repair_thread_state(v_thread.id);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 read couple A repair thread state';
  end if;

  reset role;
  raise notice 'PASS: v2_3_repair_test.sql passed all assertions';
end $$;

rollback;
-- <<< END supabase/tests/v2_3_repair_test.sql

-- >>> START supabase/tests/v2_3_reviews_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.5 MONTHLY REVIEW AND AGREEMENTS TESTS
-- File: supabase/tests/v2_3_reviews_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_month date := '2026-12-01';
  v_ag_1 public.agreements;
  v_ag_2 public.agreements;
  v_res jsonb;
  v_cnt int;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_rev_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_rev_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_rev_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Monthly reviews blind reveal and lock
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_failed := false;
  begin
    insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
    values (v_couple_a, v_a1, '2026-12-05', 'a', 'b', 'c');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: month must be first day of month';
  end if;

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_month, 'Steady routine', 'Travel delays', 'More offline evenings');

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  v_res := public.get_monthly_review_pair(v_month);
  if (v_res->>'partner_submitted')::boolean <> true
     or (v_res->>'both_submitted')::boolean <> false
     or (v_res->'partner_review') <> 'null'::jsonb then
    raise exception 'FAIL: partner review leaked before A2 submitted: %', v_res;
  end if;

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_month, 'Shared meals', 'Work crunch', 'Cook together Fridays');

  v_res := public.get_monthly_review_pair(v_month);
  if (v_res->>'both_submitted')::boolean <> true
     or (v_res->'partner_review'->>'went_well') <> 'Steady routine' then
    raise exception 'FAIL: monthly review pair did not reveal: %', v_res;
  end if;

  update public.monthly_reviews set went_well = 'TAMPERED' where user_id = v_a2 and month = v_month;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL: monthly review must lock after both submit';
  end if;

  -- 2. Agreements require both confirmations to become active
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_ag_1 := public.create_agreement('Phone-free dinners', 'Keep phones aside during dinner.', '2027-01-31');
  if v_ag_1.status <> 'draft' or v_ag_1.agreed_on is not null then
    raise exception 'FAIL: agreement must start as draft until both confirm';
  end if;

  -- Confirming again by creator does not activate it
  v_ag_1 := public.confirm_agreement(v_ag_1.id);
  if v_ag_1.status <> 'draft' then
    raise exception 'FAIL: single partner confirmation must not activate agreement';
  end if;

  -- Partner confirms -> active
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  v_ag_1 := public.confirm_agreement(v_ag_1.id);
  if v_ag_1.status <> 'active' or v_ag_1.agreed_on is null then
    raise exception 'FAIL: agreement should become active after both confirm';
  end if;

  -- Supersede with new version -> old marked reviewed once both confirm
  v_ag_2 := public.create_agreement('Phone-free meals', 'Keep phones aside at dinner and Sunday breakfast.', '2027-02-28', v_ag_1.id);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_ag_2 := public.confirm_agreement(v_ag_2.id);
  if v_ag_2.status <> 'active' then
    raise exception 'FAIL: revised agreement did not activate';
  end if;

  select count(*) into v_cnt from public.agreements where id = v_ag_1.id and status = 'reviewed';
  if v_cnt <> 1 then
    raise exception 'FAIL: superseded agreement should be marked reviewed';
  end if;

  -- Retire revised agreement
  v_ag_2 := public.retire_agreement(v_ag_2.id);
  if v_ag_2.status <> 'retired' then
    raise exception 'FAIL: retire_agreement did not persist retired status';
  end if;

  -- Cross-couple B1 blocked
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  if public.both_submitted_monthly_review(v_couple_a, v_month) then
    raise exception 'FAIL: B1 probed couple A monthly review';
  end if;

  reset role;
  raise notice 'PASS: v2_3_reviews_test.sql passed all assertions';
end $$;

rollback;
-- <<< END supabase/tests/v2_3_reviews_test.sql

-- >>> START supabase/tests/v2_3_isolation_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2.3.6 CROSS-COUPLE ISOLATION & REALTIME AUDIT
-- File: supabase/tests/v2_3_isolation_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- Attacks every Stage 2.3 table (select, insert, update, delete) from another
-- couple and confirms no blind or sensitive table is in supabase_realtime.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_tl_id uuid := gen_random_uuid();
  v_thread public.repair_threads;
  v_ag public.agreements;
  v_cnt int;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_iso_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Iso A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_iso_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Iso A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_iso_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Iso B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Global Realtime audit: NO blind or sensitive table may be published
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in (
      'weekly_reflections',
      'monthly_reviews',
      'user_settings',
      'repair_threads',
      'repair_entries',
      'repair_confirmations',
      'accord_votes',
      'attunement_answers',
      'events',
      'model_consent'
    );
  if v_cnt <> 0 then
    raise exception 'FAIL: blind/sensitive table found in supabase_realtime (%)', v_cnt;
  end if;

  -- 2. anon must have zero table grants on all Stage 2.3 tables
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name in (
      'timeline_entries',
      'weekly_reflections',
      'goodnight_notes',
      'user_settings',
      'repair_threads',
      'repair_entries',
      'repair_confirmations',
      'monthly_reviews',
      'agreements',
      'agreement_confirmations'
    );
  if v_cnt <> 0 then
    raise exception 'FAIL: anon holds grants on Stage 2.3 tables (%)', v_cnt;
  end if;

  -- 3. Seed one row in every Stage 2.3 table as couple A
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.timeline_entries (id, couple_id, entry_date, title, body, created_by)
  values (v_tl_id, v_couple_a, '2026-12-10', 'Quiet lunch', 'Notes', v_a1);

  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a1, '2026-12-14', 'a', 'b', 'c');

  insert into public.goodnight_notes (couple_id, user_id, night_date, note)
  values (v_couple_a, v_a1, '2026-12-15', 'Rest well');

  insert into public.user_settings (user_id, hide_streaks)
  values (v_a1, true);

  v_thread := public.start_repair_thread(1);

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a1, '2026-12-01', 'a', 'b', 'c');

  v_ag := public.create_agreement('Check in weekly', 'Ten minutes Sunday.', '2027-01-31');

  -- 4. Attack from Couple B (B1) across every table
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);

  -- SELECT attacks must all return 0 rows
  if (select count(*) from public.timeline_entries where couple_id = v_couple_a) <> 0
     or (select count(*) from public.weekly_reflections where couple_id = v_couple_a) <> 0
     or (select count(*) from public.goodnight_notes where couple_id = v_couple_a) <> 0
     or (select count(*) from public.user_settings where user_id = v_a1) <> 0
     or (select count(*) from public.repair_threads where couple_id = v_couple_a) <> 0
     or (select count(*) from public.repair_entries where thread_id = v_thread.id) <> 0
     or (select count(*) from public.repair_confirmations where thread_id = v_thread.id) <> 0
     or (select count(*) from public.monthly_reviews where couple_id = v_couple_a) <> 0
     or (select count(*) from public.agreements where couple_id = v_couple_a) <> 0
     or (select count(*) from public.agreement_confirmations where agreement_id = v_ag.id) <> 0
  then
    raise exception 'FAIL: B1 selected couple A rows in Stage 2.3 table';
  end if;

  -- UPDATE attacks must affect 0 rows (or fail with insufficient_privilege)
  update public.timeline_entries set title = 'X' where id = v_tl_id;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL: B1 updated timeline_entries'; end if;

  update public.weekly_reflections set went_well = 'X' where couple_id = v_couple_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL: B1 updated weekly_reflections'; end if;

  update public.goodnight_notes set note = 'X' where couple_id = v_couple_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL: B1 updated goodnight_notes'; end if;

  update public.user_settings set hide_streaks = false where user_id = v_a1;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL: B1 updated user_settings'; end if;

  update public.monthly_reviews set went_well = 'X' where couple_id = v_couple_a;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then raise exception 'FAIL: B1 updated monthly_reviews'; end if;

  -- INSERT attacks into couple A must fail
  v_failed := false;
  begin
    insert into public.timeline_entries (couple_id, entry_date, title, created_by)
    values (v_couple_a, '2026-12-10', 'Bad', v_b1);
  exception when insufficient_privilege or check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 inserted into couple A timeline_entries'; end if;

  v_failed := false;
  begin
    insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
    values (v_couple_a, v_b1, '2026-12-14', 'a', 'b', 'c');
  exception when insufficient_privilege or check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 inserted into couple A weekly_reflections'; end if;

  v_failed := false;
  begin
    insert into public.goodnight_notes (couple_id, user_id, night_date, note)
    values (v_couple_a, v_b1, '2026-12-16', 'Bad');
  exception when insufficient_privilege or check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 inserted into couple A goodnight_notes'; end if;

  v_failed := false;
  begin
    insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
    values (v_couple_a, v_b1, '2026-12-01', 'a', 'b', 'c');
  exception when insufficient_privilege or check_violation then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 inserted into couple A monthly_reviews'; end if;

  -- Direct DELETE attack on timeline_entries must fail
  v_failed := false;
  begin
    delete from public.timeline_entries where id = v_tl_id;
  exception when insufficient_privilege then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 deleted timeline_entries'; end if;

  -- Cross-couple RPC attacks must fail
  v_failed := false;
  begin
    perform public.confirm_agreement(v_ag.id);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 confirmed couple A agreement'; end if;

  v_failed := false;
  begin
    perform public.abandon_repair_thread(v_thread.id);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'FAIL: B1 abandoned couple A repair thread'; end if;

  reset role;
  raise notice 'PASS: v2_3_isolation_test.sql passed all assertions';
end $$;

rollback;
-- <<< END supabase/tests/v2_3_isolation_test.sql
