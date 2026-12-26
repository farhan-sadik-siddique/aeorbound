-- ============================================================
-- AEORBOUND: TRANSACTIONAL TEST FOR STAGE 2.6.2 BUCKET CRDT
-- File: supabase/tests/v2_6_crdt_test.sql
--
-- Synthetic users on @example.invalid only. Always rolls back.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid := gen_random_uuid();
  v_couple_b uuid := gen_random_uuid();
  v_item uuid := gen_random_uuid();
  v_row public.bucket_items;
  v_failed boolean;
  v_vec_arr float4[] := array_fill(0::float4, array[384]);
  v_vec extensions.vector(384);
  v_emb_cnt int;
begin
  v_vec_arr[1] := 1.0;
  v_vec := v_vec_arr::extensions.vector(384);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     'c26_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     'c26_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"C2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
     'c26_b1_' || v_b1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"CB1"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (v_a1, 'C1'), (v_a2, 'C2'), (v_b1, 'CB1')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone) values (v_couple_a, 'Asia/Dhaka'), (v_couple_b, 'Asia/Dhaka');
  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'CRDT A'), (v_couple_b, 'CRDT B')
  on conflict (couple_id) do nothing;
  insert into public.couple_members (couple_id, user_id)
  values (v_couple_a, v_a1), (v_couple_a, v_a2), (v_couple_b, v_b1);

  -- Switch to Couple A user A1
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Insert item via bucket_merge (including a spoofed couple_id that must be ignored)
  perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
    'id', v_item,
    'couple_id', v_couple_b,
    'title', 'Initial title',
    'title_hlc', '001766000000100:00001:dev_a',
    'notes', 'First note',
    'notes_hlc', '001766000000100:00001:dev_a',
    'status', 'open',
    'status_hlc', '001766000000100:00001:dev_a',
    'position_key', 'i',
    'position_hlc', '001766000000100:00001:dev_a',
    'added_hlc', '001766000000100:00001:dev_a',
    'deleted_hlc', null
  )));

  select * into v_row from public.bucket_items where id = v_item;
  if v_row.couple_id <> v_couple_a then
    raise exception 'SECURITY FAILURE: spoofed couple_id accepted';
  end if;

  -- 2. Stale title op ignored, newer notes op wins (per-field LWW), duplicate replay idempotent
  perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
    'id', v_item,
    'title', 'Stale title',
    'title_hlc', '001766000000050:00001:dev_b',
    'notes', 'Newer note',
    'notes_hlc', '001766000000200:00001:dev_b',
    'status', 'done',
    'status_hlc', '001766000000200:00001:dev_b',
    'position_key', 'h',
    'position_hlc', '001766000000050:00001:dev_b',
    'added_hlc', '001766000000100:00001:dev_a',
    'deleted_hlc', null
  )));

  select * into v_row from public.bucket_items where id = v_item;
  if v_row.title <> 'Initial title' or v_row.notes <> 'Newer note' or v_row.status <> 'done' or v_row.position_key <> 'i' then
    raise exception 'CRDT merge mismatch: title=%, notes=%, status=%, pos=%',
      v_row.title, v_row.notes, v_row.status, v_row.position_key;
  end if;

  -- 3. Seed an embedding, then tombstone delete via bucket_merge and verify embedding cleanup trigger fires
  perform public.upsert_embedding('bucket_items', v_item, 'hash-crdt', 'multilingual-e5-small', v_vec);
  select count(*) into v_emb_cnt from public.search_embeddings where source_table = 'bucket_items' and source_id = v_item;
  if v_emb_cnt <> 1 then
    raise exception 'Expected 1 embedding before tombstone delete, got %', v_emb_cnt;
  end if;

  perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
    'id', v_item,
    'title', 'Initial title',
    'title_hlc', '001766000000100:00001:dev_a',
    'notes', 'Newer note',
    'notes_hlc', '001766000000200:00001:dev_b',
    'status', 'done',
    'status_hlc', '001766000000200:00001:dev_b',
    'position_key', 'i',
    'position_hlc', '001766000000100:00001:dev_a',
    'added_hlc', '001766000000100:00001:dev_a',
    'deleted_hlc', '001766000000300:00001:dev_a'
  )));

  select * into v_row from public.bucket_items where id = v_item;
  if v_row.deleted_at is null then
    raise exception 'Expected deleted_at to be set on tombstone delete';
  end if;

  select count(*) into v_emb_cnt from public.search_embeddings where source_table = 'bucket_items' and source_id = v_item;
  if v_emb_cnt <> 0 then
    raise exception 'Expected stale embedding to be removed on tombstone delete, got %', v_emb_cnt;
  end if;

  -- 4. Couple B cannot overwrite Couple A item
  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_b1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  v_failed := false;
  begin
    perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
      'id', v_item,
      'title', 'Hijack',
      'title_hlc', '001766000000999:00001:dev_x',
      'notes', null,
      'notes_hlc', '001766000000999:00001:dev_x',
      'status', 'open',
      'status_hlc', '001766000000999:00001:dev_x',
      'position_key', 'z',
      'position_hlc', '001766000000999:00001:dev_x',
      'added_hlc', '001766000000999:00001:dev_x',
      'deleted_hlc', null
    )));
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'SECURITY FAILURE: Couple B overwrote Couple A bucket item';
  end if;

  -- 5. Invalid HLC format rejected
  v_failed := false;
  begin
    perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid(),
      'title', 'Bad HLC',
      'title_hlc', 'not-an-hlc',
      'notes', null,
      'notes_hlc', '001766000000100:00001:dev_b',
      'status', 'open',
      'status_hlc', '001766000000100:00001:dev_b',
      'position_key', 'i',
      'position_hlc', '001766000000100:00001:dev_b',
      'added_hlc', '001766000000100:00001:dev_b',
      'deleted_hlc', null
    )));
  exception when others then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'Expected invalid HLC format to be rejected';
  end if;

  reset role;
  raise notice 'v2_6_crdt_test passed cleanly';
end $$;

rollback;
