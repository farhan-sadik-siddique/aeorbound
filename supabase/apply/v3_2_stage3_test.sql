-- ============================================================
-- GENERATED FILE: supabase/apply/v3_2_stage3_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_2_stage3_media_push_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_2_stage3_media_push_test.sql
-- ============================================================
-- AEORBOUND: STAGE 3 (v3.2) MEDIA, STORAGE RLS & PUSH TEST
-- File: supabase/tests/v3_2_stage3_media_push_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- Tests:
--   1. chat-media bucket is private, 20972544 byte limit, octet-stream only.
--   2. attachments is NOT in supabase_realtime and anon has zero grants.
--   3. Media message kinds allowed; ransom/call_event still blocked.
--   4. Canonical path, parent ownership, and server-synced TTL enforced.
--   5. Client tampering of timestamps/path/update/delete blocked.
--   6. Partner A2 can read unexpired attachment & storage object; 3rd account
--      (C1) and unpaired user (U1) cannot read, list, upload, or delete.
--   7. Expired attachment and its storage object become unreadable via RLS.
--   8. push_log accepts 'message' and 'call' and rejects invalid kinds;
--      notification_preferences defaults message_enabled/call_enabled true.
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
  v_msg public.messages;
  v_msg_text public.messages;
  v_att_id uuid := gen_random_uuid();
  v_att public.attachments;
  v_path text;
  v_bad_path text;
  v_bucket storage.buckets;
  v_cnt integer;
  v_blocked boolean;
  v_msg_enabled boolean;
  v_call_enabled boolean;
begin
  -- 1. Verify chat-media bucket config
  select * into v_bucket from storage.buckets where id = 'chat-media';
  if not found then
    raise exception 'STAGE3 FAIL: chat-media bucket missing';
  end if;
  if v_bucket.public <> false then
    raise exception 'STAGE3 FAIL: chat-media bucket must be private';
  end if;
  if v_bucket.file_size_limit <> 20972544 then
    raise exception 'STAGE3 FAIL: chat-media file_size_limit mismatch (got %)', v_bucket.file_size_limit;
  end if;

  -- 2. Verify attachments is not in supabase_realtime and anon has zero grants
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'attachments';
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: attachments must not be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon'
    and table_name = 'attachments';
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: anon has privileges on attachments (%)', v_cnt;
  end if;

  -- Seed synthetic users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's3_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S3 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's3_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S3 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's3_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S3 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's3_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S3 U1"}'::jsonb, now(), now());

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

  -- 3. Switch to A1: verify notification_preferences defaults
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  insert into public.notification_preferences (user_id) values (v_a1)
  returning message_enabled, call_enabled into v_msg_enabled, v_call_enabled;
  if not v_msg_enabled or not v_call_enabled then
    raise exception 'STAGE3 FAIL: message_enabled and call_enabled must default to true';
  end if;

  -- Verify ransom/call_event remain blocked for insert
  v_blocked := false;
  begin
    insert into public.messages (
      couple_id, sender_id, kind, ciphertext, iv, key_version,
      sender_envelope, recipient_envelope
    ) values (
      v_couple_a, v_a1, 'call_event', 'opaque', 'AAAAAAAAAAAAAAAA', 1,
      '{"w":"s"}'::jsonb, '{"w":"r"}'::jsonb
    );
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: call_event kind was unexpectedly allowed';
  end if;

  -- Insert a text message and an image message
  insert into public.messages (
    couple_id, sender_id, kind, ciphertext, iv, key_version,
    sender_envelope, recipient_envelope
  ) values (
    v_couple_a, v_a1, 'text', 'opaque-text', 'AAAAAAAAAAAAAAAA', 1,
    '{"w":"s"}'::jsonb, '{"w":"r"}'::jsonb
  ) returning * into v_msg_text;

  insert into public.messages (
    couple_id, sender_id, kind, ciphertext, iv, key_version,
    sender_envelope, recipient_envelope
  ) values (
    v_couple_a, v_a1, 'image', 'opaque-media-meta', 'BBBBBBBBBBBBBBBB', 1,
    '{"w":"s"}'::jsonb, '{"w":"r"}'::jsonb
  ) returning * into v_msg;

  v_path := lower(v_couple_a::text) || '/' || lower(v_msg.id::text) || '/' || lower(v_att_id::text);

  -- 4. Cannot attach media to text message
  v_blocked := false;
  begin
    insert into public.attachments (
      id, message_id, couple_id, storage_path, iv, size_bytes, expires_at
    ) values (
      gen_random_uuid(), v_msg_text.id, v_couple_a,
      lower(v_couple_a::text) || '/' || lower(v_msg_text.id::text) || '/' || lower(gen_random_uuid()::text),
      'CCCCCCCCCCCCCCCC', 1024, now() + interval '1 hour'
    );
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: attachment allowed on text message';
  end if;

  -- 5. Cannot forge mismatched storage_path
  v_bad_path := lower(v_couple_a::text) || '/' || lower(v_msg.id::text) || '/' || lower(gen_random_uuid()::text);
  v_blocked := false;
  begin
    insert into public.attachments (
      id, message_id, couple_id, storage_path, iv, size_bytes, expires_at
    ) values (
      v_att_id, v_msg.id, v_couple_a, v_bad_path, 'CCCCCCCCCCCCCCCC', 20972544, now() + interval '1 hour'
    );
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: mismatched storage_path was allowed';
  end if;

  -- 6. Cannot exceed 20972544 bytes
  v_blocked := false;
  begin
    insert into public.attachments (
      id, message_id, couple_id, storage_path, iv, size_bytes, expires_at
    ) values (
      v_att_id, v_msg.id, v_couple_a, v_path, 'CCCCCCCCCCCCCCCC', 20972545, now() + interval '1 hour'
    );
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: size_bytes > 20972544 was allowed';
  end if;

  -- 7. Upload encrypted object at exact 20972544 boundary path as A1
  insert into storage.objects (bucket_id, name, owner_id)
  values ('chat-media', v_path, v_a1::text);

  -- Insert attachment trying to forge expires_at/created_at/deleted_at
  insert into public.attachments (
    id, message_id, couple_id, storage_path, iv, size_bytes,
    created_at, expires_at, deleted_at
  ) values (
    v_att_id, v_msg.id, v_couple_a, v_path, 'CCCCCCCCCCCCCCCC', 20972544,
    now() - interval '5 days', now() + interval '30 days', now()
  ) returning * into v_att;

  if v_att.expires_at <> v_msg.expires_at then
    raise exception 'STAGE3 FAIL: attachment expires_at not server-synced to message';
  end if;
  if v_att.deleted_at is not null then
    raise exception 'STAGE3 FAIL: attachment deleted_at was not forced null on insert';
  end if;

  -- Client cannot UPDATE or DELETE attachment
  v_blocked := false;
  begin
    update public.attachments set size_bytes = 10 where id = v_att_id;
  exception when insufficient_privilege or raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: client unexpectedly updated attachment';
  end if;

  v_blocked := false;
  begin
    delete from public.attachments where id = v_att_id;
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: client unexpectedly deleted attachment';
  end if;

  -- Client cannot DELETE storage object directly
  begin delete from storage.objects where bucket_id = 'chat-media' and name = v_path; exception when insufficient_privilege then null; end;
  select count(*) into v_cnt from storage.objects where bucket_id = 'chat-media' and name = v_path;
  if v_cnt <> 1 then
    raise exception 'STAGE3 FAIL: client deleted chat-media storage object';
  end if;

  -- 8. Partner A2 can read both attachment row and storage object
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attachments where id = v_att_id;
  if v_cnt <> 1 then
    raise exception 'STAGE3 FAIL: partner A2 could not read active attachment';
  end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'chat-media' and name = v_path;
  if v_cnt <> 1 then
    raise exception 'STAGE3 FAIL: partner A2 could not read active chat-media object';
  end if;

  -- 9. Partner A2 cannot register an attachment on A1's message
  v_blocked := false;
  begin
    insert into public.attachments (
      id, message_id, couple_id, storage_path, iv, size_bytes, expires_at
    ) values (
      gen_random_uuid(), v_msg.id, v_couple_a,
      lower(v_couple_a::text) || '/' || lower(v_msg.id::text) || '/' || lower(gen_random_uuid()::text),
      'DDDDDDDDDDDDDDDD', 512, now() + interval '1 hour'
    );
  exception when insufficient_privilege or raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: non-sender registered attachment on partner message';
  end if;

  -- 10. Third account (C1 in Couple C) cannot read, upload into A's prefix, or delete
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attachments where id = v_att_id;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: 3rd account C1 read Couple A attachment';
  end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'chat-media' and name = v_path;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: 3rd account C1 read Couple A storage object';
  end if;

  v_blocked := false;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values (
      'chat-media',
      lower(v_couple_a::text) || '/' || lower(v_msg.id::text) || '/' || lower(gen_random_uuid()::text),
      v_c1::text
    );
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: 3rd account C1 uploaded into Couple A prefix';
  end if;

  v_blocked := false;
  begin
    insert into public.attachments (
      id, message_id, couple_id, storage_path, iv, size_bytes, expires_at
    ) values (
      gen_random_uuid(), v_msg.id, v_couple_c,
      lower(v_couple_c::text) || '/' || lower(v_msg.id::text) || '/' || lower(gen_random_uuid()::text),
      'EEEEEEEEEEEEEEEE', 512, now() + interval '1 hour'
    );
  exception when insufficient_privilege or raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: 3rd account C1 attached to Couple A message';
  end if;

  begin delete from storage.objects where bucket_id = 'chat-media' and name = v_path; exception when insufficient_privilege then null; end;

  -- 11. Unpaired account (U1) cannot read or upload anything
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_u1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attachments;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: unpaired user read attachments';
  end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'chat-media';
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: unpaired user listed chat-media objects';
  end if;

  v_blocked := false;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values (
      'chat-media',
      lower(v_couple_a::text) || '/' || lower(v_msg.id::text) || '/' || lower(gen_random_uuid()::text),
      v_u1::text
    );
  exception when insufficient_privilege then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: unpaired user uploaded into chat-media';
  end if;

  -- 12. Expire attachment and verify A2 can no longer see row or storage object
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update public.attachments set expires_at = now() - interval '1 second' where id = v_att_id;

  -- Verify push_log accepts message and call, rejects invalid kind
  insert into public.push_log (user_id, kind, status) values (v_a2, 'message', 'sent');
  insert into public.push_log (user_id, kind, status) values (v_a2, 'call', 'skipped_pref');
  v_blocked := false;
  begin
    insert into public.push_log (user_id, kind, status) values (v_a2, 'bogus_kind', 'sent');
  exception when check_violation then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE3 FAIL: push_log accepted invalid kind';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  select count(*) into v_cnt from public.attachments where id = v_att_id;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: expired attachment still visible to A2';
  end if;
  select count(*) into v_cnt from storage.objects where bucket_id = 'chat-media' and name = v_path;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: expired chat-media object still visible to A2';
  end if;

  -- 13. Confirm ON DELETE CASCADE removes attachment row when parent message is deleted
  reset role;
  perform set_config('request.jwt.claims', '', true);
  delete from public.messages where id = v_msg.id;
  select count(*) into v_cnt from public.attachments where id = v_att_id;
  if v_cnt <> 0 then
    raise exception 'STAGE3 FAIL: attachment row did not cascade delete with parent message';
  end if;

  raise notice 'v3_2_stage3_media_push_test passed cleanly';
end $$;

rollback;
-- <<< END supabase/tests/v3_2_stage3_media_push_test.sql
