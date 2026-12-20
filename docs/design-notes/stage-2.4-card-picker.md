# Design Note: Stage 2.4 Conversation and Card Picker

## What problem this solves

Early on, picking a conversation card at random helps discover what a couple actually enjoys without locking into one deck too fast. Over time, picking purely at random ignores clear patterns such as preferring lighter Comfort prompts on low-energy days.

## How the model works

1. **Features:** Each candidate card is represented with deck indicators (`Depth`, `Comfort`, `Play`), centred intensity, whether a tag matches, weekend timing, low-energy context (either partner at 4 or below on the 1 to 10 scale), and scaled days since last shown.
2. **Reward:** For cards, "Talk about this" counts as 1 and "Another" counts as 0. For daily questions, both partners answering within 24 hours counts as 1.
3. **Laplace Bayesian logistic regression:** A zero-mean Gaussian prior (`N(0, 1.5^2 I)`, design choice) keeps early weight estimates tame. Newton-Raphson finds the MAP weights and uses the inverse Hessian at the mode as the Gaussian covariance approximation.
4. **Thompson sampling:** After 20 random warm-up observations, the picker draws one weight vector from the approximate posterior and selects the card with the highest sampled engagement probability. Uncertain features still get explored automatically.
5. **Explanation:** "Why this card?" names at most two features, and only when the posterior mean is at least 1.5 posterior standard deviations away from zero.

## Limits

- With fewer than 20 observations, the picker stays random by design.
- If a couple's habits change suddenly, older observations dilute the signal because the model has no decay window yet.
- Both partners must switch consent on (`card_picker`).

## In my own words

*(Leave blank for the developer to fill in.)*
