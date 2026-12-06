"""eBay.de price-comparison fallback using eBay's official Browse API.

The API returns current listings, not completed sales. Vredi uses it only when
the two Macedonian marketplaces do not provide enough matching evidence.
"""

from __future__ import annotations

import base64
import datetime as dt
import json
import os
from urllib.parse import urlencode
from urllib.request import Request, urlopen

EUR_TO_DEN = float(os.getenv("EUR_TO_DEN", "61.5"))
TIMEOUT_SECONDS = float(os.getenv("COMPARABLES_TIMEOUT_SECONDS", "12"))
TOKEN_URL = "https://api.ebay.com/identity/v1/oauth2/token"
SEARCH_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search"
SCOPE = "https://api.ebay.com/oauth/api_scope"


def configured() -> bool:
    """Keep eBay opt-in: a live API key must never be required for Vredi."""
    enabled = os.getenv("EBAY_DE_ENABLED", "true").lower() not in {"0", "false", "no"}
    return enabled and bool(os.getenv("EBAY_CLIENT_ID")) and bool(os.getenv("EBAY_CLIENT_SECRET"))


def _request_json(request: Request) -> dict:
    with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        raw = response.read().decode("utf-8")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("eBay returned a non-object response")
    return data


def _token() -> str:
    client_id = os.environ["EBAY_CLIENT_ID"]
    client_secret = os.environ["EBAY_CLIENT_SECRET"]
    credentials = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    request = Request(
        TOKEN_URL,
        data=urlencode({"grant_type": "client_credentials", "scope": SCOPE}).encode(),
        headers={
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    token = _request_json(request).get("access_token")
    if not isinstance(token, str) or not token:
        raise ValueError("eBay did not return an application token")
    return token


def _age_days(raw_date: object) -> int:
    if not isinstance(raw_date, str):
        return 0
    try:
        posted = dt.datetime.fromisoformat(raw_date.replace("Z", "+00:00")).date()
    except ValueError:
        return 0
    return max(0, (dt.date.today() - posted).days)


def fetch_query(query: str, limit: int = 25) -> list[dict]:
    """Return eBay.de listing metadata converted from EUR to denari."""
    if not configured():
        return []
    token = _token()
    params = urlencode({"q": query, "limit": min(max(limit, 1), 200)})
    request = Request(
        f"{SEARCH_URL}?{params}",
        headers={
            "Authorization": f"Bearer {token}",
            "X-EBAY-C-MARKETPLACE-ID": "EBAY_DE",
            "Accept-Language": "de-DE",
        },
    )
    results = _request_json(request).get("itemSummaries", [])
    if not isinstance(results, list):
        return []
    rows: list[dict] = []
    for item in results:
        if not isinstance(item, dict):
            continue
        price = item.get("price", {})
        try:
            amount = float(price.get("value", 0))
        except (AttributeError, TypeError, ValueError):
            continue
        currency = price.get("currency") if isinstance(price, dict) else None
        title, url = item.get("title"), item.get("itemWebUrl")
        if currency != "EUR" or amount <= 0 or not isinstance(title, str) or not isinstance(url, str) or not url:
            continue
        rows.append({
            "title": title.strip(),
            "price_den": round(amount * EUR_TO_DEN),
            "url": url,
            "posted_days_ago": _age_days(item.get("itemCreationDate")),
            "condition": str(item.get("condition") or "").lower(),
            "source": "ebay-de",
        })
        if len(rows) >= limit:
            break
    return rows
