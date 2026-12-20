"""Neutral simulation presets for synthetic couple generation.

Preset names avoid medical terminology by design.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PresetConfig:
    name: str
    description: str
    cycle_mean_range: tuple[float, float]
    cycle_std_range: tuple[float, float]
    cycle_tail_weight_range: tuple[float, float]
    cycle_tail_shift_range: tuple[float, float]
    base_missing_prob: float
    low_mood_extra_missing: float
    sparse_block_prob: float
    sparse_block_missing_bonus: float
    mood_baseline_range: tuple[float, float]
    energy_baseline_range: tuple[float, float]
    battery_baseline_range: tuple[float, float]
    mood_cycle_effect_range: tuple[float, float]
    energy_cycle_effect_range: tuple[float, float]
    change_point_count: int
    change_point_shift_range: tuple[float, float]
    preference_utility_std: float
    half_life_days_range: tuple[float, float]
    card_affinity_std: float
    is_null_effects: bool = False


PRESETS: dict[str, PresetConfig] = {
    "regular": PresetConfig(
        name="regular",
        description="Consistent cycle spacing, steady logging, mild day-to-day variation.",
        cycle_mean_range=(27.0, 29.5),
        cycle_std_range=(1.0, 1.8),
        cycle_tail_weight_range=(0.0, 0.03),
        cycle_tail_shift_range=(3.0, 6.0),
        base_missing_prob=0.14,
        low_mood_extra_missing=0.15,
        sparse_block_prob=0.0,
        sparse_block_missing_bonus=0.0,
        mood_baseline_range=(5.5, 7.2),
        energy_baseline_range=(5.2, 7.0),
        battery_baseline_range=(5.0, 6.8),
        mood_cycle_effect_range=(0.5, 1.4),
        energy_cycle_effect_range=(0.5, 1.3),
        change_point_count=0,
        change_point_shift_range=(0.0, 0.0),
        preference_utility_std=1.0,
        half_life_days_range=(4.0, 18.0),
        card_affinity_std=0.8,
    ),
    "high_variance": PresetConfig(
        name="high_variance",
        description="Wider cycle spread with heavier upper tails and noisier daily ratings.",
        cycle_mean_range=(26.0, 33.0),
        cycle_std_range=(4.0, 6.0),
        cycle_tail_weight_range=(0.12, 0.22),
        cycle_tail_shift_range=(7.0, 14.0),
        base_missing_prob=0.20,
        low_mood_extra_missing=0.20,
        sparse_block_prob=0.015,
        sparse_block_missing_bonus=0.25,
        mood_baseline_range=(4.8, 6.8),
        energy_baseline_range=(4.6, 6.6),
        battery_baseline_range=(4.5, 6.5),
        mood_cycle_effect_range=(0.8, 1.8),
        energy_cycle_effect_range=(0.8, 1.8),
        change_point_count=0,
        change_point_shift_range=(0.0, 0.0),
        preference_utility_std=1.1,
        half_life_days_range=(3.0, 20.0),
        card_affinity_std=0.9,
    ),
    "sparse_logging": PresetConfig(
        name="sparse_logging",
        description="High random missingness plus multi-week quiet logging stretches.",
        cycle_mean_range=(27.0, 30.0),
        cycle_std_range=(1.5, 2.8),
        cycle_tail_weight_range=(0.03, 0.08),
        cycle_tail_shift_range=(4.0, 8.0),
        base_missing_prob=0.48,
        low_mood_extra_missing=0.22,
        sparse_block_prob=0.04,
        sparse_block_missing_bonus=0.35,
        mood_baseline_range=(5.2, 6.8),
        energy_baseline_range=(5.0, 6.6),
        battery_baseline_range=(4.8, 6.5),
        mood_cycle_effect_range=(0.4, 1.2),
        energy_cycle_effect_range=(0.4, 1.2),
        change_point_count=0,
        change_point_shift_range=(0.0, 0.0),
        preference_utility_std=0.9,
        half_life_days_range=(4.0, 16.0),
        card_affinity_std=0.7,
    ),
    "habit_change": PresetConfig(
        name="habit_change",
        description="Explicit mid-series shifts in mood, energy, and logging cadence.",
        cycle_mean_range=(27.0, 29.5),
        cycle_std_range=(1.2, 2.2),
        cycle_tail_weight_range=(0.01, 0.05),
        cycle_tail_shift_range=(3.0, 7.0),
        base_missing_prob=0.18,
        low_mood_extra_missing=0.16,
        sparse_block_prob=0.01,
        sparse_block_missing_bonus=0.20,
        mood_baseline_range=(5.2, 6.8),
        energy_baseline_range=(5.0, 6.6),
        battery_baseline_range=(5.0, 6.6),
        mood_cycle_effect_range=(0.4, 1.1),
        energy_cycle_effect_range=(0.4, 1.1),
        change_point_count=2,
        change_point_shift_range=(-1.6, 1.6),
        preference_utility_std=1.0,
        half_life_days_range=(5.0, 18.0),
        card_affinity_std=0.8,
    ),
    "null_effects": PresetConfig(
        name="null_effects",
        description="Calibration preset where all planted effects and biases equal zero.",
        cycle_mean_range=(28.0, 28.0),
        cycle_std_range=(1.5, 1.5),
        cycle_tail_weight_range=(0.0, 0.0),
        cycle_tail_shift_range=(0.0, 0.0),
        base_missing_prob=0.20,
        low_mood_extra_missing=0.0,
        sparse_block_prob=0.0,
        sparse_block_missing_bonus=0.0,
        mood_baseline_range=(5.5, 5.5),
        energy_baseline_range=(5.5, 5.5),
        battery_baseline_range=(5.5, 5.5),
        mood_cycle_effect_range=(0.0, 0.0),
        energy_cycle_effect_range=(0.0, 0.0),
        change_point_count=0,
        change_point_shift_range=(0.0, 0.0),
        preference_utility_std=0.0,
        half_life_days_range=(10.0, 10.0),
        card_affinity_std=0.0,
        is_null_effects=True,
    ),
    "prior_mismatch": PresetConfig(
        name="prior_mismatch",
        description="Parameters drawn away from standard default priors for robustness checks.",
        cycle_mean_range=(35.0, 42.0),
        cycle_std_range=(5.5, 8.0),
        cycle_tail_weight_range=(0.18, 0.30),
        cycle_tail_shift_range=(10.0, 18.0),
        base_missing_prob=0.26,
        low_mood_extra_missing=0.28,
        sparse_block_prob=0.02,
        sparse_block_missing_bonus=0.30,
        mood_baseline_range=(3.2, 4.4),
        energy_baseline_range=(7.4, 8.6),
        battery_baseline_range=(2.8, 4.0),
        mood_cycle_effect_range=(1.8, 2.6),
        energy_cycle_effect_range=(1.5, 2.4),
        change_point_count=1,
        change_point_shift_range=(-2.0, 2.0),
        preference_utility_std=2.4,
        half_life_days_range=(1.5, 3.0),
        card_affinity_std=2.0,
    ),
}

PRESET_ORDER: tuple[str, ...] = (
    "regular",
    "high_variance",
    "sparse_logging",
    "habit_change",
    "null_effects",
    "prior_mismatch",
)
