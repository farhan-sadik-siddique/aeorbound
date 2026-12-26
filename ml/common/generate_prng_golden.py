"""Generate shared/parity/prng_golden.json from Python PCG32."""

from __future__ import annotations

import json
from pathlib import Path

from ml.common.prng import PCG32


def build_golden() -> dict[str, object]:
    cases = []
    for seed, seq in [(0, 54), (42, 54), (123456789, 7), (20261220, 99)]:
        rng = PCG32(seed=seed, seq=seq)
        uints = [rng.next_uint32() for _ in range(8)]
        floats = [rng.next_float() for _ in range(6)]
        normals = [rng.next_normal() for _ in range(6)]
        shuffled = rng.shuffle(list(range(12)))
        cases.append(
            {
                "seed": seed,
                "seq": seq,
                "uint32": uints,
                "floats": floats,
                "normals": normals,
                "shuffled_12": shuffled,
            }
        )
    return {
        "schema_version": 1,
        "algorithm": "PCG32-XSH-RR-64-32",
        "float_tolerance": 0.0,
        "normal_tolerance": 1e-12,
        "cases": cases,
    }


def main() -> None:
    out_path = Path(__file__).resolve().parents[2] / "shared" / "parity" / "prng_golden.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(build_golden(), indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
