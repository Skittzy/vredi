"""The live inspector is useful without exposing secrets or changing results."""

from fastapi.testclient import TestClient
import pytest

from api import main as api_main
from observability import pipeline_trace
from verify.types import Item

from tests.test_pipeline import photo_bytes


TRACE_ID = "test_trace_1234567890"
HEADERS = {
    "X-Vredi-Debug": "1",
    "X-Vredi-Trace-Id": TRACE_ID,
}


def setup_function():
    pipeline_trace.clear()


def test_trace_store_records_stages_and_redacts_secrets(monkeypatch):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    trace_id = pipeline_trace.start(TRACE_ID, "scan")

    with pytest.raises(ValueError), pipeline_trace.activate(trace_id):
        with pipeline_trace.stage("identify", "Identify") as stage:
            pipeline_trace.annotate(model="gpt-test", image_b64="private")
            stage.complete("Recognized a watch", {"make": "Casio"})
        with pipeline_trace.stage("failure", "Failure"):
            try:
                raise ValueError("bad key sk-proj-thismustneverleave")
            except ValueError as exc:
                pipeline_trace.annotate(api_key="sk-proj-private")
                # Exercise the same failure recording used by the context manager.
                raise exc

    trace = pipeline_trace.get(TRACE_ID)
    assert trace is not None
    assert trace["events"][0]["details"] == {
        "model": "gpt-test",
        "image_b64": "[REDACTED]",
        "make": "Casio",
    }
    assert "sk-proj" not in str(trace["events"][1])
    assert "[REDACTED]" in str(trace["events"][1])


def test_trace_endpoint_is_disabled_by_default(monkeypatch):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "false")

    with TestClient(api_main.app) as client:
        response = client.get(f"/api/debug/traces/{TRACE_ID}")

    assert response.status_code == 403


def test_successful_scan_exposes_real_stage_results(monkeypatch):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    monkeypatch.setattr(
        api_main.identify,
        "identify",
        lambda _: Item(category="battery", resale_plausible=False),
    )
    monkeypatch.setattr(
        api_main.decide, "outcome_for", lambda *_, **__: "recycle",
    )
    monkeypatch.setattr(api_main.route, "destinations_for", lambda *_: [])

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("battery.jpg", photo_bytes(), "image/jpeg")},
            headers=HEADERS,
        )
        trace_response = client.get(f"/api/debug/traces/{TRACE_ID}")

    assert response.status_code == 200
    trace = trace_response.json()
    assert trace["status"] == "complete"
    assert [event["name"] for event in trace["events"]] == [
        "photo_validation",
        "identify",
        "question_gate",
        "comparables",
        "price",
        "decision",
        "routing",
        "listing",
        "impact",
    ]
    assert trace["events"][1]["details"]["item"]["category"] == "battery"
    assert trace["events"][-1]["details"]["scenario"] == "circular_action"
    assert trace["events"][-1]["details"]["realized"] is False
    assert trace["events"][3]["status"] == "skipped"
    assert trace["events"][5]["details"]["outcome"] == "recycle"


def test_failed_scan_keeps_private_detail_out_of_public_error(monkeypatch):
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    private = "sk-proj-thismustneverleave"
    monkeypatch.setattr(
        api_main.identify,
        "identify",
        lambda _: (_ for _ in ()).throw(ValueError(f"bad credential {private}")),
    )

    with TestClient(api_main.app) as client:
        response = client.post(
            "/api/scan",
            files={"photo": ("watch.jpg", photo_bytes(), "image/jpeg")},
            headers=HEADERS,
        )
        trace = client.get(f"/api/debug/traces/{TRACE_ID}").json()

    assert response.status_code == 502
    assert private not in response.text
    assert trace["status"] == "failed"
    failed = trace["events"][-1]
    assert failed["name"] == "identify"
    assert failed["status"] == "failed"
    assert private not in str(failed)
    assert "[REDACTED]" in str(failed)
