"""Deterministic synthetic couple simulator for Stage 2.1 validation and demos."""

from .engine import PRESET_NAMES, generate_dataset, write_dataset
from .presets import PRESETS, PresetConfig

__all__ = [
    "PRESETS",
    "PRESET_NAMES",
    "PresetConfig",
    "generate_dataset",
    "write_dataset",
]
