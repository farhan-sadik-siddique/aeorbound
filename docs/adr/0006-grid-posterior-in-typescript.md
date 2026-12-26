# ADR 0006: Deterministic 2D grid posterior in TypeScript for cycle forecasting

- Status: Accepted
- Date: 2026-12-26

## Context

Cycle forecasting benefits from a heavy-tailed Student-t likelihood with published population priors, yet running MCMC (such as NumPyro/JAX) inside a mobile browser is impractical.

## Decision

Fit the reference model offline with NumPyro (CPU) for verification, and run an exact deterministic 2D grid posterior over `(mu, log_sigma)` in pure TypeScript on-device. Validate both implementations against committed golden parity fixtures (`shared/parity/cycle_forecast.json`).

## Consequences

- Browser inference completes in milliseconds with zero runtime dependencies.
- Published literature priors are stored in `shared/priors/cycle_forecast.json`, never fit on simulator output.
- Measured agreement with NumPyro MCMC is enforced automatically in Vitest.
