# Aeorbound

Aeorbound is a private two-person web app built with React, TypeScript, and Supabase using Row Level Security and pgvector. It includes on-device Bayesian models for Insights and bilingual Bangla/English search without third-party AI APIs.

## Current status

Stages 2.0 through 2.5 are merged and live (6 of 10 planned stages, 60% of the roadmap). Stages 2.6 through 2.9 are planned next: offline CRDT sync, media and hardening, and a public synthetic Demo Mode.

## What is built (Stages 2.0 to 2.5)

- **2.0 Foundation:** App foundation and the Nocturne theme.
- **2.1 Events and Simulator:** Events and simulator.
- **2.2 Together and Horizons:** Together and Horizons.
- **2.3 Story, Care Charts, and Repair:** Story, Care Charts, and Repair.
- **2.4 On-device Insights:** All 6 models (`cycle_forecast`, `card_picker`, `preference_ranking`, `attunement_schedule`, `pattern_findings`, and experimental `change_detection`).
- **2.5 Bangla and Search:** Bangla language support, BM25/pgvector search, and extractive Ask the Archive.

## Privacy and security boundaries

- **Blind reveals and letter time locks:** Enforced in SQL at the database layer.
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

## Local verification

The suite has 197 automated tests: 46 Vitest files (168 tests) and 29 pytest tests.

```bash
# Run frontend tests
npx vitest run

# Run Python/ML tests
.venv/bin/pytest

# Regenerate docs/evaluation.md and the README evaluation table
.venv/bin/python -m ml.reports.build_report
```
