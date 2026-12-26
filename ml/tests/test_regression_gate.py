import copy

from ml.reports.check_regression import collect_current_metrics, evaluate_regression


def test_current_metrics_pass_regression_gate() -> None:
    current = collect_current_metrics()
    baseline = copy.deepcopy(current)
    assert evaluate_regression(baseline, current) == []


def test_regression_gate_catches_metric_drop_and_baseline_flip() -> None:
    baseline = collect_current_metrics()
    regressed = copy.deepcopy(baseline)
    regressed["metrics"]["cycle_forecast.mae"]["value"] += 1.0
    regressed["metrics"]["card_picker.regret_180d"]["status_vs_baseline"] = "lost"

    failures = evaluate_regression(baseline, regressed)
    assert any("cycle_forecast.mae" in f for f in failures)
    assert any("BASELINE FLIP card_picker.regret_180d" in f for f in failures)
