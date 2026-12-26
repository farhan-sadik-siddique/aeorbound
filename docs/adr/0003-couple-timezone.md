# ADR 0003: Single couple timezone for all calendar dates

- Status: Accepted
- Date: 2026-12-26

## Context

Using browser local clocks or UTC splits a couple across different "today" dates when traveling or crossing midnight, breaking daily prompts, letter unlock dates, and quiet hours.

## Decision

Store one IANA timezone on `public.couples.timezone` (default `Asia/Dhaka`). Derive calendar dates via `public.couple_today(couple_id)` in SQL and matching pure helpers (`diffCalendarParts`, `zonedMidnightToInstant`, `countdownTo`) in `src/lib/dates.ts`.

## Consequences

- Both partners see the same daily prompt, countdown target, and unlock date.
- Residual risk documented in `docs/threat-model.md`: a member shifting the couple timezone to UTC+14 can move a SQL date-gated letter unlock roughly one day earlier.
