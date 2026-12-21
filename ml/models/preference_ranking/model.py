"""Bradley-Terry MAP preference ranking with Gaussian prior on log-strengths.

Multi-way choice_made events expand into pairwise comparisons: the chosen item
beats every other offered item in the set.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from scipy.special import ndtr


@dataclass(frozen=True)
class RankedOption:
    item_id: str
    score: float
    std: float
    prob_beats_next: float | None
    label: str | None


@dataclass(frozen=True)
class PreferenceRankingResult:
    items: list[RankedOption]
    n_choices: int
    n_pairs: int
    iterations: int


def _sigmoid(z: float) -> float:
    if z >= 0.0:
        ez = math.exp(-min(z, 35.0))
        return 1.0 / (1.0 + ez)
    ez = math.exp(max(z, -35.0))
    return ez / (1.0 + ez)


def expand_choices_to_pairs(choices: Sequence[tuple[Sequence[str], str]]) -> tuple[list[str], list[tuple[int, int]]]:
    item_set: set[str] = set()
    for offered, chosen in choices:
        item_set.add(chosen)
        for oid in offered:
            item_set.add(oid)
    items = sorted(item_set)
    idx_map = {item: i for i, item in enumerate(items)}
    pairs: list[tuple[int, int]] = []
    for offered, chosen in choices:
        wi = idx_map[chosen]
        seen_losers: set[int] = set()
        for oid in offered:
            li = idx_map[oid]
            if li != wi and li not in seen_losers:
                seen_losers.add(li)
                pairs.append((wi, li))
    return items, pairs


def fit_bradley_terry(
    choices: Sequence[tuple[Sequence[str], str]],
    *,
    prior_std: float = 1.5,
    max_iter: int = 40,
    tol: float = 1e-8,
) -> PreferenceRankingResult:
    items, pairs = expand_choices_to_pairs(choices)
    k = len(items)
    if k == 0:
        return PreferenceRankingResult(items=[], n_choices=len(choices), n_pairs=0, iterations=0)

    prior_prec = 1.0 / (prior_std * prior_std)
    theta = np.zeros(k, dtype=float)
    iters = 0

    for step in range(1, max_iter + 1):
        iters = step
        grad = prior_prec * theta
        hess = np.eye(k, dtype=float) * prior_prec
        for wi, li in pairs:
            diff = theta[wi] - theta[li]
            p = _sigmoid(diff)
            wt = max(p * (1.0 - p), 1e-8)
            grad[wi] -= 1.0 - p
            grad[li] += 1.0 - p
            hess[wi, wi] += wt
            hess[li, li] += wt
            hess[wi, li] -= wt
            hess[li, wi] -= wt
        delta = np.linalg.solve(hess, grad)
        theta = theta - delta
        # Re-center log-strengths around zero for identifiability.
        theta = theta - float(np.mean(theta))
        if float(np.max(np.abs(delta))) < tol:
            break

    hess = np.eye(k, dtype=float) * prior_prec
    for wi, li in pairs:
        p = _sigmoid(float(theta[wi] - theta[li]))
        wt = max(p * (1.0 - p), 1e-8)
        hess[wi, wi] += wt
        hess[li, li] += wt
        hess[wi, li] -= wt
        hess[li, wi] -= wt

    cov = np.linalg.inv(hess)
    cov = 0.5 * (cov + cov.T)

    order = sorted(range(k), key=lambda idx: (-theta[idx], items[idx]))
    ranked: list[RankedOption] = []
    for pos, idx in enumerate(order):
        sd = math.sqrt(max(float(cov[idx, idx]), 1e-12))
        prob_next: float | None = None
        label: str | None = None
        if pos + 1 < len(order):
            nxt = order[pos + 1]
            diff_mean = float(theta[idx] - theta[nxt])
            diff_var = float(cov[idx, idx] + cov[nxt, nxt] - 2.0 * cov[idx, nxt])
            diff_sd = math.sqrt(max(diff_var, 1e-12))
            prob_next = float(ndtr(diff_mean / diff_sd))
            # Exact spec rule: "clear lead" only when P(ordering) > 0.8
            label = "clear lead" if prob_next > 0.8 else "too close to call"
        ranked.append(
            RankedOption(
                item_id=items[idx],
                score=float(theta[idx]),
                std=sd,
                prob_beats_next=prob_next,
                label=label,
            )
        )

    return PreferenceRankingResult(
        items=ranked,
        n_choices=len(choices),
        n_pairs=len(pairs),
        iterations=iters,
    )
