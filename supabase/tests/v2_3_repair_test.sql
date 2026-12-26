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
