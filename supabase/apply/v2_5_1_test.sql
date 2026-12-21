-- ============================================================
-- GENERATED FILE: supabase/apply/v2_5_1_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v2_5_1_hardening_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_5_1_hardening_test.sql
-- ============================================================
-- AEORBOUND: TRANSACTIONAL TEST FOR STAGE 2.5.1 BLIND-REVEAL HARDENING
-- File: supabase/tests/v2_5_1_hardening_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_couple_a uuid := gen_random_uuid();
  v_today_a date;
  v_row_count int;
  v_ans_id uuid;
begin
  -- Seed synthetic auth users (matches v2_3_timeline_test.sql / v2_5_search_test.sql)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'h251_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"H1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'h251_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"H2"}'::jsonb, now(), now()
    );

  insert into public.profiles (id, display_name)
  values (v_a1, 'H1'), (v_a2, 'H2')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone)
  values (v_couple_a, 'Asia/Dhaka');

  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'Hardening Test Space')
  on conflict (couple_id) do nothing;

  insert into public.couple_members (couple_id, user_id)
  values (v_couple_a, v_a1), (v_couple_a, v_a2);

  -- Switch to Partner A authenticated session before calling couple_today()
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text,
    true
  );
  set local role authenticated;

  v_today_a := public.couple_today(v_couple_a);
  if v_today_a is null then
    raise exception 'Expected non-null couple_today for Partner A';
  end if;

  -- 1. Partner A inserts daily_answer and CAN update before Partner B answers
  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today_a, 'Test prompt', v_a1, 'Initial answer')
  returning id into v_ans_id;

  update public.daily_answers
  set answer = 'Edited before reveal'
  where id = v_ans_id;
  get diagnostics v_row_count = row_count;
  if v_row_count <> 1 then
    raise exception 'Expected Partner A to update daily_answer before partner answers (got %)', v_row_count;
  end if;

  -- 2. Partner A inserts attunement answer and CAN update before Partner B guesses
  insert into public.attunement_answers (couple_id, subject_id, question_id, answer_option)
  values (v_couple_a, v_a1, 'q_hardening_1', 1);

  update public.attunement_answers
  set answer_option = 2
  where subject_id = v_a1 and question_id = 'q_hardening_1';
  get diagnostics v_row_count = row_count;
  if v_row_count <> 1 then
    raise exception 'Expected Partner A to update attunement_answers before guess (got %)', v_row_count;
  end if;

  -- 3. Switch to Partner B and submit daily_answer + attunement guess
  reset role;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text,
    true
  );
  set local role authenticated;

  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today_a, 'Test prompt', v_a2, 'Partner B answer');

  insert into public.attunement_guesses (couple_id, guesser_id, subject_id, question_id, round, guess_option, correct)
  values (v_couple_a, v_a2, v_a1, 'q_hardening_1', 1, 2, true);

  -- 4. Switch back to Partner A: UPDATE and DELETE on daily_answers MUST affect 0 rows
  reset role;
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text,
    true
  );
  set local role authenticated;

  update public.daily_answers
  set answer = 'Tampered after reveal'
  where id = v_ans_id;
  get diagnostics v_row_count = row_count;
  if v_row_count <> 0 then
    raise exception 'SECURITY FAILURE: Partner A updated daily_answer after reveal';
  end if;

  delete from public.daily_answers
  where id = v_ans_id;
  get diagnostics v_row_count = row_count;
  if v_row_count <> 0 then
    raise exception 'SECURITY FAILURE: Partner A deleted daily_answer after reveal';
  end if;

  -- 5. Partner A MUST be blocked from updating attunement_answers after Partner B guessed
  update public.attunement_answers
  set answer_option = 3
  where subject_id = v_a1 and question_id = 'q_hardening_1';
  get diagnostics v_row_count = row_count;
  if v_row_count <> 0 then
    raise exception 'SECURITY FAILURE: Partner A updated attunement_answers after partner guess';
  end if;

  reset role;
  raise notice 'v2_5_1_hardening_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v2_5_1_hardening_test.sql
