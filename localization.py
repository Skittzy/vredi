"""Request-scoped language selection shared by the API pipeline."""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
import os
from typing import Iterator, Literal


Language = Literal["mk", "en"]
_request_language: ContextVar[Language | None] = ContextVar(
    "vredi_request_language", default=None,
)


def resolve_language(value: str | None = None) -> Language:
    """Resolve an explicit/header language, then the request context, then env."""
    selected = value or _request_language.get() or os.getenv("VREDI_LANG", "mk")
    return "en" if selected.strip().lower() == "en" else "mk"


@contextmanager
def use_language(value: str | None) -> Iterator[Language]:
    """Keep language isolated across concurrent API requests and worker threads."""
    selected = resolve_language(value)
    token = _request_language.set(selected)
    try:
        yield selected
    finally:
        _request_language.reset(token)
