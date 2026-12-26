"""Tests for card_picker Laplace logistic regression and Thompson sampling."""

from __future__ import annotations

import json
from pathlib import Path

from ml.common.prng import PCG32
from ml.models.card_picker.model import fit_laplace_logistic, sample_thompson_weights


def test_card_picker_matches_parity_file() -> None:
    parity_path = Path(__file__).resolve().parents[2] / "shared" / "parity" / "card_picker.json"
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    post = fit_laplace_logistic(parity["X"], parity["y"], prior_std=parity["prior_std"])
    for a, b in zip(post.mean, parity["posterior_mean"], strict=True):
        assert abs(a - b) <= parity["weight_tolerance"]
    rng = PCG32(seed=777)
    draw = sample_thompson_weights(post, rng)
    assert len(draw) == len(post.mean)
