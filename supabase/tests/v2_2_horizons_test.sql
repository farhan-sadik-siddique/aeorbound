-- ============================================================
-- AEORBOUND: STAGE 2.2.4 HORIZONS TESTS
-- File: supabase/tests/v2_2_horizons_test.sql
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
  v_bucket_id uuid := gen_random_uuid();
  v_fund_a uuid := gen_random_uuid();
  v_fund_b uuid := gen_random_uuid();
  v_contrib_a uuid := gen_random_uuid();
  v_cnt int;
  v_bad_grants int;
  v_failed boolean;
  v_updated_before timestamptz;
  v_updated_after timestamptz;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v22_hor_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Horizons A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v22_hor_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Horizons A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v22_hor_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Horizons B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Grant checks: anon locked out; no DELETE grants (soft delete only)
  select count(*) into v_bad_grants
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('bucket_items', 'dream_funds', 'dream_contributions')
    and (
      grantee = 'anon'
      or (grantee = 'authenticated' and privilege_type = 'DELETE')
    );
  if v_bad_grants <> 0 then
    raise exception 'FAIL: unexpected grants on Horizons tables (%)', v_bad_grants;
  end if;

  -- 2. Realtime publication check (all three couple-visible tables MUST be published)
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in ('bucket_items', 'dream_funds', 'dream_contributions');
  if v_cnt <> 3 then
    raise exception 'FAIL: expected 3 Horizons tables in supabase_realtime, found %', v_cnt;
  end if;

  -- 3. Couple A creates records with client-generated UUIDs
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.bucket_items (id, couple_id, title, notes, position, created_by, updated_at)
  values (v_bucket_id, v_couple_a, 'Visit Sylhet tea hills', 'Weekend trip', 1.0, v_a1, '2025-01-01T00:00:00Z');

  insert into public.dream_funds (id, couple_id, title, target_minor, currency, created_by)
  values (v_fund_a, v_couple_a, 'Trip fund', 5000000, 'BDT', v_a1);

  insert into public.dream_contributions (id, fund_id, couple_id, amount_minor, contributed_by, contributed_on, note)
  values (v_contrib_a, v_fund_a, v_couple_a, 500000, v_a1, '2026-12-01', 'First deposit');

  -- Hard delete must fail
  v_failed := false;
  begin
    delete from public.bucket_items where id = v_bucket_id;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: hard delete on bucket_items must fail';
  end if;

  -- 4. Couple B creates its own fund; cross-couple access must fail
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);

  insert into public.dream_funds (id, couple_id, title, target_minor, currency, created_by)
  values (v_fund_b, v_couple_b, 'Couple B fund', 100000, 'USD', v_b1);

  select count(*) into v_cnt from public.bucket_items where id = v_bucket_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A bucket_items';
  end if;

  select count(*) into v_cnt from public.dream_funds where id = v_fund_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A dream_funds';
  end if;

  select count(*) into v_cnt from public.dream_contributions where id = v_contrib_a;
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 read couple A dream_contributions';
  end if;

  -- Cross-couple contribution into couple A fund must fail
  v_failed := false;
  begin
    insert into public.dream_contributions (fund_id, couple_id, amount_minor, contributed_by, contributed_on)
    values (v_fund_a, v_couple_b, 1000, v_b1, '2026-12-02');
  exception when insufficient_privilege or check_violation or raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: B1 inserted contribution into couple A fund';
  end if;

  -- 5. A2 can read, update (updated_at advances), and soft-delete A1's bucket item
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);

  select updated_at into v_updated_before from public.bucket_items where id = v_bucket_id;

  update public.bucket_items
  set status = 'done', done_at = now(), deleted_at = now()
  where id = v_bucket_id;

  select updated_at into v_updated_after from public.bucket_items where id = v_bucket_id;
  if v_updated_after <= v_updated_before then
    raise exception 'FAIL: updated_at trigger did not advance on bucket_items';
  end if;

  -- Zero-amount contribution rejected
  v_failed := false;
  begin
    insert into public.dream_contributions (fund_id, couple_id, amount_minor, contributed_by, contributed_on)
    values (v_fund_a, v_couple_a, 0, v_a2, '2026-12-03');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: zero-amount contribution must be rejected';
  end if;

  -- Soft delete contribution works
  update public.dream_contributions set deleted_at = now() where id = v_contrib_a;

  reset role;
  raise notice 'PASS: v2_2_horizons_test.sql passed all assertions';
end $$;

rollback;
