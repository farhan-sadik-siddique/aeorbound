-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.5.3 SEARCH & PGVECTOR
-- File: supabase/v2_5_search_rollback.sql
--
-- Leaves extensions.vector installed to avoid breaking unrelated
-- extensions/objects if any exist.
-- ============================================================

begin;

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
  end loop;
end $$;

drop trigger if exists trg_timeline_entries_soft_delete_embedding on public.timeline_entries;
drop trigger if exists trg_bucket_items_soft_delete_embedding on public.bucket_items;
drop trigger if exists trg_agreements_status_embedding on public.agreements;

drop function if exists public.trg_cleanup_search_embedding();
drop function if exists public.search_similar(extensions.vector, text, int);
drop function if exists public.upsert_embedding(text, uuid, text, text, extensions.vector);
drop function if exists public.is_search_source_visible(uuid, text, uuid);
drop function if exists public.mark_reason_drawn(uuid);

drop table if exists public.search_embeddings;

alter table public.love_jar_notes drop column if exists drawn_by;
alter table public.love_jar_notes drop column if exists drawn_at;

delete from public.model_consent
where model_key in ('bangla_sentiment', 'semantic_search', 'ask_archive');

alter table public.model_consent drop constraint if exists model_consent_model_key_check;
alter table public.model_consent
  add constraint model_consent_model_key_check check (
    model_key in (
      'cycle_forecast',
      'card_picker',
      'preference_ranking',
      'attunement_schedule',
      'pattern_findings',
      'change_detection'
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
    'change_detection'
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

commit;
