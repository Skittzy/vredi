"""one place the model is called from, so swapping it is one edit."""
from __future__ import annotations

from collections.abc import Sequence
import json
import os
from pathlib import Path
from typing import Any, Optional

from dotenv import load_dotenv
from openai import OpenAI

from observability import pipeline_trace

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

_client: Optional[OpenAI] = None

MODEL_VISION = os.getenv("VREDI_MODEL_VISION", "gpt-5.6-terra")
MODEL_TEXT = os.getenv("VREDI_MODEL_TEXT", "gpt-5.6-terra")
IMAGE_DETAIL = os.getenv("VREDI_IMAGE_DETAIL", "original")
DEFAULT_REQUEST_TIMEOUT_SECONDS = 120.0
MAX_IMAGE_INPUTS = 3


def _request_timeout_seconds(raw: str | None) -> float:
    if raw is None:
        return DEFAULT_REQUEST_TIMEOUT_SECONDS
    try:
        timeout = float(raw)
    except ValueError as exc:
        raise ValueError(
            "VREDI_MODEL_TIMEOUT_SECONDS must be a number between 10 and 600"
        ) from exc
    if not 10 <= timeout <= 600:
        raise ValueError(
            "VREDI_MODEL_TIMEOUT_SECONDS must be between 10 and 600"
        )
    return timeout


REQUEST_TIMEOUT_SECONDS = _request_timeout_seconds(
    os.getenv("VREDI_MODEL_TIMEOUT_SECONDS")
)


class MissingAPIKey(RuntimeError):
    """raised when the model client cannot be configured safely."""


def client() -> OpenAI:
    global _client
    if _client is None:
        key = os.getenv("OPENAI_API_KEY")
        if not key:
            raise MissingAPIKey(
                "OPENAI_API_KEY is not set — copy .env.example to .env"
            )
        _client = OpenAI(
            api_key=key,
            timeout=REQUEST_TIMEOUT_SECONDS,
            max_retries=1,
        )
    return _client


def ask(prompt: str, *, image_b64: str | Sequence[str] | None = None,
        tools: list[dict] | None = None, model: str | None = None,
        tool_choice: str | dict | None = None,
        timeout_seconds: float | None = None) -> Any:
    """Ask for JSON with up to three ordered images or function tools."""
    images = _image_inputs(image_b64)
    content: str | list[dict[str, Any]] = prompt
    if images:
        content = [{"type": "text", "text": prompt}]
        for image in images:
            image_url = image
            if not image.startswith("data:image/"):
                image_url = f"data:image/jpeg;base64,{image}"
            content.append({
                "type": "image_url",
                "image_url": {"url": image_url, "detail": IMAGE_DETAIL},
            })

    request: dict[str, Any] = {
        "model": model or (MODEL_VISION if images else MODEL_TEXT),
        "messages": [
            {
                "role": "system",
                "content": "Return one valid JSON object with no markdown fences.",
            },
            {"role": "user", "content": content},
        ],
        "response_format": {"type": "json_object"},
    }
    if tools:
        request["tools"] = [
            tool if tool.get("type") == "function"
            else {"type": "function", "function": tool}
            for tool in tools
        ]
        request["parallel_tool_calls"] = False
        # Terra's Chat Completions endpoint rejects function tools with its
        # default reasoning effort. Plain text and vision keep their defaults.
        if (request["model"] == "gpt-5.6-terra"
                or request["model"].startswith("gpt-5.6-terra-")):
            request["reasoning_effort"] = "none"
        if tool_choice is not None:
            request["tool_choice"] = tool_choice

    selected_model = request["model"]
    pipeline_trace.annotate(
        model=selected_model,
        image_input=bool(images),
        image_count=len(images),
        requested_tool=(tool_choice or {}).get("function", {}).get("name")
        if isinstance(tool_choice, dict) else None,
        maximum_attempts=2,
    )
    if "reasoning_effort" in request:
        pipeline_trace.annotate(reasoning_effort=request["reasoning_effort"])
    api_client = client()
    if timeout_seconds is not None:
        api_client = api_client.with_options(timeout=timeout_seconds, max_retries=0)
        pipeline_trace.annotate(maximum_attempts=1)
    response = api_client.chat.completions.create(**request)
    usage = getattr(response, "usage", None)
    pipeline_trace.annotate(
        openai_request_id=getattr(response, "_request_id", None),
        response_id=getattr(response, "id", None),
        usage_tokens={
            "input": getattr(usage, "prompt_tokens", None),
            "output": getattr(usage, "completion_tokens", None),
            "total": getattr(usage, "total_tokens", None),
        } if usage else None,
    )
    message = response.choices[0].message

    if message.tool_calls:
        return {
            "tool_calls": [
                {
                    "id": call.id,
                    "name": call.function.name,
                    "arguments": json.loads(call.function.arguments),
                }
                for call in message.tool_calls
            ]
        }

    if not message.content:
        raise ValueError("model returned neither JSON nor a tool call")

    result = json.loads(message.content)
    if not isinstance(result, dict):
        raise ValueError("model response must be a JSON object")
    return result


def ask_with_web_search(
    prompt: str,
    *,
    image_b64: str | Sequence[str] | None = None,
    json_schema: dict[str, Any],
    schema_name: str,
    model: str | None = None,
    timeout_seconds: float | None = None,
    max_retries: int | None = None,
) -> tuple[dict[str, Any], tuple[str, ...]]:
    """Return structured JSON plus the URLs actually opened by web search.

    This uses the Responses API because hosted web search is not a Chat
    Completions function tool. Callers must still validate the returned JSON
    and may trust only URLs present in the second tuple.
    """
    images = _image_inputs(image_b64)
    content: list[dict[str, Any]] = [{"type": "input_text", "text": prompt}]
    for image in images:
        image_url = image
        if not image.startswith("data:image/"):
            image_url = f"data:image/jpeg;base64,{image}"
        content.append({
            "type": "input_image",
            "image_url": image_url,
            "detail": IMAGE_DETAIL,
        })

    api_client = client()
    if timeout_seconds is not None:
        api_client = api_client.with_options(timeout=timeout_seconds, max_retries=max_retries or 0)
    responses = getattr(api_client, "responses", None)
    if responses is None:
        raise RuntimeError(
            "installed openai package does not support Responses API; "
            "install requirements.txt"
        )

    selected_model = model or MODEL_VISION
    pipeline_trace.annotate(
        model=selected_model,
        image_input=bool(images),
        image_count=len(images),
        requested_tool="web_search",
        maximum_attempts=1 + (max_retries if max_retries is not None else 1),
    )
    response = responses.create(
        model=selected_model,
        input=[{"role": "user", "content": content}],
        tools=[{"type": "web_search", "search_context_size": "medium"}],
        tool_choice="required",
        max_tool_calls=3,
        include=["web_search_call.action.sources"],
        text={
            "format": {
                "type": "json_schema",
                "name": schema_name,
                "schema": json_schema,
                "strict": True,
            }
        },
        store=False,
        **({"max_output_tokens": 4096} if timeout_seconds is not None else {}),
    )
    usage = getattr(response, "usage", None)
    pipeline_trace.annotate(
        openai_request_id=getattr(response, "_request_id", None),
        response_id=getattr(response, "id", None),
        usage_tokens={
            "input": getattr(usage, "input_tokens", None),
            "output": getattr(usage, "output_tokens", None),
            "total": getattr(usage, "total_tokens", None),
        } if usage else None,
    )

    output_text = getattr(response, "output_text", None)
    if not output_text:
        raise ValueError("web-search response contained no structured output")
    result = json.loads(output_text)
    if not isinstance(result, dict):
        raise ValueError("web-search response must be a JSON object")

    payload = response.model_dump() if hasattr(response, "model_dump") else {}
    sources: list[str] = []
    for output in payload.get("output", []):
        if not isinstance(output, dict) or output.get("type") != "web_search_call":
            continue
        action = output.get("action")
        if not isinstance(action, dict):
            continue
        for source in action.get("sources") or []:
            url = source.get("url") if isinstance(source, dict) else None
            if isinstance(url, str) and url.startswith(("https://", "http://")):
                sources.append(url)
    return result, tuple(dict.fromkeys(sources))


def _image_inputs(value: str | Sequence[str] | None) -> list[str]:
    """Normalize the backward-compatible image argument and enforce our cap."""
    if value is None:
        return []
    images = [value] if isinstance(value, str) else list(value)
    if not images or any(not isinstance(image, str) or not image for image in images):
        raise ValueError("image inputs must be non-empty strings")
    if len(images) > MAX_IMAGE_INPUTS:
        raise ValueError(f"at most {MAX_IMAGE_INPUTS} images are allowed")
    return images


def call_tool(prompt: str, *, tools: list[dict], tool_name: str,
              model: str | None = None) -> dict[str, Any]:
    """Require one named model tool call and return its decoded arguments."""
    declared_names = {
        tool.get("function", tool).get("name")
        for tool in tools
    }
    if tool_name not in declared_names:
        raise ValueError(f"tool {tool_name!r} is not declared")

    result = ask(
        prompt,
        tools=tools,
        model=model,
        tool_choice={
            "type": "function",
            "function": {"name": tool_name},
        },
    )
    calls = result.get("tool_calls") if isinstance(result, dict) else None
    if not isinstance(calls, list) or len(calls) != 1:
        raise ValueError(f"model must call {tool_name!r} exactly once")

    call = calls[0]
    if call.get("name") != tool_name:
        raise ValueError(
            f"model called {call.get('name')!r}; expected {tool_name!r}"
        )
    arguments = call.get("arguments")
    if not isinstance(arguments, dict):
        raise ValueError("tool arguments must be a JSON object")
    return arguments
