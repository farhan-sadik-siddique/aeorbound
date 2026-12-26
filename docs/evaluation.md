# Evaluation Report (Stages 2.4 and 2.5)

All evaluations run on simulated/synthetic couple data rather than live user data.
Generated automatically by `python -m ml.reports.build_report` from `ml/results/*.json`.
Do not edit numbers in this file by hand.

## 1. cycle_forecast

Synthetic setup: 12 couples per preset x 2 seeds (1, 2) x 6 presets, 365 days, n = 1389 rolling-origin forecasts.

### Overall vs baselines

| Comparison | Metric | Model | Baseline | Outcome |
| --- | --- | --- | --- | --- |
| overall | MAE (days) | 4.3624 | - | - |
| overall | 80% coverage | 0.8200 | - | - |
| overall | Mean 80% width (days) | 10.6165 | - | - |
| overall | CRPS | 3.5149 | - | - |
| vs last_cycle | MAE (days) | 4.3624 | 5.9467 | won |
| vs last_cycle | 80% interval coverage (target 0.80) | 0.8200 | 0.7415 | won |
| vs mean_last_3 | MAE (days) | 4.3624 | 5.2761 | won |
| vs mean_last_3 | 80% interval coverage (target 0.80) | 0.8200 | 0.7387 | won |
| vs median_last_5 | MAE (days) | 4.3624 | 4.5947 | won |
| vs median_last_5 | 80% interval coverage (target 0.80) | 0.8200 | 0.7660 | tied |
| vs population_mean | MAE (days) | 4.3624 | 4.8765 | won |
| vs population_mean | 80% interval coverage (target 0.80) | 0.8200 | 0.7696 | tied |

### Calibration by observed cycle count

| Observed cycles (k) | n | MAE | 80% coverage | Mean width | CRPS |
| --- | --- | --- | --- | --- | --- |
| 1 | 144 | 5.5006 | 0.8125 | 12.7039 | 4.3955 |
| 2 | 144 | 4.4638 | 0.8264 | 12.0506 | 3.4749 |
| 3 | 144 | 5.0381 | 0.8194 | 11.6936 | 4.0688 |
| 4 | 144 | 5.7696 | 0.7778 | 11.6169 | 4.5566 |
| 5 | 143 | 3.7335 | 0.8671 | 11.8477 | 2.9548 |
| 6+ | 670 | 3.7825 | 0.8194 | 9.1504 | 3.1109 |

### By preset

| Preset | n | Model MAE | Model cov80 | Model width | vs population_mean MAE | vs population_mean cov80 |
| --- | --- | --- | --- | --- | --- | --- |
| regular | 251 | 2.8554 | 0.8845 | 7.6752 | 3.0681 (won) | 0.8327 (lost) |
| high_variance | 223 | 7.1519 | 0.7130 | 15.4336 | 7.1188 (tied) | 0.7354 (lost) |
| sparse_logging | 257 | 2.8181 | 0.8521 | 8.7282 | 2.8541 (tied) | 0.8171 (lost) |
| habit_change | 249 | 2.8400 | 0.8675 | 7.6041 | 3.0092 (won) | 0.8072 (lost) |
| null_effects | 257 | 2.4070 | 0.9066 | 7.9948 | 2.5335 (won) | 0.8210 (lost) |
| prior_mismatch | 152 | 11.1695 | 0.5921 | 20.9670 | 15.0132 (won) | 0.4868 (won) |

## 2. card_picker

Synthetic setup: 200 couples x 10 seeds (seeds 1..10), warmup = 20 observations, prior SD = 1.5.

| Regime | Days | Model regret (p10-p90) | Answer rate | random regret (outcome) | round_robin regret (outcome) |
| --- | --- | --- | --- | --- | --- |
| nominal | 30 | 6.58 (3.47-9.98) | 0.5543 | 8.33 (won) | 8.20 (won) |
| nominal | 90 | 10.83 (6.07-15.39) | 0.6577 | 24.32 (won) | 24.42 (won) |
| nominal | 180 | 14.45 (8.21-20.80) | 0.7092 | 53.45 (won) | 53.56 (won) |
| prior_mismatch | 30 | 8.45 (3.29-13.67) | 0.6202 | 11.49 (won) | 11.25 (won) |
| prior_mismatch | 90 | 10.43 (4.74-16.08) | 0.7690 | 33.57 (won) | 33.72 (won) |
| prior_mismatch | 180 | 12.23 (7.17-17.41) | 0.8437 | 76.78 (won) | 77.68 (won) |

## 3. preference_ranking

Synthetic setup: 60 couples x 5 seeds, prior SD = 1.5.

| Choices | Model acc | Spearman rho | most_picked acc (outcome) | random acc (outcome) |
| --- | --- | --- | --- | --- |
| 5 | 0.5150 | 0.5879 | 0.5067 (tied) | 0.3356 (won) |
| 10 | 0.5433 | 0.6276 | 0.5089 (won) | 0.3289 (won) |
| 20 | 0.5589 | 0.7390 | 0.5517 (tied) | 0.3283 (won) |
| 40 | 0.5800 | 0.8105 | 0.5633 (won) | 0.3206 (won) |

## 4. attunement_schedule

Synthetic setup: 100 couples x 5 seeds, horizon = 90 days, target retention = 0.8.
Prior note: Design choice: log-normal centered at 10 days (SD 1.0 in log space) with sensitivity check.

| Policy | Mean recall on due | Reviews/item (90d) | Recall/review | Recall outcome | Recall/review outcome |
| --- | --- | --- | --- | --- | --- |
| attunement_schedule | 0.8465 | 44.41 | 0.0191 | - | - |
| fixed_v1 | 0.6866 | 14.09 | 0.0487 | won | lost |
| weekly | 0.6272 | 13.00 | 0.0482 | won | lost |

### Prior sensitivity check (design choice)

| Prior | Mean recall on due | Reviews/item (90d) | Recall/review |
| --- | --- | --- | --- |
| default_lognormal_10d | 0.8465 | 44.41 | 0.0191 |
| short_prior_5d | 0.8829 | 60.18 | 0.0147 |
| long_prior_20d | 0.7875 | 30.29 | 0.0260 |
| wide_flat_prior | 0.8395 | 41.50 | 0.0202 |

## 5. pattern_findings

Synthetic setup: 80 null trials, 40 trials per power cell, seeds = [1, 2, 3, 4], BH FDR q = 0.1.

### Null effects (false-positive rate at q = 0.10)

| Method | FPR | Baseline (no_claim) | Outcome |
| --- | --- | --- | --- |
| block_7d | 0.0750 | 0.0000 | lost |
| circular_shift | 0.1250 | 0.0000 | lost |

### Statistical power (planted effect d across sample lengths)

| Effect size | 30 d | 60 d | 120 d | 240 d |
| --- | --- | --- | --- | --- |
| d_0.3 | 0.125 | 0.100 | 0.325 | 0.650 |
| d_0.5 | 0.300 | 0.450 | 0.575 | 0.925 |
| d_0.8 | 0.450 | 0.725 | 0.925 | 1.000 |

Power vs no_claim baseline at d = 0.8, 120 days: won.

## 6. change_detection (experimental)

Validation seeds: [11, 12] (selected hazard_lambda = 120.0, cp_prob_threshold = 0.3).
Held-out test seeds: [21, 22, 23, 24, 25] (15 series per preset per seed).

### Overall held-out test metrics

| Metric | BOCPD | Fixed rule (7d vs 28d > 1.5 SD) | Outcome |
| --- | --- | --- | --- |
| Mean delay (days) | 1.711 | 4.145 | won |
| False alarms per 100d | 0.1679 | 0.0608 | lost |
| Missed rate | 0.1689 | 0.0178 | lost |

### By preset (held-out test seeds)

| Preset | BOCPD delay | Rule delay | BOCPD FA/100d | Rule FA/100d | BOCPD missed | Rule missed |
| --- | --- | --- | --- | --- | --- | --- |
| regular | n/a | n/a | 0.2074 | 0.0667 | 0.0000 | 0.0000 |
| habit_change | 1.754 | 4.108 | 0.1259 | 0.0444 | 0.0800 | 0.0133 |
| sparse_logging | 1.717 | 4.081 | 0.1107 | 0.0615 | 0.2000 | 0.0133 |
| high_variance | n/a | n/a | 0.2000 | 0.0593 | 0.0000 | 0.0000 |
| null_effects | n/a | n/a | 0.1852 | 0.0519 | 0.0000 | 0.0000 |
| prior_mismatch | 1.655 | 4.247 | 0.1556 | 0.0815 | 0.2267 | 0.0267 |

## 7. Stage 2.5 retrieval benchmark (synthetic, cross-lingual: Experimental / not production-ready)

Cross-lingual search (`0.0021` MRR on the CPU proxy) is **Experimental / not production-ready**. Keyword BM25 remains the default.

Corpus: 240 entries (80 EN, 80 BN, 80 Banglish), 90 lexical queries, 36 non-lexical cross-lingual paraphrase queries, 20 unanswerable queries.

Backend note: char_tfidf_proxy is a lightweight CPU character n-gram baseline that cannot measure multilingual-e5-small cross-lingual quality. Real multilingual-e5-small numbers require running ml/search_bench/bench_e5.py in Colab (and #diagnostics on both phones before changing the app default away from keyword).

| Suite | Model | EN R@5 / MRR | BN R@5 / MRR | Banglish R@5 / MRR | Overall R@5 / MRR |
| --- | --- | --- | --- | --- | --- |
| Lexical (90) | bm25 | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 |
| Lexical (90) | char_tfidf_proxy | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 |
| Lexical (90) | hybrid_rrf_proxy | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 |
| Noisy lexical (30) | bm25 | 0.1000 / 0.1000 | 0.6000 / 0.5250 | 0.4000 / 0.3500 | 0.3667 / 0.3250 |
| Noisy lexical (30) | char_tfidf_proxy | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 | 1.0000 / 1.0000 |
| Noisy lexical (30) | hybrid_rrf_proxy | 1.0000 / 1.0000 | 1.0000 / 0.7500 | 1.0000 / 1.0000 | 1.0000 / 0.9167 |
| Cross-lingual paraphrase (36) | bm25 | 0.0000 / 0.0000 | 0.0000 / 0.0000 | 0.0000 / 0.0000 | 0.0000 / 0.0000 |
| Cross-lingual paraphrase (36) | char_tfidf_proxy | 0.0000 / 0.0094 | 0.0000 / 0.0000 | 0.0000 / 0.0045 | 0.0000 / 0.0046 |
| Cross-lingual paraphrase (36) | hybrid_rrf_proxy | 0.0000 / 0.0064 | 0.0000 / 0.0000 | 0.0000 / 0.0000 | 0.0000 / 0.0021 |

Abstention test accuracy: bm25 `1.0000` (thr `9.3289`), char_tfidf_proxy `0.9726` (thr `0.350853`), hybrid_rrf_proxy `1.0000` (thr `0.331945`).

App default mode: **`keyword`** (App keeps keyword search as default until real multilingual-e5-small beats BM25 on at least 2 languages AND phone #diagnostics checks pass.)

## 8. Stage 2.5 Bangla and Banglish sentiment baselines (Experimental / synthetic only)

Banglish sentiment (`0.17` macro-F1 / `0.1667`) is **Experimental / failed baseline**. The Bangla `1.0` F1 score comes from a small synthetic test set (24 train / 9 test rows), not a real-world benchmark.

Synthetic invented smoke-check fixture ONLY (zero SentNoB rows). Run ml/notebooks/bangla_sentiment_colab.ipynb for real SentNoB + csebuetnlp/banglabert_small fine-tuning and int8 ONNX quantization results.

| Model / Eval set | Accuracy | Macro-F1 | Note |
| --- | --- | --- | --- |
| Majority class | 0.3333 | 0.1667 | Small synthetic fixture (24 train / 9 test) |
| TF-IDF char + LogReg (Bangla) | 1.0000 | 1.0000 | Small synthetic test set, not a real-world benchmark (95% CI [0.6667, 1.0]) |
| TF-IDF char + LogReg (synthetic phonetic_simple) | 0.3333 | 0.1667 | Experimental / failed baseline (drop vs Bangla: -0.8333) |
| TF-IDF char + LogReg (synthetic avro_like) | 0.3333 | 0.1667 | Experimental / failed baseline (drop vs Bangla: -0.8333) |
| TF-IDF char + LogReg (synthetic casual_chat) | 0.3333 | 0.1667 | Experimental / failed baseline (drop vs Bangla: -0.8333) |

## Where it lost

Every loss and tie recorded directly from `ml/results/*.json`:

- **attunement_schedule (recall per review):** Lost to both baselines at default target retention 0.80. Recall per review was 0.0191 (44.41 reviews/item) versus `fixed_v1` at 0.0487 (14.09 reviews/item) and `weekly` at 0.0482 (13.00 reviews/item). It won on raw recall on due items (`0.8465` vs `0.6866` and `0.6272`). The UI exposes target retention options (0.70 to 0.85) so users can trade recall against review frequency.
- **change_detection (false alarms and missed shifts):** On held-out test seeds, BOCPD won on detection delay (1.711 d vs 4.145 d) but lost on false alarms per 100 days (0.1679 vs 0.0608) and missed rate (0.1689 vs 0.0178). On `sparse_logging`, missed rate was 0.2000 vs 0.0133. Kept explicitly labelled Experimental.
- **pattern_findings (null false-positive rate):** Any hypothesis test loses on false-positive rate against a `no_claim` baseline (0.0000). Measured FPR at q = 0.10 was 0.0750 for `block_7d` and 0.1250 for `circular_shift`.
- **cycle_forecast (calibration closeness and over/under-coverage):** Overall 80% coverage closeness tied `median_last_5` and `population_mean`. On `regular` it over-covered (0.8845) and on `null_effects` it over-covered (0.9066), losing closeness to baselines on those presets. On `prior_mismatch` it under-covered at 0.5921 (though still above all baselines). MAE tied `population_mean` on `high_variance` and `sparse_logging`.
- **preference_ranking (ties at small sample sizes):** Tied `most_picked` held-out accuracy at 5 choices (0.5150 vs 0.5067) and at 20 choices (0.5589 vs 0.5517).
- **Stage 2.5 cross-lingual retrieval (Experimental / not production-ready):** On the 36 non-lexical cross-lingual paraphrase queries, BM25 scored R@5 `0.0000` / MRR `0.0000` and `hybrid_rrf_proxy` scored R@5 `0.0000` / MRR `0.0021` (beating BM25 on only 1 language, `en`). App keeps `keyword` as default until real `multilingual-e5-small` beats BM25 on at least 2 languages and `#diagnostics` passes on both phones.
- **Stage 2.5 Bangla and Banglish sentiment (Experimental / failed baseline on Banglish):** A TF-IDF char n-gram baseline trained on Bengali script dropped by `-0.8333` macro-F1 on synthetic romanized Banglish (`0.1667`, approximately `0.17` F1). The Bangla `1.0` F1 score comes from a small synthetic test set (24 train / 9 test rows), not a real-world benchmark. Real SentNoB + `csebuetnlp/banglabert_small` Colab evaluation is pending.

## Reproducing

```bash
python -m ml.search_bench.evaluate
python -m ml.sentiment.baseline
python -m ml.reports.build_report
python -m ml.reports.smoke_eval
```
