"""Evaluates BM25, a lightweight character n-gram dense proxy, and Hybrid RRF
on the synthetic Stage 2.5 retrieval benchmark.

Note:
- Keeps ml/requirements.txt fast for CI (pure Python + NumPy, no torch/transformers).
- Explicitly labels the lightweight vector baseline as `char_tfidf_proxy` so it is
  never confused with `multilingual-e5-small` (benchmarked in Task 2.5.4 / Colab).
"""

from __future__ import annotations

import json
import math
import random
import re
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "ml" / "data" / "search_bench"
RESULTS_PATH = REPO_ROOT / "ml" / "results" / "search_bench.json"

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
ZW_RE = re.compile(r"[\u200c\u200d]")
WS_RE = re.compile(r"\s+")
TOKEN_RE = re.compile(r"[\w\u0980-\u09ff]+", re.UNICODE)


def normalize_search_key(text: str) -> str:
    s = unicodedata.normalize("NFC", text).translate(BN_DIGITS)
    s = ZW_RE.sub("", s).lower()
    return WS_RE.sub(" ", s).strip()


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(normalize_search_key(text))


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


class Bm25Retriever:
    def __init__(self, docs: list[dict[str, Any]], k1: float = 1.5, b: float = 0.75) -> None:
        self.docs = docs
        self.k1 = k1
        self.b = b
        self.tfs: list[Counter[str]] = []
        self.lens: list[int] = []
        df: Counter[str] = Counter()

        for d in docs:
            toks = tokenize(d["title"]) * 2 + tokenize(d["body"])
            cnt = Counter(toks)
            self.tfs.append(cnt)
            self.lens.append(len(toks))
            for tok in cnt:
                df[tok] += 1

        self.df = df
        self.n = len(docs)
        self.avg_len = sum(self.lens) / max(self.n, 1)

    def rank(self, query: str) -> list[tuple[str, float]]:
        q_terms = list(dict.fromkeys(tokenize(query)))
        scored: list[tuple[str, float]] = []
        for idx, d in enumerate(self.docs):
            score = 0.0
            tf_map = self.tfs[idx]
            dl = self.lens[idx]
            for term in q_terms:
                tf = tf_map.get(term, 0)
                if tf == 0:
                    continue
                doc_freq = self.df.get(term, 0)
                idf = math.log(1.0 + (self.n - doc_freq + 0.5) / (doc_freq + 0.5))
                denom = tf + self.k1 * (1.0 - self.b + self.b * dl / max(self.avg_len, 1.0))
                score += idf * ((tf * (self.k1 + 1.0)) / max(denom, 1e-9))
            scored.append((d["id"], score))
        scored.sort(key=lambda pair: (-pair[1], pair[0]))
        return scored


class CharNgramCosineProxy:
    """Fast CPU character n-gram TF-IDF cosine baseline (not multilingual-e5-small)."""

    def __init__(self, docs: list[dict[str, Any]], n_min: int = 3, n_max: int = 5) -> None:
        self.docs = docs
        self.n_min = n_min
        self.n_max = n_max

        doc_counts: list[Counter[str]] = []
        df: Counter[str] = Counter()
        for d in docs:
            cnt = self._ngrams(f"{d['title']} {d['body']}")
            doc_counts.append(cnt)
            for g in cnt:
                df[g] += 1

        n_docs = len(docs)
        self.vocab = {g: i for i, g in enumerate(sorted(df))}
        self.idf = np.array(
            [math.log((1.0 + n_docs) / (1.0 + df[g])) + 1.0 for g in sorted(df)],
            dtype=np.float32,
        )
        mat = np.zeros((n_docs, len(self.vocab)), dtype=np.float32)
        for row, cnt in enumerate(doc_counts):
            for g, v in cnt.items():
                col = self.vocab[g]
                mat[row, col] = float(1.0 + math.log(v)) * self.idf[col]
        norms = np.linalg.norm(mat, axis=1, keepdims=True)
        self.mat = mat / np.maximum(norms, 1e-9)

    def _ngrams(self, text: str) -> Counter[str]:
        norm = f" {normalize_search_key(text)} "
        cnt: Counter[str] = Counter()
        for n in range(self.n_min, self.n_max + 1):
            if len(norm) < n:
                continue
            for i in range(len(norm) - n + 1):
                cnt[norm[i : i + n]] += 1
        return cnt

    def rank(self, query: str) -> list[tuple[str, float]]:
        q_cnt = self._ngrams(query)
        vec = np.zeros(len(self.vocab), dtype=np.float32)
        for g, v in q_cnt.items():
            col = self.vocab.get(g)
            if col is not None:
                vec[col] = float(1.0 + math.log(v)) * self.idf[col]
        q_norm = float(np.linalg.norm(vec))
        if q_norm <= 1e-9:
            return [(d["id"], 0.0) for d in self.docs]
        sims = (self.mat @ (vec / q_norm)).tolist()
        pairs = [(self.docs[i]["id"], float(sims[i])) for i in range(len(self.docs))]
        pairs.sort(key=lambda pair: (-pair[1], pair[0]))
        return pairs


def reciprocal_rank_fusion(
    list_a: list[tuple[str, float]],
    list_b: list[tuple[str, float]],
    k: int = 60,
) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for rank_idx, (doc_id, raw_score) in enumerate(list_a):
        if raw_score > 0:
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank_idx + 1)
    for rank_idx, (doc_id, raw_score) in enumerate(list_b):
        if raw_score > 0:
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank_idx + 1)
    out = sorted(scores.items(), key=lambda pair: (-pair[1], pair[0]))
    return out


def _score_metrics(
    queries: list[dict[str, Any]],
    rank_fn: Any,
    use_same_lang: bool = False,
) -> dict[str, Any]:
    per_lang: dict[str, dict[str, list[float]]] = {
        "en": {"r5": [], "mrr": []},
        "bn": {"r5": [], "mrr": []},
        "banglish": {"r5": [], "mrr": []},
    }
    for q in queries:
        ranked = [doc_id for doc_id, score in rank_fn(q["text"]) if score > 0]
        rel = {q["same_lang_id"]} if use_same_lang else set(q["relevant_ids"])
        hit5 = 1.0 if any(doc_id in rel for doc_id in ranked[:5]) else 0.0
        rr = 0.0
        for idx, doc_id in enumerate(ranked):
            if doc_id in rel:
                rr = 1.0 / (idx + 1)
                break
        per_lang[q["lang"]]["r5"].append(hit5)
        per_lang[q["lang"]]["mrr"].append(rr)

    summary: dict[str, Any] = {}
    all_r5: list[float] = []
    all_mrr: list[float] = []
    for lang, bucket in per_lang.items():
        r5 = sum(bucket["r5"]) / max(len(bucket["r5"]), 1)
        mrr = sum(bucket["mrr"]) / max(len(bucket["mrr"]), 1)
        summary[lang] = {"recall_at_5": round(r5, 4), "mrr": round(mrr, 4), "n": len(bucket["r5"])}
        all_r5.extend(bucket["r5"])
        all_mrr.extend(bucket["mrr"])
    summary["overall"] = {
        "recall_at_5": round(sum(all_r5) / max(len(all_r5), 1), 4),
        "mrr": round(sum(all_mrr) / max(len(all_mrr), 1), 4),
        "n": len(all_r5),
    }
    return summary


def _tune_abstention_threshold(
    val_ans: list[dict[str, Any]],
    val_unans: list[dict[str, Any]],
    score_fn: Any,
) -> float:
    ans_scores = [score_fn(q["text"]) for q in val_ans]
    unans_scores = [score_fn(q["text"]) for q in val_unans]
    all_pts = sorted(set(ans_scores + unans_scores + [0.0]))
    candidates = list(all_pts)
    for i in range(len(all_pts) - 1):
        candidates.append(0.5 * (all_pts[i] + all_pts[i + 1]))
    best_thr = 0.0
    best_acc = -1.0
    for thr in candidates:
        tp = sum(1 for s in unans_scores if s < thr)
        tn = sum(1 for s in ans_scores if s >= thr)
        acc = (tp + tn) / max(len(ans_scores) + len(unans_scores), 1)
        if acc > best_acc:
            best_acc = acc
            best_thr = thr
    return round(float(best_thr), 6)


def run_benchmark(write_results: bool = True) -> dict[str, Any]:
    corpus = load_jsonl(DATA_DIR / "corpus.jsonl")
    queries = load_jsonl(DATA_DIR / "queries.jsonl")
    unanswerable = load_jsonl(DATA_DIR / "unanswerable.jsonl")

    bm25 = Bm25Retriever(corpus)
    proxy = CharNgramCosineProxy(corpus)

    def hybrid_rank(q_text: str) -> list[tuple[str, float]]:
        return reciprocal_rank_fusion(bm25.rank(q_text)[:30], proxy.rank(q_text)[:30])

    def top_score(rank_fn: Any, q_text: str) -> float:
        res = rank_fn(q_text)
        return float(res[0][1]) if res else 0.0

    val_q = [q for q in queries if q["split"] == "val"]
    test_q = [q for q in queries if q["split"] == "test"]
    val_u = [u for u in unanswerable if u["split"] == "val"]
    test_u = [u for u in unanswerable if u["split"] == "test"]

    bm25_thr = _tune_abstention_threshold(val_q, val_u, lambda t: top_score(bm25.rank, t))
    proxy_thr = _tune_abstention_threshold(val_q, val_u, lambda t: top_score(proxy.rank, t))
    # RRF is scale-free (top-1 in both lists is always 2/61), so abstain using calibrated
    # underlying similarity: 0.5 * min(1, bm25 / bm25_scale) + 0.5 * cosine_proxy.
    bm25_scale = max([top_score(bm25.rank, q["text"]) for q in val_q] + [1.0])

    def hybrid_confidence(q_text: str) -> float:
        b = min(1.0, top_score(bm25.rank, q_text) / bm25_scale)
        p = top_score(proxy.rank, q_text)
        return 0.5 * b + 0.5 * p

    hybrid_thr = _tune_abstention_threshold(val_q, val_u, hybrid_confidence)

    def abstention_acc(score_fn: Any, thr: float) -> dict[str, float]:
        unans_ok = sum(1 for u in test_u if score_fn(u["text"]) < thr) / max(len(test_u), 1)
        ans_ok = sum(1 for q in test_q if score_fn(q["text"]) >= thr) / max(len(test_q), 1)
        combined = (
            sum(1 for u in test_u if score_fn(u["text"]) < thr)
            + sum(1 for q in test_q if score_fn(q["text"]) >= thr)
        ) / max(len(test_u) + len(test_q), 1)
        return {
            "threshold": thr,
            "unanswerable_abstain_rate": round(unans_ok, 4),
            "answerable_keep_rate": round(ans_ok, 4),
            "combined_accuracy": round(combined, 4),
        }

    cross_path = DATA_DIR / "cross_lingual.jsonl"
    cross_queries = load_jsonl(cross_path) if cross_path.exists() else []
    noisy_path = DATA_DIR / "noisy_lexical.jsonl"
    noisy_queries = load_jsonl(noisy_path) if noisy_path.exists() else []

    def _score_cross(rows: list[dict[str, Any]], rank_fn: Any) -> dict[str, Any]:
        buckets: dict[str, dict[str, list[float]]] = {
            "en": {"r5": [], "mrr": []},
            "bn": {"r5": [], "mrr": []},
            "banglish": {"r5": [], "mrr": []},
        }
        for q in rows:
            ranked = [doc_id for doc_id, score in rank_fn(q["text"]) if score > 0]
            target = q["target_id"]
            hit5 = 1.0 if target in ranked[:5] else 0.0
            rr = 0.0
            for idx, doc_id in enumerate(ranked):
                if doc_id == target:
                    rr = 1.0 / (idx + 1)
                    break
            buckets[q["lang"]]["r5"].append(hit5)
            buckets[q["lang"]]["mrr"].append(rr)
        out: dict[str, Any] = {}
        all_r5: list[float] = []
        all_mrr: list[float] = []
        for lang, b in buckets.items():
            out[lang] = {
                "recall_at_5": round(sum(b["r5"]) / max(len(b["r5"]), 1), 4),
                "mrr": round(sum(b["mrr"]) / max(len(b["mrr"]), 1), 4),
                "n": len(b["r5"]),
            }
            all_r5.extend(b["r5"])
            all_mrr.extend(b["mrr"])
        out["overall"] = {
            "recall_at_5": round(sum(all_r5) / max(len(all_r5), 1), 4),
            "mrr": round(sum(all_mrr) / max(len(all_mrr), 1), 4),
            "n": len(all_r5),
        }
        return out

    bm25_cross = _score_cross(cross_queries, bm25.rank) if cross_queries else None
    proxy_cross = _score_cross(cross_queries, proxy.rank) if cross_queries else None
    hybrid_cross = _score_cross(cross_queries, hybrid_rank) if cross_queries else None

    bm25_noisy = _score_cross(noisy_queries, bm25.rank) if noisy_queries else None
    proxy_noisy = _score_cross(noisy_queries, proxy.rank) if noisy_queries else None
    hybrid_noisy = _score_cross(noisy_queries, hybrid_rank) if noisy_queries else None

    langs_where_hybrid_beats_bm25: list[str] = []
    if bm25_cross and hybrid_cross:
        for lang in ("en", "bn", "banglish"):
            if (
                hybrid_cross[lang]["mrr"] > bm25_cross[lang]["mrr"]
                or hybrid_cross[lang]["recall_at_5"] > bm25_cross[lang]["recall_at_5"]
            ):
                langs_where_hybrid_beats_bm25.append(lang)

    results = {
        "benchmark": "search_bench_v1",
        "corpus_size": len(corpus),
        "queries_size": len(queries),
        "noisy_lexical_size": len(noisy_queries),
        "cross_lingual_size": len(cross_queries),
        "unanswerable_size": len(unanswerable),
        "semantic_backend_note": (
            "char_tfidf_proxy is a lightweight CPU character n-gram baseline that cannot "
            "measure multilingual-e5-small cross-lingual quality. Real multilingual-e5-small "
            "numbers require running ml/search_bench/bench_e5.py in Colab (and #diagnostics "
            "on both phones before changing the app default away from keyword)."
        ),
        "default_mode_decision": {
            "cpu_proxy_langs_beating_bm25": langs_where_hybrid_beats_bm25,
            "multilingual_e5_small_phone_bench_completed": False,
            "app_default_mode": "keyword",
            "reason": (
                "App keeps keyword search as default until real multilingual-e5-small "
                "beats BM25 on at least 2 languages AND phone #diagnostics checks pass."
            ),
        },
        "bm25": {
            "any_parallel_lang": _score_metrics(queries, bm25.rank, use_same_lang=False),
            "same_lang_exact": _score_metrics(queries, bm25.rank, use_same_lang=True),
            "noisy_lexical": bm25_noisy,
            "cross_lingual_paraphrase": bm25_cross,
            "abstention_test": abstention_acc(lambda t: top_score(bm25.rank, t), bm25_thr),
        },
        "char_tfidf_proxy": {
            "any_parallel_lang": _score_metrics(queries, proxy.rank, use_same_lang=False),
            "same_lang_exact": _score_metrics(queries, proxy.rank, use_same_lang=True),
            "noisy_lexical": proxy_noisy,
            "cross_lingual_paraphrase": proxy_cross,
            "abstention_test": abstention_acc(lambda t: top_score(proxy.rank, t), proxy_thr),
        },
        "hybrid_rrf_proxy": {
            "any_parallel_lang": _score_metrics(queries, hybrid_rank, use_same_lang=False),
            "same_lang_exact": _score_metrics(queries, hybrid_rank, use_same_lang=True),
            "noisy_lexical": hybrid_noisy,
            "cross_lingual_paraphrase": hybrid_cross,
            "abstention_test": abstention_acc(hybrid_confidence, hybrid_thr),
        },
    }

    if write_results:
        RESULTS_PATH.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8", newline="\n")
    return results


def sample_for_review(seed: int = 202625, count: int = 30) -> list[dict[str, Any]]:
    corpus = load_jsonl(DATA_DIR / "corpus.jsonl")
    rng = random.Random(seed)
    return rng.sample(corpus, k=min(count, len(corpus)))


def main() -> None:
    res = run_benchmark(write_results=True)
    print(json.dumps(res, indent=2))
    print("\n=== 30 random corpus samples for developer review ===")
    for item in sample_for_review():
        print(f"- [{item['id']}] ({item['source_table']}, {item['lang']}) {item['title']}: {item['body']}")


if __name__ == "__main__":
    main()
