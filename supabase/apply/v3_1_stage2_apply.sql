-- ============================================================
-- GENERATED FILE: supabase/apply/v3_1_stage2_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_1_stage2_chat.sql
-- ============================================================
-- >>> START supabase/v3_1_stage2_chat.sql
-- ============================================================
-- AEORBOUND: STAGE 2 (v3.1) E2EE DISAPPEARING TEXT CHAT
-- File: supabase/v3_1_stage2_chat.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Scratch testing TTL switch (run as privileged SQL editor user):
--   update public.chat_config set ttl = interval '2 minutes', updated_at = now() where id = true;
-- Restore production default:
--   update public.chat_config set ttl = interval '3 hours', updated_at = now() where id = true;
--
-- Privacy & security rules:
--   - public.chat_config is strictly server-only (RLS enabled, zero
--     client policies, all grants revoked from public/anon/authenticated).
--   - public.messages stores ciphertext + dual ECDH envelopes only.
--     Zero plaintext columns exist.
--   - BEFORE INSERT trigger unconditionally sets created_at = now(),
--     expires_at = now() + server ttl, and read_at = null.
--   - BEFORE UPDATE trigger forbids mutating any field except read_at
--     by the recipient while expires_at > now() (still allows service_role
--     ON DELETE SET NULL cascade when auth.uid() is null).
--   - RLS hides expired messages (expires_at > now()) and restricts access
--     to the two paired partners. No client DELETE grant; chat-cleanup
--     Edge Function erases expired rows every 5 minutes.
--   - public.message_reactions cascades ON DELETE CASCADE with messages,
--     enforces a fixed 6-emoji allowlist, and checks parent expires_at > now().
--   - None of chat_config, messages, or message_reactions are added to
--     supabase_realtime; clients use ephemeral Broadcast + Presence instead.
--
-- Optional Supabase Cron setup (run separately on scratch/prod after
-- deploying chat-cleanup Edge Function and storing secrets in Vault):
--   select cron.schedule(
--     'aeorbound-chat-cleanup',
--     '*/5 * * * *',
--     $$
--     select net.http_post(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url') || '/functions/v1/chat-cleanup',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')
--       ),
--       body := '{}'::jsonb
--     );
--     $$
--   );
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. SERVER-ONLY CHAT CONFIG TABLE (no client access, no Realtime)
-- ------------------------------------------------------------
create table if not exists public.chat_config (
  id boolean primary key default true check (id = true),
  ttl interval not null default interval '3 hours' check (
    ttl > interval '0 seconds' and ttl <= interval '30 days'
  ),
  updated_at timestamptz not null default now()
);

insert into public.chat_config (id, ttl)
values (true, interval '3 hours')
on conflict (id) do nothing;

alter table public.chat_config enable row level security;

revoke all on table public.chat_config from public, anon, authenticated;
grant select, update on table public.chat_config to service_role;

-- ------------------------------------------------------------
-- 2. MESSAGES TABLE (ciphertext-only, future-ready kind enum)
-- ------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'text' check (
    kind in ('text', 'image', 'video', 'audio', 'file', 'ransom', 'call_event')
  ),
  ciphertext text not null check (char_length(ciphertext) between 1 and 65536),
  iv text not null check (char_length(iv) between 12 and 64),
  key_version int not null default 1 check (key_version >= 1),
  sender_envelope jsonb not null,
  recipient_envelope jsonb not null,
  reply_to uuid references public.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '3 hours'),
  read_at timestamptz
);

create index if not exists idx_messages_couple_expires
  on public.messages (couple_id, expires_at asc, created_at asc);

create index if not exists idx_messages_expires_at
  on public.messages (expires_at asc);

-- ------------------------------------------------------------
-- 3. MESSAGE_REACTIONS TABLE (fixed 6-emoji allowlist, cascade delete)
-- ------------------------------------------------------------
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (
    emoji in ('❤️', '😂', '😮', '😢', '🙏', '👍')
  ),
  created_at timestamptz not null default now(),
  constraint message_reactions_unique unique (message_id, user_id, emoji)
);

create index if not exists idx_message_reactions_message
  on public.message_reactions (message_id);

create index if not exists idx_message_reactions_couple
  on public.message_reactions (couple_id);

-- ------------------------------------------------------------
-- 4. SERVER-AUTHORITATIVE TTL & IMMUTABILITY TRIGGERS
-- ------------------------------------------------------------
create or replace function public.messages_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ttl interval;
begin
  select c.ttl into v_ttl
  from public.chat_config c
  where c.id = true;

  if v_ttl is null or v_ttl <= interval '0 seconds' then
    v_ttl := interval '3 hours';
  end if;

  if new.reply_to is not null then
    if not exists (
      select 1
      from public.messages m
      where m.id = new.reply_to
        and m.couple_id = new.couple_id
        and m.expires_at > now()
    ) then
      raise exception 'Reply target message is not available in this couple';
    end if;
  end if;

  -- Unconditionally overwrite timestamps so clients cannot forge or extend TTL.
  new.created_at := now();
  new.expires_at := new.created_at + v_ttl;
  new.read_at := null;

  return new;
end;
$$;

drop trigger if exists trg_messages_before_insert on public.messages;
create trigger trg_messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

create or replace function public.messages_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Allow privileged cleanup cascades (e.g. ON DELETE SET NULL on reply_to)
  -- when no client JWT subject is present.
  if auth.uid() is null then
    return new;
  end if;

  if old.expires_at <= now() then
    raise exception 'Expired messages cannot be modified';
  end if;

  if auth.uid() = old.sender_id then
    raise exception 'Only the recipient can mark a message as read';
  end if;

  if new.id is distinct from old.id
     or new.couple_id is distinct from old.couple_id
     or new.sender_id is distinct from old.sender_id
     or new.kind is distinct from old.kind
     or new.ciphertext is distinct from old.ciphertext
     or new.iv is distinct from old.iv
     or new.key_version is distinct from old.key_version
     or new.sender_envelope is distinct from old.sender_envelope
     or new.recipient_envelope is distinct from old.recipient_envelope
     or new.reply_to is distinct from old.reply_to
     or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'Only read_at may be updated on a message';
  end if;

  -- Preserve first read timestamp; recipients cannot clear or forge read_at.
  new.read_at := coalesce(old.read_at, now());
  return new;
end;
$$;

drop trigger if exists trg_messages_before_update on public.messages;
create trigger trg_messages_before_update
  before update on public.messages
  for each row execute function public.messages_before_update();

-- ------------------------------------------------------------
-- 5. ROW-LEVEL SECURITY (Layer 1: couple-scoped & unexpired only)
-- ------------------------------------------------------------
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;

drop policy if exists "messages_select" on public.messages;
create policy "messages_select" on public.messages
  for select using (
    couple_id = public.my_couple_id()
    and expires_at > now()
  );

drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages
  for insert with check (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
    and kind = 'text'
  );

drop policy if exists "messages_update_read" on public.messages;
create policy "messages_update_read" on public.messages
  for update using (
    couple_id = public.my_couple_id()
    and sender_id <> auth.uid()
    and expires_at > now()
  )
  with check (
    couple_id = public.my_couple_id()
    and sender_id <> auth.uid()
    and expires_at > now()
  );

drop policy if exists "message_reactions_select" on public.message_reactions;
create policy "message_reactions_select" on public.message_reactions
  for select using (
    couple_id = public.my_couple_id()
    and exists (
      select 1
      from public.messages m
      where m.id = message_reactions.message_id
        and m.couple_id = public.my_couple_id()
        and m.expires_at > now()
    )
  );

drop policy if exists "message_reactions_insert" on public.message_reactions;
create policy "message_reactions_insert" on public.message_reactions
  for insert with check (
    couple_id = public.my_couple_id()
    and user_id = auth.uid()
    and exists (
      select 1
      from public.messages m
      where m.id = message_reactions.message_id
        and m.couple_id = public.my_couple_id()
        and m.expires_at > now()
    )
  );

drop policy if exists "message_reactions_delete" on public.message_reactions;
create policy "message_reactions_delete" on public.message_reactions
  for delete using (
    couple_id = public.my_couple_id()
    and user_id = auth.uid()
    and exists (
      select 1
      from public.messages m
      where m.id = message_reactions.message_id
        and m.couple_id = public.my_couple_id()
        and m.expires_at > now()
    )
  );

-- ------------------------------------------------------------
-- 6. EXPLICIT GRANTS (object by object; zero anon grants)
-- ------------------------------------------------------------
revoke all on table public.messages from public, anon, authenticated;
grant select, insert, update on table public.messages to authenticated;
grant select, delete on table public.messages to service_role;

revoke all on table public.message_reactions from public, anon, authenticated;
grant select, insert, delete on table public.message_reactions to authenticated;
grant select, delete on table public.message_reactions to service_role;

revoke all on function public.messages_before_insert() from public, anon, authenticated;
revoke all on function public.messages_before_update() from public, anon, authenticated;

commit;
-- <<< END supabase/v3_1_stage2_chat.sql
