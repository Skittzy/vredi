"""the model cannot send unchecked identification data into the pipeline."""
import asyncio
import base64
import io
import json
from dataclasses import asdict

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from agents import comparables as comparables_agent
from agents import identify as identify_agent
from agents import price as price_agent
from agents import route as route_agent
from agents.llm import MissingAPIKey
from api import main as api_main
from api.errors import (
    INTERNAL_ERROR,
    INVALID_REQUEST,
    NO_COMPARABLES,
    NO_KEY,
    NO_OBJECT,
    PROCESSING_FAILED,
    TOO_LARGE,
)
from tools.search_comparables import SearchResults
from verify.types import Comparable, Destination, IdentityCandidate, Item, PriceVerdict


def model_result(**changes):
    result = {
        "category": "appliance",
        "item_type": "automatic espresso machine",
        "identity_confidence": "high",
        "make": "DeLonghi",
        "model": "Magnifica S",
        "material": "plastic and metal",
        "condition": "used",
        "resale_plausible": True,
        "unknowns": ["whether the grinder works"],
    }
    result.update(changes)
    return result


def test_identify_converts_model_json_to_item(monkeypatch):
    request = {}

    def fake_ask(prompt, *, image_b64):
        request.update(prompt=prompt, image_b64=image_b64)
        return model_result()

    monkeypatch.setattr(identify_agent.llm, "ask", fake_ask)

    item = identify_agent.identify("encoded-photo")

    assert item.category == "appliance"
    assert item.make == "DeLonghi"
    assert item.model == "Magnifica S"
    assert item.unknowns == ["whether the grinder works"]
    assert request["image_b64"] == "encoded-photo"
    assert "Never invent" in request["prompt"]
    assert "unknowns entry in Macedonian" in request["prompt"]


def test_unknowns_keep_their_priority_order(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            unknowns=[
                "  whether the frame is solid wood  ",
                "whether the motor runs",
                "whether the frame is solid wood",
                "",
            ]
        ),
    )

    item = identify_agent.identify("encoded-photo")

    assert item.unknowns == [
        "whether the frame is solid wood",
        "whether the motor runs",
    ]


def test_batteries_always_skip_resale_pricing(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="battery", resale_plausible=True
        ),
    )

    item = identify_agent.identify("encoded-photo")

    assert item.resale_plausible is False


@pytest.mark.parametrize(
    "change",
    [
        {"category": "spaceship"},
        {"category": "small-appliance"},
        {"condition": "probably fine"},
        {"identity_confidence": "certain"},
        {"item_type": 42},
        {"resale_plausible": "false"},
        {"unknowns": "whether it works"},
    ],
)
def test_invalid_model_fields_are_rejected(monkeypatch, change):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(**change),
    )

    with pytest.raises(ValidationError):
        identify_agent.identify("encoded-photo")


def test_blank_image_is_rejected_before_calling_the_model(monkeypatch):
    def unexpected_call(*args, **kwargs):
        raise AssertionError("the model must not receive an empty image")

    monkeypatch.setattr(identify_agent.llm, "ask", unexpected_call)

    with pytest.raises(ValueError, match="encoded image"):
        identify_agent.identify("  ")


def test_missing_sensitive_model_downgrades_optimistic_identity_confidence(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="electronics",
            item_type="digital wristwatch",
            make="Casio",
            model=None,
            identity_confidence="high",
        ),
    )

    item = identify_agent.identify("encoded-photo")

    assert item.identity_confidence == "low"


def test_identification_keeps_visual_candidates_unconfirmed(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="electronics",
            item_type="smartphone",
            make=None,
            model=None,
            identity_confidence="low",
            identity_candidates=[{
                "make": "Xiaomi",
                "model": "Redmi Note 13",
                "visual_evidence": "camera layout and visible Redmi mark",
            }],
        ),
    )

    item = identify_agent.identify("encoded-photo")

    assert item.make is None and item.model is None
    assert item.identity_candidates == [IdentityCandidate(
        make="Xiaomi",
        model="Redmi Note 13",
        visual_evidence="camera layout and visible Redmi mark",
    )]


def test_missing_model_uses_web_search_for_sourced_unconfirmed_candidates(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="electronics",
            item_type="smartphone",
            make=None,
            model=None,
            identity_confidence="low",
            identity_candidates=[],
        ),
    )
    searched = {}

    def fake_web(prompt, **kwargs):
        searched.update(prompt=prompt, **kwargs)
        return ({"candidates": [{
            "make": "Xiaomi",
            "model": "13T",
            "visual_evidence": "three-camera module and flash placement",
            "source_urls": ["https://www.mi.com/global/xiaomi-13t/"],
        }]}, ("https://www.mi.com/global/xiaomi-13t/",))

    monkeypatch.setattr(identify_agent.llm, "ask_with_web_search", fake_web)

    item = identify_agent.identify("encoded-photo")

    assert item.make is None and item.model is None
    assert item.identity_candidates == [IdentityCandidate(
        make="Xiaomi",
        model="13T",
        visual_evidence="three-camera module and flash placement",
        source_urls=("https://www.mi.com/global/xiaomi-13t/",),
    )]
    assert searched["image_b64"] == "encoded-photo"
    assert "Use web search" in searched["prompt"]


def test_optional_identity_search_type_error_does_not_discard_visual_recognition(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="electronics",
            item_type="digital wristwatch",
            make="Casio",
            model=None,
            identity_confidence="low",
            identity_candidates=[],
        ),
    )
    monkeypatch.setattr(
        identify_agent,
        "_web_identity_candidates",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            TypeError("upstream source collection was null")
        ),
    )

    item = identify_agent.identify("encoded-watch-photo")

    assert item.item_type == "digital wristwatch"
    assert item.make == "Casio"
    assert item.identity_candidates == []


def test_web_candidate_without_an_actual_search_source_is_discarded(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="electronics", item_type="smartphone", make=None,
            model=None, identity_confidence="low", identity_candidates=[],
        ),
    )
    monkeypatch.setattr(
        identify_agent.llm,
        "ask_with_web_search",
        lambda *args, **kwargs: ({"candidates": [{
            "make": "Xiaomi", "model": "Made Up",
            "visual_evidence": "generic camera layout",
            "source_urls": ["https://untrusted.example/product"],
        }]}, ("https://www.mi.com/global/xiaomi-13t/",)),
    )

    assert identify_agent.identify("encoded-photo").identity_candidates == []


def test_disposable_bottle_is_never_marked_for_resale(monkeypatch):
    monkeypatch.setattr(
        identify_agent.llm,
        "ask",
        lambda *args, **kwargs: model_result(
            category="houseware",
            item_type="plastic water bottle",
            make=None,
            model=None,
            material="PET plastic",
            resale_plausible=True,
            identity_confidence="low",
            identity_candidates=[],
        ),
    )

    item = identify_agent.identify("encoded-photo")

    assert item.resale_plausible is False


def test_command_reads_a_photo_and_prints_item_json(
        monkeypatch, tmp_path, capsys):
    photo = tmp_path / "coffee-machine.jpg"
    Image.new("RGB", (4, 4), "white").save(photo)
    request = {}

    def fake_identify(image_b64):
        request["image_b64"] = image_b64
        return Item(
            category="appliance",
            make="DeLonghi",
            condition="used",
            unknowns=["whether the motor runs"],
        )

    monkeypatch.setattr(identify_agent, "identify", fake_identify)

    assert identify_agent.main([str(photo)]) == 0

    output = json.loads(capsys.readouterr().out)
    assert output["category"] == "appliance"
    assert output["make"] == "DeLonghi"
    assert output["unknowns"] == ["whether the motor runs"]
    assert request["image_b64"].startswith("data:image/jpeg;base64,")


def test_command_rejects_a_non_image_before_calling_the_model(
        monkeypatch, tmp_path, capsys):
    photo = tmp_path / "not-a-photo.jpg"
    photo.write_text("this is not image data")

    def unexpected_call(*args, **kwargs):
        raise AssertionError("the model must not receive an invalid image")

    monkeypatch.setattr(identify_agent, "identify", unexpected_call)

    with pytest.raises(SystemExit) as stopped:
        identify_agent.main([str(photo)])

    assert stopped.value.code == 1
    assert "not a readable image" in capsys.readouterr().err


def test_command_explains_when_the_photo_does_not_exist(capsys):
    with pytest.raises(SystemExit) as stopped:
        identify_agent.main(["missing-photo.jpg"])

    assert stopped.value.code == 1
    assert "photo not found" in capsys.readouterr().err


def priced_verdict() -> PriceVerdict:
    return PriceVerdict(
        kind="point",
        low_den=2700,
        high_den=3300,
        reason="median of comparable listings",
    )


def test_listing_writer_returns_validated_lines_without_price(monkeypatch):
    request = {}

    def fake_ask(prompt):
        request["prompt"] = prompt
        return {
            "lines": [
                "Casio retro watch with a metal bracelet.",
                "Used condition with visible signs of wear.",
                "Functionality has not been confirmed.",
            ]
        }

    monkeypatch.setattr(route_agent.llm, "ask", fake_ask)
    item = Item(
        category="electronics",
        make="Casio",
        material="metal",
        condition="used",
        identity_candidates=[
            IdentityCandidate("Casio", "A168", "face layout"),
            IdentityCandidate("Casio", "A158", "face layout"),
        ],
        unknowns=["whether the watch is fully functional"],
    )

    listing = route_agent.write_listing(item, priced_verdict(), lang="en")

    assert listing.splitlines() == [
        "Casio retro watch with a metal bracelet.",
        "Used condition with visible signs of wear.",
        "Functionality has not been confirmed.",
    ]
    assert "English" in request["prompt"]
    assert '"make": "Casio"' in request["prompt"]
    assert "identity_candidates" not in request["prompt"]
    assert '"model": "A168"' not in request["prompt"]
    assert '"model": "A158"' not in request["prompt"]
    assert "whether the watch is fully functional" in request["prompt"]
    assert '"estimate_available": true' in request["prompt"]


def test_listing_writer_defaults_to_macedonian(monkeypatch):
    request = {}

    def fake_ask(prompt):
        request["prompt"] = prompt
        return {
            "lines": [
                "Ретро Casio часовник со метално ремче.",
                "Користен, со видливи траги од употреба.",
                "Исправноста не е потврдена.",
            ]
        }

    monkeypatch.setattr(route_agent.llm, "ask", fake_ask)

    listing = route_agent.write_listing(
        Item(category="electronics", make="Casio", condition="used"),
        priced_verdict(),
    )

    assert listing.startswith("Ретро Casio часовник")
    assert "Macedonian" in request["prompt"]


def test_listing_writer_rejects_an_unsupported_language_before_model_call(
        monkeypatch):
    def unexpected_call(*args, **kwargs):
        raise AssertionError("the model must not receive an unsupported language")

    monkeypatch.setattr(route_agent.llm, "ask", unexpected_call)

    with pytest.raises(ValueError, match="unsupported language"):
        route_agent.write_listing(Item(category="houseware"), priced_verdict(), "de")


@pytest.mark.parametrize(
    "model_output",
    [
        {"lines": ["Only one line"]},
        {"lines": ["One", "Two", "Three"], "price": 3000},
        {"lines": ["One", "Two", "Price: 3000"]},
        {"lines": ["One", "Two", "Cena: 3000"]},
        {"lines": ["One", "Two", "3000"]},
        {"lines": ["One", "Two", "Price: 3,000 MKD"]},
        {"lines": ["Еден", "Два", "Цена: 3.000 денари"]},
    ],
)
def test_listing_writer_rejects_unsafe_or_malformed_model_output(
        monkeypatch, model_output):
    monkeypatch.setattr(route_agent.llm, "ask", lambda prompt: model_output)

    with pytest.raises(ValidationError):
        route_agent.write_listing(Item(category="houseware"), priced_verdict())


def test_listing_writer_allows_model_numbers(monkeypatch):
    monkeypatch.setattr(
        route_agent.llm,
        "ask",
        lambda prompt: {"lines": [
            "Casio A168 digital watch.",
            "Used condition with a metal bracelet.",
            "Functionality has been confirmed.",
        ]},
    )

    listing = route_agent.write_listing(
        Item(category="electronics", make="Casio", model="A168"),
        priced_verdict(),
        lang="en",
    )

    assert "A168" in listing


class FakeUpload:
    def __init__(self, data: bytes):
        self.data = data

    async def read(self, size: int = -1) -> bytes:
        return self.data if size < 0 else self.data[:size]


def photo_bytes() -> bytes:
    data = io.BytesIO()
    Image.new("RGB", (4, 4), "white").save(data, format="JPEG")
    return data.getvalue()


def test_uploaded_photos_are_bounded_before_model_or_pending_storage():
    raw = io.BytesIO()
    Image.new("RGBA", (2000, 1000), (20, 40, 60, 128)).save(raw, format="PNG")

    data_url = asyncio.run(api_main._read_photo(FakeUpload(raw.getvalue())))
    bounded = base64.b64decode(data_url.split(",", 1)[1])

    assert data_url.startswith("data:image/png;base64,")
    assert bounded == raw.getvalue()
    with Image.open(io.BytesIO(bounded)) as image:
        assert image.format == "PNG"
        assert image.size == (2000, 1000)


def test_bounded_jpeg_is_not_lossily_encoded_again():
    raw = photo_bytes()

    data_url = asyncio.run(api_main._read_photo(FakeUpload(raw)))

    assert data_url.startswith("data:image/jpeg;base64,")
    assert base64.b64decode(data_url.split(",", 1)[1]) == raw


def test_oversized_upload_is_resized_once_at_high_quality():
    raw = io.BytesIO()
    Image.new("RGBA", (3000, 1500), (20, 40, 60, 128)).save(raw, format="PNG")

    data_url = asyncio.run(api_main._read_photo(FakeUpload(raw.getvalue())))
    bounded = base64.b64decode(data_url.split(",", 1)[1])

    assert data_url.startswith("data:image/jpeg;base64,")
    with Image.open(io.BytesIO(bounded)) as image:
        assert image.format == "JPEG"
        assert image.size == (2400, 1200)


def test_scan_chains_all_five_agents_for_a_sell_result(monkeypatch):
    calls = []
    item = Item(
        category="electronics", item_type="digital wristwatch",
        identity_confidence="high", make="Casio", model="A168",
        condition="used",
    )
    comp = Comparable(
        title="Casio retro watch",
        price_den=3000,
        url="https://example.mk/casio",
        posted_days_ago=4,
    )
    verdict = priced_verdict()
    verdict.comparables = [comp]
    destination = Destination(
        id="pazar3",
        name="Pazar3",
        kind="marketplace",
        accepts=["electronics"],
        verified=True,
        url="https://example.mk",
    )

    def fake_identify(image_b64):
        calls.append("identify")
        assert image_b64.startswith("data:image/jpeg;base64,")
        return item

    monkeypatch.setattr(api_main.identify, "identify", fake_identify)
    monkeypatch.setattr(
        api_main.comparables, "find",
        lambda received: calls.append("comparables") or [comp],
    )
    monkeypatch.setattr(
        api_main.price, "price",
        lambda received, comps: calls.append("price") or verdict,
    )
    # This test isolates orchestration; review semantics have separate regressions.
    monkeypatch.setattr(
        api_main.comparable_review, "review",
        lambda received, comps: calls.append("comparable-review") or
        api_main.comparable_review.ReviewedListings(comps, [{"decision": "accepted"}]),
    )
    monkeypatch.setattr(
        api_main.decide, "next_question",
        lambda *args, **kwargs: calls.append("decide-question") or None,
    )
    monkeypatch.setattr(
        api_main.decide, "outcome_for",
        lambda received, priced, **kwargs: calls.append("decide-outcome") or "sell",
    )
    monkeypatch.setattr(
        api_main.route, "destinations_for",
        lambda received, outcome: calls.append("route-destination") or [destination],
    )
    monkeypatch.setattr(
        api_main.route, "destination_options_for",
        lambda received: calls.append("route-options") or {
            "sell": [destination], "give": [], "recycle": [],
        },
    )
    monkeypatch.setattr(
        api_main.route, "write_listing",
        lambda received, priced, lang: calls.append("route-listing") or "Listing text",
    )

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert calls == [
        "identify", "decide-question", "comparables", "comparable-review", "price",
        "decide-outcome", "route-destination", "route-options", "route-listing",
    ]
    assert result["outcome"] == "sell"
    assert result["price"]["comparables"][0]["title"] == "Casio retro watch"
    assert result["marketplace_listings"][0]["title"] == "Casio retro watch"
    assert result["marketplace_listings"][0]["used_for_price"] is True
    assert result["destinations"][0]["name"] == "Pazar3"
    assert result["destination_options"]["sell"][0]["name"] == "Pazar3"
    assert result["listing"] == "Listing text"
    assert result["impact"]["scenario"] == "circular_action"
    assert result["impact"]["realized"] is False
    assert result["impact"]["used_for_decision"] is False
    assert result["impact"]["status"] == "qualitative"
    assert result["impact_kg"] == 0.0


def test_scan_returns_one_question_before_routing(monkeypatch):
    item = Item(
        category="appliance",
        item_type="stand mixer",
        identity_confidence="high",
        make="KitchenAid",
        model="5KSM125",
        condition="used",
        unknowns=["whether the motor works"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    def unexpected_market(*args, **kwargs):
        raise AssertionError("market search must wait until after the answer")

    monkeypatch.setattr(api_main.comparables, "find", unexpected_market)
    monkeypatch.setattr(api_main.price, "price", unexpected_market)
    monkeypatch.setattr(
        api_main.decide, "next_question",
        lambda *_args, **_kwargs: api_main.decide.QuestionSpec(
            text="whether the motor works",
            source_unknown="whether the motor works",
        ),
    )

    def unexpected_route(*args, **kwargs):
        raise AssertionError("routing must wait until the question is answered")

    monkeypatch.setattr(api_main.route, "destinations_for", unexpected_route)

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["question"] == "Can you confirm whether the motor works?"
    assert result["notices"] == []
    assert result["scan_id"] in api_main._pending_questions
    api_main._pending_questions.clear()


def test_scan_short_circuits_pricing_for_a_battery(monkeypatch):
    item = Item(category="battery", resale_plausible=False)
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)

    def unexpected_pricing(*args, **kwargs):
        raise AssertionError("a battery must not enter the pricing pipeline")

    monkeypatch.setattr(api_main.comparables, "find", unexpected_pricing)
    monkeypatch.setattr(api_main.price, "price", unexpected_pricing)
    monkeypatch.setattr(
        api_main.decide, "outcome_for", lambda *_, **__: "recycle",
    )
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["outcome"] == "recycle"
    assert result["price"]["kind"] == "unknown"
    assert result["listing"] is None
    assert result["impact"]["status"] == "qualitative"
    assert result["impact_kg"] == 0.0


@pytest.mark.parametrize(
    ("data", "expected_error"),
    [
        (b"", NO_OBJECT),
        (b"not an image", NO_OBJECT),
        (b"x" * (api_main.MAX_UPLOAD_BYTES + 1), TOO_LARGE),
    ],
)
def test_scan_rejects_bad_uploads_before_identification(
        monkeypatch, data, expected_error):
    monkeypatch.setattr(
        api_main.identify,
        "identify",
        lambda _: pytest.fail("bad uploads must not reach the model"),
    )

    with pytest.raises(type(expected_error)) as raised:
        asyncio.run(api_main.scan(FakeUpload(data)))

    assert raised.value.code == expected_error.code


def test_scan_endpoint_returns_helpful_json_for_an_invalid_photo():
    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("broken.jpg", b"not an image", "image/jpeg")},
        )

    assert response.status_code == NO_OBJECT.status
    assert response.json()["error"] == NO_OBJECT.code
    assert response.json()["message"] == NO_OBJECT.mk


def test_scan_endpoint_translates_a_missing_api_key(monkeypatch):
    monkeypatch.setattr(
        api_main.identify,
        "identify",
        lambda _: (_ for _ in ()).throw(MissingAPIKey("do not expose this")),
    )

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("item.jpg", photo_bytes(), "image/jpeg")},
        )

    assert response.status_code == NO_KEY.status
    assert response.json() == NO_KEY.payload("mk")
    assert "do not expose this" not in response.text


@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (ValueError("invalid model data"), PROCESSING_FAILED),
        (RuntimeError("unexpected private detail"), INTERNAL_ERROR),
    ],
)
def test_scan_endpoint_never_returns_a_bare_500(
        monkeypatch, failure, expected):
    monkeypatch.setattr(
        api_main.identify,
        "identify",
        lambda _: (_ for _ in ()).throw(failure),
    )

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("item.jpg", photo_bytes(), "image/jpeg")},
        )

    assert response.status_code == expected.status
    assert response.json() == expected.payload("mk")
    assert str(failure) not in response.text


def test_request_validation_uses_the_bilingual_error_contract():
    with TestClient(api_main.app) as client:
        response = client.post("/api/scan")

    assert response.status_code == INVALID_REQUEST.status
    assert response.json() == INVALID_REQUEST.payload("mk")


def test_error_language_switch_applies_to_endpoint_responses(monkeypatch):
    monkeypatch.setenv("VREDI_LANG", "en")

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("broken.jpg", b"not an image", "image/jpeg")},
        )

    assert response.json() == NO_OBJECT.payload("en")


def test_request_language_header_overrides_server_default_for_errors(monkeypatch):
    monkeypatch.setenv("VREDI_LANG", "mk")

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            headers={"X-Vredi-Lang": "en"},
            files={"photo": ("broken.jpg", b"not an image", "image/jpeg")},
        )

    assert response.json() == NO_OBJECT.payload("en")


def test_request_language_header_controls_follow_up_question(monkeypatch):
    api_main._pending_questions.clear()
    recognized = Item(
        category="electronics",
        item_type="smartphone",
        identity_confidence="low",
        make="Apple",
        model=None,
        condition="used",
        unknowns=["exact model"],
    )
    monkeypatch.setenv("VREDI_LANG", "mk")
    monkeypatch.setattr(api_main.identify, "identify", lambda _: recognized)

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            headers={"X-Vredi-Lang": "en"},
            files={"photo": ("phone.jpg", photo_bytes(), "image/jpeg")},
        )

    assert response.status_code == 200
    assert response.json()["question"].startswith("What exact Apple model")
    api_main._pending_questions.clear()


def test_english_header_localizes_a_macedonian_recognition_unknown(monkeypatch):
    api_main._pending_questions.clear()
    recognized = Item(
        category="electronics",
        item_type="smartphone",
        identity_confidence="high",
        make="Apple",
        model="iPhone Air",
        condition="used",
        unknowns=["Дали телефонот работи исправно?"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: recognized)

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            headers={"X-Vredi-Lang": "en"},
            files={"photo": ("phone.jpg", photo_bytes(), "image/jpeg")},
        )

    assert response.status_code == 200
    assert response.json()["question"] == "Does the item work properly?"
    api_main._pending_questions.clear()


def test_no_comparables_is_a_visible_notice_not_a_failed_scan(monkeypatch):
    item = Item(
        category="electronics", item_type="digital wristwatch",
        identity_confidence="high", make="Casio", model="A168",
        condition="used",
    )
    verdict = PriceVerdict(
        kind="unknown",
        low_den=None,
        high_den=None,
        reason="no comparable listings found, so we are not guessing a price",
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    monkeypatch.setattr(api_main.comparables, "find", lambda _: [])
    monkeypatch.setattr(api_main.price, "price", lambda *_: verdict)
    monkeypatch.setattr(
        api_main.decide, "outcome_for", lambda *_, **__: "unknown",
    )
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["outcome"] == "unknown"
    assert result["notices"] == [NO_COMPARABLES.payload("mk")]


def test_no_comparables_still_routes_a_usable_accepted_item_to_give(monkeypatch):
    item = Item(
        category="shoes", item_type="running shoes", identity_confidence="high",
        make="Nike", model="Air Max 90", condition="used",
    )
    verdict = PriceVerdict(
        kind="unknown",
        low_den=None,
        high_den=None,
        reason="no comparable listings found, so we are not guessing a price",
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    monkeypatch.setattr(api_main.comparables, "find", lambda _: [])
    monkeypatch.setattr(api_main.price, "price", lambda *_: verdict)

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["outcome"] == "give"
    assert result["price"]["kind"] == "unknown"
    assert result["destinations"]
    assert all(destination["verified"] for destination in result["destinations"])
    assert result["notices"] == [NO_COMPARABLES.payload("mk")]


def test_no_comparables_still_routes_a_broken_item_to_recycle(monkeypatch):
    item = Item(
        category="electronics", item_type="smartphone", identity_confidence="high",
        make="Apple", model="iPhone 13", condition="broken",
    )
    verdict = PriceVerdict(
        kind="unknown", low_den=None, high_den=None, reason="no matches",
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    monkeypatch.setattr(api_main.comparables, "find", lambda _: [])
    monkeypatch.setattr(api_main.price, "price", lambda *_: verdict)

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["outcome"] == "recycle"
    assert result["price"]["kind"] == "unknown"
    assert result["notices"] == [NO_COMPARABLES.payload("mk")]


def test_no_comparables_does_not_suppress_a_functionality_question(monkeypatch):
    api_main._pending_questions.clear()
    item = Item(
        category="electronics",
        item_type="digital wristwatch",
        identity_confidence="high",
        make="Casio",
        model="A168",
        condition="used",
        unknowns=["дали часовникот работи"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    monkeypatch.setattr(
        api_main.comparables, "find",
        lambda _: pytest.fail("question must come before market search"),
    )
    monkeypatch.setattr(
        api_main.price, "price",
        lambda *_: pytest.fail("question must come before market pricing"),
    )

    result = asyncio.run(api_main.scan(FakeUpload(photo_bytes())))

    assert result["question"] == "Дали часовникот работи?"
    assert result["notices"] == []
    api_main._pending_questions.clear()


def test_cache_fallback_does_not_add_an_offline_notice():
    item = Item(
        category="electronics", item_type="digital wristwatch",
        identity_confidence="high", make="Casio", model="A168",
        condition="used",
    )
    found = SearchResults([], used_cache_fallback=True)

    assert api_main._notices_for(item, found) == [NO_COMPARABLES.payload("mk")]


def test_apply_answer_updates_only_the_answered_unknown(monkeypatch):
    item = Item(
        category="appliance",
        make="DeLonghi",
        condition="used",
        unknowns=["whether the motor works", "whether the water tank leaks"],
    )
    request = {}

    def fake_ask(prompt, **kwargs):
        request["prompt"] = prompt
        return {"updates": [{"field": "condition", "value": "broken"}]}

    monkeypatch.setattr(api_main.decide.llm, "ask", fake_ask)

    updated = api_main.decide.apply_answer(
        item,
        "whether the motor works",
        "No, it does not turn on.",
    )

    assert updated.category == "appliance"
    assert updated.condition == "broken"
    assert updated.unknowns == ["whether the water tank leaks"]
    assert "No, it does not turn on." in request["prompt"]


def test_apply_answer_rejects_an_unexpected_model_field(monkeypatch):
    item = Item(
        category="appliance",
        unknowns=["whether the motor works"],
    )
    monkeypatch.setattr(
        api_main.decide.llm,
        "ask",
        lambda *_args, **_kwargs: {
            "updates": [{"field": "category", "value": "furniture"}],
        },
    )

    with pytest.raises(ValidationError):
        api_main.decide.apply_answer(item, item.unknowns[0], "No")


def test_answer_continues_a_pending_scan_to_a_final_result(monkeypatch):
    api_main._pending_questions.clear()
    original = Item(
        category="appliance",
        item_type="coffee machine",
        identity_confidence="high",
        make="DeLonghi",
        model="Magnifica S",
        condition="used",
        unknowns=["whether the motor works"],
    )
    updated = Item(
        category="appliance", item_type="coffee machine",
        identity_confidence="high", make="DeLonghi", model="Magnifica S",
        condition="broken", unknowns=[],
    )
    scan_id = api_main._remember_question(original, original.unknowns[0])
    calls = []

    monkeypatch.setattr(
        api_main.decide,
        "apply_answer",
        lambda *args, **kwargs: calls.append("apply-answer") or updated,
    )
    monkeypatch.setattr(
        api_main.comparables,
        "find",
        lambda item: calls.append("comparables") or [],
    )
    monkeypatch.setattr(
        api_main.price,
        "price",
        lambda item, found: calls.append("price") or PriceVerdict(
            kind="unknown", low_den=None, high_den=None, reason="no matches",
        ),
    )
    monkeypatch.setattr(
        api_main.decide,
        "outcome_for",
        lambda item, verdict, **kwargs: calls.append("decide") or "recycle",
    )
    monkeypatch.setattr(
        api_main.route,
        "destinations_for",
        lambda item, outcome: calls.append("route") or [],
    )

    result = api_main.answer(api_main.AnswerRequest(
        scan_id=scan_id,
        answer="No",
    ))

    assert calls == ["apply-answer", "comparables", "price", "decide", "route"]
    assert result["item"]["condition"] == "broken"
    assert result["outcome"] == "recycle"
    assert scan_id not in api_main._pending_questions


def test_answer_cannot_reuse_or_invent_a_scan_id():
    api_main._pending_questions.clear()

    with pytest.raises(type(api_main.QUESTION_EXPIRED)) as raised:
        api_main.answer(api_main.AnswerRequest(
            scan_id="not-a-real-scan",
            answer="Yes",
        ))

    assert raised.value.code == "question_expired"


def test_answer_endpoint_rejects_an_empty_answer():
    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/answer",
            json={"scan_id": "some-scan", "answer": "   "},
        )

    assert response.status_code == 422


def test_answer_endpoint_explains_an_expired_scan():
    api_main._pending_questions.clear()

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/answer",
            json={"scan_id": "expired-scan", "answer": "Yes"},
        )

    assert response.status_code == 404
    assert response.json()["error"] == "question_expired"


def test_api_completes_scan_question_answer_pipeline_with_detail_photo(
        monkeypatch):
    """exercise the real agents while replacing only external service boundaries."""
    api_main._pending_questions.clear()
    comp = Comparable(
        title="Casio A168 digital watch",
        price_den=3000,
        url="https://example.mk/casio-a168",
        posted_days_ago=4,
    )

    def fake_ask(prompt, *, image_b64=None, **kwargs):
        if "\nreview_data:\n" in prompt:
            return {"reviews": [{"listing_id": "listing-0001", "decision": "accepted", "reason": "compatible"}]}
        if "Resolve the user's answer" in prompt:
            assert len(image_b64) == 2
            return {"updates": [{"field": "material", "value": "gold plated"}]}
        if image_b64:
            return model_result(
                category="electronics",
                item_type="digital wristwatch",
                make="Casio",
                model="A168",
                material=None,
                condition="used",
                unknowns=["whether the case is solid gold or gold plated"],
            )
        if "Write a paste-ready" in prompt:
            return {"lines": [
                "Casio A168 digital watch.",
                "Used condition with a gold-plated case.",
                "Ready for a new owner.",
            ]}
        raise AssertionError("unexpected model request")

    def fake_call_tool(prompt, *, tools, tool_name, model=None):
        if tool_name == "search_comparables":
            return {
                "query": "Casio A168 digital wristwatch",
                "category": "electronics",
                "condition": "used",
                "max_age_days": 180,
            }
        if tool_name == "estimate_price":
            return {
                "comparables": [asdict(comp)],
                "condition": "used",
            }
        raise AssertionError(f"unexpected tool request: {tool_name}")

    monkeypatch.setattr(identify_agent.llm, "ask", fake_ask)
    monkeypatch.setattr(comparables_agent.llm, "call_tool", fake_call_tool)
    monkeypatch.setattr(
        comparables_agent,
        "search_comparables",
        lambda **kwargs: [comp],
    )

    try:
        with TestClient(api_main.app) as client:
            scan_response = client.post(
                "/api/scan",
                files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            )
            assert scan_response.status_code == 200
            question = scan_response.json()
            assert question["question"] == (
                "Can you confirm whether the case is solid gold or gold plated?"
            )
            assert question["input_kind"] == "photo"

            answer_response = client.post(
                "/api/answer/photo",
                data={"scan_id": question["scan_id"]},
                files={"photo": ("watch-detail.jpg", photo_bytes(), "image/jpeg")},
            )

        assert answer_response.status_code == 200
        result = answer_response.json()
        assert result["item"]["material"] == "gold plated"
        assert result["item"]["unknowns"] == []
        assert result["outcome"] == "sell"
        assert result["price"]["comparables"][0]["title"] == comp.title
        assert result["listing"].startswith("Casio A168")
    finally:
        api_main._pending_questions.clear()


def test_comparables_agent_executes_the_model_search_tool(monkeypatch):
    request = {}
    expected = Comparable(
        title="Casio watch",
        price_den=3000,
        url="https://example.mk/casio",
        posted_days_ago=3,
    )

    def fake_call_tool(prompt, *, tools, tool_name):
        request.update(prompt=prompt, tools=tools, tool_name=tool_name)
        return {
            "query": "Casio watch",
            "category": "electronics",
            "condition": "used",
            "max_age_days": 180,
        }

    monkeypatch.setattr(comparables_agent.llm, "call_tool", fake_call_tool)
    monkeypatch.setattr(
        comparables_agent,
        "search_comparables",
        lambda **kwargs: request.update(search=kwargs) or [expected],
    )

    result = comparables_agent.find(Item(
        category="electronics",
        make="Casio",
        condition="used",
    ))

    assert result == [expected]
    assert request["tool_name"] == "search_comparables"
    assert request["tools"] == comparables_agent.ALL
    assert request["search"]["query"] == "Casio watch"


def test_visual_identity_candidate_is_offered_only_with_listing_evidence(monkeypatch):
    supported = Comparable(
        title="Xiaomi Redmi Note 13 256GB",
        price_den=11000,
        url="https://example.mk/redmi-note-13",
        posted_days_ago=2,
        source="reklama5",
    )
    monkeypatch.setattr(
        comparables_agent,
        "search_comparables",
        lambda **kwargs: [supported] if kwargs["query"] == "Xiaomi Redmi Note 13" else [],
    )
    item = Item(
        category="electronics",
        item_type="smartphone",
        identity_candidates=[
            IdentityCandidate("Xiaomi", "Redmi Note 13", "camera layout"),
            IdentityCandidate("Xiaomi", "Redmi Note 12", "camera layout"),
        ],
    )

    suggestions = comparables_agent.candidate_suggestions(item)

    assert [suggestion.value for suggestion in suggestions] == ["Xiaomi Redmi Note 13"]
    assert suggestions[0].evidence_count == 1
    assert suggestions[0].sources == ("reklama5",)


def test_web_supported_identity_candidate_does_not_wait_for_marketplace(monkeypatch):
    monkeypatch.setattr(
        comparables_agent,
        "search_comparables",
        lambda **_kwargs: (_ for _ in ()).throw(
            AssertionError("web-supported candidate needs no second lookup")
        ),
    )
    item = Item(
        category="electronics",
        item_type="smartphone",
        identity_candidates=[IdentityCandidate(
            "Xiaomi",
            "13T",
            "camera layout and flash placement",
            ("https://www.mi.com/global/xiaomi-13t/",),
        )],
    )

    suggestions = comparables_agent.candidate_suggestions(item)

    assert suggestions[0].value == "Xiaomi 13T"
    assert suggestions[0].evidence_count == 1
    assert suggestions[0].sources == ("mi.com",)


def test_comparables_agent_rejects_a_query_that_drops_the_known_model(
        monkeypatch):
    monkeypatch.setattr(
        comparables_agent.llm,
        "call_tool",
        lambda *args, **kwargs: {
            "query": "generic laptop",
            "category": "computer",
            "condition": "used",
        },
    )

    with pytest.raises(ValueError, match="known make or model"):
        comparables_agent.find(Item(
            category="computer",
            make="Lenovo",
            model="ThinkPad T14",
            condition="used",
        ))


def test_price_agent_executes_tool_without_trusting_model_arithmetic(monkeypatch):
    comp = Comparable(
        title="Casio watch",
        price_den=3000,
        url="https://example.mk/casio",
        posted_days_ago=3,
    )
    expected = priced_verdict()
    request = {}

    def fake_call_tool(prompt, *, tools, tool_name):
        request.update(prompt=prompt, tools=tools, tool_name=tool_name)
        return {
            "comparables": [asdict(comp)],
            "condition": "used",
        }

    monkeypatch.setattr(price_agent.llm, "call_tool", fake_call_tool)
    monkeypatch.setattr(
        price_agent,
        "estimate_price",
        lambda comps, condition: request.update(
            estimated=(list(comps), condition)
        ) or expected,
    )

    result = price_agent.price(
        Item(category="electronics", condition="used"),
        [comp],
    )

    assert result is expected
    assert request["tool_name"] == "estimate_price"
    assert request["tools"] == price_agent.ALL
    assert request["estimated"] == ([comp], "used")


def test_price_agent_rejects_model_changes_to_comparable_evidence(monkeypatch):
    comp = Comparable(
        title="Casio watch",
        price_den=3000,
        url="https://example.mk/casio",
        posted_days_ago=3,
    )
    changed = asdict(comp)
    changed["price_den"] = 30000
    monkeypatch.setattr(
        price_agent.llm,
        "call_tool",
        lambda *args, **kwargs: {
            "comparables": [changed],
            "condition": "used",
        },
    )

    with pytest.raises(ValueError, match="trusted comparables"):
        price_agent.price(
            Item(category="electronics", condition="used"),
            [comp],
        )
