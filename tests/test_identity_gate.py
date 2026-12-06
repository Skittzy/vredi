"""Exact identity must be established before marketplace pricing."""

from dataclasses import asdict

from fastapi.testclient import TestClient

from api import main as api_main
from api.errors import (
    IDENTITY_REQUIRED,
    PHOTO_LIMIT,
    PHOTO_REQUIRED,
    TEXT_REQUIRED,
)
from agents import decide
from tests.test_pipeline import photo_bytes
from verify.identity_gate import (
    MAX_QUESTIONS,
    pricing_identity_issue,
    question_for_identity,
    ready_for_pricing,
)
from verify.types import CandidateSuggestion, IdentityCandidate, Item, PriceVerdict


def exact_watch(**changes) -> Item:
    values = {
        "category": "electronics",
        "item_type": "digital wristwatch",
        "identity_confidence": "high",
        "make": "Casio",
        "model": "A168",
        "condition": "used",
        "unknowns": [],
    }
    values.update(changes)
    return Item(**values)


def stable_final_pipeline(monkeypatch, market_calls: list[str]) -> None:
    monkeypatch.setenv("VREDI_DEBUG_GUESSED_PRICE", "false")
    monkeypatch.setattr(
        api_main.comparables,
        "find",
        lambda _item: market_calls.append("comparables") or [],
    )
    monkeypatch.setattr(
        api_main.price,
        "price",
        lambda *_: PriceVerdict("unknown", None, None, "no matches"),
    )
    monkeypatch.setattr(api_main.route, "has_destination_candidate", lambda *_: False)
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])
    monkeypatch.setattr(
        api_main.route,
        "destination_options_for",
        lambda *_: {"sell": [], "give": [], "recycle": []},
    )


def test_model_is_required_for_an_identity_sensitive_watch():
    watch = exact_watch(model=None, identity_confidence="low")

    assert pricing_identity_issue(watch) == "model"
    assert ready_for_pricing(watch) is False
    question = question_for_identity(watch, "en")
    assert question is not None
    assert question.target_field == "model"
    assert question.allows_photo is True
    assert "exact Casio model" in question.text


def test_complete_exact_identity_can_enter_pricing():
    assert ready_for_pricing(exact_watch()) is True
    assert question_for_identity(exact_watch()) is None


def test_one_identity_answer_can_supply_make_and_model(monkeypatch):
    item = exact_watch(
        make=None,
        model=None,
        identity_confidence="low",
        unknowns=["exact brand", "exact model number"],
    )
    question = question_for_identity(item, "en")
    assert question is not None
    monkeypatch.setattr(
        decide.llm,
        "ask",
        lambda *_args, **_kwargs: {"updates": [
            {"field": "make", "value": "Casio"},
            {"field": "model", "value": "A168"},
        ]},
    )

    updated = decide.apply_answer(
        item,
        question.text,
        "Casio A168",
        target_field=question.target_field,
        source_unknown=question.source_unknown,
    )

    assert updated.make == "Casio"
    assert updated.model == "A168"
    assert updated.identity_confidence == "high"
    assert updated.unknowns == []


def test_i_do_not_know_skips_identity_without_calling_the_model(monkeypatch):
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number", "whether the watch works"],
    )
    question = question_for_identity(item, "en")
    assert question is not None
    monkeypatch.setattr(
        decide.llm,
        "ask",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            AssertionError("an explicit unknown answer must not reach the model")
        ),
    )

    updated = decide.apply_answer(
        item,
        question.text,
        "I don't know",
        target_field=question.target_field,
        source_unknown=question.source_unknown,
    )

    assert updated.identity_declined is True
    assert updated.model is None
    assert updated.unknowns == ["whether the watch works"]
    assert question_for_identity(updated, "en") is None
    assert pricing_identity_issue(updated) == "model"


def test_macedonian_unknown_answer_is_accepted_for_model_question(monkeypatch):
    item = exact_watch(model=None, identity_confidence="low")
    monkeypatch.setattr(
        decide.llm,
        "ask",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError),
    )

    updated = decide.apply_answer(
        item,
        "Кој е моделот?",
        "Не знам",
        target_field="model",
    )

    assert updated.identity_declined is True


def test_unknown_model_answer_finishes_without_repeating_identity(monkeypatch):
    api_main._pending_questions.clear()
    market_calls: list[str] = []
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    stable_final_pipeline(monkeypatch, market_calls)

    try:
        with TestClient(api_main.app) as client:
            scan = client.post(
                "/api/scan",
                files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            ).json()
            result = client.post("/api/answer", json={
                "scan_id": scan["scan_id"],
                "answer": "I don’t know",
            }).json()

        assert "question" not in result
        assert result["item"]["identity_declined"] is True
        assert result["price"]["kind"] == "unknown"
        assert market_calls == []
    finally:
        api_main._pending_questions.clear()


def test_missing_identity_blocks_market_tools_and_returns_a_notice(monkeypatch):
    watch = exact_watch(model=None, identity_confidence="low")
    monkeypatch.setattr(
        api_main.comparables,
        "find",
        lambda *_: (_ for _ in ()).throw(AssertionError("market search must be blocked")),
    )
    monkeypatch.setattr(
        api_main.price,
        "price",
        lambda *_: (_ for _ in ()).throw(AssertionError("market pricing must be blocked")),
    )

    verdict, found = api_main._price_item(watch)

    assert found == []
    assert verdict.kind == "unknown"
    assert "exact make and model" in verdict.reason
    assert api_main._notices_for(watch, found) == [IDENTITY_REQUIRED.payload("mk")]


def test_two_questions_resolve_model_before_functionality(monkeypatch):
    api_main._pending_questions.clear()
    market_calls: list[str] = []
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number", "whether the watch works"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    stable_final_pipeline(monkeypatch, market_calls)

    def resolve(prompt, **_kwargs):
        if "exact model number" in prompt:
            return {"updates": [{"field": "model", "value": "A168"}]}
        if "whether the watch works" in prompt:
            return {"updates": [{"field": "condition", "value": "used"}]}
        raise AssertionError("unexpected answer-resolution request")

    monkeypatch.setattr(api_main.decide.llm, "ask", resolve)

    try:
        with TestClient(api_main.app) as client:
            scan = client.post(
                "/api/scan",
                files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            ).json()
            assert scan["question_number"] == 1
            assert scan["max_questions"] == MAX_QUESTIONS
            assert scan["answer_kind"] == "identity"
            assert scan["allows_photo"] is True
            assert scan["input_kind"] == "either"
            assert scan["photos_used"] == 1
            assert scan["max_photos"] == 3
            assert "модел" in scan["question"]
            assert market_calls == []

            second = client.post("/api/answer", json={
                "scan_id": scan["scan_id"],
                "answer": "A168",
            }).json()
            assert second["question_number"] == 2
            assert second["question"] == "Can you confirm whether the watch works?"
            assert second["answer_kind"] == "detail"
            assert second["input_kind"] == "text"
            assert market_calls == []

            result = client.post("/api/answer", json={
                "scan_id": scan["scan_id"],
                "answer": "Yes, it works.",
            }).json()

        assert result["item"]["model"] == "A168"
        assert result["item"]["identity_confidence"] == "high"
        assert market_calls == ["comparables"]
    finally:
        api_main._pending_questions.clear()


def test_label_photo_can_resolve_exact_model(monkeypatch):
    api_main._pending_questions.clear()
    market_calls: list[str] = []
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number"],
    )
    question = api_main.decide.next_question(
        item,
        api_main._before_market_verdict(),
        questions_asked=0,
    )
    assert question is not None
    scan_id = api_main._remember_question(
        item, question, images=("data:image/jpeg;base64,whole",),
    )
    stable_final_pipeline(monkeypatch, market_calls)
    received = {}

    def read_label(prompt, *, image_b64=None, **_kwargs):
        received.update(prompt=prompt, image_b64=image_b64)
        return {"updates": [{"field": "model", "value": "A168"}]}

    monkeypatch.setattr(api_main.decide.llm, "ask", read_label)

    try:
        with TestClient(api_main.app) as client:
            response = client.post(
                "/api/answer/photo",
                data={"scan_id": scan_id},
                files={"photo": ("watch-back.jpg", photo_bytes(), "image/jpeg")},
            )

        assert response.status_code == 200
        result = response.json()
        assert result["item"]["model"] == "A168"
        assert result["item"]["identity_confidence"] == "high"
        assert len(received["image_b64"]) == 2
        assert received["image_b64"][0] == "data:image/jpeg;base64,whole"
        assert received["image_b64"][1].startswith("data:image/jpeg;base64,")
        assert market_calls == ["comparables"]
    finally:
        api_main._pending_questions.clear()


def test_unresolved_identity_does_not_repeat_the_same_question(monkeypatch):
    api_main._pending_questions.clear()
    market_calls: list[str] = []
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number"],
    )
    question = api_main.decide.next_question(
        item,
        api_main._before_market_verdict(),
        questions_asked=0,
    )
    assert question is not None
    scan_id = api_main._remember_question(item, question)
    stable_final_pipeline(monkeypatch, market_calls)
    monkeypatch.setattr(
        api_main.decide.llm,
        "ask",
        lambda *_args, **_kwargs: {"updates": []},
    )

    try:
        with TestClient(api_main.app) as client:
            result = client.post("/api/answer", json={
                "scan_id": scan_id,
                "answer": "I cannot find it.",
            }).json()

        assert "question" not in result
        assert result["price"]["kind"] == "unknown"
        assert result["notices"] == [IDENTITY_REQUIRED.payload("mk")]
        assert market_calls == []
    finally:
        api_main._pending_questions.clear()


def test_identification_data_contains_the_new_identity_fields():
    assert asdict(exact_watch())["item_type"] == "digital wristwatch"
    assert asdict(exact_watch())["identity_confidence"] == "high"


def test_question_payload_includes_evidence_backed_identity_suggestions():
    api_main._pending_questions.clear()
    suggestion = CandidateSuggestion(
        label="Xiaomi Redmi Note 13",
        value="Xiaomi Redmi Note 13",
        visual_evidence="camera layout",
        evidence_count=2,
        sources=("pazar3", "reklama5"),
    )
    question = decide.QuestionSpec(
        text="Which exact model is this?",
        target_field="model",
        input_kind="either",
        photo_target="model_label",
        answer_kind="identity",
        suggestions=(suggestion,),
    )
    scan_id = api_main._remember_question(exact_watch(model=None), question)

    try:
        payload = api_main._question_payload(
            scan_id,
            api_main._pending_questions[scan_id],
        )
        assert payload["suggestions"][0]["value"] == "Xiaomi Redmi Note 13"
        assert payload["suggestions"][0]["evidence_count"] == 2
    finally:
        api_main._pending_questions.clear()


def test_selected_identity_suggestion_is_applied_exactly_without_model_reinterpretation(
        monkeypatch):
    item = Item(
        category="electronics",
        item_type="smartphone",
        identity_confidence="low",
        make="Apple",
        model=None,
        condition="used",
        identity_candidates=[
            IdentityCandidate("Apple", "iPhone 13", "camera layout"),
            IdentityCandidate("Apple", "iPhone 13 Mini", "camera layout"),
        ],
        unknowns=["exact model number"],
    )
    suggestions = (
        CandidateSuggestion("Apple iPhone 13", "Apple iPhone 13", "camera layout", 2, ("pazar3",)),
        CandidateSuggestion("Apple iPhone 13 Mini", "Apple iPhone 13 Mini", "camera layout", 1, ("reklama5",)),
    )
    monkeypatch.setattr(
        decide.llm,
        "ask",
        lambda *_a, **_k: (_ for _ in ()).throw(
            AssertionError("an exact suggestion tap must not be reinterpreted")
        ),
    )

    updated = decide.apply_answer(
        item,
        "What exact Apple model is this?",
        "Apple iPhone 13",
        target_field="model",
        source_unknown="exact model number",
        identity_suggestions=suggestions,
    )

    assert updated.make == "Apple"
    assert updated.model == "iPhone 13"
    assert updated.identity_confidence == "high"
    assert updated.identity_candidates == []
    assert updated.unknowns == []


def test_visible_facts_request_photos_and_nonvisible_facts_request_text():
    visible = {
        "whether the frame is solid wood": "material",
        "whether any buttons or ports are missing": "buttons_ports",
        "what is printed on the serial plate": "serial_plate",
    }
    for unknown, target in visible.items():
        assert decide.answer_input_for(unknown) == ("photo", target)

    for unknown in ("whether the casing is damaged", "whether the back side is cracked"):
        assert decide.answer_input_for(unknown) == ("either", "damage")

    for unknown in (
        "whether it works", "whether it charges", "whether accessories are included",
        "whether there are problems not visible in the image",
        "whether there is internal damage or moisture",
        "дали батеријата е исправна и дали ги држи функциите",
    ):
        assert decide.answer_input_for(unknown) == ("text", None)


def test_casio_flow_uses_whole_and_label_photos_then_a_text_answer(monkeypatch):
    api_main._pending_questions.clear()
    market_calls: list[str] = []
    item = exact_watch(
        model=None,
        identity_confidence="low",
        unknowns=["exact model number", "whether the watch works"],
    )
    monkeypatch.setattr(api_main.identify, "identify", lambda _: item)
    stable_final_pipeline(monkeypatch, market_calls)
    image_counts: list[int] = []

    def resolve(prompt, *, image_b64=None, **_kwargs):
        if "exact model number" in prompt:
            image_counts.append(len(image_b64))
            return {"updates": [{"field": "model", "value": "A158W"}]}
        assert "whether the watch works" in prompt
        image_counts.append(0 if image_b64 is None else len(image_b64))
        return {"updates": [{"field": "condition", "value": "used"}]}

    monkeypatch.setattr(api_main.decide.llm, "ask", resolve)

    try:
        with TestClient(api_main.app) as client:
            first = client.post(
                "/api/scan",
                files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            ).json()
            assert first["input_kind"] == "either"
            assert first["photo_target"] == "model_label"

            second_response = client.post(
                "/api/answer/photo",
                data={"scan_id": first["scan_id"]},
                files={"photo": ("watch-back.jpg", photo_bytes(), "image/jpeg")},
            )
            assert second_response.status_code == 200
            second = second_response.json()
            assert second["item"]["model"] == "A158W"
            assert second["input_kind"] == "text"
            assert second["photos_used"] == 2

            final = client.post("/api/answer", json={
                "scan_id": first["scan_id"],
                "answer": "Yes, every function works correctly.",
            }).json()

        assert final["item"]["model"] == "A158W"
        assert image_counts == [2, 0]
        assert market_calls == ["comparables"]
    finally:
        api_main._pending_questions.clear()


def test_answer_endpoints_enforce_the_requested_evidence_type():
    api_main._pending_questions.clear()
    visible = decide.QuestionSpec(
        text="whether the case is damaged",
        source_unknown="whether the case is damaged",
        input_kind="photo",
        photo_target="damage",
    )
    photo_scan = api_main._remember_question(
        exact_watch(), visible, images=("data:image/jpeg;base64,whole",),
    )
    text_question = decide.QuestionSpec(text="whether it works", input_kind="text")
    text_scan = api_main._remember_question(exact_watch(), text_question)

    try:
        with TestClient(api_main.app) as client:
            text_for_photo = client.post("/api/answer", json={
                "scan_id": photo_scan, "answer": "It looks fine",
            })
            photo_for_text = client.post(
                "/api/answer/photo",
                data={"scan_id": text_scan},
                files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            )

        assert text_for_photo.status_code == PHOTO_REQUIRED.status
        assert text_for_photo.json() == PHOTO_REQUIRED.payload("mk")
        assert photo_for_text.status_code == TEXT_REQUIRED.status
        assert photo_for_text.json() == TEXT_REQUIRED.payload("mk")
    finally:
        api_main._pending_questions.clear()


def test_photo_endpoint_enforces_the_three_photo_limit():
    api_main._pending_questions.clear()
    question = decide.QuestionSpec(
        text="photograph the model label",
        target_field="model",
        input_kind="either",
        photo_target="model_label",
        answer_kind="identity",
    )
    scan_id = api_main._remember_question(
        exact_watch(model=None),
        question,
        images=("one", "two", "three"),
    )

    try:
        with TestClient(api_main.app) as client:
            response = client.post(
                "/api/answer/photo",
                data={"scan_id": scan_id},
                files={"photo": ("fourth.jpg", photo_bytes(), "image/jpeg")},
            )
        assert response.status_code == PHOTO_LIMIT.status
        assert response.json() == PHOTO_LIMIT.payload("mk")
    finally:
        api_main._pending_questions.clear()
