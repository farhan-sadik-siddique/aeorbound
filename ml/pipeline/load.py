"""Load and validate Aeorbound event exports for the feature pipeline."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ml.validate import extract_events_from_export, load_registry, validate_events


def _sort_key(event: dict[str, Any]) -> tuple[str, str, str, str, str]:
    return (
        str(event.get("local_date", "")),
        str(event.get("occurred_at", "")),
        str(event.get("actor_id", "")),
        str(event.get("event_type", "")),
        str(event.get("client_event_id", "")),
    )


def load_events(
    source: str | Path | list[Any] | dict[str, Any],
    *,
    validate: bool = True,
    registry: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Load events from a JSON file path, raw event list, or backup export dict.

    Validates each event against shared/event_registry.json when validate=True
    (with historical timestamps allowed) and rejects any repair event type.
    """
    if isinstance(source, (str, Path)):
        path = Path(source)
        with path.open("r", encoding="utf-8") as handle:
            raw = json.load(handle)
    else:
        raw = source

    extracted = extract_events_from_export(raw)

    for idx, item in enumerate(extracted):
        if isinstance(item, dict):
            event_type = str(item.get("event_type", ""))
            if "repair" in event_type.lower():
                raise ValueError(
                    f"Repair event at index {idx} ({event_type!r}) is not allowed in the pipeline"
                )

    if validate:
        reg = registry if registry is not None else load_registry()
        failures = validate_events(extracted, reg, enforce_time_window=False)
        if failures:
            first = failures[0]
            raise ValueError(
                f"Event validation failed for {len(failures)} event(s); "
                f"first at index {first['index']}: {'; '.join(first['errors'])}"
            )

    events: list[dict[str, Any]] = [e for e in extracted if isinstance(e, dict)]
    events.sort(key=_sort_key)
    return events
