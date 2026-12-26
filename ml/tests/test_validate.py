"""Tests for ml.validate against shared/event_registry.json."""

from __future__ import annotations

from datetime import UTC, datetime

from ml.validate import load_registry, validate_event, validate_events

NOW = datetime(2026, 12, 20, 12, 0, 0, tzinfo=UTC)
NOW_ISO = "2026-12-20T12:00:00Z"


def _valid_samples() -> dict[str, dict]:
    return {
        "pulse_logged": {"mood": 7, "energy": 6, "social_battery": 4},
        "signal_sent": {"preset_id": "hug"},
        "daily_question_shown": {"prompt_id": "daily_2026-12-20"},
        "daily_question_answered": {"prompt_id": "daily_2026-12-20", "hours_to_answer": 1.5},
        "cycle_event_logged": {"kind": "medium", "event_date": "2026-12-20"},
        "symptom_logged": {"tag_ids": ["cramps", "calm"]},
        "recommendation_shown": {"surface": "cards", "item_id": "d001", "policy": "random"},
        "recommendation_chosen": {"surface": "cards", "item_id": "d001"},
        "choice_made": {"surface": "compass", "offered_ids": ["a", "b"], "chosen_id": "a"},
        "card_drawn": {"card_id": "d001", "deck": "depth"},
        "attunement_guessed": {"question_id": "q001", "correct": True},
        "letter_locked": {"unlock_date": "2027-01-01"},
        "letter_opened": {},
    }


def test_all_registry_event_types_validate() -> None:
    registry = load_registry()
    samples = _valid_samples()
    registry_types = {entry["event_type"] for entry in registry["events"]}
    assert set(samples.keys()) == registry_types
    assert all("repair" not in t.lower() for t in registry_types)

    for event_type, payload in samples.items():
        event = {
            "event_type": event_type,
            "schema_version": 1,
            "visibility": "couple",
            "occurred_at": NOW_ISO,
            "payload": payload,
        }
        assert validate_event(event, registry, now=NOW) == []


def test_rejects_unknown_type_keys_and_bounds() -> None:
    reg = load_registry()

    assert validate_event(
        {"event_type": "repair_started", "schema_version": 1, "occurred_at": NOW_ISO, "payload": {}},
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "signal_sent",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"preset_id": "hug", "note": "secret"},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "signal_sent",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"preset_id": "x" * 65},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "pulse_logged",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"mood": 11, "energy": 5, "social_battery": 5},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "pulse_logged",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"mood": True, "energy": 5, "social_battery": 5},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "symptom_logged",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"tag_ids": [f"t{i}" for i in range(11)]},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "choice_made",
            "schema_version": 1,
            "occurred_at": NOW_ISO,
            "payload": {"surface": "compass", "offered_ids": [f"i{i}" for i in range(13)], "chosen_id": "i0"},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "letter_opened",
            "schema_version": 1,
            "occurred_at": "2026-12-20T12:10:00Z",
            "payload": {},
        },
        reg,
        now=NOW,
    )
    assert validate_event(
        {
            "event_type": "letter_opened",
            "schema_version": 1,
            "occurred_at": "2026-11-01T00:00:00Z",
            "payload": {},
        },
        reg,
        now=NOW,
    )


def test_empty_and_one_day_batches() -> None:
    assert validate_events([], now=NOW) == []
    one_day = [
        {
            "event_type": "pulse_logged",
            "schema_version": 1,
            "visibility": "couple",
            "occurred_at": NOW_ISO,
            "payload": {"mood": 6, "energy": 5, "social_battery": 5},
        }
    ]
    assert validate_events(one_day, now=NOW) == []
