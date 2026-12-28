# Aeorbound Threat Model

This document describes the security model for Aeorbound through Stage 2.6, including client-side encryption for the Private Drawer and Letters, offline storage boundaries, residual risks, and verification coverage.

## 1. Scope and Assets

| Asset | Storage Location | Sensitivity | Protection Target |
| :--- | :--- | :--- | :--- |
| Private Drawer items | `public.vault_items` | High | Owner-only visibility; ciphertext-only at rest once encrypted and migrated |
| Letters (content) | `public.sealed_letters` | High | Couple-only, date-gated before unlock; dual-copy E2EE ciphertext once encrypted |
| Letters (envelope metadata) | `get_sealed_letter_envelopes` RPC | Medium | Visible to couple members (`sender_id`, `unlock_date`, `is_unlocked`) |
| Key bundle (private ECDH + Private Drawer key) | `public.user_keys` | Critical | Owner-only RLS; wrapped client-side under passphrase and recovery phrase |
| Public identity key | `public.user_keys.public_key` | Low | Exposed only to the paired partner via `public.get_partner_public_key()` |
| Repair records | `public.repair_*` | High | Quarantined from events, search, analytics, ML, and JSON backup |
| Blind-reveal submissions | `daily_answers`, `weekly_reflections`, `monthly_reviews`, `accord_votes`, `attunement_answers` | Medium-High | Hidden until both submit; post-reveal edit/delete locks where enforced in SQL |
| Cycle and symptom logs | `public.cycle_events`, `public.symptom_logs` | High | Couple-readable `SELECT` via `is_same_couple(owner_id)`, owner-only writes (isolated from 3rd accounts) |
| Local device caches and outbox | IndexedDB (`aeorbound_offline_v1`, search index, local tone scores) | Medium-High | Ciphertext-only for encrypted items; wiped on sign-out and `SIGNED_OUT` |
| Shared archive records | `timeline_entries`, `goodnight_notes`, `agreements`, `bucket_items`, `love_jar_notes`, `coupons`, `milestones`, `checkins` | Medium | Couple-only RLS; readable in plaintext by Supabase operators |

## 2. Threat Actors

1. **Partner:** An authenticated member of the same couple attempting to read the other person's Private Drawer, cycle logs, unrevealed blind submissions, locked letter content, or `public.user_keys` row.
2. **Other couple:** An authenticated user belonging to a different couple attempting cross-couple reads, writes, `bucket_merge` overwrites, or public-key lookups.
3. **Supabase dashboard controller or developer:** An operator with service-role, SQL editor, or database backup access.
4. **Network attacker:** A passive observer or active man-in-the-middle intercepting traffic or substituting server-returned public keys.
5. **Stolen unlocked phone or shared device:** Someone with physical access to an unlocked browser session, or access to a device after sign-out or session expiration.
6. **Web-code deployer:** Anyone able to push a modified frontend bundle to hosting (supply-chain or compromised deployment credentials).

## 3. Security Architecture and Mitigations

### Key Hierarchy and Recovery
- Each user generates one unified key bundle containing an ECDH P-256 identity keypair and a 256-bit AES-GCM Private Drawer key.
- The bundle is wrapped twice client-side before upload to `public.user_keys`:
  - `wrapped_priv_passphrase`: PBKDF2-HMAC-SHA256 (`>= 600,000` iterations, random 16-byte salt, random 12-byte nonce, AES-256-GCM with domain-separated AAD binding `userId` and bundle `version`).
  - `wrapped_priv_recovery`: 128-bit (16-byte) random entropy encoded as a 12-word phrase with a 4-bit SHA-256 checksum, stretched with HKDF-SHA256 (random 16-byte salt, random 12-byte nonce, AES-256-GCM with domain-separated AAD).
- Changing a passphrase re-wraps only the existing unified bundle. Existing encrypted items and the public key fingerprint do not change.
- Users must pass an automated recovery drill (unwrap, encrypt synthetic payload, clear in-memory session, recover via passphrase, recover via 12-word phrase, record `recovery_drill_passed_at`) before the one-time "Encrypt existing items" migration button activates.

### Item Encryption and Domain-Separated AAD
- Private Drawer items use AES-256-GCM with random 12-byte nonces and AAD binding table name (`vault_items`), `enc_version`, `itemId`, and `ownerId`.
- Letters use dual-copy hybrid ECDH P-256 + HKDF-SHA256 + AES-256-GCM: one content key encrypts `{ title, body }`, and separate ephemeral ECDH envelopes wrap that content key for the recipient and the sender.
- Letter AAD binds table name (`sealed_letters`), `enc_version`, `role` (`content`, `recipient`, `sender`), `letterId`, `senderId`, `recipientId`, and `unlockDate`. Modifying any metadata field or swapping ciphertexts across rows causes authenticated decryption to fail.

### Access Control and Search Exclusion
- `public.user_keys` enforces strictly owner-only RLS (`select`, `insert`, `update`; no `delete` grant; excluded from `supabase_realtime`).
- Partner public key lookup runs through `SECURITY DEFINER` RPC `public.get_partner_public_key()` (`set search_path = public, pg_temp`) returning only `user_id`, `public_key`, `version`, and `updated_at`.
- `public.is_search_source_visible` requires `not coalesce(sl.encrypted, false)` for `sealed_letters`. Trigger `trg_sealed_letters_encrypted_embedding` deletes any existing `public.search_embeddings` row immediately when `encrypted` transitions to `true`.
- Client-side `searchRepo.ts` skips `encrypted === true` and null-plaintext `sealed_letters` rows.

### Offline Cache, Outbox, and Sign-Out Hygiene
- `InMemoryKeySession` holds unlocked keys strictly in memory and locks on manual lock, background timeout (10 minutes default), sign-out, and `SIGNED_OUT`.
- `aeorbound_offline_v1` enforces a ciphertext-only assertion (`assertCiphertextOnlyValue`): encrypted `vault_items` or `sealed_letters` rows containing non-empty plaintext fields are rejected before entering IndexedDB.
- `clearDeviceData()` runs via `Promise.allSettled` on both manual sign-out (after confirmation if unsynced outbox items exist) and `SIGNED_OUT` auth events. It clears the search index, local tone scores, offline IndexedDB database, ML worker, in-memory E2EE session, and private `localStorage` prefixes.

### Blind Reveals, CRDT Integrity, and Quarantine
- `v2_5_1_hardening.sql` prevents post-reveal updates and deletes on `public.daily_answers`.
- `public.bucket_merge(p_ops jsonb)` derives `couple_id` strictly from `public.my_couple_id()`, validates field types/bounds/HLC regex, rejects cross-couple `id` overwrites, and writes `deleted_at` on tombstones so existing embedding cleanup triggers fire.
- Repair tables and features remain quarantined from events, search, analytics, ML, and JSON backup exports.

## 4. Decision on Optional Drand Timelock (Task 2.6.5)

`tlock-js@0.9.0` (drand `quicknet`) was **not installed** in Stage 2.6.

Metadata inspected via `npm view` on 2026-12-25:
- `tlock-js@0.9.0` (`time.modified: 2025-07-30T14:05:46.898Z`, unpacked size `90720` bytes) declares runtime dependencies including `buffer: ^6.0.3` and `drand-client: 1.2.5`.
- `drand-client@1.2.5` declares runtime dependencies `buffer: ^6.0.3`, `@noble/curves: ^1.4.0`, and `@babel/traverse: ^7.23.2`.

Because installing `tlock-js@0.9.0` pulls Node `Buffer` polyfill code and `@babel/traverse` into client dependencies, it fails the Stage 2.6 gate requiring zero Vite/Buffer polyfill hacks and no polyfill bloat. No `tlock_ciphertext` or `drand_round` SQL columns were added, keeping `supabase/apply/v2_6_apply.sql` and `supabase/apply/v2_6_test.sql` unchanged.

## 5. Residual Risks

1. **Couple timezone shift on Letters:** A couple member can shift the couple timezone up to UTC+14 via `set_couple_timezone`, which can cause a date-locked letter to unlock roughly 1 day earlier than expected in the sender's original timezone. A true cryptographic timelock (such as drand `quicknet` once a zero-polyfill browser implementation is acceptable) would close this gap by tying decryption to a public threshold randomness round rather than database clock comparison.
2. **Compromised web-code deployer:** Because web clients run JavaScript served at load time, a malicious deployment could capture passphrases, recovery phrases, or decrypted plaintext in memory. Mitigations are procedural (protected `main` branch, CI checks, review before deploy, local builds) rather than cryptographic.
3. **Stolen unlocked phone:** While `activeKeySession` is unlocked, a thief holding the unlocked device can read unlocked Private Drawer items and Letters, or export a JSON backup containing decrypted own Private Drawer items. Background auto-lock (10 minutes) and manual lock reduce the exposure window but do not defeat an actively unlocked session.
4. **Metadata visibility to database operators and partners:** Even after encryption, row IDs, counts, timestamps, `purchased` flags on `vault_items`, `sender_id`, `unlock_date`, and `encrypted` flags on `sealed_letters` remain visible in plaintext metadata.
5. **Pre-migration plaintext columns:** Running "Encrypt existing items" writes and verifies ciphertext while intentionally leaving original plaintext columns intact until both devices confirm decryption and the developer runs a separate manual SQL nulling script. Until that manual script runs, database operators can still read those legacy plaintext columns.
6. **Permanent data loss on lost secrets:** If a user loses both their passphrase and their 12-word recovery phrase, encrypted Private Drawer items and Letters cannot be recovered by anyone, including the app operator.
7. **Unverified partner key change (first use):** Safety number comparison relies on Trust On First Use (TOFU) plus local `localStorage` comparison. A database operator substituting a partner's public key before the first verification is only caught if the two partners compare safety numbers out-of-band.
8. **Shared non-E2EE tables:** Data outside `vault_items` and `sealed_letters` (including `timeline_entries`, `goodnight_notes`, `agreements`, `checkins`, `cycle_events`, `symptom_logs`, and `repair_*`) relies on Postgres RLS and Supabase disk encryption rather than client-side E2EE.

## 6. Plaintext Audit: Where Plaintext Can Still Exist

| Location | Plaintext Status | Notes |
| :--- | :--- | :--- |
| `vault_items.title/link/budget/occasion/notes` (new items added while unlocked) | No | Inserted as `null`; only `ciphertext`, `nonce`, `enc_version` stored |
| `vault_items.title/link/budget/occasion/notes` (pre-migration rows) | Yes (until manual SQL nulling) | Migration verifies ciphertext round-trip first and does not null plaintext automatically |
| `vault_items.title/link/budget/occasion/notes` (items added while locked) | Yes | Couples who have not set up or unlocked keys continue storing plaintext |
| `sealed_letters.title/body` (new letters sent while unlocked with partner key) | No | Inserted as `null`; dual-copy ECDH envelopes and ciphertext stored |
| `sealed_letters.title/body` (pre-migration rows) | Yes (until manual SQL nulling) | Plaintext remains until the separate manual SQL nulling script runs |
| `sealed_letters.title/body` (sent while locked or partner has no key) | Yes | Falls back to existing plaintext flow |
| `sealed_letters` metadata (`unlock_date`, `sender_id`, `couple_id`, `created_at`) | Yes | Needed for SQL date gate and envelope list |
| `public.search_embeddings` (letters encrypted after indexing) | No | Trigger `trg_sealed_letters_encrypted_embedding` deletes embeddings when `encrypted = true` |
| `aeorbound_offline_v1` IndexedDB | No (for encrypted rows) | `assertCiphertextOnlyValue()` rejects decrypted plaintext on encrypted rows |
| Client JSON backup (`aeorbound-backup-YYYY-MM-DD.json`) | Conditional | Exports decrypted own Private Drawer items only while unlocked; exports metadata/ciphertext only when locked; never includes partner Private Drawer or locked letter bodies |
| Browser JS memory (`activeKeySession`) | Yes (while unlocked) | Cleared on manual lock, timeout, sign-out, and `SIGNED_OUT` |
| All other Postgres tables (`timeline_entries`, `checkins`, `cycle_events`, `repair_*`, etc.) | Yes | Protected by RLS and TLS/disk encryption, not client-side E2EE |
| Local tone scores (`sentimentStore`) and search index (`indexStore`) | Yes (non-encrypted allowlisted sources) | Cleared on sign-out and `SIGNED_OUT`; never populated from `vault_items`, `repair_*`, or encrypted `sealed_letters` |

## 7. Mitigation-to-Test Matrix

| Threat / Requirement | Mitigation | Automated Test / Evidence |
| :--- | :--- | :--- |
| Cross-couple bucket item overwrite or spoofed `couple_id` | `public.bucket_merge` derives `couple_id` from `my_couple_id()` and rejects cross-couple `id` | `supabase/tests/v2_6_crdt_test.sql` |
| CRDT divergence, out-of-order ops, duplicate delivery | HLC per-field LWW + add-wins semantics + fractional indexing | `src/lib/crdt/bucketCrdt.test.ts` (5 `fast-check` property tests) |
| Partner reading `public.user_keys` wrapped private bundles | Strict owner-only RLS + `get_partner_public_key()` RPC | `supabase/tests/v2_6_encryption_test.sql` |
| `user_keys` leaking via Realtime | Not added to `supabase_realtime` publication | `supabase/tests/v2_6_encryption_test.sql` |
| Tampered ciphertext, swapped rows, modified `unlock_date` | AES-256-GCM with domain-separated AAD (`table`, `version`, `id`, participants, `unlockDate`) | `src/lib/crypto/crypto.test.ts` |
| Weak KDF downgrade | Reject PBKDF2 iteration counts below `600,000` | `src/lib/crypto/crypto.test.ts` |
| Nonce reuse | Random 12-byte IV via `crypto.getRandomValues` per encryption | `src/lib/crypto/crypto.test.ts` |
| Typo or corruption in 12-word recovery phrase | 2048-word unique list + 4-bit SHA-256 checksum | `src/lib/crypto/onboarding.test.ts` |
| Unverified migration losing data | Mandatory recovery drill + per-item round-trip decrypt before write + no auto-null | `src/lib/crypto/onboarding.test.ts` |
| Silent partner public key substitution | Safety number fingerprint + change alert | `src/lib/crypto/onboarding.test.ts` |
| Encrypted unlocked letters leaking into search vectors | `is_search_source_visible` filter + `trg_sealed_letters_encrypted_embedding` + `searchRepo.ts` guard | `supabase/tests/v2_6_encryption_test.sql`, `src/features/search/privacy.test.ts` |
| Decrypted plaintext persisted in offline IndexedDB | `assertCiphertextOnlyValue()` guard | `src/lib/offline/offline.test.ts` |
| Stale local data after sign-out or session revocation | `clearDeviceData()` wipes search, tone, offline DB, ML worker, E2EE memory session, private `localStorage` | `src/lib/auth/clearDeviceData.test.ts` |
| Backup leaking partner items or failing when locked | `buildBackupPayload()` decrypts own Private Drawer only when unlocked, preserves ciphertext when locked | `src/lib/backup.test.ts` |
| Post-reveal edit/delete of blind `daily_answers` | Separate `daily_answers_update`/`delete` RLS policies in `v2_5_1_hardening.sql` | `supabase/tests/v2_5_1_hardening_test.sql` |
| Repair data entering events, search, or backups | Quarantine lint rule + registry/backup exclusion tests | `src/lib/repairQuarantine.test.ts`, `src/lib/backup.test.ts`, `src/features/search/privacy.test.ts` |
| Stale embeddings after bucket tombstone delete | `bucket_merge` updates `deleted_at` firing existing cleanup trigger | `supabase/tests/v2_6_crdt_test.sql` |
| Compromised web-code deployer | Branch protection, CI checks, manual review | Operational control (not unit-tested) |
| Couple timezone shift unlocking letter ~1 day early | Documented residual risk; `tlock-js@0.9.0` skipped due to `buffer` and `@babel/traverse` bloat | Documented in Section 4 and Section 5 |

## 8. Stage 2.8 Additions: Offline Shell, Cache Storage, and Web Push

### Service Worker Static-Only Caching Boundary
- `vite-plugin-pwa@2.0.0` (`registerType: 'prompt'`) precaches strictly static app-shell assets (`html`, `js`, `css`, `woff2`, `svg`, `png`, `json`).
- `runtimeCaching` is empty (`[]`). No Supabase REST, Auth, Storage, Realtime, Edge Function, or user-specific API response is ever written to service-worker Cache Storage.
- Navigation fallback serves `/offline.html` with an explicit `navigateFallbackDenylist` covering `/rest/`, `/auth/`, `/storage/`, `/realtime/`, `/functions/`, and `/api/`.
- WebAssembly runtime files (`*.wasm`, 26 MB) and `onDeviceWorker-*.js` are excluded from precaching so mobile devices do not exhaust storage or bandwidth.
- `UpdatePrompt` never auto-reloads and blocks manual reload if focus is inside an editable input, textarea, select, or contenteditable element.

### Cache Storage for Public Model Weights
- Only public Hugging Face model weights live in Cache Storage (for example `transformers-cache`). User text, embeddings, and Supabase rows are never stored there.
- Public weights stay on the device across sign-outs to avoid repeated large downloads and can be deleted individually or all at once via the Downloaded models card in Us.

### Web Push Lock-Screen Privacy and Sign-Out Hygiene
- `public.push_subscriptions`, `public.notification_preferences`, and `public.push_log` enforce owner-only RLS and are excluded from `supabase_realtime`.
- `public.push_log` stores metadata only (`user_id`, `kind`, `status`, `http_status`, `created_at`) with zero message, name, or entry content columns, and `public.prune_old_push_logs()` deletes rows older than 14 days.
- `public.is_in_quiet_hours(p_user_id, p_at)` evaluates overnight windows in the couple timezone and rejects cross-user probes when `auth.uid()` is set.
- Default lock-screen payload is always `{ "title": "Aeorbound", "body": "You have something new" }`. Even when `show_details` is enabled, payloads contain only generic kind labels with zero partner names, message text, letter titles/bodies, or Repair text.
- Edge Function `push-dispatch` uses `npm:web-push@4.0.0` (`MPL-2.0`, RFC 8291 `aes128gcm` via `http_ece@1.2.1`) and prunes subscriptions returning HTTP `404` or `410`.
- On manual sign-out and `SIGNED_OUT`, `clearDeviceData()` runs `unsubscribeCurrentDevice()` before session termination (idempotent, never throws on unsupported browsers) to remove the current device's `push_subscriptions` row and unsubscribe the browser `PushSubscription`.
- On iOS, Web Push works only when Aeorbound is installed to the Home Screen on iOS 16.4 or later.

### Required Secrets (never committed to git)
- GitHub Actions repository secrets (for `.github/workflows/keep-alive.yml`, calling `POST ${SUPABASE_URL}/rest/v1/rpc/keep_alive_ping`):
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
- Supabase Edge Function secrets (generated locally via `node scripts/generate-vapid.mjs`, stdout only):
  - `VAPID_PUBLIC_KEY`
  - `VAPID_PRIVATE_KEY`
  - `VAPID_SUBJECT` (for example `mailto:you@example.com`)
- Client deployment environment variable (Vercel and local `.env.local`):
  - `VITE_VAPID_PUBLIC_KEY` (public key only)

### Stage 2.8 Mitigation-to-Test Matrix

| Threat / Requirement | Mitigation | Automated Test / Evidence |
| :--- | :--- | :--- |
| Private Supabase responses cached in service worker | Empty `runtimeCaching`, explicit `navigateFallbackDenylist`, static-only `globPatterns` | `src/lib/pwa/cachePolicy.test.ts`, generated `dist/sw.js` check |
| 26 MB WASM binary or HF weights bloating PWA precache | `globIgnores` excluding `*.wasm` and `onDeviceWorker-*.js` | `src/lib/pwa/cachePolicy.test.ts`, `dist/sw.js` check |
| Unsaved drafts lost during app update reload | `registerType: 'prompt'` + `isActiveElementEditable` guard | `src/lib/pwa/cachePolicy.test.ts` |
| Partner reading push subscriptions, prefs, or logs | Owner-only RLS + `couple_id` check + excluded from `supabase_realtime` | `supabase/tests/v2_8_push_test.sql` |
| Cross-user quiet-hours probing | `is_in_quiet_hours` checks `auth.uid() = p_user_id` | `supabase/tests/v2_8_push_test.sql` |
| Lock-screen payload leaking names or entry text | `buildPushPayload` emits generic text only | `src/lib/push/payload.test.ts`, `supabase/functions/push_test.ts` |
| Shared device continuing to receive push after sign-out | `clearDeviceData()` calls `unsubscribeCurrentDevice()` before sign-out | `src/lib/auth/clearDeviceData.test.ts` |
| Theme regression below WCAG AA contrast | Automated 4-theme x 11-pair contrast check (`>= 4.5:1`) | `src/lib/themeContrast.test.ts` |
