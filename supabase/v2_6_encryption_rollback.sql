-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2.6.3 E2EE SCHEMA
-- File: supabase/v2_6_encryption_rollback.sql
--
-- Reverses supabase/v2_6_encryption.sql safely.
-- Restores public.is_search_source_visible to its Stage 2.5 definition.
-- Does not re-add NOT NULL if null plaintext rows already exist.
-- ============================================================

begin;

drop trigger if exists trg_sealed_letters_encrypted_embedding on public.sealed_letters;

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

revoke execute on function public.is_search_source_visible(uuid, text, uuid) from public, anon, authenticated;

revoke execute on function public.get_partner_public_key() from public, anon, authenticated;
drop function if exists public.get_partner_public_key();

drop table if exists public.user_keys;

alter table public.sealed_letters
  drop column if exists sender_envelope,
  drop column if exists recipient_envelope,
  drop column if exists encrypted,
  drop column if exists enc_version,
  drop column if exists nonce,
  drop column if exists ciphertext;

alter table public.vault_items
  drop column if exists encrypted,
  drop column if exists enc_version,
  drop column if exists nonce,
  drop column if exists ciphertext;

commit;
