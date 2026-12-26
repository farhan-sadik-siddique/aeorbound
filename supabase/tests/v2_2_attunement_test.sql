-- ============================================================
-- AEORBOUND: STAGE 2.2.3 ATTUNEMENT TESTS
-- File: supabase/tests/v2_2_attunement_test.sql
--
-- Runs entirely inside a transaction ending with ROLLBACK.
-- Uses synthetic users on @example.invalid only; leaves zero rows behind.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_cnt int;
  v_missing_sp int;
  v_bad_grants int;
  v_failed boolean;
  v_res jsonb;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v22_att_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Attune A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v22_att_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Attune A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v22_att_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Attune B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. SECURITY DEFINER search_path check
  select count(*) into v_missing_sp
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('submit_attunement_guess', 'attunement_partner_ready_questions')
    and (
      not p.prosecdef
      or not coalesce('search_path=public, pg_temp' = any(p.proconfig), false)
    );
  if v_missing_sp <> 0 then
    raise exception 'FAIL: Attunement RPC missing SECURITY DEFINER or search_path';
  end if;

  -- 2. Realtime publication check (neither table may be published)
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('attunement_answers', 'attunement_guesses');
  if v_cnt <> 0 then
    raise exception 'FAIL: Attunement tables must not be in supabase_realtime';
  end if;

  -- 3. Grant checks: anon has none; authenticated cannot insert/update/delete guesses directly
  select count(*) into v_bad_grants
  from information_schema.role_table_grants
  where table_schema = 'public'
    and (
      (grantee = 'anon' and table_name in ('attunement_answers', 'attunement_guesses'))
      or (grantee = 'authenticated' and table_name = 'attunement_answers' and privilege_type = 'DELETE')
      or (grantee = 'authenticated' and table_name = 'attunement_guesses' and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
    );
  if v_bad_grants <> 0 then
    raise exception 'FAIL: unexpected grants on Attunement tables (%)', v_bad_grants;
  end if;

  -- 4. A1 saves an answer about themselves
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.attunement_answers (couple_id, subject_id, question_id, answer_option)
  values (v_couple_a, v_a1, 'aq_01', 2);

  -- A1 cannot guess their own answer
  v_failed := false;
  begin
    perform public.submit_attunement_guess(v_a1, 'aq_01', 2::smallint);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: self-guess must be rejected';
  end if;

  -- 5. A2 cannot read or modify A1's answer directly
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attunement_answers where subject_id = v_a1;
  if v_cnt <> 0 then
    raise exception 'FAIL: A2 must not read A1 attunement_answers, saw %', v_cnt;
  end if;

  -- Ready questions RPC reveals question_id only (no answer_option)
  select count(*) into v_cnt
  from public.attunement_partner_ready_questions()
  where question_id = 'aq_01';
  if v_cnt <> 1 then
    raise exception 'FAIL: A2 should see aq_01 as ready to guess';
  end if;

  -- Direct insert into attunement_guesses must fail
  v_failed := false;
  begin
    insert into public.attunement_guesses (
      couple_id, guesser_id, subject_id, question_id, round, guess_option, correct
    ) values (v_couple_a, v_a2, v_a1, 'aq_01', 1, 2, true);
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: direct insert into attunement_guesses must fail';
  end if;

  -- Unanswered question rejected
  v_failed := false;
  begin
    perform public.submit_attunement_guess(v_a1, 'aq_99', 1::smallint);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: unanswered question must be rejected';
  end if;

  -- Out-of-range option rejected
  v_failed := false;
  begin
    perform public.submit_attunement_guess(v_a1, 'aq_01', 4::smallint);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: option 4 must be rejected';
  end if;

  -- Round 1: wrong guess
  v_res := public.submit_attunement_guess(v_a1, 'aq_01', 0::smallint);
  if (v_res->>'correct')::boolean <> false or (v_res->>'answer_option')::int <> 2 or (v_res->>'round')::int <> 1 then
    raise exception 'FAIL: unexpected round 1 result: %', v_res;
  end if;

  -- Round 2: right guess
  v_res := public.submit_attunement_guess(v_a1, 'aq_01', 2::smallint);
  if (v_res->>'correct')::boolean <> true or (v_res->>'answer_option')::int <> 2 or (v_res->>'round')::int <> 2 then
    raise exception 'FAIL: unexpected round 2 result: %', v_res;
  end if;

  -- Both A1 and A2 can read guesses
  select count(*) into v_cnt from public.attunement_guesses where couple_id = v_couple_a;
  if v_cnt <> 2 then
    raise exception 'FAIL: A2 expected 2 guesses, got %', v_cnt;
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.attunement_guesses where couple_id = v_couple_a;
  if v_cnt <> 2 then
    raise exception 'FAIL: A1 expected 2 guesses, got %', v_cnt;
  end if;

  -- 6. Cross-couple isolation for B1
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attunement_answers where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A attunement_answers';
  end if;

  select count(*) into v_cnt from public.attunement_guesses where couple_id = v_couple_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A attunement_guesses';
  end if;

  select count(*) into v_cnt from public.attunement_partner_ready_questions();
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 saw couple A ready questions';
  end if;

  v_failed := false;
  begin
    perform public.submit_attunement_guess(v_a1, 'aq_01', 2::smallint);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 must not guess couple A answer';
  end if;

  reset role;
  raise notice 'PASS: v2_2_attunement_test.sql passed all assertions';
end $$;

rollback;
