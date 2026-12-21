# Model Card: Change Detection (`change_detection`)

## Intended use

Flags sustained shifts in a person's own daily mood or energy ratings (1 to 10 scale) using purely descriptive, neutral wording. Never diagnoses, labels mental health, or offers medical or relationship advice.

## Data and consent

- Inputs: signed-in user's own `daily_pulse.mood` and `daily_pulse.energy` series.
- Consent key: `change_detection` (owner only).
- Repair exclusion: never reads Repair data.

## Method

- Adams & MacKay (2007) Bayesian Online Change-Point Detection (BOCPD) with Normal-Inverse-Gamma conjugate updates (Student-t posterior predictive) and constant hazard rate `H = 1 / hazard_lambda`.
- Weakly informative prior (design choice): `mu0 = 5.5`, `kappa0 = 1.0`, `alpha0 = 2.0`, `beta0 = 2.5`.
- Alert rule: short-run-length probability mass `P(r_t <= 5) >= cp_prob_threshold` after a minimum 10-day warm-up, with a 14-day cooldown between alerts.
- Baseline: fixed rule comparing mean of the last 7 days against the prior 28 days (`> 1.5` SD apart).
- Tuning split: tuned strictly on validation seeds `(11, 12)` and reported strictly on held-out test seeds `(21, 22, 23, 24, 25)`.

## Tuned hyperparameters (validation seeds only)

- `hazard_lambda = 120.0`
- `cp_prob_threshold = 0.30`

## Parity (measured)

- Source: `shared/parity/change_detection.json`
- Probability tolerance: `1e-5`; exact match on `detected_indices` and neutral wording string.

## Evaluation (measured on held-out test seeds, `ml/results/change_detection.json`)

Test seeds `(21, 22, 23, 24, 25)`, 15 series per preset per seed (180 days; 40% dropped observations in `sparse_logging`).

| Scope | Model delay (d) | Baseline delay (d) | Model FA / 100 d | Baseline FA / 100 d | Model missed | Baseline missed |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Overall | 1.711 (won) | 4.145 | 0.1679 (lost) | 0.0608 | 0.1689 (lost) | 0.0178 |
| regular | n/a | n/a | 0.2074 | 0.0667 | 0.0000 | 0.0000 |
| habit_change | 1.754 | 4.108 | 0.1259 | 0.0444 | 0.0800 | 0.0133 |
| sparse_logging | 1.717 | 4.081 | 0.1107 | 0.0615 | 0.2000 | 0.0133 |
| high_variance | n/a | n/a | 0.2000 | 0.0593 | 0.0000 | 0.0000 |
| null_effects | n/a | n/a | 0.1852 | 0.0519 | 0.0000 | 0.0000 |
| prior_mismatch | 1.655 | 4.247 | 0.1556 | 0.0815 | 0.2267 | 0.0267 |

## Where it lost and limits

- **Lost on false alarms per 100 days (`0.1679` vs `0.0608`):** BOCPD triggered more false alarms than the 7d-vs-28d rule, especially on steady noisy series (`regular`, `high_variance`, `null_effects`).
- **Lost on missed rate (`0.1689` vs `0.0178`):** With the tuned `hazard_lambda = 120` and `0.30` threshold, BOCPD missed more gradual or sparse shifts (`0.2000` on `sparse_logging`, `0.2267` on `prior_mismatch`) than the baseline rule.
- **Where it won:** When a shift was detected, BOCPD reacted substantially faster (`1.711` days vs `4.145` days).
- Wording stays strictly neutral and descriptive; no diagnosis, label, or advice is shown.
- Recommended posture: label as experimental / keep switched off by default until tuned further or paired with user-selected sensitivity.
