"""Condition survives recognition, model tools, retrieval and unchanged arithmetic.

All model and external marketplace boundaries are mocked; no paid calls occur.
"""
from dataclasses import asdict
import io
import json

from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError
import pytest

from agents import comparables, identify, price
from tools import collect_comparables, ebay_de, search_comparables as search
from tools.schemas import ALL
from verify import confidence_gate
from verify.types import CONDITIONS, Comparable, IdentityCandidate, Item

CASES = ["new", "like-new", "used", "worn", "broken", None]


def recognised(condition):
    return {
        "category": "electronics", "item_type": "digital wristwatch",
        "identity_confidence": "high", "make": "Casio", "model": "A158W",
        "material": "metal", "condition": condition,
        "resale_plausible": True, "unknowns": [],
    }


def listings():
    return [Comparable(f"Casio A158W offer{i}", 10000, f"https://example.test/{i}", 1,
                       condition=condition)
            for i, condition in enumerate(CONDITIONS)]


@pytest.mark.parametrize("condition", CASES)
def test_recognition_search_and_price_share_condition_schema(condition):
    assert identify.Identification.model_validate(recognised(condition)).condition == condition
    assert comparables.SearchArguments.model_validate({
        "query": "Casio A158W", "category": "electronics", "condition": condition,
    }).condition == condition
    assert price.PriceArguments.model_validate({"comparables": [], "condition": condition}).condition == condition
    for tool in ALL:
        schema = tool["parameters"]["properties"]["condition"]
        assert set(schema["enum"]) == set(CASES)
        assert schema["type"] == ["string", "null"]


@pytest.mark.parametrize("condition", CASES)
@pytest.mark.parametrize("omitted", [False, True])
def test_search_preserves_original_and_omitted_tool_condition(monkeypatch, condition, omitted):
    seen = {}
    item = Item(**recognised(condition))

    def model(prompt, **kwargs):
        data = json.loads(prompt.split("\nitem_data:\n", 1)[1])
        assert data["condition"] == condition
        assert "search_condition" not in data  # No conflicting second vocabulary.
        result = {"query": "Casio A158W", "category": "electronics"}
        if not omitted:
            result["condition"] = condition
        return result

    monkeypatch.setattr(comparables.llm, "call_tool", model)
    monkeypatch.setattr(comparables, "search_comparables", lambda **kw: seen.update(kw) or [])
    comparables.find(item)
    assert seen["condition"] == condition
    assert item.condition == condition


@pytest.mark.parametrize("condition", CASES)
def test_candidate_lookup_preserves_condition(monkeypatch, condition):
    seen = []
    monkeypatch.setattr(comparables, "search_comparables", lambda **kw: seen.append(kw) or [])
    item = Item(category="electronics", condition=condition,
                identity_candidates=[IdentityCandidate("Casio", "A158W", "face layout")])
    comparables.candidate_suggestions(item)
    assert seen[0]["condition"] == condition


@pytest.mark.parametrize("condition", CASES)
@pytest.mark.parametrize("mode", ["cached", "live"])
def test_marketplace_filtering_keeps_existing_new_vs_non_new_behavior(tmp_path, monkeypatch, condition, mode):
    rows = [asdict(c) for c in listings()]
    monkeypatch.setenv("COMPARABLES_MODE", mode)
    monkeypatch.setattr(search, "DATA", tmp_path)
    (tmp_path / "electronics.json").write_text(json.dumps(rows))
    monkeypatch.setattr(collect_comparables, "fetch_pazar3_query", lambda *a, **kw: rows)
    monkeypatch.setattr(collect_comparables, "fetch_reklama5_query", lambda *a, **kw: [])
    monkeypatch.setattr(ebay_de, "fetch_query", lambda *a, **kw: [])
    result = search.search_comparables("Casio A158W", "electronics", condition)
    expected = {"new"} if condition == "new" else set(CONDITIONS) - {"new"}
    assert {row.condition for row in result} == expected


@pytest.mark.parametrize("condition,factor", [
    ("new", 1.0), ("like-new", 0.85), ("used", 0.7),
    ("worn", 0.5), ("broken", 0.15), (None, 0.7),
])
@pytest.mark.parametrize("omitted", [False, True])
def test_price_keeps_exact_condition_and_existing_formula(monkeypatch, condition, factor, omitted):
    evidence = [Comparable(f"Casio A158W offer {i}", 10000, f"https://example.test/{i}", 1)
                for i in range(3)]
    monkeypatch.setattr(confidence_gate, "MIN_COMPS", 3)

    def model(prompt, **kwargs):
        data = json.loads(prompt.split("\npricing_data:\n", 1)[1])
        assert data["condition"] == condition
        result = {"comparables": data["comparables"]}
        if not omitted:
            result["condition"] = condition
        return result

    monkeypatch.setattr(price.llm, "call_tool", model)
    verdict = price.price(Item(category="electronics", condition=condition), evidence)
    assert verdict.kind == "point"
    assert verdict.low_den == int(10000 * factor * 0.9)
    assert verdict.high_den == int(10000 * factor * 1.1)


@pytest.mark.parametrize("invalid", ["excellent", "unknown", "", 5, True])
def test_invalid_conditions_are_still_rejected(invalid):
    with pytest.raises(ValidationError):
        comparables.SearchArguments.model_validate({"query": "watch", "category": "electronics", "condition": invalid})
    with pytest.raises(ValidationError):
        price.PriceArguments.model_validate({"comparables": [], "condition": invalid})


@pytest.mark.parametrize("original,replacement", [("worn", "used"), ("like-new", "used"), (None, "used"), ("used", None)])
def test_search_rejects_model_changes_to_known_condition(monkeypatch, original, replacement):
    monkeypatch.setattr(comparables.llm, "call_tool", lambda *a, **kw: {
        "query": "watch", "category": "electronics", "condition": replacement,
    })
    with pytest.raises(ValueError, match="known item condition"):
        comparables.find(Item(category="electronics", condition=original))


@pytest.mark.parametrize("condition", CASES)
def test_scan_reaches_result_without_condition_validation_error(tmp_path, monkeypatch, condition):
    from api import main

    monkeypatch.setenv("COMPARABLES_MODE", "cached")
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    monkeypatch.setattr(search, "DATA", tmp_path)
    # Empty evidence avoids the listing writer; this regression is about the real tool contract.
    (tmp_path / "electronics.json").write_text("[]")
    monkeypatch.setattr(identify.llm, "ask", lambda *a, **kw: recognised(condition))

    def model(prompt, *, tool_name, **kwargs):
        if tool_name == "search_comparables":
            return {"query": "Casio A158W", "category": "electronics", "condition": condition}
        assert tool_name == "estimate_price"
        return {"comparables": [], "condition": condition}

    monkeypatch.setattr(comparables.llm, "call_tool", model)
    image = io.BytesIO()
    Image.new("RGB", (32, 32), "gray").save(image, format="JPEG")
    trace_id = "condition_contract_" + str(condition).replace("-", "_")
    with TestClient(main.app) as client:
        response = client.post("/api/scan", files={"photo": ("watch.jpg", image.getvalue(), "image/jpeg")},
                               headers={"X-Vredi-Debug": "1", "X-Vredi-Trace-Id": trace_id})
        trace = client.get(f"/api/debug/traces/{trace_id}").json()
    assert response.status_code == 200
    assert response.json()["item"]["condition"] == condition
    assert "outcome" in response.json()
    search_stage = next(e for e in trace["events"] if e["name"] == "comparables")
    assert search_stage["status"] == "complete"
    assert search_stage["details"]["search_condition"] == condition
