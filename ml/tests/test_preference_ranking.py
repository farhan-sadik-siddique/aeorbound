"""Tests for preference_ranking Bradley-Terry model."""

from __future__ import annotations

import json
from pathlib import Path

from ml.models.preference_ranking.model import fit_bradley_terry


def test_preference_ranking_matches_parity_file() -> None:
    parity_path = (
        Path(__file__).resolve().parents[2] / "shared" / "parity" / "preference_ranking.json"
    )
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    for case in parity["cases"]:
        choices = [(c["offered"], c["chosen"]) for c in case["choices"]]
        res = fit_bradley_terry(choices, prior_std=parity["prior_std"])
        assert len(res.items) == len(case["items"])
        for got, exp in zip(res.items, case["items"], strict=True):
            assert got.item_id == exp["item_id"]
            assert abs(got.score - exp["score"]) <= parity["score_tolerance"]
            assert got.label == exp["label"]
