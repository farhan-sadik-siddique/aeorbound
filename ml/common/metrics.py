"""Shared evaluation metrics and honest win/tie/loss comparison helpers."""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from scipy.stats import spearmanr


def mae(y_true: Sequence[float], y_pred: Sequence[float]) -> float:
    if len(y_true) == 0 or len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must be non-empty and equal length")
    arr_true = np.asarray(y_true, dtype=float)
    arr_pred = np.asarray(y_pred, dtype=float)
    return float(np.mean(np.abs(arr_true - arr_pred)))


def interval_coverage(
    y_true: Sequence[float],
    lows: Sequence[float],
    highs: Sequence[float],
) -> float:
    if len(y_true) == 0 or not (len(y_true) == len(lows) == len(highs)):
        raise ValueError("Inputs must be non-empty and equal length")
    hits = sum(1 for y, lo, hi in zip(y_true, lows, highs, strict=True) if lo <= y <= hi)
    return hits / len(y_true)


def mean_interval_width(lows: Sequence[float], highs: Sequence[float]) -> float:
    if len(lows) == 0 or len(lows) != len(highs):
        raise ValueError("lows and highs must be non-empty and equal length")
    return float(np.mean(np.asarray(highs, dtype=float) - np.asarray(lows, dtype=float)))


def crps_from_samples(y_true: float, samples: Sequence[float]) -> float:
    """Exact empirical CRPS using sorted sample identity O(m log m)."""
    if len(samples) == 0:
        raise ValueError("samples must be non-empty")
    xs = np.sort(np.asarray(samples, dtype=float))
    m = xs.size
    term1 = float(np.mean(np.abs(xs - y_true)))
    # E|X - X'| = (2 / m^2) * sum_i x_i * (2*i - m - 1) for 1-indexed sorted x
    idx = np.arange(1, m + 1, dtype=float)
    term2 = float(np.sum(xs * (2.0 * idx - m - 1.0)) / (m * m))
    return max(0.0, term1 - term2)


def cumulative_regret(best_rewards: Sequence[float], chosen_rewards: Sequence[float]) -> float:
    if len(best_rewards) != len(chosen_rewards):
        raise ValueError("Reward sequences must have equal length")
    return float(sum(b - c for b, c in zip(best_rewards, chosen_rewards, strict=True)))


def accuracy(y_true: Sequence[object], y_pred: Sequence[object]) -> float:
    if len(y_true) == 0 or len(y_true) != len(y_pred):
        raise ValueError("y_true and y_pred must be non-empty and equal length")
    hits = sum(1 for a, b in zip(y_true, y_pred, strict=True) if a == b)
    return hits / len(y_true)


def spearman_rank_corr(a: Sequence[float], b: Sequence[float]) -> float | None:
    if len(a) < 2 or len(a) != len(b):
        return None
    if len(set(a)) < 2 or len(set(b)) < 2:
        return None
    res = spearmanr(a, b)
    val = float(res.statistic)
    return None if math.isnan(val) else val


def compare_metric(
    model_value: float,
    baseline_value: float,
    *,
    higher_is_better: bool,
    tie_tol: float = 1e-6,
) -> str:
    """Return 'won', 'tied', or 'lost' for model relative to baseline."""
    diff = model_value - baseline_value
    if abs(diff) <= tie_tol:
        return "tied"
    if higher_is_better:
        return "won" if diff > 0 else "lost"
    return "won" if diff < 0 else "lost"
