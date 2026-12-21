"""Deterministic rule-based Bangla-to-Banglish romanization schemes with spelling noise.

All output from this module is explicitly SYNTHETIC and must never be conflated
with naturally written Banglish from human authors (see ml/data/banglish_eval_template.csv).
"""

from __future__ import annotations

import random
import unicodedata

# Independent vowel mappings per scheme.
_VOWELS = {
    "phonetic_simple": {
        "অ": "o", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u",
        "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou",
    },
    "avro_like": {
        "অ": "o", "আ": "a", "ই": "i", "ঈ": "ee", "উ": "u", "ঊ": "oo",
        "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou",
    },
    "casual_chat": {
        "অ": "a", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u",
        "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "u",
    },
}

_MATRAS = {
    "phonetic_simple": {
        "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri",
        "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou",
    },
    "avro_like": {
        "া": "a", "ি": "i", "ী": "ee", "ু": "u", "ূ": "oo", "ৃ": "ri",
        "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou",
    },
    "casual_chat": {
        "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri",
        "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ow",
    },
}

_CONSONANTS = {
    "phonetic_simple": {
        "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng",
        "চ": "ch", "ছ": "chh", "জ": "j", "ঝ": "jh", "ঞ": "n",
        "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n",
        "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n",
        "প": "p", "ফ": "ph", "ব": "b", "ভ": "bh", "ম": "m",
        "য": "j", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh",
        "স": "s", "হ": "h", "ড়": "r", "ঢ়": "rh", "য়": "y",
        "ৎ": "t", "ং": "ng", "ঃ": "h", "ঁ": "",
    },
    "avro_like": {
        "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng",
        "চ": "ch", "ছ": "chh", "জ": "j", "ঝ": "jh", "ঞ": "n",
        "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n",
        "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n",
        "প": "p", "ফ": "f", "ব": "b", "ভ": "v", "ম": "m",
        "য": "z", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh",
        "স": "s", "হ": "h", "ড়": "r", "ঢ়": "rh", "য়": "y",
        "ৎ": "t", "ং": "ng", "ঃ": "h", "ঁ": "",
    },
    "casual_chat": {
        "ক": "k", "খ": "k", "গ": "g", "ঘ": "g", "ঙ": "ng",
        "চ": "c", "ছ": "ch", "জ": "j", "ঝ": "j", "ঞ": "n",
        "ট": "t", "ঠ": "t", "ড": "d", "ঢ": "d", "ণ": "n",
        "ত": "t", "থ": "t", "দ": "d", "ধ": "d", "ন": "n",
        "প": "p", "ফ": "f", "ব": "b", "ভ": "v", "ম": "m",
        "য": "j", "র": "r", "ল": "l", "শ": "s", "ষ": "s",
        "স": "s", "হ": "h", "ড়": "r", "ঢ়": "r", "য়": "y",
        "ৎ": "t", "ং": "ng", "ঃ": "", "ঁ": "",
    },
}

SCHEMES = ("phonetic_simple", "avro_like", "casual_chat")


def romanize_bangla(text: str, scheme: str = "phonetic_simple") -> str:
    """Convert Bangla text to synthetic romanized Banglish using a named scheme."""
    if scheme not in SCHEMES:
        raise ValueError(f"Unknown scheme: {scheme}")

    src = (
        unicodedata.normalize("NFC", text)
        .replace("\u09af\u09bc", "য়")
        .replace("\u09a1\u09bc", "ড়")
        .replace("\u09a2\u09bc", "ঢ়")
        .replace("\u09bc", "")
    )
    vowels = _VOWELS[scheme]
    matras = _MATRAS[scheme]
    cons = _CONSONANTS[scheme]

    out: list[str] = []
    n = len(src)
    i = 0
    while i < n:
        ch = src[i]
        if ch == "\u09cd":  # hasanta / virama
            i += 1
            continue
        if ch in cons:
            out.append(cons[ch])
            nxt = src[i + 1] if i + 1 < n else ""
            if nxt in matras:
                out.append(matras[nxt])
                i += 2
                continue
            if nxt == "\u09cd" or nxt in (" ", "", ".", ",", "?", "।", "\n"):
                i += 1
                continue
            # Inherent vowel approximation
            out.append("o" if scheme != "casual_chat" else "a")
            i += 1
            continue
        if ch in vowels:
            out.append(vowels[ch])
            i += 1
            continue
        if ch == "।":
            out.append(".")
            i += 1
            continue
        out.append(ch)
        i += 1

    return "".join(out)


def apply_spelling_noise(text: str, seed: int, rate: float = 0.15) -> str:
    """Inject deterministic chat-style spelling noise (dropped h, vowel swap, double char)."""
    rng = random.Random(seed)
    chars = list(text)
    out: list[str] = []
    for idx, ch in enumerate(chars):
        if ch == "h" and idx > 0 and chars[idx - 1] in "kgcjtdpb" and rng.random() < rate:
            continue
        if ch in "aeiou" and rng.random() < rate * 0.6:
            choice = rng.choice(["drop", "double", "swap"])
            if choice == "drop" and idx > 0 and out:
                continue
            if choice == "double":
                out.append(ch)
                out.append(ch)
                continue
            out.append("a" if ch == "o" else "o" if ch == "a" else ch)
            continue
        out.append(ch)
    return "".join(out)


def romanize_with_noise(text: str, scheme: str, seed: int, noise_rate: float = 0.15) -> str:
    base = romanize_bangla(text, scheme=scheme)
    return apply_spelling_noise(base, seed=seed, rate=noise_rate)
