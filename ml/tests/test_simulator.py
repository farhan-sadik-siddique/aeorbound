"""Tests for deterministic synthetic couple simulator and committed fixtures."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
from scipy import stats

from ml.pipeline import build_features, load_events
from ml.simulator import PRESET_NAMES, generate_dataset, write_dataset
from ml.simulator.engine import _sample_cycle_length
from ml.validate import validate_events

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
FIXTURES_DIR = REPO_ROOT / "ml" / "fixtures"

_FORBIDDEN_MEDICAL_TERMS = (
    "pcos",
    "pmdd",
    "endometriosis",
    "depression",
    "anxiety",
    "bipolar",
    "disorder",
    "syndrome",
    "diagnosis",
    "disease",
    "patient",
)


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_same_seed_is_byte_identical(tmp_path: Path) -> None:
    events_a, truth_a = generate_dataset(seed=42, couples=6, days=90, preset="all")
    events_b, truth_b = generate_dataset(seed=42, couples=6, days=90, preset="all")

    dir_a = tmp_path / "run_a"
    dir_b = tmp_path / "run_b"
    ev_a_path, tr_a_path = write_dataset(dir_a, events_a, truth_a)
    ev_b_path, tr_b_path = write_dataset(dir_b, events_b, truth_b)

    assert _sha256_file(ev_a_path) == _sha256_file(ev_b_path)
    assert _sha256_file(tr_a_path) == _sha256_file(tr_b_path)


def test_all_six_presets_emit_valid_events_and_neutral_names() -> None:
    assert set(PRESET_NAMES) == {
        "regular",
        "high_variance",
        "sparse_logging",
        "habit_change",
        "null_effects",
        "prior_mismatch",
    }

    for preset_name in PRESET_NAMES:
        lower = preset_name.lower()
        for term in _FORBIDDEN_MEDICAL_TERMS:
            assert term not in lower
        events, truth = generate_dataset(seed=7, couples=1, days=120, preset=preset_name)
        assert len(events) > 0
        assert validate_events(events, enforce_time_window=False) == []
        assert truth["couples"][0]["preset"] == preset_name
        # Confirm generated events run cleanly through the feature pipeline
        tables = build_features(load_events(events))
        assert len(tables["daily_pulse"]) > 0


def test_cycle_length_distribution_matches_config_ks() -> None:
    rng = np.random.default_rng(12345)
    mean = 28.0
    std = 1.5
    samples = np.array(
        [
            _sample_cycle_length(rng, mean=mean, std=std, tail_weight=0.0, tail_shift=0.0)
            for _ in range(800)
        ],
        dtype=float,
    )
    # Continuity-corrected integer rounding adds uniform(-0.5, 0.5) variance (1/12)
    jitter = np.random.default_rng(54321).uniform(-0.5, 0.5, size=len(samples))
    ks_result = stats.kstest(
        samples + jitter,
        stats.norm(loc=mean, scale=float(np.sqrt(std**2 + 1.0 / 12.0))).cdf,
    )
    assert ks_result.pvalue > 0.05

    # Verify mixture sample matches its analytical mixture empirical CDF via 2-sample KS
    rng_tail = np.random.default_rng(67890)
    t_mean = 29.0
    t_std = 4.0
    t_weight = 0.2
    t_shift = 10.0
    tail_samples = np.array(
        [
            _sample_cycle_length(
                rng_tail,
                mean=t_mean,
                std=t_std,
                tail_weight=t_weight,
                tail_shift=t_shift,
            )
            for _ in range(1000)
        ],
        dtype=float,
    )
    rng_ref = np.random.default_rng(13579)
    ref_raw = rng_ref.normal(t_mean, t_std, size=4000)
    ref_tail = rng_ref.random(size=4000) < t_weight
    ref_raw[ref_tail] += rng_ref.exponential(t_shift, size=int(ref_tail.sum()))
    ref_clamped = np.clip(np.round(ref_raw), 18, 70)
    ks_mix = stats.ks_2samp(tail_samples, ref_clamped)
    assert ks_mix.pvalue > 0.05
    assert float(np.mean(tail_samples)) > t_mean + 0.8
    assert float(np.std(tail_samples)) > t_std


def test_missing_log_rates_within_tolerance() -> None:
    _, reg_truth = generate_dataset(seed=11, couples=8, days=180, preset="regular")
    _, sparse_truth = generate_dataset(seed=11, couples=8, days=180, preset="sparse_logging")
    _, null_truth = generate_dataset(seed=11, couples=8, days=180, preset="null_effects")

    reg_rates = [
        p["observed_summary"]["missing_rate"]
        for c in reg_truth["couples"]
        for p in c["partners"]
    ]
    sparse_rates = [
        p["observed_summary"]["missing_rate"]
        for c in sparse_truth["couples"]
        for p in c["partners"]
    ]
    null_rates = [
        p["observed_summary"]["missing_rate"]
        for c in null_truth["couples"]
        for p in c["partners"]
    ]

    reg_mean = float(np.mean(reg_rates))
    sparse_mean = float(np.mean(sparse_rates))
    null_mean = float(np.mean(null_rates))

    assert 0.08 <= reg_mean <= 0.28
    assert 0.40 <= sparse_mean <= 0.72
    assert sparse_mean > reg_mean + 0.20
    # null_effects has exact base_missing_prob = 0.20 and zero low-mood penalty
    assert abs(null_mean - 0.20) <= 0.05


def test_null_effects_has_zero_planted_effects() -> None:
    _, truth = generate_dataset(seed=99, couples=3, days=120, preset="null_effects")
    for couple in truth["couples"]:
        for partner in couple["partners"]:
            assert partner["cycle_effects"]["mood_amplitude"] == 0.0
            assert partner["cycle_effects"]["energy_amplitude"] == 0.0
            assert partner["change_points"] == []
            assert partner["missing_log_rates"]["low_mood_extra_missing"] == 0.0
            assert all(v == 0.0 for v in partner["preference_utilities"]["compass"].values())
            assert all(v == 0.0 for v in partner["preference_utilities"]["accord"].values())
            assert all(v == 0.5 for v in partner["card_preferences"].values())


def test_committed_fixtures_are_small_and_valid() -> None:
    events_path = FIXTURES_DIR / "events.json"
    truth_path = FIXTURES_DIR / "truth.json"
    assert events_path.exists()
    assert truth_path.exists()

    events = json.loads(events_path.read_text(encoding="utf-8"))
    truth = json.loads(truth_path.read_text(encoding="utf-8"))

    assert truth["couples_count"] == 3
    assert truth["days"] == 120
    assert truth["synthetic_only"] is True
    assert validate_events(events, enforce_time_window=False) == []
    assert events_path.stat().st_size < 1_000_000
    assert truth_path.stat().st_size < 1_000_000
