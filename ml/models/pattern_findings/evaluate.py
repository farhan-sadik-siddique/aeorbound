"""Generate pattern_findings parity JSON, null_effects FPR, and planted-effect power grid."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ml.common.metrics import compare_metric
from ml.common.prng import PCG32
from ml.common.results import write_evaluation_result
from ml.models.pattern_findings.model import (
    evaluate_group_hypothesis,
    evaluate_paired_hypothesis,
    load_hypotheses,
    run_pattern_findings,
)


def write_parity_json() -> dict[str, Any]:
    cfg = load_hypotheses()
    rng = PCG32(seed=202605)
    # Build synthetic deterministic inputs covering paired (block_7d) and group (circular_shift, block_7d).
    n = 35
    x1 = [round(5.5 + 1.4 * rng.next_normal(), 3) for _ in range(n)]
    y1 = [round(0.65 * xi + 1.0 * rng.next_normal(), 3) for xi in x1]

    vals_h3 = [round((6.6 if (i % 7) in (5, 6) else 5.2) + 0.9 * rng.next_normal(), 3) for i in range(n)]
    mask_h3 = [(i % 7) in (5, 6) for i in range(n)]

    vals_h4 = [round((4.8 if (i % 28) < 7 else 6.0) + 0.9 * rng.next_normal(), 3) for i in range(42)]
    mask_h4 = [(i % 28) < 7 for i in range(42)]

    datasets = {
        "h1_mood_energy_same_day": {"allowed": True, "x": x1, "y": y1},
        "h2_mood_battery_same_day": {"allowed": True, "x": x1[:20], "y": y1[:20]},
        "h3_weekend_vs_weekday_energy": {"allowed": True, "values": vals_h3, "mask_a": mask_h3},
        "h4_cycle_phase_mood": {
            "allowed": True,
            "values": vals_h4,
            "mask_a": mask_h4,
            "completed_cycles": 2,
        },
        "h5_cycle_phase_energy": {
            "allowed": True,
            "values": vals_h4[:10],
            "mask_a": mask_h4[:10],
            "completed_cycles": 1,
        },
        "h6_partner_mood_same_day": {"allowed": False},
        "h7_partner_energy_same_day": {"allowed": False},
        "h8_signal_days_vs_mood_next_day": {"allowed": False},
    }

    # Use smaller permutation/bootstrap counts in the golden JSON for fast CI parity while
    # the live app and evaluation use config defaults (1000 / 2000).
    results = run_pattern_findings(
        datasets,
        seed=202601,
        config=cfg,
        permutations_override=200,
        bootstrap_override=400,
    )
    payload = {
        "schema_version": 1,
        "model": "pattern_findings",
        "seed": 202601,
        "permutations": 200,
        "bootstrap_resamples": 400,
        "effect_tolerance": 1e-9,
        "p_tolerance": 1e-9,
        "datasets": datasets,
        "results": [
            {
                "hypothesis_id": r.hypothesis_id,
                "status": r.status,
                "effect": r.effect,
                "ci_low": r.ci_low,
                "ci_high": r.ci_high,
                "p_raw": r.p_raw,
                "p_adj": r.p_adj,
                "n_obs": r.n_obs,
                "statement": r.statement,
            }
            for r in results
        ],
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "pattern_findings.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def evaluate_pattern_findings(
    *,
    trials: int = 80,
    seeds: tuple[int, ...] = (1, 2, 3, 4),
) -> dict[str, Any]:
    # Null-effects FPR across independent series (block_7d paired + circular_shift group).
    null_fp_block = 0
    null_fp_circ = 0
    for s_idx, seed in enumerate(seeds):
        per = trials // len(seeds)
        for t in range(per):
            rng = PCG32(seed * 10000 + t * 17 + s_idx)
            n = 60
            x = [rng.next_normal() for _ in range(n)]
            y = [rng.next_normal() for _ in range(n)]
            _r, _lo, _hi, p1 = evaluate_paired_hypothesis(
                x, y, method="block_7d", rng=rng, permutations=199, bootstrap_resamples=100
            )
            if p1 <= 0.10:
                null_fp_block += 1

            vals = [rng.next_normal() for _ in range(n)]
            mask = [(i % 7) in (5, 6) for i in range(n)]
            _d, _lo2, _hi2, p2 = evaluate_group_hypothesis(
                vals, mask, method="circular_shift", rng=rng, permutations=199, bootstrap_resamples=100
            )
            if p2 <= 0.10:
                null_fp_circ += 1

    fpr_block = null_fp_block / trials
    fpr_circ = null_fp_circ / trials

    # Power grid: planted Cohen's d = 0.3, 0.5, 0.8 at 30, 60, 120, 240 days (circular_shift group).
    power_grid: dict[str, dict[str, float]] = {}
    for d_eff in (0.3, 0.5, 0.8):
        key_d = f"d_{d_eff:.1f}"
        power_grid[key_d] = {}
        for days in (30, 60, 120, 240):
            hits = 0
            n_trials = 40
            for t in range(n_trials):
                rng = PCG32(int(d_eff * 1000) * 1000 + days * 10 + t)
                mask = [(i % 7) in (5, 6) for i in range(days)]
                vals = [(d_eff if m else 0.0) + rng.next_normal() for m in mask]
                eff, _lo, _hi, p_raw = evaluate_group_hypothesis(
                    vals,
                    mask,
                    method="circular_shift",
                    rng=rng,
                    permutations=199,
                    bootstrap_resamples=50,
                )
                if p_raw <= 0.10 and eff >= 0.2:
                    hits += 1
            power_grid[key_d][str(days)] = round(hits / n_trials, 4)

    return {
        "model": "pattern_findings",
        "trials_null": trials,
        "trials_per_power_cell": 40,
        "seeds": list(seeds),
        "fdr_q": 0.10,
        "null_effects": {
            "fpr_block_7d_at_0_10": round(fpr_block, 4),
            "fpr_circular_shift_at_0_10": round(fpr_circ, 4),
            "baseline_no_claim_fpr": 0.0,
            "fpr_vs_no_claim": compare_metric(max(fpr_block, fpr_circ), 0.0, higher_is_better=False, tie_tol=0.01),
        },
        "power_grid": power_grid,
        "power_vs_no_claim_d08_120d": compare_metric(
            power_grid["d_0.8"]["120"], 0.0, higher_is_better=True, tie_tol=0.01
        ),
    }


def main() -> None:
    write_parity_json()
    results = evaluate_pattern_findings()
    out_path = write_evaluation_result("pattern_findings", results)
    print(f"pattern_findings evaluation written to {out_path}")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
