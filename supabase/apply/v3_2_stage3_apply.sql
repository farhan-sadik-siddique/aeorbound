-- ============================================================
-- GENERATED FILE: supabase/apply/v3_2_stage3_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_2_stage3_media_push.sql
-- ============================================================
-- >>> START supabase/v3_2_stage3_media_push.sql
-- ============================================================
-- AEORBOUND: STAGE 3 (v3.2) ENCRYPTED MEDIA, STORAGE EXPIRY & PUSH
-- File: supabase/v3_2_stage3_media_push.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Privacy & security rules:
--   - Private Storage bucket 'chat-media' with file_size_limit = 20972544
--     (20 MB + 1 KB for AES-256-GCM encryption overhead) and
--     allowed_mime_types restricted to application/octet-stream.
--   - Object paths strictly follow couple_id/message_id/<attachment_id>.
--   - storage.objects RLS checks (storage.foldername(name))[1] = my_couple_id()::text
--     and SELECT additionally requires an unexpired, non-deleted attachments row.
--   - No client UPDATE or DELETE policies on chat-media objects; Layer 2
--     chat-cleanup Edge Function removes Storage objects via service_role BEFORE
--     deleting DB rows.
--   - public.attachments stores opaque metadata only (no plaintext filename,
--     mime_type, or caption; those live inside the message's E2EE payload).
--   - BEFORE INSERT trigger enforces canonical path, parent message ownership,
--     unexpired status, and server-synced created_at/expires_at.
--   - BEFORE UPDATE trigger blocks all client modifications.
--   - public.messages_insert policy expands from 'text' to
--     ('text', 'image', 'video', 'audio', 'file'); ransom/call_event stay blocked.
--   - public.push_log check constraint adds 'message' and 'call' (Stage 4 ready).
--   - public.notification_preferences adds message_enabled and call_enabled
--     (both default true; show_details stays false by default).
--   - public.attachments is NOT added to supabase_realtime.
--   - Existing story/memory photos are completely untouched.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. PRIVATE STORAGE BUCKET: chat-media (20 MB + 1 KB limit)
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false,
  20972544,
  array['application/octet-stream']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = 20972544,
    allowed_mime_types = array['application/octet-stream']::text[];

-- ------------------------------------------------------------
-- 2. EXTEND messages_insert KIND POLICY FOR MEDIA KINDS
-- ------------------------------------------------------------
drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages
  for insert with check (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
    and kind in ('text', 'image', 'video', 'audio', 'file')
  );

-- ------------------------------------------------------------
-- 3. ATTACHMENTS TABLE (opaque ciphertext metadata only)
-- ------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  storage_path text not null unique check (
    storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ),
  iv text not null check (char_length(iv) between 12 and 64),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 20972544),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  deleted_at timestamptz
);

create index if not exists idx_attachments_message_id
  on public.attachments (message_id);

create index if not exists idx_attachments_couple_expires
  on public.attachments (couple_id, expires_at asc);

create index if not exists idx_attachments_active_expires
  on public.attachments (expires_at asc)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 4. SERVER-AUTHORITATIVE TRIGGERS ON public.attachments
-- ------------------------------------------------------------
create or replace function public.attachments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_msg public.messages%rowtype;
  v_expected_path text;
begin
  select * into v_msg
  from public.messages m
  where m.id = new.message_id;

  if not found then
    raise exception 'Parent message not found for attachment';
  end if;

  if v_msg.couple_id <> new.couple_id then
    raise exception 'Attachment couple_id must match parent message';
  end if;

  if v_msg.kind not in ('image', 'video', 'audio', 'file') then
    raise exception 'Parent message kind does not accept attachments';
  end if;

  if v_msg.expires_at <= now() then
    raise exception 'Cannot attach media to an expired message';
  end if;

  if auth.uid() is not null then
    if v_msg.couple_id <> public.my_couple_id() then
      raise exception 'Not authorized for this couple';
    end if;
    if v_msg.sender_id <> auth.uid() then
      raise exception 'Only the message sender can register attachments';
    end if;
  end if;

  -- Require canonical lowercase couple_id/message_id/attachment_id path.
  v_expected_path := lower(new.couple_id::text) || '/' || lower(new.message_id::text) || '/' || lower(new.id::text);
  if new.storage_path is distinct from v_expected_path then
    raise exception 'Attachment storage_path must match couple_id/message_id/attachment_id';
  end if;

  -- Server-sync timestamps to parent message; ignore client-supplied values.
  new.created_at := now();
  new.expires_at := v_msg.expires_at;
  new.deleted_at := null;

  return new;
end;
$$;

drop trigger if exists trg_attachments_before_insert on public.attachments;
create trigger trg_attachments_before_insert
  before insert on public.attachments
  for each row execute function public.attachments_before_insert();

create or replace function public.attachments_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null then
    raise exception 'Attachments cannot be modified by clients';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_attachments_before_update on public.attachments;
create trigger trg_attachments_before_update
  before update on public.attachments
  for each row execute function public.attachments_before_update();

-- ------------------------------------------------------------
-- 5. ROW-LEVEL SECURITY ON public.attachments
-- ------------------------------------------------------------
alter table public.attachments enable row level security;

drop policy if exists "attachments_select" on public.attachments;
create policy "attachments_select" on public.attachments
  for select using (
    couple_id = public.my_couple_id()
    and deleted_at is null
    and expires_at > now()
  );

drop policy if exists "attachments_insert" on public.attachments;
create policy "attachments_insert" on public.attachments
  for insert with check (
    couple_id = public.my_couple_id()
    and exists (
      select 1
      from public.messages m
      where m.id = attachments.message_id
        and m.couple_id = public.my_couple_id()
        and m.sender_id = auth.uid()
        and m.kind in ('image', 'video', 'audio', 'file')
        and m.expires_at > now()
    )
  );

-- Explicit object grants: zero anon access, zero client update/delete.
revoke all on table public.attachments from public, anon, authenticated;
grant select, insert on table public.attachments to authenticated;
grant select, update, delete on table public.attachments to service_role;

revoke all on function public.attachments_before_insert() from public, anon, authenticated;
revoke all on function public.attachments_before_update() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 6. STRICT RLS ON storage.objects FOR chat-media BUCKET
-- ------------------------------------------------------------
drop policy if exists "chat_media_objects_select" on storage.objects;
create policy "chat_media_objects_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-media'
    and public.my_couple_id() is not null
    and (storage.foldername(name))[1] = public.my_couple_id()::text
    and exists (
      select 1
      from public.attachments a
      where a.storage_path = name
        and a.couple_id = public.my_couple_id()
        and a.deleted_at is null
        and a.expires_at > now()
    )
  );

drop policy if exists "chat_media_objects_insert" on storage.objects;
create policy "chat_media_objects_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and public.my_couple_id() is not null
    and (storage.foldername(name))[1] = public.my_couple_id()::text
    and array_length(storage.foldername(name), 1) = 2
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );

-- Note: No client UPDATE or DELETE policies are created on chat-media.
-- Layer 2 chat-cleanup removes expired and orphaned objects via service_role.

-- ------------------------------------------------------------
-- 7. EXTEND PUSH NOTIFICATION KINDS & PREFERENCES
-- ------------------------------------------------------------
alter table public.notification_preferences
  add column if not exists message_enabled boolean not null default true;

alter table public.notification_preferences
  add column if not exists call_enabled boolean not null default true;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any(c.conkey)
    where c.conrelid = 'public.push_log'::regclass
      and c.contype = 'c'
      and a.attname = 'kind'
  loop
    execute format('alter table public.push_log drop constraint %I', v_conname);
  end loop;

  alter table public.push_log
    add constraint push_log_kind_check
    check (kind in ('signal', 'letter_unlock', 'daily_answer', 'repair_revisit', 'message', 'call'));
end $$;

commit;
-- <<< END supabase/v3_2_stage3_media_push.sql
