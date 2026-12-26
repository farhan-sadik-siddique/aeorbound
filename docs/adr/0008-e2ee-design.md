# ADR 0008: Client-side Web Crypto E2EE for Private Drawer and Letters

- Status: Accepted
- Date: 2026-12-26

## Context

Private Drawer gift ideas and future-dated Letters benefit from protection against database operators and backups, while keeping the bundle free of Node polyfills.

## Decision

Use native Web Crypto only: one unified key bundle (ECDH P-256 identity keypair plus 256-bit AES-GCM Private Drawer key) wrapped twice client-side under PBKDF2-HMAC-SHA256 (`>= 600,000` iterations) and a 12-word recovery phrase with a 4-bit SHA-256 checksum. Bind table name, version, IDs, participants, and `unlockDate` inside domain-separated AAD. Gate legacy migration behind a passing recovery drill and never auto-null plaintext columns.

## Consequences

- Zero crypto runtime dependencies.
- `user_keys` stays strictly owner-only; partner public keys are exposed only via `get_partner_public_key()`.
- `tlock-js@0.9.0` was rejected due to `buffer` and `@babel/traverse` bloat; couple timezone shift remains a documented residual risk in `docs/threat-model.md`.
