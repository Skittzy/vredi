"""
the tool schemas the model is given. these are the "AI uses a tool" evidence —
the model does not compute prices or pick destinations, it calls these.

keep in sync with the block in the README.
"""
from verify.types import CONDITIONS


def _condition_schema() -> dict:
    """Preserve recognised condition, including explicitly unknown, across tools."""
    return {"type": ["string", "null"], "enum": [*CONDITIONS, None]}

SEARCH_COMPARABLES = {
    "name": "search_comparables",
    "description": "Find real Pazar3/Reklama5 listings for the same item.",
    "parameters": {
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "make and model, or a plain description"},
            "category": {"type": "string"},
            "condition": _condition_schema(),
            "max_age_days": {"type": "integer", "default": 180},
        },
        "required": ["query", "category"],
    },
}

ESTIMATE_PRICE = {
    "name": "estimate_price",
    "description": "Compute a price band from comparables. Returns null below MIN_COMPS.",
    "parameters": {
        "type": "object",
        "properties": {
            "comparables": {"type": "array", "items": {"type": "object"}},
            "condition": _condition_schema(),
        },
        "required": ["comparables"],
    },
}

IMPACT = {
    "name": "impact",
    "description": (
        "Build a source-backed potential environmental-impact scenario. "
        "Unsupported energy, material and labour amounts remain unestimated."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "category": {"type": "string"},
            "outcome": {
                "type": "string",
                "enum": ["sell", "give", "recycle", "unknown"],
            },
            "condition": _condition_schema(),
            "item_type": {"type": "string"},
            "material": {"type": "string"},
        },
        "required": ["category", "outcome"],
    },
}

ALL = [SEARCH_COMPARABLES, ESTIMATE_PRICE, IMPACT]
