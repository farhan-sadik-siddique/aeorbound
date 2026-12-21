"""Half-life forgetting curve grid posterior with 4-option lucky-guess and slip noise.

Recall model: P(correct | elapsed, h) = guess + (1 - slip - guess) * 2^(-elapsed / h)
with guess = 0.25 (4-option multiple choice) and slip = 0.05 (design choice).
The prior over half-life h (days) is explicitly a design choice and is evaluated
across multiple sensitivity priors in evaluate.py.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from scipy.special import logsumexp

DEFAULT_HALF_LIFE_GRID: tuple[float, ...] = tuple(
    round(float(v), 4) for v in np.geomspace(1.0, 180.0, 41)
)


@dataclass(frozen=True)
class AttunementScheduleResult:
    posterior_mean_h: float
    posterior_median_h: float
    next_interval_days: int
    target_retention: float
    prior_name: str
    posterior_probs: list[float]


def recall_probability(
    elapsed_days: float,
    half_life_days: float,
    *,
    guess_prob: float = 0.25,
    slip_prob: float = 0.05,
) -> float:
    base_recall = math.pow(2.0, -max(0.0, elapsed_days) / max(half_life_days, 1e-6))
    return guess_prob + (1.0 - slip_prob - guess_prob) * base_recall


def _build_log_prior(
    grid: Sequence[float],
    *,
    log_h_mean: float,
    log_h_sd: float,
) -> np.ndarray:
    log_h = np.log(np.asarray(grid, dtype=float))
    z = (log_h - log_h_mean) / log_h_sd
    lp = -0.5 * z * z
    return lp - float(logsumexp(lp))


def fit_half_life_posterior(
    observations: Sequence[tuple[float, bool]],
    *,
    target_retention: float = 0.8,
    max_interval_days: int = 180,
    guess_prob: float = 0.25,
    slip_prob: float = 0.05,
    prior_name: str = "default_lognormal_10d",
    log_h_mean: float = math.log(10.0),
    log_h_sd: float = 1.0,
    grid: Sequence[float] = DEFAULT_HALF_LIFE_GRID,
) -> AttunementScheduleResult:
    h_arr = np.asarray(grid, dtype=float)
    inv_h = 1.0 / np.maximum(h_arr, 1e-6)
    log_post = _build_log_prior(grid, log_h_mean=log_h_mean, log_h_sd=log_h_sd)

    if observations:
        scale = 1.0 - slip_prob - guess_prob
        for elapsed, correct in observations:
            base = np.exp(-max(0.0, elapsed) * math.log(2.0) * inv_h)
            probs = np.clip(guess_prob + scale * base, 1e-6, 1.0 - 1e-6)
            log_post = log_post + np.log(probs if correct else (1.0 - probs))

    log_post = log_post - float(logsumexp(log_post))
    weights = np.exp(log_post)

    mean_h = float(np.sum(weights * h_arr))
    cdf = np.cumsum(weights)
    med_idx = int(np.searchsorted(cdf, 0.5))
    med_h = float(h_arr[min(med_idx, len(h_arr) - 1)])

    # Solve posterior expected retention E[2^(-t/h)] >= target_retention via vectorized day scan.
    days = np.arange(1, max_interval_days + 1, dtype=float)[:, None]
    exp_recalls = np.exp(-(days * math.log(2.0)) * inv_h[None, :]) @ weights
    passing = np.nonzero(exp_recalls >= target_retention)[0]
    chosen_days = int(passing[-1] + 1) if passing.size > 0 else 1

    return AttunementScheduleResult(
        posterior_mean_h=mean_h,
        posterior_median_h=med_h,
        next_interval_days=chosen_days,
        target_retention=target_retention,
        prior_name=prior_name,
        posterior_probs=[float(w) for w in weights],
    )
