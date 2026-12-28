-- ============================================================
-- GENERATED FILE: supabase/apply/v3_0_stage1_test.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/tests/v3_0_stage1_isolation_test.sql
-- ============================================================
-- >>> START supabase/tests/v3_0_stage1_isolation_test.sql
-- ============================================================
-- AEORBOUND: STAGE 1 (v3.0) COUPLE ISOLATION & HARDENING TEST
-- File: supabase/tests/v3_0_stage1_isolation_test.sql
--
-- Proves inside a single rolled-back transaction:
--   1. Real pairing flow works (CSPRNG invites, sibling invite revocation,
--      orphan solo couple cleanup, max 2 partners enforced).
--   2. Two paired accounts (A1, A2) can read/write authorized shared data,
--      redeem coupons, draw notes, and exchange public keys via RPC.
--   3. A third authenticated paired account (C1) AND an unpaired authenticated
--      account (U1) can read and write NOTHING belonging to Couple A across
--      seeded couple-scoped, owner-scoped, and child tables plus RPCs.
--   4. Same-couple ownership checks block spoofing created_by/sender_id/
--      author_id/redeemed_by and unauthorized updates/deletes on sparks,
--      love_jar_notes, and coupons.
--   5. Unpair + re-pair keeps user_keys and push_subscriptions accessible
--      to their owner and re-links them to the new couple while blocking
--      the former partner.
--   6. Every SECURITY DEFINER function in public includes pg_temp in
--      search_path.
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
  v_d1 uuid := gen_random_uuid();
  v_d2 uuid := gen_random_uuid();
  v_d3 uuid := gen_random_uuid();

  v_couple_a uuid;
  v_solo_a2 uuid;
  v_couple_c uuid;
  v_couple_d uuid;
  v_couple_d_new uuid;

  v_inv_1 jsonb;
  v_inv_2 jsonb;
  v_inv_a2 jsonb;
  v_inv_d jsonb;
  v_inv_d3 jsonb;

  v_code_1 text;
  v_code_2 text;
  v_code_d text;
  v_code_d3 text;

  v_today date;
  v_spark_id uuid;
  v_note_id uuid;
  v_coupon_id uuid;
  v_wheel_id uuid;
  v_milestone_id uuid;
  v_vault_id uuid;
  v_letter_id uuid;
  v_cycle_id uuid;
  v_symptom_id uuid;
  v_checkin_id uuid;
  v_tl_id uuid;
  v_gn_id uuid;
  v_bucket_id uuid := gen_random_uuid();
  v_fund_id uuid;
  v_contrib_id uuid;
  v_accord_sess_id uuid;
  v_accord_item_id uuid;
  v_ag_id uuid;
  v_thread_id uuid;
  v_sub_a1 uuid;
  v_sub_d1 uuid;
  v_event_id uuid;
  v_cnt integer;
  v_affected integer;
  v_blocked boolean;
  v_pub_uid uuid;
  v_bad_funcs text;
begin
  -- ------------------------------------------------------------
  -- 0. Verify every SECURITY DEFINER function in public sets pg_temp
  -- ------------------------------------------------------------
  select string_agg(p.proname, ', ' order by p.proname)
    into v_bad_funcs
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef = true
    and not exists (
      select 1
      from unnest(coalesce(p.proconfig, array[]::text[])) cfg
      where cfg like 'search_path=%pg_temp%'
    );
  if v_bad_funcs is not null then
    raise exception 'STAGE1 FAIL: SECURITY DEFINER functions missing pg_temp in search_path: %', v_bad_funcs;
  end if;

  -- Seed synthetic auth users (handle_new_user trigger creates profiles + manuals)
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     's1_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
     's1_a2_' || v_a2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 A2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_c1, 'authenticated', 'authenticated',
     's1_c1_' || v_c1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 C1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_u1, 'authenticated', 'authenticated',
     's1_u1_' || v_u1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 U1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_d1, 'authenticated', 'authenticated',
     's1_d1_' || v_d1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 D1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_d2, 'authenticated', 'authenticated',
     's1_d2_' || v_d2::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 D2"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_d3, 'authenticated', 'authenticated',
     's1_d3_' || v_d3::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"S1 D3"}'::jsonb, now(), now());

  -- Seed a push_log row for A1 as privileged setup role (no client INSERT grant)
  insert into public.push_log (user_id, kind, status, http_status)
  values (v_a1, 'signal', 'sent', 201);

  -- ------------------------------------------------------------
  -- 1. PAIRING FLOW: CSPRNG invites, sibling revoke, orphan cleanup
  -- ------------------------------------------------------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  v_inv_1 := public.create_couple_invite();
  v_inv_2 := public.create_couple_invite();
  v_couple_a := (v_inv_1->>'couple_id')::uuid;
  v_code_1 := v_inv_1->>'code';
  v_code_2 := v_inv_2->>'code';

  if v_code_1 !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'
     or v_code_2 !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'STAGE1 FAIL: invalid invite code format (% / %)', v_code_1, v_code_2;
  end if;

  -- A2 previously creates their own solo invite (creates orphan solo couple)
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_inv_a2 := public.create_couple_invite();
  v_solo_a2 := (v_inv_a2->>'couple_id')::uuid;

  -- A2 joins Couple A using v_code_1
  if public.join_couple_with_code(v_code_1) <> v_couple_a then
    raise exception 'STAGE1 FAIL: A2 did not join Couple A';
  end if;

  -- Confirm orphan solo couple row for A2 was deleted and sibling invite v_code_2 was revoked
  reset role;
  select count(*) into v_cnt from public.couples where id = v_solo_a2;
  if v_cnt <> 0 then
    raise exception 'STAGE1 FAIL: orphan solo couple % was not deleted on join', v_solo_a2;
  end if;

  select count(*) into v_cnt from public.invites where couple_id = v_couple_a and used_at is null;
  if v_cnt <> 0 then
    raise exception 'STAGE1 FAIL: sibling unused invite remained after pairing (count=%)', v_cnt;
  end if;

  -- Create a separate Couple C for third authenticated user C1
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;
  v_couple_c := ((public.create_couple_invite())->>'couple_id')::uuid;

  -- C1 must NOT be able to join Couple A with either used v_code_1 or revoked v_code_2
  v_blocked := false;
  begin
    perform public.join_couple_with_code(v_code_1);
  exception when others then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: C1 reused consumed invite code'; end if;

  v_blocked := false;
  begin
    perform public.join_couple_with_code(v_code_2);
  exception when others then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: C1 used revoked sibling invite code'; end if;

  -- ------------------------------------------------------------
  -- 2. SEED REAL DATA AS COUPLE A (A1) & VERIFY PARTNER A2 ACCESS
  -- ------------------------------------------------------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  v_today := public.couple_today(v_couple_a);

  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'Couple A Secret Title');

  insert into public.sparks (couple_id, sender_id, spark_key, title, message)
  values (v_couple_a, v_a1, 'miss', 'Thinking of you', 'Secret spark')
  returning id into v_spark_id;

  insert into public.love_jar_notes (couple_id, author_id, note)
  values (v_couple_a, v_a1, 'Secret love jar note')
  returning id into v_note_id;

  insert into public.coupons (couple_id, created_by, title, description)
  values (v_couple_a, v_a1, 'Coffee date', 'Redeem anytime')
  returning id into v_coupon_id;

  insert into public.wheel_options (couple_id, category, label)
  values (v_couple_a, 'date', 'Rooftop tea')
  returning id into v_wheel_id;

  insert into public.milestones (couple_id, created_by, title, milestone_date)
  values (v_couple_a, v_a1, 'First trip', v_today)
  returning id into v_milestone_id;

  insert into public.vault_items (owner_id, title, notes, encrypted)
  values (v_a1, 'Surprise gift', 'Hidden from partner and others', false)
  returning id into v_vault_id;

  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date, encrypted)
  values (v_couple_a, v_a1, 'Unlocked letter', 'Couple only body', v_today, false)
  returning id into v_letter_id;

  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today, 'Best moment?', v_a1, 'A1 answer');

  insert into public.checkins (owner_id, checkin_date, mood, energy, social_battery)
  values (v_a1, v_today, 8, 7, 6)
  returning id into v_checkin_id;

  insert into public.cycle_events (owner_id, start_date, flow)
  values (v_a1, v_today, 'light')
  returning id into v_cycle_id;

  insert into public.symptom_logs (owner_id, log_date, symptoms)
  values (v_a1, v_today, array['tired'])
  returning id into v_symptom_id;

  insert into public.timeline_entries (couple_id, entry_date, title, body, created_by)
  values (v_couple_a, v_today, 'Couple memory', 'Private memory body', v_a1)
  returning id into v_tl_id;

  insert into public.goodnight_notes (couple_id, user_id, night_date, note)
  values (v_couple_a, v_a1, v_today, 'Sleep well')
  returning id into v_gn_id;

  insert into public.weekly_reflections (couple_id, user_id, week_start, went_well, was_hard, intention)
  values (v_couple_a, v_a1, date_trunc('week', v_today)::date, 'w', 'h', 'i');

  insert into public.monthly_reviews (couple_id, user_id, month, went_well, was_hard, intention)
  values (v_couple_a, v_a1, date_trunc('month', v_today)::date, 'w', 'h', 'i');

  insert into public.bucket_items (id, couple_id, title, position, created_by)
  values (v_bucket_id, v_couple_a, 'See aurora', 1, v_a1);

  insert into public.dream_funds (couple_id, title, target_minor, created_by)
  values (v_couple_a, 'Kyoto trip', 100000, v_a1)
  returning id into v_fund_id;

  insert into public.dream_contributions (fund_id, couple_id, amount_minor, contributed_by, contributed_on)
  values (v_fund_id, v_couple_a, 5000, v_a1, v_today)
  returning id into v_contrib_id;

  insert into public.accord_sessions (couple_id, kind, title, created_by)
  values (v_couple_a, 'movie', 'Friday film', v_a1)
  returning id into v_accord_sess_id;

  insert into public.accord_items (session_id, label, added_by)
  values (v_accord_sess_id, 'Past Lives', v_a1)
  returning id into v_accord_item_id;

  insert into public.accord_votes (item_id, voter_id, vote)
  values (v_accord_item_id, v_a1, 'yes');

  insert into public.attunement_answers (couple_id, subject_id, question_id, answer_option)
  values (v_couple_a, v_a1, 'q_coffee', 2);

  select id into v_ag_id from public.create_agreement('Sunday walk', '30 min walk', v_today + 7);
  select id into v_thread_id from public.start_repair_thread(1);

  v_event_id := public.record_event('pulse_logged', 1::smallint, '{"mood":8,"energy":7,"social_battery":6}'::jsonb, gen_random_uuid(), now());
  perform public.set_model_consent('card_picker', true);

  insert into public.user_settings (user_id, hide_streaks) values (v_a1, true);
  insert into public.guide_bookmarks (user_id, guide_id) values (v_a1, 'sleep-basics');

  insert into public.user_keys (
    user_id, couple_id, public_key, wrapped_priv_passphrase, wrapped_priv_recovery, kdf_params, version
  ) values (
    v_a1, v_couple_a,
    '{"kty":"EC","crv":"P-256","x":"a1-x","y":"a1-y"}'::jsonb,
    '{"ciphertext":"wrap-a1-pp","nonce":"n1","salt":"s1"}'::jsonb,
    '{"ciphertext":"wrap-a1-rec","nonce":"n2","salt":"s2"}'::jsonb,
    '{"kdf":"PBKDF2-HMAC-SHA256","iterations":600000}'::jsonb,
    1
  );

  insert into public.push_subscriptions (user_id, couple_id, endpoint, p256dh, auth)
  values (v_a1, v_couple_a, 'https://push.example.invalid/s1-a1', 'p256_a1', 'auth_a1')
  returning id into v_sub_a1;

  insert into public.notification_preferences (user_id, show_details, quiet_start, quiet_end)
  values (v_a1, false, '22:00'::time, '07:00'::time);

  -- Switch to Partner A2: verify legitimate couple sharing + owner boundaries
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_a2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

  if (select count(*) from public.profiles where id = v_a1) <> 1
     or (select count(*) from public.couples where id = v_couple_a) <> 1
     or (select count(*) from public.couple_members where couple_id = v_couple_a) <> 2
     or (select count(*) from public.couple_settings where couple_id = v_couple_a) <> 1
     or (select count(*) from public.sparks where id = v_spark_id) <> 1
     or (select count(*) from public.love_jar_notes where id = v_note_id) <> 1
     or (select count(*) from public.coupons where id = v_coupon_id) <> 1
     or (select count(*) from public.wheel_options where id = v_wheel_id) <> 1
     or (select count(*) from public.milestones where id = v_milestone_id) <> 1
     or (select count(*) from public.sealed_letters where id = v_letter_id) <> 1
     or (select count(*) from public.checkins where id = v_checkin_id) <> 1
     or (select count(*) from public.cycle_events where id = v_cycle_id) <> 1
     or (select count(*) from public.symptom_logs where id = v_symptom_id) <> 1
     or (select count(*) from public.timeline_entries where id = v_tl_id) <> 1
     or (select count(*) from public.goodnight_notes where id = v_gn_id) <> 1
     or (select count(*) from public.bucket_items where id = v_bucket_id) <> 1
     or (select count(*) from public.dream_funds where id = v_fund_id) <> 1
     or (select count(*) from public.dream_contributions where id = v_contrib_id) <> 1
     or (select count(*) from public.accord_sessions where id = v_accord_sess_id) <> 1
     or (select count(*) from public.accord_items where id = v_accord_item_id) <> 1
     or (select count(*) from public.agreements where id = v_ag_id) <> 1
     or (select count(*) from public.repair_threads where id = v_thread_id) <> 1
     or (select count(*) from public.events where id = v_event_id) <> 1
  then
    raise exception 'STAGE1 FAIL: Partner A2 could not read authorized Couple A rows';
  end if;

  -- Partner A2 CAN get A1 public key via RPC, draw A1 note via RPC, redeem A1 coupon
  select g.user_id into v_pub_uid from public.get_partner_public_key() g;
  if v_pub_uid <> v_a1 then
    raise exception 'STAGE1 FAIL: Partner A2 could not fetch A1 public key via RPC';
  end if;

  perform public.mark_reason_drawn(v_note_id);
  update public.coupons set redeemed_at = now(), redeemed_by = v_a2 where id = v_coupon_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 1 then
    raise exception 'STAGE1 FAIL: Partner A2 could not redeem A1 coupon';
  end if;

  -- Partner A2 MUST NOT read A1 strictly owner-only tables
  if (select count(*) from public.vault_items where id = v_vault_id) <> 0
     or (select count(*) from public.user_keys where user_id = v_a1) <> 0
     or (select count(*) from public.push_subscriptions where id = v_sub_a1) <> 0
     or (select count(*) from public.notification_preferences where user_id = v_a1) <> 0
     or (select count(*) from public.push_log where user_id = v_a1) <> 0
     or (select count(*) from public.user_settings where user_id = v_a1) <> 0
     or (select count(*) from public.guide_bookmarks where user_id = v_a1) <> 0
     or (select count(*) from public.model_consent where user_id = v_a1) <> 0
     or (select count(*) from public.accord_votes where item_id = v_accord_item_id) <> 0
     or (select count(*) from public.attunement_answers where subject_id = v_a1) <> 0
     or (select count(*) from public.weekly_reflections where user_id = v_a1) <> 0
     or (select count(*) from public.monthly_reviews where user_id = v_a1) <> 0
     or (select count(*) from public.daily_answers where author_id = v_a1) <> 0
  then
    raise exception 'STAGE1 FAIL: Partner A2 read A1 owner-only or unrevealed row';
  end if;

  -- Same-couple ownership hardening checks on sparks, love_jar_notes, coupons
  v_blocked := false;
  begin
    insert into public.sparks (couple_id, sender_id, spark_key, title)
    values (v_couple_a, v_a1, 'miss', 'Spoofed spark');
  exception when insufficient_privilege or check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: A2 spoofed sender_id on sparks'; end if;

  v_blocked := false;
  begin
    insert into public.love_jar_notes (couple_id, author_id, note)
    values (v_couple_a, v_a1, 'Spoofed note');
  exception when insufficient_privilege or check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: A2 spoofed author_id on love_jar_notes'; end if;

  v_blocked := false;
  begin
    insert into public.coupons (couple_id, created_by, title)
    values (v_couple_a, v_a1, 'Spoofed coupon');
  exception when insufficient_privilege or check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: A2 spoofed created_by on coupons'; end if;

  update public.sparks set title = 'Hijacked' where id = v_spark_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE1 FAIL: A2 updated A1 spark'; end if;

  delete from public.sparks where id = v_spark_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE1 FAIL: A2 deleted A1 spark'; end if;

  update public.love_jar_notes set note = 'Hijacked' where id = v_note_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE1 FAIL: A2 updated A1 love_jar_note'; end if;

  delete from public.love_jar_notes where id = v_note_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE1 FAIL: A2 deleted A1 love_jar_note'; end if;

  delete from public.coupons where id = v_coupon_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then raise exception 'STAGE1 FAIL: A2 deleted A1 coupon'; end if;

  v_blocked := false;
  begin
    update public.coupons set redeemed_by = v_a1 where id = v_coupon_id;
  exception when insufficient_privilege or check_violation then v_blocked := true;
  end;
  if not v_blocked then raise exception 'STAGE1 FAIL: A2 forged redeemed_by on coupon'; end if;

  -- ------------------------------------------------------------
  -- 3. THIRD AUTHENTICATED ACCOUNT (C1, paired in Couple C)
  --    AND UNPAIRED AUTHENTICATED ACCOUNT (U1)
  -- ------------------------------------------------------------
  for v_pub_uid in select unnest(array[v_c1, v_u1]) loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_pub_uid::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);

    -- Zero rows readable across ALL seeded Couple A & A1 rows
    if (select count(*) from public.profiles where id in (v_a1, v_a2)) <> 0
       or (select count(*) from public.couples where id = v_couple_a) <> 0
       or (select count(*) from public.couple_members where couple_id = v_couple_a) <> 0
       or (select count(*) from public.invites where couple_id = v_couple_a) <> 0
       or (select count(*) from public.couple_settings where couple_id = v_couple_a) <> 0
       or (select count(*) from public.partner_manuals where owner_id in (v_a1, v_a2)) <> 0
       or (select count(*) from public.sparks where couple_id = v_couple_a) <> 0
       or (select count(*) from public.love_jar_notes where couple_id = v_couple_a) <> 0
       or (select count(*) from public.coupons where couple_id = v_couple_a) <> 0
       or (select count(*) from public.wheel_options where couple_id = v_couple_a) <> 0
       or (select count(*) from public.milestones where couple_id = v_couple_a) <> 0
       or (select count(*) from public.vault_items where owner_id = v_a1) <> 0
       or (select count(*) from public.sealed_letters where couple_id = v_couple_a) <> 0
       or (select count(*) from public.daily_answers where couple_id = v_couple_a) <> 0
       or (select count(*) from public.checkins where owner_id = v_a1) <> 0
       or (select count(*) from public.cycle_events where owner_id = v_a1) <> 0
       or (select count(*) from public.symptom_logs where owner_id = v_a1) <> 0
       or (select count(*) from public.timeline_entries where couple_id = v_couple_a) <> 0
       or (select count(*) from public.goodnight_notes where couple_id = v_couple_a) <> 0
       or (select count(*) from public.weekly_reflections where couple_id = v_couple_a) <> 0
       or (select count(*) from public.monthly_reviews where couple_id = v_couple_a) <> 0
       or (select count(*) from public.bucket_items where couple_id = v_couple_a) <> 0
       or (select count(*) from public.dream_funds where couple_id = v_couple_a) <> 0
       or (select count(*) from public.dream_contributions where couple_id = v_couple_a) <> 0
       or (select count(*) from public.accord_sessions where couple_id = v_couple_a) <> 0
       or (select count(*) from public.accord_items where session_id = v_accord_sess_id) <> 0
       or (select count(*) from public.accord_votes where item_id = v_accord_item_id) <> 0
       or (select count(*) from public.attunement_answers where couple_id = v_couple_a) <> 0
       or (select count(*) from public.agreements where couple_id = v_couple_a) <> 0
       or (select count(*) from public.agreement_confirmations where agreement_id = v_ag_id) <> 0
       or (select count(*) from public.repair_threads where couple_id = v_couple_a) <> 0
       or (select count(*) from public.events where couple_id = v_couple_a) <> 0
       or (select count(*) from public.model_consent where user_id = v_a1) <> 0
       or (select count(*) from public.user_settings where user_id = v_a1) <> 0
       or (select count(*) from public.guide_bookmarks where user_id = v_a1) <> 0
       or (select count(*) from public.user_keys where user_id = v_a1) <> 0
       or (select count(*) from public.push_subscriptions where user_id = v_a1) <> 0
       or (select count(*) from public.notification_preferences where user_id = v_a1) <> 0
       or (select count(*) from public.push_log where user_id = v_a1) <> 0
    then
      raise exception 'STAGE1 FAIL: outside user % read Couple A row', v_pub_uid;
    end if;

    -- Zero rows writable via UPDATE against seeded Couple A rows
    update public.couple_settings set couple_title = 'X' where couple_id = v_couple_a;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated couple_settings'; end if;

    update public.sparks set title = 'X' where id = v_spark_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated sparks'; end if;

    update public.coupons set title = 'X' where id = v_coupon_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated coupons'; end if;

    update public.love_jar_notes set note = 'X' where id = v_note_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated love_jar_notes'; end if;

    update public.vault_items set title = 'X' where id = v_vault_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated vault_items'; end if;

    update public.user_keys set version = 9 where user_id = v_a1;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated user_keys'; end if;

    update public.push_subscriptions set enabled = false where id = v_sub_a1;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated push_subscriptions'; end if;

    update public.bucket_items set title = 'X' where id = v_bucket_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated bucket_items'; end if;

    update public.profiles set display_name = 'X' where id = v_a1;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider updated profiles'; end if;

    -- Zero rows removable via DELETE against seeded Couple A rows
    delete from public.sparks where id = v_spark_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider deleted sparks'; end if;

    delete from public.coupons where id = v_coupon_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider deleted coupons'; end if;

    delete from public.vault_items where id = v_vault_id;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider deleted vault_items'; end if;

    delete from public.push_subscriptions where id = v_sub_a1;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then raise exception 'STAGE1 FAIL: outsider deleted push_subscriptions'; end if;

    -- INSERT with Couple A couple_id (all NOT NULL columns filled so WITH CHECK is actually exercised)
    v_blocked := false;
    begin
      insert into public.sparks (couple_id, sender_id, spark_key, title)
      values (v_couple_a, v_pub_uid, 'miss', 'Attack');
    exception when insufficient_privilege or check_violation then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider inserted spark into Couple A'; end if;

    v_blocked := false;
    begin
      insert into public.coupons (couple_id, created_by, title)
      values (v_couple_a, v_pub_uid, 'Attack');
    exception when insufficient_privilege or check_violation then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider inserted coupon into Couple A'; end if;

    v_blocked := false;
    begin
      insert into public.love_jar_notes (couple_id, author_id, note)
      values (v_couple_a, v_pub_uid, 'Attack');
    exception when insufficient_privilege or check_violation then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider inserted love_jar_note into Couple A'; end if;

    v_blocked := false;
    begin
      insert into public.user_keys (
        user_id, couple_id, public_key, wrapped_priv_passphrase, wrapped_priv_recovery, kdf_params, version
      ) values (
        v_pub_uid, v_couple_a, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, 1
      );
    exception when insufficient_privilege or check_violation then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider inserted user_keys into Couple A'; end if;

    v_blocked := false;
    begin
      insert into public.push_subscriptions (user_id, couple_id, endpoint, p256dh, auth)
      values (v_pub_uid, v_couple_a, 'https://push.example.invalid/atk', 'k', 'a');
    exception when insufficient_privilege or check_violation then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider inserted push_subscription into Couple A'; end if;

    -- Cross-couple RPC attacks
    if public.couple_today(v_couple_a) is not null then
      raise exception 'STAGE1 FAIL: outsider read Couple A timezone date via couple_today';
    end if;

    if public.is_same_couple(v_a1) <> false then
      raise exception 'STAGE1 FAIL: is_same_couple returned true for outsider';
    end if;

    if public.has_model_consent(v_a1, 'card_picker') <> false then
      raise exception 'STAGE1 FAIL: outsider read A1 model consent';
    end if;

    if (select count(*) from public.get_sealed_letter_envelopes()) <> 0 then
      raise exception 'STAGE1 FAIL: outsider saw Couple A sealed letter envelopes';
    end if;

    v_blocked := false;
    begin
      perform public.is_in_quiet_hours(v_a1, now());
    exception when others then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider probed A1 quiet hours'; end if;

    v_blocked := false;
    begin
      perform public.mark_reason_drawn(v_note_id);
    exception when others then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider marked Couple A note drawn'; end if;

    v_blocked := false;
    begin
      perform public.accord_results(v_accord_sess_id);
    exception when others then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider called accord_results on Couple A'; end if;

    v_blocked := false;
    begin
      perform public.submit_attunement_guess(v_a1, 'q_coffee', 2::smallint);
    exception when others then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider guessed Couple A attunement'; end if;

    v_blocked := false;
    begin
      perform public.bucket_merge(jsonb_build_array(jsonb_build_object(
        'id', v_bucket_id::text,
        'title', 'Overwrite',
        'notes', null,
        'status', 'done',
        'position_key', '000001',
        'title_hlc', '999999999999999:00001:evil',
        'notes_hlc', '999999999999999:00001:evil',
        'status_hlc', '999999999999999:00001:evil',
        'position_hlc', '999999999999999:00001:evil',
        'added_hlc', '999999999999999:00001:evil',
        'deleted_hlc', null
      )));
    exception when others then v_blocked := true;
    end;
    if not v_blocked then raise exception 'STAGE1 FAIL: outsider overwrote Couple A bucket item via bucket_merge'; end if;
  end loop;

  -- ------------------------------------------------------------
  -- 4. UNPAIR & RE-PAIR LIFECYCLE: user_keys & push_subscriptions
  -- ------------------------------------------------------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_inv_d := public.create_couple_invite();
  v_couple_d := (v_inv_d->>'couple_id')::uuid;
  v_code_d := v_inv_d->>'code';

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.join_couple_with_code(v_code_d);

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  insert into public.user_keys (
    user_id, couple_id, public_key, wrapped_priv_passphrase, wrapped_priv_recovery, kdf_params, version
  ) values (
    v_d1, v_couple_d,
    '{"kty":"EC","crv":"P-256","x":"d1-x","y":"d1-y"}'::jsonb,
    '{"ciphertext":"wrap-d1-pp"}'::jsonb,
    '{"ciphertext":"wrap-d1-rec"}'::jsonb,
    '{"iterations":600000}'::jsonb,
    1
  );
  insert into public.push_subscriptions (user_id, couple_id, endpoint, p256dh, auth)
  values (v_d1, v_couple_d, 'https://push.example.invalid/s1-d1', 'p256_d1', 'auth_d1')
  returning id into v_sub_d1;

  -- D1 leaves Couple D
  perform public.leave_couple_space();

  -- While unpaired, D1 can still SELECT own user_keys and push_subscriptions (couple_id cleared to NULL)
  if (select count(*) from public.user_keys where user_id = v_d1) <> 1 then
    raise exception 'STAGE1 FAIL: unpaired D1 lost read access to own user_keys';
  end if;
  if (select count(*) from public.push_subscriptions where id = v_sub_d1 and couple_id is null) <> 1 then
    raise exception 'STAGE1 FAIL: leave_couple_space did not clear push_subscriptions.couple_id';
  end if;

  -- D3 invites D1 to a new couple; D1 joins
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d3::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  v_inv_d3 := public.create_couple_invite();
  v_couple_d_new := (v_inv_d3->>'couple_id')::uuid;
  v_code_d3 := v_inv_d3->>'code';

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  perform public.join_couple_with_code(v_code_d3);

  -- D1's user_keys and push_subscriptions are re-linked to v_couple_d_new and D1 can UPDATE user_keys
  update public.user_keys set version = 2 where user_id = v_d1 and couple_id = v_couple_d_new;
  get diagnostics v_affected = row_count;
  if v_affected <> 1 then
    raise exception 'STAGE1 FAIL: re-paired D1 could not update user_keys in new couple';
  end if;
  if (select count(*) from public.push_subscriptions where id = v_sub_d1 and couple_id = v_couple_d_new) <> 1 then
    raise exception 'STAGE1 FAIL: re-paired D1 push_subscriptions not re-linked to new couple';
  end if;

  -- Former partner D2 cannot read D1's keys or push subscriptions, and get_partner_public_key() rejects unpaired D2
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_d2::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  if (select count(*) from public.user_keys where user_id = v_d1) <> 0
     or (select count(*) from public.push_subscriptions where user_id = v_d1) <> 0
  then
    raise exception 'STAGE1 FAIL: former partner D2 accessed D1 keys or push data after unpair';
  end if;

  v_blocked := false;
  begin
    perform public.get_partner_public_key();
  exception when raise_exception then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'STAGE1 FAIL: unpaired former partner D2 called get_partner_public_key() without error';
  end if;

  reset role;
  raise notice 'PASS: v3_0_stage1_isolation_test passed all assertions (2 paired vs 3rd + unpaired + re-pair + ownership + search_path)';
end $$;

rollback;
-- <<< END supabase/tests/v3_0_stage1_isolation_test.sql
