-- ============================================================
-- GENERATED FILE: supabase/apply/v3_3_stage4_apply.sql
-- Built by scripts/build-apply.mjs. Do not edit by hand.
-- Files included (1):
--   - supabase/v3_3_stage4_calls.sql
-- ============================================================
-- >>> START supabase/v3_3_stage4_calls.sql
-- ============================================================
-- AEORBOUND: STAGE 4 (v3.3) VOICE/VIDEO CALLS & EXPIRING LOGS
-- File: supabase/v3_3_stage4_calls.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Never run against live before verifying on aeorbound-dev.
--
-- Scratch testing TTL switch (same table as Stage 2 chat):
--   update public.chat_config set ttl = interval '2 minutes', updated_at = now() where id = true;
-- Restore production default:
--   update public.chat_config set ttl = interval '3 hours', updated_at = now() where id = true;
--
-- Supabase Dashboard verification steps for aeorbound-dev:
--   1. Run supabase/apply/v3_3_stage4_apply.sql in SQL Editor.
--   2. Run supabase/apply/v3_3_stage4_test.sql in SQL Editor (rolls back).
--   3. Project Settings -> Realtime -> ensure private channels are enabled
--      (and disable "Allow public access" once ready so only authorized
--      private Broadcast topics such as calls-<couple_id> connect).
--   4. Deploy Edge Functions:
--        supabase functions deploy turn-credentials
--        supabase functions deploy call-push
--        supabase functions deploy chat-cleanup
--   5. Optional TURN secrets (Metered free tier, no credit card):
--        TURN_PROVIDER=metered
--        METERED_DOMAIN=<your-app>.metered.live
--        METERED_API_KEY=<server-only-api-key>
--      Or Cloudflare TURN later (no frontend changes):
--        TURN_PROVIDER=cloudflare
--        CLOUDFLARE_TURN_KEY_ID=<key-id>
--        CLOUDFLARE_TURN_API_TOKEN=<server-only-token>
--      If unset, turn-credentials returns public STUN fallback with
--      relayAvailable=false and the UI displays a clear warning.
--
-- Privacy & security rules:
--   - public.calls stores metadata only (no SDP, ICE, audio, or video).
--   - public.calls is NOT added to supabase_realtime.
--   - BEFORE INSERT trigger enforces server-authoritative status='ringing',
--     started_at=now(), answered_at=null, ended_at=null, push_sent_at=null,
--     and expires_at=now()+chat_config.ttl.
--   - BEFORE UPDATE trigger locks expired rows and terminal rows (ended_at
--     is not null), freezes immutable fields, and enforces caller/callee
--     state transitions (either partner may mark ringing/answered -> failed).
--   - RLS restricts access strictly to paired couple members while
--     expires_at > now(). Zero anon grants, zero client DELETE grants.
--   - realtime.messages RLS (guarded) scopes private Broadcast channel
--     calls-<couple_id> strictly to paired members of that couple.
--   - chat-cleanup erases expired public.calls rows on the 5-minute Cron.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. CALLS TABLE (disappearing call log metadata only)
-- ------------------------------------------------------------
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('voice', 'video')),
  status text not null default 'ringing' check (
    status in ('ringing', 'answered', 'missed', 'declined', 'failed')
  ),
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  push_sent_at timestamptz,
  expires_at timestamptz not null default (now() + interval '3 hours')
);

create index if not exists idx_calls_couple_expires
  on public.calls (couple_id, expires_at asc, started_at desc);

create index if not exists idx_calls_expires_at
  on public.calls (expires_at asc);

-- ------------------------------------------------------------
-- 2. SERVER-AUTHORITATIVE TTL & STATE TRANSITION TRIGGERS
-- ------------------------------------------------------------
create or replace function public.calls_before_insert()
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

  -- Unconditionally overwrite server-owned fields so clients cannot spoof
  -- status, timestamps, push deduplication state, or extend TTL.
  new.status := 'ringing';
  new.started_at := now();
  new.answered_at := null;
  new.ended_at := null;
  new.push_sent_at := null;
  new.expires_at := new.started_at + v_ttl;

  return new;
end;
$$;

drop trigger if exists trg_calls_before_insert on public.calls;
create trigger trg_calls_before_insert
  before insert on public.calls
  for each row execute function public.calls_before_insert();

create or replace function public.calls_before_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Allow privileged server updates (e.g. call-push atomic push_sent_at claim)
  -- when no client JWT subject is present.
  if auth.uid() is null then
    return new;
  end if;

  if old.expires_at <= now() then
    raise exception 'Expired calls cannot be modified';
  end if;

  if old.ended_at is not null then
    raise exception 'Ended calls cannot be modified';
  end if;

  if new.id is distinct from old.id
     or new.couple_id is distinct from old.couple_id
     or new.caller_id is distinct from old.caller_id
     or new.kind is distinct from old.kind
     or new.started_at is distinct from old.started_at
     or new.expires_at is distinct from old.expires_at
     or new.push_sent_at is distinct from old.push_sent_at then
    raise exception 'Immutable call fields cannot be modified';
  end if;

  if old.status = 'ringing' then
    if new.status = 'answered' then
      if auth.uid() = old.caller_id then
        raise exception 'Only the callee can answer a call';
      end if;
      new.answered_at := now();
      new.ended_at := null;
      return new;
    elsif new.status = 'declined' then
      if auth.uid() = old.caller_id then
        raise exception 'Only the callee can decline a call';
      end if;
      new.answered_at := null;
      new.ended_at := now();
      return new;
    elsif new.status = 'missed' then
      if auth.uid() <> old.caller_id then
        raise exception 'Only the caller can mark a ringing call as missed';
      end if;
      new.answered_at := null;
      new.ended_at := now();
      return new;
    elsif new.status = 'failed' then
      new.answered_at := null;
      new.ended_at := coalesce(old.ended_at, now());
      return new;
    else
      raise exception 'Invalid call state transition from ringing to %', new.status;
    end if;
  elsif old.status = 'answered' then
    if new.status = 'answered' then
      if new.ended_at is null then
        raise exception 'Active answered call update must set ended_at';
      end if;
      new.answered_at := old.answered_at;
      new.ended_at := coalesce(old.ended_at, now());
      return new;
    elsif new.status = 'failed' then
      new.answered_at := old.answered_at;
      new.ended_at := coalesce(old.ended_at, now());
      return new;
    else
      raise exception 'Invalid call state transition from answered to %', new.status;
    end if;
  else
    raise exception 'Terminal call rows cannot be modified';
  end if;
end;
$$;

drop trigger if exists trg_calls_before_update on public.calls;
create trigger trg_calls_before_update
  before update on public.calls
  for each row execute function public.calls_before_update();

-- ------------------------------------------------------------
-- 3. ROW-LEVEL SECURITY ON public.calls
-- ------------------------------------------------------------
alter table public.calls enable row level security;

drop policy if exists "calls_select" on public.calls;
create policy "calls_select" on public.calls
  for select using (
    couple_id = public.my_couple_id()
    and expires_at > now()
  );

drop policy if exists "calls_insert" on public.calls;
create policy "calls_insert" on public.calls
  for insert with check (
    couple_id = public.my_couple_id()
    and caller_id = auth.uid()
    and kind in ('voice', 'video')
  );

drop policy if exists "calls_update" on public.calls;
create policy "calls_update" on public.calls
  for update using (
    couple_id = public.my_couple_id()
    and expires_at > now()
  )
  with check (
    couple_id = public.my_couple_id()
    and expires_at > now()
  );

-- ------------------------------------------------------------
-- 4. EXPLICIT GRANTS (object by object; zero anon/client DELETE)
-- ------------------------------------------------------------
revoke all on table public.calls from public, anon, authenticated;
grant select, insert, update on table public.calls to authenticated;
grant select, update, delete on table public.calls to service_role;

revoke all on function public.calls_before_insert() from public, anon, authenticated;
revoke all on function public.calls_before_update() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 5. PRIVATE REALTIME BROADCAST RLS FOR calls-<couple_id>
--    Guarded with to_regclass so minimal Postgres test setups
--    without the Supabase realtime schema replay cleanly.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "calls_broadcast_select" on realtime.messages';
    execute $policy$
      create policy "calls_broadcast_select" on realtime.messages
        for select to authenticated
        using (
          extension = 'broadcast'
          and public.my_couple_id() is not null
          and realtime.topic() = ('calls-' || public.my_couple_id()::text)
        )
    $policy$;

    execute 'drop policy if exists "calls_broadcast_insert" on realtime.messages';
    execute $policy$
      create policy "calls_broadcast_insert" on realtime.messages
        for insert to authenticated
        with check (
          extension = 'broadcast'
          and public.my_couple_id() is not null
          and realtime.topic() = ('calls-' || public.my_couple_id()::text)
        )
    $policy$;
  end if;
end $$;

commit;
-- <<< END supabase/v3_3_stage4_calls.sql
