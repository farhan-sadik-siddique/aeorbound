# ADR 0007: Small bespoke CRDT for the shared bucket list

- Status: Accepted
- Date: 2026-12-26

## Context

Pulling a full general-purpose CRDT framework adds bundle weight and schema complexity when only one shared ordered list (`bucket_items`) needs offline concurrent edits and reordering.

## Decision

Implement a focused Hybrid Logical Clock (HLC) per-field last-write-wins CRDT with add-wins tombstones and fractional indexing in `src/lib/crdt/`. Merge server-side in `public.bucket_merge(p_ops jsonb)`, deriving `couple_id` from `public.my_couple_id()` and updating `deleted_at` so search-embedding cleanup triggers fire.

## Consequences

- Zero extra runtime dependencies and tight payload bounds validated in SQL.
- Convergence, commutativity, idempotency, and out-of-order delivery are verified by `fast-check` property tests and `supabase/tests/v2_6_crdt_test.sql`.
