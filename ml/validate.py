"""Event validator backed by shared/event_registry.json."""

from __future__ import annotations

import json
import re
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = REPO_ROOT / "shared" / "event_registry.json"
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def load_registry(path: Path = REGISTRY_PATH) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict) or "events" not in data:
        raise ValueError(f"Invalid event registry at {path}")
    return data


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _parse_iso_timestamp(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(UTC)


def validate_event(
    event: Any,
    registry: dict[str, Any] | None = None,
    *,
    now: datetime | None = None,
    enforce_time_window: bool = True,
) -> list[str]:
    """Validate a single event dict against shared/event_registry.json.

    Returns a list of error strings (empty when valid).
    """
    reg = registry if registry is not None else load_registry()
    errors: list[str] = []

    if not isinstance(event, dict):
        return ["event must be a JSON object"]

    event_type = event.get("event_type")
    schema_version = event.get("schema_version")
    payload = event.get("payload")

    entry_map: dict[tuple[str, int], dict[str, Any]] = {
        (item["event_type"], item["schema_version"]): item for item in reg["events"]
    }

    if not isinstance(event_type, str) or not _is_strict_int(schema_version):
        return [f"invalid event_type or schema_version: {event_type!r} v{schema_version!r}"]

    entry = entry_map.get((event_type, schema_version))
    if entry is None:
        return [f"unknown event type or version: {event_type} v{schema_version}"]

    occurred_at_raw = event.get("occurred_at")
    occurred_at = _parse_iso_timestamp(occurred_at_raw)
    if occurred_at is None:
        errors.append("occurred_at must be a valid timezone-aware ISO timestamp")
    elif enforce_time_window:
        ref_now = (now or datetime.now(UTC)).astimezone(UTC)
        max_future = ref_now + timedelta(minutes=int(reg["max_future_minutes"]))
        min_past = ref_now - timedelta(days=int(reg["max_past_days"]))
        if occurred_at > max_future:
            errors.append(
                f"occurred_at cannot be more than {reg['max_future_minutes']} minutes in the future"
            )
        if occurred_at < min_past:
            errors.append(
                f"occurred_at cannot be older than {reg['max_past_days']} days"
            )

    if "visibility" in event and event["visibility"] != entry["visibility"]:
        errors.append(
            f"visibility mismatch for {event_type}: got {event['visibility']!r}, expected {entry['visibility']!r}"
        )

    if not isinstance(payload, dict):
        errors.append("payload must be a JSON object")
        return errors

    payload_bytes = len(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    if payload_bytes > int(reg["max_payload_bytes"]):
        errors.append(f"payload exceeds {reg['max_payload_bytes']} bytes")

    allowed = set(entry["allowed_payload_keys"])
    required = list(entry.get("required_payload_keys", []))
    max_str = int(reg["max_string_length"])

    for key, val in payload.items():
        if key not in allowed:
            errors.append(f'unknown payload key "{key}" for {event_type}')
        if isinstance(val, str) and len(val) > max_str:
            errors.append(f'string value for "{key}" exceeds {max_str} characters')
        if isinstance(val, list):
            for item in val:
                if isinstance(item, str) and len(item) > max_str:
                    errors.append(
                        f'array string value for "{key}" exceeds {max_str} characters'
                    )

    for req_key in required:
        if req_key not in payload:
            errors.append(f'missing required payload key "{req_key}" for {event_type}')

    if event_type == "pulse_logged":
        for key in ("mood", "energy", "social_battery"):
            if key in payload:
                val = payload[key]
                if not _is_strict_int(val) or val < 1 or val > 10:
                    errors.append(f"pulse_logged.{key} must be an integer between 1 and 10")
    elif event_type == "daily_question_answered":
        if "hours_to_answer" in payload:
            val = payload["hours_to_answer"]
            if not _is_number(val) or val < 0:
                errors.append(
                    "daily_question_answered.hours_to_answer must be a non-negative number"
                )
    elif event_type == "symptom_logged":
        if "tag_ids" in payload:
            tags = payload["tag_ids"]
            if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
                errors.append("symptom_logged.tag_ids must be an array of strings")
            elif len(tags) > 10:
                errors.append("symptom_logged.tag_ids allows at most 10 items")
    elif event_type == "choice_made":
        if "surface" in payload and payload["surface"] not in ("compass", "accord"):
            errors.append("choice_made.surface must be compass or accord")
        if "offered_ids" in payload:
            offered = payload["offered_ids"]
            if not isinstance(offered, list) or not all(isinstance(o, str) for o in offered):
                errors.append("choice_made.offered_ids must be an array of strings")
            elif len(offered) > 12:
                errors.append("choice_made.offered_ids allows at most 12 items")
    elif event_type == "attunement_guessed":
        if "correct" in payload and not isinstance(payload["correct"], bool):
            errors.append("attunement_guessed.correct must be a boolean")
    elif (
        event_type == "cycle_event_logged"
        and "event_date" in payload
        and (
            not isinstance(payload["event_date"], str)
            or not ISO_DATE_RE.match(payload["event_date"])
        )
    ):
        errors.append("cycle_event_logged.event_date must be YYYY-MM-DD")
    elif (
        event_type == "letter_locked"
        and "unlock_date" in payload
        and (
            not isinstance(payload["unlock_date"], str)
            or not ISO_DATE_RE.match(payload["unlock_date"])
        )
    ):
        errors.append("letter_locked.unlock_date must be YYYY-MM-DD")

    return errors


def validate_events(
    events: list[Any],
    registry: dict[str, Any] | None = None,
    *,
    now: datetime | None = None,
    enforce_time_window: bool = True,
) -> list[dict[str, Any]]:
    """Validate a sequence of events and return structured error entries."""
    reg = registry if registry is not None else load_registry()
    failures: list[dict[str, Any]] = []
    for idx, event in enumerate(events):
        errs = validate_event(
            event,
            reg,
            now=now,
            enforce_time_window=enforce_time_window,
        )
        if errs:
            failures.append({"index": idx, "errors": errs})
    return failures


def extract_events_from_export(data: Any) -> list[Any]:
    """Accept either a raw event list or an Aeorbound JSON backup export."""
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        tables = data.get("tables")
        if isinstance(tables, dict) and isinstance(tables.get("events"), list):
            return tables["events"]
        if isinstance(data.get("events"), list):
            return data["events"]
    raise ValueError("Expected a JSON list of events or an object containing events")


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print("Usage: python -m ml.validate <path-to-events.json>", file=sys.stderr)
        return 2

    target = Path(args[0])
    with target.open("r", encoding="utf-8") as handle:
        raw = json.load(handle)

    events = extract_events_from_export(raw)
    failures = validate_events(events, enforce_time_window=False)
    if failures:
        print(json.dumps({"valid": False, "count": len(events), "failures": failures}, indent=2))
        return 1

    print(json.dumps({"valid": True, "count": len(events), "failures": []}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
