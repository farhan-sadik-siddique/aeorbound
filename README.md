# Aeorbound

Aeorbound is a private, text-first two-person web app built with React 19, TypeScript, Tailwind CSS v4, and Supabase (Postgres Row Level Security, pgvector, and Edge Functions). It runs six Bayesian and statistical models on-device with zero third-party AI APIs, includes client-side Web Crypto encryption for the Private Drawer and Letters, supports English and draft Bengali UI/guides, and ships a zero-network `#demo` mode for reviewers.

## The problem and constraints

Most personal relationship or journaling apps assume cloud analytics, paid LLM APIs, and centralized trust. Aeorbound takes the opposite set of constraints:

- **Two users only:** Small, autocorrelated time series where variance dominates signal.
- **Database-enforced privacy:** Blind reveals, letter time locks, and cross-couple isolation live in Postgres RLS and `SECURITY DEFINER` RPCs rather than client state.
- **Zero third-party AI APIs and permanently free tiers:** Vercel Hobby, Supabase Free, GitHub Actions, and on-device Web Workers.
- **Text-first:** No user media uploads, compact single-file JSON backups, and a small static-only PWA offline shell.

## Try it without signing up

- **`/#demo`:** Loads a compact 24 KB static fixture generated from `ml/fixtures/` (`scripts/build-demo-fixture.py`). Zero Supabase requests, zero `localStorage` writes, zero IndexedDB databases, and all six statistical models run live in the browser (`1.97 s` measured on mobile Chromium via Playwright).
- **`/#evaluation`:** Renders the committed evaluation metrics (`ml/reports/baseline_metrics.json`), win/tie/loss summary, `"Where it lost"`, SVG bar chart, and links to all eight model cards.

| Demo Home (`#demo`) | Demo Insights (6 live models) | Evaluation (`#evaluation`) |
| :---: | :---: | :---: |
| ![Demo home screen](docs/screenshots/demo-home.png) | ![Demo insights screen](docs/screenshots/demo-insights.png) | ![Evaluation screen](docs/screenshots/demo-evaluation.png) |

*(All screenshots captured from `#demo` and `#evaluation` using invented simulator data.)*

## Architecture

```mermaid
flowchart LR
  User["Browser / Installed PWA"] --> App["React 19 + TypeScript (lazy tabs)"]
  App -->|"Hash #demo / #evaluation"| Demo["Static Fixture (24 KB) + In-Memory BM25"]
  App -->|"On-device Workers"| ML["6 Bayesian Models + Opt-in E5 / BanglaBERT"]
  App -->|"Offline First"| IDB["IndexedDB (Outbox, CRDT, Ciphertext Cache)"]
  App -->|"Web Crypto E2EE"| Keys["In-Memory Key Session (ECDH P-256 + AES-GCM)"]
  App -->|"TLS + JWT"| Supa["Supabase Postgres (RLS + pgvector)"]
  Supa --> EF["Edge Functions (push-subscribe, push-dispatch)"]
  GHA["GitHub Actions (CI: verify, python, deno, db, e2e, gitleaks)"] --> Supa
```

## Key engineering decisions

Twelve Architecture Decision Records live in [docs/adr/](docs/adr/):

- [0001: No on-device LLM](docs/adr/0001-no-on-device-llm.md) (extractive cited retrieval with explicit abstention)
- [0002: Supabase and RLS](docs/adr/0002-supabase-and-rls.md) as the sole authorization boundary
- [0003: Couple timezone](docs/adr/0003-couple-timezone.md) for all calendar dates
- [0004: Structured event log](docs/adr/0004-event-log.md) with strict Repair quarantine
- [0005: On-device inference only](docs/adr/0005-on-device-inference-only.md)
- [0006: 2D grid posterior in TypeScript](docs/adr/0006-grid-posterior-in-typescript.md) verified against NumPyro MCMC
- [0007: Small bespoke CRDT](docs/adr/0007-own-crdt.md) for the shared bucket list
- [0008: Web Crypto E2EE design](docs/adr/0008-e2ee-design.md) with recovery drill and domain-separated AAD
- [0009: Hybrid local BM25 and opt-in pgvector search](docs/adr/0009-hybrid-search.md)
- [0010: Static simulator fixtures for `#demo`](docs/adr/0010-static-demo-fixtures.md)
- [0011: Free-tier constraints](docs/adr/0011-free-tier-constraints.md) and scheduled keep-alive
- [0012: Text-first architecture](docs/adr/0012-text-first.md)

## Security model and limits

- **Row Level Security everywhere:** Checked by `supabase/tests/schema_lint.sql`, 18 transactional SQL tests, and `supabase/tests/generated_cross_couple_attack_test.sql` (28 couple-scoped tables).
- **`anon` lockdown:** Zero table/view/sequence privileges; `EXECUTE` allowed strictly on `public.keep_alive_ping()` for the keep-alive workflow.
- **Blind reveals and Repair quarantine:** Simultaneous reveals enforce post-reveal edit/delete locks in SQL (`v2_5_1_hardening.sql`). Repair tables are excluded from `event_registry.json`, `public.events`, search, backups, Realtime, and ML.
- **Static-only service worker:** `vite-plugin-pwa` precaches static shell assets only (`runtimeCaching: []`, explicit denylist for `/rest/`, `/auth/`, `/storage/`, `/realtime/`, `/functions/`, `/api/`, excludes 26 MB `.wasm` binaries).
- **Private Web Push payloads:** Default lock-screen alert is `"Aeorbound"` / `"You have something new"`; zero names or entry text even when `show_details` is enabled.
- **Known limits:** Full residual risks and plaintext locations are audited in [docs/threat-model.md](docs/threat-model.md), including the couple-timezone shift edge case on Letters (`tlock-js@0.9.0` skipped due to `buffer` and `@babel/traverse` bloat), draft status of Bengali translations, and `reviewed_by_clinician: false` on Understanding Library guides.

## Model evaluation

Each model is checked against simple baselines using automated scripts, and the table below records wins, ties, and losses directly from `ml/results/*.json` via `ml/reports/build_report.py` (guarded in CI by `ml/reports/check_regression.py`).

<!-- RESULTS_TABLE_START -->
## Evaluation Summary (Stages 2.4 and 2.5)

Generated automatically by `python -m ml.reports.build_report` from `ml/results/*.json`. See [docs/evaluation.md](docs/evaluation.md) for full tables and the `Where it lost` section.

| Model | Primary metric | Result | Baseline comparison |
| --- | --- | --- | --- |
| cycle_forecast | MAE / 80% cov | 4.3624 d / 0.8200 | Won MAE vs all 4 baselines; tied cov closeness vs median_last_5 and population_mean |
| card_picker | 180d regret (nominal) | 14.45 | Won vs random (53.45) and round_robin (53.56) |
| preference_ranking | Acc at 40 choices | 0.5800 | Won at 10 & 40 choices; tied most_picked at 5 & 20 |
| attunement_schedule | Recall / rev-efficiency | 0.8465 / 0.0191 | Won recall vs fixed_v1 and weekly; lost recall per review |
| pattern_findings | Null FPR (block/circ) | 0.0750 / 0.1250 | Lost FPR vs no_claim (0.0000); won power at d=0.8, 120d (0.925) |
| change_detection (Experimental) | Delay / FA / missed | 1.711 d / 0.1679 / 0.1689 | Won delay vs fixed rule; lost FA/100d and missed rate |
| search_retrieval (2.5, Experimental / not production-ready) | Cross-lingual MRR (proxy) | 0.0021 | Experimental / not production-ready; keyword stays default pending real E5 phone bench; abstention acc 1.0000 |
| bangla_sentiment (2.5, Experimental / failed baseline) | Bangla / Banglish F1 | 1.0000 / 0.1667 | Experimental / failed baseline on Banglish (0.17 F1); Bangla 1.0 F1 is from a small synthetic test set (24 train / 9 test), not a real-world benchmark |
<!-- RESULTS_TABLE_END -->

Further reading:

- [docs/evaluation.md](docs/evaluation.md) (full tables and `Where it lost`)
- [docs/write-up-two-user-ml.md](docs/write-up-two-user-ml.md) (draft technical essay)
- [docs/walkthrough-script.md](docs/walkthrough-script.md) (3 to 4 minute demo script and shot list)
- [docs/model-cards/](docs/model-cards/) and [docs/design-notes/](docs/design-notes/)
- [docs/definition-of-done.md](docs/definition-of-done.md)

## Local setup

1. Install dependencies: `npm install`.
2. Create `.env.local` with your scratch Supabase project values (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and optionally `VITE_VAPID_PUBLIC_KEY`).
3. Apply migrations to a scratch Supabase project in order from [supabase/manifest.json](supabase/manifest.json) (starting with `supabase/royal.sql`, excluding superseded `supabase/pass2.sql`).
4. Start the dev server: `npm run dev` (or visit `http://localhost:5173/#demo` with zero backend config).

## Verification commands

```bash
npm run apply:check
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
python3 -m pytest -q ml/tests
python3 ml/reports/check_regression.py
python3 -m ml.reports.build_report
```

## Roadmap status

All 10 stages (Stages 2.0 through 2.9, plus Stage 2.5.1 review hardening) are implemented on `stage-2-9-showcase`. Final licence selection, Vercel deployment, walkthrough recording, essay rewrite, and physical two-phone sign-off remain developer actions before tagging `v2.0.0`.
