# Model Card: Cycle Forecast (`cycle_forecast`)

## Intended use

Provides an estimated median cycle length and an 80% next-start date range from logged period start dates so uncertainty stays visible. Never used for contraception, fertility advice, or diagnosis.

## Data and consent

- Inputs: `cycle_event_logged` start dates for the signed-in user only (10 to 90 day intervals in evaluation).
- Consent key: `cycle_forecast` (owner only).
- Irregular-Cycle Mode: suppresses estimated calendar windows entirely.
- Repair exclusion: never reads Repair data.

## Method

- Likelihood: `y_i ~ StudentT(df = 4, loc = mu, scale = sigma)`. Heavy tails (`nu = 4`) are a design choice to resist occasional missed logs.
- Browser inference: exact 61 x 40 2D grid posterior over `(mu, log_sigma)` reading priors from `shared/priors/cycle_forecast.json` (`src/features/insights/models/cycleForecast.ts`).
- Reference inference: `NumPyro` NUTS MCMC in `ml/models/cycle_forecast/model.py`.

## Priors and published sources

- **Source:** Bull, J. R., Rowland, S. P., Scherwitzl, E. B., Scherwitzl, R., Danielsson, K. G., & Harper, J. (2019). *Real-world menstrual cycle characteristics of more than 600,000 menstrual cycles.* `npj Digital Medicine`, 2, 83. `doi:10.1038/s41746-019-0152-7` (`PMC6710244`).
- **Table:** Table 2 ("All cycles" row: n = 124,646 users, 612,613 cycles).
  - `mu_mean = 29.3` days (reported mean cycle length).
  - `mu_sd = 5.2` days (reported total cycle length SD, used conservatively).
  - `log_sigma_mean = 0.9555` (`ln(2.6)`, anchored to reported mean per-user cycle length variation of 2.6 days; SD 2.5 days).
- **Design choices:** `log_sigma_sd = 0.65` and `student_t_df = 4.0`. Not fitted on simulator output.

## Parity (measured)

- Source: `shared/parity/cycle_forecast.json`
- TypeScript grid vs Python grid tolerance: `0.05` days (median, low, high, posterior mean mu/sigma).
- Grid vs NumPyro MCMC (6 cases, 1,000 samples): max median abs diff `0.5608` days, max interval width diff `1.2645` days (recorded tolerance `1.5` days).

## Evaluation (measured, `ml/results/cycle_forecast.json`)

Rolling-origin backtest across **12 couples x 2 seeds x 6 presets** (365 days, `n = 1,389` forecasts).

| Scope | Model MAE | Model cov80 | Model width | Model CRPS | Last cycle MAE | Mean-3 MAE | Median-5 MAE | Pop-mean MAE |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Overall | 4.36 | 0.820 | 10.62 | 3.51 | 5.95 (won) | 5.28 (won) | 4.59 (won) | 4.88 (won) |
| regular | 2.86 | 0.885 | 7.68 | 2.46 | 4.00 | 3.87 | 3.08 | 3.07 |
| high_variance | 7.15 | 0.713 | 15.43 | 5.64 | 9.79 | 8.72 | 7.74 | 7.12 (tied) |
| sparse_logging | 2.82 | 0.852 | 8.73 | 2.23 | 3.97 | 3.41 | 2.95 | 2.85 (tied) |
| habit_change | 2.84 | 0.868 | 7.60 | 2.41 | 4.23 | 3.57 | 3.02 | 3.01 |
| null_effects | 2.41 | 0.907 | 7.99 | 2.01 | 3.48 | 3.31 | 2.48 | 2.53 |
| prior_mismatch | 11.17 | 0.592 | 20.97 | 8.66 | 13.85 | 11.82 | 11.42 | 15.01 |

By observed cycle count: `k=1` cov `0.813` (width `12.70`), `k=2` cov `0.826` (`12.05`), `k=3` cov `0.819` (`11.69`), `k=4` cov `0.778` (`11.62`), `k=5` cov `0.867` (`11.85`), `k>=6` cov `0.819` (`9.15`). Minimum threshold stays `3` cycles.

## Where it lost and limits

- **Over-coverage on very steady cycles:** Because the Student-t prior is conservative, 80% coverage reached `0.885` on `regular` and `0.907` on `null_effects`, so empirical-error baselines landed closer to exact `0.80` coverage on those presets.
- **Under-coverage under `prior_mismatch`:** Coverage dropped to `0.592` when true means shifted to 35 to 42 days with wide variance (still higher than every baseline, `0.487` to `0.572`).
- **Ties on MAE:** Tied with `population_mean` on `high_variance` (`7.15` vs `7.12`) and `sparse_logging` (`2.82` vs `2.85`).
- Does not model hormonal signals, temperature, or sudden permanent shifts.
- Required UI wording: `"Next period expected between X and Y (80% range)"`, `"Based on N cycles"`, and `"This is an estimate. It is not contraception, fertility advice or a diagnosis."`
