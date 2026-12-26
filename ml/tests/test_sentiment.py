from ml.sentiment.banglish import SCHEMES, romanize_bangla, romanize_with_noise
from ml.sentiment.baseline import run_synthetic_baseline


def test_romanization_schemes_produce_ascii_text() -> None:
    sample = "বৃষ্টির বিকেলে আমরা একসাথে চা খেয়েছি।"
    for scheme in SCHEMES:
        out = romanize_bangla(sample, scheme=scheme)
        assert out.strip()
        assert all(ord(ch) < 128 for ch in out)
        noisy_a = romanize_with_noise(sample, scheme=scheme, seed=42, noise_rate=0.2)
        noisy_b = romanize_with_noise(sample, scheme=scheme, seed=42, noise_rate=0.2)
        assert noisy_a == noisy_b


def test_synthetic_sentiment_baseline_report_structure() -> None:
    report = run_synthetic_baseline(write_results=False)
    assert report["dataset_type"] == "synthetic_smoke_fixture"
    assert set(report["tfidf_logreg_synthetic_banglish"].keys()) == set(SCHEMES)
    assert 0.0 <= report["majority_baseline"]["macro_f1"] <= 1.0
    assert 0.0 <= report["tfidf_logreg_bangla"]["macro_f1"] <= 1.0
    lo, hi = report["tfidf_logreg_bangla"]["macro_f1_ci95"]
    assert 0.0 <= lo <= hi <= 1.0
    for scheme in SCHEMES:
        assert "macro_f1_drop_vs_bn" in report["tfidf_logreg_synthetic_banglish"][scheme]
