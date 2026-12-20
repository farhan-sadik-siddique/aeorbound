# Design Note: Stage 2.4 Pattern Findings

## What problem this solves

When someone looks back over weeks of logs, it is easy to spot coincidences that vanish once you account for time order and multiple comparisons. Pre-registering a fixed list of 8 hypotheses in `shared/hypotheses.json` before running any code prevents fishing for accidental patterns.

## How the model works

1. **Fixed hypotheses:** Eight checks are defined in `shared/hypotheses.json` (`h1` to `h8`), covering mood/energy/battery links, weekend vs weekday energy (Sat/Sun vs Mon-Fri), cycle-day groups (days 1 to 7 vs 8 to 21, hidden when Irregular-Cycle Mode is on), both partners' same-day pulse, and Signals vs next-day mood.
2. **Time-aware permutation tests:** Ordinary random shuffling destroys day-to-day autocorrelation and overstates confidence. Instead we use 7-day block shuffling for paired series and circular shifts for periodic patterns (crucially including `h3_weekend_vs_weekday_energy`, where 7-day blocks would freeze every day onto the same weekday and collapse variance to zero).
3. **Bootstrap confidence intervals:** For each testable hypothesis, 2,000 resamples with replacement (using the shared PCG32 PRNG) estimate a 95% confidence interval on the standardised effect size (`r` or Cohen's `d`).
4. **Benjamini-Hochberg control (`q = 0.10`):** Adjusts p-values across all testable hypotheses so the expected share of false discoveries stays controlled.
5. **Plain non-causal states:** `"clear pattern"` (`p_adj <= 0.10` and `|effect| >= 0.20`), `"possible, not conclusive"` (`p_raw <= 0.10`), `"no pattern found"`, or `"not enough data"`. Every sentence uses phrasing like `"tends to go along with"`, never claiming cause.

## Limits

- Short series (30 to 60 days) have low statistical power for small effects (`d = 0.3`).
- `circular_shift` on a periodic 7-day weekday mask has only 7 distinct alignments, which bounds the smallest attainable raw p-value to `1/7` when using pure shifts over exact multiples of 7 days.
- Both partners must enable `pattern_findings` consent for `h6`, `h7`, and `h8`.

## In my own words

*(Leave blank for the developer to fill in.)*
