"""Bayesian logistic regression with Laplace approximation and Thompson sampling."""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from ml.common.prng import PCG32

FEATURE_NAMES: tuple[str, ...] = (
    "intercept",
    "deck_depth",
    "deck_comfort",
    "deck_play",
    "intensity_centered",
    "has_matching_tag",
    "is_weekend",
    "low_energy",
    "days_since_shown_scaled",
)


def sigmoid(z: float) -> float:
    if z >= 0.0:
        ez = math.exp(-min(z, 35.0))
        return 1.0 / (1.0 + ez)
    ez = math.exp(max(z, -35.0))
    return ez / (1.0 + ez)


@dataclass(frozen=True)
class CardPickerPosterior:
    mean: list[float]
    cov: list[list[float]]
    std: list[float]
    n_obs: int
    iterations: int


def fit_laplace_logistic(
    X: Sequence[Sequence[float]],
    y: Sequence[float],
    *,
    prior_std: float = 1.5,
    max_iter: int = 25,
    tol: float = 1e-8,
) -> CardPickerPosterior:
    """Fit Bayesian logistic regression N(0, prior_std^2 I) via Newton-Raphson Laplace."""
    if len(X) == 0:
        d = len(FEATURE_NAMES)
        var = prior_std * prior_std
        cov = np.eye(d, dtype=float) * var
        return CardPickerPosterior(
            mean=[0.0] * d,
            cov=cov.tolist(),
            std=[prior_std] * d,
            n_obs=0,
            iterations=0,
        )

    Xm = np.asarray(X, dtype=float)
    yv = np.asarray(y, dtype=float)
    _, d = Xm.shape
    prior_prec = np.eye(d, dtype=float) / (prior_std * prior_std)
    w = np.zeros(d, dtype=float)

    iters = 0
    for step in range(1, max_iter + 1):
        iters = step
        logits = np.clip(Xm @ w, -35.0, 35.0)
        probs = 1.0 / (1.0 + np.exp(-logits))
        grad = Xm.T @ (probs - yv) + prior_prec @ w
        weights_diag = np.maximum(probs * (1.0 - probs), 1e-8)
        hess = (Xm.T * weights_diag) @ Xm + prior_prec
        delta = np.linalg.solve(hess, grad)
        w = w - delta
        if float(np.max(np.abs(delta))) < tol:
            break

    logits = np.clip(Xm @ w, -35.0, 35.0)
    probs = 1.0 / (1.0 + np.exp(-logits))
    weights_diag = np.maximum(probs * (1.0 - probs), 1e-8)
    hess = (Xm.T * weights_diag) @ Xm + prior_prec
    cov = np.linalg.inv(hess)
    # Symmetrize to remove tiny floating-point asymmetry.
    cov = 0.5 * (cov + cov.T)
    std = np.sqrt(np.maximum(np.diag(cov), 1e-12))

    return CardPickerPosterior(
        mean=[float(v) for v in w],
        cov=[[float(c) for c in row] for row in cov],
        std=[float(s) for s in std],
        n_obs=int(len(y)),
        iterations=iters,
    )


def cholesky_lower(mat: np.ndarray) -> np.ndarray:
    """Standard lower Cholesky matching the TypeScript implementation."""
    n = mat.shape[0]
    L = np.zeros((n, n), dtype=float)
    for i in range(n):
        for j in range(i + 1):
            s = float(mat[i, j])
            for k in range(j):
                s -= L[i, k] * L[j, k]
            if i == j:
                L[i, j] = math.sqrt(max(s, 1e-12))
            else:
                L[i, j] = s / L[j, j]
    return L


def sample_thompson_weights(posterior: CardPickerPosterior, rng: PCG32) -> list[float]:
    mean = np.asarray(posterior.mean, dtype=float)
    cov = np.asarray(posterior.cov, dtype=float)
    L = cholesky_lower(cov)
    z = np.asarray([rng.next_normal() for _ in range(mean.size)], dtype=float)
    sample = mean + L @ z
    return [float(v) for v in sample]


def select_card_thompson(
    candidates: Sequence[Sequence[float]],
    posterior: CardPickerPosterior,
    rng: PCG32,
) -> tuple[int, list[float]]:
    w_draw = sample_thompson_weights(posterior, rng)
    w_arr = np.asarray(w_draw, dtype=float)
    scores = [sigmoid(float(np.dot(x, w_arr))) for x in candidates]
    best_idx = int(np.argmax(scores))
    return best_idx, scores
