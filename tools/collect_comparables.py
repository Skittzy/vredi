"""Collect public listing metadata for the offline comparables cache.

Usage: python -m tools.collect_comparables
Only title, asking price, URL and visible age are retained; images and seller data
are never downloaded. Requests are serial and delayed by two seconds.
"""

from __future__ import annotations

import datetime as dt
import html
from html.parser import HTMLParser
import json
import os
import pathlib
import re
import time
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

DATA = pathlib.Path(__file__).resolve().parent.parent / "data" / "comparables"
PAZAR3_BASE = "https://www.pazar3.mk/oglasi/q-{}"
REKLAMA5_BASE = "https://www.reklama5.mk/Search?{}"
USER_AGENT = "VrediHackathon/1.0 (+https://github.com/vredi; public-metadata-cache)"
EUR_TO_DEN = float(os.getenv("EUR_TO_DEN", "61.5"))
TIMEOUT_SECONDS = float(os.getenv("COMPARABLES_TIMEOUT_SECONDS", "12"))

QUERIES = {
    "appliance": (
        "masina za perenje", "frizider", "sporet",
        "kafemat", "pravosmukalka", "mikser",
    ),
    "electronics": ("iphone 13", "samsung galaxy", "televizor"),
    "computer": ("laptop", "macbook", "thinkpad"),
    "furniture": ("trosed", "masa", "plakar"),
    "clothing": ("jakna", "fustan", "patiki"),
}


class JsonLdParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.capture = False
        self.blocks: list[str] = []
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "script" and dict(attrs).get("type") == "application/ld+json":
            self.capture = True
            self._parts = []

    def handle_data(self, data: str) -> None:
        if self.capture:
            self._parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self.capture:
            self.blocks.append("".join(self._parts))
            self.capture = False


def _visible_ages(page: str) -> dict[str, int]:
    today = dt.date.today()
    months = {"јан": 1, "фев": 2, "мар": 3, "апр": 4, "мај": 5, "јун": 6,
              "јул": 7, "авг": 8, "септ": 9, "окт": 10, "ноем": 11, "дек": 12}
    result: dict[str, int] = {}
    pattern = re.compile(r'data-product-id="(\d+)".*?pull-right ci-text-right">\s*([^<]+)<', re.S)
    for listing_id, raw in pattern.findall(page):
        words = html.unescape(raw).strip().replace(".", "").split()
        if len(words) < 2 or not words[0].isdigit():
            continue
        month = months.get(words[1][:4])
        if month is None:
            continue
        posted = dt.date(today.year, month, int(words[0]))
        if posted > today:
            posted = posted.replace(year=today.year - 1)
        result[listing_id] = max(0, (today - posted).days)
    return result


def _products(page: str) -> list[dict]:
    parser = JsonLdParser()
    parser.feed(page)
    for block in parser.blocks:
        try:
            payload = json.loads(block)
        except (json.JSONDecodeError, AttributeError):
            continue
        if not isinstance(payload, dict):
            continue
        graph = payload.get("@graph")
        if not isinstance(graph, list):
            continue
        for node in graph:
            if not isinstance(node, dict) or node.get("@type") != "ItemList":
                continue
            entries = node.get("itemListElement")
            if not isinstance(entries, list):
                return []
            return [
                item
                for entry in entries
                if isinstance(entry, dict)
                and isinstance((item := entry.get("item")), dict)
            ]
    return []


def _request_page(url: str) -> str:
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept-Language": "mk"})
    with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return response.read().decode("utf-8", errors="replace")


def _rows_from_products(products: list[dict], *, source: str,
                        ages: dict[str, int], limit: int) -> list[dict]:
    """Normalise public JSON-LD ItemList entries from local marketplaces."""
    rows: list[dict] = []
    seen: set[str] = set()
    for product in products:
        offer = product.get("offers", {})
        listing_url = str(product.get("url", ""))
        listing_id = listing_url.rstrip("/").rsplit("/", 1)[-1]
        price = float(offer.get("price", 0) or 0)
        if offer.get("priceCurrency") == "EUR":
            price *= EUR_TO_DEN
        if not listing_url or listing_url in seen or price < 50:
            continue
        seen.add(listing_url)
        rows.append({
            "title": str(product.get("name", "")).strip(),
            "price_den": round(price),
            "url": listing_url,
            "posted_days_ago": ages.get(listing_id, 0),
            # Missing source metadata is unknown, not evidence of working order.
            "condition": _product_condition(product, offer),
            "source": source,
        })
        if len(rows) == limit:
            break
    return rows


def _product_condition(product: dict, offer: dict) -> str:
    raw = str(offer.get("itemCondition") or product.get("itemCondition") or "")
    return {
        "NewCondition": "new", "UsedCondition": "used",
        "DamagedCondition": "broken", "RefurbishedCondition": "refurbished",
    }.get(raw.rstrip("/").rsplit("/", 1)[-1], raw)


def fetch_pazar3_query(query: str, limit: int = 25) -> list[dict]:
    page = _request_page(PAZAR3_BASE.format(quote(query.replace(" ", "-"))))
    return _rows_from_products(
        _products(page), source="pazar3", ages=_visible_ages(page), limit=limit,
    )


def fetch_reklama5_query(query: str, limit: int = 25) -> list[dict]:
    """Collect Reklama5 public search metadata, when the site permits access.

    Some requests receive a Cloudflare challenge. Raise an ordinary I/O failure
    in that case so callers can keep using local cached evidence safely.
    """
    params = urlencode({"city": "", "q": query, "sell": "1", "includeold": "1"})
    page = _request_page(REKLAMA5_BASE.format(params))
    if "Just a moment" in page or "challenges.cloudflare.com" in page:
        raise OSError("Reklama5 returned an anti-bot challenge")
    return _rows_from_products(_products(page), source="reklama5", ages={}, limit=limit)


# Existing callers keep their original Pazar3-only name.
def fetch_query(query: str, limit: int = 25) -> list[dict]:
    return fetch_pazar3_query(query, limit)


def main() -> None:
    from tools.search_comparables import _matches

    DATA.mkdir(parents=True, exist_ok=True)
    request_count = 0
    for category, queries in QUERIES.items():
        rows: list[dict] = []
        seen: set[str] = set()
        for query in queries:
            if request_count:
                time.sleep(2)
            request_count += 1
            # Search pages can contain promoted listings from unrelated categories.
            # Pull the whole visible page, then apply Vredi's matcher. Reklama5
            # can deny automated collection; leave existing evidence intact when
            # it does rather than fabricating an empty marketplace result.
            for fetcher in (fetch_pazar3_query, fetch_reklama5_query):
                try:
                    candidates = fetcher(query, limit=60)
                except (OSError, ValueError, TimeoutError) as error:
                    print(f"{fetcher.__name__}: {error}")
                    continue
                for row in candidates:
                    if _matches(query, row["title"]) and row["url"] not in seen:
                        rows.append(row)
                        seen.add(row["url"])
                    if len(rows) == 25:
                        break
                if len(rows) == 25:
                    break
            if len(rows) == 25:
                break
        (DATA / f"{category}.json").write_text(
            json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{category}: {len(rows)}")


if __name__ == "__main__":
    main()
