# Aeorbound

Aeorbound is a private two-person web app built with React, TypeScript, and Supabase using Row Level Security and pgvector. It includes on-device Bayesian models for Insights and bilingual Bangla/English search without third-party AI APIs.

## Current status

Stages 2.0 through 2.5 are merged and live (6 of 10 planned stages, 60% of the roadmap), with Stage 2.5.1 review hardening on branch `fix/review-hardening-2-5`. Stages 2.6 through 2.9 are planned next: offline CRDT sync, media and hardening, and a public synthetic Demo Mode.

## Engineering problems solved

- **SQL-enforced blind reveals and Repair quarantine:** Simultaneous-reveal features (`daily_answers`, `weekly_reflections`, `monthly_reviews`, `accord_votes`, `attunement_answers`, and `repair_entries`) enforce reveal and post-reveal edit/delete locks inside Postgres RLS and `SECURITY DEFINER` RPCs rather than trusting client state. Repair tables are strictly excluded from events, backups, search, Realtime, and ML pipelines.
- **Bit-exact Python/TS PCG32 and NumPyro posterior parity:** All 6 on-device statistical models share a deterministic PCG32 PRNG across Python and TypeScript with golden parity fixtures (`shared/parity/*.json`), keeping browser inference consistent with the offline NumPyro/Python reference fits and reporting measured tolerances honestly.
- **Corpus-invariant local search with honest abstention:** Bilingual search handles Unicode NFC normalization, Bengali digits, ZWJ/ZWNJ matching keys, and `Intl.Segmenter` word tokenization in IndexedDB BM25 with an opt-in Web Worker embedding path. Extractive Ask the Archive uses relative content-term coverage with a smooth score floor (no corpus-size threshold cliff) and abstains with `"I could not find that in your archive"` when evidence is insufficient.

## Privacy and security boundaries

- **Blind reveals and letter time locks:** Enforced in SQL at the database layer, with post-reveal edit/delete locks hardened in `v2_5_1_hardening.sql`.
- **Sign-out device cleanup:** Manual sign-out and `SIGNED_OUT` auth events clear IndexedDB search documents, local tone scores, active ML workers, and ML opt-in flags via `Promise.allSettled`.
- **Repair quarantine:** Repair data is excluded from events, backups, search, Realtime, and ML.
- **Search table allowlist:** 42-table boundary with 10 tables allowlisted and 32 denylisted.
- **Opt-in modeling:** Per-person opt-in via `model_consent`, with zero third-party AI APIs.

## Model evaluation

Each model is checked against simple baselines using automated scripts, and the report records where baselines win or tie. The table below is generated automatically from `ml/results/*.json` by `ml/reports/build_report.py`.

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
| change_detection | Delay / FA / missed | 1.711 d / 0.1679 / 0.1689 | Won delay vs fixed rule; lost FA/100d and missed rate |
| search_retrieval (2.5) | Cross-lingual MRR (proxy) | 0.0021 | Keyword stays default pending real E5 phone bench; abstention acc 1.0000 |
| bangla_sentiment (2.5) | Smoke Bangla / Banglish F1 | 1.0000 / 0.1667 | Synthetic smoke fixture only; SentNoB Colab run pending |
<!-- RESULTS_TABLE_END -->

Documentation links:

- [docs/evaluation.md](docs/evaluation.md) (full tables and `Where it lost`)
- [docs/model-cards/](docs/model-cards/)
- [docs/design-notes/](docs/design-notes/)
- [docs/adr/0001-no-on-device-llm.md](docs/adr/0001-no-on-device-llm.md)

## Local setup

1. Install dependencies: `npm install`.
2. Create `.env.local` in the project root with your scratch Supabase project values:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Apply SQL bundles to your scratch Supabase project in order (each verified with `npm run apply:check`):
   - Base schema: `supabase/royal.sql`, then `supabase/v2_0_foundation.sql`
   - Additive bundles in `supabase/apply/`: `v2_0_scale_apply.sql`, `v2_1_apply.sql`, `v2_2_apply.sql`, `v2_3_apply.sql`, `v2_5_apply.sql`, `v2_5_1_apply.sql`
4. Start the local dev server: `npm run dev`.

## Local verification

```bash
npm run apply:check
npm run lint
npm run typecheck
npm test
npm run build
.venv/bin/ruff check ml
.venv/bin/python -m pytest -q ml/tests
.venv/bin/python -m ml.reports.build_report
```
