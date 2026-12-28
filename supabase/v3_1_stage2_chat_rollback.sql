-- ============================================================
-- AEORBOUND: ROLLBACK FOR STAGE 2 (v3.1) DISAPPEARING CHAT
-- File: supabase/v3_1_stage2_chat_rollback.sql
--
-- Drops Stage 2 chat tables and trigger functions cleanly.
-- ============================================================

begin;

drop table if exists public.message_reactions;
drop table if exists public.messages;
drop table if exists public.chat_config;

drop function if exists public.messages_before_insert();
drop function if exists public.messages_before_update();

commit;
