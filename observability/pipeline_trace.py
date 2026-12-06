"""Short-lived, sanitized pipeline traces for local development.

Tracing is deliberately opt-in. It keeps only a bounded in-memory history and
never records prompts, API keys, authorization headers, or encoded images.
"""

from __future__ import annotations

import copy
import logging
import os
import re
import threading
import time
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Iterator

TRACE_TTL_SECONDS = 15 * 60
MAX_TRACES = 50
MAX_TEXT_LENGTH = 600
TRACE_ID = re.compile(r"^[A-Za-z0-9_-]{16,100}$")
SECRET = re.compile(
    r"(?:\bsk-[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._-]{12,})",
    re.IGNORECASE,
)

_records: dict[str, dict[str, Any]] = {}
_lock = threading.RLock()
_logger = logging.getLogger("uvicorn.error")
_active_trace: ContextVar[str | None] = ContextVar(
    "vredi_active_trace", default=None,
)
_active_stage: ContextVar[int | None] = ContextVar(
    "vredi_active_stage", default=None,
)


def enabled() -> bool:
    """Return whether development tracing was explicitly enabled."""
    return os.getenv("VREDI_DEBUG_TRACE", "false").strip().lower() in {
        "1", "true", "yes", "on",
    }


def valid_trace_id(trace_id: str | None) -> bool:
    return bool(trace_id and TRACE_ID.fullmatch(trace_id))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_text(value: object) -> str:
    text = SECRET.sub("[REDACTED]", str(value))
    return text[:MAX_TEXT_LENGTH]


def _clean(value: Any, depth: int = 0) -> Any:
    """Keep trace data JSON-safe, bounded, and free of obvious credentials."""
    if depth > 5:
        return "[truncated]"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        if value.startswith("data:image/") or len(value) > 2_000:
            return "[large value omitted]"
        return _clean_text(value)
    if isinstance(value, dict):
        result = {}
        for key, item in list(value.items())[:40]:
            name = str(key)
            if any(secret in name.casefold() for secret in (
                "api_key", "authorization", "client_secret", "image_b64",
            )):
                result[name] = "[REDACTED]"
            else:
                result[name] = _clean(item, depth + 1)
        return result
    if isinstance(value, (list, tuple)):
        return [_clean(item, depth + 1) for item in list(value)[:25]]
    return _clean_text(value)


def _purge_locked() -> None:
    cutoff = time.time() - TRACE_TTL_SECONDS
    expired = [
        trace_id for trace_id, record in _records.items()
        if record["_updated_epoch"] < cutoff
    ]
    for trace_id in expired:
        _records.pop(trace_id, None)
    while len(_records) >= MAX_TRACES:
        oldest = min(_records, key=lambda key: _records[key]["_updated_epoch"])
        _records.pop(oldest, None)


def start(trace_id: str | None, operation: str) -> str | None:
    """Create a trace when tracing is enabled and the caller supplied a safe ID."""
    if not enabled() or not valid_trace_id(trace_id):
        return None
    now = _now()
    with _lock:
        _purge_locked()
        _records[trace_id] = {
            "trace_id": trace_id,
            "operation": _clean_text(operation),
            "status": "running",
            "summary": "Pipeline started",
            "started_at": now,
            "updated_at": now,
            "events": [],
            "_updated_epoch": time.time(),
        }
    _logger.info("Vredi trace %s | %s | started", trace_id, operation)
    return trace_id


@contextmanager
def activate(trace_id: str | None) -> Iterator[None]:
    """Make one trace available to code called deeper in the pipeline."""
    trace_token = _active_trace.set(trace_id)
    stage_token = _active_stage.set(None)
    try:
        yield
    finally:
        _active_stage.reset(stage_token)
        _active_trace.reset(trace_token)


def _touch(record: dict[str, Any]) -> None:
    record["updated_at"] = _now()
    record["_updated_epoch"] = time.time()


def _stage_event(index: int) -> tuple[dict[str, Any], dict[str, Any]] | None:
    trace_id = _active_trace.get()
    if trace_id is None:
        return None
    record = _records.get(trace_id)
    if record is None or not 0 <= index < len(record["events"]):
        return None
    return record, record["events"][index]


class Stage:
    """Mutable handle for one trace stage; a no-op when tracing is disabled."""

    def __init__(self, name: str, label: str,
                 details: dict[str, Any] | None = None):
        self.index: int | None = None
        self.started = time.monotonic()
        trace_id = _active_trace.get()
        if trace_id is None:
            return
        with _lock:
            record = _records.get(trace_id)
            if record is None:
                return
            self.index = len(record["events"])
            record["events"].append({
                "name": _clean_text(name),
                "label": _clean_text(label),
                "status": "running",
                "summary": "In progress",
                "started_at": _now(),
                "duration_ms": None,
                "details": _clean(details or {}),
                "error": None,
            })
            _touch(record)
        _logger.info(
            "Vredi trace %s | %s | running | %s",
            trace_id,
            name,
            label,
        )

    def annotate(self, **details: Any) -> None:
        if self.index is None:
            return
        with _lock:
            pair = _stage_event(self.index)
            if pair is None:
                return
            record, event = pair
            event["details"].update(_clean(details))
            _touch(record)

    def complete(self, summary: str,
                 details: dict[str, Any] | None = None) -> None:
        self._finish("complete", summary, details=details)

    def skip(self, summary: str,
             details: dict[str, Any] | None = None) -> None:
        self._finish("skipped", summary, details=details)

    def fail(self, exc: BaseException) -> None:
        error = {
            "exception": type(exc).__name__,
            "message": _clean_text(exc),
        }
        for name in ("status_code", "status", "code", "type", "request_id"):
            value = getattr(exc, name, None)
            if value is not None:
                error[name] = _clean(value)
        self._finish("failed", f"{type(exc).__name__}: {_clean_text(exc)}", error=error)

    def _finish(self, status: str, summary: str,
                details: dict[str, Any] | None = None,
                error: dict[str, Any] | None = None) -> None:
        if self.index is None:
            return
        with _lock:
            pair = _stage_event(self.index)
            if pair is None:
                return
            record, event = pair
            if event["status"] != "running":
                return
            event["status"] = status
            event["summary"] = _clean_text(summary)
            event["duration_ms"] = round((time.monotonic() - self.started) * 1000)
            if details:
                event["details"].update(_clean(details))
            event["error"] = _clean(error) if error else None
            _touch(record)
            trace_id = _active_trace.get()
        _logger.info(
            "Vredi trace %s | %s | %s | %s | %d ms",
            trace_id,
            event["name"],
            status,
            event["summary"],
            event["duration_ms"],
        )


@contextmanager
def stage(name: str, label: str,
          details: dict[str, Any] | None = None) -> Iterator[Stage]:
    handle = Stage(name, label, details)
    token = _active_stage.set(handle.index)
    try:
        yield handle
    except BaseException as exc:
        handle.fail(exc)
        raise
    else:
        if handle.index is not None:
            with _lock:
                pair = _stage_event(handle.index)
                if pair and pair[1]["status"] == "running":
                    handle.complete("Completed")
    finally:
        _active_stage.reset(token)


def annotate(**details: Any) -> None:
    """Add safe metadata from deeply nested code to the active stage."""
    index = _active_stage.get()
    if index is None:
        return
    with _lock:
        pair = _stage_event(index)
        if pair is None:
            return
        record, event = pair
        event["details"].update(_clean(details))
        _touch(record)


def finish(status: str, summary: str) -> None:
    trace_id = _active_trace.get()
    if trace_id is None:
        return
    with _lock:
        record = _records.get(trace_id)
        if record is None:
            return
        record["status"] = _clean_text(status)
        record["summary"] = _clean_text(summary)
        _touch(record)
    _logger.info("Vredi trace %s | pipeline | %s | %s", trace_id, status, summary)


def get(trace_id: str) -> dict[str, Any] | None:
    if not enabled() or not valid_trace_id(trace_id):
        return None
    with _lock:
        _purge_locked()
        record = _records.get(trace_id)
        if record is None:
            return None
        public = {
            key: value for key, value in record.items()
            if not key.startswith("_")
        }
        return copy.deepcopy(public)


def clear() -> None:
    """Clear short-lived traces; primarily useful for isolated tests."""
    with _lock:
        _records.clear()
