"""
agent 3 — what is it worth?

the model invokes the pricing tool, but the number still comes from deterministic
arithmetic over real listings and the gate that refuses unsupported estimates.
"""
from __future__ import annotations

import json
from dataclasses import asdict
from typing import Optional, Sequence

from pydantic import BaseModel, ConfigDict

from agents import llm
from tools.estimate_price import estimate_price
from tools.schemas import ALL
from verify.types import Comparable, Condition, Item, PriceVerdict

PRICE_PROMPT = """
Call estimate_price exactly once with the supplied comparables and condition.
Copy the evidence exactly. Never add, remove, rewrite, or calculate a listing or price.
"""


class PriceArguments(BaseModel):
    """Model-supplied pricing arguments checked against trusted evidence."""

    model_config = ConfigDict(extra="forbid", strict=True)

    comparables: list[dict]
    condition: Optional[Condition] = None


def price(item: Item, comps: Sequence[Comparable]) -> PriceVerdict:
    trusted = list(comps)
    prompt = (
        PRICE_PROMPT
        + "\npricing_data:\n"
        + json.dumps(
            {
                "comparables": [asdict(comp) for comp in trusted],
                "condition": item.condition,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    arguments = PriceArguments.model_validate(
        llm.call_tool(
            prompt,
            tools=ALL,
            tool_name="estimate_price",
        )
    )
    try:
        submitted = [Comparable(**row) for row in arguments.comparables]
    except (TypeError, ValueError) as exc:
        raise ValueError("estimate tool supplied invalid comparables") from exc
    if submitted != trusted:
        raise ValueError("estimate tool changed the trusted comparables")
    if arguments.condition not in (None, item.condition):
        raise ValueError("estimate tool changed the known item condition")

    return estimate_price(trusted, item.condition)
