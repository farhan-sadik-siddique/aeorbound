-- ============================================================
-- AEORBOUND: STAGE 2.3.1 TIMELINE AND ON THIS DAY TESTS
-- File: supabase/tests/v2_3_timeline_test.sql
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
  v_today_a date;
  v_entry_id uuid := gen_random_uuid();
  v_locked_letter_id uuid;
  v_unlocked_letter_id uuid;
  v_cnt int;
  v_title text;
  v_failed boolean;
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) values
    (
      '00000000-0000-0000-0000-000000000000', v_a1, 'authenticated', 'authenticated',
      'v23_tl_a1_' || v_a1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline A1"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_a2, 'authenticated', 'authenticated',
      'v23_tl_a2_' || v_a2::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline A2"}'::jsonb, now(), now()
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_b1, 'authenticated', 'authenticated',
      'v23_tl_b1_' || v_b1::text || '@example.invalid', '', now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"display_name":"Timeline B1"}'::jsonb, now(), now()
    );

  insert into public.couples (timezone) values ('Asia/Dhaka') returning id into v_couple_a;
  insert into public.couples (timezone) values ('America/New_York') returning id into v_couple_b;

  insert into public.couple_members (couple_id, user_id) values
    (v_couple_a, v_a1),
    (v_couple_a, v_a2),
    (v_couple_b, v_b1);

  -- 1. Check timeline_entries is in supabase_realtime and no DELETE grant exists
  select count(*) into v_cnt
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'timeline_entries';
  if v_cnt <> 1 then
    raise exception 'FAIL: timeline_entries must be in supabase_realtime';
  end if;

  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name = 'timeline_entries'
    and grantee = 'authenticated'
    and privilege_type = 'DELETE';
  if v_cnt <> 0 then
    raise exception 'FAIL: timeline_entries must not grant DELETE to authenticated';
  end if;

  -- 2. Seed couple A data as A1
  perform set_config('request.jwt.claims', json_build_object('sub', v_a1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_today_a := public.couple_today(v_couple_a);

  -- Earlier-year timeline entry for On This Day
  insert into public.timeline_entries (id, couple_id, entry_date, title, body, created_by)
  values (v_entry_id, v_couple_a, (v_today_a - interval '1 year')::date, 'First train ride', 'Clear morning', v_a1);

  -- Locked future letter (must NEVER appear even to sender in timeline_feed)
  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'HIDDEN_LOCKED_TITLE', 'HIDDEN_LOCKED_BODY', v_today_a + 10)
  returning id into v_locked_letter_id;

  -- Unlocked letter (title/body must NEVER appear; only sender + date)
  insert into public.sealed_letters (couple_id, sender_id, title, body, unlock_date)
  values (v_couple_a, v_a1, 'PRIVATE_LETTER_TITLE', 'PRIVATE_LETTER_BODY', v_today_a - 1)
  returning id into v_unlocked_letter_id;

  -- Private Drawer item (must NEVER appear)
  insert into public.vault_items (owner_id, title, notes)
  values (v_a1, 'SECRET_DRAWER_ITEM', 'Hidden gift idea');

  -- Unrevealed daily answer (must NEVER appear)
  insert into public.daily_answers (couple_id, prompt_date, prompt_text, author_id, answer)
  values (v_couple_a, v_today_a, 'Prompt', v_a1, 'UNREVEALED_ANSWER');

  -- Verify locked letter, drawer item, and unrevealed answer are absent
  select count(*) into v_cnt
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30)
  where ref_id = v_locked_letter_id
     or title ilike '%HIDDEN_LOCKED%'
     or title ilike '%PRIVATE_LETTER%'
     or title ilike '%SECRET_DRAWER%'
     or title ilike '%UNREVEALED_ANSWER%';
  if v_cnt <> 0 then
    raise exception 'FAIL: sensitive data leaked into timeline_feed (%)', v_cnt;
  end if;

  -- Verify unlocked letter shows sender label only
  select tf.title into v_title
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30) tf
  where tf.kind = 'letter'
    and tf.ref_id = v_unlocked_letter_id;
  if v_title <> 'Letter from Timeline A1' then
    raise exception 'FAIL: unexpected unlocked letter timeline title: %', v_title;
  end if;

  -- Verify On This Day returns earlier-year matching calendar day, not today
  select count(*) into v_cnt
  from public.on_this_day(v_today_a)
  where ref_id = v_entry_id;
  if v_cnt <> 1 then
    raise exception 'FAIL: on_this_day missed earlier-year entry';
  end if;

  -- Day after should NOT match that entry
  select count(*) into v_cnt
  from public.on_this_day(v_today_a + 1)
  where ref_id = v_entry_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: on_this_day matched wrong date';
  end if;

  -- Soft delete hides entry from timeline_feed
  update public.timeline_entries set deleted_at = now() where id = v_entry_id;
  select count(*) into v_cnt
  from public.timeline_feed('2000-01-01'::date, v_today_a + 30)
  where ref_id = v_entry_id;
  if v_cnt <> 0 then
    raise exception 'FAIL: soft-deleted entry still appeared in timeline_feed';
  end if;

  -- Hard delete must fail
  v_failed := false;
  begin
    delete from public.timeline_entries where id = v_entry_id;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL: hard delete on timeline_entries must fail';
  end if;

  -- Cross-couple B1 sees zero items from couple A
  perform set_config('request.jwt.claims', json_build_object('sub', v_b1, 'role', 'authenticated')::text, true);
  select count(*) into v_cnt from public.timeline_feed('2000-01-01'::date, v_today_a + 30);
  if v_cnt <> 0 then
    raise exception 'FAIL: B1 saw couple A timeline items (%)', v_cnt;
  end if;

  reset role;
  raise notice 'PASS: v2_3_timeline_test.sql passed all assertions';
end $$;

rollback;
