-- ============================================================
-- GENERATED FILE: supabase/apply/v2_5_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v2_5_search.sql
-- ============================================================
-- >>> START supabase/v2_5_search.sql
-- ============================================================
-- AEORBOUND: STAGE 2.5.3 SEARCH EMBEDDINGS, PGVECTOR, CONSENT
-- File: supabase/v2_5_search.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Privacy rules:
--   - public.search_embeddings stores 384-dim embeddings ONLY for the
--     10 explicitly allowlisted tables when rows pass couple visibility rules.
--   - Private Drawer (vault_items), all Repair tables (repair_*),
--     daily_answers, accord_votes, attunement_answers, locked letters,
--     undrawn Reasons, unrevealed reflections/reviews, draft/retired
--     agreements, and soft-deleted rows are strictly rejected.
--   - Direct client grants on public.search_embeddings are SELECT and DELETE
--     only (no direct INSERT/UPDATE). Writes go through SECURITY DEFINER
--     public.upsert_embedding(...).
--   - public.search_embeddings is NOT added to supabase_realtime.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. PGVECTOR EXTENSION (installed in extensions schema)
-- ------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

grant usage on schema extensions to authenticated;

-- ------------------------------------------------------------
-- 2. LOVE_JAR_NOTES DRAW TRACKING (undrawn Reasons stay unindexed)
-- ------------------------------------------------------------
alter table public.love_jar_notes
  add column if not exists drawn_at timestamptz;

alter table public.love_jar_notes
  add column if not exists drawn_by uuid references public.profiles(id) on delete set null;

create or replace function public.mark_reason_drawn(p_note_id uuid)
returns public.love_jar_notes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_row public.love_jar_notes;
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  update public.love_jar_notes
  set
    drawn_at = coalesce(drawn_at, now()),
    drawn_by = coalesce(drawn_by, v_user)
  where id = p_note_id
    and couple_id = v_couple
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Reason not found in your couple space';
  end if;

  return v_row;
end;
$$;

-- ------------------------------------------------------------
-- 3. SEARCH_EMBEDDINGS TABLE (couple-only RLS, no Realtime)
-- ------------------------------------------------------------
create table if not exists public.search_embeddings (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  source_table text not null check (
    source_table in (
      'timeline_entries',
      'goodnight_notes',
      'weekly_reflections',
      'monthly_reviews',
      'agreements',
      'bucket_items',
      'love_jar_notes',
      'coupons',
      'milestones',
      'sealed_letters'
    )
  ),
  source_id uuid not null,
  text_hash text not null check (char_length(trim(text_hash)) between 1 and 128),
  model_key text not null check (char_length(trim(model_key)) between 1 and 64),
  embedding extensions.vector(384) not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint search_embeddings_unique unique (source_table, source_id, model_key)
);

create index if not exists idx_search_embeddings_couple_model
  on public.search_embeddings (couple_id, model_key, source_table);

create index if not exists idx_search_embeddings_source
  on public.search_embeddings (source_table, source_id);

alter table public.search_embeddings enable row level security;

drop policy if exists "search_embeddings_select_couple" on public.search_embeddings;
create policy "search_embeddings_select_couple" on public.search_embeddings
  for select using (couple_id = public.my_couple_id());

drop policy if exists "search_embeddings_delete_couple" on public.search_embeddings;
create policy "search_embeddings_delete_couple" on public.search_embeddings
  for delete using (couple_id = public.my_couple_id());

-- ------------------------------------------------------------
-- 4. INTERNAL VISIBILITY PREDICATE HELPER
-- ------------------------------------------------------------
create or replace function public.is_search_source_visible(
  p_couple uuid,
  p_source_table text,
  p_source_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if p_couple is null or p_source_id is null then
    return false;
  end if;

  case p_source_table
    when 'timeline_entries' then
      return exists (
        select 1 from public.timeline_entries t
        where t.id = p_source_id
          and t.couple_id = p_couple
          and t.deleted_at is null
      );
    when 'goodnight_notes' then
      return exists (
        select 1 from public.goodnight_notes g
        where g.id = p_source_id
          and g.couple_id = p_couple
          and g.note is not null
      );
    when 'weekly_reflections' then
      return exists (
        select 1 from public.weekly_reflections w
        where w.id = p_source_id
          and w.couple_id = p_couple
          and public.both_submitted_weekly_reflection(p_couple, w.week_start)
      );
    when 'monthly_reviews' then
      return exists (
        select 1 from public.monthly_reviews m
        where m.id = p_source_id
          and m.couple_id = p_couple
          and public.both_submitted_monthly_review(p_couple, m.month)
      );
    when 'agreements' then
      return exists (
        select 1 from public.agreements a
        where a.id = p_source_id
          and a.couple_id = p_couple
          and a.status in ('active', 'reviewed')
      );
    when 'bucket_items' then
      return exists (
        select 1 from public.bucket_items b
        where b.id = p_source_id
          and b.couple_id = p_couple
          and b.deleted_at is null
      );
    when 'love_jar_notes' then
      return exists (
        select 1 from public.love_jar_notes l
        where l.id = p_source_id
          and l.couple_id = p_couple
          and l.drawn_at is not null
      );
    when 'coupons' then
      return exists (
        select 1 from public.coupons c
        where c.id = p_source_id
          and c.couple_id = p_couple
      );
    when 'milestones' then
      return exists (
        select 1 from public.milestones ms
        where ms.id = p_source_id
          and ms.couple_id = p_couple
      );
    when 'sealed_letters' then
      return exists (
        select 1 from public.sealed_letters sl
        where sl.id = p_source_id
          and sl.couple_id = p_couple
          and public.couple_today(p_couple) >= sl.unlock_date
      );
    else
      return false;
  end case;
end;
$$;

-- ------------------------------------------------------------
-- 5. SECURITY DEFINER RPCS: upsert_embedding & search_similar
-- ------------------------------------------------------------
create or replace function public.upsert_embedding(
  p_source_table text,
  p_source_id uuid,
  p_text_hash text,
  p_model_key text,
  p_embedding extensions.vector(384)
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_existing_couple uuid;
  v_id uuid;
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  if p_source_table not in (
    'timeline_entries',
    'goodnight_notes',
    'weekly_reflections',
    'monthly_reviews',
    'agreements',
    'bucket_items',
    'love_jar_notes',
    'coupons',
    'milestones',
    'sealed_letters'
  ) then
    raise exception 'Source table % is not allowlisted for search embeddings', p_source_table;
  end if;

  if not public.is_search_source_visible(v_couple, p_source_table, p_source_id) then
    raise exception 'Source row is not eligible or visible to both partners for indexing';
  end if;

  select se.couple_id into v_existing_couple
  from public.search_embeddings se
  where se.source_table = p_source_table
    and se.source_id = p_source_id
    and se.model_key = p_model_key;

  if v_existing_couple is not null and v_existing_couple <> v_couple then
    raise exception 'Cross-couple embedding overwrite rejected';
  end if;

  insert into public.search_embeddings (
    couple_id, source_table, source_id, text_hash, model_key, embedding, created_by
  )
  values (
    v_couple, p_source_table, p_source_id, p_text_hash, p_model_key, p_embedding, v_user
  )
  on conflict (source_table, source_id, model_key) do update set
    text_hash = excluded.text_hash,
    embedding = excluded.embedding,
    created_by = excluded.created_by,
    created_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.search_similar(
  p_embedding extensions.vector(384),
  p_model_key text default 'multilingual-e5-small',
  p_k int default 10
)
returns table (
  source_table text,
  source_id uuid,
  text_hash text,
  distance double precision,
  similarity double precision
)
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_limit int := least(greatest(coalesce(p_k, 10), 1), 50);
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  return query
  select
    se.source_table,
    se.source_id,
    se.text_hash,
    (se.embedding operator(extensions.<=>) p_embedding)::double precision as distance,
    (1.0 - (se.embedding operator(extensions.<=>) p_embedding))::double precision as similarity
  from public.search_embeddings se
  where se.couple_id = v_couple
    and se.model_key = p_model_key
    and public.is_search_source_visible(v_couple, se.source_table, se.source_id)
  order by se.embedding operator(extensions.<=>) p_embedding asc
  limit v_limit;
end;
$$;

-- ------------------------------------------------------------
-- 6. STALE EMBEDDING CLEANUP TRIGGERS
--    - AFTER DELETE on all 10 allowlisted tables
--    - AFTER UPDATE OF deleted_at on timeline_entries & bucket_items
--    - AFTER UPDATE OF status on agreements
-- ------------------------------------------------------------
create or replace function public.trg_cleanup_search_embedding()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.search_embeddings
  where source_table = tg_table_name
    and source_id = old.id;
  return coalesce(new, old);
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'timeline_entries',
    'goodnight_notes',
    'weekly_reflections',
    'monthly_reviews',
    'agreements',
    'bucket_items',
    'love_jar_notes',
    'coupons',
    'milestones',
    'sealed_letters'
  ] loop
    execute format('drop trigger if exists trg_%I_delete_embedding on public.%I', tbl, tbl);
    execute format(
      'create trigger trg_%I_delete_embedding after delete on public.%I for each row execute function public.trg_cleanup_search_embedding()',
      tbl,
      tbl
    );
  end loop;
end $$;

drop trigger if exists trg_timeline_entries_soft_delete_embedding on public.timeline_entries;
create trigger trg_timeline_entries_soft_delete_embedding
  after update of deleted_at on public.timeline_entries
  for each row
  when (new.deleted_at is not null)
  execute function public.trg_cleanup_search_embedding();

drop trigger if exists trg_bucket_items_soft_delete_embedding on public.bucket_items;
create trigger trg_bucket_items_soft_delete_embedding
  after update of deleted_at on public.bucket_items
  for each row
  when (new.deleted_at is not null)
  execute function public.trg_cleanup_search_embedding();

drop trigger if exists trg_agreements_status_embedding on public.agreements;
create trigger trg_agreements_status_embedding
  after update of status on public.agreements
  for each row
  when (new.status not in ('active', 'reviewed'))
  execute function public.trg_cleanup_search_embedding();

-- ------------------------------------------------------------
-- 7. EXTEND MODEL_CONSENT KEYS (keep v2_1_events.sql untouched)
-- ------------------------------------------------------------
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.model_consent'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%model_key%'
  loop
    execute format('alter table public.model_consent drop constraint %I', c_name);
  end loop;
end $$;

alter table public.model_consent
  add constraint model_consent_model_key_check check (
    model_key in (
      'cycle_forecast',
      'card_picker',
      'preference_ranking',
      'attunement_schedule',
      'pattern_findings',
      'change_detection',
      'bangla_sentiment',
      'semantic_search',
      'ask_archive'
    )
  );

create or replace function public.set_model_consent(
  p_key text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  if p_key not in (
    'cycle_forecast',
    'card_picker',
    'preference_ranking',
    'attunement_schedule',
    'pattern_findings',
    'change_detection',
    'bangla_sentiment',
    'semantic_search',
    'ask_archive'
  ) then
    raise exception 'Unknown model key: %', p_key;
  end if;

  insert into public.model_consent (user_id, model_key, enabled, updated_at)
  values (v_user, p_key, p_enabled, now())
  on conflict (user_id, model_key) do update set
    enabled = excluded.enabled,
    updated_at = now();
end;
$$;

-- ------------------------------------------------------------
-- 8. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.search_embeddings from public, anon, authenticated;
grant select, delete on table public.search_embeddings to authenticated;

revoke execute on function public.is_search_source_visible(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.trg_cleanup_search_embedding() from public, anon, authenticated;

revoke execute on function public.mark_reason_drawn(uuid) from public, anon, authenticated;
revoke execute on function public.upsert_embedding(text, uuid, text, text, extensions.vector) from public, anon, authenticated;
revoke execute on function public.search_similar(extensions.vector, text, int) from public, anon, authenticated;
revoke execute on function public.set_model_consent(text, boolean) from public, anon, authenticated;

grant execute on function public.mark_reason_drawn(uuid) to authenticated;
grant execute on function public.upsert_embedding(text, uuid, text, text, extensions.vector) to authenticated;
grant execute on function public.search_similar(extensions.vector, text, int) to authenticated;
grant execute on function public.set_model_consent(text, boolean) to authenticated;

commit;
-- <<< END supabase/v2_5_search.sql
