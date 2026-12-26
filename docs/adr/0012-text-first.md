# ADR 0012: Text-first architecture with zero user media uploads

- Status: Accepted
- Date: 2026-12-26

## Context

User-uploaded photos, voice notes, and videos dramatically increase storage cost, bandwidth, backup complexity, E2EE key/chunk management, and accidental metadata leakage (EXIF).

## Decision

Keep Aeorbound text-first with zero user media uploads, no Supabase Storage buckets for personal photos, and clean typographic layouts across Nocturne, Vellum, Verdigris, and Ember themes.

## Consequences

- Full client backups export as one compact JSON file (`aeorbound-backup-YYYY-MM-DD.json`).
- Storage quotas stay negligible on free tiers, and the offline shell remains small and fast on mobile connections.
