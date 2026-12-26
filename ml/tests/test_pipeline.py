"""Tests for ml.pipeline event loader, feature tables, and golden parity fixture."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from ml.pipeline import build_features, features_to_records, load_events

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
GOLDEN_PATH = REPO_ROOT / "shared" / "parity" / "features_golden.json"


def test_golden_parity_fixture_matches_python_pipeline() -> None:
    golden = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    events = load_events(golden["events"])
    records = features_to_records(build_features(events))
    assert records == golden["expected"]


def test_empty_events_produces_empty_tables() -> None:
    tables = build_features([])
    assert list(tables["daily_pulse"].columns) == [
        "person",
        "date",
        "mood",
        "energy",
        "battery",
        "cycle_day",
    ]
    assert list(tables["cycles"].columns) == ["person", "start", "length"]
    assert list(tables["question_log"].columns) == [
        "person",
        "date",
        "prompt_id",
        "hours_to_answer",
    ]
    assert list(tables["choices"].columns) == [
        "person",
        "date",
        "surface",
        "offered_ids",
        "chosen_id",
    ]
    records = features_to_records(tables)
    assert records == {
        "daily_pulse": [],
        "cycles": [],
        "question_log": [],
        "choices": [],
    }


def test_single_day_and_open_cycle() -> None:
    events = [
        {
            "actor_id": "p1",
            "event_type": "cycle_event_logged",
            "schema_version": 1,
            "occurred_at": "2026-04-01T08:00:00Z",
            "local_date": "2026-04-01",
            "visibility": "couple",
            "client_event_id": "00000000-0000-4000-8000-000000000101",
            "payload": {"kind": "light", "event_date": "2026-04-01"},
        },
        {
            "actor_id": "p1",
            "event_type": "pulse_logged",
            "schema_version": 1,
            "occurred_at": "2026-04-01T09:00:00Z",
            "local_date": "2026-04-01",
            "visibility": "couple",
            "client_event_id": "00000000-0000-4000-8000-000000000102",
            "payload": {"mood": 6, "energy": 5, "social_battery": 4},
        },
    ]
    records = features_to_records(build_features(load_events(events)))
    assert records["daily_pulse"] == [
        {
            "person": "p1",
            "date": "2026-04-01",
            "mood": 6,
            "energy": 5,
            "battery": 4,
            "cycle_day": 1,
        }
    ]
    assert records["cycles"] == [{"person": "p1", "start": "2026-04-01", "length": None}]


def test_load_events_reads_backup_v2_and_rejects_repair(tmp_path: Path) -> None:
    backup_v2 = {
        "format_version": 2,
        "exported_at": "2026-12-20T12:00:00Z",
        "tables": {
            "events": [
                {
                    "actor_id": "p1",
                    "event_type": "pulse_logged",
                    "schema_version": 1,
                    "occurred_at": "2026-12-20T10:00:00Z",
                    "local_date": "2026-12-20",
                    "visibility": "couple",
                    "client_event_id": "00000000-0000-4000-8000-000000000201",
                    "payload": {"mood": 7, "energy": 6, "social_battery": 5},
                }
            ]
        },
    }
    backup_path = tmp_path / "backup.json"
    backup_path.write_text(json.dumps(backup_v2), encoding="utf-8")
    loaded = load_events(backup_path)
    assert len(loaded) == 1
    assert loaded[0]["event_type"] == "pulse_logged"

    repair_export = {
        "format_version": 2,
        "tables": {
            "events": [
                {
                    "actor_id": "p1",
                    "event_type": "repair_started",
                    "schema_version": 1,
                    "occurred_at": "2026-12-20T10:00:00Z",
                    "local_date": "2026-12-20",
                    "visibility": "owner",
                    "client_event_id": "00000000-0000-4000-8000-000000000202",
                    "payload": {},
                }
            ]
        },
    }
    with pytest.raises(ValueError, match="Repair event"):
        load_events(repair_export)
