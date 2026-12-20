"""CLI entry point for the deterministic synthetic couple simulator."""

from __future__ import annotations

import argparse
import sys

from .engine import PRESET_NAMES, generate_dataset, write_dataset


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m ml.simulator",
        description="Generate deterministic synthetic couple event data and truth.json.",
    )
    parser.add_argument("--seed", type=int, default=1, help="Random seed (default: 1).")
    parser.add_argument("--couples", type=int, default=50, help="Number of couples (default: 50).")
    parser.add_argument("--days", type=int, default=365, help="Simulation days (default: 365).")
    parser.add_argument(
        "--preset",
        choices=("all", *PRESET_NAMES),
        default="all",
        help="Single preset name or 'all' to cycle evenly through all six presets.",
    )
    parser.add_argument(
        "--start-date",
        default="2025-01-01",
        help="Simulation start date in YYYY-MM-DD (default: 2025-01-01).",
    )
    parser.add_argument(
        "--out",
        default="ml/data/sim",
        help="Output directory for events.json and truth.json (default: ml/data/sim).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    events, truth = generate_dataset(
        seed=args.seed,
        couples=args.couples,
        days=args.days,
        preset=args.preset,
        start_date_iso=args.start_date,
        validate=True,
    )
    events_path, truth_path = write_dataset(args.out, events, truth)
    print(f"Wrote {len(events)} events to {events_path}")
    print(f"Wrote truth metadata to {truth_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
