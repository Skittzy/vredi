"""Experimental guesses cannot become trusted prices or change real outcomes."""
import json
from dataclasses import asdict

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from agents import guessed_price
from api import main as api_main
from observability import pipeline_trace
from tests.test_pipeline import photo_bytes
from verify.types import Comparable, Item, PriceVerdict


def model_guess(**changes):
    return {
        "low_den": 900, "high_den": 1800,
        "explanation": "Approximate used watch value; exact model unknown.",
        "assumptions": ["Basic Casio digital watch"], **changes,
    }


def unknown_price():
    return PriceVerdict("unknown", None, None, "No matching listings")


def test_guess_uses_item_facts_and_marks_output_unverified(monkeypatch):
    prompts = []

    def ask(prompt):
        prompts.append(prompt)
        return model_guess()

    monkeypatch.setattr(guessed_price.llm, "ask", ask)
    item = Item("electronics", make="Casio", condition="broken", unknowns=["exact model"])
    result = guessed_price.guess(item)
    facts = json.loads(prompts[0].split("\nitem_data:\n")[1])
    assert facts == asdict(item)
    assert "comparables" not in facts
    assert result["source"] == "model_guess"
    assert result["currency"] == "MKD"
    assert result["verified"] is False
    assert result["used_for_decision"] is False
    assert result["market_data_used"] is False


@pytest.mark.parametrize("changes", [
    {"low_den": -1}, {"low_den": True}, {"high_den": "1800"},
    {"low_den": 2000}, {"low_den": None}, {"high_den": None},
    {"explanation": " "},
    {"verified": True},
])
def test_invalid_guesses_are_rejected(monkeypatch, changes):
    monkeypatch.setattr(guessed_price.llm, "ask", lambda _: model_guess(**changes))
    with pytest.raises(ValidationError):
        guessed_price.guess(Item("electronics"))


@pytest.mark.parametrize("trace_enabled,experiment,category", [
    (True, False, "electronics"),
    (False, True, "electronics"),
    (True, True, "unknown"),
])
def test_ineligible_results_never_call_the_model(
    monkeypatch, trace_enabled, experiment, category,
):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", str(trace_enabled).lower())
    monkeypatch.setenv("VREDI_DEBUG_GUESSED_PRICE", str(experiment).lower())
    monkeypatch.setattr(guessed_price, "guess", lambda _: pytest.fail("unexpected paid call"))
    assert api_main._debug_guessed_price(Item(category)) is None


@pytest.mark.parametrize("operation", ["scan", "answer"])
@pytest.mark.parametrize("condition,expected", [("used", "give"), ("broken", "recycle")])
@pytest.mark.parametrize("has_market_price", [False, True])
@pytest.mark.parametrize("fails", [False, True])
def test_debug_guess_never_changes_final_api_result(
    monkeypatch, operation, condition, expected, has_market_price, fails,
):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    monkeypatch.setenv("VREDI_DEBUG_GUESSED_PRICE", "true")
    item = Item(
        "electronics", item_type="digital wristwatch",
        identity_confidence="high", make="Casio", model="A168",
        condition=condition,
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    monkeypatch.setattr(
        api_main.decide, "next_question", lambda *_args, **_kwargs: None,
    )
    monkeypatch.setattr(api_main.route, "has_destination_candidate", lambda *_: True)
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])
    monkeypatch.setattr(api_main.route, "destination_options_for", lambda *_: {})
    monkeypatch.setattr(api_main.route, "write_listing", lambda *_args, **_kwargs: "listing")
    received = []
    order = []
    comp = Comparable("Casio phone", 3000, "https://example.mk/1", 2)
    market_verdict = PriceVerdict(
        "point", 2500, 3500, "market evidence", [comp],
    ) if has_market_price else unknown_price()

    def find(_item):
        order.append("market")
        return [comp] if has_market_price else []

    monkeypatch.setattr(api_main.comparables, "find", find)
    monkeypatch.setattr(api_main.price, "price", lambda *_: market_verdict)
    # Isolate the independent guess from the separate evidence-review model call.
    monkeypatch.setattr(
        api_main.comparable_review, "review",
        lambda _item, comps: api_main.comparable_review.ReviewedListings(
            comps, [{"decision": "accepted"} for _ in comps],
        ),
    )

    def ask(prompt):
        order.append("guess")
        received.append(json.loads(prompt.split("\nitem_data:\n")[1]))
        if fails:
            raise RuntimeError("optional upstream failure")
        # A very high guess must not promote a donation/recycling result to sell.
        return model_guess(low_den=90000, high_den=100000)

    monkeypatch.setattr(guessed_price.llm, "ask", ask)
    trace_id = f"test_guess_{operation}_{condition}_{fails}"
    headers = {"X-Vredi-Debug": "1", "X-Vredi-Trace-Id": trace_id}
    pipeline_trace.clear()
    with TestClient(api_main.app) as client:
        if operation == "scan":
            response = client.post("/api/scan", headers=headers, files={
                "photo": ("watch.jpg", photo_bytes(), "image/jpeg"),
            })
        else:
            original = Item(
                "electronics", item_type="digital wristwatch",
                identity_confidence="high", make="Casio", model="A168",
                unknowns=["Does it work?"],
            )
            scan_id = api_main._remember_question(original, original.unknowns[0])
            monkeypatch.setattr(
                api_main.decide, "apply_answer", lambda *_args, **_kwargs: item,
            )
            response = client.post("/api/answer", headers=headers, json={
                "scan_id": scan_id, "answer": "Yes" if condition == "used" else "No",
            })
        trace = client.get(f"/api/debug/traces/{trace_id}").json()

    assert response.status_code == 200
    result = response.json()
    expected_outcome = (
        "recycle" if condition == "broken"
        else "sell" if has_market_price
        else expected
    )
    assert result["outcome"] == expected_outcome
    assert result["price"]["kind"] == ("point" if has_market_price else "unknown")
    assert result["guessed_price"]["status"] == ("failed" if fails else "estimated")
    assert result["guessed_price"]["used_for_decision"] is False
    assert result["guessed_price"]["market_data_used"] is False
    assert received[0]["condition"] == condition
    assert received[0] == asdict(item)
    assert order == ["guess", "market"]
    assert trace["status"] == "complete"
    event_names = [event["name"] for event in trace["events"]]
    assert event_names.index("guessed_price") < event_names.index("comparables")
    event = next(event for event in trace["events"] if event["name"] == "guessed_price")
    assert event["name"] == "guessed_price"
    assert event["status"] == ("failed" if fails else "complete")
    if not fails:
        assert event["details"]["guessed_price"] == result["guessed_price"]
    pipeline_trace.clear()
