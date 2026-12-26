"""Tests for cycle_forecast grid posterior and parity JSON."""

from __future__ import annotations

import json
from pathlib import Path

from ml.models.cycle_forecast.model import fit_grid_posterior, load_cycle_priors


def test_cycle_forecast_matches_parity_file() -> None:
    priors = load_cycle_priors()
    parity_path = Path(__file__).resolve().parents[2] / "shared" / "parity" / "cycle_forecast.json"
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    for case in parity["cases"]:
        res = fit_grid_posterior(case["lengths"], priors)
        assert abs(res.median_days - case["grid"]["median_days"]) <= 1e-6
        assert abs(res.low_80_days - case["grid"]["low_80_days"]) <= 1e-6
        assert abs(res.high_80_days - case["grid"]["high_80_days"]) <= 1e-6


def test_cycle_forecast_resists_single_skipped_log_outlier() -> None:
    priors = load_cycle_priors()
    clean = fit_grid_posterior([28, 29, 28, 29], priors)
    with_gap = fit_grid_posterior([28, 29, 57, 28, 29], priors)
    # Heavy-tailed Student-t (nu=4) shifts median far less than a Gaussian mean would (+5.6 days).
    assert abs(with_gap.median_days - clean.median_days) < 2.5
