"""Tune BOCPD on validation seeds and evaluate strictly on held-out test seeds."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.metrics import compare_metric
from ml.common.results import write_evaluation_result
from ml.models.change_detection.model import bocpd_detect, fixed_rule_detect


def _score_detections(
    alerts: list[int],
    true_cps: list[int],
    series_len: int,
    max_delay: int = 21,
) -> tuple[list[float], int, int, int]:
    """Return (delays, false_alarms, missed, total_true)."""
    matched_alerts: set[int] = set()
    delays: list[float] = []
    missed = 0
    for cp in true_cps:
        candidates = [
            a for a in alerts if cp <= a <= cp + max_delay and a not in matched_alerts
        ]
        if candidates:
            hit = min(candidates)
            matched_alerts.add(hit)
            delays.append(float(hit - cp))
        else:
            missed += 1
    false_alarms = len([a for a in alerts if a not in matched_alerts])
    return delays, false_alarms, missed, len(true_cps)


def _simulate_series(
    seed: int,
    preset: str,
    n_series: int = 20,
    days: int = 180,
) -> list[tuple[list[float], list[int]]]:
    rng = np.random.default_rng(seed)
    out: list[tuple[list[float], list[int]]] = []
    for _ in range(n_series):
        base = float(rng.uniform(4.8, 6.8))
        sd = 0.85 if preset != "high_variance" else 1.5
        cps: list[int] = []
        vals = np.full(days, base, dtype=float)
        if preset in ("habit_change", "sparse_logging", "prior_mismatch"):
            cp = int(rng.integers(60, 120))
            cps.append(cp)
            mag = float(rng.choice([-1.0, 1.0]) * rng.uniform(1.6, 2.5))
            vals[cp:] += mag
        vals += rng.normal(0.0, sd, size=days)
        vals = np.clip(np.round(vals), 1.0, 10.0)
        if preset == "sparse_logging":
            # Drop ~40% of observations to mirror sparse logging (compacted sequence, mapped cps).
            keep_mask = rng.random(days) >= 0.40
            kept_vals = [float(v) for v, k in zip(vals, keep_mask, strict=True) if k]
            kept_cps = [int(np.sum(keep_mask[:cp])) for cp in cps]
            out.append((kept_vals, kept_cps))
        else:
            out.append(([float(v) for v in vals], cps))
    return out


def _eval_config_on_seeds(
    seeds: tuple[int, ...],
    presets: tuple[str, ...],
    *,
    hazard_lambda: float,
    cp_prob_threshold: float,
) -> dict[str, Any]:
    all_delays: list[float] = []
    total_fa = 0
    total_days = 0
    total_missed = 0
    total_true = 0

    base_delays: list[float] = []
    base_fa = 0
    base_missed = 0

    by_preset: dict[str, Any] = {}
    for preset in presets:
        p_delays: list[float] = []
        p_fa = 0
        p_days = 0
        p_missed = 0
        p_true = 0
        pb_delays: list[float] = []
        pb_fa = 0
        pb_missed = 0

        for seed in seeds:
            series_list = _simulate_series(seed * 100 + hash(preset) % 89, preset, n_series=15)
            for seq, cps in series_list:
                p_days += len(seq)
                total_days += len(seq)

                res = bocpd_detect(
                    seq,
                    hazard_lambda=hazard_lambda,
                    cp_prob_threshold=cp_prob_threshold,
                )
                d_m, fa_m, miss_m, n_t = _score_detections(res.detected_indices, cps, len(seq))
                p_delays.extend(d_m)
                all_delays.extend(d_m)
                p_fa += fa_m
                total_fa += fa_m
                p_missed += miss_m
                total_missed += miss_m
                p_true += n_t
                total_true += n_t

                b_alerts = fixed_rule_detect(seq)
                d_b, fa_b, miss_b, _ = _score_detections(b_alerts, cps, len(seq))
                pb_delays.extend(d_b)
                base_delays.extend(d_b)
                pb_fa += fa_b
                base_fa += fa_b
                pb_missed += miss_b
                base_missed += miss_b

        by_preset[preset] = {
            "model": {
                "mean_delay_days": round(float(np.mean(p_delays)), 3) if p_delays else None,
                "false_alarms_per_100d": round((p_fa / max(p_days, 1)) * 100.0, 4),
                "missed_rate": round(p_missed / p_true, 4) if p_true > 0 else 0.0,
            },
            "baseline_fixed_rule": {
                "mean_delay_days": round(float(np.mean(pb_delays)), 3) if pb_delays else None,
                "false_alarms_per_100d": round((pb_fa / max(p_days, 1)) * 100.0, 4),
                "missed_rate": round(pb_missed / p_true, 4) if p_true > 0 else 0.0,
            },
        }

    m_fa100 = (total_fa / max(total_days, 1)) * 100.0
    b_fa100 = (base_fa / max(total_days, 1)) * 100.0
    m_miss = total_missed / max(total_true, 1)
    b_miss = base_missed / max(total_true, 1)
    m_delay = float(np.mean(all_delays)) if all_delays else 0.0
    b_delay = float(np.mean(base_delays)) if base_delays else 0.0

    return {
        "overall": {
            "model": {
                "mean_delay_days": round(m_delay, 3),
                "false_alarms_per_100d": round(m_fa100, 4),
                "missed_rate": round(m_miss, 4),
            },
            "baseline_fixed_rule": {
                "mean_delay_days": round(b_delay, 3),
                "false_alarms_per_100d": round(b_fa100, 4),
                "missed_rate": round(b_miss, 4),
                "delay_result": compare_metric(m_delay, b_delay, higher_is_better=False, tie_tol=0.5),
                "fa_result": compare_metric(m_fa100, b_fa100, higher_is_better=False, tie_tol=0.05),
                "missed_result": compare_metric(m_miss, b_miss, higher_is_better=False, tie_tol=0.02),
            },
        },
        "by_preset": by_preset,
    }


def evaluate_change_detection() -> tuple[dict[str, Any], dict[str, Any]]:
    presets = ("regular", "habit_change", "sparse_logging", "high_variance", "null_effects", "prior_mismatch")
    val_seeds = (11, 12)
    test_seeds = (21, 22, 23, 24, 25)

    # Tune strictly on validation seeds.
    candidates = [
        (80.0, 0.25),
        (120.0, 0.30),
        (160.0, 0.35),
        (200.0, 0.40),
    ]
    best_cfg = candidates[0]
    best_obj = float("inf")
    val_grid = []
    for lam, thr in candidates:
        stats = _eval_config_on_seeds(
            val_seeds,
            ("habit_change", "regular", "sparse_logging"),
            hazard_lambda=lam,
            cp_prob_threshold=thr,
        )
        m = stats["overall"]["model"]
        # Balanced objective on validation only: missed rate + false-alarm rate per 100 days.
        obj = m["missed_rate"] + 0.35 * m["false_alarms_per_100d"]
        val_grid.append({"hazard_lambda": lam, "cp_prob_threshold": thr, "val_model": m, "objective": round(obj, 4)})
        if obj < best_obj:
            best_obj = obj
            best_cfg = (lam, thr)

    tuned_lambda, tuned_threshold = best_cfg
    test_stats = _eval_config_on_seeds(
        test_seeds,
        presets,
        hazard_lambda=tuned_lambda,
        cp_prob_threshold=tuned_threshold,
    )

    results = {
        "model": "change_detection",
        "validation_seeds": list(val_seeds),
        "test_seeds": list(test_seeds),
        "series_per_preset_per_seed": 15,
        "tuned_params": {
            "hazard_lambda": tuned_lambda,
            "cp_prob_threshold": tuned_threshold,
        },
        "validation_grid": val_grid,
        **test_stats,
    }
    return results, {"hazard_lambda": tuned_lambda, "cp_prob_threshold": tuned_threshold}


def write_parity_json(tuned: dict[str, Any]) -> None:
    steady = [5.5, 5.2, 5.7, 5.4, 5.6, 5.3, 5.5, 5.8, 5.2, 5.4, 5.6, 5.5, 5.3, 5.7]
    shifted = [
        6.8, 7.0, 6.5, 6.9, 7.1, 6.7, 6.6, 7.0, 6.8, 6.9, 6.7, 7.0,
        4.1, 3.8, 4.2, 4.0, 3.9, 4.1, 3.7, 4.2, 4.0, 3.8, 4.1, 3.9,
    ]
    cases = []
    for name, seq in [("steady", steady), ("downward_shift", shifted)]:
        res = bocpd_detect(
            seq,
            metric_label="energy",
            hazard_lambda=float(tuned["hazard_lambda"]),
            cp_prob_threshold=float(tuned["cp_prob_threshold"]),
        )
        cases.append(
            {
                "name": name,
                "series": seq,
                "detected_indices": res.detected_indices,
                "cp_probabilities": [round(p, 8) for p in res.cp_probabilities],
                "statement": res.statement,
            }
        )

    payload = {
        "schema_version": 1,
        "model": "change_detection",
        "hazard_lambda": float(tuned["hazard_lambda"]),
        "cp_prob_threshold": float(tuned["cp_prob_threshold"]),
        "prob_tolerance": 1e-5,
        "cases": cases,
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "change_detection.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    results, tuned = evaluate_change_detection()
    write_parity_json(tuned)
    out_path = write_evaluation_result("change_detection", results)
    print(f"change_detection evaluation written to {out_path}")
    print(json.dumps(results["tuned_params"], indent=2))
    print(json.dumps(results["overall"], indent=2))


if __name__ == "__main__":
    main()
