"""Tests for the synthetic Stage 2.5 retrieval benchmark."""

from __future__ import annotations

import json
import re
from pathlib import Path

from ml.search_bench.evaluate import DATA_DIR, run_benchmark

ALLOWLIST = {
    "timeline_entries",
    "goodnight_notes",
    "weekly_reflections",
    "monthly_reviews",
    "agreements",
    "bucket_items",
    "love_jar_notes",
    "coupons",
    "milestones",
    "sealed_letters",
}
EMOJI_RE = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")


def _load(name: str) -> list[dict[str, object]]:
    path = Path(DATA_DIR) / name
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def test_search_bench_counts_and_privacy_hygiene() -> None:
    corpus = _load("corpus.jsonl")
    queries = _load("queries.jsonl")
    unanswerable = _load("unanswerable.jsonl")

    assert len(corpus) == 240
    assert sum(1 for r in corpus if r["lang"] == "en") == 80
    assert sum(1 for r in corpus if r["lang"] == "bn") == 80
    assert sum(1 for r in corpus if r["lang"] == "banglish") == 80
    assert all(r["source_table"] in ALLOWLIST for r in corpus)

    assert len(queries) == 90
    assert sum(1 for q in queries if q["lang"] == "en") == 30
    assert sum(1 for q in queries if q["lang"] == "bn") == 30
    assert sum(1 for q in queries if q["lang"] == "banglish") == 30
    assert len(unanswerable) == 20

    corpus_ids = {str(r["id"]) for r in corpus}
    for q in queries:
        for rel in q["relevant_ids"]:  # type: ignore[union-attr]
            assert rel in corpus_ids

    for fname in ("corpus.jsonl", "queries.jsonl", "noisy_lexical.jsonl", "unanswerable.jsonl"):
        raw = (Path(DATA_DIR) / fname).read_text(encoding="utf-8")
        assert "\u2014" not in raw
        assert not EMOJI_RE.search(raw)
        assert "!" not in raw

    noisy = _load("noisy_lexical.jsonl")
    assert len(noisy) == 30
    assert all(str(row["target_id"]) in corpus_ids for row in noisy)


def test_search_bench_evaluator_runs_cleanly() -> None:
    res = run_benchmark(write_results=False)
    assert res["corpus_size"] == 240
    assert res["queries_size"] == 90
    assert res["noisy_lexical_size"] == 30
    assert res["unanswerable_size"] == 20
    assert res["bm25"]["same_lang_exact"]["en"]["recall_at_5"] > 0.8
    assert res["bm25"]["same_lang_exact"]["bn"]["recall_at_5"] > 0.7
    assert res["bm25"]["same_lang_exact"]["banglish"]["recall_at_5"] > 0.8
    assert res["bm25"]["noisy_lexical"]["overall"]["recall_at_5"] < 1.0
    assert res["char_tfidf_proxy"]["noisy_lexical"]["overall"]["recall_at_5"] > res["bm25"]["noisy_lexical"]["overall"]["recall_at_5"]
    assert res["hybrid_rrf_proxy"]["abstention_test"]["combined_accuracy"] > 0.8
