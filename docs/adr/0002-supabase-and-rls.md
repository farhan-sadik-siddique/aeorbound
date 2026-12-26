# ADR 0002: Supabase and Row Level Security as the sole authorization boundary

- Status: Accepted
- Date: 2026-12-26

## Context

Aeorbound stores private two-person records alongside blind-reveal items, time-locked letters, cycle logs, and quarantined Repair threads. Relying on client-side checks or a custom backend server adds attack surface and operational cost.

## Decision

Use Supabase Postgres with Row Level Security enabled on every `public` table, explicit object-by-object grants, and `SECURITY DEFINER` helpers (`my_couple_id()`, `is_same_couple()`, blind-reveal predicates) pinned with `set search_path = public, pg_temp`. Keep default privileges revoked for `public`, `anon`, and `authenticated`.

## Consequences

- Client bugs cannot bypass blind reveals, letter date locks, or cross-couple isolation.
- Every new table requires explicit RLS policies, grants, transactional `@example.invalid` tests, and an entry in `supabase/security/authenticated_functions_allowlist.json`.
- Tables holding hidden or owner-only rows stay out of `supabase_realtime`.
