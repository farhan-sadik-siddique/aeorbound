# ADR 0005: On-device inference only

- Status: Accepted
- Date: 2026-12-26

## Context

Sending intimate couple logs, cycle dates, or writing samples to third-party AI APIs violates the privacy model and introduces recurring per-token costs.

## Decision

Run all statistical inference (Stage 2.4 models) and optional transformer embeddings/sentiment (Stage 2.5) strictly on the user's device inside Web Workers. Never transmit private text to third-party AI APIs or server-side model endpoints.

## Consequences

- Zero API bills and zero third-party data retention.
- Model downloads (`multilingual-e5-small`) must stay opt-in per device with silent fallback to local BM25 keyword search.
- Phone CPU and memory limits dictate compact algorithms over heavy neural architectures.
