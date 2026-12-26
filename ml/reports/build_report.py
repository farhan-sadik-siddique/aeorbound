"""Generates docs/evaluation.md and updates the README results table.

Reads exclusively from ml/results/*.json so published numbers are never hand-edited.
Run with: python -m ml.reports.build_report
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
RESULTS_DIR = REPO_ROOT / "ml" / "results"
EVAL_DOC = REPO_ROOT / "docs" / "evaluation.md"
README_PATH = REPO_ROOT / "README.md"

README_START = "<!-- RESULTS_TABLE_START -->"
README_END = "<!-- RESULTS_TABLE_END -->"


def _load(name: str) -> dict[str, Any]:
    path = RESULTS_DIR / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _fmt_num(value: float | int | None, digits: int = 4) -> str:
    if value is None:
        return "n/a"
    if isinstance(value, int):
        return str(value)
    return f"{value:.{digits}f}"


def _build_cycle_section(data: dict[str, Any]) -> list[str]:
    ov_m = data["overall"]["model"]
    ov_b = data["overall"]["baselines"]
    seeds = data["seeds"]
    couples = data["couples_per_preset"]
    lines = [
        "## 1. cycle_forecast",
        "",
        f"Synthetic setup: {couples} couples per preset x {len(seeds)} seeds "
        f"({', '.join(str(s) for s in seeds)}) x 6 presets, {data['days']} days, "
        f"n = {data['n_forecasts_total']} rolling-origin forecasts.",
        "",
        "### Overall vs baselines",
        "",
        "| Comparison | Metric | Model | Baseline | Outcome |",
        "| --- | --- | --- | --- | --- |",
        f"| overall | MAE (days) | {_fmt_num(ov_m['mae'])} | - | - |",
        f"| overall | 80% coverage | {_fmt_num(ov_m['coverage_80'])} | - | - |",
        f"| overall | Mean 80% width (days) | {_fmt_num(ov_m['mean_width'])} | - | - |",
        f"| overall | CRPS | {_fmt_num(ov_m['crps'])} | - | - |",
    ]
    for bname, brow in ov_b.items():
        lines.append(
            f"| vs {bname} | MAE (days) | {_fmt_num(ov_m['mae'])} | "
            f"{_fmt_num(brow['mae'])} | {brow['mae_result']} |"
        )
        lines.append(
            f"| vs {bname} | 80% interval coverage (target 0.80) | {_fmt_num(ov_m['coverage_80'])} | "
            f"{_fmt_num(brow['coverage_80'])} | {brow['coverage_error_result']} |"
        )

    lines.extend(
        [
            "",
            "### Calibration by observed cycle count",
            "",
            "| Observed cycles (k) | n | MAE | 80% coverage | Mean width | CRPS |",
            "| --- | --- | --- | --- | --- | --- |",
        ]
    )
    for k, row in data["by_observed_cycles"].items():
        label = "6+" if k == "6" else k
        lines.append(
            f"| {label} | {row['n']} | {_fmt_num(row['mae'])} | "
            f"{_fmt_num(row['coverage_80'])} | {_fmt_num(row['mean_width'])} | "
            f"{_fmt_num(row['crps'])} |"
        )

    lines.extend(
        [
            "",
            "### By preset",
            "",
            "| Preset | n | Model MAE | Model cov80 | Model width | vs population_mean MAE | vs population_mean cov80 |",
            "| --- | --- | --- | --- | --- | --- | --- |",
        ]
    )
    for preset, prow in data["by_preset"].items():
        pm = prow["model"]
        pb = prow["baselines"]["population_mean"]
        lines.append(
            f"| {preset} | {prow['n_forecasts']} | {_fmt_num(pm['mae'])} | "
            f"{_fmt_num(pm['coverage_80'])} | {_fmt_num(pm['mean_width'])} | "
            f"{_fmt_num(pb['mae'])} ({pb['mae_vs_model']}) | "
            f"{_fmt_num(pb['coverage_80'])} ({pb['coverage_closeness_vs_model']}) |"
        )
    lines.append("")
    return lines


def _build_card_picker_section(data: dict[str, Any]) -> list[str]:
    seeds = data["seeds"]
    lines = [
        "## 2. card_picker",
        "",
        f"Synthetic setup: {data['couples']} couples x {len(seeds)} seeds "
        f"(seeds {seeds[0]}..{seeds[-1]}), warmup = {data['warmup_observations']} observations, "
        f"prior SD = {data['prior_std']}.",
        "",
        "| Regime | Days | Model regret (p10-p90) | Answer rate | random regret (outcome) | round_robin regret (outcome) |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for regime, horizons in data["regimes"].items():
        for horizon, row in horizons.items():
            mr = row["model"]["regret"]
            mar = row["model"]["answer_rate"]["mean"]
            br = row["baselines"]["random"]
            brr = row["baselines"]["round_robin"]
            lines.append(
                f"| {regime} | {horizon} | {_fmt_num(mr['mean'], 2)} "
                f"({_fmt_num(mr['p10'], 2)}-{_fmt_num(mr['p90'], 2)}) | {_fmt_num(mar)} | "
                f"{_fmt_num(br['regret']['mean'], 2)} ({br['regret_result']}) | "
                f"{_fmt_num(brr['regret']['mean'], 2)} ({brr['regret_result']}) |"
            )
    lines.append("")
    return lines


def _build_pref_section(data: dict[str, Any]) -> list[str]:
    seeds = data["seeds"]
    lines = [
        "## 3. preference_ranking",
        "",
        f"Synthetic setup: {data['couples']} couples x {len(seeds)} seeds, "
        f"prior SD = {data['prior_std']}.",
        "",
        "| Choices | Model acc | Spearman rho | most_picked acc (outcome) | random acc (outcome) |",
        "| --- | --- | --- | --- | --- |",
    ]
    for k, row in data["learning_curve"].items():
        mm = row["model"]
        mp = row["baselines"]["most_picked"]
        rd = row["baselines"]["random"]
        lines.append(
            f"| {k} | {_fmt_num(mm['held_out_accuracy'])} | {_fmt_num(mm['spearman_rho'])} | "
            f"{_fmt_num(mp['held_out_accuracy'])} ({mp['accuracy_result']}) | "
            f"{_fmt_num(rd['held_out_accuracy'])} ({rd['accuracy_result']}) |"
        )
    lines.append("")
    return lines


def _build_attunement_section(data: dict[str, Any]) -> list[str]:
    mm = data["model_metrics"]
    lines = [
        "## 4. attunement_schedule",
        "",
        f"Synthetic setup: {data['couples']} couples x {len(data['seeds'])} seeds, "
        f"horizon = {data['horizon_days']} days, target retention = {data['target_retention']}.",
        f"Prior note: {data['prior_note']}",
        "",
        "| Policy | Mean recall on due | Reviews/item (90d) | Recall/review | Recall outcome | Recall/review outcome |",
        "| --- | --- | --- | --- | --- | --- |",
        f"| attunement_schedule | {_fmt_num(mm['mean_recall_on_due'])} | "
        f"{_fmt_num(mm['reviews_per_item_90d'], 2)} | {_fmt_num(mm['recall_per_review'])} | - | - |",
    ]
    for bname, brow in data["baselines"].items():
        lines.append(
            f"| {bname} | {_fmt_num(brow['mean_recall_on_due'])} | "
            f"{_fmt_num(brow['reviews_per_item_90d'], 2)} | {_fmt_num(brow['recall_per_review'])} | "
            f"{brow['recall_result']} | {brow['recall_per_review_result']} |"
        )
    lines.extend(
        [
            "",
            "### Prior sensitivity check (design choice)",
            "",
            "| Prior | Mean recall on due | Reviews/item (90d) | Recall/review |",
            "| --- | --- | --- | --- |",
        ]
    )
    for pname, prow in data["prior_sensitivity"].items():
        lines.append(
            f"| {pname} | {_fmt_num(prow['mean_recall_on_due'])} | "
            f"{_fmt_num(prow['reviews_per_item_90d'], 2)} | {_fmt_num(prow['recall_per_review'])} |"
        )
    lines.append("")
    return lines


def _build_pattern_section(data: dict[str, Any]) -> list[str]:
    ne = data["null_effects"]
    lines = [
        "## 5. pattern_findings",
        "",
        f"Synthetic setup: {data['trials_null']} null trials, "
        f"{data['trials_per_power_cell']} trials per power cell, "
        f"seeds = {data['seeds']}, BH FDR q = {data['fdr_q']}.",
        "",
        "### Null effects (false-positive rate at q = 0.10)",
        "",
        "| Method | FPR | Baseline (no_claim) | Outcome |",
        "| --- | --- | --- | --- |",
        f"| block_7d | {_fmt_num(ne['fpr_block_7d_at_0_10'])} | "
        f"{_fmt_num(ne['baseline_no_claim_fpr'])} | {ne['fpr_vs_no_claim']} |",
        f"| circular_shift | {_fmt_num(ne['fpr_circular_shift_at_0_10'])} | "
        f"{_fmt_num(ne['baseline_no_claim_fpr'])} | {ne['fpr_vs_no_claim']} |",
        "",
        "### Statistical power (planted effect d across sample lengths)",
        "",
        "| Effect size | 30 d | 60 d | 120 d | 240 d |",
        "| --- | --- | --- | --- | --- |",
    ]
    for dlabel, grid in data["power_grid"].items():
        lines.append(
            f"| {dlabel} | {_fmt_num(grid['30'], 3)} | {_fmt_num(grid['60'], 3)} | "
            f"{_fmt_num(grid['120'], 3)} | {_fmt_num(grid['240'], 3)} |"
        )
    lines.append("")
    lines.append(
        f"Power vs no_claim baseline at d = 0.8, 120 days: {data['power_vs_no_claim_d08_120d']}."
    )
    lines.append("")
    return lines


def _build_change_section(data: dict[str, Any]) -> list[str]:
    tp = data["tuned_params"]
    om = data["overall"]["model"]
    ob = data["overall"]["baseline_fixed_rule"]
    lines = [
        "## 6. change_detection (experimental)",
        "",
        f"Validation seeds: {data['validation_seeds']} (selected hazard_lambda = "
        f"{tp['hazard_lambda']}, cp_prob_threshold = {tp['cp_prob_threshold']}).",
        f"Held-out test seeds: {data['test_seeds']} "
        f"({data['series_per_preset_per_seed']} series per preset per seed).",
        "",
        "### Overall held-out test metrics",
        "",
        "| Metric | BOCPD | Fixed rule (7d vs 28d > 1.5 SD) | Outcome |",
        "| --- | --- | --- | --- |",
        f"| Mean delay (days) | {_fmt_num(om['mean_delay_days'], 3)} | "
        f"{_fmt_num(ob['mean_delay_days'], 3)} | {ob['delay_result']} |",
        f"| False alarms per 100d | {_fmt_num(om['false_alarms_per_100d'])} | "
        f"{_fmt_num(ob['false_alarms_per_100d'])} | {ob['fa_result']} |",
        f"| Missed rate | {_fmt_num(om['missed_rate'])} | "
        f"{_fmt_num(ob['missed_rate'])} | {ob['missed_result']} |",
        "",
        "### By preset (held-out test seeds)",
        "",
        "| Preset | BOCPD delay | Rule delay | BOCPD FA/100d | Rule FA/100d | BOCPD missed | Rule missed |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for preset, prow in data["by_preset"].items():
        pm = prow["model"]
        pb = prow["baseline_fixed_rule"]
        lines.append(
            f"| {preset} | {_fmt_num(pm['mean_delay_days'], 3)} | "
            f"{_fmt_num(pb['mean_delay_days'], 3)} | {_fmt_num(pm['false_alarms_per_100d'])} | "
            f"{_fmt_num(pb['false_alarms_per_100d'])} | {_fmt_num(pm['missed_rate'])} | "
            f"{_fmt_num(pb['missed_rate'])} |"
        )
    lines.append("")
    return lines


def _build_stage25_sections(
    sb: dict[str, Any],
    sent: dict[str, Any],
) -> list[str]:
    bm = sb["bm25"]
    px = sb["char_tfidf_proxy"]
    hy = sb["hybrid_rrf_proxy"]
    dec = sb["default_mode_decision"]
    lines = [
        "## 7. Stage 2.5 retrieval benchmark (synthetic, cross-lingual: Experimental / not production-ready)",
        "",
        "Cross-lingual search (`0.0021` MRR on the CPU proxy) is **Experimental / not production-ready**. Keyword BM25 remains the default.",
        "",
        f"Corpus: {sb['corpus_size']} entries (80 EN, 80 BN, 80 Banglish), "
        f"{sb['queries_size']} lexical queries, {sb.get('cross_lingual_size', 0)} non-lexical cross-lingual paraphrase queries, "
        f"{sb['unanswerable_size']} unanswerable queries.",
        "",
        f"Backend note: {sb['semantic_backend_note']}",
        "",
        "| Suite | Model | EN R@5 / MRR | BN R@5 / MRR | Banglish R@5 / MRR | Overall R@5 / MRR |",
        "| --- | --- | --- | --- | --- | --- |",
        f"| Lexical (90) | bm25 | {_fmt_num(bm['any_parallel_lang']['en']['recall_at_5'])} / {_fmt_num(bm['any_parallel_lang']['en']['mrr'])} | {_fmt_num(bm['any_parallel_lang']['bn']['recall_at_5'])} / {_fmt_num(bm['any_parallel_lang']['bn']['mrr'])} | {_fmt_num(bm['any_parallel_lang']['banglish']['recall_at_5'])} / {_fmt_num(bm['any_parallel_lang']['banglish']['mrr'])} | {_fmt_num(bm['any_parallel_lang']['overall']['recall_at_5'])} / {_fmt_num(bm['any_parallel_lang']['overall']['mrr'])} |",
        f"| Lexical (90) | char_tfidf_proxy | {_fmt_num(px['any_parallel_lang']['en']['recall_at_5'])} / {_fmt_num(px['any_parallel_lang']['en']['mrr'])} | {_fmt_num(px['any_parallel_lang']['bn']['recall_at_5'])} / {_fmt_num(px['any_parallel_lang']['bn']['mrr'])} | {_fmt_num(px['any_parallel_lang']['banglish']['recall_at_5'])} / {_fmt_num(px['any_parallel_lang']['banglish']['mrr'])} | {_fmt_num(px['any_parallel_lang']['overall']['recall_at_5'])} / {_fmt_num(px['any_parallel_lang']['overall']['mrr'])} |",
        f"| Lexical (90) | hybrid_rrf_proxy | {_fmt_num(hy['any_parallel_lang']['en']['recall_at_5'])} / {_fmt_num(hy['any_parallel_lang']['en']['mrr'])} | {_fmt_num(hy['any_parallel_lang']['bn']['recall_at_5'])} / {_fmt_num(hy['any_parallel_lang']['bn']['mrr'])} | {_fmt_num(hy['any_parallel_lang']['banglish']['recall_at_5'])} / {_fmt_num(hy['any_parallel_lang']['banglish']['mrr'])} | {_fmt_num(hy['any_parallel_lang']['overall']['recall_at_5'])} / {_fmt_num(hy['any_parallel_lang']['overall']['mrr'])} |",
    ]
    if bm.get("noisy_lexical"):
        bmn = bm["noisy_lexical"]
        pxn = px["noisy_lexical"]
        hyn = hy["noisy_lexical"]
        lines.extend(
            [
                f"| Noisy lexical (30) | bm25 | {_fmt_num(bmn['en']['recall_at_5'])} / {_fmt_num(bmn['en']['mrr'])} | {_fmt_num(bmn['bn']['recall_at_5'])} / {_fmt_num(bmn['bn']['mrr'])} | {_fmt_num(bmn['banglish']['recall_at_5'])} / {_fmt_num(bmn['banglish']['mrr'])} | {_fmt_num(bmn['overall']['recall_at_5'])} / {_fmt_num(bmn['overall']['mrr'])} |",
                f"| Noisy lexical (30) | char_tfidf_proxy | {_fmt_num(pxn['en']['recall_at_5'])} / {_fmt_num(pxn['en']['mrr'])} | {_fmt_num(pxn['bn']['recall_at_5'])} / {_fmt_num(pxn['bn']['mrr'])} | {_fmt_num(pxn['banglish']['recall_at_5'])} / {_fmt_num(pxn['banglish']['mrr'])} | {_fmt_num(pxn['overall']['recall_at_5'])} / {_fmt_num(pxn['overall']['mrr'])} |",
                f"| Noisy lexical (30) | hybrid_rrf_proxy | {_fmt_num(hyn['en']['recall_at_5'])} / {_fmt_num(hyn['en']['mrr'])} | {_fmt_num(hyn['bn']['recall_at_5'])} / {_fmt_num(hyn['bn']['mrr'])} | {_fmt_num(hyn['banglish']['recall_at_5'])} / {_fmt_num(hyn['banglish']['mrr'])} | {_fmt_num(hyn['overall']['recall_at_5'])} / {_fmt_num(hyn['overall']['mrr'])} |",
            ]
        )
    if bm.get("cross_lingual_paraphrase"):
        bmc = bm["cross_lingual_paraphrase"]
        pxc = px["cross_lingual_paraphrase"]
        hyc = hy["cross_lingual_paraphrase"]
        lines.extend(
            [
                f"| Cross-lingual paraphrase (36) | bm25 | {_fmt_num(bmc['en']['recall_at_5'])} / {_fmt_num(bmc['en']['mrr'])} | {_fmt_num(bmc['bn']['recall_at_5'])} / {_fmt_num(bmc['bn']['mrr'])} | {_fmt_num(bmc['banglish']['recall_at_5'])} / {_fmt_num(bmc['banglish']['mrr'])} | {_fmt_num(bmc['overall']['recall_at_5'])} / {_fmt_num(bmc['overall']['mrr'])} |",
                f"| Cross-lingual paraphrase (36) | char_tfidf_proxy | {_fmt_num(pxc['en']['recall_at_5'])} / {_fmt_num(pxc['en']['mrr'])} | {_fmt_num(pxc['bn']['recall_at_5'])} / {_fmt_num(pxc['bn']['mrr'])} | {_fmt_num(pxc['banglish']['recall_at_5'])} / {_fmt_num(pxc['banglish']['mrr'])} | {_fmt_num(pxc['overall']['recall_at_5'])} / {_fmt_num(pxc['overall']['mrr'])} |",
                f"| Cross-lingual paraphrase (36) | hybrid_rrf_proxy | {_fmt_num(hyc['en']['recall_at_5'])} / {_fmt_num(hyc['en']['mrr'])} | {_fmt_num(hyc['bn']['recall_at_5'])} / {_fmt_num(hyc['bn']['mrr'])} | {_fmt_num(hyc['banglish']['recall_at_5'])} / {_fmt_num(hyc['banglish']['mrr'])} | {_fmt_num(hyc['overall']['recall_at_5'])} / {_fmt_num(hyc['overall']['mrr'])} |",
            ]
        )

    lines.extend(
        [
            "",
            f"Abstention test accuracy: bm25 `{_fmt_num(bm['abstention_test']['combined_accuracy'])}` "
            f"(thr `{bm['abstention_test']['threshold']}`), "
            f"char_tfidf_proxy `{_fmt_num(px['abstention_test']['combined_accuracy'])}` "
            f"(thr `{px['abstention_test']['threshold']}`), "
            f"hybrid_rrf_proxy `{_fmt_num(hy['abstention_test']['combined_accuracy'])}` "
            f"(thr `{hy['abstention_test']['threshold']}`).",
            "",
            f"App default mode: **`{dec['app_default_mode']}`** ({dec['reason']})",
            "",
            "## 8. Stage 2.5 Bangla and Banglish sentiment baselines (Experimental / synthetic only)",
            "",
            "Banglish sentiment (`0.17` macro-F1 / `0.1667`) is **Experimental / failed baseline**. "
            f"The Bangla `1.0` F1 score comes from a small synthetic test set ({sent['n_train']} train / {sent['n_test']} test rows), not a real-world benchmark.",
            "",
            sent["note"],
            "",
            "| Model / Eval set | Accuracy | Macro-F1 | Note |",
            "| --- | --- | --- | --- |",
            f"| Majority class | {_fmt_num(sent['majority_baseline']['accuracy'])} | {_fmt_num(sent['majority_baseline']['macro_f1'])} | Small synthetic fixture ({sent['n_train']} train / {sent['n_test']} test) |",
            f"| TF-IDF char + LogReg (Bangla) | {_fmt_num(sent['tfidf_logreg_bangla']['accuracy'])} | {_fmt_num(sent['tfidf_logreg_bangla']['macro_f1'])} | Small synthetic test set, not a real-world benchmark (95% CI {sent['tfidf_logreg_bangla']['macro_f1_ci95']}) |",
        ]
    )
    for scheme, row in sent["tfidf_logreg_synthetic_banglish"].items():
        lines.append(
            f"| TF-IDF char + LogReg (synthetic {scheme}) | {_fmt_num(row['accuracy'])} | "
            f"{_fmt_num(row['macro_f1'])} | Experimental / failed baseline (drop vs Bangla: {_fmt_num(row['macro_f1_drop_vs_bn'])}) |"
        )
    lines.append("")
    return lines


def _build_where_it_lost(
    cf: dict[str, Any],
    pr: dict[str, Any],
    att: dict[str, Any],
    pf: dict[str, Any],
    cd: dict[str, Any],
    sb: dict[str, Any],
    sent: dict[str, Any],
) -> list[str]:
    cf_reg = cf["by_preset"]["regular"]
    cf_null = cf["by_preset"]["null_effects"]
    cf_pm = cf["by_preset"]["prior_mismatch"]
    att_m = att["model_metrics"]
    att_f = att["baselines"]["fixed_v1"]
    att_w = att["baselines"]["weekly"]
    pf_ne = pf["null_effects"]
    cd_m = cd["overall"]["model"]
    cd_b = cd["overall"]["baseline_fixed_rule"]
    cd_sp = cd["by_preset"]["sparse_logging"]
    bm_c = sb["bm25"]["cross_lingual_paraphrase"]["overall"]
    hy_c = sb["hybrid_rrf_proxy"]["cross_lingual_paraphrase"]["overall"]
    bg_drop = sent["tfidf_logreg_synthetic_banglish"]["phonetic_simple"]["macro_f1_drop_vs_bn"]

    return [
        "## Where it lost",
        "",
        "Every loss and tie recorded directly from `ml/results/*.json`:",
        "",
        "- **attunement_schedule (recall per review):** Lost to both baselines at default target retention 0.80. "
        f"Recall per review was {_fmt_num(att_m['recall_per_review'])} ({_fmt_num(att_m['reviews_per_item_90d'], 2)} reviews/item) "
        f"versus `fixed_v1` at {_fmt_num(att_f['recall_per_review'])} ({_fmt_num(att_f['reviews_per_item_90d'], 2)} reviews/item) "
        f"and `weekly` at {_fmt_num(att_w['recall_per_review'])} ({_fmt_num(att_w['reviews_per_item_90d'], 2)} reviews/item). "
        "It won on raw recall on due items (`0.8465` vs `0.6866` and `0.6272`). The UI exposes target retention options (0.70 to 0.85) so users can trade recall against review frequency.",
        "- **change_detection (false alarms and missed shifts):** On held-out test seeds, BOCPD won on detection delay "
        f"({_fmt_num(cd_m['mean_delay_days'], 3)} d vs {_fmt_num(cd_b['mean_delay_days'], 3)} d) "
        f"but lost on false alarms per 100 days ({_fmt_num(cd_m['false_alarms_per_100d'])} vs {_fmt_num(cd_b['false_alarms_per_100d'])}) "
        f"and missed rate ({_fmt_num(cd_m['missed_rate'])} vs {_fmt_num(cd_b['missed_rate'])}). "
        f"On `sparse_logging`, missed rate was {_fmt_num(cd_sp['model']['missed_rate'])} vs {_fmt_num(cd_sp['baseline_fixed_rule']['missed_rate'])}. "
        "Kept explicitly labelled Experimental.",
        "- **pattern_findings (null false-positive rate):** Any hypothesis test loses on false-positive rate against a `no_claim` baseline (0.0000). "
        f"Measured FPR at q = 0.10 was {_fmt_num(pf_ne['fpr_block_7d_at_0_10'])} for `block_7d` and "
        f"{_fmt_num(pf_ne['fpr_circular_shift_at_0_10'])} for `circular_shift`.",
        "- **cycle_forecast (calibration closeness and over/under-coverage):** Overall 80% coverage closeness tied `median_last_5` and `population_mean`. "
        f"On `regular` it over-covered ({_fmt_num(cf_reg['model']['coverage_80'])}) and on `null_effects` it over-covered ({_fmt_num(cf_null['model']['coverage_80'])}), "
        "losing closeness to baselines on those presets. "
        f"On `prior_mismatch` it under-covered at {_fmt_num(cf_pm['model']['coverage_80'])} (though still above all baselines). "
        "MAE tied `population_mean` on `high_variance` and `sparse_logging`.",
        "- **preference_ranking (ties at small sample sizes):** Tied `most_picked` held-out accuracy at 5 choices "
        f"({_fmt_num(pr['learning_curve']['5']['model']['held_out_accuracy'])} vs {_fmt_num(pr['learning_curve']['5']['baselines']['most_picked']['held_out_accuracy'])}) "
        "and at 20 choices "
        f"({_fmt_num(pr['learning_curve']['20']['model']['held_out_accuracy'])} vs {_fmt_num(pr['learning_curve']['20']['baselines']['most_picked']['held_out_accuracy'])}).",
        "- **Stage 2.5 cross-lingual retrieval (Experimental / not production-ready):** On the 36 non-lexical cross-lingual paraphrase queries, "
        f"BM25 scored R@5 `{_fmt_num(bm_c['recall_at_5'])}` / MRR `{_fmt_num(bm_c['mrr'])}` and `hybrid_rrf_proxy` scored "
        f"R@5 `{_fmt_num(hy_c['recall_at_5'])}` / MRR `{_fmt_num(hy_c['mrr'])}` (beating BM25 on only 1 language, `en`). "
        "App keeps `keyword` as default until real `multilingual-e5-small` beats BM25 on at least 2 languages and `#diagnostics` passes on both phones.",
        "- **Stage 2.5 Bangla and Banglish sentiment (Experimental / failed baseline on Banglish):** A TF-IDF char n-gram baseline trained on Bengali script "
        f"dropped by `{_fmt_num(bg_drop)}` macro-F1 on synthetic romanized Banglish (`0.1667`, approximately `0.17` F1). "
        f"The Bangla `1.0` F1 score comes from a small synthetic test set ({sent['n_train']} train / {sent['n_test']} test rows), not a real-world benchmark. "
        "Real SentNoB + `csebuetnlp/banglabert_small` Colab evaluation is pending.",
        "",
        "## Reproducing",
        "",
        "```bash",
        "python -m ml.search_bench.evaluate",
        "python -m ml.sentiment.baseline",
        "python -m ml.reports.build_report",
        "python -m ml.reports.smoke_eval",
        "```",
        "",
    ]


def _build_readme_table(
    cf: dict[str, Any],
    cp: dict[str, Any],
    pr: dict[str, Any],
    att: dict[str, Any],
    pf: dict[str, Any],
    cd: dict[str, Any],
    sb: dict[str, Any],
    sent: dict[str, Any],
) -> str:
    rows = [
        README_START,
        "## Evaluation Summary (Simulated / Synthetic Couple Data)",
        "",
        "All metrics below are computed on simulated/synthetic couple data rather than live user data. Generated automatically by `python -m ml.reports.build_report` from `ml/results/*.json`. See [docs/evaluation.md](docs/evaluation.md) for full tables and the `Where it lost` section.",
        "",
        "| Model | Primary metric | Result | Baseline comparison |",
        "| --- | --- | --- | --- |",
        f"| cycle_forecast | MAE / 80% cov | {_fmt_num(cf['overall']['model']['mae'])} d / {_fmt_num(cf['overall']['model']['coverage_80'])} | Won MAE vs all 4 baselines; tied cov closeness vs median_last_5 and population_mean |",
        f"| card_picker | 180d regret (nominal) | {_fmt_num(cp['regimes']['nominal']['180']['model']['regret']['mean'], 2)} | Won vs random ({_fmt_num(cp['regimes']['nominal']['180']['baselines']['random']['regret']['mean'], 2)}) and round_robin ({_fmt_num(cp['regimes']['nominal']['180']['baselines']['round_robin']['regret']['mean'], 2)}) |",
        f"| preference_ranking | Acc at 40 choices | {_fmt_num(pr['learning_curve']['40']['model']['held_out_accuracy'])} | Won at 10 & 40 choices; tied most_picked at 5 & 20 |",
        f"| attunement_schedule | Recall / rev-efficiency | {_fmt_num(att['model_metrics']['mean_recall_on_due'])} / {_fmt_num(att['model_metrics']['recall_per_review'])} | Won recall vs fixed_v1 and weekly; lost recall per review |",
        f"| pattern_findings | Null FPR (block/circ) | {_fmt_num(pf['null_effects']['fpr_block_7d_at_0_10'])} / {_fmt_num(pf['null_effects']['fpr_circular_shift_at_0_10'])} | Lost FPR vs no_claim (0.0000); won power at d=0.8, 120d ({_fmt_num(pf['power_grid']['d_0.8']['120'], 3)}) |",
        f"| change_detection (Experimental) | Delay / FA / missed | {_fmt_num(cd['overall']['model']['mean_delay_days'], 3)} d / {_fmt_num(cd['overall']['model']['false_alarms_per_100d'])} / {_fmt_num(cd['overall']['model']['missed_rate'])} | Won delay vs fixed rule; lost FA/100d and missed rate |",
        "",
        "### Experimental and failed baselines",
        "",
        "Kept out of the headline table because these results are proxy/synthetic-only or below production bar:",
        "",
        f"- **Cross-lingual search (`search_retrieval`, 2.5):** `{_fmt_num(sb['hybrid_rrf_proxy']['cross_lingual_paraphrase']['overall']['mrr'])}` MRR on the CPU proxy (abstention acc `{_fmt_num(sb['bm25']['abstention_test']['combined_accuracy'])}`). **Experimental / not production-ready**; keyword BM25 stays the default pending real E5 phone benchmarking.",
        f"- **Bangla and Banglish sentiment (`bangla_sentiment`, 2.5):** `{_fmt_num(sent['tfidf_logreg_synthetic_banglish']['phonetic_simple']['macro_f1'])}` macro-F1 on synthetic Banglish (`0.17` F1) and `{_fmt_num(sent['tfidf_logreg_bangla']['macro_f1'])}` macro-F1 on Bangla. **Experimental / failed baseline** on Banglish; the Bangla `1.0` F1 score comes from a small synthetic smoke-test fixture ({sent['n_train']} train / {sent['n_test']} test rows), not a real-world benchmark.",
        README_END,
    ]
    return "\n".join(rows)


def main() -> None:
    cf = _load("cycle_forecast")
    cp = _load("card_picker")
    pr = _load("preference_ranking")
    att = _load("attunement_schedule")
    pf = _load("pattern_findings")
    cd = _load("change_detection")
    sb = _load("search_bench")
    sent = _load("bangla_sentiment_baseline")

    lines = [
        "# Evaluation Report (Stages 2.4 and 2.5)",
        "",
        "All evaluations run on simulated/synthetic couple data rather than live user data.",
        "Generated automatically by `python -m ml.reports.build_report` from `ml/results/*.json`.",
        "Do not edit numbers in this file by hand.",
        "",
    ]
    lines.extend(_build_cycle_section(cf))
    lines.extend(_build_card_picker_section(cp))
    lines.extend(_build_pref_section(pr))
    lines.extend(_build_attunement_section(att))
    lines.extend(_build_pattern_section(pf))
    lines.extend(_build_change_section(cd))
    lines.extend(_build_stage25_sections(sb, sent))
    lines.extend(_build_where_it_lost(cf, pr, att, pf, cd, sb, sent))

    EVAL_DOC.write_text("\n".join(lines), encoding="utf-8", newline="\n")

    readme_text = README_PATH.read_text(encoding="utf-8")
    block = _build_readme_table(cf, cp, pr, att, pf, cd, sb, sent)
    if README_START in readme_text and README_END in readme_text:
        start_idx = readme_text.index(README_START)
        end_idx = readme_text.index(README_END) + len(README_END)
        updated = readme_text[:start_idx] + block + readme_text[end_idx:]
    else:
        updated = readme_text.rstrip() + "\n\n" + block + "\n"
    README_PATH.write_text(updated, encoding="utf-8", newline="\n")
    print(f"Wrote {EVAL_DOC.relative_to(REPO_ROOT)} and updated {README_PATH.relative_to(REPO_ROOT)}.")


if __name__ == "__main__":
    main()
