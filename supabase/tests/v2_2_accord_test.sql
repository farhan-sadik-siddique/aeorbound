-- ============================================================
-- AEORBOUND: STAGE 2.2.2 ACCORD TESTS
-- File: supabase/tests/v2_2_accord_test.sql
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
  v_session_a uuid;
  v_item_1 uuid;
  v_item_2 uuid;
  v_item_3 uuid;
  v_cnt int;
  v_failed boolean;
  v_my_vote text;
  v_partner_voted boolean;
  v_matched boolean;
  v_missing_sp int;
  v_bad_grants int;
  v_closed public.accord_sessions;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v22_acc_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Accord A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v22_acc_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Accord A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v22_acc_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Accord B1"}'::jsonb, now(), now()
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
    and p.proname in ('accord_results', 'close_accord_session')
    and (
      not p.prosecdef
      or not coalesce('search_path=public, pg_temp' = any(p.proconfig), false)
    );
  if v_missing_sp <> 0 then
    raise exception 'FAIL: Accord RPC missing SECURITY DEFINER or search_path';
  end if;

  -- 2. Realtime publication check (accord_votes MUST NOT be published)
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('accord_sessions', 'accord_items', 'accord_votes');
  if v_cnt <> 0 then
    raise exception 'FAIL: Accord tables must not be in supabase_realtime';
  end if;

  -- 3. Grant checks: anon has none; authenticated has no delete on accord tables
  select count(*) into v_bad_grants
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('accord_sessions', 'accord_items', 'accord_votes')
    and (
      grantee = 'anon'
      or (grantee = 'authenticated' and privilege_type = 'DELETE')
    );
  if v_bad_grants <> 0 then
    raise exception 'FAIL: unexpected grants on Accord tables (%)', v_bad_grants;
  end if;

  -- 4. A1 creates session and adds items (including normalized duplicate test)
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.accord_sessions (couple_id, kind, title, created_by)
  values (v_couple_a, 'cafe', 'Friday coffee', v_a1)
  returning id into v_session_a;

  insert into public.accord_items (session_id, label, normalized_label, added_by)
  values (v_session_a, '  Corner  Roasters ', '', v_a1)
  returning id into v_item_1;

  insert into public.accord_items (session_id, label, normalized_label, added_by)
  values (v_session_a, 'River Terrace', '', v_a1)
  returning id into v_item_2;

  insert into public.accord_items (session_id, label, normalized_label, added_by)
  values (v_session_a, 'Late Bookshop', '', v_a1)
  returning id into v_item_3;

  v_failed := false;
  begin
    insert into public.accord_items (session_id, label, normalized_label, added_by)
    values (v_session_a, 'corner roasters', '', v_a1);
  exception when unique_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: normalized duplicate Accord item should fail';
  end if;

  -- A1 votes yes on item_1, no on item_2, leaves item_3 unvoted
  insert into public.accord_votes (item_id, voter_id, vote) values
    (v_item_1, v_a1, 'yes'),
    (v_item_2, v_a1, 'no');

  -- A1 updates own vote while open (yes -> no -> yes)
  update public.accord_votes set vote = 'no' where item_id = v_item_1 and voter_id = v_a1;
  update public.accord_votes set vote = 'yes' where item_id = v_item_1 and voter_id = v_a1;

  -- 5. Blind vote rule: A2 cannot read A1 rows from accord_votes
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.accord_votes where item_id in (v_item_1, v_item_2);
  if v_cnt <> 0 then
    raise exception 'FAIL: A2 must not see A1 rows in accord_votes, saw %', v_cnt;
  end if;

  -- A2 checks accord_results before voting: item_2 (A1=no) must look identical to item_1 (A1=yes)
  select r.my_vote, r.partner_voted, r.matched
    into v_my_vote, v_partner_voted, v_matched
  from public.accord_results(v_session_a) r
  where r.item_id = v_item_2;
  if v_my_vote is not null or not v_partner_voted or v_matched then
    raise exception 'FAIL: item_2 leaked vote state before A2 voted';
  end if;

  -- A2 votes yes on item_1 (mutual match) and yes on item_2 (partner said no -> still unmatched)
  insert into public.accord_votes (item_id, voter_id, vote) values
    (v_item_1, v_a2, 'yes'),
    (v_item_2, v_a2, 'yes');

  select r.my_vote, r.partner_voted, r.matched
    into v_my_vote, v_partner_voted, v_matched
  from public.accord_results(v_session_a) r
  where r.item_id = v_item_1;
  if v_my_vote <> 'yes' or not v_partner_voted or not v_matched then
    raise exception 'FAIL: item_1 should be a mutual match';
  end if;

  select r.my_vote, r.partner_voted, r.matched
    into v_my_vote, v_partner_voted, v_matched
  from public.accord_results(v_session_a) r
  where r.item_id = v_item_2;
  if v_my_vote <> 'yes' or not v_partner_voted or v_matched then
    raise exception 'FAIL: item_2 must not match when partner voted no';
  end if;

  select r.partner_voted, r.matched
    into v_partner_voted, v_matched
  from public.accord_results(v_session_a) r
  where r.item_id = v_item_3;
  if v_partner_voted or v_matched then
    raise exception 'FAIL: item_3 should show partner_voted=false';
  end if;

  -- 6. Cross-couple isolation for B1
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);

  select count(*) into v_cnt from public.accord_sessions where id = v_session_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A accord_sessions';
  end if;

  select count(*) into v_cnt from public.accord_items where session_id = v_session_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A accord_items';
  end if;

  v_failed := false;
  begin
    perform * from public.accord_results(v_session_a);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 called accord_results on couple A session';
  end if;

  v_failed := false;
  begin
    insert into public.accord_items (session_id, label, normalized_label, added_by)
    values (v_session_a, 'Intrusion', '', v_b1);
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 inserted item into couple A session';
  end if;

  v_failed := false;
  begin
    insert into public.accord_votes (item_id, voter_id, vote)
    values (v_item_1, v_b1, 'yes');
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 voted on couple A item';
  end if;

  -- 7. Close session: non-match rejected, mutual match accepted
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);

  v_failed := false;
  begin
    perform public.close_accord_session(v_session_a, v_item_2);
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: close_accord_session must reject non-matched item';
  end if;

  v_closed := public.close_accord_session(v_session_a, v_item_1);
  if v_closed.status <> 'closed' or v_closed.chosen_item_id <> v_item_1 then
    raise exception 'FAIL: close_accord_session did not persist closed state';
  end if;

  -- Voting and adding items after close must fail
  v_failed := false;
  begin
    insert into public.accord_votes (item_id, voter_id, vote)
    values (v_item_3, v_a1, 'yes');
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: voting after session close should fail';
  end if;

  v_failed := false;
  begin
    insert into public.accord_items (session_id, label, normalized_label, added_by)
    values (v_session_a, 'Too late', '', v_a1);
  exception when insufficient_privilege or check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: adding item after session close should fail';
  end if;

  reset role;
  raise notice 'PASS: v2_2_accord_test.sql passed all assertions';
end $$;

rollback;
