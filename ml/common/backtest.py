"""Generic rolling-origin backtest split generator."""

from __future__ import annotations

from collections.abc import Iterator, Sequence


def rolling_origin_splits[T](
    items: Sequence[T],
    *,
    min_train: int,
    horizon: int = 1,
) -> Iterator[tuple[list[T], list[T]]]:
    """Yield expanding-window (train, test) splits without future leakage."""
    if min_train < 0 or horizon <= 0:
        raise ValueError("min_train must be >= 0 and horizon must be > 0")
    n = len(items)
    for split_idx in range(min_train, n - horizon + 1):
        yield list(items[:split_idx]), list(items[split_idx : split_idx + horizon])
