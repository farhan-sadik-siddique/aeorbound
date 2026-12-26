"""Bayesian Online Change-Point Detection (Adams & MacKay 2007) with NIG prior.

Uses Normal-Inverse-Gamma conjugate updates yielding Student-t predictive
densities and a constant hazard rate H = 1 / hazard_lambda.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass

from scipy.special import gammaln


@dataclass(frozen=True)
class ChangeDetectionResult:
    detected_indices: list[int]
    cp_probabilities: list[float]
    latest_shift_points: float | None
    latest_window_days: int
    statement: str


def _student_t_logpdf(x: float, df: float, loc: float, scale: float) -> float:
    s = max(scale, 1e-6)
    z = (x - loc) / s
    c = gammaln(0.5 * (df + 1.0)) - gammaln(0.5 * df) - 0.5 * math.log(df * math.pi)
    return c - math.log(s) - 0.5 * (df + 1.0) * math.log1p((z * z) / df)


def describe_change(
    series: Sequence[float],
    detected_indices: Sequence[int],
    metric_label: str,
) -> tuple[float | None, int, str]:
    """Strictly neutral, descriptive wording with no diagnosis, labels, or advice."""
    n = len(series)
    if n < 14 or not detected_indices:
        return None, 0, f"No sustained shift detected in your recent {metric_label} ratings."
    last_cp = detected_indices[-1]
    if last_cp < 5 or n - last_cp < 5:
        return None, 0, f"No sustained shift detected in your recent {metric_label} ratings."
    before = series[max(0, last_cp - 28) : last_cp]
    after = series[last_cp:]
    if len(before) < 5 or len(after) < 5:
        return None, 0, f"No sustained shift detected in your recent {metric_label} ratings."
    diff = (sum(after) / len(after)) - (sum(before) / len(before))
    if abs(diff) < 0.5:
        return None, 0, f"No sustained shift detected in your recent {metric_label} ratings."
    direction = "higher" if diff > 0 else "lower"
    mag = round(abs(diff), 1)
    days_after = len(after)
    return (
        diff,
        days_after,
        f"Your {metric_label} has averaged about {mag:.1f} points {direction} over the last {days_after} days than before.",
    )


def bocpd_detect(
    series: Sequence[float],
    *,
    metric_label: str = "energy",
    hazard_lambda: float = 120.0,
    cp_prob_threshold: float = 0.25,
    mu0: float = 5.5,
    kappa0: float = 1.0,
    alpha0: float = 2.0,
    beta0: float = 2.5,
    min_run_before_alert: int = 10,
    cooldown_days: int = 14,
) -> ChangeDetectionResult:
    """Run BOCPD on a 1D series, returning short-run-length mass alerts."""
    n = len(series)
    if n == 0:
        return ChangeDetectionResult([], [], None, 0, "Not enough data yet.")

    h = 1.0 / max(hazard_lambda, 2.0)
    log_h = math.log(h)
    log_1mh = math.log(1.0 - h)

    # Sufficient statistics for each run length r = 0..t
    mu = [mu0]
    kappa = [kappa0]
    alpha = [alpha0]
    beta = [beta0]
    log_r = [0.0]  # log P(r_0 = 0 | empty)

    cp_probs: list[float] = []
    detected: list[int] = []
    last_alert = -cooldown_days - 1

    for t, x in enumerate(series):
        # 1. Predictive probability under each existing run length.
        log_pred: list[float] = []
        for i in range(len(mu)):
            df = 2.0 * alpha[i]
            scale = math.sqrt((beta[i] * (kappa[i] + 1.0)) / (alpha[i] * kappa[i]))
            log_pred.append(_student_t_logpdf(x, df, mu[i], scale))

        # 2. Growth and change-point log joint probabilities.
        max_lp = max(log_r[i] + log_pred[i] for i in range(len(log_r)))
        log_growth = [log_r[i] + log_pred[i] + log_1mh for i in range(len(log_r))]
        # logsumexp for changepoint mass
        cp_sum = sum(math.exp(log_r[i] + log_pred[i] - max_lp) for i in range(len(log_r)))
        log_cp = max_lp + math.log(max(cp_sum, 1e-300)) + log_h

        new_log_r = [log_cp, *log_growth]
        m_new = max(new_log_r)
        norm = m_new + math.log(sum(math.exp(v - m_new) for v in new_log_r))
        log_r = [v - norm for v in new_log_r]

        # 3. Short-run-length mass P(r_t <= 5) indicates a recent shift settled in.
        short_mass = sum(math.exp(log_r[i]) for i in range(min(6, len(log_r))))
        cp_probs.append(short_mass)

        if (
            t >= min_run_before_alert
            and short_mass >= cp_prob_threshold
            and (t - last_alert) >= cooldown_days
        ):
            detected.append(t)
            last_alert = t

        # 4. Update NIG sufficient statistics for all run lengths.
        new_mu = [mu0]
        new_kappa = [kappa0]
        new_alpha = [alpha0]
        new_beta = [beta0]
        for i in range(len(mu)):
            kn = kappa[i] + 1.0
            mn = (kappa[i] * mu[i] + x) / kn
            an = alpha[i] + 0.5
            bn = beta[i] + (kappa[i] * (x - mu[i]) ** 2) / (2.0 * kn)
            new_mu.append(mn)
            new_kappa.append(kn)
            new_alpha.append(an)
            new_beta.append(bn)
        mu, kappa, alpha, beta = new_mu, new_kappa, new_alpha, new_beta

    shift, days_after, statement = describe_change(series, detected, metric_label)
    return ChangeDetectionResult(
        detected_indices=detected,
        cp_probabilities=cp_probs,
        latest_shift_points=shift,
        latest_window_days=days_after,
        statement=statement,
    )


def fixed_rule_detect(
    series: Sequence[float],
    *,
    recent_days: int = 7,
    baseline_days: int = 28,
    sd_threshold: float = 1.5,
    cooldown_days: int = 14,
) -> list[int]:
    """Baseline rule: mean of last 7 days vs prior 28 days > 1.5 SD apart."""
    detected: list[int] = []
    last_alert = -cooldown_days - 1
    for t in range(recent_days + baseline_days, len(series) + 1):
        end_idx = t
        recent = series[end_idx - recent_days : end_idx]
        base = series[end_idx - recent_days - baseline_days : end_idx - recent_days]
        mean_r = sum(recent) / len(recent)
        mean_b = sum(base) / len(base)
        var_b = sum((v - mean_b) ** 2 for v in base) / max(len(base) - 1, 1)
        sd_b = math.sqrt(max(var_b, 1e-6))
        if abs(mean_r - mean_b) / sd_b > sd_threshold and (end_idx - 1 - last_alert) >= cooldown_days:
            detected.append(end_idx - 1)
            last_alert = end_idx - 1
    return detected
