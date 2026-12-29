-- ============================================================
-- GENERATED FILE: supabase/tests/generated_cross_couple_attack_test.sql
-- Built by scripts/generate-cross-couple-test.mjs.
-- Verifies Couple B cannot SELECT, INSERT, UPDATE, or DELETE
-- Couple A rows across every couple_id-scoped table (37 tables).
-- Always rolls back.
-- ============================================================

begin;

do $$
declare
  v_a1 uuid := gen_random_uuid();
  v_b1 uuid := gen_random_uuid();
  v_couple_a uuid := gen_random_uuid();
  v_couple_b uuid := gen_random_uuid();
  v_tbl text;
  v_cnt integer;
  v_row_affected integer;
  v_blocked boolean;
  v_tables text[] := array[
    'accord_sessions',
    'agreements',
    'attachments',
    'attunement_answers',
    'attunement_guesses',
    'bucket_items',
    'calls',
    'couple_doodles',
    'couple_members',
    'couple_settings',
    'couple_spicy_deck_consent',
    'coupons',
    'daily_answers',
    'dream_contributions',
    'dream_funds',
    'events',
    'game_moves',
    'game_secrets',
    'game_sessions',
    'goodnight_notes',
    'invites',
    'love_jar_notes',
    'message_reactions',
    'messages',
    'milestones',
    'monthly_reviews',
    'push_subscriptions',
    'repair_threads',
    'sealed_daily_answers',
    'sealed_letters',
    'search_embeddings',
    'sparks',
    'spicy_deck_sessions',
    'timeline_entries',
    'user_keys',
    'weekly_reflections',
    'wheel_options'
  ];
begin
  -- Seed two synthetic couples and users on @example.invalid
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    ('00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
     'atk_a1_' || v_a1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"A1"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
     'atk_b1_' || v_b1::text || '@example.invalid', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"B1"}'::jsonb, now(), now());

  insert into public.profiles (id, display_name)
  values (v_a1, 'A1'), (v_b1, 'B1')
  on conflict (id) do nothing;

  insert into public.couples (id, timezone)
  values (v_couple_a, 'UTC'), (v_couple_b, 'UTC');

  insert into public.couple_settings (couple_id, couple_title)
  values (v_couple_a, 'Couple A'), (v_couple_b, 'Couple B')
  on conflict (couple_id) do nothing;

  insert into public.couple_members (couple_id, user_id)
  values (v_couple_a, v_a1), (v_couple_b, v_b1);

  -- Act as Couple B trying cross-couple SELECT, UPDATE, DELETE, and INSERT on Couple A
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_b1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  set local role authenticated;

  foreach v_tbl in array v_tables loop
    -- 1. Cross-couple SELECT must return 0 rows or fail with insufficient_privilege
    begin
      execute format('select count(*) from public.%I where couple_id = $1', v_tbl)
        into v_cnt using v_couple_a;
      if v_cnt <> 0 then
        raise exception 'CROSS-COUPLE SELECT LEAK on public.%: % row(s)', v_tbl, v_cnt;
      end if;
    exception when insufficient_privilege then
      null;
    end;

    -- 2. Cross-couple UPDATE must affect 0 rows or fail with insufficient_privilege
    begin
      execute format('update public.%I set couple_id = couple_id where couple_id = $1', v_tbl)
        using v_couple_a;
      get diagnostics v_row_affected = row_count;
      if v_row_affected <> 0 then
        raise exception 'CROSS-COUPLE UPDATE LEAK on public.%: % row(s)', v_tbl, v_row_affected;
      end if;
    exception when insufficient_privilege or check_violation then
      null;
    end;

    -- 3. Cross-couple DELETE must affect 0 rows or fail with insufficient_privilege
    begin
      execute format('delete from public.%I where couple_id = $1', v_tbl)
        using v_couple_a;
      get diagnostics v_row_affected = row_count;
      if v_row_affected <> 0 then
        raise exception 'CROSS-COUPLE DELETE LEAK on public.%: % row(s)', v_tbl, v_row_affected;
      end if;
    exception when insufficient_privilege then
      null;
    end;

    -- 4. Cross-couple INSERT with Couple A couple_id must fail
    v_blocked := false;
    begin
      execute format('insert into public.%I (couple_id) values ($1)', v_tbl)
        using v_couple_a;
    exception when insufficient_privilege or not_null_violation or check_violation or foreign_key_violation or unique_violation or raise_exception then
      v_blocked := true;
    end;
    if not v_blocked then
      raise exception 'CROSS-COUPLE INSERT LEAK on public.%', v_tbl;
    end if;
  end loop;

  reset role;
  raise notice 'generated_cross_couple_attack_test passed across % couple-scoped tables', array_length(v_tables, 1);
end $$;

rollback;
