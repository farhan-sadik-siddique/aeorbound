"""Model regression gate comparing ml/results/*.json against ml/reports/baseline_metrics.json.

Usage:
  python ml/reports/check_regression.py
  python ml/reports/check_regression.py --update-baseline
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
RESULTS_DIR = ROOT / "ml" / "results"
BASELINE_PATH = ROOT / "ml" / "reports" / "baseline_metrics.json"


def _load(name: str) -> dict[str, Any]:
    return json.loads((RESULTS_DIR / name).read_text(encoding="utf-8"))


def collect_current_metrics() -> dict[str, Any]:
    cf = _load("cycle_forecast.json")
    cp = _load("card_picker.json")
    pr = _load("preference_ranking.json")
    at = _load("attunement_schedule.json")
    pf = _load("pattern_findings.json")
    cd = _load("change_detection.json")
    sb = _load("search_bench.json")
    bs = _load("bangla_sentiment_baseline.json")

    return {
        "schema_version": 1,
        "metrics": {
            "cycle_forecast.mae": {
                "value": float(cf["overall"]["model"]["mae"]),
                "direction": "lower",
                "tolerance": 0.15,
                "unit": "days",
                "label": "Cycle forecast MAE",
                "status_vs_baseline": cf["overall"]["baselines"]["last_cycle"]["mae_result"],
            },
            "cycle_forecast.coverage_80": {
                "value": float(cf["overall"]["model"]["coverage_80"]),
                "direction": "target",
                "target": 0.8,
                "tolerance": 0.05,
                "unit": "ratio",
                "label": "Cycle forecast 80% coverage",
                "status_vs_baseline": cf["overall"]["baselines"]["median_last_5"]["coverage_error_result"],
            },
            "card_picker.regret_180d": {
                "value": float(cp["regimes"]["nominal"]["180"]["model"]["regret"]["mean"]),
                "direction": "lower",
                "tolerance": 1.0,
                "unit": "regret",
                "label": "Card picker 180d regret (nominal)",
                "status_vs_baseline": cp["regimes"]["nominal"]["180"]["baselines"]["random"]["regret_result"],
            },
            "preference_ranking.accuracy_40": {
                "value": float(pr["learning_curve"]["40"]["model"]["held_out_accuracy"]),
                "direction": "higher",
                "tolerance": 0.03,
                "unit": "ratio",
                "label": "Preference ranking accuracy (40 choices)",
                "status_vs_baseline": pr["learning_curve"]["40"]["baselines"]["most_picked"]["accuracy_result"],
            },
            "attunement_schedule.recall_due": {
                "value": float(at["model_metrics"]["mean_recall_on_due"]),
                "direction": "higher",
                "tolerance": 0.03,
                "unit": "ratio",
                "label": "Attunement recall on due items",
                "status_vs_baseline": at["baselines"]["fixed_v1"]["recall_result"],
            },
            "attunement_schedule.recall_per_review": {
                "value": float(at["model_metrics"]["recall_per_review"]),
                "direction": "higher",
                "tolerance": 0.005,
                "unit": "ratio",
                "label": "Attunement recall per review",
                "status_vs_baseline": at["baselines"]["fixed_v1"]["recall_per_review_result"],
            },
            "pattern_findings.null_fpr_block": {
                "value": float(pf["null_effects"]["fpr_block_7d_at_0_10"]),
                "direction": "lower",
                "tolerance": 0.03,
                "unit": "ratio",
                "label": "Pattern findings null FPR (7d block)",
                "status_vs_baseline": pf["null_effects"]["fpr_vs_no_claim"],
            },
            "change_detection.delay_days": {
                "value": float(cd["overall"]["model"]["mean_delay_days"]),
                "direction": "lower",
                "tolerance": 0.5,
                "unit": "days",
                "label": "Change detection mean delay",
                "status_vs_baseline": cd["overall"]["baseline_fixed_rule"]["delay_result"],
            },
            "change_detection.fa_per_100d": {
                "value": float(cd["overall"]["model"]["false_alarms_per_100d"]),
                "direction": "lower",
                "tolerance": 0.05,
                "unit": "rate",
                "label": "Change detection false alarms / 100d",
                "status_vs_baseline": cd["overall"]["baseline_fixed_rule"]["fa_result"],
            },
            "search_bench.noisy_lexical_mrr": {
                "value": float(sb["bm25"]["noisy_lexical"]["overall"]["mrr"]),
                "direction": "higher",
                "tolerance": 0.05,
                "unit": "mrr",
                "label": "BM25 noisy lexical MRR",
                "status_vs_baseline": "baseline",
            },
            "bangla_sentiment.smoke_banglish_f1": {
                "value": float(bs["tfidf_logreg_synthetic_banglish"]["phonetic_simple"]["macro_f1"]),
                "direction": "higher",
                "tolerance": 0.05,
                "unit": "f1",
                "label": "Banglish sentiment F1 (Experimental / failed baseline)",
                "status_vs_baseline": "lost",
            },
        },
        "where_it_lost": [
            "attunement_schedule lost recall per review (0.0191 vs fixed_v1 0.0487 and weekly 0.0482) at target_retention = 0.80 because it reviews more frequently to hold higher due-item recall (0.8465).",
            "pattern_findings lost null-effect false positive rate vs the trivial no_claim baseline (0.0750 block / 0.1250 circular shift vs 0.0000), as expected whenever a test can make discoveries at q = 0.10.",
            "change_detection lost false alarms per 100 days (0.1679 vs 0.0608) and missed rate (0.1689 vs 0.0178) against the fixed 7d-vs-28d rule, while winning detection delay (1.711 d vs 4.145 d).",
            "cycle_forecast under-covers on the prior_mismatch regime; calibration remains sensitive to out-of-prior cycle variance.",
            "search_retrieval cross-lingual search (0.0021 MRR on CPU proxy) is Experimental / not production-ready. Keyword BM25 stays default pending real multilingual-e5-small phone benchmarking.",
            "bangla_sentiment Banglish evaluation (0.1667 / 0.17 F1) is Experimental / failed baseline. The Bangla 1.0000 F1 result comes from a small synthetic test set (24 train / 9 test), not a real-world benchmark.",
        ],
    }


def evaluate_regression(baseline: dict[str, Any], current: dict[str, Any]) -> list[str]:
    failures: list[str] = []
    b_metrics = baseline.get("metrics", {})
    c_metrics = current.get("metrics", {})

    for key, b_entry in b_metrics.items():
        if key not in c_metrics:
            failures.append(f"MISSING metric: {key}")
            continue
        c_entry = c_metrics[key]
        b_val = float(b_entry["value"])
        c_val = float(c_entry["value"])
        tol = float(b_entry.get("tolerance", 0.0))
        direction = b_entry.get("direction", "higher")

        if direction == "lower" and c_val > b_val + tol:
            failures.append(f"REGRESSION {key}: {c_val:.4f} > baseline {b_val:.4f} + tol {tol:.4f}")
        elif direction == "higher" and c_val < b_val - tol:
            failures.append(f"REGRESSION {key}: {c_val:.4f} < baseline {b_val:.4f} - tol {tol:.4f}")
        elif direction == "target":
            target = float(b_entry["target"])
            if abs(c_val - target) > abs(b_val - target) + tol:
                failures.append(
                    f"REGRESSION {key}: |{c_val:.4f} - {target:.2f}| worse than baseline by > {tol:.4f}"
                )

        if b_entry.get("status_vs_baseline") == "won" and c_entry.get("status_vs_baseline") != "won":
            failures.append(
                f"BASELINE FLIP {key}: was 'won', now '{c_entry.get('status_vs_baseline')}'"
            )

    return failures


def main() -> None:
    parser = argparse.ArgumentParser(description="Check model evaluation metrics against committed baseline.")
    parser.add_argument("--update-baseline", action="store_true", help="Write current metrics to baseline_metrics.json.")
    args = parser.parse_args()

    current = collect_current_metrics()
    if args.update_baseline:
        BASELINE_PATH.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")
        print(f"WROTE {BASELINE_PATH.relative_to(ROOT)}")
        return

    if not BASELINE_PATH.exists():
        raise SystemExit(f"Missing baseline file: {BASELINE_PATH}")

    baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))
    failures = evaluate_regression(baseline, current)
    if failures:
        for line in failures:
            print("FAIL:", line)
        raise SystemExit(1)

    print(f"REGRESSION_GATE_OK: {len(baseline['metrics'])} metrics within tolerance.")


if __name__ == "__main__":
    main()
