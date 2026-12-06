import datetime as dt

from tools import collect_comparables, ebay_de, search_comparables


def test_marketplace_json_ld_with_null_collections_is_an_empty_result():
    assert collect_comparables._products(
        '<script type="application/ld+json">{"@graph":null}</script>'
    ) == []
    assert collect_comparables._products(
        '<script type="application/ld+json">'
        '{"@graph":[{"@type":"ItemList","itemListElement":null}]}'
        '</script>'
    ) == []


def test_reklama5_challenge_is_not_treated_as_a_listing(monkeypatch):
    monkeypatch.setattr(collect_comparables, "_request_page", lambda _: "Just a moment... challenges.cloudflare.com")
    try:
        collect_comparables.fetch_reklama5_query("iPhone 13")
    except OSError as error:
        assert "anti-bot" in str(error)
    else:
        raise AssertionError("a challenge page must fail closed")


def test_ebay_de_fetch_converts_euros_and_sets_marketplace(monkeypatch):
    monkeypatch.setenv("EBAY_DE_ENABLED", "true")
    monkeypatch.setenv("EBAY_CLIENT_ID", "client")
    monkeypatch.setenv("EBAY_CLIENT_SECRET", "secret")
    monkeypatch.setattr(ebay_de, "_token", lambda: "token")
    seen = {}
    yesterday = dt.date.today() - dt.timedelta(days=1)

    def request_json(request):
        seen.update(dict(request.headers))
        return {"itemSummaries": [{
            "title": "Apple iPhone 13 128 GB", "itemWebUrl": "https://www.ebay.de/itm/1",
            "price": {"value": "200.00", "currency": "EUR"},
            "itemCreationDate": f"{yesterday.isoformat()}T10:00:00.000Z", "condition": "USED",
        }]}

    monkeypatch.setattr(ebay_de, "_request_json", request_json)
    rows = ebay_de.fetch_query("iPhone 13")
    assert rows == [{
        "title": "Apple iPhone 13 128 GB", "price_den": 12300,
        "url": "https://www.ebay.de/itm/1", "posted_days_ago": 1,
        "condition": "used", "source": "ebay-de",
    }]
    assert seen["X-ebay-c-marketplace-id"] == "EBAY_DE"


def test_ebay_de_is_used_only_when_local_sources_are_thin(monkeypatch):
    local = [{"title": "Apple iPhone 13 128 GB", "price_den": 18000,
              "url": "https://pazar3.mk/1", "posted_days_ago": 2, "source": "pazar3"}]
    ebay = [{"title": "Apple iPhone 13 256 GB", "price_den": 15000,
             "url": "https://ebay.de/1", "posted_days_ago": 2, "source": "ebay-de"}]
    monkeypatch.setattr(collect_comparables, "fetch_pazar3_query", lambda *_args, **_kwargs: local)
    monkeypatch.setattr(collect_comparables, "fetch_reklama5_query", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *_args, **_kwargs: ebay)
    rows = search_comparables._live("iPhone 13", "electronics", "used", 180)
    assert {row.source for row in rows} == {"pazar3", "ebay-de"}


def test_ebay_de_is_not_called_when_local_sources_meet_the_threshold(monkeypatch):
    rows = [{"title": f"Apple iPhone 13 {storage} GB", "price_den": 18000 + index,
             "url": f"https://pazar3.mk/{index}", "posted_days_ago": 2, "source": "pazar3"}
            for index, storage in enumerate((64, 128, 256), 1)]
    monkeypatch.setattr(collect_comparables, "fetch_pazar3_query", lambda *_args, **_kwargs: rows)
    monkeypatch.setattr(collect_comparables, "fetch_reklama5_query", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError()))
    results = search_comparables._live("iPhone 13", "electronics", "used", 180)
    assert len(results) == 3


def test_malformed_live_marketplace_response_falls_through_without_crashing(monkeypatch):
    monkeypatch.setattr(collect_comparables, "fetch_pazar3_query", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(collect_comparables, "fetch_reklama5_query", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *_args, **_kwargs: [])
    results = search_comparables._live("Casio A168", "electronics", "used", 180)
    assert results == []
    assert results.live_failed is True


def test_used_search_excludes_new_listings(tmp_path, monkeypatch):
    import json

    monkeypatch.setattr(search_comparables, "DATA", tmp_path)
    monkeypatch.setenv("COMPARABLES_MODE", "cached")
    (tmp_path / "electronics.json").write_text(json.dumps([{
        "title": "Samsung S26", "price_den": 42000, "url": "https://example.mk/new",
        "posted_days_ago": 1, "condition": "new", "source": "reklama5",
    }]), encoding="utf-8")
    assert search_comparables.search_comparables("Samsung S26", "electronics", "used") == []
