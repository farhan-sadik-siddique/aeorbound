# Model Card: Pattern Findings (`pattern_findings`)

## Intended use

Tests a pre-registered, fixed set of 8 everyday relationship and rhythm hypotheses (`shared/hypotheses.json`) with time-order-preserving permutation tests, bootstrap confidence intervals, and Benjamini-Hochberg false discovery control. Never makes causal claims.

## Data and consent

- Inputs: `daily_pulse` (1 to 10 scale), cycle days (from `cycle_event_logged`), and `signal_sent`.
- Consent key: `pattern_findings`. Hypotheses `h1` to `h5` need the signed-in user's consent (`h4` and `h5` hidden when `irregular_cycle_mode` is on). Hypotheses `h6`, `h7`, and `h8` need **both partners'** consent.
- Repair exclusion: never reads Repair data.

## Method

- Pre-registration: committed separately in `shared/hypotheses.json` (`0f33986`) before any evaluation code existed.
- Permutation tests (1,000 resamples via shared PCG32 PRNG):
  - `block_7d` for paired day-to-day correlations and `h8` next-day mood (`h1`, `h2`, `h6`, `h7`, `h8`).
  - `circular_shift` for periodic comparisons (`h3` Sat/Sun vs Mon-Fri, `h4` and `h5` cycle days 1 to 7 vs 8 to 21).
- Bootstrap CIs: 2,000 resamples with replacement on `r` or Cohen's `d`.
- Multiple-testing control: Benjamini-Hochberg at `q = 0.10` across testable hypotheses only.
- States: `"clear pattern"` (`p_adj <= 0.10` and `|effect| >= 0.20`), `"possible, not conclusive"` (`p_raw <= 0.10`), `"no pattern found"`, or `"not enough data"`.
- Execution: Web Worker (`src/features/insights/worker/insightsWorker.ts`) with main-thread fallback for tests/small jobs.

## Parity (measured)

- Source: `shared/parity/pattern_findings.json`
- Exact shared PCG32 tolerance: `1e-9` on effect size, bootstrap CI bounds, raw p-value, and BH-adjusted q-value; exact string match on status and statement.

## Evaluation (measured, `ml/results/pattern_findings.json`)

- **Null-effects false-positive rate (80 trials across 4 seeds at `p <= 0.10`):**
  - `block_7d`: `0.0750`
  - `circular_shift`: `0.1250`
  - Baseline (`no claim`): `0.0000` (model **lost** on FPR by design, since testing can produce false positives).

- **Power grid (40 trials per cell, circular shift, `p_raw <= 0.10` and `d >= 0.20`):**

| Effect size | 30 days | 60 days | 120 days | 240 days |
| :--- | ---: | ---: | ---: | ---: |
| `d = 0.3` | 0.125 | 0.100 | 0.325 | 0.650 |
| `d = 0.5` | 0.300 | 0.450 | 0.575 | 0.925 |
| `d = 0.8` | 0.450 | 0.725 | 0.925 | 1.000 |

## Where it lost and limits

- **Lost on false-positive rate vs `no claim` baseline:** By definition, `no claim` has `0.000` FPR whereas `block_7d` showed `0.075` and `circular_shift` showed `0.125` at the `0.10` threshold.
- **Low power on small effects with short history:** At 30 to 60 days, power for `d = 0.3` is only `0.10` to `0.125`, so most subtle links stay `"no pattern found"` or `"possible, not conclusive"`.
- Does not establish causation or rule out unmeasured third variables (sleep, stress, travel).
