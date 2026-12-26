-- ============================================================
-- AEORBOUND: STAGE 2.3.5 MONTHLY REVIEW AND AGREEMENTS TESTS
-- File: supabase/tests/v2_3_reviews_test.sql
--
-- Runs inside a transaction ending with ROLLBACK. Synthetic users only.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_a2 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid;
  v_couple_b uuid;
  v_month date := '2026-12-01';
  v_ag_1 public.agreements;
  v_ag_2 public.agreements;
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
      'v23_rev_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_rev_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_rev_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Review B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Monthly reviews blind reveal and lock
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_failed := false;
  begin
    insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
    values (v_couple_a, v_a1, '2026-12-05', 'a', 'b', 'c');
  exception when check_violation then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: month must be first day of month';
  end if;

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_month, 'Steady routine', 'Travel delays', 'More offline evenings');

  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  v_res := public.get_monthly_review_pair(v_month);
  if (v_res->>'partner_submitted')::boolean <> true
     or (v_res->>'both_submitted')::boolean <> false
     or (v_res->'partner_review') <> 'null'::jsonb then
    raise exception 'FAIL: partner review leaked before A2 submitted: %', v_res;
  end if;

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_month, 'Shared meals', 'Work crunch', 'Cook together Fridays');

  v_res := public.get_monthly_review_pair(v_month);
  if (v_res->>'both_submitted')::boolean <> true
     or (v_res->'partner_review'->>'went_well') <> 'Steady routine' then
    raise exception 'FAIL: monthly review pair did not reveal: %', v_res;
  end if;

  update public.monthly_reviews set went_well = 'TAMPERED' where user_id = v_a2 and month = v_month;
  get diagnostics v_cnt = row_count;
  if v_cnt <> 0 then
    raise exception 'FAIL: monthly review must lock after both submit';
  end if;

  -- 2. Agreements require both confirmations to become active
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_ag_1 := public.create_agreement('Phone-free dinners', 'Keep phones aside during dinner.', '2027-01-31');
  if v_ag_1.status <> 'draft' or v_ag_1.agreed_on is not null then
    raise exception 'FAIL: agreement must start as draft until both confirm';
  end if;

  -- Confirming again by creator does not activate it
  v_ag_1 := public.confirm_agreement(v_ag_1.id);
  if v_ag_1.status <> 'draft' then
    raise exception 'FAIL: single partner confirmation must not activate agreement';
  end if;

  -- Partner confirms -> active
  perform set_config('request.jwt.claims', json_build_object('sub', v_a2, 'role', 'authenticated')::text, true);
  v_ag_1 := public.confirm_agreement(v_ag_1.id);
  if v_ag_1.status <> 'active' or v_ag_1.agreed_on is null then
    raise exception 'FAIL: agreement should become active after both confirm';
  end if;

  -- Supersede with new version -> old marked reviewed once both confirm
  v_ag_2 := public.create_agreement('Phone-free meals', 'Keep phones aside at dinner and Sunday breakfast.', '2027-02-28', v_ag_1.id);
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  v_ag_2 := public.confirm_agreement(v_ag_2.id);
  if v_ag_2.status <> 'active' then
    raise exception 'FAIL: revised agreement did not activate';
  end if;

  select count(*) into v_cnt from public.agreements where id = v_ag_1.id and status = 'reviewed';
  if v_cnt <> 1 then
    raise exception 'FAIL: superseded agreement should be marked reviewed';
  end if;

  -- Retire revised agreement
  v_ag_2 := public.retire_agreement(v_ag_2.id);
  if v_ag_2.status <> 'retired' then
    raise exception 'FAIL: retire_agreement did not persist retired status';
  end if;

  -- Cross-couple B1 blocked
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  if public.both_submitted_monthly_review(v_couple_a, v_month) then
    raise exception 'FAIL: B1 probed couple A monthly review';
  end if;

  reset role;
  raise notice 'PASS: v2_3_reviews_test.sql passed all assertions';
end $$;

rollback;
