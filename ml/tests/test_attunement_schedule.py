"""Tests for attunement_schedule forgetting curve grid posterior."""

from __future__ import annotations

import json
from pathlib import Path

from ml.models.attunement_schedule.model import fit_half_life_posterior


def test_attunement_schedule_matches_parity_file() -> None:
    parity_path = (
        Path(__file__).resolve().parents[2] / "shared" / "parity" / "attunement_schedule.json"
    )
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    for case in parity["cases"]:
        obs = [(o["elapsed_days"], o["correct"]) for o in case["observations"]]
        res = fit_half_life_posterior(
            obs,
            target_retention=parity["target_retention"],
            guess_prob=parity["guess_prob"],
            slip_prob=parity["slip_prob"],
            grid=parity["grid_days"],
        )
        assert abs(res.posterior_mean_h - case["posterior_mean_h"]) <= parity["h_tolerance"]
        assert res.next_interval_days == case["next_interval_days"]
