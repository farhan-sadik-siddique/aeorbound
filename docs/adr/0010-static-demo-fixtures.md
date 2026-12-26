# ADR 0010: Static simulator fixtures for public #demo mode

- Status: Accepted
- Date: 2026-12-26

## Context

Portfolio reviewers need to try the app and see all six statistical models run live without signing up, creating test accounts, or exposing real couple data.

## Decision

Generate a compact static JSON fixture (`src/content/demo/fixture.json`, ~24 KB) deterministically from `ml/fixtures/` via `scripts/build-demo-fixture.py`, and lazy-load it strictly under `#demo`. Short-circuit `App.tsx` on `#demo` so zero Supabase requests, auth hooks, Realtime channels, `localStorage` writes, or IndexedDB databases run.

## Consequences

- Strangers reach live 6-model Insights in under two seconds on mobile Chromium.
- Zero risk of leaking real data or polluting a visitor's browser storage.
