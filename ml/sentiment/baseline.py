"""Lightweight sentiment baselines and evaluation helpers (NumPy only for CI).

Compares:
- Majority-class baseline
- TF-IDF character n-grams (3 to 5) + L2-regularized multinomial logistic regression
Reports:
- Macro-F1 and accuracy with bootstrap 95% intervals
- Per-class precision/recall/F1
- Synthetic Banglish drop across all 3 rule-based romanization schemes

Note: No raw SentNoB rows are committed to this repository. Running this module
directly evaluates on a small invented synthetic fixture solely to verify the
pipeline end to end in CI. Real SentNoB scores come from the Colab notebook
ml/notebooks/bangla_sentiment_colab.ipynb.
"""

from __future__ import annotations

import json
import math
import random
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np

from ml.sentiment.banglish import SCHEMES, romanize_with_noise

CLASSES = ("negative", "neutral", "positive")
REPO_ROOT = Path(__file__).resolve().parents[2]
RESULTS_PATH = REPO_ROOT / "ml" / "results" / "bangla_sentiment_baseline.json"


def _char_ngrams(text: str, n_min: int = 3, n_max: int = 5) -> Counter[str]:
    norm = f" {text.strip().lower()} "
    cnt: Counter[str] = Counter()
    for n in range(n_min, n_max + 1):
        if len(norm) < n:
            continue
        for i in range(len(norm) - n + 1):
            cnt[norm[i : i + n]] += 1
    return cnt


class CharTfidfVectorizer:
    def __init__(self, n_min: int = 3, n_max: int = 5, max_features: int = 4000) -> None:
        self.n_min = n_min
        self.n_max = n_max
        self.max_features = max_features
        self.vocab: dict[str, int] = {}
        self.idf: np.ndarray = np.zeros(0, dtype=np.float32)

    def fit_transform(self, texts: list[str]) -> np.ndarray:
        doc_counts = [_char_ngrams(t, self.n_min, self.n_max) for t in texts]
        df: Counter[str] = Counter()
        for cnt in doc_counts:
            for g in cnt:
                df[g] += 1
        top = [g for g, _ in sorted(df.items(), key=lambda kv: (-kv[1], kv[0]))[: self.max_features]]
        self.vocab = {g: i for i, g in enumerate(top)}
        n_docs = len(texts)
        self.idf = np.array(
            [math.log((1.0 + n_docs) / (1.0 + df[g])) + 1.0 for g in top],
            dtype=np.float32,
        )
        return self._encode(doc_counts)

    def transform(self, texts: list[str]) -> np.ndarray:
        doc_counts = [_char_ngrams(t, self.n_min, self.n_max) for t in texts]
        return self._encode(doc_counts)

    def _encode(self, doc_counts: list[Counter[str]]) -> np.ndarray:
        mat = np.zeros((len(doc_counts), len(self.vocab)), dtype=np.float32)
        for row, cnt in enumerate(doc_counts):
            for g, v in cnt.items():
                col = self.vocab.get(g)
                if col is not None:
                    mat[row, col] = (1.0 + math.log(v)) * self.idf[col]
        norms = np.linalg.norm(mat, axis=1, keepdims=True)
        return mat / np.maximum(norms, 1e-9)


class SoftmaxLogReg:
    def __init__(self, n_classes: int = 3, lr: float = 0.8, l2: float = 1e-3, epochs: int = 200) -> None:
        self.n_classes = n_classes
        self.lr = lr
        self.l2 = l2
        self.epochs = epochs
        self.W: np.ndarray | None = None
        self.b: np.ndarray | None = None

    @staticmethod
    def _softmax(logits: np.ndarray) -> np.ndarray:
        shifted = logits - np.max(logits, axis=1, keepdims=True)
        exps = np.exp(shifted)
        return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)

    def fit(self, X: np.ndarray, y: np.ndarray) -> None:
        n, d = X.shape
        self.W = np.zeros((d, self.n_classes), dtype=np.float32)
        self.b = np.zeros(self.n_classes, dtype=np.float32)
        Y = np.eye(self.n_classes, dtype=np.float32)[y]
        for _ in range(self.epochs):
            probs = self._softmax(X @ self.W + self.b)
            diff = (probs - Y) / max(n, 1)
            self.W -= self.lr * (X.T @ diff + self.l2 * self.W)
            self.b -= self.lr * np.sum(diff, axis=0)

    def predict(self, X: np.ndarray) -> np.ndarray:
        assert self.W is not None and self.b is not None
        probs = self._softmax(X @ self.W + self.b)
        return np.argmax(probs, axis=1)


def compute_metrics(y_true: list[int], y_pred: list[int]) -> dict[str, Any]:
    n = len(y_true)
    acc = sum(1 for a, b in zip(y_true, y_pred, strict=True) if a == b) / max(n, 1)
    per_class: dict[str, dict[str, float]] = {}
    f1s: list[float] = []
    for c_idx, c_name in enumerate(CLASSES):
        tp = sum(1 for yt, yp in zip(y_true, y_pred, strict=True) if yt == c_idx and yp == c_idx)
        fp = sum(1 for yt, yp in zip(y_true, y_pred, strict=True) if yt != c_idx and yp == c_idx)
        fn = sum(1 for yt, yp in zip(y_true, y_pred, strict=True) if yt == c_idx and yp != c_idx)
        prec = tp / max(tp + fp, 1)
        rec = tp / max(tp + fn, 1)
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        per_class[c_name] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
        }
        f1s.append(f1)
    macro_f1 = sum(f1s) / len(CLASSES)
    return {
        "accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "per_class": per_class,
    }


def bootstrap_ci(
    y_true: list[int],
    y_pred: list[int],
    n_boot: int = 400,
    seed: int = 202625,
) -> dict[str, list[float]]:
    rng = random.Random(seed)
    n = len(y_true)
    f1_samples: list[float] = []
    acc_samples: list[float] = []
    for _ in range(n_boot):
        idxs = [rng.randrange(n) for _ in range(n)]
        bt = [y_true[i] for i in idxs]
        bp = [y_pred[i] for i in idxs]
        m = compute_metrics(bt, bp)
        f1_samples.append(m["macro_f1"])
        acc_samples.append(m["accuracy"])
    f1_samples.sort()
    acc_samples.sort()
    lo = int(0.025 * len(f1_samples))
    hi = min(len(f1_samples) - 1, int(0.975 * len(f1_samples)))
    return {
        "macro_f1_ci95": [round(f1_samples[lo], 4), round(f1_samples[hi], 4)],
        "accuracy_ci95": [round(acc_samples[lo], 4), round(acc_samples[hi], 4)],
    }


def _synthetic_smoke_dataset() -> tuple[list[str], list[int], list[str], list[int]]:
    train = [
        ("আজকের দিনটা খুব সুন্দর আর শান্ত ছিল", 2),
        ("একসাথে চা খেতে ভালো লেগেছে", 2),
        ("হাসিখুশি সকাল কেটেছে আজ", 2),
        ("খুব খুশি আর স্বস্তি লাগছে", 2),
        ("তোমার কথায় মন ভালো হয়ে গেল", 2),
        ("আজকের বিকেলটা দারুণ কাটল", 2),
        ("রাতের খাবারটা বেশ মজার ছিল", 2),
        ("ভালোবাসার কথা শুনে আনন্দ পেলাম", 2),
        ("আজ অফিসের কাজ শেষ করলাম", 1),
        ("বাজার থেকে সবজি আর চাল আনলাম", 1),
        ("সকাল আটটায় ঘুম থেকে উঠলাম", 1),
        ("রাস্তায় হালকা যানজট ছিল", 1),
        ("বইয়ের দুটি অধ্যায় পড়ে রেখেছি", 1),
        ("বিকেলে কাপড় ভাঁজ করেছি", 1),
        ("ট্রেন সময়মতো স্টেশনে পৌঁছেছে", 1),
        ("ফোনের চার্জ দিয়ে রেখেছি", 1),
        ("আজ খুব ক্লান্ত আর বিরক্ত লাগছে", 0),
        ("মন খারাপ হয়ে আছে সকাল থেকে", 0),
        ("কাজের চাপে একদম ভালো লাগছে না", 0),
        ("অযথা দেরি হওয়ায় কষ্ট পেলাম", 0),
        ("অনেক দুশ্চিন্তা আর অস্বস্তি হচ্ছে", 0),
        ("আজকের দিনটা খুব কঠিন ছিল", 0),
        ("ঘুম কম হওয়ায় মাথা ব্যথা করছে", 0),
        ("হতাশ লাগছে আজ সবকিছু নিয়ে", 0),
    ]
    test = [
        ("আজকের সন্ধ্যাটা খুব আনন্দময় ছিল", 2),
        ("একসাথে হেঁটে খুব ভালো লাগল", 2),
        ("স্বস্তি আর খুশি নিয়ে ঘুমাচ্ছি", 2),
        ("আজ সাধারণ একটি কাজ করেছি", 1),
        ("টেবিলে নোটবুক রেখে এসেছি", 1),
        ("দোকান থেকে দুধ কিনে আনলাম", 1),
        ("মন আজ বেশ খারাপ লাগছে", 0),
        ("খুব ক্লান্ত আর হতাশ লাগছে", 0),
        ("অনেক বিরক্তিকর দিন কেটেছে", 0),
    ]
    return (
        [t for t, _ in train],
        [y for _, y in train],
        [t for t, _ in test],
        [y for _, y in test],
    )


def run_synthetic_baseline(write_results: bool = True) -> dict[str, Any]:
    x_tr, y_tr, x_te, y_te = _synthetic_smoke_dataset()

    # Majority class baseline
    maj_label = Counter(y_tr).most_common(1)[0][0]
    maj_preds = [maj_label] * len(y_te)

    # TF-IDF char n-grams + logistic regression
    vec = CharTfidfVectorizer()
    X_tr = vec.fit_transform(x_tr)
    X_te = vec.transform(x_te)
    clf = SoftmaxLogReg()
    clf.fit(X_tr, np.array(y_tr, dtype=np.int64))
    bn_preds = clf.predict(X_te).tolist()

    bn_metrics = compute_metrics(y_te, bn_preds)
    bn_ci = bootstrap_ci(y_te, bn_preds)

    # Synthetic Banglish drop evaluation (explicitly labelled synthetic)
    banglish_eval: dict[str, Any] = {}
    for scheme in SCHEMES:
        noisy = [
            romanize_with_noise(text, scheme=scheme, seed=100 + idx, noise_rate=0.15)
            for idx, text in enumerate(x_te)
        ]
        preds = clf.predict(vec.transform(noisy)).tolist()
        m = compute_metrics(y_te, preds)
        banglish_eval[scheme] = {
            **m,
            "macro_f1_drop_vs_bn": round(m["macro_f1"] - bn_metrics["macro_f1"], 4),
        }

    report = {
        "note": (
            "Synthetic invented smoke-check fixture ONLY (zero SentNoB rows). "
            "Run ml/notebooks/bangla_sentiment_colab.ipynb for real SentNoB + "
            "csebuetnlp/banglabert_small fine-tuning and int8 ONNX quantization results."
        ),
        "dataset_type": "synthetic_smoke_fixture",
        "n_train": len(x_tr),
        "n_test": len(x_te),
        "majority_baseline": compute_metrics(y_te, maj_preds),
        "tfidf_logreg_bangla": {**bn_metrics, **bn_ci},
        "tfidf_logreg_synthetic_banglish": banglish_eval,
    }
    if write_results:
        RESULTS_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    return report


def main() -> None:
    print(json.dumps(run_synthetic_baseline(write_results=True), indent=2))


if __name__ == "__main__":
    main()
