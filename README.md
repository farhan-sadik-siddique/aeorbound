# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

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
