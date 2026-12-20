"""Build plain pandas feature tables matching src/features/insights/features.ts.

Table rules (kept identical to the TypeScript twin):
- daily_pulse: one row per (person, local_date) using the latest pulse_logged event
  ordered by (occurred_at, client_event_id). cycle_day is 1-indexed from the latest
  cycle_event_logged event_date <= local_date for that person, or None if no prior
  cycle start exists.
- cycles: one row per unique (person, event_date) from cycle_event_logged. length is
  the calendar-day gap to the next cycle start for that person, or None for the last
  (currently open) cycle.
- question_log: one row per daily_question_answered event, sorted by
  (person, date, prompt_id, hours_to_answer).
- choices: one row per choice_made event, sorted by
  (person, date, surface, chosen_id, ",".join(offered_ids)).
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pandas as pd

PULSE_COLUMNS = ["person", "date", "mood", "energy", "battery", "cycle_day"]
CYCLE_COLUMNS = ["person", "start", "length"]
QUESTION_COLUMNS = ["person", "date", "prompt_id", "hours_to_answer"]
CHOICE_COLUMNS = ["person", "date", "surface", "offered_ids", "chosen_id"]


def _diff_calendar_days(from_iso: str, to_iso: str) -> int:
    start = date.fromisoformat(from_iso)
    end = date.fromisoformat(to_iso)
    return (end - start).days


def _compute_cycle_day(sorted_starts: list[str], target_iso: str) -> int | None:
    latest: str | None = None
    for start_iso in sorted_starts:
        if start_iso <= target_iso:
            latest = start_iso
        else:
            break
    if latest is None:
        return None
    return max(1, _diff_calendar_days(latest, target_iso) + 1)


def _local_date(event: dict[str, Any]) -> str:
    raw = event.get("local_date")
    if isinstance(raw, str) and raw:
        return raw
    occurred = str(event.get("occurred_at", ""))
    return occurred[:10]


def _build_cycles_by_person(
    events: list[dict[str, Any]],
) -> tuple[dict[str, list[str]], list[dict[str, Any]]]:
    starts_by_person: dict[str, set[str]] = {}
    for event in events:
        if event.get("event_type") != "cycle_event_logged":
            continue
        person = str(event.get("actor_id", ""))
        payload = event.get("payload") or {}
        event_date = str(payload.get("event_date", ""))
        if not person or not event_date:
            continue
        starts_by_person.setdefault(person, set()).add(event_date)

    sorted_map: dict[str, list[str]] = {}
    cycle_rows: list[dict[str, Any]] = []
    for person in sorted(starts_by_person.keys()):
        starts = sorted(starts_by_person[person])
        sorted_map[person] = starts
        for idx, start_iso in enumerate(starts):
            length: int | None
            if idx + 1 < len(starts):
                length = _diff_calendar_days(start_iso, starts[idx + 1])
            else:
                length = None
            cycle_rows.append({"person": person, "start": start_iso, "length": length})

    return sorted_map, cycle_rows


def build_features(events: list[dict[str, Any]]) -> dict[str, pd.DataFrame]:
    """Transform normalized event dicts into the four analysis DataFrames."""
    sorted_starts_map, cycle_rows = _build_cycles_by_person(events)

    latest_pulse: dict[tuple[str, str], tuple[str, str, dict[str, Any]]] = {}
    question_rows: list[dict[str, Any]] = []
    choice_rows: list[dict[str, Any]] = []

    for event in events:
        event_type = event.get("event_type")
        person = str(event.get("actor_id", ""))
        local_date = _local_date(event)
        payload = event.get("payload") or {}

        if event_type == "pulse_logged":
            order_key = (
                str(event.get("occurred_at", "")),
                str(event.get("client_event_id", "")),
            )
            key = (person, local_date)
            existing = latest_pulse.get(key)
            if existing is None or order_key >= (existing[0], existing[1]):
                latest_pulse[key] = (order_key[0], order_key[1], payload)

        elif event_type == "daily_question_answered":
            question_rows.append(
                {
                    "person": person,
                    "date": local_date,
                    "prompt_id": str(payload["prompt_id"]),
                    "hours_to_answer": float(payload["hours_to_answer"]),
                }
            )

        elif event_type == "choice_made":
            offered = [str(item) for item in payload.get("offered_ids", [])]
            choice_rows.append(
                {
                    "person": person,
                    "date": local_date,
                    "surface": str(payload["surface"]),
                    "offered_ids": offered,
                    "chosen_id": str(payload["chosen_id"]),
                }
            )

    pulse_rows: list[dict[str, Any]] = []
    for person, local_date in sorted(latest_pulse.keys()):
        _, _, payload = latest_pulse[(person, local_date)]
        cycle_day = _compute_cycle_day(sorted_starts_map.get(person, []), local_date)
        pulse_rows.append(
            {
                "person": person,
                "date": local_date,
                "mood": int(payload["mood"]),
                "energy": int(payload["energy"]),
                "battery": int(payload["social_battery"]),
                "cycle_day": cycle_day,
            }
        )

    question_rows.sort(
        key=lambda r: (r["person"], r["date"], r["prompt_id"], r["hours_to_answer"])
    )
    choice_rows.sort(
        key=lambda r: (
            r["person"],
            r["date"],
            r["surface"],
            r["chosen_id"],
            ",".join(r["offered_ids"]),
        )
    )

    daily_pulse_df = pd.DataFrame(pulse_rows, columns=PULSE_COLUMNS)
    daily_pulse_df["cycle_day"] = pd.array(
        [r["cycle_day"] for r in pulse_rows], dtype="Int64"
    )
    cycles_df = pd.DataFrame(cycle_rows, columns=CYCLE_COLUMNS)
    cycles_df["length"] = pd.array([r["length"] for r in cycle_rows], dtype="Int64")

    return {
        "daily_pulse": daily_pulse_df,
        "cycles": cycles_df,
        "question_log": pd.DataFrame(question_rows, columns=QUESTION_COLUMNS),
        "choices": pd.DataFrame(choice_rows, columns=CHOICE_COLUMNS),
    }


def _nullable_int(value: Any) -> int | None:
    if value is None or pd.isna(value):
        return None
    return int(value)


def features_to_records(
    tables: dict[str, pd.DataFrame],
) -> dict[str, list[dict[str, Any]]]:
    """Convert feature DataFrames to plain JSON-serializable record lists."""
    daily_pulse = [
        {
            "person": str(row["person"]),
            "date": str(row["date"]),
            "mood": int(row["mood"]),
            "energy": int(row["energy"]),
            "battery": int(row["battery"]),
            "cycle_day": _nullable_int(row["cycle_day"]),
        }
        for _, row in tables["daily_pulse"].iterrows()
    ]
    cycles = [
        {
            "person": str(row["person"]),
            "start": str(row["start"]),
            "length": _nullable_int(row["length"]),
        }
        for _, row in tables["cycles"].iterrows()
    ]
    question_log = [
        {
            "person": str(row["person"]),
            "date": str(row["date"]),
            "prompt_id": str(row["prompt_id"]),
            "hours_to_answer": float(row["hours_to_answer"]),
        }
        for _, row in tables["question_log"].iterrows()
    ]
    choices = [
        {
            "person": str(row["person"]),
            "date": str(row["date"]),
            "surface": str(row["surface"]),
            "offered_ids": [str(item) for item in row["offered_ids"]],
            "chosen_id": str(row["chosen_id"]),
        }
        for _, row in tables["choices"].iterrows()
    ]
    return {
        "daily_pulse": daily_pulse,
        "cycles": cycles,
        "question_log": question_log,
        "choices": choices,
    }
