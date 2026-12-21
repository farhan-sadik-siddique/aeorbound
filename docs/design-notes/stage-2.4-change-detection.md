# Design Note: Stage 2.4 Change Detection

## What problem this solves

A rolling average can drift slowly or trigger constantly during a noisy week. Bayesian Online Change-Point Detection (BOCPD) tracks how likely it is that recent ratings came from a new baseline rather than ordinary day-to-day variation.

## How the model works

1. **Run length (`r_t`):** At each new logged day, the model tracks the probability distribution over how many consecutive days have followed the current regime.
2. **Normal-Inverse-Gamma conjugate model:** For each candidate run length, four numbers summarize the mean and variance seen so far, yielding a heavy-tailed Student-t predictive density for the next day's score.
3. **Constant hazard (`H = 1 / lambda`):** At every day there is a fixed small prior probability of starting a new regime (`r_t = 0`). Both `hazard_lambda` and the alert threshold on short-run-length mass (`P(r_t <= 5)`) are tuned strictly on validation seeds and reported on held-out test seeds.
4. **Neutral description only:** When a sustained shift is flagged, the message states only the observed change (for example `"Your energy has averaged about 2.1 points lower over the last 12 days than before."`), with no diagnosis, mental-health labels, or advice.

## Limits

- Operates on logged pulse scores only (daily mood and energy); sparse multi-week gaps reduce context.
- Sudden single-day outliers can briefly raise short-run-length mass before settling down.
- Uses the signed-in user's own consent switch (`change_detection`).

## In my own words

*(Leave blank for the developer to fill in.)*
