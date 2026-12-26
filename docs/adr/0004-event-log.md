# ADR 0004: Append-only structured event log with strict Repair quarantine

- Status: Accepted
- Date: 2026-12-26

## Context

The Insights models need consistent historical observations without duplicating free-text content or leaking sensitive records into analytics.

## Decision

Record structured, free-text-free events in `public.events` validated against `shared/event_registry.json` and `public.event_types`, gated by per-person `model_consent`. Strictly prohibit Repair event types from `event_registry.json`, `public.events`, search, backups, Realtime, and ML pipelines.

## Consequences

- Python and TypeScript feature pipelines read one shared schema with deterministic parity tests.
- Repair stays isolated inside `src/features/story/repair/`, verified by `src/lib/repairQuarantine.test.ts` and `supabase/tests/schema_lint.sql`.
