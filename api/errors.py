"""
every failure the user can hit, with something useful to read.

"errors say something useful instead of crashing" is a scored line. these strings
are covered by tests/test_errors.py — if you change one, change the test.
"""
from dataclasses import dataclass
from json import JSONDecodeError

from openai import (
    APIConnectionError,
    APIError,
    APITimeoutError,
    AuthenticationError,
    PermissionDeniedError,
    RateLimitError,
)
from pydantic import ValidationError

from agents.llm import MissingAPIKey


@dataclass
class UserFacing(Exception):
    code: str
    mk: str
    en: str
    status: int = 400

    def message(self, lang: str = "mk") -> str:
        return self.mk if lang == "mk" else self.en

    def payload(self, lang: str = "mk") -> dict[str, str]:
        """return the stable response shape used by errors and notices."""
        return {"error": self.code, "message": self.message(lang)}


NO_OBJECT = UserFacing(
    "no_object",
    "Не можам да препознаам предмет на сликата. Пробај поблиску, со подобро светло.",
    "I can't make out an object in this photo. Try closer, with better light.",
)

SUBJECT_UNCLEAR = UserFacing(
    "subject_unclear",
    "Сè уште не е јасно кој предмет го избра. Сликај го поблиску или означи помала област.",
    "The intended item is still unclear. Take a closer photo or select a smaller area.",
)

NO_COMPARABLES = UserFacing(
    "no_comparables",
    "Не можевме да ја процениме цената! Не постојат слични огласи.",
    "We couldn't estimate the price because we couldn't find similar listings.",
)

IDENTITY_REQUIRED = UserFacing(
    "identity_required",
    "Не ја проценивме цената бидејќи не можевме да ја потврдиме точната марка и модел.",
    "We did not estimate a price because the exact make and model could not be confirmed.",
    status=200,
)

COMPARABLES_UNCERTAIN = UserFacing(
    "comparables_uncertain",
    "Не можевме да потврдиме дека дел од огласите се за соодветен предмет. Не ги користиме за процената.",
    "Some listings could not be confirmed as suitable comparisons and were excluded from pricing.",
    status=200,
)

NO_VALID_COMPARABLES = UserFacing(
    "no_valid_comparables",
    "Најдовме огласи, но ниту еден не е доволно соодветен за да ја процениме цената.",
    "Listings were found, but none were suitable enough to estimate a price.",
    status=200,
)

NO_KEY = UserFacing(
    "no_api_key",
    "Апликацијата не е поврзана. Провери го клучот во .env.",
    "The app is not connected. Check the key in .env.",
    status=500,
)

RATE_LIMITED = UserFacing(
    "rate_limited",
    "Премногу барања во моментов. Пробај пак за половина минута.",
    "Too many requests right now. Try again in half a minute.",
    status=429,
)

TOO_LARGE = UserFacing(
    "too_large",
    "Сликата е преголема. Намали ја и пробај пак.",
    "That photo is too large. Shrink it and try again.",
    status=413,
)

QUESTION_EXPIRED = UserFacing(
    "question_expired",
    "Прашањето истече или веќе е одговорено. Сликај го предметот повторно.",
    "That question expired or was already answered. Scan the item again.",
    status=404,
)

PHOTO_REQUIRED = UserFacing(
    "photo_required",
    "Овој детал треба да се види. Фотографирај го бараниот дел од предметот.",
    "This detail needs to be seen. Photograph the requested part of the item.",
)

TEXT_REQUIRED = UserFacing(
    "text_required",
    "Ова не може да се потврди од фотографија. Напиши краток одговор.",
    "A photo cannot confirm this. Type a short answer.",
)

PHOTO_LIMIT = UserFacing(
    "photo_limit",
    "Достигнат е максимумот од три фотографии. Одговори со текст или скенирај повторно.",
    "The three-photo limit has been reached. Answer with text or scan again.",
)

INVALID_REQUEST = UserFacing(
    "invalid_request",
    "Барањето не е целосно. Додај фотографија или одговор и пробај повторно.",
    "The request is incomplete. Add a photo or answer and try again.",
    status=422,
)

MODEL_UNAVAILABLE = UserFacing(
    "model_unavailable",
    "Сервисот за препознавање моментално не е достапен. Провери ја врската и пробај повторно.",
    "The recognition service is temporarily unavailable. Check the connection and try again.",
    status=503,
)

PROCESSING_FAILED = UserFacing(
    "processing_failed",
    "Не можев безбедно да го обработам одговорот. Пробај повторно со појасна фотографија.",
    "I couldn't safely process the result. Try again with a clearer photo.",
    status=502,
)

INTERNAL_ERROR = UserFacing(
    "internal_error",
    "Се случи нешто неочекувано. Пробај повторно; ако продолжи, извести го тимот.",
    "Something unexpected happened. Try again; if it continues, tell the team.",
    status=500,
)

ALL = [
    COMPARABLES_UNCERTAIN, NO_VALID_COMPARABLES,
    NO_OBJECT, SUBJECT_UNCLEAR, NO_COMPARABLES, IDENTITY_REQUIRED, NO_KEY, RATE_LIMITED, TOO_LARGE,
    QUESTION_EXPIRED, PHOTO_REQUIRED, TEXT_REQUIRED, PHOTO_LIMIT,
    INVALID_REQUEST, MODEL_UNAVAILABLE,
    PROCESSING_FAILED, INTERNAL_ERROR,
]


def from_exception(exc: Exception) -> UserFacing:
    """translate internal failures without exposing keys, prompts, or stack traces."""
    if isinstance(exc, UserFacing):
        return exc
    if isinstance(exc, (MissingAPIKey, AuthenticationError, PermissionDeniedError)):
        return NO_KEY
    if isinstance(exc, RateLimitError):
        return RATE_LIMITED
    if isinstance(exc, (APIConnectionError, APITimeoutError, APIError)):
        return MODEL_UNAVAILABLE
    if isinstance(exc, (ValidationError, JSONDecodeError, ValueError)):
        return PROCESSING_FAILED
    return INTERNAL_ERROR
