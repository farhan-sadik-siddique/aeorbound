# Model Card: Conversation and Card Picker (`card_picker`)

## Intended use

Orders conversation cards and daily prompts so the couple sees options that fit their context (deck, intensity, weekend timing, low-energy days, and time since last shown) while still exploring uncertain options. A user can always draw a random card instead.

## Data and consent

- Inputs: `card_drawn`, `recommendation_shown`, `recommendation_chosen`, `daily_question_answered`, and latest `pulse_logged` energy (1 to 10 scale).
- Consent key: `card_picker`. **Both partners** must switch consent on before the bandit runs. Otherwise the picker stays random.
- Repair exclusion: never reads Repair data.

## Method

- Bayesian logistic regression with Gaussian prior `w ~ N(0, 1.5^2 I)` (design choice).
- Posterior mode and covariance computed via Newton-Raphson Laplace approximation in TypeScript and Python (`ml/models/card_picker/model.py`, `src/features/insights/models/cardPicker.ts`).
- Random policy until 20 observations, then Thompson sampling using the shared PCG32 PRNG.
- `"Why this card?"` names at most two features, only when `|mean / sd| >= 1.5`.

## Parity (measured)

- Source: `shared/parity/card_picker.json`
- Laplace weights and covariance tolerance: `1e-6`
- Sampling check (2,000 draws): max mean abs diff `0.02078`, max cov abs diff `0.0259` (recorded tolerance `0.1`).

## Evaluation (measured, `ml/results/card_picker.json`)

Evaluated across **200 couples x 10 seeds** per regime and horizon (30, 90, 180 days). Lower cumulative regret is better; higher answer rate is better.

| Regime | Horizon | Model regret (p10..p90) | Random regret | Round-robin regret | Model answer rate | Result |
| :--- | ---: | :--- | :--- | :--- | :--- | :--- |
| nominal | 30 d | 6.58 (3.47..9.98) | 8.33 | 8.20 | 0.554 | Won vs both |
| nominal | 90 d | 10.83 (6.07..15.39) | 24.32 | 24.42 | 0.658 | Won vs both |
| nominal | 180 d | 14.45 (8.21..20.80) | 53.45 | 53.56 | 0.709 | Won vs both |
| prior_mismatch | 30 d | 8.45 (3.29..13.67) | 11.49 | 11.25 | 0.620 | Won vs both |
| prior_mismatch | 90 d | 10.43 (4.74..16.08) | 33.57 | 33.72 | 0.769 | Won vs both |
| prior_mismatch | 180 d | 12.23 (7.17..17.41) | 76.78 | 77.68 | 0.844 | Won vs both |

## Where it lost and limits

- During the first 20 warm-up observations, the model runs random selection by design and offers no regret gain over random.
- On 180-day synthetic horizons, this simulation assumes stationary couple preferences. Under sudden preference shifts, older observations dilute newer signals because there is no forgetting factor yet.
- Laplace approximation can under-represent skewness when data are strongly separable or sparse.
