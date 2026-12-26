# Model Card: Preference Ranking (`preference_ranking`)

## Intended use

Orders date, movie, and cafe options from past mutual choices so Compass and closed Accord decisions surface options the couple tends to choose, with an explicit uncertainty label between adjacent options.

## Data and consent

- Inputs: `choice_made` events from Compass and closed Accord sessions (`offered_ids`, `chosen_id`).
- Consent key: `preference_ranking`. **Both partners** must switch consent on before rankings are shown.
- Repair exclusion: never reads Repair data.

## Method

- Bradley-Terry model with Gaussian prior `theta ~ N(0, 1.5^2 I)` on item log-strengths (design choice).
- Each multi-way choice expands into pairwise wins: the chosen item beats every other offered item in the set.
- Fitted by Newton-Raphson MAP; pairwise ordering uncertainty uses the Laplace covariance `cov = H^-1`.
- Adjacent-pair label rule: displays `"clear lead"` only when `P(theta_i > theta_j) > 0.8`, otherwise `"too close to call"`.

## Parity (measured)

- Source: `shared/parity/preference_ranking.json`
- Score and std tolerance: `1e-6`
- Ordering probability tolerance: `1e-4`

## Evaluation (measured, `ml/results/preference_ranking.json`)

Evaluated across **60 couples x 5 seeds** on 6 options (30 held-out 3-option choices per couple). Higher held-out accuracy and Spearman rho are better.

| Observed choices | Model accuracy | Most-picked accuracy | Random accuracy | Model Spearman rho | Most-picked rho | Result vs most-picked | Result vs random |
| ---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| 5 | 0.5150 | 0.5067 | 0.3356 | 0.5879 | 0.5353 | Tied | Won |
| 10 | 0.5433 | 0.5089 | 0.3289 | 0.6276 | 0.5873 | Won | Won |
| 20 | 0.5589 | 0.5517 | 0.3283 | 0.7390 | 0.7333 | Tied | Won |
| 40 | 0.5800 | 0.5633 | 0.3206 | 0.8105 | 0.7977 | Won | Won |

## Where it lost and limits

- At 5 and 20 observed choices, Bradley-Terry tied with the simpler most-picked baseline (within the 0.01 tie tolerance). Small choice sets do not always give pairwise comparisons enough leverage over raw counts.
- Assumes stationary preferences and independence of irrelevant alternatives. Novel options never offered before sit at the prior mean (0.0) with wide uncertainty.
