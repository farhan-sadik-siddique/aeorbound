"""Tests for pre-registered pattern findings and exact parity JSON."""

from __future__ import annotations

import json
from pathlib import Path

from ml.models.pattern_findings.model import (
    benjamini_hochberg,
    load_hypotheses,
    run_pattern_findings,
)


def test_hypotheses_registry_has_at_most_8_and_circular_shift_for_h3() -> None:
    cfg = load_hypotheses()
    hyps = cfg["hypotheses"]
    assert 1 <= len(hyps) <= 8
    h3 = next(h for h in hyps if h["id"] == "h3_weekend_vs_weekday_energy")
    assert h3["permutation_method"] == "circular_shift"
    assert h3["weekend_definition"] == "sat_sun_vs_mon_fri"


def test_benjamini_hochberg_is_monotone_and_bounded() -> None:
    adj = benjamini_hochberg([0.01, 0.04, 0.20, 0.80])
    assert all(0.0 <= v <= 1.0 for v in adj)
    assert adj[0] <= adj[1] <= adj[2] <= adj[3]


def test_pattern_findings_matches_parity_file() -> None:
    parity_path = (
        Path(__file__).resolve().parents[2] / "shared" / "parity" / "pattern_findings.json"
    )
    parity = json.loads(parity_path.read_text(encoding="utf-8"))
    got = run_pattern_findings(
        parity["datasets"],
        seed=parity["seed"],
        permutations_override=parity["permutations"],
        bootstrap_override=parity["bootstrap_resamples"],
    )
    assert len(got) == len(parity["results"])
    for a, b in zip(got, parity["results"], strict=True):
        assert a.hypothesis_id == b["hypothesis_id"]
        assert a.status == b["status"]
        assert a.statement == b["statement"]
        if b["effect"] is not None:
            assert a.effect is not None and abs(a.effect - b["effect"]) <= parity["effect_tolerance"]
            assert a.p_raw is not None and abs(a.p_raw - b["p_raw"]) <= parity["p_tolerance"]
