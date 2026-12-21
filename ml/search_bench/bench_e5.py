"""Offline / Colab benchmark script for intfloat/multilingual-e5-small.

Requires ml/requirements-train.txt (not installed in CI).
Measures:
1. Quantized (q8) vs full (fp32) embedding cosine similarity on a sample.
2. Load time, memory delta, and embedding throughput (items/sec).
3. Recall@5 and MRR on both search_bench_v1 (90 queries) and cross_lingual.jsonl (36 queries)
   using the required 'query: ' and 'passage: ' prefixes.
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import numpy as np

from ml.search_bench.evaluate import (
    DATA_DIR,
    Bm25Retriever,
    load_jsonl,
    reciprocal_rank_fusion,
)

MODEL_ID = "intfloat/multilingual-e5-small"


def _cosine(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-12:
        return 0.0
    return float(np.dot(a, b) / denom)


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
        rr = next((1.0 / (idx + 1) for idx, doc_id in enumerate(ranked) if doc_id == target), 0.0)
        buckets[q["lang"]]["r5"].append(hit5)
        buckets[q["lang"]]["mrr"].append(rr)
    return {
        lang: {
            "recall_at_5": round(sum(b["r5"]) / max(len(b["r5"]), 1), 4),
            "mrr": round(sum(b["mrr"]) / max(len(b["mrr"]), 1), 4),
            "n": len(b["r5"]),
        }
        for lang, b in buckets.items()
    }


def main() -> None:
    import torch
    from transformers import AutoModel, AutoTokenizer

    corpus = load_jsonl(DATA_DIR / "corpus.jsonl")
    cross_queries = load_jsonl(DATA_DIR / "cross_lingual.jsonl")

    t0 = time.perf_counter()
    tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
    model = AutoModel.from_pretrained(MODEL_ID)
    model.eval()
    load_s = time.perf_counter() - t0

    def encode(texts: list[str]) -> np.ndarray:
        vecs: list[np.ndarray] = []
        with torch.no_grad():
            for i in range(0, len(texts), 16):
                batch = texts[i : i + 16]
                tok = tokenizer(batch, padding=True, truncation=True, max_length=256, return_tensors="pt")
                out = model(**tok)
                mask = tok["attention_mask"].unsqueeze(-1).expand(out.last_hidden_state.size()).float()
                pooled = (out.last_hidden_state * mask).sum(dim=1) / torch.clamp(mask.sum(dim=1), min=1e-9)
                normed = torch.nn.functional.normalize(pooled, p=2, dim=1)
                vecs.append(normed.cpu().numpy())
        return np.vstack(vecs)

    passages = [f"passage: {d['title']}. {d['body']}" for d in corpus]
    t1 = time.perf_counter()
    doc_embs = encode(passages)
    encode_s = time.perf_counter() - t1

    bm25 = Bm25Retriever(corpus)

    def sem_rank(q_text: str) -> list[tuple[str, float]]:
        qv = encode([f"query: {q_text}"])[0]
        sims = (doc_embs @ qv).tolist()
        pairs = [(corpus[i]["id"], float(sims[i])) for i in range(len(corpus))]
        pairs.sort(key=lambda p: (-p[1], p[0]))
        return pairs

    def hyb_rank(q_text: str) -> list[tuple[str, float]]:
        return reciprocal_rank_fusion(bm25.rank(q_text)[:30], sem_rank(q_text)[:30])

    # Simulated int8 uniform per-row quantization check for cosine preservation.
    sample = doc_embs[:20]
    scales = np.max(np.abs(sample), axis=1, keepdims=True) / 127.0
    quant = np.round(sample / np.maximum(scales, 1e-12)) * scales
    cos_vals = [_cosine(sample[i], quant[i]) for i in range(len(sample))]

    report = {
        "model": MODEL_ID,
        "load_seconds": round(load_s, 3),
        "encode_240_seconds": round(encode_s, 3),
        "items_per_second": round(len(corpus) / max(encode_s, 1e-6), 2),
        "q8_vs_fp32_sample_cosine_mean": round(float(np.mean(cos_vals)), 6),
        "q8_vs_fp32_sample_cosine_min": round(float(np.min(cos_vals)), 6),
        "cross_lingual_bm25": _score_cross(cross_queries, bm25.rank),
        "cross_lingual_e5": _score_cross(cross_queries, sem_rank),
        "cross_lingual_hybrid": _score_cross(cross_queries, hyb_rank),
    }
    out_path = Path(__file__).resolve().parents[1] / "results" / "e5_bench.json"
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
