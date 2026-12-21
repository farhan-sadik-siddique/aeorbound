"""Deterministic PCG32 PRNG matched bit-for-bit with src/features/insights/prng.ts."""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import TypeVar

T = TypeVar("T")

_MASK_64 = (1 << 64) - 1
_MASK_32 = (1 << 32) - 1
_MULTIPLIER = 6364136223846793005


def _rotr32(value: int, rot: int) -> int:
    value &= _MASK_32
    rot &= 31
    if rot == 0:
        return value
    return ((value >> rot) | (value << (32 - rot))) & _MASK_32


class PCG32:
    """PCG-XSH-RR 64/32 seeded random number generator.

    Produces identical outputs to the BigInt implementation in TypeScript
    for any (seed, seq) pair.
    """

    def __init__(self, seed: int, seq: int = 54) -> None:
        self.state = 0
        self.inc = ((int(seq) << 1) | 1) & _MASK_64
        self._has_spare = False
        self._spare = 0.0
        self.next_uint32()
        self.state = (self.state + (int(seed) & _MASK_64)) & _MASK_64
        self.next_uint32()

    def next_uint32(self) -> int:
        oldstate = self.state
        self.state = (oldstate * _MULTIPLIER + self.inc) & _MASK_64
        xorshifted = (((oldstate >> 18) ^ oldstate) >> 27) & _MASK_32
        rot = (oldstate >> 59) & 31
        return _rotr32(xorshifted, rot)

    def next_float(self) -> float:
        """Uniform float in [0, 1)."""
        return self.next_uint32() / 4294967296.0

    def next_int(self, upper_exclusive: int) -> int:
        """Unbiased integer in [0, upper_exclusive) via Lemire/rejection sampling."""
        if upper_exclusive <= 0:
            raise ValueError("upper_exclusive must be positive")
        bound = upper_exclusive & _MASK_32
        threshold = (-bound) & _MASK_32
        threshold %= bound
        while True:
            r = self.next_uint32()
            if r >= threshold:
                return r % bound

    def next_normal(self) -> float:
        """Standard normal via Box-Muller transform."""
        if self._has_spare:
            self._has_spare = False
            return self._spare
        u1 = max(self.next_float(), 1e-12)
        u2 = self.next_float()
        mag = math.sqrt(-2.0 * math.log(u1))
        angle = 2.0 * math.pi * u2
        self._spare = mag * math.sin(angle)
        self._has_spare = True
        return mag * math.cos(angle)

    def shuffle(self, items: Sequence[T]) -> list[T]:
        """Fisher-Yates shuffle returning a new list."""
        out = list(items)
        for i in range(len(out) - 1, 0, -1):
            j = self.next_int(i + 1)
            out[i], out[j] = out[j], out[i]
        return out

    def sample_indices(self, n: int, k: int, replace: bool = True) -> list[int]:
        if n <= 0 or k < 0:
            raise ValueError("n must be positive and k non-negative")
        if replace:
            return [self.next_int(n) for _ in range(k)]
        if k > n:
            raise ValueError("k cannot exceed n when replace=False")
        return self.shuffle(range(n))[:k]
