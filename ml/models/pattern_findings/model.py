"""Pre-registered pattern findings matching src/features/insights/models/patternFindings.ts.

Uses shared PCG32 PRNG so permutation p-values, bootstrap CIs, and BH-adjusted
decisions match identically between Python and TypeScript.
"""

from __future__ import annotations

import json
import math
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ml.common.prng import PCG32


@dataclass(frozen=True)
class FindingResult:
    hypothesis_id: str
    title: str
    status: str  # "clear pattern" | "possible, not conclusive" | "no pattern found" | "not enough data"
    effect: float | None
    ci_low: float | None
    ci_high: float | None
    p_raw: float | None
    p_adj: float | None
    n_obs: int
    statement: str


def load_hypotheses(path: Path | None = None) -> dict[str, Any]:
    target = path or (Path(__file__).resolve().parents[3] / "shared" / "hypotheses.json")
    return json.loads(target.read_text(encoding="utf-8"))


def pearson_r(x: Sequence[float], y: Sequence[float]) -> float:
    n = len(x)
    if n < 2 or n != len(y):
        return 0.0
    mx = sum(x) / n
    my = sum(y) / n
    num = 0.0
    dx2 = 0.0
    dy2 = 0.0
    for xi, yi in zip(x, y, strict=True):
        dx = xi - mx
        dy = yi - my
        num += dx * dy
        dx2 += dx * dx
        dy2 += dy * dy
    denom = math.sqrt(dx2 * dy2)
    if denom <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, num / denom))


def cohens_d(group_a: Sequence[float], group_b: Sequence[float]) -> float:
    na = len(group_a)
    nb = len(group_b)
    if na < 2 or nb < 2:
        return 0.0
    ma = sum(group_a) / na
    mb = sum(group_b) / nb
    va = sum((v - ma) ** 2 for v in group_a) / (na - 1)
    vb = sum((v - mb) ** 2 for v in group_b) / (nb - 1)
    pooled_var = ((na - 1) * va + (nb - 1) * vb) / max(na + nb - 2, 1)
    pooled_sd = math.sqrt(max(pooled_var, 1e-12))
    if pooled_sd <= 1e-6:
        return 0.0
    return (ma - mb) / pooled_sd


def _group_effect_from_mask(values: Sequence[float], mask_a: Sequence[bool]) -> float:
    ga: list[float] = []
    gb: list[float] = []
    for v, is_a in zip(values, mask_a, strict=True):
        if is_a:
            ga.append(v)
        else:
            gb.append(v)
    return cohens_d(ga, gb)


def _permute_block_7d(y: Sequence[float], rng: PCG32, block_days: int = 7) -> list[float]:
    n = len(y)
    blocks = [list(y[i : i + block_days]) for i in range(0, n, block_days)]
    shuffled = rng.shuffle(blocks)
    out: list[float] = []
    for blk in shuffled:
        out.extend(blk)
    return out[:n]


def _circular_shift_seq[T](seq: Sequence[T], shift: int) -> list[T]:
    n = len(seq)
    if n == 0:
        return []
    s = shift % n
    return list(seq[s:]) + list(seq[:s])


def benjamini_hochberg(p_values: Sequence[float]) -> list[float]:
    """Return BH-adjusted q-values preserving input order."""
    m = len(p_values)
    if m == 0:
        return []
    order = sorted(range(m), key=lambda i: p_values[i])
    adj = [1.0] * m
    running_min = 1.0
    for rank_idx in range(m - 1, -1, -1):
        orig_idx = order[rank_idx]
        rank = rank_idx + 1
        candidate = min(1.0, (p_values[orig_idx] * m) / rank)
        running_min = min(running_min, candidate)
        adj[orig_idx] = running_min
    return adj


def _quantile_linear(sorted_vals: Sequence[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = q * (len(sorted_vals) - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return sorted_vals[lo]
    frac = pos - lo
    return sorted_vals[lo] + frac * (sorted_vals[hi] - sorted_vals[lo])


def evaluate_paired_hypothesis(
    x: Sequence[float],
    y: Sequence[float],
    *,
    method: str,
    rng: PCG32,
    permutations: int = 1000,
    bootstrap_resamples: int = 2000,
    block_days: int = 7,
) -> tuple[float, float, float, float]:
    """Return (effect_r, ci_low, ci_high, p_raw)."""
    n = len(x)
    obs = pearson_r(x, y)
    abs_obs = abs(obs)

    exceed = 0
    for _ in range(permutations):
        if method == "circular_shift":
            y_perm = _circular_shift_seq(y, rng.next_int(n))
        else:
            y_perm = _permute_block_7d(y, rng, block_days=block_days)
        if abs(pearson_r(x, y_perm)) >= abs_obs - 1e-12:
            exceed += 1
    p_raw = (exceed + 1.0) / (permutations + 1.0)

    boots: list[float] = []
    for _ in range(bootstrap_resamples):
        idxs = rng.sample_indices(n, n, replace=True)
        bx = [x[i] for i in idxs]
        by = [y[i] for i in idxs]
        boots.append(pearson_r(bx, by))
    boots.sort()
    return obs, _quantile_linear(boots, 0.025), _quantile_linear(boots, 0.975), p_raw


def evaluate_group_hypothesis(
    values: Sequence[float],
    mask_a: Sequence[bool],
    *,
    method: str,
    rng: PCG32,
    permutations: int = 1000,
    bootstrap_resamples: int = 2000,
    block_days: int = 7,
) -> tuple[float, float, float, float]:
    """Return (cohens_d, ci_low, ci_high, p_raw)."""
    n = len(values)
    obs = _group_effect_from_mask(values, mask_a)
    abs_obs = abs(obs)

    exceed = 0
    for _ in range(permutations):
        if method == "circular_shift":
            shifted_vals = _circular_shift_seq(values, rng.next_int(n))
        else:
            shifted_vals = _permute_block_7d(values, rng, block_days=block_days)
        if abs(_group_effect_from_mask(shifted_vals, mask_a)) >= abs_obs - 1e-12:
            exceed += 1
    p_raw = (exceed + 1.0) / (permutations + 1.0)

    ga = [v for v, is_a in zip(values, mask_a, strict=True) if is_a]
    gb = [v for v, is_a in zip(values, mask_a, strict=True) if not is_a]
    boots: list[float] = []
    for _ in range(bootstrap_resamples):
        ia = rng.sample_indices(len(ga), len(ga), replace=True)
        ib = rng.sample_indices(len(gb), len(gb), replace=True)
        boots.append(cohens_d([ga[i] for i in ia], [gb[i] for i in ib]))
    boots.sort()
    return obs, _quantile_linear(boots, 0.025), _quantile_linear(boots, 0.975), p_raw


def run_pattern_findings(
    datasets: dict[str, dict[str, Any]],
    *,
    seed: int = 202601,
    config: dict[str, Any] | None = None,
    permutations_override: int | None = None,
    bootstrap_override: int | None = None,
) -> list[FindingResult]:
    """Run all 8 pre-registered hypotheses with BH FDR at q=0.10."""
    cfg = config or load_hypotheses()
    n_perms = permutations_override if permutations_override is not None else int(cfg["permutations"])
    n_boot = bootstrap_override if bootstrap_override is not None else int(cfg["bootstrap_resamples"])
    block_days = int(cfg["block_days"])
    clear_q = float(cfg["clear_p_adj_threshold"])
    possible_p = float(cfg["possible_p_raw_threshold"])
    min_eff = float(cfg["min_effect_for_clear"])

    rng = PCG32(seed=seed)
    prelim: list[dict[str, Any]] = []
    testable_indices: list[int] = []

    for h in cfg["hypotheses"]:
        hid = str(h["id"])
        title = str(h["title"])
        wording = h["wording"]
        data = datasets.get(hid)

        if data is None or not data.get("allowed", False):
            prelim.append(
                {
                    "id": hid,
                    "title": title,
                    "wording": wording,
                    "n_obs": 0,
                    "testable": False,
                    "effect": None,
                    "ci_low": None,
                    "ci_high": None,
                    "p_raw": None,
                    "reason": "Not enough data.",
                }
            )
            continue

        metric = str(h["metric"])
        method = str(h["permutation_method"])
        min_days = int(h["min_days"])

        if metric == "pearson_r":
            xs = [float(v) for v in data.get("x", [])]
            ys = [float(v) for v in data.get("y", [])]
            if len(xs) < min_days or len(xs) != len(ys):
                prelim.append(
                    {
                        "id": hid,
                        "title": title,
                        "wording": wording,
                        "n_obs": min(len(xs), len(ys)),
                        "testable": False,
                        "effect": None,
                        "ci_low": None,
                        "ci_high": None,
                        "p_raw": None,
                        "reason": f"Not enough data yet (needs {min_days} days, currently {min(len(xs), len(ys))}).",
                    }
                )
                continue
            eff, lo, hi, p_raw = evaluate_paired_hypothesis(
                xs,
                ys,
                method=method,
                rng=rng,
                permutations=n_perms,
                bootstrap_resamples=n_boot,
                block_days=block_days,
            )
            testable_indices.append(len(prelim))
            prelim.append(
                {
                    "id": hid,
                    "title": title,
                    "wording": wording,
                    "n_obs": len(xs),
                    "testable": True,
                    "effect": eff,
                    "ci_low": lo,
                    "ci_high": hi,
                    "p_raw": p_raw,
                    "reason": "",
                }
            )
        else:
            vals = [float(v) for v in data.get("values", [])]
            mask_a = [bool(m) for m in data.get("mask_a", [])]
            completed_cycles = int(data.get("completed_cycles", 999))
            min_cycles = int(h.get("min_cycles", 0))
            min_ga = int(h.get("min_group_a", 2))
            min_gb = int(h.get("min_group_b", 2))
            na = sum(1 for m in mask_a if m)
            nb = len(mask_a) - na
            if (
                len(vals) < min_days
                or len(vals) != len(mask_a)
                or completed_cycles < min_cycles
                or na < min_ga
                or nb < min_gb
            ):
                prelim.append(
                    {
                        "id": hid,
                        "title": title,
                        "wording": wording,
                        "n_obs": len(vals),
                        "testable": False,
                        "effect": None,
                        "ci_low": None,
                        "ci_high": None,
                        "p_raw": None,
                        "reason": f"Not enough data yet ({len(vals)} days, groups {na}/{nb}).",
                    }
                )
                continue
            eff, lo, hi, p_raw = evaluate_group_hypothesis(
                vals,
                mask_a,
                method=method,
                rng=rng,
                permutations=n_perms,
                bootstrap_resamples=n_boot,
                block_days=block_days,
            )
            testable_indices.append(len(prelim))
            prelim.append(
                {
                    "id": hid,
                    "title": title,
                    "wording": wording,
                    "n_obs": len(vals),
                    "testable": True,
                    "effect": eff,
                    "ci_low": lo,
                    "ci_high": hi,
                    "p_raw": p_raw,
                    "reason": "",
                }
            )

    p_raw_list = [float(prelim[idx]["p_raw"]) for idx in testable_indices]
    p_adj_list = benjamini_hochberg(p_raw_list)
    p_adj_by_idx = {idx: qv for idx, qv in zip(testable_indices, p_adj_list, strict=True)}

    out: list[FindingResult] = []
    for idx, row in enumerate(prelim):
        if not row["testable"]:
            out.append(
                FindingResult(
                    hypothesis_id=row["id"],
                    title=row["title"],
                    status="not enough data",
                    effect=None,
                    ci_low=None,
                    ci_high=None,
                    p_raw=None,
                    p_adj=None,
                    n_obs=row["n_obs"],
                    statement=row["reason"],
                )
            )
            continue

        eff = float(row["effect"])
        p_raw = float(row["p_raw"])
        p_adj = p_adj_by_idx[idx]
        wording = row["wording"]

        if p_adj <= clear_q and abs(eff) >= min_eff:
            status = "clear pattern"
            statement = str(wording["positive"] if eff >= 0 else wording["negative"])
        elif p_raw <= possible_p:
            status = "possible, not conclusive"
            direction_text = str(wording["positive"] if eff >= 0 else wording["negative"])
            statement = f"Possible, not conclusive: {direction_text}"
        else:
            status = "no pattern found"
            statement = str(wording["none"])

        out.append(
            FindingResult(
                hypothesis_id=row["id"],
                title=row["title"],
                status=status,
                effect=eff,
                ci_low=float(row["ci_low"]),
                ci_high=float(row["ci_high"]),
                p_raw=p_raw,
                p_adj=p_adj,
                n_obs=row["n_obs"],
                statement=statement,
            )
        )
    return out
