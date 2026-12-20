"""Generate attunement_schedule parity JSON, sensitivity check, and baseline comparison."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.metrics import compare_metric
from ml.common.prng import PCG32
from ml.common.results import write_evaluation_result
from ml.models.attunement_schedule.model import (
    DEFAULT_HALF_LIFE_GRID,
    fit_half_life_posterior,
    recall_probability,
)

FIXED_V1_INTERVALS = (1, 3, 7, 14, 30)


def _simulate_scheduler(
    scheduler: str,
    *,
    couples: int = 100,
    seeds: tuple[int, ...] = (1, 2, 3, 4, 5),
    horizon_days: int = 90,
    n_items: int = 12,
    log_h_mean: float = math.log(10.0),
    log_h_sd: float = 1.0,
) -> dict[str, float]:
    due_recalls: list[float] = []
    reviews_per_item: list[float] = []

    per_seed = max(1, couples // len(seeds))
    for seed in seeds:
        for c_idx in range(per_seed):
            rng = PCG32(seed * 10000 + c_idx * 37 + hash(scheduler) % 97)
            true_hs = [math.exp(math.log(10.0) + rng.next_normal() * 0.65) for _ in range(n_items)]
            true_hs = [max(1.5, min(60.0, h)) for h in true_hs]

            for item_idx in range(n_items):
                h_true = true_hs[item_idx]
                obs: list[tuple[float, bool]] = []
                last_day = 0
                next_due = 1
                fixed_stage = 0
                n_reviews = 0

                while next_due <= horizon_days:
                    elapsed = float(next_due - last_day)
                    true_mem = math.pow(2.0, -elapsed / h_true)
                    due_recalls.append(true_mem)
                    p_correct = recall_probability(elapsed, h_true, guess_prob=0.25, slip_prob=0.05)
                    correct = rng.next_float() < p_correct
                    obs.append((elapsed, correct))
                    n_reviews += 1
                    last_day = next_due

                    if scheduler == "model":
                        fit = fit_half_life_posterior(
                            obs,
                            target_retention=0.8,
                            log_h_mean=log_h_mean,
                            log_h_sd=log_h_sd,
                        )
                        interval = fit.next_interval_days
                    elif scheduler == "fixed_v1":
                        if correct:
                            fixed_stage = min(fixed_stage + 1, len(FIXED_V1_INTERVALS) - 1)
                        else:
                            fixed_stage = 0
                        interval = FIXED_V1_INTERVALS[fixed_stage]
                    else:  # weekly
                        interval = 7
                    next_due = last_day + interval

                reviews_per_item.append(float(n_reviews))

    mean_recall = float(np.mean(due_recalls)) if due_recalls else 0.0
    mean_reviews = float(np.mean(reviews_per_item)) if reviews_per_item else 0.0
    return {
        "mean_recall_on_due": round(mean_recall, 4),
        "reviews_per_item_90d": round(mean_reviews, 4),
        "recall_per_review": round(mean_recall / max(mean_reviews, 1e-6), 4),
    }


def evaluate_attunement_schedule() -> dict[str, Any]:
    priors = {
        "default_lognormal_10d": (math.log(10.0), 1.0),
        "short_prior_5d": (math.log(5.0), 0.9),
        "long_prior_20d": (math.log(20.0), 0.9),
        "wide_flat_prior": (math.log(12.0), 2.5),
    }
    model_stats = _simulate_scheduler("model", log_h_mean=priors["default_lognormal_10d"][0], log_h_sd=1.0)
    fixed_stats = _simulate_scheduler("fixed_v1")
    weekly_stats = _simulate_scheduler("weekly")

    sensitivity: dict[str, Any] = {}
    for name, (lm, lsd) in priors.items():
        sensitivity[name] = _simulate_scheduler("model", log_h_mean=lm, log_h_sd=lsd)

    return {
        "model": "attunement_schedule",
        "couples": 100,
        "seeds": [1, 2, 3, 4, 5],
        "horizon_days": 90,
        "target_retention": 0.8,
        "prior_note": "Design choice: log-normal centered at 10 days (SD 1.0 in log space) with sensitivity check.",
        "model_metrics": model_stats,
        "baselines": {
            "fixed_v1": {
                **fixed_stats,
                "recall_per_review_result": compare_metric(
                    model_stats["recall_per_review"],
                    fixed_stats["recall_per_review"],
                    higher_is_better=True,
                    tie_tol=0.01,
                ),
                "recall_result": compare_metric(
                    model_stats["mean_recall_on_due"],
                    fixed_stats["mean_recall_on_due"],
                    higher_is_better=True,
                    tie_tol=0.01,
                ),
            },
            "weekly": {
                **weekly_stats,
                "recall_per_review_result": compare_metric(
                    model_stats["recall_per_review"],
                    weekly_stats["recall_per_review"],
                    higher_is_better=True,
                    tie_tol=0.01,
                ),
                "recall_result": compare_metric(
                    model_stats["mean_recall_on_due"],
                    weekly_stats["mean_recall_on_due"],
                    higher_is_better=True,
                    tie_tol=0.01,
                ),
            },
        },
        "prior_sensitivity": sensitivity,
    }


def write_parity_json() -> dict[str, Any]:
    cases_raw = [
        ("empty", []),
        ("one_correct_3d", [(3.0, True)]),
        ("one_miss_3d", [(3.0, False)]),
        ("mixed_history", [(1.0, True), (3.0, True), (7.0, False), (2.0, True), (5.0, True)]),
        ("all_correct_long", [(1.0, True), (4.0, True), (10.0, True), (25.0, True)]),
    ]
    cases = []
    for name, obs in cases_raw:
        res = fit_half_life_posterior(obs, target_retention=0.8)
        cases.append(
            {
                "name": name,
                "observations": [{"elapsed_days": e, "correct": c} for e, c in obs],
                "posterior_mean_h": res.posterior_mean_h,
                "posterior_median_h": res.posterior_median_h,
                "next_interval_days": res.next_interval_days,
            }
        )
    payload = {
        "schema_version": 1,
        "model": "attunement_schedule",
        "grid_days": list(DEFAULT_HALF_LIFE_GRID),
        "target_retention": 0.8,
        "guess_prob": 0.25,
        "slip_prob": 0.05,
        "h_tolerance": 1e-6,
        "cases": cases,
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "attunement_schedule.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    write_parity_json()
    results = evaluate_attunement_schedule()
    out_path = write_evaluation_result("attunement_schedule", results)
    print(f"attunement_schedule evaluation written to {out_path}")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
