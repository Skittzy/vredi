"""Find comparable marketplace listings without making the demo depend on Wi-Fi."""

from __future__ import annotations

import json
import os
import pathlib
import re
import unicodedata
from typing import Iterable

from observability import pipeline_trace
from verify.confidence_gate import MIN_COMPS
from verify.types import Comparable, Condition

DATA = pathlib.Path(__file__).resolve().parent.parent / "data" / "comparables"

# The previous taxonomy stored small household machines separately. Keep that
# reviewed evidence available while all new recognition uses canonical
# ``appliance``.
CACHE_CATEGORIES = {
    "appliance": ("appliance", "small-appliance"),
}

STOP_WORDS = {
    "a", "an", "and", "for", "in", "na", "of", "so", "the", "vo", "za",
    "prodavam", "prodazba", "se", "продавам", "продажба", "се", "за", "во",
    "на", "од", "со", "used", "polovno", "poloven", "користен", "користена",
    "odlicen", "odlicna", "sostojba", "одлична", "состојба",
}

GENERIC_WORDS = {
    "aparat", "апарат", "kafe", "кафе", "masina", "машина", "machine",
    "laptop", "лаптоп", "telefon", "телефон", "phone", "kompjuter", "компјутер",
    "monitor", "монитор", "tv", "televizor", "телевизор", "stol", "стол",
    "masa", "маса", "mebel", "мебел", "sofa", "софа", "trosed", "тросед",
    "jakna", "јакна", "patiki", "патики",
    "small", "appliance", "appliances", "electronics", "computer", "furniture",
    "clothing",
}

TOKEN_ALIASES = {
    "whirpool": "whirlpool",
}


class SearchResults(list[Comparable]):
    """comparable rows plus whether a failed live lookup required the cache."""

    def __init__(self, rows: Iterable[Comparable] = (), *,
                 live_failed: bool = False,
                 used_cache_fallback: bool = False, ebay_attempted: bool = False):
        super().__init__(rows)
        self.live_failed = live_failed
        self.used_cache_fallback = used_cache_fallback
        self.ebay_attempted = ebay_attempted


def search_comparables(
    query: str,
    category: str,
    condition: Condition | None = "used",
    max_age_days: int = 180,
) -> list[Comparable]:
    """Return deterministic cached results, or live results with safe fallback."""
    mode = os.getenv("COMPARABLES_MODE", "cached").lower()
    pipeline_trace.annotate(
        comparables_mode=mode,
        external_marketplaces_contacted=[] if mode != "live" else [
            "pazar3", "reklama5", "ebay-de-if-needed",
        ],
    )
    if mode == "live":
        live_failed = False
        ebay_attempted = False
        try:
            live = _live(query, category, condition, max_age_days)
            live_failed = getattr(live, "live_failed", False)
            ebay_attempted = getattr(live, "ebay_attempted", False)
            if live:
                pipeline_trace.annotate(comparable_matches=len(live))
                return live
        except (OSError, TypeError, ValueError, TimeoutError):
            live_failed = True
        fallback = SearchResults(
            _cached(query, category, max_age_days, condition),
            used_cache_fallback=live_failed,
            ebay_attempted=ebay_attempted,
        )
        pipeline_trace.annotate(
            comparable_matches=len(fallback),
            used_cache_fallback=live_failed,
        )
        return fallback
    cached = SearchResults(_cached(query, category, max_age_days, condition))
    pipeline_trace.annotate(
        comparable_matches=len(cached),
        cache_files=[
            f"data/comparables/{name}.json"
            for name in CACHE_CATEGORIES.get(category, (category,))
        ],
    )
    return cached


def _cached(query: str, category: str, max_age_days: int,
            condition: Condition | None = "used") -> list[Comparable]:
    rows: list[dict] = []
    for cache_category in CACHE_CATEGORIES.get(category, (category,)):
        path = DATA / f"{cache_category}.json"
        if not path.exists():
            continue
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        if isinstance(loaded, list):
            rows.extend(loaded)
    hits: list[Comparable] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        if row.get("posted_days_ago", max_age_days + 1) > max_age_days:
            continue
        if not _condition_matches(condition, str(row.get("condition", "used"))):
            continue
        if not _matches(query, str(row.get("title", ""))):
            continue
        try:
            hits.append(Comparable(**{**row, "condition": row.get("condition") or ""}))
        except (TypeError, ValueError):
            continue
    return _dedupe(hits)


def _normalise(value: str) -> list[str]:
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    # Marketplace sellers alternate between DeLonghi, De'Longhi and De Longhi.
    value = value.replace("’", "").replace("'", "").replace("`", "")
    words = [w for w in re.findall(r"[\w]+", value, flags=re.UNICODE)
             if len(w) > 1 and w not in STOP_WORDS]
    return [TOKEN_ALIASES.get(word, word) for word in words]


def _condition_matches(requested: Condition | None, candidate: str) -> bool:
    """Keep the existing new/non-new filter without rewriting the item's condition.

    Missing condition retains the historical non-new search fallback. The full
    condition still reaches pricing, which applies its existing finer factors.
    """
    requested = (requested or "used").lower()
    candidate = (candidate or "used").lower()
    return candidate == "new" if requested == "new" else candidate != "new"


def _matches(query: str, title: str) -> bool:
    """Match identifying words, favouring model numbers and rare tokens."""
    query_tokens = _normalise(query)
    title_words = _normalise(title)
    title_tokens = set(title_words)
    if not query_tokens or not title_tokens:
        return False

    model_tokens = {t for t in query_tokens if any(ch.isdigit() for ch in t)}
    if model_tokens and not model_tokens.issubset(title_tokens):
        return False

    specific = [t for t in query_tokens if t not in GENERIC_WORDS]
    if specific:
        collapsed_title = "".join(title_words)

        def present(token: str) -> bool:
            return token in title_tokens or (len(token) > 4 and token in collapsed_title)

        if not present(specific[0]):
            return False
        # With make + model, both must agree (ThinkPad must not become IdeaPad).
        # Longer descriptions tolerate one missing descriptive word.
        required = max(1, (len(specific) * 2 + 2) // 3)
        return sum(present(t) for t in specific) >= required

    generic = set(query_tokens)
    return len(generic & title_tokens) >= min(2, len(generic))


def _dedupe(comps: Iterable[Comparable]) -> list[Comparable]:
    """Collapse repeated URLs and cross-posted title/price clones."""
    seen_urls: set[str] = set()
    seen_fingerprints: set[tuple[tuple[str, ...], int]] = set()
    unique: list[Comparable] = []
    for comp in comps:
        canonical_url = comp.url.split("?", 1)[0].rstrip("/")
        fingerprint = (tuple(_normalise(comp.title)), comp.price_den)
        if canonical_url in seen_urls or fingerprint in seen_fingerprints:
            continue
        seen_urls.add(canonical_url)
        seen_fingerprints.add(fingerprint)
        unique.append(comp)
    return unique


def _live(query: str, category: str, condition: Condition | None,
          max_age_days: int) -> list[Comparable]:
    """Prefer Macedonian evidence; use eBay.de only below the local threshold."""
    from tools.collect_comparables import fetch_pazar3_query, fetch_reklama5_query

    local_rows: list[dict] = []
    live_failed = False
    for fetcher in (fetch_pazar3_query, fetch_reklama5_query):
        try:
            local_rows.extend(fetcher(query, limit=30))
        except (OSError, TypeError, ValueError, TimeoutError):
            live_failed = True
            continue
    local = _usable_matches(local_rows, query, condition, max_age_days)
    if len(local) >= MIN_COMPS:
        return SearchResults(local, live_failed=live_failed)

    # Germany is deliberately a secondary market. Currency conversion happens
    # in tools.ebay_de and the comparison retains its visible source label.
    try:
        from tools.ebay_de import fetch_query as fetch_ebay_de
        fallback = _usable_matches(
            fetch_ebay_de(query, limit=30), query, condition, max_age_days,
        )
        return SearchResults(
            _dedupe([*local, *fallback]),
            live_failed=live_failed,
            ebay_attempted=True,
        )
    except (KeyError, OSError, TypeError, ValueError, TimeoutError):
        return SearchResults(local, live_failed=True, ebay_attempted=True)


def _usable_matches(rows: Iterable[dict], query: str, condition: Condition | None,
                    max_age_days: int) -> list[Comparable]:
    comps: list[Comparable] = []
    for row in rows:
        try:
            comp = Comparable(**{**row, "condition": row.get("condition") or ""})
        except (TypeError, ValueError):
            continue
        if (comp.posted_days_ago <= max_age_days
                and _condition_matches(condition, comp.condition)
                and _matches(query, comp.title)):
            comps.append(comp)
    return _dedupe(comps)
