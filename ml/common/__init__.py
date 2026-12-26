"""Shared statistical helpers, metrics, backtesting, and PCG32 PRNG for Stage 2.4."""

from ml.common.backtest import rolling_origin_splits
from ml.common.metrics import (
    accuracy,
    compare_metric,
    crps_from_samples,
    cumulative_regret,
    interval_coverage,
    mae,
    mean_interval_width,
    spearman_rank_corr,
)
from ml.common.prng import PCG32
from ml.common.results import write_evaluation_result

__all__ = [
    "PCG32",
    "accuracy",
    "compare_metric",
    "crps_from_samples",
    "cumulative_regret",
    "interval_coverage",
    "mae",
    "mean_interval_width",
    "rolling_origin_splits",
    "spearman_rank_corr",
    "write_evaluation_result",
]
