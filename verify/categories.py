"""The canonical item taxonomy shared by recognition, routing, and clients."""

from __future__ import annotations

import json
from pathlib import Path

_PATH = Path(__file__).resolve().parent.parent / "shared" / "categories.json"
_RAW = json.loads(_PATH.read_text(encoding="utf-8"))

CATEGORIES = tuple(entry["id"] for entry in _RAW["categories"])
CATEGORY_SET = frozenset(CATEGORIES)
UNKNOWN_CATEGORY = _RAW["unknown"]["id"]
MODEL_CATEGORIES = (*CATEGORIES, UNKNOWN_CATEGORY)


def model_category_list() -> str:
    """Return a stable, human-readable list for the identification prompt."""
    return ", ".join(MODEL_CATEGORIES)
