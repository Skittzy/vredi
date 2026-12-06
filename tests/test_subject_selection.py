"""Selection must choose one physical item before any price or identity research."""
import base64
import io
import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from agents import identify
from api import main
from api.subject_selection import SubjectSelection
from observability import pipeline_trace
from tests.test_pipeline import model_result, photo_bytes
from verify.types import Item


@pytest.fixture(autouse=True)
def clear_pending():
    main._pending_questions.clear()
    yield
    main._pending_questions.clear()


def decoded(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))


def test_selected_crop_and_full_photo_reach_identification(monkeypatch):
    calls = []
    monkeypatch.setattr(identify.llm, "ask", lambda prompt, **kwargs: (
        calls.append((prompt, kwargs)) or model_result(unknowns=[])
    ))
    item = identify.identify("full-photo", selected_crop="crop-photo")
    assert item.model == "Magnifica S"
    assert calls[0][1]["image_b64"] == ("full-photo", "crop-photo")
    assert "Explicit user selection is stronger" in calls[0][0]


def test_ambiguous_objects_discard_mixed_facts_and_skip_identity_research(monkeypatch):
    monkeypatch.setattr(identify.llm, "ask", lambda *_, **__: model_result(
        model=None, subject_options=["silver watch", "wooden table"],
    ))
    def forbidden(*args, **kwargs):
        pytest.fail("Research must wait for a physical object selection")
    monkeypatch.setattr(identify, "_web_identity_candidates", forbidden)
    item = identify.identify("full-photo")
    assert item.category == "unknown" and item.make is None
    assert item.subject_options == ["silver watch", "wooden table"]


@pytest.mark.parametrize("options", [["watch"], ["watch", "watch"], ["a", "b", "c", "d"], ["a", "b" * 121]])
def test_subject_options_are_bounded(options):
    with pytest.raises(ValidationError):
        identify.Identification.model_validate(model_result(subject_options=options))


def test_selected_web_research_uses_crop_not_background(monkeypatch):
    monkeypatch.setattr(identify.llm, "ask", lambda *_, **__: model_result(model=None))
    seen = []
    monkeypatch.setattr(identify, "_web_identity_candidates", lambda image, _: seen.append(image) or [])
    identify.identify("full-photo", selected_crop="crop-photo")
    assert seen == ["crop-photo"]


def test_scan_derives_crop_and_retains_one_photo_for_followups(monkeypatch):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    seen = {}
    def fake_identify(image, **kwargs):
        seen.update(full=image, **kwargs)
        return Item(category="electronics", item_type="digital wristwatch", make="Casio")
    monkeypatch.setattr(identify, "identify", fake_identify)
    raw = io.BytesIO()
    photo = Image.new("RGB", (200, 100), "red")
    photo.paste("blue", (100, 0, 200, 100))
    photo.save(raw, format="JPEG")
    with TestClient(main.app) as client:
        response = client.post("/api/scan", files={"photo": ("scene.jpg", raw.getvalue(), "image/jpeg")},
                               data={"selection": json.dumps({"x": 0.5, "y": 0, "width": 0.5, "height": 1})},
                               headers={"X-Vredi-Debug": "1", "X-Vredi-Trace-Id": "selection_test_trace_123"})
    assert response.status_code == 200
    result = response.json()
    assert result["photos_used"] == 1 and result["max_photos"] == 3
    assert decoded(seen["full"]).size == (200, 100)
    crop = decoded(seen["selected_crop"])
    assert crop.size == (100, 100)
    assert crop.getpixel((50, 50))[2] > 240
    pending = main._pending_questions[result["scan_id"]]
    assert pending.images == (seen["selected_crop"],)
    details = pipeline_trace.get("selection_test_trace_123")["events"][0]["details"]
    assert details["subject_selection"]["x"] == 0.5
    assert details["selected_crop"] is True


@pytest.mark.parametrize("selection", [
    "not json", "null", "{}", '{"x":NaN,"y":0,"width":0.5,"height":0.5}',
    json.dumps({"x": 0.8, "y": 0, "width": 0.5, "height": 1}),
    json.dumps({"x": 0, "y": 0, "width": 0, "height": 1}),
    json.dumps({"x": -0.1, "y": 0, "width": 0.5, "height": 1}),
])
def test_invalid_selections_never_reach_model(monkeypatch, selection):
    def forbidden(*args, **kwargs):
        pytest.fail("Invalid selection reached recognition")
    monkeypatch.setattr(identify, "identify", forbidden)
    with TestClient(main.app) as client:
        result = client.post("/api/scan", files={"photo": ("scene.jpg", photo_bytes(), "image/jpeg")},
                             data={"selection": selection})
    assert result.status_code == 422
    assert result.json()["error"] == "invalid_request"


def test_subject_question_blocks_market_and_preserves_two_followups(monkeypatch):
    calls = []
    def identify_subject(image, **kwargs):
        calls.append(kwargs)
        if not kwargs:
            return Item(category="unknown", subject_options=["silver watch", "wooden table"])
        return Item(category="electronics", item_type="digital wristwatch", make="Casio")
    def forbidden(*args, **kwargs):
        pytest.fail("Marketplace/guess must wait for object and identity")
    monkeypatch.setattr(identify, "identify", identify_subject)
    monkeypatch.setattr(main, "_price_item", forbidden)
    monkeypatch.setattr(main, "_debug_guessed_price", forbidden)
    with TestClient(main.app) as client:
        initial = client.post("/api/scan", files={"photo": ("scene.jpg", photo_bytes(), "image/jpeg")}).json()
        assert initial["answer_kind"] == "subject"
        assert initial["subject_options"] == ["silver watch", "wooden table"]
        response = client.post("/api/answer", json={"scan_id": initial["scan_id"], "answer": "silver watch"})
    assert response.status_code == 200
    assert calls[-1] == {"subject_description": "silver watch"}
    assert response.json()["answer_kind"] == "identity"
    assert response.json()["question_number"] == 1
    assert response.json()["max_questions"] == 2


@pytest.mark.parametrize("answer", ["silver watch", "yes"])
def test_unresolved_or_invalid_subject_choice_never_proceeds(monkeypatch, answer):
    monkeypatch.setattr(identify, "identify", lambda *_, **__: Item(
        category="unknown", subject_options=["silver watch", "wooden table"],
    ))
    monkeypatch.setattr(main, "_price_item", lambda *_: pytest.fail("No pricing of ambiguous objects"))
    with TestClient(main.app) as client:
        initial = client.post("/api/scan", files={"photo": ("scene.jpg", photo_bytes(), "image/jpeg")}).json()
        response = client.post("/api/answer", json={"scan_id": initial["scan_id"], "answer": answer})
    assert response.status_code == 400
    assert response.json()["error"] == "subject_unclear"


def test_edge_crop_always_has_at_least_one_pixel():
    selection = SubjectSelection(x=0.98, y=0.98, width=0.02, height=0.02)
    data = "data:image/jpeg;base64," + base64.b64encode(photo_bytes()).decode()
    assert decoded(selection.crop(data)).width >= 1


def test_selection_applies_after_exif_orientation(monkeypatch):
    seen = {}
    def fake_identify(image, **kwargs):
        seen.update(full=image, **kwargs)
        return Item(category="electronics", item_type="digital wristwatch", make="Casio")
    monkeypatch.setattr(identify, "identify", fake_identify)
    photo = Image.new("RGB", (200, 100), "red")
    exif = photo.getexif()
    exif[274] = 6
    raw = io.BytesIO()
    photo.save(raw, format="JPEG", exif=exif)
    with TestClient(main.app) as client:
        response = client.post("/api/scan", files={"photo": ("rotated.jpg", raw.getvalue(), "image/jpeg")},
                               data={"selection": json.dumps({"x": 0.5, "y": 0, "width": 0.5, "height": 1})})
    assert response.status_code == 200
    assert decoded(seen["full"]).size == (100, 200)
    assert decoded(seen["selected_crop"]).size == (50, 200)


def test_selected_object_detail_photo_does_not_trigger_the_same_question_again(monkeypatch):
    monkeypatch.setattr(identify, "identify", lambda *_, **__: Item(
        category="electronics", item_type="digital wristwatch", make="Casio",
    ))
    seen = []
    def unresolved(item, *args, **kwargs):
        seen.append(kwargs["image_b64"])
        return item
    monkeypatch.setattr(main.decide, "apply_answer", unresolved)
    monkeypatch.setattr(main, "_result_for", lambda *args: {"finished": True})
    with TestClient(main.app) as client:
        initial = client.post("/api/scan", files={"photo": ("scene.jpg", photo_bytes(), "image/jpeg")},
                              data={"selection": json.dumps({"x": 0, "y": 0, "width": 0.5, "height": 0.5})}).json()
        response = client.post("/api/answer/photo", data={"scan_id": initial["scan_id"]},
                               files={"photo": ("detail.jpg", photo_bytes(), "image/jpeg")})
        assert response.status_code == 200
        assert len(seen[-1]) == 2
    assert response.json() == {"finished": True}
    assert initial["scan_id"] not in main._pending_questions
