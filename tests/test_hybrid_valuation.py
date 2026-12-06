"""Hybrid valuation contracts with no live model, web or marketplace calls."""
from dataclasses import asdict
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from agents import comparable_review, decide, llm, valuation
from api import main as api_main
from tests.test_pipeline import photo_bytes
from tools import ebay_de
from tools.search_comparables import SearchResults
from verify.confidence_gate import price_verdict
from verify.types import Comparable, Item, PriceVerdict


@pytest.fixture(autouse=True)
def hybrid(monkeypatch):
    monkeypatch.setenv("VREDI_HYBRID_PRICING", "true")
    monkeypatch.setenv("VREDI_PRICE_WEB_SEARCH", "true")
    monkeypatch.setenv("COMPARABLES_MODE", "cached")
    monkeypatch.setenv("EUR_TO_DEN", "61.5")
    monkeypatch.setattr(llm, "ask", lambda *_a, **_k: pytest.fail("Unexpected model call"))
    monkeypatch.setattr(llm, "ask_with_web_search", lambda *_a, **_k: pytest.fail("Unexpected search call"))
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *_a, **_k: pytest.fail("Unexpected marketplace call"))


def item(**changes):
    return Item(**{"category": "electronics", "item_type": "smartphone", "make": "Apple",
                   "model": "iPhone 13", "condition": "used", "identity_confidence": "high", **changes})


def comp(price=10000, source="pazar3", **changes):
    return Comparable(**{"title": "Apple iPhone 13", "price_den": price,
                         "url": f"https://{source}.example/{price}", "condition": "used",
                         "source": source, "posted_days_ago": 1, **changes})


def guess(low=8000, high=12000):
    return {"low_den": low, "high_den": high, "explanation": "Unverified approximate value", "assumptions": []}


def research(blind=None, refs=()):
    return {"blind": blind, "references": list(refs), "web_status": "complete", "failures": []}


def reference(**changes):
    return {"url": "https://example.mk/product", "product": "Apple iPhone 13",
            "model": "iPhone 13", "price": 200.0, "currency": "EUR", "condition": "used",
            "country": "North Macedonia", "sale_type": "asking", "comparable": True,
            "reason": "Same device and condition", "price_quote": "Price: 200 EUR", **changes}


def mock_prepare(monkeypatch, refs=None, urls=None, blind=None):
    calls = []
    def ask(prompt, **kwargs):
        calls.append(("blind", prompt, kwargs))
        return blind or guess()
    def web(prompt, **kwargs):
        calls.append(("web", prompt, kwargs))
        return {"references": refs or []}, tuple(urls or [])
    monkeypatch.setattr(llm, "ask", ask)
    monkeypatch.setattr(llm, "ask_with_web_search", web)
    return calls


def test_blind_before_web_with_bounded_calls_and_provenance(monkeypatch):
    ref = reference()
    calls = mock_prepare(monkeypatch, [ref], [ref["url"]])
    result = valuation.prepare(item())
    assert [c[0] for c in calls] == ["blind", "web"]
    assert "marketplace" not in json.loads(calls[0][1].split("\nitem_data:\n")[1])
    assert "price Macedonia" in calls[1][1]
    assert "8000" not in calls[1][1]  # do not bias extraction with the blind guess
    assert calls[0][2]["timeout_seconds"] == 20
    assert calls[1][2]["timeout_seconds"] == 25 and calls[1][2]["max_retries"] == 0
    stored = result["references"][0]
    assert stored["price_den"] == 12300 and stored["verified"] is False
    assert stored["used_for_estimate"] and stored["retrieved_at"]
    assert stored["sale_type"] == "asking" and stored["country"] == "North Macedonia"


@pytest.mark.parametrize("changes", [
    {"url": "https://invented.example/item"}, {"url": "javascript:alert(1)"},
    {"price_quote": "Contact for price"}, {"price_quote": "Price 300 EUR"},
])
def test_unconsulted_or_unsubstantiated_reference_is_discarded(monkeypatch, changes):
    mock_prepare(monkeypatch, [reference(**changes)], ["https://example.mk/product"])
    assert valuation.prepare(item())["references"] == []


@pytest.mark.parametrize("changes", [
    {"product": "Protective case for Apple iPhone 13"},
    {"product": "Apple iPhone 13 Pro"}, {"model": "iPhone 14"},
    {"condition": None}, {"condition": "broken"}, {"condition": "new", "sale_type": "new_retail"},
    {"sale_type": "refurbished"}, {"sale_type": "unknown"}, {"comparable": False},
    {"product": "Samsung smartphone"},
])
def test_incompatible_or_context_references_cannot_anchor_price(monkeypatch, changes):
    ref = reference(**changes)
    mock_prepare(monkeypatch, [ref], [ref["url"]])
    result = valuation.prepare(item())
    assert len(result["references"]) == 1
    assert not result["references"][0]["used_for_estimate"]
    final = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), result)
    assert final.valuation["basis"] == "ai_only"


def test_duplicate_sources_do_not_add_evidence(monkeypatch):
    ref = reference()
    mock_prepare(monkeypatch, [ref, ref], [ref["url"]])
    assert len(valuation.prepare(item())["references"]) == 1


@pytest.mark.parametrize("price,quote,expected", [
    (199.99, "Price: 199 EUR", False), (199.99, "Price: 199,99 EUR", True),
    (12300, "Price: 12.300 MKD", True), (12300, "Price: 12 300,00 MKD", True),
    (200, "Price: 200.00 EUR", True),
])
def test_price_excerpt_must_match_exact_amount(price, quote, expected):
    ref = valuation.Reference.model_validate(reference(price=price, price_quote=quote))
    assert valuation._quoted_price(ref) is expected


def test_web_failure_keeps_blind_estimate_and_blind_failure_can_use_web(monkeypatch):
    mock_prepare(monkeypatch)
    def fail(*_args, **_kwargs):
        raise TimeoutError("upstream")
    monkeypatch.setattr(llm, "ask_with_web_search", fail)
    prepared = valuation.prepare(item())
    assert prepared["blind"] and prepared["web_status"] == "failed"
    ref = reference()
    mock_prepare(monkeypatch, [ref], [ref["url"]])
    monkeypatch.setattr(llm, "ask", fail)
    prepared = valuation.prepare(item())
    assert prepared["blind"] is None and prepared["references"][0]["used_for_estimate"]


def test_web_disabled_makes_no_search_call(monkeypatch):
    monkeypatch.setenv("VREDI_PRICE_WEB_SEARCH", "false")
    monkeypatch.setattr(llm, "ask", lambda *_a, **_k: guess())
    assert valuation.prepare(item())["web_status"] == "disabled"


@pytest.mark.parametrize("changes", [{"item_type": None}, {"identity_confidence": "low"}, {"condition": None}])
def test_unknown_target_does_not_get_an_ai_fallback(changes):
    prepared = valuation.prepare(item(**changes))
    assert prepared["blind"] is None and not prepared["references"]


def test_local_evidence_takes_priority_over_foreign_prices():
    local = comp()
    foreign = comp(90000, "ebay-de")
    assert valuation.preferred_market([foreign, local]) == [local]
    assert valuation.preferred_market([foreign]) == [foreign]


@pytest.mark.parametrize("condition", ["new", "like-new", "used", "worn", "broken"])
def test_matching_conditions_are_not_discounted_twice(condition):
    rows = [comp(p, condition=condition) for p in (9800, 10000, 10200)]
    verdict = price_verdict(rows, condition)
    assert (verdict.low_den, verdict.high_den) == (9000, 11000)
    assert verdict.comparables == rows  # raw asking prices retained


def test_relative_condition_and_legacy_rollback(monkeypatch):
    rows = [comp(p) for p in (9800, 10000, 10200)]
    assert price_verdict(rows, "worn").high_den < price_verdict(rows, "used").high_den
    monkeypatch.setenv("VREDI_HYBRID_PRICING", "false")
    assert price_verdict(rows, "used").low_den == 6300


def test_ai_refines_suggestion_inside_unchanged_market_range():
    market = price_verdict([comp(p) for p in (9800, 10000, 10200)], "used")
    final = valuation.finalize(item(), market, research(guess(10500, 11500)))
    assert final.low_den == market.low_den and final.high_den == market.high_den
    assert final.valuation["suggested_den"] == 11000
    assert final.valuation["basis"] == "local_market"
    assert final.valuation["confidence"] == "medium"
    assert final.comparables[0] is market.comparables[0]


def test_large_disagreement_is_not_averaged():
    market = price_verdict([comp(p) for p in (980, 1000, 1020)], "used")
    final = valuation.finalize(item(), market, research(guess(7000, 9000)))
    assert (final.low_den, final.high_den) == (900, 1100)
    assert final.valuation["suggested_den"] == 1000
    assert final.valuation["disagreement"] and final.valuation["confidence"] == "low"
    assert any(n["error"] == "price_disagreement" for n in valuation.notices(final, "en"))


def test_web_estimate_uses_blind_guess_only_within_research_band():
    prepared = research(guess(10000, 12000), [{"price_den": 10000, "used_for_estimate": True}])
    final = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), prepared)
    assert (final.low_den, final.high_den) == (6500, 13500)
    assert final.valuation["basis"] == "web_estimate"
    assert final.valuation["suggested_den"] == 11000
    assert final.comparables == []  # web extraction never masquerades as collected listings


def test_research_disagreement_retains_web_band_not_average():
    prepared = research(guess(80000, 100000), [{"price_den": 10000, "used_for_estimate": True}])
    final = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), prepared)
    assert final.valuation["suggested_den"] == 10000 and final.valuation["research_disagreement"]


@pytest.mark.parametrize("low,high,expected", [(8000, 12000, "sell"), (100, 300, "give"), (1000, 2000, "unknown")])
def test_rough_estimate_affects_recommendation_but_does_not_force_donation(low, high, expected):
    verdict = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), research(guess(low, high)))
    assert verdict.valuation["basis"] == "ai_only" and verdict.valuation["confidence"] == "low"
    assert decide.outcome_for(item(), verdict, donation_available=True) == expected
    assert decide.outcome_for(item(condition="broken"), verdict, donation_available=True) == "recycle"


def test_no_evidence_and_no_ai_estimate_abstains():
    final = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), research())
    assert not final.has_number and final.valuation["basis"] == "unavailable"


@pytest.mark.parametrize("bad_guess", [guess(0, 75000), guess(1000, 10000)])
def test_unhelpfully_broad_ai_price_range_is_not_shown(bad_guess):
    final = valuation.finalize(
        item(), PriceVerdict("unknown", None, None, "none"), research(bad_guess),
    )
    assert not final.has_number
    assert final.valuation["basis"] == "unavailable"
    assert final.valuation["ai_suggested_den"] is None


def test_prepare_rejects_zero_based_ai_range_but_keeps_researching(monkeypatch):
    calls = mock_prepare(monkeypatch, blind=guess(0, 75000))
    prepared = valuation.prepare(item())
    assert [call[0] for call in calls] == ["blind", "web"]
    assert prepared["blind"] is None
    assert "blind_estimate_unavailable" in prepared["failures"]


def test_foreign_only_prices_are_labelled():
    final = valuation.finalize(item(), price_verdict([comp(9000, "ebay-de")], "used"), research())
    assert final.valuation["basis"] == "foreign_market"
    assert valuation.notices(final, "mk")[0]["error"] == "foreign_price_estimate"


def test_fallback_after_rejected_local_listings_is_reviewed_once(monkeypatch):
    monkeypatch.setenv("COMPARABLES_MODE", "live")
    found = comparable_review.review(item(), [comp(title="Case for Apple iPhone 13")])
    calls = []
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *_a, **_k: calls.append("ebay") or [asdict(comp(15000, "ebay-de"))])
    monkeypatch.setattr(llm, "ask", lambda *_a, **_k: {"reviews": [{"listing_id": "listing-0001", "decision": "accepted", "reason": "compatible"}]})
    result = valuation.ebay_fallback(item(), found)
    assert len(result) == 1 and result[0].source == "ebay-de"
    assert result.counts == {"accepted": 1, "rejected": 1, "uncertain": 0}
    valuation.ebay_fallback(item(), result)
    assert calls == ["ebay"]


def test_cached_mode_never_calls_ebay():
    found = comparable_review.review(item(), [])
    assert valuation.ebay_fallback(item(), found) is found


@pytest.mark.parametrize("operation", ["scan", "answer"])
def test_api_order_fallback_notice_and_recommendation(monkeypatch, operation):
    order = []
    monkeypatch.setenv("VREDI_LANG", "en")
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item())
    monkeypatch.setattr(api_main.decide, "next_question", lambda *_a, **_k: None)
    monkeypatch.setattr(api_main.route, "has_destination_candidate", lambda *_: True)
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])
    monkeypatch.setattr(api_main.route, "destination_options_for", lambda *_: {})
    monkeypatch.setattr(api_main.route, "write_listing", lambda *_a, **_k: "listing")
    monkeypatch.setattr(llm, "ask", lambda *_a, **_k: order.append("blind") or guess())
    monkeypatch.setattr(llm, "ask_with_web_search", lambda *_a, **_k: (order.append("web") or {"references": []}, ()))
    monkeypatch.setattr(api_main.comparables, "find", lambda _: order.append("market") or SearchResults())
    with TestClient(api_main.app) as client:
        if operation == "scan":
            response = client.post("/api/scan", files={"photo": ("phone.jpg", photo_bytes(), "image/jpeg")})
        else:
            scan_id = api_main._remember_question(item(), "Does it work?")
            monkeypatch.setattr(api_main.decide, "apply_answer", lambda *_a, **_k: item())
            response = client.post("/api/answer", json={"scan_id": scan_id, "answer": "Yes"})
    assert response.status_code == 200
    result = response.json()
    assert order == ["blind", "web", "market"]
    assert result["outcome"] == "sell" and result["price"]["valuation"]["basis"] == "ai_only"
    assert {n["error"] for n in result["notices"]} == {"rough_price_estimate"}
    assert result["guessed_price"] is None  # production valuation is not the debug output


def test_unknown_identity_prevents_pricing_calls():
    verdict, _ = api_main._price_item(item(model=None))
    assert not verdict.has_number and verdict.valuation is None


def test_market_search_failure_retains_usable_ai_estimate(monkeypatch):
    mock_prepare(monkeypatch)
    def fail(_):
        raise TimeoutError("market")
    monkeypatch.setattr(api_main.comparables, "find", fail)
    verdict, found = api_main._price_item(item())
    assert verdict.has_number and not found
    assert "marketplace_search_unavailable" in verdict.valuation["research"]["failures"]


def test_pricing_wrapper_failure_uses_only_reviewed_original_evidence(monkeypatch):
    rows = [comp(p) for p in (9800, 10000, 10200)]
    monkeypatch.setattr(valuation, "prepare", lambda _: research(guess()))
    monkeypatch.setattr(api_main.comparables, "find", lambda _: rows)
    monkeypatch.setattr(llm, "ask", lambda *_a, **_k: {"reviews": [
        {"listing_id": f"listing-{i:04d}", "decision": "accepted", "reason": "compatible"}
        for i in range(1, 4)
    ]})
    def fail(*_a, **_k):
        raise ValueError("invalid price tool arguments")
    monkeypatch.setattr(api_main.price.llm, "call_tool", fail)
    verdict, _ = api_main._price_item(item())
    assert verdict.valuation["basis"] == "local_market"
    assert (verdict.low_den, verdict.high_den) == (9000, 11000)
    assert all(a is b for a, b in zip(rows, verdict.comparables))


def test_listing_writer_failure_does_not_discard_rough_valuation(monkeypatch):
    monkeypatch.setattr(api_main.route, "has_destination_candidate", lambda *_: True)
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])
    monkeypatch.setattr(api_main.route, "destination_options_for", lambda *_: {})
    def fail(*_a, **_k):
        raise TimeoutError("optional text generation")
    monkeypatch.setattr(api_main.route, "write_listing", fail)
    verdict = valuation.finalize(item(), PriceVerdict("unknown", None, None, "none"), research(guess()))
    result = api_main._result_for(item(), verdict)
    assert result["outcome"] == "sell" and result["listing"] is None
    assert any(n["error"] == "listing_unavailable" for n in result["notices"])


@pytest.mark.parametrize("changes", [{"price": -1}, {"price": "200"}, {"extra": "invented"}])
def test_malformed_web_output_fails_closed(monkeypatch, changes):
    ref = reference(**changes)
    mock_prepare(monkeypatch, [ref], [ref["url"]])
    prepared = valuation.prepare(item())
    assert prepared["web_status"] == "failed" and not prepared["references"]
    assert prepared["blind"] is not None


def test_responses_search_limits_are_sent_to_sdk(monkeypatch):
    class Client:
        def with_options(self, **kwargs):
            self.options = kwargs
            return self
        @property
        def responses(self):
            return self
        def create(self, **kwargs):
            self.request = kwargs
            return SimpleNamespace(output_text='{"references":[]}', model_dump=lambda: {"output": []})
    client = Client()
    # Restore the real helper (autouse replaced it), isolated behind a fake client.
    # Use the original captured before fixtures, without module-reload side effects.
    monkeypatch.setattr(llm, "client", lambda: client)
    REAL_WEB("research", json_schema=valuation.Research.model_json_schema(), schema_name="test",
             timeout_seconds=25, max_retries=0)
    assert client.options == {"timeout": 25, "max_retries": 0}
    assert client.request["max_tool_calls"] == 3
    assert client.request["max_output_tokens"] == 4096
    assert client.request["include"] == ["web_search_call.action.sources"]


REAL_WEB = llm.ask_with_web_search
