# Model Card: Attunement Scheduling (`attunement_schedule`)

## Intended use

Schedules repeat Attunement quiz questions using a personal forgetting curve so recall stays near the chosen target retention (default `0.80`), accounting for 4-option lucky guesses (`0.25`) and slips (`0.05`). Shipped off by default (`experimental` pending retention-burden review).

## Data and consent

- Inputs: `attunement_guesses` for the guessing partner only (elapsed days and `correct` boolean).
- Consent key: `attunement_schedule` (guessing partner only).
- Repair exclusion: never reads Repair data.

## Method

- Forgetting curve: `P(recall | t, h) = 2^(-t / h)`, observed accuracy `0.25 + (1 - 0.05 - 0.25) * 2^(-t / h)`.
- Exact Bayesian grid posterior over 41 log-spaced half-lives from 1 to 180 days.
- Next interval: largest integer day `t` (1 to 180) with posterior expected recall `E[2^(-t / h)] >= target_retention`.

## Priors (design choice)

- **Default prior:** `log(h) ~ Normal(ln(10), 1.0^2)` days. Explicitly labelled as a **design choice** (no published relationship-quiz forgetting-curve table exists).
- **Slip rate:** `0.05` (design choice). **Lucky guess rate:** `0.25` (structural, 4-option multiple choice).

## Parity (measured)

- Source: `shared/parity/attunement_schedule.json`
- Mean/median half-life tolerance: `1e-6` days; exact integer match on `next_interval_days`.

## Evaluation (measured, `ml/results/attunement_schedule.json`)

Simulated across **100 couples x 5 seeds**, 12 items per couple, 90-day horizon, `target_retention = 0.80`.

| Scheduler | Mean recall on due | Reviews / item (90 d) | Recall / review | Result vs model (recall) | Result vs model (recall/review) |
| :--- | ---: | ---: | ---: | :--- | :--- |
| Model (`default_lognormal_10d`) | 0.8465 | 44.41 | 0.0191 | baseline | baseline |
| `fixed_v1` (1, 3, 7, 14, 30 d) | 0.6866 | 14.09 | 0.0487 | Won | **Lost** |
| `weekly` (7 d fixed) | 0.6272 | 13.00 | 0.0482 | Won | **Lost** |

### Prior sensitivity check

| Prior | Mean recall on due | Reviews / item (90 d) | Recall / review |
| :--- | ---: | ---: | ---: |
| `default_lognormal_10d` | 0.8465 | 44.41 | 0.0191 |
| `short_prior_5d` | 0.8829 | 60.18 | 0.0147 |
| `long_prior_20d` | 0.7875 | 30.29 | 0.0260 |
| `wide_flat_prior` | 0.8395 | 41.50 | 0.0202 |

## Where it lost and limits

- **Lost on recall per review against both `fixed_v1` and `weekly`:** Holding expected recall strictly above `0.80` under 25% lucky-guess noise made the scheduler ask each item roughly 44 times in 90 days (over 3x more often than `fixed_v1`), cutting recall per review from `0.0487` down to `0.0191`.
- **Sensitive to prior choice:** Shifting the prior mean from 5 d to 20 d moved 90-day review burden from `60.18` down to `30.29` (nearly 2x swing) while recall moved from `0.8829` to `0.7875`.
- Because of the high review burden at `target_retention = 0.80`, the scheduler stays off by default until the developer chooses whether to lower default target retention (for example to `0.70` or `0.65`) or keep it labelled experimental.
