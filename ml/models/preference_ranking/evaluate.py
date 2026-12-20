"""Generate preference_ranking parity JSON and cross-validated learning-curve evaluation."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.metrics import accuracy, compare_metric, spearman_rank_corr
from ml.common.prng import PCG32
from ml.common.results import write_evaluation_result
from ml.models.preference_ranking.model import fit_bradley_terry


def _simulate_choices(
    rng: PCG32,
    item_ids: list[str],
    utilities: dict[str, float],
    n_choices: int,
    offered_size: int = 3,
) -> list[tuple[list[str], str]]:
    choices: list[tuple[list[str], str]] = []
    for _ in range(n_choices):
        idxs = rng.sample_indices(len(item_ids), offered_size, replace=False)
        offered = [item_ids[i] for i in idxs]
        vals = np.asarray([utilities[oid] for oid in offered], dtype=float)
        vals = vals - np.max(vals)
        probs = np.exp(vals)
        probs = probs / np.sum(probs)
        u = rng.next_float()
        acc = 0.0
        chosen_pos = len(offered) - 1
        for pos, pr in enumerate(probs):
            acc += float(pr)
            if u <= acc:
                chosen_pos = pos
                break
        choices.append((offered, offered[chosen_pos]))
    return choices


def evaluate_preference_ranking(
    *,
    couples: int = 60,
    seeds: tuple[int, ...] = (1, 2, 3, 4, 5),
    train_sizes: tuple[int, ...] = (5, 10, 20, 40),
    test_choices: int = 30,
) -> dict[str, Any]:
    item_ids = [f"opt_{i}" for i in range(6)]
    prior_std = 1.5
    learning_curve: dict[str, Any] = {}

    for train_n in train_sizes:
        bt_accs: list[float] = []
        mp_accs: list[float] = []
        rd_accs: list[float] = []
        bt_rhos: list[float] = []
        mp_rhos: list[float] = []

        per_seed = max(1, couples // len(seeds))
        for seed in seeds:
            for c_idx in range(per_seed):
                rng = PCG32(seed * 10000 + c_idx * 100 + train_n)
                utils = {iid: rng.next_normal() * 1.1 for iid in item_ids}
                train = _simulate_choices(rng, item_ids, utils, train_n, offered_size=3)
                test = _simulate_choices(rng, item_ids, utils, test_choices, offered_size=3)

                fit = fit_bradley_terry(train, prior_std=prior_std)
                bt_scores = {row.item_id: row.score for row in fit.items}
                pick_counts: dict[str, int] = {iid: 0 for iid in item_ids}
                for _offered, chosen in train:
                    pick_counts[chosen] += 1

                y_true: list[str] = []
                y_bt: list[str] = []
                y_mp: list[str] = []
                y_rd: list[str] = []
                for offered, chosen in test:
                    y_true.append(chosen)
                    y_bt.append(max(offered, key=lambda oid: (bt_scores.get(oid, 0.0), oid)))
                    y_mp.append(max(offered, key=lambda oid: (pick_counts.get(oid, 0), oid)))
                    y_rd.append(offered[rng.next_int(len(offered))])

                bt_accs.append(accuracy(y_true, y_bt))
                mp_accs.append(accuracy(y_true, y_mp))
                rd_accs.append(accuracy(y_true, y_rd))

                true_vec = [utils[iid] for iid in item_ids]
                bt_vec = [bt_scores.get(iid, 0.0) for iid in item_ids]
                mp_vec = [float(pick_counts[iid]) for iid in item_ids]
                rho_bt = spearman_rank_corr(true_vec, bt_vec)
                rho_mp = spearman_rank_corr(true_vec, mp_vec)
                if rho_bt is not None:
                    bt_rhos.append(rho_bt)
                if rho_mp is not None:
                    mp_rhos.append(rho_mp)

        m_acc = float(np.mean(bt_accs))
        mp_acc = float(np.mean(mp_accs))
        rd_acc = float(np.mean(rd_accs))
        m_rho = float(np.mean(bt_rhos)) if bt_rhos else 0.0
        mp_rho = float(np.mean(mp_rhos)) if mp_rhos else 0.0

        learning_curve[str(train_n)] = {
            "couples": len(bt_accs),
            "model": {
                "held_out_accuracy": round(m_acc, 4),
                "spearman_rho": round(m_rho, 4),
            },
            "baselines": {
                "most_picked": {
                    "held_out_accuracy": round(mp_acc, 4),
                    "spearman_rho": round(mp_rho, 4),
                    "accuracy_result": compare_metric(m_acc, mp_acc, higher_is_better=True, tie_tol=0.01),
                },
                "random": {
                    "held_out_accuracy": round(rd_acc, 4),
                    "accuracy_result": compare_metric(m_acc, rd_acc, higher_is_better=True, tie_tol=0.01),
                },
            },
        }

    return {
        "model": "preference_ranking",
        "couples": couples,
        "seeds": list(seeds),
        "prior_std": prior_std,
        "learning_curve": learning_curve,
    }


def write_parity_json() -> dict[str, Any]:
    cases_raw = [
        (
            "clear_leader",
            [
                (["cafe", "park", "movie"], "cafe"),
                (["cafe", "dinner", "walk"], "cafe"),
                (["cafe", "movie", "walk"], "cafe"),
                (["cafe", "park", "dinner"], "cafe"),
                (["cafe", "park", "movie"], "cafe"),
                (["park", "movie"], "park"),
                (["park", "walk"], "park"),
                (["movie", "walk"], "movie"),
            ],
        ),
        (
            "close_tie",
            [
                (["a", "b", "c"], "a"),
                (["a", "b", "c"], "b"),
                (["a", "b", "c"], "c"),
            ],
        ),
    ]
    cases = []
    for name, choices in cases_raw:
        fit = fit_bradley_terry(choices, prior_std=1.5)
        cases.append(
            {
                "name": name,
                "choices": [{"offered": off, "chosen": ch} for off, ch in choices],
                "items": [
                    {
                        "item_id": r.item_id,
                        "score": r.score,
                        "std": r.std,
                        "prob_beats_next": r.prob_beats_next,
                        "label": r.label,
                    }
                    for r in fit.items
                ],
            }
        )

    payload = {
        "schema_version": 1,
        "model": "preference_ranking",
        "prior_std": 1.5,
        "score_tolerance": 1e-6,
        "prob_tolerance": 1e-4,
        "cases": cases,
    }
    out_path = Path(__file__).resolve().parents[3] / "shared" / "parity" / "preference_ranking.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload


def main() -> None:
    write_parity_json()
    results = evaluate_preference_ranking()
    out_path = write_evaluation_result("preference_ranking", results)
    print(f"preference_ranking evaluation written to {out_path}")
    print(json.dumps(results["learning_curve"], indent=2))


if __name__ == "__main__":
    main()
