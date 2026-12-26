# Design Note: Stage 2.4 Date and Movie Ranking

## What problem this solves

Counting how often an option was picked ignores *what it was up against*. An option chosen once against two favourites carries more evidence than an option chosen once against two unpopular alternatives.

## How the model works

1. **Pairwise expansion:** Each multi-way `choice_made` event (`offered_ids`, `chosen_id`) becomes a list of wins: the chosen option beat each other offered option in that round.
2. **Log-strengths (`theta`):** Every option has a hidden strength score with a Gaussian prior `N(0, 1.5^2)` (design choice) so rarely offered options shrink gently toward the middle instead of jumping to infinity.
3. **MAP fit and Laplace uncertainty:** Newton-Raphson finds the most likely log-strengths (re-centred around zero) and computes the covariance matrix `H^-1` from the Hessian at the peak.
4. **Honest lead labels:** Between any item and the item directly below it, we compute `P(theta_i > theta_j)` from the normal difference distribution. We show `"clear lead"` only when that probability exceeds `0.8`; otherwise we show `"too close to call"`.

## Limits

- With 5 to 20 choices, raw pick counts often tie Bradley-Terry on held-out accuracy.
- Does not model context (weekday vs weekend) or changing tastes over time.
- Both partners must switch consent on (`preference_ranking`).

## In my own words

*(Leave blank for the developer to fill in.)*
