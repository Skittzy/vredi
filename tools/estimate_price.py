"""
tool 2: the arithmetic. the model never produces the number itself.

this is a thin wrapper over the gate so the model gets a tool result rather than
being trusted to divide.
"""
from typing import Optional, Sequence

from verify.confidence_gate import price_verdict
from verify.types import Comparable, PriceVerdict


def estimate_price(
    comparables: Sequence[Comparable],
    condition: Optional[str] = None,
) -> PriceVerdict:
    return price_verdict(comparables, condition)
