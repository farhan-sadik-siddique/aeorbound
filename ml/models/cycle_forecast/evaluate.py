"""Generate cycle_forecast parity JSON and rolling-origin evaluation results."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.metrics import (
    compare_metric,
    crps_from_samples,
    interval_coverage,
    mae,
    mean_interval_width,
)
from ml.common.results import write_evaluation_result
from ml.models.cycle_forecast.model import (
    fit_grid_posterior,
    fit_numpyro_reference,
    load_cycle_priors,
)
from ml.pipeline.features import build_features
from ml.simulator.engine import PRESET_NAMES, generate_dataset

BASELINES = ("last_cycle", "mean_last_3", "median_last_5", "population_mean")


def _baseline_point(name: str, train: list[float], pop_mean: float) -> float:
    if not train:
        return pop_mean
    if name == "last_cycle":
        return train[-1]
    if name == "mean_last_3":
        return float(np.mean(train[-3:]))
    if name == "median_last_5":
        return float(np.median(train[-5:]))
    return pop_mean


def _baseline_interval(
    point: float,
    past_abs_errors: list[float],
    pop_sd: float,
    interval_mass: float = 0.8,
) -> tuple[float, float]:
    # Spec 2.4.1: at least 3 past errors -> own error quantile; otherwise population spread.
    if len(past_abs_errors) >= 3:
        half_width = float(np.quantile(past_abs_errors, interval_mass))
    else:
        half_width = 1.28155 * pop_sd
    return point - half_width, point + half_width


def evaluate_cycle_forecast(
    *,
    couples_per_preset: int = 12,
    seeds: tuple[int, ...] = (1, 2),
    days: int = 365,
) -> dict[str, Any]:
    priors = load_cycle_priors()
    pop_mean = float(priors["priors"]["mu_mean"])
    pop_sd = float(priors["priors"]["mu_sd"])

    preset_results: dict[str, Any] = {}
    by_observed_cycles: dict[str, dict[str, list[float]]] = {}
    overall_true: list[float] = []
    overall_model: dict[str, list[float]] = {"pred": [], "lo": [], "hi": [], "crps": []}
    overall_base: dict[str, dict[str, list[float]]] = {
        b: {"pred": [], "lo": [], "hi": []} for b in BASELINES
    }

    for preset in PRESET_NAMES:
        y_true_all: list[float] = []
        m_pred: list[float] = []
        m_lo: list[float] = []
        m_hi: list[float] = []
        m_crps: list[float] = []
        b_preds: dict[str, list[float]] = {b: [] for b in BASELINES}
        b_los: dict[str, list[float]] = {b: [] for b in BASELINES}
        b_his: dict[str, list[float]] = {b: [] for b in BASELINES}

        for seed in seeds:
            events, _truth = generate_dataset(
                seed=seed * 1000,
                couples=couples_per_preset,
                days=days,
                preset=preset,
                validate=False,
            )
            tables = build_features(events)
            cycles_df = tables["cycles"]
            if cycles_df.empty:
                continue
            for _person, grp in cycles_df.groupby("person"):
                lengths = [float(x) for x in grp["length"].dropna().tolist() if 10 <= float(x) <= 90]
                if len(lengths) < 2:
                    continue
                past_err: dict[str, list[float]] = {b: [] for b in BASELINES}
                for split_idx in range(1, len(lengths)):
                    train = lengths[:split_idx]
                    target = lengths[split_idx]
                    fit = fit_grid_posterior(train, priors)
                    crps = crps_from_samples(target, fit.predictive_samples)

                    y_true_all.append(target)
                    m_pred.append(fit.median_days)
                    m_lo.append(fit.low_80_days)
                    m_hi.append(fit.high_80_days)
                    m_crps.append(crps)

                    overall_true.append(target)
                    overall_model["pred"].append(fit.median_days)
                    overall_model["lo"].append(fit.low_80_days)
                    overall_model["hi"].append(fit.high_80_days)
                    overall_model["crps"].append(crps)

                    bucket_key = str(min(split_idx, 6))
                    if bucket_key not in by_observed_cycles:
                        by_observed_cycles[bucket_key] = {"true": [], "pred": [], "lo": [], "hi": [], "crps": []}
                    by_observed_cycles[bucket_key]["true"].append(target)
                    by_observed_cycles[bucket_key]["pred"].append(fit.median_days)
                    by_observed_cycles[bucket_key]["lo"].append(fit.low_80_days)
                    by_observed_cycles[bucket_key]["hi"].append(fit.high_80_days)
                    by_observed_cycles[bucket_key]["crps"].append(crps)

                    for b in BASELINES:
                        pt = _baseline_point(b, train, pop_mean)
                        lo, hi = _baseline_interval(pt, past_err[b], pop_sd)
                        b_preds[b].append(pt)
                        b_los[b].append(lo)
                        b_his[b].append(hi)
                        overall_base[b]["pred"].append(pt)
                        overall_base[b]["lo"].append(lo)
                        overall_base[b]["hi"].append(hi)
                        past_err[b].append(abs(target - pt))

        if not y_true_all:
            continue
        model_mae = mae(y_true_all, m_pred)
        model_cov = interval_coverage(y_true_all, m_lo, m_hi)
        model_width = mean_interval_width(m_lo, m_hi)
        model_crps = float(np.mean(m_crps))

        base_stats: dict[str, Any] = {}
        for b in BASELINES:
            bm = mae(y_true_all, b_preds[b])
            bc = interval_coverage(y_true_all, b_los[b], b_his[b])
            bw = mean_interval_width(b_los[b], b_his[b])
            base_stats[b] = {
                "mae": round(bm, 4),
                "coverage_80": round(bc, 4),
                "mean_width": round(bw, 4),
                "mae_vs_model": compare_metric(model_mae, bm, higher_is_better=False, tie_tol=0.05),
                "coverage_closeness_vs_model": compare_metric(
                    abs(model_cov - 0.8),
                    abs(bc - 0.8),
                    higher_is_better=False,
                    tie_tol=0.02,
                ),
            }
        preset_results[preset] = {
            "n_forecasts": len(y_true_all),
            "model": {
                "mae": round(model_mae, 4),
                "coverage_80": round(model_cov, 4),
                "mean_width": round(model_width, 4),
                "crps": round(model_crps, 4),
            },
            "baselines": base_stats,
        }

    overall_mae = mae(overall_true, overall_model["pred"])
    overall_cov = interval_coverage(overall_true, overall_model["lo"], overall_model["hi"])
    overall_width = mean_interval_width(overall_model["lo"], overall_model["hi"])
    overall_crps = float(np.mean(overall_model["crps"]))

    overall_baselines: dict[str, Any] = {}
    for b in BASELINES:
        bm = mae(overall_true, overall_base[b]["pred"])
        bc = interval_coverage(overall_true, overall_base[b]["lo"], overall_base[b]["hi"])
        bw = mean_interval_width(overall_base[b]["lo"], overall_base[b]["hi"])
        overall_baselines[b] = {
            "mae": round(bm, 4),
            "coverage_80": round(bc, 4),
            "mean_width": round(bw, 4),
            "mae_result": compare_metric(overall_mae, bm, higher_is_better=False, tie_tol=0.05),
            "coverage_error_result": compare_metric(
                abs(overall_cov - 0.8),
                abs(bc - 0.8),
                higher_is_better=False,
                tie_tol=0.02,
            ),
        }

    coverage_by_k: dict[str, Any] = {}
    for k in sorted(by_observed_cycles.keys(), key=int):
        d = by_observed_cycles[k]
        coverage_by_k[k] = {
            "n": len(d["true"]),
            "mae": round(mae(d["true"], d["pred"]), 4),
            "coverage_80": round(interval_coverage(d["true"], d["lo"], d["hi"]), 4),
            "mean_width": round(mean_interval_width(d["lo"], d["hi"]), 4),
            "crps": round(float(np.mean(d["crps"])), 4),
        }

    return {
        "model": "cycle_forecast",
        "couples_per_preset": couples_per_preset,
        "seeds": list(seeds),
        "days": days,
        "n_forecasts_total": len(overall_true),
        "overall": {
            "model": {
                "mae": round(overall_mae, 4),
                "coverage_80": round(overall_cov, 4),
                "mean_width": round(overall_width, 4),
                "crps": round(overall_crps, 4),
            },
            "baselines": overall_baselines,
        },
        "by_observed_cycles": coverage_by_k,
        "by_preset": preset_results,
    }


def write_parity_json() -> dict[str, Any]:
    priors = load_cycle_priors()
    test_cases = [
        ("empty", []),
        ("one_cycle", [28]),
        ("regular_3", [28, 29, 27]),
        ("regular_6", [28, 29, 28, 30, 27, 29]),
        ("skipped_log_outlier", [28, 29, 57, 28, 29]),
        ("long_cycles", [36, 38, 35, 39, 37]),
    ]
    cases = []
    max_grid_vs_numpyro_median = 0.0
    max_grid_vs_numpyro_width = 0.0
    for name, lengths in test_cases:
        grid = fit_grid_posterior(lengths, priors)
        mcmc = fit_numpyro_reference(lengths, priors, seed=42, num_warmup=500, num_samples=1000)
        med_diff = abs(grid.median_days - mcmc.median_days)
        width_diff = abs((grid.high_80_days - grid.low_80_days) - (mcmc.high_80_days - mcmc.low_80_days))
        max_grid_vs_numpyro_median = max(max_grid_vs_numpyro_median, med_diff)
        max_grid_vs_numpyro_width = max(max_grid_vs_numpyro_width, width_diff)
        cases.append(
            {
                "name": name,
                "lengths": lengths,
                "grid": {
                    "median_days": grid.median_days,
                    "low_80_days": grid.low_80_days,
                    "high_80_days": grid.high_80_days,
                    "posterior_mean_mu": grid.posterior_mean_mu,
                    "posterior_mean_sigma": grid.posterior_mean_sigma,
                },
                "numpyro": {
                    "median_days": round(mcmc.median_days, 4),
                    "low_80_days": round(mcmc.low_80_days, 4),
                    "high_80_days": round(mcmc.high_80_days, 4),
                    "posterior_mean_mu": round(mcmc.posterior_mean_mu, 4),
                    "posterior_mean_sigma": round(mcmc.posterior_mean_sigma, 4),
                },
            }
        )

    payload = {
        "schema_version": 1,
        "model": "cycle_forecast",
        "grid_tolerance": 0.05,
        "measured_grid_vs_numpyro": {
            "max_median_abs_diff_days": round(max_grid_vs_numpyro_median, 4),
            "max_width_abs_diff_days": round(max_grid_vs_numpyro_width, 4),
            "numpyro_tolerance_days": round(
                math.ceil(max(max_grid_vs_numpyro_median, 0.5) * 2.0) / 2.0 + 0.5, 2
            ),
        },
        "cases": cases,
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "cycle_forecast.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    parity = write_parity_json()
    print(
        "cycle_forecast parity written:",
        json.dumps(parity["measured_grid_vs_numpyro"]),
    )
    results = evaluate_cycle_forecast()
    out_path = write_evaluation_result("cycle_forecast", results)
    print(f"cycle_forecast evaluation written to {out_path}")
    print(json.dumps(results["overall"], indent=2))


if __name__ == "__main__":
    main()
