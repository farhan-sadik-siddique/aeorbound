-- ============================================================
-- AEORBOUND: SCHEMA SECURITY LINT (STAGE 2.9.2)
-- File: supabase/tests/schema_lint.sql
--
-- Checks:
--   1. Every public base table has Row Level Security enabled.
--   2. Every SECURITY DEFINER function in public sets search_path.
--   3. anon has zero table, view, or sequence privileges in public.
--   4. anon has EXECUTE strictly on public.keep_alive_ping() only.
--   5. Zero blind/private tables appear in supabase_realtime.
--   6. public.event_types contains zero repair event types.
--   7. authenticated EXECUTE functions match the committed allowlist.
-- ============================================================

begin;

do $$
declare
  v_list text;
  v_unexpected text;
  v_cnt integer;
  v_allowed text[] := array[
    'abandon_repair_thread',
    'accord_results',
    'attunement_partner_ready_questions',
    'both_submitted_monthly_review',
    'both_submitted_weekly_reflection',
    'bucket_merge',
    'buy_empire_property',
    'cancel_game_session',
    'claim_game_reward',
    'clear_couple_doodle',
    'close_accord_session',
    'confirm_agreement',
    'confirm_repair_step',
    'couple_has_mutual_spicy_consent',
    'couple_today',
    'create_agreement',
    'create_couple_invite',
    'create_game_session',
    'data_quality_report',
    'draw_spicy_deck_card',
    'drop_four_in_a_row_disc',
    'get_mind_sync_target',
    'get_monthly_review_pair',
    'get_my_buried_treasure_board',
    'get_partner_public_key',
    'get_repair_thread_state',
    'get_sealed_daily_question',
    'get_sealed_letter_envelopes',
    'get_spicy_deck_state',
    'get_weekly_reflection_pair',
    'goodnight_streak',
    'has_answered_daily_prompt',
    'has_model_consent',
    'is_in_quiet_hours',
    'is_same_couple',
    'join_couple_with_code',
    'keep_alive_ping',
    'leave_couple_space',
    'lock_buried_treasure_board',
    'mark_reason_drawn',
    'move_ludo_token',
    'my_couple_id',
    'on_this_day',
    'partner_answered_today',
    'place_dots_boxes_edge',
    'place_quarto_piece',
    'place_reversi_disc',
    'play_mancala_pit',
    'propose_repair_step',
    'record_event',
    'record_repair_outcome',
    'release_ludo_ransom',
    'resign_chess_game',
    'retire_agreement',
    'roll_empire_turn',
    'roll_ludo_die',
    'save_couple_doodle',
    'search_similar',
    'select_quarto_piece',
    'set_couple_timezone',
    'set_ludo_ransom',
    'set_model_consent',
    'set_spicy_deck_consent',
    'skip_empire_action',
    'start_repair_thread',
    'submit_attunement_guess',
    'submit_buried_treasure_dig',
    'submit_mind_sync_clue',
    'submit_mind_sync_guess',
    'submit_repair_entry',
    'submit_sealed_daily_answer',
    'submit_word_race_guess',
    'timeline_feed',
    'upgrade_empire_property',
    'upsert_embedding'
  ];
begin
  -- 1. Every public base table must have RLS enabled
  select string_agg(tablename, ', ' order by tablename) into v_list
  from pg_tables
  where schemaname = 'public'
    and rowsecurity = false;
  if v_list is not null then
    raise exception 'SCHEMA LINT FAIL: tables without RLS: %', v_list;
  end if;

  -- 2. Every SECURITY DEFINER function in public must set search_path
  select string_agg(p.proname, ', ' order by p.proname) into v_list
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef = true
    and not exists (
      select 1
      from unnest(coalesce(p.proconfig, array[]::text[])) cfg
      where cfg like 'search_path=%'
    );
  if v_list is not null then
    raise exception 'SCHEMA LINT FAIL: SECURITY DEFINER functions missing search_path: %', v_list;
  end if;

  -- 3. anon must have ZERO table/view/sequence privileges in public
  select string_agg(distinct table_name, ', ' order by table_name) into v_list
  from information_schema.role_table_grants
  where table_schema = 'public'
    and grantee = 'anon';
  if v_list is not null then
    raise exception 'SCHEMA LINT FAIL: anon has table privileges on: %', v_list;
  end if;

  -- 4. anon must have EXECUTE strictly on keep_alive_ping only
  select string_agg(distinct p.proname, ', ' order by p.proname) into v_list
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and has_function_privilege('anon', p.oid, 'EXECUTE')
    and p.proname <> 'keep_alive_ping';
  if v_list is not null then
    raise exception 'SCHEMA LINT FAIL: anon has EXECUTE on unexpected functions: %', v_list;
  end if;

  -- 5. Zero blind/private/quarantined tables in supabase_realtime
  -- Note: daily_answers is published by frozen supabase/royal.sql for live
  -- workspace refresh; Realtime enforces daily_answers_select RLS on writes
  -- and default replica identity never broadcasts body text on deletes.
  select string_agg(tablename, ', ' order by tablename) into v_list
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename in (
      'weekly_reflections',
      'monthly_reviews',
      'accord_votes',
      'attunement_answers',
      'repair_threads',
      'repair_entries',
      'repair_confirmations',
      'vault_items',
      'user_keys',
      'search_embeddings',
      'guide_bookmarks',
      'push_subscriptions',
      'notification_preferences',
      'push_log',
      'chat_config',
      'messages',
      'message_reactions',
      'attachments',
      'calls',
      'game_sessions',
      'game_moves',
      'game_secrets',
      'sealed_daily_answers',
      'couple_doodles',
      'couple_spicy_deck_consent',
      'spicy_deck_sessions'
    );
  if v_list is not null then
    raise exception 'SCHEMA LINT FAIL: forbidden tables in supabase_realtime: %', v_list;
  end if;

  -- 6. Zero repair event types in public.event_types
  select count(*) into v_cnt
  from public.event_types
  where lower(event_type) like '%repair%';
  if v_cnt <> 0 then
    raise exception 'SCHEMA LINT FAIL: event_types contains % repair type(s)', v_cnt;
  end if;

  -- 7. authenticated EXECUTE functions must match allowlist exactly
  select string_agg(distinct p.proname, ', ' order by p.proname) into v_unexpected
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and not (p.proname = any(v_allowed));
  if v_unexpected is not null then
    raise exception 'SCHEMA LINT FAIL: unexpected authenticated functions: %', v_unexpected;
  end if;

  -- 8. Strictly server-only game_secrets: zero client policies, zero client privileges
  if to_regclass('public.game_secrets') is not null then
    select count(*) into v_cnt
    from pg_policies
    where schemaname = 'public'
      and tablename = 'game_secrets';
    if v_cnt <> 0 then
      raise exception 'SCHEMA LINT FAIL: game_secrets must have zero RLS policies (found %)', v_cnt;
    end if;

    select count(*) into v_cnt
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name = 'game_secrets'
      and grantee in ('anon', 'authenticated');
    if v_cnt <> 0 then
      raise exception 'SCHEMA LINT FAIL: game_secrets grants privileges to client role (%)', v_cnt;
    end if;
  end if;

  raise notice 'schema_lint passed cleanly';
end $$;

rollback;
