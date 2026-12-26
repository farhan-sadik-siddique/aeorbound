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
