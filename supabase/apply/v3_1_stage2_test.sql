-- ============================================================
-- GENERATED FILE: supabase/apply/v3_1_stage2_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_1_stage2_chat_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_1_stage2_chat_test.sql
-- ============================================================
-- AEORBOUND: STAGE 2 (v3.1) DISAPPEARING CHAT RLS & EXPIRY TEST
-- File: supabase/tests/v3_1_stage2_chat_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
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
  v_msg1 public.messages;
  v_msg2 public.messages;
  v_msg_reply public.messages;
  v_rxn_id uuid;
  v_cnt integer;
  v_affected integer;
  v_blocked boolean;
  v_outsider uuid;
  v_first_read timestamptz;
begin
  -- 1. Verify none of the Stage 2 tables are in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('chat_config', 'messages', 'message_reactions');
  if v_cnt <> 0 then
    raise exception 'STAGE2 FAIL: chat tables must not be in supabase_realtime (count=%)', v_cnt;
  end if;

  -- 2. Verify chat_config defaults to 3 hours
  if (select ttl from public.chat_config where id = true) <> interval '3 hours' then
    raise exception 'STAGE2 FAIL: chat_config default ttl is not 3 hours';
  end if;

  -- 3. Verify anon has zero grants on all Stage 2 tables
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name in ('chat_config', 'messages', 'message_reactions');
  if v_cnt <> 0 then
    raise exception 'STAGE2 FAIL: anon has privileges on Stage 2 tables (%)', v_cnt;
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's2_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S2 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's2_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S2 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's2_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S2 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's2_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S2 U1"}'::jsonb, now(), now());

  -- Pair A1 and A2; put C1 in Couple C; leave U1 unpaired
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

  -- 4. chat_config must be completely inaccessible to authenticated clients
  v_blocked := false;
  begin
    perform 1 from public.chat_config;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: authenticated read chat_config'; end if;

  v_blocked := false;
  begin
    update public.chat_config set ttl = interval '30 days' where id = true;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: authenticated updated chat_config'; end if;

  -- 5. A1 sends message attempting to forge created_at, expires_at, and read_at
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  insert into public.messages (
    couple_id, sender_id, kind, ciphertext, iv, key_version,
    sender_envelope, recipient_envelope, created_at, expires_at, read_at
  ) values (
    v_couple_a, v_a1, 'text', 'opaque-ct-1', 'AAAAAAAAAAAAAAAA', 1,
    '{"wrappedCek":"s1"}'::jsonb, '{"wrappedCek":"r1"}'::jsonb,
    now() - interval '10 days',
    now() + interval '100 days',
    now() - interval '5 days'
  ) returning * into v_msg1;

  if v_msg1.created_at < now() - interval '5 seconds'
     or v_msg1.expires_at > v_msg1.created_at + interval '3 hours' + interval '2 seconds'
     or v_msg1.expires_at < v_msg1.created_at + interval '3 hours' - interval '2 seconds'
     or v_msg1.read_at is not null then
    raise exception 'STAGE2 FAIL: trigger did not overwrite forged timestamps (created=%, expires=%, read=%)',
      v_msg1.created_at, v_msg1.expires_at, v_msg1.read_at;
  end if;

  -- Non-text kind must be blocked in Stage 2
  v_blocked := false;
  begin
    insert into public.messages (
      couple_id, sender_id, kind, ciphertext, iv, key_version,
      sender_envelope, recipient_envelope
    ) values (
      v_couple_a, v_a1, 'image', 'opaque-img', 'BBBBBBBBBBBBBBBB', 1,
      '{}'::jsonb, '{}'::jsonb
    );
  exception when insufficient_privilege or check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: Stage 2 allowed non-text message kind'; end if;

  -- Spoofed sender_id must be blocked
  v_blocked := false;
  begin
    insert into public.messages (
      couple_id, sender_id, kind, ciphertext, iv, key_version,
      sender_envelope, recipient_envelope
    ) values (
      v_couple_a, v_a2, 'text', 'spoof-sender', 'CCCCCCCCCCCCCCCC', 1,
      '{}'::jsonb, '{}'::jsonb
    );
  exception when insufficient_privilege or check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: A1 spoofed sender_id as A2'; end if;

  -- Client DELETE must be denied
  v_blocked := false;
  begin
    delete from public.messages where id = v_msg1.id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: authenticated unexpectedly has DELETE on messages'; end if;

  -- Sender cannot mark own message read
  update public.messages set read_at = now() where id = v_msg1.id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE2 FAIL: sender marked own message read'; end if;

  -- 6. Partner A2 reads, replies, reacts, and marks read_at
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  if (select count(*) from public.messages where id = v_msg1.id) <> 1 then
    raise exception 'STAGE2 FAIL: Partner A2 could not read unexpired message';
  end if;

  -- Recipient cannot mutate ciphertext or expires_at
  v_blocked := false;
  begin
    update public.messages set ciphertext = 'tampered' where id = v_msg1.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: recipient mutated ciphertext'; end if;

  v_blocked := false;
  begin
    update public.messages set expires_at = now() + interval '50 days' where id = v_msg1.id;
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: recipient extended expires_at'; end if;

  -- Recipient CAN set read_at; first read_at timestamp is preserved
  update public.messages set read_at = now() - interval '1 hour' where id = v_msg1.id returning read_at into v_first_read;
  if v_first_read is null or v_first_read < now() - interval '5 seconds' then
    raise exception 'STAGE2 FAIL: read_at was not server-stamped (%)', v_first_read;
  end if;

  update public.messages set read_at = null where id = v_msg1.id returning read_at into v_msg2.read_at;
  if v_msg2.read_at is distinct from v_first_read then
    raise exception 'STAGE2 FAIL: recipient cleared or altered existing read_at';
  end if;

  -- A2 replies to v_msg1 and adds a reaction
  insert into public.messages (
    couple_id, sender_id, kind, ciphertext, iv, key_version,
    sender_envelope, recipient_envelope, reply_to
  ) values (
    v_couple_a, v_a2, 'text', 'opaque-reply', 'DDDDDDDDDDDDDDDD', 1,
    '{"wrappedCek":"s2"}'::jsonb, '{"wrappedCek":"r2"}'::jsonb, v_msg1.id
  ) returning * into v_msg_reply;

  -- Disallowed reaction emoji must fail CHECK constraint
  v_blocked := false;
  begin
    insert into public.message_reactions (message_id, couple_id, user_id, emoji)
    values (v_msg1.id, v_couple_a, v_a2, 'bad');
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: disallowed emoji passed CHECK constraint'; end if;

  insert into public.message_reactions (message_id, couple_id, user_id, emoji)
  values (v_msg1.id, v_couple_a, v_a2, '❤️')
  returning id into v_rxn_id;

  -- 7. Third paired account (C1) and unpaired account (U1) see and write NOTHING
  for v_outsider in select unnest(array[v_c1, v_u1]) loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_outsider::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

    if (select count(*) from public.messages where couple_id = v_couple_a) <> 0
       or (select count(*) from public.message_reactions where couple_id = v_couple_a) <> 0 then
      raise exception 'STAGE2 FAIL: outsider % read Couple A chat rows', v_outsider;
    end if;

    update public.messages set read_at = now() where id = v_msg1.id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE2 FAIL: outsider updated Couple A message'; end if;

    delete from public.message_reactions where id = v_rxn_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE2 FAIL: outsider deleted Couple A reaction'; end if;

    v_blocked := false;
    begin
      insert into public.messages (
        couple_id, sender_id, kind, ciphertext, iv, key_version,
        sender_envelope, recipient_envelope
      ) values (
        v_couple_a, v_outsider, 'text', 'evil', 'EEEEEEEEEEEEEEEE', 1,
        '{}'::jsonb, '{}'::jsonb
      );
    exception when insufficient_privilege or check_violation then
      v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE2 FAIL: outsider inserted into Couple A messages'; end if;

    v_blocked := false;
    begin
      insert into public.messages (
        couple_id, sender_id, kind, ciphertext, iv, key_version,
        sender_envelope, recipient_envelope, reply_to
      ) values (
        coalesce(case when v_outsider = v_c1 then v_couple_c else null end, v_couple_a),
        v_outsider, 'text', 'cross-reply', 'FFFFFFFFFFFFFFFF', 1,
        '{}'::jsonb, '{}'::jsonb, v_msg1.id
      );
    exception when insufficient_privilege or check_violation or raise_exception then
      v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE2 FAIL: outsider replied to Couple A message'; end if;

    v_blocked := false;
    begin
      insert into public.message_reactions (message_id, couple_id, user_id, emoji)
      values (v_msg1.id, v_couple_a, v_outsider, '👍');
    exception when insufficient_privilege or check_violation then
      v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE2 FAIL: outsider reacted to Couple A message'; end if;
  end loop;

  -- 8. Configurable TTL switch (2 minutes for scratch project)
  reset role;
  update public.chat_config set ttl = interval '2 minutes', updated_at = now() where id = true;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.messages (
    couple_id, sender_id, kind, ciphertext, iv, key_version,
    sender_envelope, recipient_envelope
  ) values (
    v_couple_a, v_a1, 'text', 'opaque-2min', 'GGGGGGGGGGGGGGGG', 1,
    '{"wrappedCek":"s3"}'::jsonb, '{"wrappedCek":"r3"}'::jsonb
  ) returning * into v_msg2;

  if v_msg2.expires_at > v_msg2.created_at + interval '2 minutes' + interval '2 seconds'
     or v_msg2.expires_at < v_msg2.created_at + interval '2 minutes' - interval '2 seconds' then
    raise exception 'STAGE2 FAIL: 2-minute config TTL not applied (expires=%)', v_msg2.expires_at;
  end if;

  -- 9. Layer 1 expiry hiding + reaction blocking + Layer 2 deletion cascade
  reset role;
  perform set_config('request.jwt.claims', '', true);
  -- Expire v_msg1 while keeping v_msg_reply unexpired
  update public.messages set expires_at = now() - interval '1 second' where id = v_msg1.id;

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  if (select count(*) from public.messages where id = v_msg1.id) <> 0
     or (select count(*) from public.message_reactions where id = v_rxn_id) <> 0 then
    raise exception 'STAGE2 FAIL: expired message or its reaction remained visible under RLS';
  end if;

  v_blocked := false;
  begin
    insert into public.message_reactions (message_id, couple_id, user_id, emoji)
    values (v_msg1.id, v_couple_a, v_a2, '😂');
  exception when insufficient_privilege or check_violation then
    v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE2 FAIL: client reacted to expired message'; end if;

  -- Privileged cleanup (service_role context, auth.uid() is null) deletes expired message
  reset role;
  perform set_config('request.jwt.claims', '', true);
  delete from public.messages where expires_at <= now();

  -- Verify cascade deleted reaction AND set reply_to = null on surviving reply
  select count(*) into v_cnt from public.message_reactions where id = v_rxn_id;
  if v_cnt <> 0 then
    raise exception 'STAGE2 FAIL: reaction did not cascade delete with expired message';
  end if;

  if (select reply_to from public.messages where id = v_msg_reply.id) is not null then
    raise exception 'STAGE2 FAIL: ON DELETE SET NULL did not clear reply_to on surviving reply';
  end if;

  raise notice 'PASS: v3_1_stage2_chat_test passed all assertions (RLS, TTL trigger, read_at lock, reactions, expiry hide, cleanup cascade)';
end $$;

rollback;
-- <<< END supabase/tests/v3_1_stage2_chat_test.sql
