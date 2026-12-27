-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 3 (v3.2) MEDIA & PUSH
-- File: supabase/v3_2_stage3_media_push_rollback.sql
--
-- Reverts Stage 3 attachments, storage.objects policies,
-- messages_insert kind restriction, and push extensions.
-- Note: Empty chat-media objects via Storage API before dropping
-- the bucket row on a real Supabase instance.
-- ============================================================

begin;

drop policy if exists "chat_media_objects_select" on storage.objects;
drop policy if exists "chat_media_objects_insert" on storage.objects;

drop table if exists public.attachments;

drop function if exists public.attachments_before_insert();
drop function if exists public.attachments_before_update();

drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages
  for insert with check (
    couple_id = public.my_couple_id()
    and sender_id = auth.uid()
    and kind = 'text'
  );

delete from public.push_log where kind in ('message', 'call');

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
    check (kind in ('signal', 'letter_unlock', 'daily_answer', 'repair_revisit'));
end $$;

alter table public.notification_preferences
  drop column if exists message_enabled;

alter table public.notification_preferences
  drop column if exists call_enabled;

delete from storage.buckets where id = 'chat-media';

commit;
