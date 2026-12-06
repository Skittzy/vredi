"""No paid calls: scoring math, API transport, and comparison integrity."""
from copy import deepcopy
import json

import pytest

from tools import evaluate_pipeline as evaluation


def case(status="complete", category="electronics", outcome="sell", expected="sell"):
    return {
        "label": {"file": "watch.jpg", "expected_category": "electronics", "expected_outcome": expected},
        "status": status, "initial_item": {"category": category}, "duration_seconds": 1,
        "response": {"item": {"category": category}, "outcome": outcome, "price": {"low_den": 1000}},
    }


def saved(cases):
    return {"name": "example", "status": "finished", "scoring_version": 1,
            "dataset_sha256": "dataset", "answers_sha256": "answers", "cases": cases,
            "metadata": {"config": {"web": "off", "market": "cached", "vision_model": "model-a"},
                         "evidence_sha256": "cache", "directory_sha256": "directory"}}


def test_errors_and_waiting_stay_in_denominator_missing_does_not():
    cases = [case(), case("waiting"), case("error"), case("missing")]
    scores = evaluation.summarize(cases)
    assert scores["pipeline"] == {"passed": 1, "total": 3, "percent": 33.33}
    assert scores["recognition"]["passed"] == 3  # Recognition survived later errors.
    assert scores["counts"]["missing"] == 1
    assert scores["price_accuracy"] is None
    assert scores["price_coverage"]["passed"] == 1


def test_hybrid_policy_can_be_compared_as_an_explicit_intervention():
    before = saved([case()])
    after = deepcopy(before)
    after["metadata"]["config"]["valuation_policy"] = {"hybrid": "true", "web_research": "false"}
    result = evaluation.compare_runs(before, after)
    assert result["before"] == before["name"]


def test_no_object_refusal_passes_only_for_blank_fixture():
    row = case("expected_refusal")
    row["response"] = {"error": "no_object"}
    row["initial_item"] = None
    row["label"].update(expected_category="unknown", expected_outcome="unknown")
    assert evaluation.score_case(row)["pipeline"]
    assert evaluation.score_case(row)["recognition"]
    row["label"].update(expected_category="electronics", expected_outcome="sell")
    assert not evaluation.score_case(row)["pipeline"]
    assert not evaluation.score_case(row)["recognition"]


def test_unrelated_error_cannot_pass_blank_case():
    row = case("error")
    row["label"].update(expected_category="unknown", expected_outcome="unknown")
    row["response"] = {"error": "model_unavailable"}
    assert not evaluation.score_case(row)["pipeline"]


def test_late_blank_refusal_does_not_rewrite_initial_recognition():
    row = case("expected_refusal")
    row["label"].update(expected_category="unknown", expected_outcome="unknown")
    row["requests"] = [{"response": {"item": {"category": "electronics"}, "question": "Model?"}}]
    row["response"] = {"error": "no_object"}
    assert not evaluation.score_case(row)["recognition"]
    assert evaluation.score_case(row)["pipeline"]


def test_initial_recognition_is_not_replaced_by_corrected_answer():
    row = case(category="other")
    row["response"]["item"]["category"] = "electronics"
    assert not evaluation.score_case(row)["recognition"]
    assert evaluation.score_case(row)["pipeline"]


def test_zero_denominator_is_not_perfect_accuracy():
    assert evaluation.summarize([case("missing")])["pipeline"]["percent"] is None


@pytest.mark.parametrize("field", ["dataset_sha256", "answers_sha256", "scoring_version"])
def test_compare_refuses_changed_test_inputs(field):
    before = saved([case()])
    after = deepcopy(before)
    after[field] = "changed"
    with pytest.raises(ValueError, match="Not a like-for-like"):
        evaluation.compare_runs(before, after)


@pytest.mark.parametrize("field", ["evidence_sha256", "directory_sha256", "config"])
def test_compare_refuses_changed_evidence_or_settings(field):
    before = saved([case()])
    after = deepcopy(before)
    after["metadata"][field] = {"web": "live"} if field == "config" else "changed"
    with pytest.raises(ValueError):
        evaluation.compare_runs(before, after)


def test_compare_reports_improvements_regressions_and_allows_model_change():
    before = saved([case(outcome="give"), case()])
    before["cases"][1]["label"]["file"] = "phone.jpg"
    after = deepcopy(before)
    after["metadata"]["config"]["vision_model"] = "model-b"
    after["cases"][0]["response"]["outcome"] = "sell"
    after["cases"][1]["response"]["outcome"] = "give"
    result = evaluation.compare_runs(before, after)
    assert result["cases"]["improved"] == ["watch.jpg"]
    assert result["cases"]["regressed"] == ["phone.jpg"]
    assert result["percentage_point_changes"]["pipeline"] == 0


def test_compare_refuses_partial_run():
    before = saved([case()])
    after = deepcopy(before)
    after["status"] = "interrupted"
    with pytest.raises(ValueError, match="unfinished"):
        evaluation.compare_runs(before, after)


def test_live_comparison_is_explicitly_observational():
    report = saved([case()])
    report["metadata"]["config"]["web"] = "live"
    assert "observational" in evaluation.compare_runs(report, report)["warnings"][0]


def test_html_escapes_model_output():
    report = saved([case()])
    report.update(created_at="today", summary=evaluation.summarize(report["cases"]))
    report["cases"][0]["response"]["listing"] = "<script>alert(1)</script>"
    rendered = evaluation.report_html(report)
    assert "<script>" not in rendered
    assert "&lt;script&gt;" in rendered


def test_fixture_paths_cannot_escape_dataset(tmp_path):
    with pytest.raises(ValueError):
        evaluation.safe_path(tmp_path, "../private.jpg")


def test_answer_bank_validation_and_photo_hash(tmp_path):
    photo = tmp_path / "label.jpg"
    photo.write_bytes(b"first")
    bank = {"watch.jpg": {"Which model?": {"photo": "label.jpg"}}}
    path = tmp_path / "answers.json"
    path.write_text(json.dumps(bank))
    assert evaluation.load_answers(path, tmp_path) == bank
    first = evaluation.answers_fingerprint(bank, tmp_path)
    photo.write_bytes(b"changed")
    assert evaluation.answers_fingerprint(bank, tmp_path) != first
    path.write_text('{"watch.jpg":{"Question?":{"text":"yes","photo":"label.jpg"}}}')
    with pytest.raises(ValueError):
        evaluation.load_answers(path, tmp_path)


class Response:
    def __init__(self, payload, status=200):
        self.payload, self.status_code = payload, status

    def json(self):
        return self.payload


class Client:
    def __init__(self, payloads):
        self.payloads, self.calls = list(payloads), []

    def post(self, endpoint, **kwargs):
        self.calls.append((endpoint, kwargs))
        return Response(self.payloads.pop(0))

    def get(self, endpoint):
        return Response({}, 404)


def fixture(tmp_path):
    (tmp_path / "watch.jpg").write_bytes(b"photo")
    return {**case()["label"], "photo_sha256": "present"}


def question():
    return {"item": {"category": "electronics"}, "question": "Does it work?",
            "input_kind": "text", "scan_id": "session"}


def test_no_answers_stops_instead_of_fabricating_facts(tmp_path):
    client = Client([question()])
    result = evaluation.execute_case(client, fixture(tmp_path), tmp_path, {})
    assert result["status"] == "waiting"
    assert len(client.calls) == 1
    assert result["scores"]["recognition"]
    assert not result["scores"]["pipeline"]
    assert b"photo" == client.calls[0][1]["files"]["photo"][1]
    assert client.calls[0][1]["files"]["photo"][0] == "photo.jpg"


def test_exact_answer_replay_uses_public_answer_api(tmp_path):
    client = Client([question(), case()["response"]])
    bank = {"watch.jpg": {"Does it work?": {"text": "Yes"}}}
    result = evaluation.execute_case(client, fixture(tmp_path), tmp_path, bank)
    assert result["status"] == "complete"
    assert client.calls[1][0] == "/api/answer"
    assert client.calls[1][1]["json"] == {"scan_id": "session", "answer": "Yes"}


def test_changed_question_does_not_receive_unrelated_answer(tmp_path):
    client = Client([question()])
    bank = {"watch.jpg": {"Which model?": {"text": "A158W"}}}
    assert evaluation.execute_case(client, fixture(tmp_path), tmp_path, bank)["status"] == "waiting"


def test_photo_answers_use_photo_endpoint(tmp_path):
    payload = {**question(), "input_kind": "photo"}
    (tmp_path / "back.jpg").write_bytes(b"back")
    client = Client([payload, case()["response"]])
    bank = {"watch.jpg": {payload["question"]: {"photo": "back.jpg"}}}
    assert evaluation.execute_case(client, fixture(tmp_path), tmp_path, bank)["status"] == "complete"
    assert client.calls[1][0] == "/api/answer/photo"


def test_question_loop_is_bounded(tmp_path):
    client = Client([question()] * 8)
    bank = {"watch.jpg": {"Does it work?": {"text": "Yes"}}}
    result = evaluation.execute_case(client, fixture(tmp_path), tmp_path, bank)
    assert result["status"] == "waiting"
    assert len(client.calls) == 5


def test_actual_api_transport_with_fake_recognition(tmp_path, monkeypatch):
    from PIL import Image
    from fastapi.testclient import TestClient
    from api import main
    from verify.types import Item

    monkeypatch.setenv("VREDI_DEBUG_TRACE", "true")
    monkeypatch.setattr(main.identify, "identify", lambda *_: Item(category="unknown"))
    Image.new("RGB", (30, 30), "white").save(tmp_path / "blank.jpg")
    label = {"file": "blank.jpg", "expected_category": "unknown",
             "expected_outcome": "unknown", "photo_sha256": "present"}
    with TestClient(main.app) as client:
        result = evaluation.execute_case(client, label, tmp_path, {})
    assert result["status"] == "expected_refusal"
    assert result["scores"]["pipeline"]
    assert result["requests"][0]["trace"]["events"][1]["name"] == "identify"


def test_preflight_never_imports_or_calls_paid_client(monkeypatch, capsys):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert evaluation.main(["run", "--name", "preflight", "--limit", "1"]) == 0
    assert "Preflight only" in capsys.readouterr().out


def test_cli_run_and_comparison_write_reports_without_real_model(tmp_path, monkeypatch):
    from api import main
    from agents import llm
    from PIL import Image
    from verify.types import Item

    # Fake all model boundaries. This test exercises report generation, not AI accuracy.
    def forbidden(*args, **kwargs):
        raise AssertionError("Test must never invoke an API client")

    monkeypatch.setattr(llm, "client", forbidden)
    monkeypatch.setattr(main.identify, "identify", lambda *_: Item(category="unknown"))
    monkeypatch.setenv("OPENAI_API_KEY", "test-placeholder")
    monkeypatch.setenv("VREDI_DEBUG_TRACE", "false")
    monkeypatch.setenv("COMPARABLES_MODE", "cached")
    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    Image.new("RGB", (32, 32), "white").save(fixtures / "blank.jpg")
    (fixtures / "manifest.csv").write_text(
        "file,item,expected_category,expected_outcome,expected_question,notes\n"
        "blank.jpg,nothing,unknown,unknown,,refuse\n")
    output = tmp_path / "runs"
    for name in ("before", "after"):
        assert evaluation.main(["run", "--name", name, "--fixtures", str(fixtures),
                                "--output", str(output), "--allow-paid"]) == 0
    report = json.loads((output / "before/results.json").read_text())
    assert report["summary"]["pipeline"]["percent"] == 100
    assert report["metadata"]["config"]["vision_model"] == llm.MODEL_VISION
    assert (output / "before/report.html").is_file()
    assert not (output / "before/snapshot/.env").exists()
    comparison = output / "comparison.json"
    assert evaluation.main(["compare", str(output / "before/results.json"),
                            str(output / "after/results.json"), "--output", str(comparison)]) == 0
    assert comparison.with_suffix(".html").is_file()
    with pytest.raises(SystemExit):
        evaluation.main(["run", "--name", "before", "--fixtures", str(fixtures),
                         "--output", str(output), "--allow-paid"])


def test_compare_rejects_old_scoring_even_when_both_runs_match():
    report = saved([case()])
    report["scoring_version"] = 0
    with pytest.raises(ValueError, match="unsupported"):
        evaluation.compare_runs(report, report)
