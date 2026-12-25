-- ============================================================
-- GENERATED FILE: supabase/apply/v2_6_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (2):
--   - supabase/v2_6_crdt.sql
--   - supabase/v2_6_encryption.sql
-- ============================================================
-- >>> START supabase/v2_6_crdt.sql
-- ============================================================
-- AEORBOUND: STAGE 2.6.2 BUCKET LIST CRDT (HLC + POSITION_KEY)
-- File: supabase/v2_6_crdt.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Does NOT modify frozen Stage 2.0 SQL files.
--
-- Rules:
--   - public.bucket_merge(p_ops jsonb) derives couple_id exclusively from
--     public.my_couple_id() and never trusts client-supplied couple_id.
--   - Applies highest HLC per field (title, notes, status, position_key)
--     with add-wins semantics (added_hlc vs deleted_hlc).
--   - Updates deleted_at on tombstone delete so existing search_embeddings
--     cleanup trigger trg_bucket_items_soft_delete_embedding fires.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. ADD CRDT METADATA COLUMNS TO public.bucket_items
-- ------------------------------------------------------------
alter table public.bucket_items
  add column if not exists position_key text;

alter table public.bucket_items
  add column if not exists title_hlc text;

alter table public.bucket_items
  add column if not exists notes_hlc text;

alter table public.bucket_items
  add column if not exists status_hlc text;

alter table public.bucket_items
  add column if not exists position_hlc text;

alter table public.bucket_items
  add column if not exists added_hlc text;

alter table public.bucket_items
  add column if not exists deleted_hlc text;

-- Backfill position_key deterministically for pre-existing rows
update public.bucket_items
set position_key = lpad(greatest(0, least(999999, floor(position)::int))::text, 6, '0')
where position_key is null;

-- Backfill HLC columns for pre-existing rows using created_at/updated_at epoch ms
update public.bucket_items
set
  title_hlc = coalesce(title_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  notes_hlc = coalesce(notes_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  status_hlc = coalesce(status_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  position_hlc = coalesce(position_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  added_hlc = coalesce(added_hlc, lpad(greatest(0, floor(extract(epoch from created_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  deleted_hlc = case
    when deleted_hlc is not null then deleted_hlc
    when deleted_at is not null then lpad(greatest(0, floor(extract(epoch from deleted_at) * 1000)::bigint)::text, 15, '0') || ':00001:server'
    else null
  end
where title_hlc is null
   or notes_hlc is null
   or status_hlc is null
   or position_hlc is null
   or added_hlc is null;

create index if not exists idx_bucket_items_couple_pos_key
  on public.bucket_items (couple_id, position_key asc, id asc)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 2. RPC: public.bucket_merge(p_ops jsonb)
-- ------------------------------------------------------------
create or replace function public.bucket_merge(p_ops jsonb)
returns setof public.bucket_items
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_hlc_re constant text := '^[0-9]{15}:[0-9]{5}:[A-Za-z0-9_-]{1,64}$';
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_op jsonb;
  v_id uuid;
  v_title text;
  v_title_hlc text;
  v_notes text;
  v_notes_hlc text;
  v_status text;
  v_status_hlc text;
  v_pos_key text;
  v_pos_hlc text;
  v_added_hlc text;
  v_deleted_hlc text;
  v_existing public.bucket_items;
  v_next_title text;
  v_next_title_hlc text;
  v_next_notes text;
  v_next_notes_hlc text;
  v_next_status text;
  v_next_status_hlc text;
  v_next_pos_key text;
  v_next_pos_hlc text;
  v_next_added_hlc text;
  v_next_deleted_hlc text;
  v_next_deleted_at timestamptz;
  v_touched_ids uuid[] := '{}';
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then
    raise exception 'p_ops must be a JSON array';
  end if;

  if jsonb_array_length(p_ops) > 200 then
    raise exception 'p_ops exceeds maximum batch size of 200';
  end if;

  for v_op in select * from jsonb_array_elements(p_ops)
  loop
    if jsonb_typeof(v_op) <> 'object' then
      raise exception 'Each CRDT op must be a JSON object';
    end if;

    if coalesce(v_op->>'id', '') !~ v_uuid_re then
      raise exception 'Invalid bucket item id in CRDT op';
    end if;
    v_id := (v_op->>'id')::uuid;

    v_title := trim(coalesce(v_op->>'title', ''));
    v_title_hlc := coalesce(v_op->>'title_hlc', '');
    if char_length(v_title) < 1 or char_length(v_title) > 120 then
      raise exception 'Bucket item title must be between 1 and 120 characters';
    end if;
    if v_title_hlc !~ v_hlc_re then
      raise exception 'Invalid title_hlc format';
    end if;

    v_notes := case when v_op ? 'notes' and jsonb_typeof(v_op->'notes') <> 'null' then v_op->>'notes' else null end;
    v_notes_hlc := coalesce(v_op->>'notes_hlc', '');
    if v_notes is not null and char_length(v_notes) > 500 then
      raise exception 'Bucket item notes exceed 500 characters';
    end if;
    if v_notes_hlc !~ v_hlc_re then
      raise exception 'Invalid notes_hlc format';
    end if;

    v_status := coalesce(v_op->>'status', '');
    v_status_hlc := coalesce(v_op->>'status_hlc', '');
    if v_status not in ('open', 'done') then
      raise exception 'Invalid bucket item status: %', v_status;
    end if;
    if v_status_hlc !~ v_hlc_re then
      raise exception 'Invalid status_hlc format';
    end if;

    v_pos_key := coalesce(v_op->>'position_key', '');
    v_pos_hlc := coalesce(v_op->>'position_hlc', '');
    if char_length(v_pos_key) < 1 or char_length(v_pos_key) > 128 or v_pos_key !~ '^[0-9a-z]+$' then
      raise exception 'Invalid position_key format';
    end if;
    if v_pos_hlc !~ v_hlc_re then
      raise exception 'Invalid position_hlc format';
    end if;

    v_added_hlc := coalesce(v_op->>'added_hlc', '');
    if v_added_hlc !~ v_hlc_re then
      raise exception 'Invalid added_hlc format';
    end if;

    v_deleted_hlc := case
      when v_op ? 'deleted_hlc' and jsonb_typeof(v_op->'deleted_hlc') <> 'null'
      then v_op->>'deleted_hlc'
      else null
    end;
    if v_deleted_hlc is not null and v_deleted_hlc !~ v_hlc_re then
      raise exception 'Invalid deleted_hlc format';
    end if;

    select * into v_existing
    from public.bucket_items
    where id = v_id
    for update;

    if v_existing.id is not null and v_existing.couple_id <> v_couple then
      raise exception 'Cross-couple bucket item overwrite rejected';
    end if;

    if v_existing.id is null then
      v_next_deleted_at := case
        when v_deleted_hlc is not null and v_deleted_hlc > v_added_hlc then now()
        else null
      end;

      insert into public.bucket_items (
        id, couple_id, title, notes, status, done_at, position, position_key,
        created_by, title_hlc, notes_hlc, status_hlc, position_hlc,
        added_hlc, deleted_hlc, deleted_at
      ) values (
        v_id, v_couple, v_title, v_notes, v_status,
        case when v_status = 'done' then now() else null end,
        0, v_pos_key, v_user,
        v_title_hlc, v_notes_hlc, v_status_hlc, v_pos_hlc,
        v_added_hlc, v_deleted_hlc, v_next_deleted_at
      );
    else
      if v_title_hlc > coalesce(v_existing.title_hlc, '')
         or (v_title_hlc = coalesce(v_existing.title_hlc, '') and v_title > coalesce(v_existing.title, '')) then
        v_next_title := v_title;
        v_next_title_hlc := v_title_hlc;
      else
        v_next_title := v_existing.title;
        v_next_title_hlc := v_existing.title_hlc;
      end if;

      if v_notes_hlc > coalesce(v_existing.notes_hlc, '')
         or (v_notes_hlc = coalesce(v_existing.notes_hlc, '') and coalesce(v_notes, '') > coalesce(v_existing.notes, '')) then
        v_next_notes := v_notes;
        v_next_notes_hlc := v_notes_hlc;
      else
        v_next_notes := v_existing.notes;
        v_next_notes_hlc := v_existing.notes_hlc;
      end if;

      if v_status_hlc > coalesce(v_existing.status_hlc, '')
         or (v_status_hlc = coalesce(v_existing.status_hlc, '') and v_status > coalesce(v_existing.status, '')) then
        v_next_status := v_status;
        v_next_status_hlc := v_status_hlc;
      else
        v_next_status := v_existing.status;
        v_next_status_hlc := v_existing.status_hlc;
      end if;

      if v_pos_hlc > coalesce(v_existing.position_hlc, '')
         or (v_pos_hlc = coalesce(v_existing.position_hlc, '') and v_pos_key > coalesce(v_existing.position_key, '')) then
        v_next_pos_key := v_pos_key;
        v_next_pos_hlc := v_pos_hlc;
      else
        v_next_pos_key := v_existing.position_key;
        v_next_pos_hlc := v_existing.position_hlc;
      end if;

      v_next_added_hlc := greatest(coalesce(v_existing.added_hlc, ''), v_added_hlc);
      if v_existing.deleted_hlc is null then
        v_next_deleted_hlc := v_deleted_hlc;
      elsif v_deleted_hlc is null then
        v_next_deleted_hlc := v_existing.deleted_hlc;
      else
        v_next_deleted_hlc := greatest(v_existing.deleted_hlc, v_deleted_hlc);
      end if;

      v_next_deleted_at := case
        when v_next_deleted_hlc is not null and v_next_deleted_hlc > v_next_added_hlc
        then coalesce(v_existing.deleted_at, now())
        else null
      end;

      update public.bucket_items
      set
        title = v_next_title,
        title_hlc = v_next_title_hlc,
        notes = v_next_notes,
        notes_hlc = v_next_notes_hlc,
        status = v_next_status,
        status_hlc = v_next_status_hlc,
        done_at = case
          when v_next_status = 'done' then coalesce(v_existing.done_at, now())
          else null
        end,
        position_key = v_next_pos_key,
        position_hlc = v_next_pos_hlc,
        added_hlc = v_next_added_hlc,
        deleted_hlc = v_next_deleted_hlc,
        deleted_at = v_next_deleted_at
      where id = v_id;
    end if;

    v_touched_ids := array_append(v_touched_ids, v_id);
  end loop;

  return query
  select *
  from public.bucket_items
  where couple_id = v_couple
    and id = any(v_touched_ids);
end;
$$;

-- ------------------------------------------------------------
-- 3. EXPLICIT GRANTS
-- ------------------------------------------------------------
revoke execute on function public.bucket_merge(jsonb) from public, anon, authenticated;
grant execute on function public.bucket_merge(jsonb) to authenticated;

commit;
-- <<< END supabase/v2_6_crdt.sql

-- >>> START supabase/v2_6_encryption.sql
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
-- <<< END supabase/v2_6_encryption.sql
