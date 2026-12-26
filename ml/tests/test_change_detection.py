"""Tests for BOCPD change detection and parity JSON."""

from __future__ import annotations

import json
from pathlib import Path

from ml.models.change_detection.model import bocpd_detect


def test_change_detection_matches_parity_file() -> None:
    parity_path = (
        Path(__file__).resolve().parents[2] / "shared" / "parity" / "change_detection.json"
    )
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    for case in parity["cases"]:
        res = bocpd_detect(
            case["series"],
            metric_label="energy",
            hazard_lambda=parity["hazard_lambda"],
            cp_prob_threshold=parity["cp_prob_threshold"],
        )
        assert res.detected_indices == case["detected_indices"]
        assert res.statement == case["statement"]
        for got, exp in zip(res.cp_probabilities, case["cp_probabilities"], strict=True):
            assert abs(got - exp) <= parity["prob_tolerance"]
