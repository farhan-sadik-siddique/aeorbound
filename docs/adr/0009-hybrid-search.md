# ADR 0009: Hybrid local BM25 and opt-in pgvector search

- Status: Accepted
- Date: 2026-12-26

## Context

Archive search must work across English, Bangla, and Banglish without sending text to external search APIs and without leaking private, locked, or quarantined records.

## Decision

Index strictly 10 allowlisted tables (excluding 32+ denylisted tables including `vault_items`, `repair_*`, `user_keys`, `guide_bookmarks`, and push tables). Default to zero-download local IndexedDB BM25 with Unicode NFC normalization, Bengali digit folding, and `Intl.Segmenter` tokenization. Keep `multilingual-e5-small` semantic search and hybrid RRF strictly opt-in inside a Web Worker until real phone benchmarking beats keyword search on at least two languages.

## Consequences

- Search works offline immediately with zero download cost.
- Encrypted unlocked letters are excluded from `search_embeddings` via trigger and predicate.
- Corpus-invariant abstention avoids threshold cliffs as archives grow.
