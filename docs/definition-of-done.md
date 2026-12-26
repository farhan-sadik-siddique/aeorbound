# Definition of Done Audit (Stages 2.0 through 2.9)

Audited against Section 8 of `portfolio_project_brief (2).md` and Prompt 10 release hygiene rules.

## Stage-by-stage audit

| Stage | Scope | Automated Evidence | Status / Remaining Manual Action |
| :--- | :--- | :--- | :--- |
| 2.0 | Foundation, wording cleanup, 1-10 pulse scale, live timers, JSON backup | `v2_0_foundation.sql` / `v2_0_scale_1_10.sql` frozen line counts (`541/326/87/663`), `dates.test.ts`, `backup.test.ts`, `designSystem.test.ts` | Merged (PR #7), applied on live |
| 2.1 | Event log, consent, data quality, synthetic simulator | `v2_1_apply.sql`, `registryParity.test.ts`, `features.test.ts`, `pytest` | Merged (PR #8), applied on live |
| 2.2 | Accord, Attunement, Horizons | `v2_2_apply.sql`, `accordLogic.test.ts`, `attunementScheduler.test.ts`, `horizonsMath.test.ts` | Merged (PR #9), applied on live |
| 2.3 | Timeline, Rituals, Repair quarantine, Monthly Reviews, Agreements | `v2_3_apply.sql`, `repairQuarantine.test.ts`, `timelineLogic.test.ts`, `reviewsLogic.test.ts` | Merged (PR #10), applied on live |
| 2.4 | 6 on-device Bayesian/statistical models + parity + report generator | `shared/parity/*.json`, `cycleForecast.test.ts`, `cardPicker.test.ts`, `preferenceRanking.test.ts`, `attunementSchedule.test.ts`, `patternFindings.test.ts`, `changeDetection.test.ts`, `docs/evaluation.md` | Merged (PR #11) |
| 2.5 / 2.5.1 | Bilingual search, Bangla sentiment draft, Ask the Archive, review hardening | `v2_5_apply.sql`, `v2_5_1_apply.sql`, `bm25.test.ts`, `askArchive.test.ts`, `clearDeviceData.test.ts` | Merged (PR #12, #13, #14), applied on live |
| 2.6 | Offline outbox, bucket CRDT, Web Crypto E2EE, threat model | `v2_6_apply.sql`, `offline.test.ts`, `bucketCrdt.test.ts`, `crypto.test.ts`, `onboarding.test.ts`, `docs/threat-model.md` | Merged (PR #15), applied on live |
| 2.7 | Understanding Library (12 EN + 12 BN draft guides), typed i18n | `v2_7_apply.sql`, `SafeMarkdown.test.tsx`, `guides.test.ts`, `i18n.test.ts`, `bnAudit.test.ts` | Merged (PR #16), applied on live; native BN review and clinical review remain open |
| 2.8 | Theme Studio (4 WCAG AA themes), static-only PWA, Web Push, keep-alive | `v2_8_apply.sql`, `themeContrast.test.ts`, `cachePolicy.test.ts`, `payload.test.ts`, Deno `push_test.ts` | Merged (PR #17), applied on live; phone PWA/push verification and VAPID secret setup remain open |
| 2.9 | `#demo` mode, `#evaluation` page, CI `db`/`e2e`/`gitleaks`, regression gate, 12 ADRs, case-study README | `demo.test.ts`, `demoRunner.test.ts`, `securityManifest.test.ts`, `bundleBudget.test.ts`, `test_regression_gate.py`, `e2e/demo-and-a11y.spec.ts` | On Draft PR (`stage-2-9-showcase`); CI `db`, `e2e`, and `gitleaks` jobs verified on GitHub Actions |

## Real measurement snapshot (VM, 2026-12-26)

- **`#demo` load to live 6-model Insights (mobile Chromium via Playwright):** `1970 ms` (`DEMO_INSIGHTS_INTERACTIVE_MS=1970`, target `< 60000 ms`).
- **Bundle entry chunk (`dist/assets/index-*.js`):** `125.14 kB` raw / `43.02 kB` gzip (budget `< 200 KiB`).
- **Axe accessibility (`wcag2a`, `wcag2aa`) on `#demo`:** 0 serious/critical violations across all 4 themes (`nocturne`, `vellum`, `verdigris`, `ember`).
- **`#demo` network and storage isolation:** 0 requests to `*.supabase.co` / `*.supabase.in`, 0 `localStorage` keys, 0 `aeorbound_*` IndexedDB databases.
- **Model regression gate:** `REGRESSION_GATE_OK: 11 metrics within tolerance.`
- **Lighthouse mobile PWA / performance score:** Not run inside this headless VM. Run Chrome DevTools Lighthouse on the deployed Vercel preview URL against `/#demo` and `/` to record real phone numbers.

## `npm audit` snapshot (2026-12-26)

- Total vulnerabilities: **4** (`0` info, `0` low, `4` moderate, `0` high, `0` critical).
- Affected packages: `vite-plugin-pwa@2.0.0` (direct devDependency) and transitive build-time packages `workbox-build`, `glob`, and `minimatch`.
- Zero runtime production dependency vulnerabilities reported.
- Automated fix suggests downgrading `vite-plugin-pwa` to `1.1.0` (breaking Vite 8 peer mismatch); kept on `2.0.0` cleanly until upstream releases a patched `2.x`.

## Vercel deployment steps (for the developer)

1. Import the repository in Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
2. Add environment variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL` (live project URL)
   - `VITE_SUPABASE_ANON_KEY` (live anon key)
   - `VITE_VAPID_PUBLIC_KEY` (public key only from `node scripts/generate-vapid.mjs`)
3. Never add `SUPABASE_SERVICE_ROLE_KEY` or `VAPID_PRIVATE_KEY` to Vercel client variables.
4. In Supabase Auth settings for live (`orcmsdagndwzsyiggkrf`):
   - Keep **Confirm email** turned **ON**.
   - Once both partner accounts are created and paired, turn **Allow new users to sign up** **OFF**.
5. Add GitHub Actions repository secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) for `.github/workflows/keep-alive.yml`.
6. Deploy Supabase Edge Functions (`push-subscribe`, `push-dispatch`) and set Edge Function secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).

## Remaining actions for the developer before tagging `v2.0.0`

- Choose a repository licence (no `LICENSE` file has been created; pick one explicitly before public release).
- Verify all CI jobs (`verify`, `python`, `deno`, `db`, `e2e`, `gitleaks`) pass on the PR in GitHub Actions.
- Run Lighthouse mobile check on the deployed Vercel URL.
- Rewrite `docs/write-up-two-user-ml.md` in your own voice.
- Record the 3 to 4 minute walkthrough video using `docs/walkthrough-script.md` (`#demo` and `#evaluation` only).
- Complete final physical two-phone manual check across all 4 themes, English/Bengali, offline outbox replay, encrypted Private Drawer recovery, and installed-PWA Web Push.
- Get native Bengali review of `src/i18n/bn.ts`, `src/content/guides/bn.ts`, and `src/content/glossary.bn.json` before switching `translation_status` from `draft` to `reviewed`, and independent review of medical claims (`reviewed_by_clinician` stays `false`).
