"""Deterministic synthetic couple event and ground-truth generator."""

from __future__ import annotations

import json
import math
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np

from ml.validate import load_registry, validate_events

from .presets import PRESET_ORDER, PRESETS, PresetConfig

PRESET_NAMES: tuple[str, ...] = PRESET_ORDER

_SIM_NAMESPACE = uuid.UUID("6f8d4e12-5a3b-4c91-9b1f-21a4b6c8d001")
_FLOW_KINDS: tuple[str, ...] = ("light", "medium", "heavy", "spotting")
_SYMPTOM_TAGS: tuple[str, ...] = (
    "calm",
    "tired",
    "headache",
    "focused",
    "restless",
    "sore",
    "warm",
    "low_appetite",
)
_SIGNAL_PRESETS: tuple[str, ...] = (
    "hug",
    "tea",
    "quiet",
    "walk",
    "call",
    "snack",
)
_COMPASS_ITEMS: tuple[str, ...] = (
    "opt_walk",
    "opt_tea",
    "opt_movie",
    "opt_cook",
    "opt_read",
    "opt_drive",
)
_ACCORD_ITEMS: tuple[str, ...] = (
    "acc_cafe_a",
    "acc_cafe_b",
    "acc_park",
    "acc_dinner",
    "acc_museum",
    "acc_market",
)
_CARD_DECKS: tuple[tuple[str, str], ...] = (
    ("d001", "depth"),
    ("d002", "depth"),
    ("c001", "comfort"),
    ("c002", "comfort"),
    ("p001", "play"),
    ("p002", "play"),
)
_ATTUNEMENT_QUESTIONS: tuple[str, ...] = tuple(f"aq_{i:02d}" for i in range(1, 13))


def _det_uuid(key: str) -> str:
    return str(uuid.uuid5(_SIM_NAMESPACE, key))


def _clamp_int_1_10(value: float) -> int:
    return int(max(1, min(10, round(value))))


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, x))))


def _softmax(values: np.ndarray) -> np.ndarray:
    shifted = values - np.max(values)
    exps = np.exp(shifted)
    return exps / np.sum(exps)


def _sample_cycle_length(
    rng: np.random.Generator,
    mean: float,
    std: float,
    tail_weight: float,
    tail_shift: float,
) -> int:
    length = float(rng.normal(mean, std))
    if tail_weight > 0.0 and rng.random() < tail_weight:
        length += float(rng.exponential(tail_shift))
    return int(max(18, min(70, round(length))))


def _make_occurred_at(day_iso: str, hour: int, minute: int, second: int) -> str:
    dt = datetime.fromisoformat(f"{day_iso}T{hour:02d}:{minute:02d}:{second:02d}+00:00").astimezone(
        UTC
    )
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _make_event(
    *,
    couple_id: str,
    actor_id: str,
    event_type: str,
    day_iso: str,
    hour: int,
    minute: int,
    second: int,
    payload: dict[str, Any],
    seq_key: str,
) -> dict[str, Any]:
    return {
        "couple_id": couple_id,
        "actor_id": actor_id,
        "event_type": event_type,
        "schema_version": 1,
        "occurred_at": _make_occurred_at(day_iso, hour, minute, second),
        "local_date": day_iso,
        "visibility": "couple",
        "client_event_id": _det_uuid(seq_key),
        "payload": payload,
    }


def _build_sparse_mask(rng: np.random.Generator, days: int, preset: PresetConfig) -> np.ndarray:
    mask = np.zeros(days, dtype=bool)
    if preset.sparse_block_prob <= 0.0:
        return mask
    idx = 0
    while idx < days:
        if rng.random() < preset.sparse_block_prob:
            block_len = int(rng.integers(7, 22))
            mask[idx : min(days, idx + block_len)] = True
            idx += block_len
        else:
            idx += 1
    return mask


def _generate_person_truth(
    rng: np.random.Generator,
    person_id: str,
    tracks_cycle: bool,
    days: int,
    start_date: date,
    preset: PresetConfig,
) -> dict[str, Any]:
    if tracks_cycle:
        c_mean = float(rng.uniform(*preset.cycle_mean_range))
        c_std = float(rng.uniform(*preset.cycle_std_range))
        c_tail_w = float(rng.uniform(*preset.cycle_tail_weight_range))
        c_tail_s = float(rng.uniform(*preset.cycle_tail_shift_range))
        cycle_truth: dict[str, Any] | None = {
            "mean": round(c_mean, 4),
            "spread": round(c_std, 4),
            "tail_weight": round(c_tail_w, 4),
            "tail_shift": round(c_tail_s, 4),
        }
        mood_eff = (
            0.0 if preset.is_null_effects else round(float(rng.uniform(*preset.mood_cycle_effect_range)), 4)
        )
        energy_eff = (
            0.0
            if preset.is_null_effects
            else round(float(rng.uniform(*preset.energy_cycle_effect_range)), 4)
        )
        cycle_effects: dict[str, float] = {
            "mood_amplitude": mood_eff,
            "energy_amplitude": energy_eff,
            "peak_day": 14.0,
            "trough_day": 2.0,
        }
    else:
        cycle_truth = None
        cycle_effects = {
            "mood_amplitude": 0.0,
            "energy_amplitude": 0.0,
            "peak_day": 0.0,
            "trough_day": 0.0,
        }

    change_points: list[dict[str, Any]] = []
    if preset.change_point_count > 0 and days >= 40:
        margin = max(14, days // 6)
        raw_days = sorted(
            int(d)
            for d in rng.choice(
                np.arange(margin, days - margin),
                size=min(preset.change_point_count, max(1, days - 2 * margin)),
                replace=False,
            )
        )
        for day_idx in raw_days:
            cp_date = (start_date + timedelta(days=day_idx)).isoformat()
            shift = round(float(rng.uniform(*preset.change_point_shift_range)), 4)
            change_points.append(
                {
                    "day_index": day_idx,
                    "date": cp_date,
                    "mood_shift": shift,
                    "energy_shift": round(shift * 0.7, 4),
                    "missing_prob_shift": round(float(rng.uniform(-0.12, 0.15)), 4),
                }
            )

    if preset.is_null_effects:
        compass_utils = {item: 0.0 for item in _COMPASS_ITEMS}
        accord_utils = {item: 0.0 for item in _ACCORD_ITEMS}
        card_prefs = {card_id: 0.5 for card_id, _ in _CARD_DECKS}
    else:
        compass_utils = {
            item: round(float(rng.normal(0.0, preset.preference_utility_std)), 4)
            for item in _COMPASS_ITEMS
        }
        accord_utils = {
            item: round(float(rng.normal(0.0, preset.preference_utility_std)), 4)
            for item in _ACCORD_ITEMS
        }
        card_prefs = {
            card_id: round(_sigmoid(float(rng.normal(0.0, preset.card_affinity_std))), 4)
            for card_id, _ in _CARD_DECKS
        }

    half_lives = {
        qid: round(float(rng.uniform(*preset.half_life_days_range)), 4)
        for qid in _ATTUNEMENT_QUESTIONS
    }

    return {
        "person_id": person_id,
        "tracks_cycle": tracks_cycle,
        "cycle_length": cycle_truth,
        "baseline": {
            "mood": round(float(rng.uniform(*preset.mood_baseline_range)), 4),
            "energy": round(float(rng.uniform(*preset.energy_baseline_range)), 4),
            "social_battery": round(float(rng.uniform(*preset.battery_baseline_range)), 4),
        },
        "change_points": change_points,
        "cycle_effects": cycle_effects,
        "preference_utilities": {
            "compass": compass_utils,
            "accord": accord_utils,
        },
        "forgetting_half_lives_days": half_lives,
        "card_preferences": card_prefs,
        "missing_log_rates": {
            "base_missing_prob": round(preset.base_missing_prob, 4),
            "low_mood_extra_missing": round(preset.low_mood_extra_missing, 4),
            "sparse_block_prob": round(preset.sparse_block_prob, 4),
            "sparse_block_missing_bonus": round(preset.sparse_block_missing_bonus, 4),
        },
    }


def _simulate_person_events(
    rng: np.random.Generator,
    *,
    couple_id: str,
    person_truth: dict[str, Any],
    days: int,
    start_date: date,
    preset: PresetConfig,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    person_id = str(person_truth["person_id"])
    events: list[dict[str, Any]] = []
    event_seq = 0

    def next_seq(tag: str) -> str:
        nonlocal event_seq
        event_seq += 1
        return f"{couple_id}:{person_id}:{tag}:{event_seq}"

    # Pre-generate cycle starts if tracked
    cycle_start_days: set[int] = set()
    cycle_day_lookup: dict[int, int] = {}
    cycle_lengths_sampled: list[int] = []
    if person_truth["tracks_cycle"] and person_truth["cycle_length"] is not None:
        c_cfg = person_truth["cycle_length"]
        current = int(rng.integers(0, min(14, max(1, days))))
        while current < days:
            cycle_start_days.add(current)
            c_len = _sample_cycle_length(
                rng,
                mean=float(c_cfg["mean"]),
                std=float(c_cfg["spread"]),
                tail_weight=float(c_cfg["tail_weight"]),
                tail_shift=float(c_cfg["tail_shift"]),
            )
            cycle_lengths_sampled.append(c_len)
            for offset in range(c_len):
                day_idx = current + offset
                if day_idx < days:
                    cycle_day_lookup[day_idx] = offset + 1
            current += c_len

    sparse_mask = _build_sparse_mask(rng, days, preset)
    mood_base = float(person_truth["baseline"]["mood"])
    energy_base = float(person_truth["baseline"]["energy"])
    battery_base = float(person_truth["baseline"]["social_battery"])
    mood_amp = float(person_truth["cycle_effects"]["mood_amplitude"])
    energy_amp = float(person_truth["cycle_effects"]["energy_amplitude"])
    c_mean = float(person_truth["cycle_length"]["mean"]) if person_truth["cycle_length"] else 28.0
    change_points: list[dict[str, Any]] = list(person_truth["change_points"])
    compass_utils: dict[str, float] = person_truth["preference_utilities"]["compass"]
    accord_utils: dict[str, float] = person_truth["preference_utilities"]["accord"]
    half_lives: dict[str, float] = person_truth["forgetting_half_lives_days"]
    card_prefs: dict[str, float] = person_truth["card_preferences"]

    last_seen_question: dict[str, int] = {}
    pulse_logged_days = 0
    pulse_missed_days = 0

    for day_idx in range(days):
        day_iso = (start_date + timedelta(days=day_idx)).isoformat()

        # Apply cumulative habit shifts after each change point
        cp_mood_shift = 0.0
        cp_energy_shift = 0.0
        cp_miss_shift = 0.0
        for cp in change_points:
            if day_idx >= int(cp["day_index"]):
                cp_mood_shift += float(cp["mood_shift"])
                cp_energy_shift += float(cp["energy_shift"])
                cp_miss_shift += float(cp["missing_prob_shift"])

        # Cycle day effect (0 when null_effects or untracked)
        c_day = cycle_day_lookup.get(day_idx)
        if c_day is not None and (mood_amp != 0.0 or energy_amp != 0.0):
            phase_angle = 2.0 * math.pi * ((c_day - 14.0) / max(18.0, c_mean))
            cycle_wave = math.cos(phase_angle)
        else:
            cycle_wave = 0.0

        latent_mood = mood_base + cp_mood_shift + mood_amp * cycle_wave + float(rng.normal(0.0, 0.9))
        latent_energy = (
            energy_base + cp_energy_shift + energy_amp * cycle_wave + float(rng.normal(0.0, 0.95))
        )
        latent_battery = battery_base + float(rng.normal(0.0, 1.0))

        # Missingness depends on base rate, sparse block, and (unless null) low mood
        low_mood_penalty = preset.low_mood_extra_missing * max(0.0, (5.0 - latent_mood) / 4.0)
        sparse_bonus = preset.sparse_block_missing_bonus if sparse_mask[day_idx] else 0.0
        miss_prob = float(
            np.clip(
                preset.base_missing_prob + cp_miss_shift + low_mood_penalty + sparse_bonus,
                0.0,
                0.95,
            )
        )

        # Cycle start event (logged most of the time when a cycle starts)
        if day_idx in cycle_start_days and rng.random() > 0.05:
            flow = str(rng.choice(_FLOW_KINDS, p=[0.25, 0.45, 0.25, 0.05]))
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="cycle_event_logged",
                    day_iso=day_iso,
                    hour=int(rng.integers(6, 11)),
                    minute=int(rng.integers(0, 60)),
                    second=int(rng.integers(0, 60)),
                    payload={"kind": flow, "event_date": day_iso},
                    seq_key=next_seq("cycle"),
                )
            )

        # Daily pulse
        if rng.random() >= miss_prob:
            pulse_logged_days += 1
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="pulse_logged",
                    day_iso=day_iso,
                    hour=int(rng.integers(8, 23)),
                    minute=int(rng.integers(0, 60)),
                    second=int(rng.integers(0, 60)),
                    payload={
                        "mood": _clamp_int_1_10(latent_mood),
                        "energy": _clamp_int_1_10(latent_energy),
                        "social_battery": _clamp_int_1_10(latent_battery),
                    },
                    seq_key=next_seq("pulse"),
                )
            )
        else:
            pulse_missed_days += 1

        # Symptoms (sparse)
        if rng.random() < (0.18 if c_day is not None and c_day <= 5 else 0.08) * (1.0 - miss_prob * 0.5):
            k_tags = int(rng.integers(1, 4))
            chosen_tags = sorted(str(t) for t in rng.choice(_SYMPTOM_TAGS, size=k_tags, replace=False))
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="symptom_logged",
                    day_iso=day_iso,
                    hour=int(rng.integers(12, 22)),
                    minute=int(rng.integers(0, 60)),
                    second=int(rng.integers(0, 60)),
                    payload={"tag_ids": chosen_tags},
                    seq_key=next_seq("symptom"),
                )
            )

        # Daily question shown and answered
        if rng.random() < 0.72 * (1.0 - 0.5 * sparse_bonus):
            prompt_id = f"daily_{day_iso}"
            shown_hour = int(rng.integers(17, 20))
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="daily_question_shown",
                    day_iso=day_iso,
                    hour=shown_hour,
                    minute=0,
                    second=0,
                    payload={"prompt_id": prompt_id},
                    seq_key=next_seq("q_shown"),
                )
            )
            if rng.random() >= miss_prob * 0.7:
                delay_hours = round(float(rng.exponential(2.2)), 2)
                ans_hour = min(23, shown_hour + int(delay_hours))
                events.append(
                    _make_event(
                        couple_id=couple_id,
                        actor_id=person_id,
                        event_type="daily_question_answered",
                        day_iso=day_iso,
                        hour=ans_hour,
                        minute=int(rng.integers(0, 60)),
                        second=int(rng.integers(0, 60)),
                        payload={"prompt_id": prompt_id, "hours_to_answer": delay_hours},
                        seq_key=next_seq("q_ans"),
                    )
                )

        # Signal sent (occasional)
        if rng.random() < 0.16 * (1.0 - miss_prob * 0.5):
            preset_id = str(rng.choice(_SIGNAL_PRESETS))
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="signal_sent",
                    day_iso=day_iso,
                    hour=int(rng.integers(9, 22)),
                    minute=int(rng.integers(0, 60)),
                    second=int(rng.integers(0, 60)),
                    payload={"preset_id": preset_id},
                    seq_key=next_seq("signal"),
                )
            )

        # Compass / Accord choice made (~once every 4 days)
        if rng.random() < 0.25 * (1.0 - miss_prob * 0.4):
            if rng.random() < 0.55:
                surface = "compass"
                pool = _COMPASS_ITEMS
                util_map = compass_utils
            else:
                surface = "accord"
                pool = _ACCORD_ITEMS
                util_map = accord_utils
            offered_size = int(rng.integers(2, min(5, len(pool) + 1)))
            offered = [str(item) for item in rng.choice(pool, size=offered_size, replace=False)]
            probs = _softmax(np.array([util_map[item] for item in offered], dtype=float))
            chosen = str(rng.choice(offered, p=probs))
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="choice_made",
                    day_iso=day_iso,
                    hour=int(rng.integers(15, 22)),
                    minute=int(rng.integers(0, 60)),
                    second=int(rng.integers(0, 60)),
                    payload={
                        "surface": surface,
                        "offered_ids": offered,
                        "chosen_id": chosen,
                    },
                    seq_key=next_seq("choice"),
                )
            )

        # Card drawn (~once every 5 days) with recommendation shown/chosen
        if rng.random() < 0.20 * (1.0 - miss_prob * 0.4):
            card_idx = int(rng.integers(0, len(_CARD_DECKS)))
            card_id, deck = _CARD_DECKS[card_idx]
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="recommendation_shown",
                    day_iso=day_iso,
                    hour=19,
                    minute=int(rng.integers(0, 30)),
                    second=0,
                    payload={"surface": "cards", "item_id": card_id, "policy": "random"},
                    seq_key=next_seq("rec_shown"),
                )
            )
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="card_drawn",
                    day_iso=day_iso,
                    hour=19,
                    minute=int(rng.integers(30, 50)),
                    second=0,
                    payload={"card_id": card_id, "deck": deck},
                    seq_key=next_seq("card"),
                )
            )
            if rng.random() < float(card_prefs[card_id]):
                events.append(
                    _make_event(
                        couple_id=couple_id,
                        actor_id=person_id,
                        event_type="recommendation_chosen",
                        day_iso=day_iso,
                        hour=19,
                        minute=int(rng.integers(50, 60)),
                        second=0,
                        payload={"surface": "cards", "item_id": card_id},
                        seq_key=next_seq("rec_chosen"),
                    )
                )

        # Attunement guess (~once every 6 days) using forgetting half-life
        if rng.random() < 0.17 * (1.0 - miss_prob * 0.4):
            qid = str(rng.choice(_ATTUNEMENT_QUESTIONS))
            hl = max(0.5, float(half_lives[qid]))
            prev_day = last_seen_question.get(qid)
            if prev_day is None:
                p_correct = 0.55 if preset.is_null_effects else 0.50
            else:
                elapsed = max(1, day_idx - prev_day)
                retention = math.exp(-math.log(2.0) * elapsed / hl)
                p_correct = 0.25 + 0.70 * retention
            correct = bool(rng.random() < p_correct)
            last_seen_question[qid] = day_idx
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="attunement_guessed",
                    day_iso=day_iso,
                    hour=20,
                    minute=int(rng.integers(0, 60)),
                    second=0,
                    payload={"question_id": qid, "correct": correct},
                    seq_key=next_seq("attune"),
                )
            )

        # Occasional sealed letter lock and open
        if day_idx % 30 == 5 and rng.random() < 0.6:
            unlock_iso = (start_date + timedelta(days=day_idx + 14)).isoformat()
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="letter_locked",
                    day_iso=day_iso,
                    hour=21,
                    minute=10,
                    second=0,
                    payload={"unlock_date": unlock_iso},
                    seq_key=next_seq("letter_lock"),
                )
            )
        if day_idx % 30 == 20 and rng.random() < 0.5:
            events.append(
                _make_event(
                    couple_id=couple_id,
                    actor_id=person_id,
                    event_type="letter_opened",
                    day_iso=day_iso,
                    hour=21,
                    minute=15,
                    second=0,
                    payload={},
                    seq_key=next_seq("letter_open"),
                )
            )

    summary = {
        "pulse_logged_days": pulse_logged_days,
        "pulse_missed_days": pulse_missed_days,
        "missing_rate": round(pulse_missed_days / max(1, days), 4),
        "cycle_lengths_sampled": cycle_lengths_sampled,
    }
    return events, summary


def generate_dataset(
    *,
    seed: int,
    couples: int,
    days: int,
    preset: str = "all",
    start_date_iso: str = "2025-01-01",
    validate: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Generate deterministic synthetic events and ground-truth metadata."""
    if couples < 1:
        raise ValueError("couples must be >= 1")
    if days < 1:
        raise ValueError("days must be >= 1")
    if preset != "all" and preset not in PRESETS:
        raise ValueError(f"Unknown preset {preset!r}; expected 'all' or one of {PRESET_ORDER}")

    rng = np.random.default_rng(seed)
    start_date = date.fromisoformat(start_date_iso)

    all_events: list[dict[str, Any]] = []
    couple_truths: list[dict[str, Any]] = []

    for c_idx in range(couples):
        preset_name = PRESET_ORDER[c_idx % len(PRESET_ORDER)] if preset == "all" else preset
        preset_cfg = PRESETS[preset_name]
        couple_id = _det_uuid(f"couple:{seed}:{c_idx}")
        partner_a = _det_uuid(f"person:{seed}:{c_idx}:a")
        partner_b = _det_uuid(f"person:{seed}:{c_idx}:b")

        truth_a = _generate_person_truth(rng, partner_a, True, days, start_date, preset_cfg)
        truth_b = _generate_person_truth(rng, partner_b, False, days, start_date, preset_cfg)

        events_a, summary_a = _simulate_person_events(
            rng,
            couple_id=couple_id,
            person_truth=truth_a,
            days=days,
            start_date=start_date,
            preset=preset_cfg,
        )
        events_b, summary_b = _simulate_person_events(
            rng,
            couple_id=couple_id,
            person_truth=truth_b,
            days=days,
            start_date=start_date,
            preset=preset_cfg,
        )

        all_events.extend(events_a)
        all_events.extend(events_b)

        truth_a["observed_summary"] = summary_a
        truth_b["observed_summary"] = summary_b

        couple_truths.append(
            {
                "couple_id": couple_id,
                "preset": preset_name,
                "synthetic_only": True,
                "partners": [truth_a, truth_b],
            }
        )

    all_events.sort(
        key=lambda e: (
            str(e["local_date"]),
            str(e["occurred_at"]),
            str(e["couple_id"]),
            str(e["actor_id"]),
            str(e["event_type"]),
            str(e["client_event_id"]),
        )
    )

    if validate:
        reg = load_registry()
        failures = validate_events(all_events, reg, enforce_time_window=False)
        if failures:
            raise ValueError(f"Generated invalid events: {failures[:3]}")

    truth: dict[str, Any] = {
        "schema_version": 1,
        "seed": seed,
        "couples_count": couples,
        "days": days,
        "start_date": start_date_iso,
        "preset_mode": preset,
        "synthetic_only": True,
        "couples": couple_truths,
    }
    return all_events, truth


def write_dataset(
    out_dir: str | Path,
    events: list[dict[str, Any]],
    truth: dict[str, Any],
) -> tuple[Path, Path]:
    """Write events.json and truth.json deterministically with LF newlines."""
    target = Path(out_dir)
    target.mkdir(parents=True, exist_ok=True)
    events_path = target / "events.json"
    truth_path = target / "truth.json"

    events_text = json.dumps(events, indent=2, sort_keys=True) + "\n"
    truth_text = json.dumps(truth, indent=2, sort_keys=True) + "\n"

    events_path.write_bytes(events_text.encode("utf-8"))
    truth_path.write_bytes(truth_text.encode("utf-8"))
    return events_path, truth_path
