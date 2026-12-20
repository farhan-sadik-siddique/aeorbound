"""Structured evaluation result writer for generated reports."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


def write_evaluation_result(model_name: str, payload: dict[str, Any], out_dir: Path | None = None) -> Path:
    target_dir = out_dir or (Path(__file__).resolve().parents[1] / "results")
    target_dir.mkdir(parents=True, exist_ok=True)
    out_path = target_dir / f"{model_name}.json"
    out_path.write_text(json.dumps(payload, indent=2, sort_keys=False) + "\n", encoding="utf-8")
    return out_path
