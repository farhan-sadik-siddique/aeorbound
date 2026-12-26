# ADR 0001: No on-device generative LLM for Ask the Archive

- **Date:** 2026-12-21
- **Status:** Accepted
- **Scope:** Stage 2.5 (Ask the Archive)

## Context

Ask the Archive answers questions over a couple's allowlisted shared entries (English, Bangla, and Banglish) while enforcing two strict constraints:

1. All inference runs on the user's device (zero server-side model calls, zero third-party AI APIs).
2. A couple's phones vary widely in RAM, storage, and mobile data bandwidth, and Bangla generation quality in sub-1B quantized browser models is weak and prone to hallucinated details.

## Decision

Drop any on-device generative language model for Ask the Archive on both phone and desktop.

Instead, Ask the Archive operates in strictly **extractive** mode:
- Ranks allowlisted passages and sentences using local BM25 or opt-in hybrid RRF retrieval.
- Returns exact verbatim sentences with source table, title, date, and link back to the original entry.
- Abstains with `"I could not find that in your archive"` when the retrieval score falls below the validation-tuned threshold.
- Labels the screen `Experimental` and gates access behind `ask_archive` consent.

## Consequences

- Zero hallucinated memories or invented dates.
- Zero extra gigabyte-scale model downloads on phones.
- Simple, testable abstention and citation verification.
- Answers are quoted passages rather than conversational summaries (acceptable trade-off for accuracy and privacy).
