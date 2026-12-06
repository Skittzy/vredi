"""
One coherent pipeline behind scan plus its two answer transports.

POST /api/scan         photo -> verdict, or the first focused question
POST /api/answer       text answer -> verdict, or one final question
POST /api/answer/photo targeted detail photo -> verdict, or one final question
GET  /api/health
"""
from __future__ import annotations

import asyncio
import base64
from contextlib import contextmanager
import logging
import os
import secrets
import time
from dataclasses import asdict, dataclass
from io import BytesIO
from typing import Annotated, Optional

from fastapi import FastAPI, Form, Header, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from api.subject_selection import SubjectSelection

from agents import comparable_review, comparables, decide, guessed_price, identify, llm, price, route, valuation
from api.errors import (
    INTERNAL_ERROR,
    IDENTITY_REQUIRED,
    INVALID_REQUEST,
    NO_COMPARABLES,
    COMPARABLES_UNCERTAIN,
    NO_VALID_COMPARABLES,
    NO_OBJECT,
    SUBJECT_UNCLEAR,
    PHOTO_LIMIT,
    PHOTO_REQUIRED,
    QUESTION_EXPIRED,
    TEXT_REQUIRED,
    TOO_LARGE,
    UserFacing,
    from_exception,
)
from observability import pipeline_trace
from localization import resolve_language, use_language
from tools import impact as impact_tool
from verify.confidence_gate import skip_pricing
from verify.identity_gate import MAX_QUESTIONS, pricing_identity_issue
from verify.types import CandidateSuggestion, Comparable, Item, PriceVerdict

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
QUESTION_TTL_SECONDS = 10 * 60
MAX_PENDING_QUESTIONS = 100
MAX_PHOTOS = llm.MAX_IMAGE_INPUTS
MAX_MODEL_IMAGE_EDGE = 2400
logger = logging.getLogger(__name__)


class AnswerRequest(BaseModel):
    """The minimal client input needed to continue a pending scan."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    scan_id: str = Field(min_length=1, max_length=100)
    answer: str = Field(min_length=1, max_length=500)


@dataclass(frozen=True)
class PendingQuestion:
    item: Item
    question: str
    target_field: decide.ANSWER_FIELD | None
    source_unknown: str | None
    allows_photo: bool
    input_kind: decide.AnswerInputKind
    photo_target: decide.PhotoTarget | None
    answer_kind: str
    suggestions: tuple[CandidateSuggestion, ...]
    question_number: int
    images: tuple[str, ...]
    created_at: float


_pending_questions: dict[str, PendingQuestion] = {}

app = FastAPI(title="Vredi")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
)


@app.exception_handler(UserFacing)
async def user_facing(request: Request, exc: UserFacing):
    return _error_response(exc, request.headers.get("x-vredi-lang"))


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    return _error_response(INVALID_REQUEST, request.headers.get("x-vredi-lang"))


@app.exception_handler(Exception)
async def unexpected_failure(request: Request, exc: Exception):
    """last-resort guard so production never returns a blank framework error."""
    logger.exception("unhandled api failure", exc_info=exc)
    return _error_response(INTERNAL_ERROR, request.headers.get("x-vredi-lang"))


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "comparables_mode": os.getenv("COMPARABLES_MODE", "cached"),
        "debug_trace": pipeline_trace.enabled(),
    }


@app.get("/api/debug/traces/{trace_id}")
def debug_trace(trace_id: str):
    """Return one short-lived trace only when local diagnostics are enabled."""
    if not pipeline_trace.enabled():
        raise HTTPException(status_code=403, detail="pipeline tracing is disabled")
    trace = pipeline_trace.get(trace_id)
    if trace is None:
        raise HTTPException(status_code=404, detail="trace not found")
    return trace


@app.post("/api/scan")
async def scan(
    photo: UploadFile,
    selection: Annotated[Optional[str], Form(max_length=500)] = None,
    x_vredi_trace_id: Annotated[Optional[str], Header()] = None,
    x_vredi_debug: Annotated[Optional[str], Header()] = None,
    x_vredi_lang: Annotated[Optional[str], Header(max_length=2)] = None,
):
    """Run one photo through the complete Vredi decision pipeline."""
    trace_id = pipeline_trace.start(
        x_vredi_trace_id if x_vredi_debug == "1" else None,
        "scan",
    )
    with use_language(x_vredi_lang), pipeline_trace.activate(trace_id):
        try:
            with _user_safe_failures():
                with pipeline_trace.stage(
                    "photo_validation", "Validate uploaded photo",
                ) as progress:
                    image_b64 = await _read_photo(photo)
                    selected_crop = None
                    if selection is not None:
                        try:
                            selected = SubjectSelection.model_validate_json(selection)
                        except ValidationError as exc:
                            raise INVALID_REQUEST from exc
                        selected_crop = selected.crop(image_b64)
                        progress.annotate(subject_selection=selected.model_dump(), selected_crop=True)
                    progress.complete("Photo accepted")
                # The OpenAI SDK is synchronous. Offloading the pipeline keeps
                # the event loop free so the phone can poll the live trace.
                result = await asyncio.to_thread(_scan_pipeline, image_b64, selected_crop)
        except UserFacing as exc:
            pipeline_trace.finish("failed", f"Stopped: {exc.code}")
            raise
        else:
            status = "waiting_for_answer" if "question" in result else "complete"
            summary = "One answer is needed" if "question" in result else "Pipeline completed"
            pipeline_trace.finish(status, summary)
            return result


@app.post("/api/answer")
def answer(
    request: AnswerRequest,
    x_vredi_trace_id: Annotated[Optional[str], Header()] = None,
    x_vredi_debug: Annotated[Optional[str], Header()] = None,
    x_vredi_lang: Annotated[Optional[str], Header(max_length=2)] = None,
):
    """Apply one answer, recalculate the evidence, and return a final result."""
    trace_id = pipeline_trace.start(
        x_vredi_trace_id if x_vredi_debug == "1" else None,
        "answer",
    )
    with use_language(x_vredi_lang), pipeline_trace.activate(trace_id):
        try:
            with _user_safe_failures():
                if _pending_question(request.scan_id).input_kind == "photo":
                    raise PHOTO_REQUIRED
                result = _answer_pipeline(request.scan_id, request.answer)
        except UserFacing as exc:
            pipeline_trace.finish("failed", f"Stopped: {exc.code}")
            raise
        else:
            waiting = "question" in result
            pipeline_trace.finish(
                "waiting_for_answer" if waiting else "complete",
                "One more answer is needed" if waiting else "Answer pipeline completed",
            )
            return result


@app.post("/api/answer/photo")
async def answer_photo(
    scan_id: Annotated[str, Form(min_length=1, max_length=100)],
    photo: UploadFile,
    x_vredi_trace_id: Annotated[Optional[str], Header()] = None,
    x_vredi_debug: Annotated[Optional[str], Header()] = None,
    x_vredi_lang: Annotated[Optional[str], Header(max_length=2)] = None,
):
    """Resolve a visible fact from a targeted detail photograph."""
    trace_id = pipeline_trace.start(
        x_vredi_trace_id if x_vredi_debug == "1" else None,
        "answer_photo",
    )
    with use_language(x_vredi_lang), pipeline_trace.activate(trace_id):
        try:
            with _user_safe_failures():
                pending = _pending_question(scan_id)
                if pending.input_kind == "text":
                    raise TEXT_REQUIRED
                if len(pending.images) >= MAX_PHOTOS:
                    raise PHOTO_LIMIT
                with pipeline_trace.stage(
                    "detail_photo_validation", "Validate requested detail photograph",
                    {"photo_target": pending.photo_target},
                ) as progress:
                    image_b64 = await _read_photo(photo)
                    progress.complete("Detail photograph accepted", {
                        "photo_number": len(pending.images) + 1,
                        "maximum_photos": MAX_PHOTOS,
                    })
                result = await asyncio.to_thread(
                    _answer_pipeline,
                    scan_id,
                    "Use the attached detail photograph to answer the question.",
                    image_b64,
                )
        except UserFacing as exc:
            pipeline_trace.finish("failed", f"Stopped: {exc.code}")
            raise
        else:
            waiting = "question" in result
            pipeline_trace.finish(
                "waiting_for_answer" if waiting else "complete",
                "One more answer is needed" if waiting else "Answer pipeline completed",
            )
            return result


def _scan_pipeline(image_b64: str, selected_crop: str | None = None) -> dict:
    # A derived crop is not an extra user photograph. Retain the selected object
    # as the first view for later detail answers, leaving room for two more photos.
    retained_image = selected_crop or image_b64
    with pipeline_trace.stage(
        "identify", "Identify the object",
        {"model": identify.llm.MODEL_VISION},
    ) as progress:
        item = (identify.identify(image_b64, selected_crop=selected_crop)
                if selected_crop else identify.identify(image_b64))
        progress.annotate(item=asdict(item))
        if item.subject_options:
            question = decide.QuestionSpec(
                text=("Кој предмет сакаш да го провериме?" if resolve_language() == "mk"
                      else "Which item do you want us to check?"),
                answer_kind="subject",
            )
            scan_id = _remember_question(item, question, images=(retained_image,))
            progress.complete("Choose the intended object before identification continues", {
                "subject_options": item.subject_options,
            })
            return _question_payload(scan_id, _pending_questions[scan_id])
        if item.category == "unknown":
            raise NO_OBJECT
        progress.complete("Object identification validated")

    question = _initial_question(item, questions_asked=0)
    if question:
        scan_id = _remember_question(item, question, images=(retained_image,))
        return _question_payload(scan_id, _pending_questions[scan_id])

    guessed = _debug_guessed_price(item)
    verdict, found = _price_item(item)
    question = _detail_question(item, verdict, questions_asked=0, photos_used=1)
    if question:
        scan_id = _remember_question(item, question, images=(retained_image,))
        return _question_payload(scan_id, _pending_questions[scan_id])

    return _result_for(item, verdict, _notices_for(item, found), guessed, found)


def _initial_question(
    item: Item,
    *,
    questions_asked: int,
    excluded_questions: tuple[str, ...] = (),
) -> decide.QuestionSpec | None:
    suggestions: tuple[CandidateSuggestion, ...] = ()
    if (questions_asked < MAX_QUESTIONS
            and not item.identity_declined
            and pricing_identity_issue(item)
            and item.identity_candidates):
        with pipeline_trace.stage(
            "identity_evidence", "Check possible identities against marketplace titles",
        ) as evidence:
            suggestions = comparables.candidate_suggestions(item)
            evidence.complete(
                f"Found {len(suggestions)} supported identity candidate"
                f"{'s' if len(suggestions) != 1 else ''}",
                {"suggestions": [asdict(value) for value in suggestions]},
            )
    with pipeline_trace.stage(
        "question_gate", "Check whether identity or function needs confirmation",
    ) as progress:
        question = decide.next_question(
            item,
            _before_market_verdict(),
            questions_asked=questions_asked,
            function_only=True,
            identity_suggestions=suggestions,
            excluded_questions=excluded_questions,
        )
        progress.complete(
            "A result-changing answer is needed" if question else "Ready for valuation",
            {
                "question": question.text if question else None,
                "input_kind": question.input_kind if question else None,
                "suggestion_count": len(suggestions),
            },
        )
    return question


def _detail_question(
    item: Item,
    verdict: PriceVerdict,
    *,
    questions_asked: int,
    photos_used: int,
    excluded_questions: tuple[str, ...] = (),
) -> decide.QuestionSpec | None:
    if not item.unknowns:
        return None
    question = decide.next_question(
        item,
        verdict,
        questions_asked=questions_asked,
        excluded_questions=excluded_questions,
    )
    if question is None:
        return None
    with pipeline_trace.stage(
        "question_gate", "Check whether one fact could change the result",
    ) as progress:
        progress.complete(
            "A result-changing answer is needed",
            {
                "question": question.text if question else None,
                "input_kind": question.input_kind if question else None,
                "photo_target": question.photo_target if question else None,
                "questions_answered": questions_asked,
                "maximum_questions": MAX_QUESTIONS,
                "photos_used": photos_used,
                "maximum_photos": MAX_PHOTOS,
            },
        )
    return question


def _price_item(item: Item) -> tuple[PriceVerdict, list[Comparable]]:
    """Run evidence-based pricing, or explicitly record why it was skipped."""
    identity_issue = pricing_identity_issue(item)
    if identity_issue:
        with pipeline_trace.stage(
            "comparables", "Search comparable listings",
            {"identity_issue": identity_issue},
        ) as search:
            search.skip("Search blocked: exact item identity was not confirmed")
        verdict = PriceVerdict(
            kind="unknown",
            low_den=None,
            high_den=None,
            reason="exact make and model are required before marketplace pricing",
        )
        with pipeline_trace.stage("price", "Estimate an evidence-based price") as pricing:
            pricing.skip("Pricing blocked: exact item identity was not confirmed")
        return verdict, []

    if skip_pricing(item):
        with pipeline_trace.stage(
            "comparables", "Search comparable listings",
        ) as search:
            search.skip("Search skipped: item has no plausible resale market")
        verdict = PriceVerdict(
            kind="unknown",
            low_den=None,
            high_den=None,
            reason="pricing skipped because this item has no plausible resale market",
        )
        with pipeline_trace.stage("price", "Estimate an evidence-based price") as pricing:
            pricing.skip("Pricing skipped: item has no plausible resale market")
        return verdict, []

    research = valuation.prepare(item) if valuation.enabled() else None
    with pipeline_trace.stage(
        "comparables", "Search comparable listings",
    ) as search:
        search_failed = False
        try:
            found = comparables.find(item)
        except Exception:
            if research is None:
                raise
            from tools.search_comparables import SearchResults
            found = SearchResults(live_failed=True)
            search_failed = True
            research["failures"].append("marketplace_search_unavailable")
        search.complete(
            "Marketplace search unavailable; using fallback valuation" if search_failed else
            f"Found {len(found)} matching listing{'s' if len(found) != 1 else ''}",
            {
                "search_failed": search_failed,
                "matches": [
                    {
                        "title": comp.title,
                        "price_den": comp.price_den,
                        "condition": comp.condition,
                        "source": comp.source,
                        "posted_days_ago": comp.posted_days_ago,
                    }
                    for comp in found[:10]
                    if isinstance(comp, Comparable)
                ],
            },
        )
    with pipeline_trace.stage(
        "comparable_review", "Validate comparable listings",
        {"retrieved_count": len(found), "maximum_review_listings": comparable_review.MAX_REVIEW_LISTINGS},
    ) as validation:
        found = comparable_review.review(item, found)
        validation.complete(
            "Review unavailable; unchecked listings excluded" if found.review_failed
            else f"Accepted {found.counts['accepted']} comparable listings",
            {**found.counts, "review_failed": found.review_failed,
             "decisions": found.decisions[:20], "decisions_omitted": max(0, len(found.decisions) - 20)},
        )
    if research is not None:
        found = valuation.ebay_fallback(item, found)
    if not found and (found.decisions or research is not None):
        verdict = PriceVerdict("unknown", None, None, "no accepted comparable listings after validation")
        with pipeline_trace.stage("price", "Estimate an evidence-based price",
                                  {"input_comparables": 0}) as pricing:
            pricing.skip("Pricing skipped: no accepted comparable evidence")
        return (valuation.finalize(item, verdict, research) if research is not None else verdict), found
    with pipeline_trace.stage(
        "price", "Estimate an evidence-based price",
        {"input_comparables": len(found)},
    ) as pricing:
        selected = valuation.preferred_market(found) if research is not None else found
        try:
            verdict = price.price(item, selected)
        except Exception:
            if research is None:
                raise
            # Reviewed original evidence is still usable if the tool-call wrapper
            # fails. The arithmetic is identical and never supplied by the model.
            from tools.estimate_price import estimate_price
            verdict = estimate_price(selected, item.condition)
            research["failures"].append("pricing_model_unavailable_used_deterministic_tool")
        pricing.complete(
            "Price gate produced a supported result"
            if verdict.has_number else "Price gate refused to guess",
            {
                "kind": verdict.kind,
                "low_den": verdict.low_den,
                "high_den": verdict.high_den,
                "reason": verdict.reason,
                "accepted_comparables": len(verdict.comparables),
            },
        )
    return (valuation.finalize(item, verdict, research) if research is not None else verdict), found


def _result_for(item: Item, verdict: PriceVerdict,
                notices: list[dict[str, str]] | None = None,
                guessed: dict | None = None,
                found: list[Comparable] | None = None) -> dict:
    """Build the one result shape shared by scan and answer."""
    notices = list(notices or [])
    if verdict.valuation:
        if verdict.has_number:
            notices = [notice for notice in notices if notice["error"] not in {"no_comparables", "no_valid_comparables"}]
        notices.extend(valuation.notices(verdict, resolve_language()))
    with pipeline_trace.stage(
        "decision", "Choose sell, give, recycle, or unknown",
    ) as decision:
        donation_available = route.has_destination_candidate(item, "give")
        outcome = decide.outcome_for(
            item,
            verdict,
            donation_available=donation_available,
        )
        decision.complete(
            f"Decision: {outcome}",
            {
                "outcome": outcome,
                "sell_threshold_den": decide.SELL_THRESHOLD_DEN,
                "condition": item.condition,
                "resale_plausible": item.resale_plausible,
                "price_high_den": verdict.high_den,
                "donation_candidate_available": donation_available,
            },
        )
    with pipeline_trace.stage(
        "routing", "Find verified next destinations",
    ) as routing:
        destinations = route.destinations_for(item, outcome)
        destination_options = route.destination_options_for(item)
        routing.complete(
            f"Selected {len(destinations)} verified destination{'s' if len(destinations) != 1 else ''}",
            {
                "destinations": [
                    {"id": place.id, "name": place.name, "kind": place.kind}
                    for place in destinations
                ],
            },
        )
    listing = None
    with pipeline_trace.stage(
        "listing", "Write an honest listing",
        {"model": route.llm.MODEL_TEXT},
    ) as listing_stage:
        if outcome == "sell":
            try:
                listing = route.write_listing(
                    item,
                    verdict,
                    lang=resolve_language(),
                )
                listing_stage.complete("Listing generated and validated")
            except Exception:
                if not verdict.valuation:
                    raise
                listing_stage.skip("Listing writer unavailable; valuation retained")
                notices.append({"error": "listing_unavailable", "message":
                    "Процената е подготвена, но текстот за оглас не е достапен. Можеш да го напишеш сам."
                    if resolve_language() == "mk" else
                    "The estimate is ready, but listing text is unavailable. You can write your own."})
        else:
            listing_stage.skip(f"Listing not needed for outcome: {outcome}")

    with pipeline_trace.stage(
        "impact", "Estimate potential environmental impact",
        {"outcome": outcome, "used_for_decision": False},
    ) as impact_stage:
        impact_report = impact_tool.estimate_impact(item, outcome)
        headline = impact_report["headline"]
        if headline is None:
            impact_summary = "No supported impact estimate for this result"
        else:
            impact_summary = (
                f"Potential impact: {headline['value']} {headline['unit']}"
            )
        impact_stage.complete(
            impact_summary,
            {
                "status": impact_report["status"],
                "scenario": impact_report["scenario"],
                "realized": impact_report["realized"],
                "headline": headline,
                "resource_signals": [
                    resource["id"] for resource in impact_report["resources"]
                ],
            },
        )

    return {
        "item": asdict(item),
        "outcome": outcome,
        "price": asdict(verdict),
        # Retrieval and pricing approval are deliberately separate. People can
        # inspect real marketplace results even when a strict compatibility
        # review refuses to use their prices in the estimate.
        "marketplace_listings": _marketplace_listings(
            found if found is not None else [], verdict,
        ),
        "guessed_price": guessed,
        "destinations": [asdict(destination) for destination in destinations],
        "destination_options": {
            option: [asdict(destination) for destination in choices]
            for option, choices in destination_options.items()
        },
        "listing": listing,
        # Rich shape for the new clients plus the scalar expected by the web MVP.
        "impact": impact_report,
        "impact_kg": next(
            (
                metric["value"]
                for metric in impact_report["metrics"]
                if metric["id"] == "potential_avoided_manufacturing_co2e"
                and metric["value"] is not None
            ),
            0.0,
        ),
        "notices": notices or [],
    }


def _marketplace_listings(
    found: list[Comparable], verdict: PriceVerdict,
) -> list[dict]:
    """Return bounded marketplace links without promoting unchecked prices."""
    retrieved = getattr(found, "retrieved", found)
    decisions = {
        record["url"]: record["decision"]
        for record in getattr(found, "decisions", [])
        if isinstance(record.get("url"), str)
    }
    priced_urls = {row.url for row in verdict.comparables}
    rows: list[dict] = []
    seen: set[str] = set()
    for listing in retrieved:
        if not isinstance(listing, Comparable) or listing.url in seen:
            continue
        seen.add(listing.url)
        rows.append({
            **asdict(listing),
            "used_for_price": listing.url in priced_urls,
            "review_status": decisions.get(
                listing.url,
                "accepted" if listing.url in priced_urls else "unreviewed",
            ),
        })
    rows.sort(key=lambda row: not row["used_for_price"])
    return rows[:10]


def _debug_guessed_price(item: Item) -> dict | None:
    """Guess from item facts before marketplace data enters the pipeline."""
    enabled = os.getenv("VREDI_DEBUG_GUESSED_PRICE", "false").strip().lower() in {
        "1", "true", "yes", "on",
    }
    if not enabled or not pipeline_trace.enabled() or item.category == "unknown":
        return None
    try:
        with pipeline_trace.stage(
            "guessed_price", "AI price guess (debug only)",
            {"debug_only": True, "used_for_decision": False},
        ) as progress:
            result = guessed_price.guess(item)
            summary = (
                f"Unverified AI guess: {result['low_den']}–{result['high_den']} MKD"
                if result["status"] == "estimated"
                else "Not enough information for a meaningful guess"
            )
            progress.complete(summary, {"guessed_price": result})
            return result
    except Exception:
        # The stage records sanitized diagnostics. An optional experiment must
        # never discard the completed route or expose an upstream error here.
        return {
            "status": "failed", "low_den": None, "high_den": None,
            "currency": "MKD", "source": "model_guess", "verified": False,
            "debug_only": True, "used_for_decision": False,
            "market_data_used": False,
            "explanation": "The optional debugging estimate was unavailable.",
            "assumptions": [],
        }


def _notices_for(item: Item,
                 found: list[Comparable]) -> list[dict[str, str]]:
    """keep recoverable evidence failures visible without blocking a result."""
    lang = resolve_language()
    notices = []
    if getattr(found, "counts", {}).get("uncertain", 0):
        notices.append(COMPARABLES_UNCERTAIN.payload(lang))
    if pricing_identity_issue(item):
        notices.append(IDENTITY_REQUIRED.payload(lang))
    elif not found and not skip_pricing(item):
        notice = NO_VALID_COMPARABLES if getattr(found, "decisions", []) else NO_COMPARABLES
        notices.append(notice.payload(lang))
    return notices


@contextmanager
def _user_safe_failures():
    """convert implementation failures at the API boundary into safe messages."""
    try:
        yield
    except UserFacing:
        raise
    except Exception as exc:
        error = from_exception(exc)
        # Keep the response safe for the phone, but retain the upstream reason
        # in the server log so a generic 503 can be diagnosed.
        logger.warning(
            "api request failed; response=%s exception=%s status=%s code=%s: %s",
            error.code,
            type(exc).__name__,
            getattr(exc, "status_code", None),
            getattr(exc, "code", None),
            exc,
        )
        raise error from exc


def _error_response(error: UserFacing, language: str | None = None) -> JSONResponse:
    lang = resolve_language(language)
    return JSONResponse(status_code=error.status, content=error.payload(lang))


def _before_market_verdict() -> PriceVerdict:
    return PriceVerdict(
        kind="unknown",
        low_den=None,
        high_den=None,
        reason="marketplace pricing has not started",
    )


def _answer_pipeline(
    scan_id: str,
    answer_text: str,
    image_b64: str | None = None,
) -> dict:
    pending = _pending_question(scan_id)
    with pipeline_trace.stage(
        "answer_resolution", "Resolve follow-up answer",
        {
            "question": pending.question,
            "question_number": pending.question_number,
            "answer_kind": pending.answer_kind,
            "photo_answer": image_b64 is not None,
            "photo_target": pending.photo_target,
            "image_count": len(pending.images) + (1 if image_b64 else 0),
        },
    ) as progress:
        if pending.answer_kind == "subject":
            if answer_text not in pending.item.subject_options:
                raise SUBJECT_UNCLEAR
            updated_item = identify.identify(pending.images[0], subject_description=answer_text)
            if updated_item.subject_options or updated_item.category == "unknown":
                raise SUBJECT_UNCLEAR
        else:
            updated_item = decide.apply_answer(
                pending.item,
                pending.question,
                answer_text,
                target_field=pending.target_field,
                source_unknown=pending.source_unknown,
                image_b64=(*pending.images, image_b64) if image_b64 else None,
                identity_suggestions=pending.suggestions,
            )
        progress.complete(
            "Answer applied without changing unrelated facts",
            {"item": asdict(updated_item)},
        )

    question = _initial_question(
        updated_item,
        questions_asked=pending.question_number,
        excluded_questions=(pending.question,),
    )
    if question:
        _store_question(
            scan_id,
            updated_item,
            question,
            question_number=pending.question_number + 1,
            images=(*pending.images, image_b64) if image_b64 else pending.images,
        )
        return _question_payload(scan_id, _pending_questions[scan_id])

    guessed = _debug_guessed_price(updated_item)
    verdict, found = _price_item(updated_item)
    question = _detail_question(
        updated_item,
        verdict,
        questions_asked=pending.question_number,
        photos_used=len(pending.images) + (1 if image_b64 else 0),
        excluded_questions=(pending.question,),
    )
    if question:
        _store_question(
            scan_id,
            updated_item,
            question,
            question_number=pending.question_number + 1,
            images=(*pending.images, image_b64) if image_b64 else pending.images,
        )
        return _question_payload(scan_id, _pending_questions[scan_id])

    result = _result_for(
        updated_item,
        verdict,
        _notices_for(updated_item, found),
        guessed,
        found,
    )
    _pending_questions.pop(scan_id, None)
    return result


def _remember_question(
    item: Item,
    question: decide.QuestionSpec | str,
    *,
    images: tuple[str, ...] = (),
) -> str:
    """Keep bounded, short-lived state without introducing accounts or a database."""
    _remove_expired_questions()
    if len(_pending_questions) >= MAX_PENDING_QUESTIONS:
        oldest = min(
            _pending_questions,
            key=lambda key: _pending_questions[key].created_at,
        )
        _pending_questions.pop(oldest)

    scan_id = secrets.token_urlsafe(18)
    if isinstance(question, str):
        question = decide.QuestionSpec(text=question, source_unknown=question)
    # Choosing what to scan is not one of the two identity/condition questions.
    _store_question(scan_id, item, question,
                    question_number=0 if question.answer_kind == "subject" else 1, images=images)
    return scan_id


def _store_question(
    scan_id: str,
    item: Item,
    question: decide.QuestionSpec,
    *,
    question_number: int,
    images: tuple[str, ...] = (),
) -> None:
    if len(images) > MAX_PHOTOS:
        raise ValueError(f"at most {MAX_PHOTOS} photos may be retained")
    _pending_questions[scan_id] = PendingQuestion(
        item=item,
        question=question.text,
        target_field=question.target_field,
        source_unknown=question.source_unknown,
        allows_photo=question.allows_photo,
        input_kind=question.input_kind,
        photo_target=question.photo_target,
        answer_kind=question.answer_kind,
        suggestions=question.suggestions,
        question_number=question_number,
        images=images,
        created_at=time.monotonic(),
    )


def _question_payload(scan_id: str, pending: PendingQuestion) -> dict:
    return {
        "scan_id": scan_id,
        "question": pending.question,
        "question_number": pending.question_number,
        "max_questions": MAX_QUESTIONS,
        "allows_photo": pending.allows_photo,
        "input_kind": pending.input_kind,
        "photo_target": pending.photo_target,
        "photos_used": len(pending.images),
        "max_photos": MAX_PHOTOS,
        "answer_kind": pending.answer_kind,
        "subject_options": pending.item.subject_options,
        "suggestions": [asdict(value) for value in pending.suggestions],
        "item": asdict(pending.item),
        "notices": [],
    }


def _pending_question(scan_id: str) -> PendingQuestion:
    _remove_expired_questions()
    try:
        return _pending_questions[scan_id]
    except KeyError as exc:
        raise QUESTION_EXPIRED from exc


def _remove_expired_questions() -> None:
    cutoff = time.monotonic() - QUESTION_TTL_SECONDS
    expired = [
        scan_id for scan_id, pending in _pending_questions.items()
        if pending.created_at < cutoff
    ]
    for scan_id in expired:
        _pending_questions.pop(scan_id, None)


async def _read_photo(photo: UploadFile) -> str:
    """Validate a photo and avoid another lossy encode when it is already bounded."""
    raw = await photo.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise TOO_LARGE
    if not raw:
        raise NO_OBJECT

    try:
        with Image.open(BytesIO(raw)) as image:
            if image.format == "GIF" and getattr(image, "is_animated", False):
                raise NO_OBJECT
            media_type = Image.MIME.get(image.format)
            image.load()
            orientation = image.getexif().get(274, 1)
            preserve_original = (
                media_type in identify.SUPPORTED_IMAGE_TYPES
                and max(image.size) <= MAX_MODEL_IMAGE_EDGE
                and orientation == 1
            )
            if preserve_original:
                bounded = raw
                output_media_type = media_type
            else:
                normalized = ImageOps.exif_transpose(image)
                if normalized.mode not in {"RGB", "L"}:
                    background = Image.new("RGB", normalized.size, "white")
                    foreground = normalized.convert("RGBA")
                    background.paste(foreground, mask=foreground.getchannel("A"))
                    normalized = background
                else:
                    normalized = normalized.convert("RGB")
                normalized.thumbnail(
                    (MAX_MODEL_IMAGE_EDGE, MAX_MODEL_IMAGE_EDGE),
                    Image.Resampling.LANCZOS,
                )
                model_image = BytesIO()
                normalized.save(model_image, format="JPEG", quality=90, optimize=True)
                bounded = model_image.getvalue()
                output_media_type = "image/jpeg"
    except (OSError, ValueError, UnidentifiedImageError,
            Image.DecompressionBombError) as exc:
        raise NO_OBJECT from exc

    if media_type not in identify.SUPPORTED_IMAGE_TYPES:
        raise NO_OBJECT

    pipeline_trace.annotate(
        upload_bytes=len(raw),
        media_type=media_type,
        model_input_bytes=len(bounded),
        model_input_max_edge=MAX_MODEL_IMAGE_EDGE,
        original_bytes_preserved=preserve_original,
    )
    encoded = base64.b64encode(bounded).decode("ascii")
    return f"data:{output_media_type};base64,{encoded}"
