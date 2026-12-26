-- ============================================================
-- GENERATED FILE: supabase/apply/v2_5_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v2_5_search_test.sql
-- ============================================================
-- >>> START supabase/tests/v2_5_search_test.sql
-- ============================================================
-- AEORBOUND: TRANSACTIONAL TEST FOR STAGE 2.5.3 SEARCH & PGVECTOR
-- File: supabase/tests/v2_5_search_test.sql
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
  v_today_a date;

  v_tl_a uuid;
  v_bucket_a uuid;
  v_reason_a uuid;
  v_letter_locked uuid;
  v_letter_open uuid;
  v_agreement_draft uuid;
  v_agreement_active uuid;
  v_vault_a uuid;
  v_coupon_a uuid;
  v_week_start date := date_trunc('week', current_date)::date;
  v_month date := date_trunc('month', current_date)::date;
  v_wr_a1 uuid;
  v_mr_a1 uuid;
  v_vec_1 extensions.vector(384);
  v_vec_2 extensions.vector(384);
  v_vec_arr float4[] := array_fill(0::float4, array[384]);
  v_vec_arr2 float4[] := array_fill(0::float4, array[384]);
  v_cnt int;
  v_dist double precision;
  v_failed boolean;
begin
  v_vec_arr[1] := 1.0;
  v_vec_arr2[2] := 1.0;
  v_vec_1 := v_vec_arr::extensions.vector(384);
  v_vec_2 := v_vec_arr2::extensions.vector(384);

  -- Create synthetic users and profiles (matching v2_3_timeline_test.sql format)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      's25_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      's25_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      's25_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"B1"}'::jsonb, now(), now()
    );

  insert into public.profiles (id, display_name)
  values (v_a1, 'A1'), (v_a2, 'A2'), (v_b1, 'B1')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone)
  values (v_couple_a, 'Asia/Dhaka'), (v_couple_b, 'America/New_York');

  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'Synthetic A'), (v_couple_b, 'Synthetic B')
  on conflict (couple_id) do nothing;

  insert into public.couple_members (couple_id, user_id)
  values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- Set JWT claims for A1 so public.couple_today(v_couple_a) resolves via my_couple_id()
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  v_today_a := public.couple_today(v_couple_a);
  if v_today_a is null then
    raise exception 'public.couple_today(v_couple_a) returned null for authenticated member A1';
  end if;

  -- Verify search_embeddings is NOT in supabase_realtime
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'search_embeddings';
  if v_cnt <> 0 then
    raise exception 'search_embeddings must not be in supabase_realtime';
  end if;

  -- Seed source rows for Couple A
  insert into public.timeline_entries (couple_id, entry_date, title, body, created_by)
  values (v_couple_a, v_today_a, 'Synthetic walk', 'Quiet evening walk', v_a1)
  returning id into v_tl_a;

  insert into public.bucket_items (couple_id, title, created_by)
  values (v_couple_a, 'Synthetic trip', v_a1)
  returning id into v_bucket_a;

  insert into public.love_jar_notes (couple_id, author_id, note)
  values (v_couple_a, v_a1, 'Synthetic reason')
  returning id into v_reason_a;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'Locked', 'Secret body', (v_today_a + 7))
  returning id into v_letter_locked;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'Unlocked', 'Open body', (v_today_a - 1))
  returning id into v_letter_open;

  insert into public.agreements (couple_id, title, body, review_on, status, created_by)
  values (v_couple_a, 'Draft agreement', 'Draft body', current_date + 30, 'draft', v_a1)
  returning id into v_agreement_draft;

  insert into public.agreements (couple_id, title, body, review_on, status, created_by)
  values (v_couple_a, 'Active agreement', 'Active body', current_date + 30, 'active', v_a1)
  returning id into v_agreement_active;

  insert into public.vault_items (owner_id, title)
  values (v_a1, 'Private gift idea')
  returning id into v_vault_a;

  insert into public.coupons (couple_id, created_by, title)
  values (v_couple_a, v_a1, 'Synthetic promise')
  returning id into v_coupon_a;

  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_week_start, 'good', 'hard', 'plan')
  returning id into v_wr_a1;

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a1, v_month, 'good', 'hard', 'plan')
  returning id into v_mr_a1;

  -- Act as authenticated A1
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Prove vector operator works for authenticated role under default-privilege lockdown
  select (v_vec_1 operator(extensions.<=>) v_vec_2)::double precision into v_dist;
  if abs(v_dist - 1.0) > 1e-6 then
    raise exception 'Expected cosine distance 1.0, got %', v_dist;
  end if;

  -- 2. Denylisted sources rejected
  v_failed := false;
  begin
    perform public.upsert_embedding('vault_items', v_vault_a, 'h1', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'vault_items must be rejected'; end if;

  v_failed := false;
  begin
    perform public.upsert_embedding('repair_entries', gen_random_uuid(), 'h1', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'repair_entries must be rejected'; end if;

  v_failed := false;
  begin
    perform public.upsert_embedding('daily_answers', gen_random_uuid(), 'h1', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'daily_answers must be rejected'; end if;

  -- 3. Locked letter rejected even for sender; unlocked accepted
  v_failed := false;
  begin
    perform public.upsert_embedding('sealed_letters', v_letter_locked, 'h_lock', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Locked letter must be rejected'; end if;
  perform public.upsert_embedding('sealed_letters', v_letter_open, 'h_open', 'multilingual-e5-small', v_vec_1);

  -- 4. Draft agreement rejected; active accepted
  v_failed := false;
  begin
    perform public.upsert_embedding('agreements', v_agreement_draft, 'h_draft', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Draft agreement must be rejected'; end if;
  perform public.upsert_embedding('agreements', v_agreement_active, 'h_active', 'multilingual-e5-small', v_vec_1);

  -- 5. Undrawn Reason rejected; mark_reason_drawn enables indexing
  v_failed := false;
  begin
    perform public.upsert_embedding('love_jar_notes', v_reason_a, 'h_reason', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Undrawn reason must be rejected'; end if;
  perform public.mark_reason_drawn(v_reason_a);
  perform public.upsert_embedding('love_jar_notes', v_reason_a, 'h_reason', 'multilingual-e5-small', v_vec_1);

  -- 6. Unrevealed weekly reflection & monthly review rejected when only one partner submitted
  v_failed := false;
  begin
    perform public.upsert_embedding('weekly_reflections', v_wr_a1, 'h_wr', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Unrevealed weekly reflection must be rejected'; end if;

  v_failed := false;
  begin
    perform public.upsert_embedding('monthly_reviews', v_mr_a1, 'h_mr', 'multilingual-e5-small', v_vec_1);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Unrevealed monthly review must be rejected'; end if;

  -- Index timeline, bucket, coupon
  perform public.upsert_embedding('timeline_entries', v_tl_a, 'h_tl', 'multilingual-e5-small', v_vec_1);
  perform public.upsert_embedding('bucket_items', v_bucket_a, 'h_bk', 'multilingual-e5-small', v_vec_1);
  perform public.upsert_embedding('coupons', v_coupon_a, 'h_cp', 'multilingual-e5-small', v_vec_1);

  -- 7. Consent keys accepted
  perform public.set_model_consent('bangla_sentiment', true);
  perform public.set_model_consent('semantic_search', true);
  perform public.set_model_consent('ask_archive', true);
  v_failed := false;
  begin
    perform public.set_model_consent('unknown_model_key', true);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Unknown model key must be rejected'; end if;

  -- 8. search_similar returns Couple A rows
  select count(*) into v_cnt
  from public.search_similar(v_vec_1, 'multilingual-e5-small', 10);
  if v_cnt < 5 then
    raise exception 'Expected >= 5 search_similar hits for A1, got %', v_cnt;
  end if;

  -- 9. Cross-couple isolation as B1
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1::text, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt
  from public.search_similar(v_vec_1, 'multilingual-e5-small', 10);
  if v_cnt <> 0 then
    raise exception 'Cross-couple leak: B1 saw % rows', v_cnt;
  end if;

  v_failed := false;
  begin
    perform public.upsert_embedding('timeline_entries', v_tl_a, 'h_evil', 'multilingual-e5-small', v_vec_2);
  exception when others then v_failed := true;
  end;
  if not v_failed then raise exception 'Cross-couple upsert must be rejected'; end if;

  -- 10. Cleanup triggers (soft delete, status retirement, hard delete)
  reset role;
  update public.timeline_entries set deleted_at = now() where id = v_tl_a;
  update public.bucket_items set deleted_at = now() where id = v_bucket_a;
  update public.agreements set status = 'retired' where id = v_agreement_active;
  delete from public.coupons where id = v_coupon_a;

  select count(*) into v_cnt
  from public.search_embeddings
  where source_id in (v_tl_a, v_bucket_a, v_agreement_active, v_coupon_a);
  if v_cnt <> 0 then
    raise exception 'Expected 0 stale embeddings after delete/soft-delete/retire, found %', v_cnt;
  end if;

  -- 11. Both partners submit weekly reflection & monthly review -> becomes indexable
  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_week_start, 'good', 'hard', 'plan');
  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a2, v_month, 'good', 'hard', 'plan');

  perform set_config('request.jwt.claims', json_build_object('sub', v_a1::text, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.upsert_embedding('weekly_reflections', v_wr_a1, 'h_wr', 'multilingual-e5-small', v_vec_1);
  perform public.upsert_embedding('monthly_reviews', v_mr_a1, 'h_mr', 'multilingual-e5-small', v_vec_1);

  raise notice 'v2_5_search_test PASSED';
end $$;

rollback;
-- <<< END supabase/tests/v2_5_search_test.sql
