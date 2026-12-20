# Design Note: Stage 2.4 Cycle Forecast

## What problem this solves

With only a handful of logged periods (often 3 to 8 cycles), a plain average can swing wildly when a single log is skipped or arrives late, and a single point date suggests more certainty than the data supports. The cycle forecast outputs a median plus an 80% date range so uncertainty stays visible.

## How the model works

Each observed cycle length is modelled as coming from a Student-t distribution with two personal parameters: a typical length `mu` and a personal spread `sigma`.

1. **Prior (before seeing your data):** Both parameters start from published population statistics in Bull et al. (2019), *npj Digital Medicine* 2:83, Table 2 (`mu` centred at 29.3 days with SD 5.2 days; `log(sigma)` anchored at `ln(2.6)` days with a design-choice spread of 0.65).
2. **Heavy tails (`nu = 4`):** A design choice. Compared to a bell curve, a Student-t curve puts more weight in the tails, so one 56-day gap from a missed log pulls the estimated typical cycle much less than an ordinary mean would.
3. **Exact grid posterior (browser):** Rather than running MCMC on a phone, the browser evaluates Bayes' rule on a 61 by 40 grid of `(mu, log_sigma)` pairs, normalizes the weights so they sum to 1, and blends the Student-t predictive CDF across the grid to read the 10th, 50th, and 90th percentiles.
4. **Reference check (Python):** `NumPyro` runs NUTS MCMC on the exact same model and priors to confirm the grid approximation matches.

## Baselines and honesty checks

We compare the forecast against four baselines: last cycle, mean of the last 3 cycles, median of the last 5 cycles, and the fixed population mean (29.3 days). For fair interval comparison, each baseline forms an 80% interval from its own past absolute errors once it has at least 3 errors, or the population spread before that.

## Limits

- It uses start dates only; it does not use temperature, hormones, or symptoms.
- It can miss sudden changes or sustained irregular cycles (Irregular-Cycle Mode turns estimates off entirely).
- It is strictly an estimate: not contraception, fertility advice, or a diagnosis.

## In my own words

*(Leave blank for the developer to fill in.)*
