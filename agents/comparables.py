"""
agent 2 — what are other people asking for one of these?

the model invokes the search tool with a focused query. the returned listings
still come only from the real cached/live marketplace collector.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
from dataclasses import asdict
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator

from agents import llm
from observability import pipeline_trace
from tools.schemas import ALL
from tools.search_comparables import search_comparables
from verify.types import CandidateSuggestion, Comparable, Condition, Item

SEARCH_PROMPT = """
Call search_comparables exactly once for item_data.
Use the exact category and condition supplied. Build a concise query that always
keeps the make and model when known. Add the item type only when it improves
search recall. Do not invent identifying details.
"""


class SearchArguments(BaseModel):
    """Arguments accepted from the model before marketplace search runs."""

    model_config = ConfigDict(extra="forbid", strict=True)

    query: str
    category: str
    condition: Condition | None = None
    max_age_days: int = Field(default=180, ge=1, le=180)

    @field_validator("query", "category")
    @classmethod
    def text_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("tool text arguments must not be blank")
        return value


def _compact(value: str) -> str:
    return "".join(character for character in value.casefold() if character.isalnum())


def find(item: Item) -> list[Comparable]:
    condition = item.condition
    query_hint = " ".join(
        part for part in (item.make, item.model, item.item_type) if part
    )
    prompt = (
        SEARCH_PROMPT
        + "\nitem_data:\n"
        + json.dumps(
            {
                **asdict(item),
                "query_hint": query_hint,
                "max_age_days": 180,
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    raw_arguments = llm.call_tool(
        prompt,
        tools=ALL,
        tool_name="search_comparables",
    )
    # Optional schema fields inherit trusted context when the model omits them.
    raw_arguments = {"condition": condition, **raw_arguments}
    arguments = SearchArguments.model_validate(raw_arguments)
    if arguments.category != item.category:
        raise ValueError("search tool changed the identified category")
    if arguments.condition != condition:
        raise ValueError("search tool changed the known item condition")
    compact_query = _compact(arguments.query)
    for identity in (item.make, item.model):
        if identity and _compact(identity) not in compact_query:
            raise ValueError("search tool dropped a known make or model")

    pipeline_trace.annotate(
        search_query=arguments.query,
        search_category=arguments.category,
        search_condition=arguments.condition,
        maximum_age_days=arguments.max_age_days,
    )

    return search_comparables(
        query=arguments.query,
        category=arguments.category,
        condition=arguments.condition,
        max_age_days=arguments.max_age_days,
    )


def candidate_suggestions(item: Item) -> tuple[CandidateSuggestion, ...]:
    """Validate visual identity candidates against real marketplace titles.

    A matching listing makes a candidate useful enough to offer to the user;
    it never turns the candidate into confirmed identity automatically.
    """
    condition = item.condition
    candidates = item.identity_candidates[:3]

    def supported(candidate):
        label = f"{candidate.make} {candidate.model}".strip()
        # Hosted web-search candidates already carry independently returned
        # source URLs. Visual-only candidates still require marketplace-title
        # corroboration before the UI may offer them.
        rows = [] if candidate.source_urls else search_comparables(
            query=label,
            category=item.category,
            condition=condition,
            max_age_days=180,
        )
        if not rows and not candidate.source_urls:
            return None
        web_sources = tuple(
            urlsplit(url).netloc.removeprefix("www.")
            for url in candidate.source_urls
        )
        sources = tuple(dict.fromkeys((
            *web_sources,
            *(row.source for row in rows),
        )))
        return CandidateSuggestion(
            label=label,
            value=label,
            visual_evidence=candidate.visual_evidence,
            evidence_count=len(rows) + len(candidate.source_urls),
            sources=sources,
        )

    if not candidates:
        return ()
    # Live marketplace fallbacks can each take several seconds. Candidate
    # checks are independent, so keep the question responsive by running the
    # bounded set concurrently while preserving the model's candidate order.
    with ThreadPoolExecutor(max_workers=len(candidates)) as executor:
        checked = executor.map(supported, candidates)
        return tuple(value for value in checked if value is not None)
