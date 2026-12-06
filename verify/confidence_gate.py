"""Confidence rules shared by the API and the pricing tool."""

from __future__ import annotations

import os
import statistics
from typing import Optional, Sequence

from .types import Comparable, Destination, Item, PriceVerdict

MIN_COMPS = int(os.getenv("MIN_COMPS", "3"))
MAX_COMP_AGE_DAYS = 180
MIN_REAL_PRICE_DEN = 50

CONDITION_FACTOR = {
    "new": 1.0, "like-new": 0.85, "used": 0.7, "worn": 0.5, "broken": 0.15,
}

# For these categories, whether the item works can change the route from reuse
# to recycling even when marketplace evidence produced a confident price.
FUNCTION_DEPENDENT_CATEGORIES = {
    "electronics", "computer", "monitor", "appliance",
}

FUNCTION_TERMS = (
    "work", "function", "run", "power", "turns on", "charge", "battery", "screen",
    "работ", "функци", "исправ", "вклуч", "полни", "батери", "екран",
)
CONDITION_TERMS = (
    "condition", "damage", "scratch", "crack", "dent", "tear", "stain",
    "rust", "missing", "complete", "accessor", "состојб", "оштет", "греб",
    "пук", "вдлаб", "скинат", "дамк", "рѓ", "недостига", "додатоц",
)
MATERIAL_TERMS = (
    "material", "wood", "chipboard", "leather", "fabric", "metal", "glass",
    "plastic", "gold", "silver", "материјал", "дрво", "иверица", "кожа",
    "ткаенина", "метал", "стакло", "пластик", "злат", "сребр",
)
MATERIAL_SENSITIVE_CATEGORIES = {"furniture", "houseware", "clothing", "shoes"}


def _fingerprint(comp: Comparable) -> tuple[str, int, str]:
    title = " ".join(comp.title.casefold().split())
    url = comp.url.split("?", 1)[0].rstrip("/")
    return title, comp.price_den, url


def usable(comps: Sequence[Comparable]) -> list[Comparable]:
    """Drop stale, token-priced and duplicate listings before counting them."""
    result: list[Comparable] = []
    seen_urls: set[str] = set()
    seen_title_prices: set[tuple[str, int]] = set()
    for comp in comps:
        title, price, url = _fingerprint(comp)
        title_price = (title, price)
        if price < MIN_REAL_PRICE_DEN or not (0 <= comp.posted_days_ago <= MAX_COMP_AGE_DAYS):
            continue
        if url in seen_urls or title_price in seen_title_prices:
            continue
        seen_urls.add(url)
        seen_title_prices.add(title_price)
        result.append(comp)
    return result


def _trim_outliers(comps: list[Comparable]) -> list[Comparable]:
    """Use Tukey fences when enough observations exist; keep thin markets whole."""
    if len(comps) < 5:
        return comps
    ordered = sorted(c.price_den for c in comps)
    q1, _, q3 = statistics.quantiles(ordered, n=4, method="inclusive")
    iqr = q3 - q1
    if iqr <= 0:
        return comps
    low_fence, high_fence = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    trimmed = [c for c in comps if low_fence <= c.price_den <= high_fence]
    return trimmed if len(trimmed) >= MIN_COMPS else comps


def price_verdict(
    comps: Sequence[Comparable], condition: Optional[str] = None,
) -> PriceVerdict:
    """Turn evidence into a point, a range, or an explicit refusal to guess."""
    good = _trim_outliers(usable(comps))
    factor = CONDITION_FACTOR.get((condition or "used").lower(), CONDITION_FACTOR["used"])
    if not good:
        return PriceVerdict(
            kind="unknown", low_den=None, high_den=None,
            reason="no comparable listings found, so we are not guessing a price",
            comparables=[],
        )

    hybrid = os.getenv("VREDI_HYBRID_PRICING", "true").lower() in {"true", "1", "yes"}
    if hybrid:
        # Used vs used has ratio 1, not a second 30% discount. These existing
        # relative-condition factors remain heuristics, not measured depreciation.
        prices = sorted(round(c.price_den * factor / CONDITION_FACTOR.get(c.condition, factor)) for c in good)
        factor = 1.0
    else:
        prices = sorted(c.price_den for c in good)
    mid = statistics.median(prices)
    if len(good) < MIN_COMPS:
        return PriceVerdict(
            kind="range", low_den=max(0, int(mid * factor * 0.5)),
            high_den=int(mid * factor * 1.5),
            reason=f"only {len(good)} comparable listing{'s' if len(good) != 1 else ''} found, so this is a wide range",
            comparables=good,
        )

    lo, hi = prices[0], prices[-1]
    spread = (hi - lo) / mid if mid else 0
    if spread > 1.5:
        return PriceVerdict(
            kind="range", low_den=int(lo * factor), high_den=int(hi * factor),
            reason=f"{len(good)} listings, but they range from {lo} to {hi} den — the condition decides where in that band you land",
            comparables=good,
        )

    return PriceVerdict(
        kind="point", low_den=int(mid * factor * 0.9), high_den=int(mid * factor * 1.1),
        reason=f"median of {len(good)} comparable listings, adjusted for relative condition" if hybrid else f"median of {len(good)} comparable listings, adjusted for condition",
        comparables=good,
    )


def offerable(dest: Destination, category: str) -> bool:
    return dest.verified and category in dest.accepts


def needs_question(item: Item, verdict: PriceVerdict) -> Optional[str]:
    """Return only a fact that can still change the route or supported price.

    Identification models often list every uncertainty they can imagine. That
    is useful internally, but asking for a chair model or serial number creates
    friction without changing the recommendation. Exact identity is handled by
    ``identity_gate``; this gate is deliberately limited to function, condition,
    completeness and price-relevant materials.
    """
    if item.category in FUNCTION_DEPENDENT_CATEGORIES:
        function = function_question(item)
        if function:
            return function
    if verdict.kind == "point":
        return None
    decisive = CONDITION_TERMS
    if item.category in MATERIAL_SENSITIVE_CATEGORIES | FUNCTION_DEPENDENT_CATEGORIES:
        decisive = (*decisive, *MATERIAL_TERMS)
    return next(
        (unknown for unknown in item.unknowns
         if any(term in unknown.casefold() for term in decisive)),
        None,
    )


def function_question(item: Item) -> Optional[str]:
    """Return a function/critical-damage fact that can change reuse to waste."""
    if item.category not in FUNCTION_DEPENDENT_CATEGORIES:
        return None
    decisive = (*FUNCTION_TERMS, *CONDITION_TERMS)
    return next(
        (unknown for unknown in item.unknowns
         if any(term in unknown.casefold() for term in decisive)),
        None,
    )


def skip_pricing(item: Item) -> bool:
    return not item.resale_plausible
