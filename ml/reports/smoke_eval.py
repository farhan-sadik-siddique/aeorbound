"""Fast 5-couple Stage 2.4 evaluation smoke check for CI.

Runs every pure-Python model on 5 synthetic couples (no MCMC/JAX compile overhead)
and verifies all outputs are finite and well-formed.
"""

from __future__ import annotations

import math

import numpy as np

from ml.common.prng import PCG32
from ml.models.attunement_schedule.model import fit_half_life_posterior
from ml.models.card_picker.model import fit_laplace_logistic, sample_thompson_weights
from ml.models.change_detection.model import bocpd_detect
from ml.models.cycle_forecast.model import fit_grid_posterior
from ml.models.pattern_findings.model import run_pattern_findings
from ml.models.preference_ranking.model import fit_bradley_terry
from ml.pipeline.features import build_features
from ml.simulator.engine import generate_dataset


def main() -> None:
    rng = PCG32(202607)
    n_couples = 5

    for idx in range(n_couples):
        events, _truth = generate_dataset(
            seed=100 + idx,
            couples=1,
            days=90,
            preset="habit_change",
        )
        tables = build_features(events)

        # 1. cycle_forecast (grid posterior)
        cycles_df = tables["cycles"]
        lengths = [float(x) for x in cycles_df["length"].dropna().tolist() if 10 <= x <= 90]
        if lengths:
            cf = fit_grid_posterior(lengths)
            assert math.isfinite(cf.median_days)
            assert cf.low_80_days <= cf.median_days <= cf.high_80_days

        # 2. card_picker
        X = np.array([[1.0, float(i % 2), float(idx % 2)] for i in range(20)], dtype=float)
        y = np.array([1.0 if i % 3 != 0 else 0.0 for i in range(20)], dtype=float)
        post = fit_laplace_logistic(X, y)
        draw = sample_thompson_weights(post, rng)
        assert len(draw) == 3 and all(math.isfinite(v) for v in draw)

        # 3. preference_ranking
        choices = [(["a", "b", "c"], "a" if i % 2 == 0 else "b") for i in range(8)]
        bt = fit_bradley_terry(choices)
        assert len(bt.items) == 3 and math.isfinite(bt.items[0].score)

        # 4. attunement_schedule
        att = fit_half_life_posterior([(1.0, True), (3.0, True), (7.0, False)], target_retention=0.8)
        assert att.next_interval_days >= 1 and math.isfinite(att.posterior_median_h)

        # 5. pattern_findings
        pulse_df = tables["daily_pulse"]
        first_person = pulse_df["person"].iloc[0]
        mine = pulse_df[pulse_df["person"] == first_person].sort_values("date")
        mood_vals = [float(v) for v in mine["mood"].tolist()]
        energy_vals = [float(v) for v in mine["energy"].tolist()]
        findings = run_pattern_findings(
            {
                "h1_mood_energy_same_day": {"allowed": True, "x": mood_vals, "y": energy_vals},
            },
            seed=200 + idx,
            permutations_override=99,
            bootstrap_override=100,
        )
        assert len(findings) == 8

        # 6. change_detection
        cd = bocpd_detect(energy_vals, metric_label="energy", hazard_lambda=120.0, cp_prob_threshold=0.3)
        assert len(cd.cp_probabilities) == len(energy_vals)
        assert all(math.isfinite(p) for p in cd.cp_probabilities)

    print(f"Smoke evaluation passed across {n_couples} couples and all 6 Stage 2.4 models.")


if __name__ == "__main__":
    main()
