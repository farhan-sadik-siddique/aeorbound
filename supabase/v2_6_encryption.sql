-- ============================================================
-- AEORBOUND: STAGE 2.6.3 E2EE SCHEMA, USER KEYS, SEARCH GUARD
-- File: supabase/v2_6_encryption.sql
--
-- Additive and idempotent: safe to run once or re-run.
--
-- Security rules:
--   - public.user_keys stores each user's ECDH P-256 public JWK and
--     client-wrapped private key bundles (passphrase and recovery code).
--   - RLS on public.user_keys is strictly owner-only (user_id = auth.uid()).
--   - Partners fetch only public_key, version, and updated_at through
--     SECURITY DEFINER public.get_partner_public_key().
--   - public.user_keys is NOT added to supabase_realtime.
--   - Plaintext columns on vault_items.title, sealed_letters.title, and
--     sealed_letters.body drop NOT NULL so a future post-drill script can
--     null plaintext safely; existing plaintext rows remain untouched.
--   - Encrypted sealed_letters rows are excluded from search visibility
--     and any existing search_embeddings row is deleted when encrypted
--     transitions to true.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. USER_KEYS TABLE (strictly owner-only RLS, no Realtime)
-- ------------------------------------------------------------
create table if not exists public.user_keys (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  public_key jsonb not null,
  wrapped_priv_passphrase jsonb not null,
  wrapped_priv_recovery jsonb not null,
  kdf_params jsonb not null,
  version int not null default 1 check (version >= 1),
  recovery_drill_passed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_keys_couple
  on public.user_keys (couple_id);

alter table public.user_keys enable row level security;

drop policy if exists "user_keys_select_own" on public.user_keys;
create policy "user_keys_select_own" on public.user_keys
  for select using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "user_keys_insert_own" on public.user_keys;
create policy "user_keys_insert_own" on public.user_keys
  for insert with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

drop policy if exists "user_keys_update_own" on public.user_keys;
create policy "user_keys_update_own" on public.user_keys
  for update using (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  )
  with check (
    user_id = auth.uid()
    and couple_id = public.my_couple_id()
  );

-- ------------------------------------------------------------
-- 2. PARTNER PUBLIC KEY RPC (never returns wrapped private keys)
-- ------------------------------------------------------------
create or replace function public.get_partner_public_key()
returns table (
  user_id uuid,
  public_key jsonb,
  version int,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  return query
  select
    uk.user_id,
    uk.public_key,
    uk.version,
    uk.updated_at
  from public.user_keys uk
  join public.couple_members cm
    on cm.couple_id = v_couple
   and cm.user_id = uk.user_id
  where uk.couple_id = v_couple
    and uk.user_id <> v_user
  limit 1;
end;
$$;

-- ------------------------------------------------------------
-- 3. ADDITIVE ENCRYPTION COLUMNS & NULLABLE PLAINTEXT COLUMNS
-- ------------------------------------------------------------
alter table public.vault_items
  alter column title drop not null;

alter table public.vault_items
  add column if not exists ciphertext text;

alter table public.vault_items
  add column if not exists nonce text;

alter table public.vault_items
  add column if not exists enc_version int check (enc_version is null or enc_version >= 1);

alter table public.vault_items
  add column if not exists encrypted boolean not null default false;

alter table public.sealed_letters
  alter column title drop not null;

alter table public.sealed_letters
  alter column body drop not null;

alter table public.sealed_letters
  add column if not exists ciphertext text;

alter table public.sealed_letters
  add column if not exists nonce text;

alter table public.sealed_letters
  add column if not exists enc_version int check (enc_version is null or enc_version >= 1);

alter table public.sealed_letters
  add column if not exists encrypted boolean not null default false;

alter table public.sealed_letters
  add column if not exists recipient_envelope jsonb;

alter table public.sealed_letters
  add column if not exists sender_envelope jsonb;

-- ------------------------------------------------------------
-- 4. EXCLUDE ENCRYPTED LETTERS FROM SEARCH VISIBILITY & EMBEDDINGS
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
          and not coalesce(sl.encrypted, false)
      );
    else
      return false;
  end case;
end;
$$;

drop trigger if exists trg_sealed_letters_encrypted_embedding on public.sealed_letters;
create trigger trg_sealed_letters_encrypted_embedding
  after update of encrypted on public.sealed_letters
  for each row
  when (new.encrypted = true)
  execute function public.trg_cleanup_search_embedding();

-- ------------------------------------------------------------
-- 5. EXPLICIT GRANTS (object by object)
-- ------------------------------------------------------------
revoke all on table public.user_keys from public, anon, authenticated;
grant select, insert, update on table public.user_keys to authenticated;

revoke execute on function public.get_partner_public_key() from public, anon, authenticated;
grant execute on function public.get_partner_public_key() to authenticated;

revoke execute on function public.is_search_source_visible(uuid, text, uuid) from public, anon, authenticated;

commit;
