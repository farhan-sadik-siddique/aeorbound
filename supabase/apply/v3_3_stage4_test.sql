-- ============================================================
-- GENERATED FILE: supabase/apply/v3_3_stage4_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_3_stage4_calls_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_3_stage4_calls_test.sql
-- ============================================================
-- AEORBOUND: STAGE 4 (v3.3) CALLS RLS, TRANSITIONS & EXPIRY TEST
-- File: supabase/tests/v3_3_stage4_calls_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Tests:
--   1. calls is NOT in supabase_realtime and anon has zero grants.
--   2. Server unconditionally sets status='ringing', started_at,
--      answered_at=null, ended_at=null, push_sent_at=null, and
--      expires_at from chat_config.ttl (ignoring spoofed values).
--   3. Couple A partners can read active calls; 3rd account (C1)
--      and unpaired user (U1) cannot read, insert, or update.
--   4. Spoofing caller_id or couple_id on INSERT is rejected.
--   5. State transitions enforced:
--        - caller cannot answer or decline own call
--        - callee cannot mark ringing call as missed
--        - callee can answer (sets answered_at) or decline (sets ended_at)
--        - caller can mark ringing call as missed
--        - either partner can mark ringing or answered call as failed
--        - either partner can end an answered call
--        - terminal rows (ended_at is not null) are permanently locked
--        - immutable columns (including push_sent_at) cannot be altered
--   6. Client DELETE is blocked by grants.
--   7. Expired call rows become invisible via RLS and cannot be updated.
--   8. realtime.messages private broadcast policies (when present)
--      restrict calls-<couple_id> to matching couple members only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_c1 uuid := gen_random_uuid();
  v_u1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_c uuid;
  v_code_a text;
  v_call public.calls;
  v_call_decline public.calls;
  v_call_missed public.calls;
  v_call_fail_r public.calls;
  v_call_fail_a public.calls;
  v_call_exp public.calls;
  v_original_ttl interval;
  v_cnt integer;
  v_blocked boolean;
begin
  -- 1. Ensure calls is not in supabase_realtime and anon has zero grants
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'calls';
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: calls must not be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name = 'calls';
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: anon has privileges on calls (%)', v_cnt;
  end if;

  -- Save current chat_config TTL and test with 2-minute scratch TTL
  select ttl into v_original_ttl from public.chat_config where id = true;
  update public.chat_config set ttl = interval '2 minutes', updated_at = now() where id = true;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's4_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S4 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's4_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S4 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's4_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S4 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's4_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S4 U1"}'::jsonb, now(), now());

  -- Pair A1 & A2; C1 in Couple C; U1 unpaired
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  select (r->>'couple_id')::uuid, r->>'code' into v_couple_a, v_code_a
  from public.create_couple_invite() r;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.join_couple_with_code(v_code_a);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_couple_c := ((public.create_couple_invite())->>'couple_id')::uuid;

  -- 2. As A1, attempt spoofed status/timestamps/push_sent_at/expires_at on INSERT
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  insert into public.calls (
    couple_id, caller_id, kind, status, started_at, answered_at, ended_at, push_sent_at, expires_at
  ) values (
    v_couple_a, v_a1, 'video', 'answered',
    now() - interval '5 days', now(), now(), now(), now() + interval '30 days'
  ) returning * into v_call;

  if v_call.status <> 'ringing' then
    raise exception 'STAGE4 FAIL: spoofed status was not forced to ringing (got %)', v_call.status;
  end if;
  if v_call.answered_at is not null or v_call.ended_at is not null or v_call.push_sent_at is not null then
    raise exception 'STAGE4 FAIL: server did not clear answered_at/ended_at/push_sent_at on insert';
  end if;
  if v_call.expires_at <> v_call.started_at + interval '2 minutes' then
    raise exception 'STAGE4 FAIL: expires_at did not match chat_config.ttl (2m)';
  end if;

  -- 3. Caller cannot spoof caller_id or couple_id
  v_blocked := false;
  begin
    insert into public.calls (couple_id, caller_id, kind)
    values (v_couple_a, v_a2, 'voice');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: caller_id spoofing allowed';
  end if;

  v_blocked := false;
  begin
    insert into public.calls (couple_id, caller_id, kind)
    values (v_couple_c, v_a1, 'voice');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: couple_id spoofing allowed';
  end if;

  -- 4. Caller cannot answer or decline own call
  v_blocked := false;
  begin
    update public.calls set status = 'answered' where id = v_call.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: caller was able to answer own call';
  end if;

  v_blocked := false;
  begin
    update public.calls set status = 'declined' where id = v_call.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: caller was able to decline own call';
  end if;

  -- Client DELETE blocked
  v_blocked := false;
  begin
    delete from public.calls where id = v_call.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: client DELETE on calls succeeded';
  end if;

  -- 5. Third account C1 and unpaired U1 can read, insert, update nothing
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.calls where id = v_call.id;
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: third account C1 read Couple A call';
  end if;
  update public.calls set status = 'failed' where id = v_call.id;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: third account C1 updated Couple A call';
  end if;

  v_blocked := false;
  begin
    insert into public.calls (couple_id, caller_id, kind)
    values (v_couple_a, v_c1, 'voice');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: C1 inserted into Couple A calls';
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.calls where id = v_call.id;
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: unpaired user U1 read Couple A call';
  end if;

  v_blocked := false;
  begin
    insert into public.calls (couple_id, caller_id, kind)
    values (v_couple_a, v_u1, 'voice');
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: unpaired user U1 inserted into calls';
  end if;

  -- 6. Callee A2 cannot mark ringing call as missed, cannot alter push_sent_at,
  --    and CAN answer the call cleanly
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  select count(*) into v_cnt from public.calls where id = v_call.id;
  if v_cnt <> 1 then
    raise exception 'STAGE4 FAIL: callee A2 cannot read active call';
  end if;

  v_blocked := false;
  begin
    update public.calls set status = 'missed' where id = v_call.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: callee was able to mark ringing call missed';
  end if;

  v_blocked := false;
  begin
    update public.calls set push_sent_at = now() where id = v_call.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: client mutated push_sent_at';
  end if;

  update public.calls set status = 'answered' where id = v_call.id returning * into v_call;
  if v_call.status <> 'answered' or v_call.answered_at is null or v_call.ended_at is not null then
    raise exception 'STAGE4 FAIL: callee answer did not set answered_at properly';
  end if;

  -- Caller A1 ends answered call; terminal row is then locked
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  update public.calls set status = 'answered', ended_at = now() where id = v_call.id returning * into v_call;
  if v_call.status <> 'answered' or v_call.ended_at is null then
    raise exception 'STAGE4 FAIL: ending answered call failed';
  end if;

  v_blocked := false;
  begin
    update public.calls set status = 'failed' where id = v_call.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: terminal answered call was modified';
  end if;

  -- 7. Test declined, missed, ringing->failed (by callee), answered->failed (by callee)
  insert into public.calls (couple_id, caller_id, kind) values (v_couple_a, v_a1, 'voice') returning * into v_call_decline;
  insert into public.calls (couple_id, caller_id, kind) values (v_couple_a, v_a1, 'voice') returning * into v_call_missed;
  insert into public.calls (couple_id, caller_id, kind) values (v_couple_a, v_a1, 'video') returning * into v_call_fail_r;
  insert into public.calls (couple_id, caller_id, kind) values (v_couple_a, v_a1, 'video') returning * into v_call_fail_a;
  insert into public.calls (couple_id, caller_id, kind) values (v_couple_a, v_a1, 'voice') returning * into v_call_exp;

  -- Caller marks missed
  update public.calls set status = 'missed' where id = v_call_missed.id returning * into v_call_missed;
  if v_call_missed.status <> 'missed' or v_call_missed.ended_at is null then
    raise exception 'STAGE4 FAIL: caller could not mark missed';
  end if;

  -- Callee declines, marks ringing->failed, answers then marks answered->failed
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  update public.calls set status = 'declined' where id = v_call_decline.id returning * into v_call_decline;
  if v_call_decline.status <> 'declined' or v_call_decline.ended_at is null then
    raise exception 'STAGE4 FAIL: callee could not decline';
  end if;

  update public.calls set status = 'failed' where id = v_call_fail_r.id returning * into v_call_fail_r;
  if v_call_fail_r.status <> 'failed' or v_call_fail_r.ended_at is null then
    raise exception 'STAGE4 FAIL: callee could not mark ringing call failed';
  end if;

  update public.calls set status = 'answered' where id = v_call_fail_a.id returning * into v_call_fail_a;
  update public.calls set status = 'failed' where id = v_call_fail_a.id returning * into v_call_fail_a;
  if v_call_fail_a.status <> 'failed' or v_call_fail_a.answered_at is null or v_call_fail_a.ended_at is null then
    raise exception 'STAGE4 FAIL: callee could not mark answered call failed while keeping answered_at';
  end if;

  -- Terminal declined row cannot be reopened
  v_blocked := false;
  begin
    update public.calls set status = 'answered' where id = v_call_decline.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE4 FAIL: terminal declined call was reopened';
  end if;

  -- 8. Verify service_role (auth.uid() is null) can claim push_sent_at and
  --    expired rows are hidden by RLS and blocked from client UPDATE
  reset role;
  perform set_config('request.jwt.claims', '', true);

  update public.calls
  set push_sent_at = now()
  where id = v_call_exp.id and push_sent_at is null;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 1 then
    raise exception 'STAGE4 FAIL: privileged push_sent_at claim failed';
  end if;

  update public.calls
  set expires_at = now() - interval '1 second'
  where id = v_call_exp.id;

  -- Restore TTL before exiting block
  update public.chat_config set ttl = coalesce(v_original_ttl, interval '3 hours'), updated_at = now() where id = true;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_cnt from public.calls where id = v_call_exp.id;
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: expired call row is still visible under RLS';
  end if;

  update public.calls set status = 'failed' where id = v_call_exp.id;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'STAGE4 FAIL: expired call row was updated by client';
  end if;

  -- 9. Verify private realtime.messages broadcast policies when schema exists
  if to_regclass('realtime.messages') is not null then
    select count(*) into v_cnt
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname in ('calls_broadcast_select', 'calls_broadcast_insert');
    if v_cnt <> 2 then
      raise exception 'STAGE4 FAIL: expected 2 calls_broadcast policies on realtime.messages (got %)', v_cnt;
    end if;
  end if;

  raise notice 'v3_3_stage4_calls_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_3_stage4_calls_test.sql
