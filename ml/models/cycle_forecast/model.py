"""Student-t cycle forecast: grid posterior and NumPyro MCMC reference."""

from __future__ import annotations

import json
import math
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
from scipy.special import gammaln, logsumexp
from scipy.stats import t as student_t


@dataclass(frozen=True)
class CycleForecastResult:
    observed_cycles: int
    median_days: float
    low_80_days: float
    high_80_days: float
    posterior_mean_mu: float
    posterior_mean_sigma: float
    predictive_samples: list[float]


def load_cycle_priors(path: Path | None = None) -> dict[str, Any]:
    target = path or (Path(__file__).resolve().parents[3] / "shared" / "priors" / "cycle_forecast.json")
    return json.loads(target.read_text(encoding="utf-8"))


def _student_t_logpdf(x: np.ndarray, mu: np.ndarray, sigma: np.ndarray, nu: float) -> np.ndarray:
    z = (x - mu) / sigma
    const = gammaln(0.5 * (nu + 1.0)) - gammaln(0.5 * nu) - 0.5 * math.log(nu * math.pi)
    return const - np.log(sigma) - 0.5 * (nu + 1.0) * np.log1p((z * z) / nu)


def _normal_logpdf(x: np.ndarray, mean: float, sd: float) -> np.ndarray:
    z = (x - mean) / sd
    return -0.5 * math.log(2.0 * math.pi) - math.log(sd) - 0.5 * z * z


def fit_grid_posterior(
    lengths: Sequence[float],
    priors_config: dict[str, Any] | None = None,
) -> CycleForecastResult:
    """Exact 2D grid posterior over (mu, log_sigma) with Student-t likelihood.

    Matches src/features/insights/models/cycleForecast.ts to floating-point precision.
    """
    cfg = priors_config or load_cycle_priors()
    p = cfg["priors"]
    g = cfg["grid"]
    f = cfg["forecast"]

    mu_grid = np.linspace(float(g["mu_min"]), float(g["mu_max"]), int(g["mu_steps"]))
    ls_grid = np.linspace(float(g["log_sigma_min"]), float(g["log_sigma_max"]), int(g["log_sigma_steps"]))
    sigma_grid = np.exp(ls_grid)
    nu = float(p["student_t_df"])

    log_prior_mu = _normal_logpdf(mu_grid, float(p["mu_mean"]), float(p["mu_sd"]))
    log_prior_ls = _normal_logpdf(ls_grid, float(p["log_sigma_mean"]), float(p["log_sigma_sd"]))
    log_post = log_prior_mu[:, None] + log_prior_ls[None, :]

    obs = np.asarray(lengths, dtype=float)
    for y in obs:
        log_post = log_post + _student_t_logpdf(y, mu_grid[:, None], sigma_grid[None, :], nu)

    log_post = log_post - float(logsumexp(log_post))
    weights = np.exp(log_post)

    post_mean_mu = float(np.sum(weights * mu_grid[:, None]))
    post_mean_sigma = float(np.sum(weights * sigma_grid[None, :]))

    # Predictive CDF on a fine 0.25-day grid for deterministic quantiles without sampling noise.
    y_grid = np.linspace(float(f["min_day"]), float(f["max_day"]), 225)
    flat_w = weights.ravel()
    flat_mu = np.repeat(mu_grid, ls_grid.size)
    flat_sig = np.tile(sigma_grid, mu_grid.size)
    keep = flat_w > 1e-10
    flat_w = flat_w[keep] / float(np.sum(flat_w[keep]))
    flat_mu = flat_mu[keep]
    flat_sig = flat_sig[keep]

    z = (y_grid[:, None] - flat_mu[None, :]) / flat_sig[None, :]
    pred_cdf = np.sum(student_t.cdf(z, df=nu) * flat_w[None, :], axis=1)

    alpha = (1.0 - float(f["interval_mass"])) / 2.0
    low_q = float(np.interp(alpha, pred_cdf, y_grid))
    med_q = float(np.interp(0.5, pred_cdf, y_grid))
    high_q = float(np.interp(1.0 - alpha, pred_cdf, y_grid))

    # Fixed 101 quantile points serve as deterministic samples for CRPS scoring.
    probs = np.linspace(0.005, 0.995, 101)
    q_samples = [float(np.interp(pr, pred_cdf, y_grid)) for pr in probs]

    return CycleForecastResult(
        observed_cycles=len(lengths),
        median_days=med_q,
        low_80_days=low_q,
        high_80_days=high_q,
        posterior_mean_mu=post_mean_mu,
        posterior_mean_sigma=post_mean_sigma,
        predictive_samples=q_samples,
    )


def fit_numpyro_reference(
    lengths: Sequence[float],
    priors_config: dict[str, Any] | None = None,
    *,
    seed: int = 0,
    num_warmup: int = 600,
    num_samples: int = 1200,
) -> CycleForecastResult:
    """Reference MCMC fit using NumPyro NUTS (CPU JAX)."""
    import jax
    import jax.numpy as jnp
    import numpyro
    import numpyro.distributions as dist
    from numpyro.infer import MCMC, NUTS

    cfg = priors_config or load_cycle_priors()
    p = cfg["priors"]
    obs = jnp.asarray(lengths, dtype=jnp.float32)

    def model(y: Any) -> None:
        mu = numpyro.sample("mu", dist.Normal(float(p["mu_mean"]), float(p["mu_sd"])))
        log_sigma = numpyro.sample(
            "log_sigma",
            dist.Normal(float(p["log_sigma_mean"]), float(p["log_sigma_sd"])),
        )
        sigma = jnp.exp(log_sigma)
        nu = float(p["student_t_df"])
        if y.size > 0:
            numpyro.sample("obs", dist.StudentT(df=nu, loc=mu, scale=sigma), obs=y)
        numpyro.sample("y_next", dist.StudentT(df=nu, loc=mu, scale=sigma))

    mcmc = MCMC(
        NUTS(model),
        num_warmup=num_warmup,
        num_samples=num_samples,
        num_chains=1,
        progress_bar=False,
    )
    mcmc.run(jax.random.PRNGKey(seed), y=obs)
    samples = mcmc.get_samples()
    mu_s = np.asarray(samples["mu"], dtype=float)
    sigma_s = np.exp(np.asarray(samples["log_sigma"], dtype=float))
    y_next = np.clip(
        np.asarray(samples["y_next"], dtype=float),
        float(cfg["forecast"]["min_day"]),
        float(cfg["forecast"]["max_day"]),
    )

    alpha = (1.0 - float(cfg["forecast"]["interval_mass"])) / 2.0
    low_q, med_q, high_q = np.quantile(y_next, [alpha, 0.5, 1.0 - alpha])
    return CycleForecastResult(
        observed_cycles=len(lengths),
        median_days=float(med_q),
        low_80_days=float(low_q),
        high_80_days=float(high_q),
        posterior_mean_mu=float(np.mean(mu_s)),
        posterior_mean_sigma=float(np.mean(sigma_s)),
        predictive_samples=[float(x) for x in y_next[:200]],
    )
