# ADR 0011: Designing strictly within free-tier infrastructure limits

- Status: Accepted
- Date: 2026-12-26

## Context

Aeorbound is a two-person personal and portfolio project that must remain permanently free to host and operate on Vercel Hobby, Supabase Free, and GitHub Actions.

## Decision

Avoid paid APIs, paid UI kits, long-running servers, and heavy server-side ML. Keep Edge Functions well under free-tier CPU limits, add a scheduled 3x/week `keep_alive_ping` GitHub Actions workflow so Supabase Free does not pause, exclude 26 MB `.wasm` binaries from PWA precaching, and split heavy screens with `React.lazy`.

## Consequences

- Zero monthly hosting or inference bills.
- Tradeoffs (such as client-side model execution and GitHub Actions keep-alive) are explicit and reproducible.
