"""Tests for shared Stage 2.4 PCG32 PRNG, metrics, and backtest harness."""

from __future__ import annotations

import json
from pathlib import Path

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


def test_pcg32_matches_golden_and_is_deterministic() -> None:
    golden_path = Path(__file__).resolve().parents[2] / "shared" / "parity" / "prng_golden.json"
    golden = json.loads(golden_path.read_text(encoding="utf-8"))
    for case in golden["cases"]:
        rng = PCG32(seed=case["seed"], seq=case["seq"])
        assert [rng.next_uint32() for _ in range(len(case["uint32"]))] == case["uint32"]
        assert [rng.next_float() for _ in range(len(case["floats"]))] == case["floats"]
        normals = [rng.next_normal() for _ in range(len(case["normals"]))]
        for a, b in zip(normals, case["normals"], strict=True):
            assert abs(a - b) <= golden["normal_tolerance"]
        assert rng.shuffle(list(range(12))) == case["shuffled_12"]


def test_metrics_and_compare() -> None:
    assert mae([1.0, 3.0, 5.0], [2.0, 3.0, 3.0]) == 1.0
    assert interval_coverage([1.0, 2.0, 3.0, 4.0], [0.5, 2.5, 2.0, 3.5], [1.5, 3.0, 3.5, 5.0]) == 0.75
    assert mean_interval_width([1.0, 2.0], [4.0, 6.0]) == 3.5
    assert crps_from_samples(5.0, [5.0, 5.0, 5.0]) == 0.0
    assert crps_from_samples(5.0, [3.0, 5.0, 7.0]) > 0.0
    assert cumulative_regret([1.0, 1.0, 0.5], [0.5, 1.0, 0.0]) == 1.0
    assert accuracy(["a", "b", "c"], ["a", "x", "c"]) == 2 / 3
    corr = spearman_rank_corr([1.0, 2.0, 3.0, 4.0], [10.0, 20.0, 30.0, 40.0])
    assert corr is not None and abs(corr - 1.0) < 1e-12
    assert spearman_rank_corr([1.0, 1.0], [2.0, 3.0]) is None
    assert compare_metric(1.0, 2.0, higher_is_better=False) == "won"
    assert compare_metric(2.0, 2.0, higher_is_better=False) == "tied"
    assert compare_metric(3.0, 2.0, higher_is_better=False) == "lost"


def test_rolling_origin_splits() -> None:
    splits = list(rolling_origin_splits([10, 20, 30, 40, 50], min_train=2, horizon=1))
    assert splits == [
        ([10, 20], [30]),
        ([10, 20, 30], [40]),
        ([10, 20, 30, 40], [50]),
    ]
