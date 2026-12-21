"""Generate card_picker parity JSON and multi-horizon regret evaluation."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.metrics import compare_metric, cumulative_regret
from ml.common.prng import PCG32
from ml.common.results import write_evaluation_result
from ml.models.card_picker.model import (
    FEATURE_NAMES,
    fit_laplace_logistic,
    sample_thompson_weights,
    select_card_thompson,
    sigmoid,
)


def _make_card_pool(n_cards: int = 12) -> list[list[float]]:
    pool: list[list[float]] = []
    for i in range(n_cards):
        deck = i % 3
        intensity = (i % 3) - 1  # -1, 0, +1
        has_tag = 1.0 if i % 2 == 0 else 0.0
        pool.append(
            [
                1.0,
                1.0 if deck == 0 else 0.0,
                1.0 if deck == 1 else 0.0,
                1.0 if deck == 2 else 0.0,
                float(intensity),
                has_tag,
                0.0,  # weekend filled at step time
                0.0,  # low_energy filled at step time
                0.0,  # days_since_shown filled at step time
            ]
        )
    return pool


def _build_context_candidates(
    pool: list[list[float]],
    day: int,
    last_shown: list[int],
    low_energy: float,
) -> list[list[float]]:
    is_weekend = 1.0 if (day % 7) in (5, 6) else 0.0
    out: list[list[float]] = []
    for i, base in enumerate(pool):
        days_since = min(day - last_shown[i], 60) / 30.0 if last_shown[i] >= 0 else 1.0
        row = list(base)
        row[6] = is_weekend
        row[7] = low_energy
        row[8] = days_since
        out.append(row)
    return out


def evaluate_card_picker(
    *,
    couples: int = 200,
    seeds: tuple[int, ...] = (1, 2, 3, 4, 5, 6, 7, 8, 9, 10),
    horizons: tuple[int, ...] = (30, 90, 180),
) -> dict[str, Any]:
    pool = _make_card_pool(12)
    prior_std = 1.5
    warmup = 20

    # Include both nominal preferences and prior_mismatch (large weights far from prior).
    regimes = {
        "nominal": {"weight_sd": 1.0, "prior_std": prior_std},
        "prior_mismatch": {"weight_sd": 3.0, "prior_std": prior_std},
    }

    summary: dict[str, Any] = {}
    for regime_name, rcfg in regimes.items():
        by_horizon: dict[str, Any] = {}
        for horizon in horizons:
            bandit_regrets: list[float] = []
            random_regrets: list[float] = []
            rr_regrets: list[float] = []
            bandit_rates: list[float] = []
            random_rates: list[float] = []
            rr_rates: list[float] = []

            for seed in seeds:
                # 20 couples per seed x 10 seeds = 200 couples total per regime/horizon.
                per_seed = max(1, couples // len(seeds))
                np_rng = np.random.default_rng(seed * 100 + horizon + (500 if regime_name == "prior_mismatch" else 0))
                for c_idx in range(per_seed):
                    true_w = np_rng.normal(0.0, rcfg["weight_sd"], size=len(FEATURE_NAMES))
                    true_w[0] = float(np_rng.normal(0.0, 0.5))
                    b_rng = PCG32(seed * 10000 + c_idx * 10 + 1)
                    r_rng = PCG32(seed * 10000 + c_idx * 10 + 2)

                    X_b: list[list[float]] = []
                    y_b: list[float] = []
                    last_b = [-1] * len(pool)
                    last_r = [-1] * len(pool)
                    last_rr = [-1] * len(pool)

                    best_seq: list[float] = []
                    b_seq: list[float] = []
                    r_seq: list[float] = []
                    rr_seq: list[float] = []

                    # Draw posterior once every 5 steps after warmup for fast, realistic batch updates.
                    posterior = fit_laplace_logistic([], [], prior_std=rcfg["prior_std"])
                    for day in range(horizon):
                        low_e = 1.0 if float(np_rng.random()) < 0.25 else 0.0
                        cand_b = _build_context_candidates(pool, day, last_b, low_e)
                        cand_r = _build_context_candidates(pool, day, last_r, low_e)
                        cand_rr = _build_context_candidates(pool, day, last_rr, low_e)

                        true_probs_b = [sigmoid(float(np.dot(x, true_w))) for x in cand_b]
                        best_p = max(true_probs_b)
                        best_seq.append(best_p)

                        if day < warmup:
                            pick_b = b_rng.next_int(len(pool))
                        else:
                            if day % 5 == 0:
                                posterior = fit_laplace_logistic(X_b, y_b, prior_std=rcfg["prior_std"])
                            pick_b, _ = select_card_thompson(cand_b, posterior, b_rng)
                        p_b = true_probs_b[pick_b]
                        r_b = 1.0 if float(np_rng.random()) < p_b else 0.0
                        X_b.append(cand_b[pick_b])
                        y_b.append(r_b)
                        last_b[pick_b] = day
                        b_seq.append(p_b)

                        pick_r = r_rng.next_int(len(pool))
                        p_r = sigmoid(float(np.dot(cand_r[pick_r], true_w)))
                        last_r[pick_r] = day
                        r_seq.append(p_r)

                        pick_rr = day % len(pool)
                        p_rr = sigmoid(float(np.dot(cand_rr[pick_rr], true_w)))
                        last_rr[pick_rr] = day
                        rr_seq.append(p_rr)

                    bandit_regrets.append(cumulative_regret(best_seq, b_seq))
                    random_regrets.append(cumulative_regret(best_seq, r_seq))
                    rr_regrets.append(cumulative_regret(best_seq, rr_seq))
                    bandit_rates.append(float(np.mean(b_seq)))
                    random_rates.append(float(np.mean(r_seq)))
                    rr_rates.append(float(np.mean(rr_seq)))

            def _stats(vals: list[float]) -> dict[str, float]:
                arr = np.asarray(vals, dtype=float)
                return {
                    "mean": round(float(np.mean(arr)), 4),
                    "p10": round(float(np.quantile(arr, 0.1)), 4),
                    "p90": round(float(np.quantile(arr, 0.9)), 4),
                }

            b_reg = _stats(bandit_regrets)
            r_reg = _stats(random_regrets)
            rr_reg = _stats(rr_regrets)
            by_horizon[str(horizon)] = {
                "couples": len(bandit_regrets),
                "model": {
                    "regret": b_reg,
                    "answer_rate": _stats(bandit_rates),
                },
                "baselines": {
                    "random": {
                        "regret": r_reg,
                        "answer_rate": _stats(random_rates),
                        "regret_result": compare_metric(b_reg["mean"], r_reg["mean"], higher_is_better=False, tie_tol=0.25),
                    },
                    "round_robin": {
                        "regret": rr_reg,
                        "answer_rate": _stats(rr_rates),
                        "regret_result": compare_metric(b_reg["mean"], rr_reg["mean"], higher_is_better=False, tie_tol=0.25),
                    },
                },
            }
        summary[regime_name] = by_horizon

    return {
        "model": "card_picker",
        "couples": couples,
        "seeds": list(seeds),
        "warmup_observations": warmup,
        "prior_std": prior_std,
        "regimes": summary,
    }


def write_parity_json() -> dict[str, Any]:
    rng_data = PCG32(seed=2026)
    X: list[list[float]] = []
    y: list[float] = []
    true_w = np.asarray([0.2, 0.9, -0.4, -0.1, 0.5, 0.7, 0.6, -0.8, 0.3], dtype=float)
    for _ in range(45):
        row = [
            1.0,
            1.0 if rng_data.next_float() < 0.33 else 0.0,
            1.0 if rng_data.next_float() < 0.33 else 0.0,
            1.0 if rng_data.next_float() < 0.33 else 0.0,
            float(rng_data.next_int(3) - 1),
            1.0 if rng_data.next_float() < 0.5 else 0.0,
            1.0 if rng_data.next_float() < 0.28 else 0.0,
            1.0 if rng_data.next_float() < 0.25 else 0.0,
            rng_data.next_float(),
        ]
        p = sigmoid(float(np.dot(row, true_w)))
        X.append(row)
        y.append(1.0 if rng_data.next_float() < p else 0.0)

    post = fit_laplace_logistic(X, y, prior_std=1.5)
    sample_rng = PCG32(seed=777)
    draws = np.asarray([sample_thompson_weights(post, sample_rng) for _ in range(2000)], dtype=float)
    sample_mean = np.mean(draws, axis=0)
    sample_cov = np.cov(draws, rowvar=False)

    max_mean_err = float(np.max(np.abs(sample_mean - np.asarray(post.mean))))
    max_cov_err = float(np.max(np.abs(sample_cov - np.asarray(post.cov))))

    payload = {
        "schema_version": 1,
        "model": "card_picker",
        "prior_std": 1.5,
        "weight_tolerance": 1e-6,
        "cov_tolerance": 1e-6,
        "sampling_check": {
            "draws": 2000,
            "max_mean_abs_diff": round(max_mean_err, 5),
            "max_cov_abs_diff": round(max_cov_err, 5),
            "mean_tolerance": round(math.ceil(max_mean_err * 20) / 20 + 0.05, 3),
            "cov_tolerance": round(math.ceil(max_cov_err * 20) / 20 + 0.05, 3),
        },
        "X": X,
        "y": y,
        "posterior_mean": post.mean,
        "posterior_cov": post.cov,
        "posterior_std": post.std,
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "card_picker.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    parity = write_parity_json()
    print("card_picker parity written:", json.dumps(parity["sampling_check"]))
    results = evaluate_card_picker()
    out_path = write_evaluation_result("card_picker", results)
    print(f"card_picker evaluation written to {out_path}")
    print(json.dumps(results["regimes"], indent=2))


if __name__ == "__main__":
    main()
