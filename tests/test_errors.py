"""every failure a user can hit has a message in both languages."""
import httpx
import pytest
from openai import APIConnectionError, RateLimitError

from agents.llm import MissingAPIKey
from api.errors import (
    ALL,
    INTERNAL_ERROR,
    MODEL_UNAVAILABLE,
    NO_COMPARABLES,
    NO_KEY,
    NO_OBJECT,
    PROCESSING_FAILED,
    RATE_LIMITED,
    UserFacing,
    from_exception,
)


def test_every_error_speaks_both_languages():
    for e in ALL:
        assert e.mk.strip(), f"{e.code} has no Macedonian message"
        assert e.en.strip(), f"{e.code} has no English message"


def test_codes_are_unique():
    codes = [e.code for e in ALL]
    assert len(codes) == len(set(codes))


def test_messages_say_what_to_do_not_just_what_broke():
    # every message should be a sentence, not a status code
    for e in ALL:
        assert len(e.en.split()) >= 5, f"{e.code} is too terse to help anyone"


def test_language_switch():
    assert NO_OBJECT.message("en").startswith("I can't")
    assert NO_OBJECT.message("mk") != NO_OBJECT.message("en")


def test_no_comparables_is_not_an_error_page():
    # the user still gets a destination; only the price is withheld
    assert NO_COMPARABLES.status == 400
    assert NO_COMPARABLES.mk == (
        "Не можевме да ја процениме цената! Не постојат слични огласи."
    )
    assert "—" not in NO_COMPARABLES.mk


def test_internal_failures_map_to_safe_public_errors():
    request = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
    response = httpx.Response(429, request=request)

    assert from_exception(MissingAPIKey("missing")) is NO_KEY
    assert from_exception(RateLimitError(
        "limited", response=response, body=None,
    )) is RATE_LIMITED
    assert from_exception(APIConnectionError(request=request)) is MODEL_UNAVAILABLE
    assert from_exception(ValueError("unsafe model output")) is PROCESSING_FAILED
    assert from_exception(RuntimeError("private detail")) is INTERNAL_ERROR


def test_public_payload_never_exposes_the_internal_exception_text():
    public = from_exception(RuntimeError("secret diagnostic detail"))

    assert "secret diagnostic detail" not in str(public.payload("en"))
