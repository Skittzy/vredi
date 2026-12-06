"""Opt-in, paid API benchmark. Ordinary pytest never invokes the real model.

Run: python -m tools.evaluate_pipeline --help
Only photos and explicitly supplied answers enter the app; labels stay in scoring.
"""
from __future__ import annotations

import argparse
import csv
from contextlib import ExitStack
from datetime import datetime, timezone
import hashlib
import html
import importlib.metadata
import json
import mimetypes
import os
from pathlib import Path
import re
import statistics
import subprocess
import time
from unittest.mock import patch
import uuid

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests/fixtures/basement"
SCORING_VERSION = 1
OUTCOMES = {"sell", "give", "recycle", "unknown"}
SECRET = re.compile(r"\bsk-[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._-]{12,}", re.I)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def file_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def safe_path(root, name):
    path = (root / name).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError(f"Fixture path must stay inside {root}: {name}")
    return path


def load_cases(fixtures=FIXTURES):
    from verify.categories import MODEL_CATEGORIES

    with (fixtures / "manifest.csv").open(newline="", encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    if not rows:
        raise ValueError("The manifest is empty")
    seen = set()
    for row in rows:
        if not row.get("file") or row["file"] in seen:
            raise ValueError("Manifest filenames must be present and unique")
        seen.add(row["file"])
        if row.get("expected_category") not in MODEL_CATEGORIES:
            raise ValueError(f"Invalid category for {row['file']}")
        if row.get("expected_outcome") not in OUTCOMES:
            raise ValueError(f"Invalid outcome for {row['file']}")
        photo = safe_path(fixtures, row["file"])
        row["photo_sha256"] = file_hash(photo) if photo.is_file() else None
    return rows


def load_answers(path, fixtures):
    answers = json.loads(path.read_text()) if path else {}
    if not isinstance(answers, dict):
        raise ValueError("Answers must be an object keyed by fixture filename")
    for filename, questions in answers.items():
        safe_path(fixtures, filename)
        if not isinstance(questions, dict):
            raise ValueError("Each answer bank must map exact questions to answers")
        for question, answer in questions.items():
            if not isinstance(question, str) or not isinstance(answer, dict):
                raise ValueError("Invalid answer entry")
            if set(answer) not in ({"text"}, {"photo"}):
                raise ValueError("An answer must contain exactly text or photo")
            value = next(iter(answer.values()))
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Answers must be nonempty strings")
            if "photo" in answer:
                if not safe_path(fixtures, value).is_file():
                    raise ValueError(f"Missing answer photograph: {value}")
            elif len(value) > 500:
                raise ValueError("Text answers must be at most 500 characters")
    return answers


def answers_fingerprint(answers, fixtures):
    photos = {
        answer["photo"]: file_hash(safe_path(fixtures, answer["photo"]))
        for questions in answers.values() for answer in questions.values()
        if "photo" in answer
    }
    return digest({"answers": answers, "photos": photos})


def score_case(case):
    """Score all attempted cases; waiting/errors never disappear from denominators."""
    if case["status"] == "missing":
        return None
    label = case["label"]
    final = case.get("response", {})
    no_object = final.get("error") == "no_object"
    expected_empty = label["expected_category"] == "unknown"
    initial = case.get("initial_item") or {}
    first_response = case["requests"][0]["response"] if case.get("requests") else final
    recognition = (first_response.get("error") == "no_object" if expected_empty
                   else initial.get("category") == label["expected_category"])
    completed = case["status"] == "complete"
    final_category = ("unknown" if no_object else (final.get("item") or {}).get("category"))
    outcome = "unknown" if no_object else final.get("outcome")
    terminal = completed or (no_object and expected_empty)
    recommendation = bool(terminal and outcome == label["expected_outcome"])
    return {
        "recognition": bool(recognition),
        "recommendation": recommendation,
        "pipeline": bool(recommendation and final_category == label["expected_category"]),
        "terminal": bool(terminal),
        "actual_category": initial.get("category", "unknown" if no_object else None),
        "actual_outcome": outcome,
    }


def metric(passed, total):
    return {"passed": passed, "total": total,
            "percent": round(100 * passed / total, 2) if total else None}


def summarize(cases):
    scored = [score_case(case) for case in cases if case["status"] != "missing"]
    result = {name: metric(sum(s[name] for s in scored), len(scored))
              for name in ("recognition", "recommendation", "pipeline", "terminal")}
    result["counts"] = {status: sum(c["status"] == status for c in cases)
                        for status in ("complete", "expected_refusal", "waiting", "error", "missing")}
    priced = sum(c["status"] == "complete" and
                 isinstance(c.get("response", {}).get("price", {}).get("low_den"), (int, float))
                 for c in cases)
    result["price_coverage"] = metric(priced, len(scored))
    result["price_accuracy"] = None  # No independent reference prices in the manifest.
    durations = [c["duration_seconds"] for c in cases if c["status"] != "missing"]
    result["median_seconds"] = round(statistics.median(durations), 2) if durations else None
    return result


def ask_interactively(filename, payload, fixtures):
    print(f"\n{filename}: {payload['question']}")
    print("Enter a truthful answer; /photo relative/path for a detail photo; Enter to leave unanswered.")
    try:
        value = input("> ").strip()
    except EOFError:
        return None
    if not value:
        return None
    if value.startswith("/photo "):
        photo = value.removeprefix("/photo ").strip()
        if payload.get("input_kind") == "text" or not safe_path(fixtures, photo).is_file():
            print("Photo not allowed or missing; leaving this question unanswered.")
            return None
        return {"photo": photo}
    if payload.get("input_kind") == "photo" or len(value) > 500:
        print("This question requires a photo, or the answer is too long; leaving unanswered.")
        return None
    return {"text": value}


def execute_case(client, label, fixtures, answers, interactive=False):
    """Exercise the public API, including text/photo follow-ups, without label leakage."""
    start = time.monotonic()
    case = {"label": label, "status": "error", "requests": [], "initial_item": None}
    if label["photo_sha256"] is None:
        return {**case, "status": "missing", "duration_seconds": 0}

    def request(endpoint, **kwargs):
        trace_id = "eval_" + uuid.uuid4().hex
        response = client.post(endpoint, headers={"X-Vredi-Debug": "1", "X-Vredi-Trace-Id": trace_id}, **kwargs)
        payload = response.json()
        trace_response = client.get(f"/api/debug/traces/{trace_id}")
        trace = trace_response.json() if trace_response.status_code == 200 else None
        case["requests"].append({"endpoint": endpoint, "http_status": response.status_code,
                                 "response": payload, "trace": trace})
        case["response"] = payload
        if len(case["requests"]) == 1:
            case["initial_item"] = payload.get("item")
            if not case["initial_item"] and trace:
                case["initial_item"] = next((e.get("details", {}).get("item")
                    for e in trace.get("events", []) if e.get("name") == "identify"), None)
        return payload, response.status_code

    def upload(path):
        # Neutral filename prevents a label embedded in the fixture name leaking.
        return ("photo" + path.suffix, path.read_bytes(), mimetypes.guess_type(path.name)[0] or "image/jpeg")

    try:
        payload, status = request("/api/scan", files={"photo": upload(safe_path(fixtures, label["file"]))})
        for _ in range(4):  # Bound broken or future question loops independently of the app.
            if status >= 400 or "question" not in payload:
                break
            case["status"] = "waiting"
            question = payload["question"]
            answer = answers.get(label["file"], {}).get(question)
            if answer is None and interactive:
                answer = ask_interactively(label["file"], payload, fixtures)
                if answer:
                    answers.setdefault(label["file"], {})[question] = answer
            if answer is None:
                break
            if ("photo" in answer and payload.get("input_kind") == "text"
                    or "text" in answer and payload.get("input_kind") == "photo"):
                case["note"] = "Saved answer does not match the requested input type; not submitted."
                break
            case["requests"][-1]["supplied_answer"] = answer
            if "photo" in answer:
                payload, status = request("/api/answer/photo", data={"scan_id": payload["scan_id"]},
                    files={"photo": upload(safe_path(fixtures, answer["photo"]))})
            else:
                payload, status = request("/api/answer", json={"scan_id": payload["scan_id"], "answer": answer["text"]})
        if payload.get("error") == "no_object" and label["expected_category"] == "unknown":
            case["status"] = "expected_refusal"
        elif status >= 400 or "error" in payload:
            case["status"] = "error"
        elif "question" in payload:
            case["status"] = "waiting"
        elif payload.get("outcome") in OUTCOMES and isinstance(payload.get("item"), dict):
            case["status"] = "complete"
        else:
            case["note"] = "Unrecognized API response contract"
            case["status"] = "error"
    except Exception as exc:
        # Never persist arbitrary exception strings that could contain credentials.
        case["status"] = "error"
        case["note"] = f"Runner/request exception: {type(exc).__name__}"
    case["duration_seconds"] = round(time.monotonic() - start, 3)
    case["scores"] = score_case(case)
    return case


def git_output(*args):
    result = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)
    return result.stdout.strip() if result.returncode == 0 else "unavailable"


def metadata(config):
    sources = {}
    for directory in ("agents", "api", "verify", "tools", "observability", "shared"):
        for path in sorted((ROOT / directory).rglob("*")):
            if path.suffix in {".py", ".json"}:
                sources[str(path.relative_to(ROOT))] = file_hash(path)
    evidence = {str(p.relative_to(ROOT)): file_hash(p)
                for p in sorted((ROOT / "data/comparables").glob("*.json"))}
    packages = {name: importlib.metadata.version(name)
                for name in ("openai", "fastapi", "pydantic", "pillow", "httpx")}
    return {"git_commit": git_output("rev-parse", "HEAD"),
            "git_branch": git_output("branch", "--show-current"),
            "git_dirty": bool(git_output("status", "--porcelain")),
            "source_hashes": sources, "source_sha256": digest(sources),
            "evidence_hashes": evidence, "evidence_sha256": digest(evidence),
            "directory_sha256": file_hash(ROOT / "directory/destinations.json"),
            "config": config, "packages": packages}


def percent(value):
    return "not measured" if value is None else f"{value:.2f}%"


def report_html(report):
    """Offline, escaped HTML: no scripts, external resources, or model-generated markup."""
    esc = lambda value: html.escape(str(value))
    summary = report["summary"]
    cards = "".join(f"<section><h2>{title}</h2><strong>{percent(summary[key]['percent'])}</strong>"
                    f"<p>{summary[key]['passed']} / {summary[key]['total']} attempted cases</p></section>"
                    for key, title in (("pipeline", "End-to-end label agreement"),
                                       ("recognition", "Initial category accuracy"),
                                       ("recommendation", "Recommendation agreement"),
                                       ("terminal", "Terminal result coverage")))
    rows = []
    for case in report["cases"]:
        score = score_case(case) or {}
        cells = [case["label"]["file"], case["status"], case["label"]["expected_category"],
                 score.get("actual_category"), case["label"]["expected_outcome"],
                 score.get("actual_outcome"), "PASS" if score.get("pipeline") else "NOT PASS"]
        rows.append("<tr>" + "".join(f"<td>{esc(v)}</td>" for v in cells) + "</tr>")
    details = "".join(f"<details><summary>{esc(c['label']['file'])}: inspect questions and trace</summary>"
                      f"<pre>{esc(json.dumps(c, ensure_ascii=False, indent=2))}</pre></details>"
                      for c in report["cases"])
    return f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Vredi benchmark</title>
<style>body{{font:16px system-ui;margin:32px auto;padding:0 20px;max-width:1200px;color:#172e28;background:#fafaf7}}
.scores{{display:flex;flex-wrap:wrap;gap:24px}}section{{flex:1;min-width:210px;border-bottom:2px solid #ccd6ce}}
h2{{font-size:17px}}strong{{font-size:28px}}table{{border-collapse:collapse;width:100%;font-size:14px}}
td,th{{padding:10px;text-align:left;border-bottom:1px solid #ccd6ce}}pre{{white-space:pre-wrap;overflow-wrap:anywhere}}
details{{padding:12px 0}}.table{{overflow:auto}}</style>
<h1>{esc(report['name'])}</h1><p>{esc(report['created_at'])} · {esc(report['status'])}</p>
<p>Models: {esc(report['metadata']['config'].get('vision_model'))} / {esc(report['metadata']['config'].get('text_model'))}</p>
<div class="scores">{cards}</div>
<p>Missing photos: {summary['counts']['missing']}; unanswered: {summary['counts']['waiting']}; errors: {summary['counts']['error']}.</p>
<p>Agreement with team labels, not independently verified universal accuracy. Unanswered/error cases remain in the denominator.
Missing photographs are excluded and reported. Price accuracy, exact-model accuracy, and destination safety are NOT graded.</p>
<p>Price coverage: {percent(summary['price_coverage']['percent'])}. Median case time: {summary['median_seconds']} seconds.
Latency includes any human answering time.</p>
<p>Settings: <code>{esc(json.dumps(report['metadata']['config'], ensure_ascii=False))}</code></p>
<div class="table"><table><thead><tr><th>Photo</th><th>Status</th><th>Expected category</th><th>Initial category</th>
<th>Expected route</th><th>Actual route</th><th>End-to-end</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
<h2>Per-case evidence</h2>{details}</html>"""


def comparison_html(result):
    esc = lambda value: html.escape(str(value))
    rows = []
    for key, change in result["percentage_point_changes"].items():
        before = result["before_summary"][key]
        after = result["after_summary"][key]
        rows.append(f"<tr><td>{esc(key.replace('_', ' '))}</td><td>{percent(before['percent'])}</td>"
                    f"<td>{percent(after['percent'])}</td><td>{esc(change)} percentage points</td></tr>")
    groups = "".join(f"<h2>{esc(key.replace('_', ' '))}: {len(names)}</h2><ul>"
                     + "".join(f"<li>{esc(name)}</li>" for name in names) + "</ul>"
                     for key, names in result["cases"].items())
    warnings = " ".join(result["warnings"])
    return f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>Vredi comparison</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{{font:16px system-ui;max-width:1000px;margin:32px auto;padding:0 20px}}
td,th{{padding:12px;border-bottom:1px solid #ccc;text-align:left}}table{{border-collapse:collapse}}</style>
<h1>{esc(result['before'])} → {esc(result['after'])}</h1>
<p>Models: {esc(json.dumps(result['models']))}</p>
<p>{esc(result['limitations'])}</p><p>{esc(warnings)}</p>
<table><tr><th>Metric</th><th>Before</th><th>After</th><th>Change</th></tr>{''.join(rows)}</table>{groups}</html>"""


def save_run(folder, report, answers, fixtures):
    report["summary"] = summarize(report["cases"])
    report["answers_sha256"] = answers_fingerprint(answers, fixtures)
    # Replace only files inside this run's newly created directory; never another run.
    for name, value in (("results.json", report), ("answers.json", answers)):
        text = json.dumps(value, ensure_ascii=False, indent=2)
        (folder / name).write_text(SECRET.sub("[REDACTED]", text), encoding="utf-8")
    (folder / "report.html").write_text(SECRET.sub("[REDACTED]", report_html(report)), encoding="utf-8")


def compare_runs(before, after):
    mismatches = []
    if before["scoring_version"] != SCORING_VERSION or after["scoring_version"] != SCORING_VERSION:
        mismatches.append("unsupported scoring version")
    for key in ("scoring_version", "dataset_sha256", "answers_sha256"):
        if before[key] != after[key]:
            mismatches.append(key)
    for key in ("config", "evidence_sha256", "directory_sha256"):
        left, right = before["metadata"][key], after["metadata"][key]
        if key == "config":
            # Model/policy changes are interventions, not dataset mismatches.
            left = {k: v for k, v in left.items() if k not in {"vision_model", "text_model", "valuation_policy"}}
            right = {k: v for k, v in right.items() if k not in {"vision_model", "text_model", "valuation_policy"}}
        if left != right:
            mismatches.append(key)
    if before["status"] != "finished" or after["status"] != "finished":
        mismatches.append("unfinished run")
    old = {c["label"]["file"]: c for c in before["cases"]}
    new = {c["label"]["file"]: c for c in after["cases"]}
    if old.keys() != new.keys():
        mismatches.append("case selection")
    if mismatches:
        raise ValueError("Not a like-for-like comparison: " + ", ".join(mismatches))
    transitions = {"improved": [], "regressed": [], "still_pass": [], "still_not_pass": [], "missing": []}
    for name in old:
        a, b = score_case(old[name]), score_case(new[name])
        if a is None or b is None:
            transitions["missing"].append(name)
            continue
        key = ("still_pass" if a["pipeline"] else "improved") if b["pipeline"] else (
            "regressed" if a["pipeline"] else "still_not_pass")
        transitions[key].append(name)
    a, b = summarize(before["cases"]), summarize(after["cases"])
    deltas = {key: None if a[key]["percent"] is None or b[key]["percent"] is None
              else round(b[key]["percent"] - a[key]["percent"], 2)
              for key in ("pipeline", "recognition", "recommendation", "terminal", "price_coverage")}
    live = before["metadata"]["config"]["web"] == "live" or before["metadata"]["config"]["market"] == "live"
    return {"before": before["name"], "after": after["name"], "before_summary": a, "after_summary": b,
            "valuation_policies": {"before": before["metadata"]["config"].get("valuation_policy", "legacy"),
                                   "after": after["metadata"]["config"].get("valuation_policy", "legacy")},
            "models": {"before": {k: v for k, v in before["metadata"]["config"].items() if k.endswith("_model")},
                       "after": {k: v for k, v in after["metadata"]["config"].items() if k.endswith("_model")}},
            "percentage_point_changes": deltas, "cases": transitions,
            "warnings": ["Live external evidence can differ; this is observational, not a controlled comparison."] if live else [],
            "limitations": "Small reused dataset; label agreement is not universal accuracy. No price-accuracy or safety score."}


def run(args):
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    fixtures = args.fixtures.resolve()
    labels = load_cases(fixtures)
    if args.limit:
        labels = labels[:args.limit]
    answers = load_answers(args.answers, fixtures)
    print(f"{sum(r['photo_sha256'] is not None for r in labels)} photos; "
          f"{sum(r['photo_sha256'] is None for r in labels)} missing. "
          f"Market={args.market}, web={args.web}.")
    if not args.allow_paid:
        print("Preflight only. Add --allow-paid to run the real model (uses API credits).")
        return 0
    if not os.getenv("OPENAI_API_KEY"):
        raise ValueError("OPENAI_API_KEY is missing; configure the local .env (never commit it)")
    os.environ["COMPARABLES_MODE"] = args.market
    os.environ["VREDI_DEBUG_TRACE"] = "true"
    # Imports follow dotenv and explicit mode selection: the app reads some settings at import time.
    from agents import llm
    from api.main import app
    from fastapi.testclient import TestClient

    config = {"market": args.market, "web": args.web,
              "valuation_policy": {"hybrid": os.getenv("VREDI_HYBRID_PRICING", "true"),
                                   "web_research": os.getenv("VREDI_PRICE_WEB_SEARCH", "true")},
              "vision_model": llm.MODEL_VISION, "text_model": llm.MODEL_TEXT,
              "image_detail": llm.IMAGE_DETAIL,
              "language": os.getenv("VREDI_LANG", "mk"),
              "min_comps": os.getenv("MIN_COMPS", "3"),
              "eur_to_den": os.getenv("EUR_TO_DEN", "61.5"),
              "market_timeout": os.getenv("COMPARABLES_TIMEOUT_SECONDS", "12"),
              "ebay_enabled": os.getenv("EBAY_DE_ENABLED", "true"),
              "debug_guess": os.getenv("VREDI_DEBUG_GUESSED_PRICE", "false"),
              "question_policy": "exact-question answers only; otherwise stop"}
    report = {"scoring_version": SCORING_VERSION, "name": args.name,
              "created_at": datetime.now(timezone.utc).isoformat(), "status": "running",
              "dataset_sha256": digest(labels), "metadata": metadata(config), "cases": []}
    description_path = ROOT / "docs/pipeline-benchmark.md"
    report["documentation"] = description_path.read_text() if description_path.exists() else None
    folder = args.output.resolve() / args.name
    folder.mkdir(parents=True, exist_ok=False, mode=0o700)
    # Snapshot allowlisted source/data files, not .env, credentials, or the working tree indiscriminately.
    snapshot_files = {**report["metadata"]["source_hashes"], **report["metadata"]["evidence_hashes"]}
    snapshot_files["directory/destinations.json"] = report["metadata"]["directory_sha256"]
    for relative in snapshot_files:
        dest = folder / "snapshot" / relative
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes((ROOT / relative).read_bytes())
    (folder / "manifest.json").write_text(json.dumps(labels, ensure_ascii=False, indent=2))
    save_run(folder, report, answers, fixtures)
    try:
        with ExitStack() as stack:
            if args.web == "off":
                stack.enter_context(patch.object(llm, "ask_with_web_search", side_effect=RuntimeError("Web disabled for controlled benchmark")))
            client = stack.enter_context(TestClient(app, raise_server_exceptions=False))
            for index, label in enumerate(labels, 1):
                print(f"[{index}/{len(labels)}] {label['file']} ...", flush=True)
                case = execute_case(client, label, fixtures, answers, args.interactive)
                report["cases"].append(case)
                save_run(folder, report, answers, fixtures)
                print(f"  {case['status']} ({case['duration_seconds']}s)", flush=True)
        # Detect concurrent edits rather than claim a reproducible baseline from mixed versions.
        final_labels = load_cases(fixtures)
        if args.limit:
            final_labels = final_labels[:args.limit]
        final_metadata = metadata(config)
        unchanged = (digest(final_labels) == report["dataset_sha256"] and all(
            final_metadata[key] == report["metadata"][key]
            for key in ("source_sha256", "evidence_sha256", "directory_sha256")))
        report["status"] = "finished" if unchanged else "invalidated_by_concurrent_edits"
    except KeyboardInterrupt:
        report["status"] = "interrupted"
        print("Interrupted; completed cases have been saved.")
    finally:
        save_run(folder, report, answers, fixtures)
    print(f"\nEnd-to-end label agreement: {percent(report['summary']['pipeline']['percent'])}")
    print(f"Initial category accuracy: {percent(report['summary']['recognition']['percent'])}")
    print("Price accuracy: not measured (no reference prices).")
    print(f"Run status: {report['status']}")
    print(f"Report: {folder / 'report.html'}")
    return 0 if report["status"] == "finished" else 130


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    benchmark = commands.add_parser("run", help="Preflight by default; opt in to paid API calls")
    benchmark.add_argument("--name", required=True)
    benchmark.add_argument("--fixtures", type=Path, default=FIXTURES)
    benchmark.add_argument("--output", type=Path, default=ROOT / "eval-results")
    benchmark.add_argument("--answers", type=Path)
    benchmark.add_argument("--interactive", action="store_true")
    benchmark.add_argument("--allow-paid", action="store_true")
    benchmark.add_argument("--limit", type=int)
    benchmark.add_argument("--market", choices=("cached", "live"), default="cached")
    benchmark.add_argument("--web", choices=("off", "live"), default="off")
    comparison = commands.add_parser("compare", help="Compare saved results without API calls")
    comparison.add_argument("before", type=Path)
    comparison.add_argument("after", type=Path)
    comparison.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "run":
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", args.name):
                raise ValueError("Use a short run name containing letters, numbers, hyphens or underscores")
            if args.limit is not None and args.limit <= 0:
                raise ValueError("--limit must be positive")
            return run(args)
        if args.output.suffix != ".json":
            raise ValueError("Comparison --output must end in .json; a matching .html is also written")
        html_path = args.output.with_suffix(".html")
        if args.output.exists() or html_path.exists():
            raise ValueError("Comparison output already exists; choose a new name")
        result = compare_runs(json.loads(args.before.read_text()), json.loads(args.after.read_text()))
        with args.output.open("x", encoding="utf-8") as target:
            json.dump(result, target, ensure_ascii=False, indent=2)
        with html_path.open("x", encoding="utf-8") as target:
            target.write(comparison_html(result))
        for key, value in result["percentage_point_changes"].items():
            print(f"{key}: {value} percentage points")
        print(f"Improved: {len(result['cases']['improved'])}; regressed: {len(result['cases']['regressed'])}")
        for warning in result["warnings"]:
            print(warning)
        print(f"Report: {html_path.resolve()}")
        return 0
    except (ValueError, OSError) as exc:
        parser.exit(2, f"{exc}\n")


if __name__ == "__main__":
    raise SystemExit(main())
