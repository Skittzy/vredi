"""Deterministic identity requirements that protect marketplace pricing."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Literal

from .types import Item

MAX_QUESTIONS = 2
IdentityField = Literal["item_type", "make", "model"]

# Exact identity materially changes the resale value in these categories.
IDENTITY_SENSITIVE_CATEGORIES = frozenset({
    "electronics", "computer", "monitor", "appliance", "clothing", "shoes",
})


@dataclass(frozen=True)
class IdentityQuestion:
    """One focused request for the fact that currently blocks pricing."""

    text: str
    target_field: IdentityField
    source_unknown: str | None = None
    allows_photo: bool = True


def requires_exact_identity(item: Item) -> bool:
    """Return whether broad visual identity would make pricing misleading."""
    if not item.resale_plausible:
        return False
    if item.category in IDENTITY_SENSITIVE_CATEGORIES:
        return True
    if item.category == "houseware":
        # Generic houseware does not always have a meaningful model. Branded or
        # uncertain houseware is treated as potentially valuable and gated.
        return bool(item.make or item.model) or item.identity_confidence != "high"
    return False


def pricing_identity_issue(item: Item) -> str | None:
    """Explain the first identity fact that must be resolved before pricing."""
    if not requires_exact_identity(item):
        return None
    if not item.item_type:
        return "item_type"
    if not item.make:
        return "make"
    if not item.model:
        return "model"
    if item.identity_confidence != "high":
        return "identity_confidence"
    return None


def ready_for_pricing(item: Item) -> bool:
    return pricing_identity_issue(item) is None


def question_for_identity(item: Item, lang: str = "mk") -> IdentityQuestion | None:
    """Build a bilingual identity question before any market search is allowed."""
    if item.identity_declined:
        return None
    issue = pricing_identity_issue(item)
    if issue is None:
        return None

    if issue == "item_type":
        text = (
            "Кој точно предмет е ова? Напиши го типот или фотографирај ја ознаката."
            if lang == "mk" else
            "What exact type of item is this? Type it or photograph its label."
        )
        field: IdentityField = "item_type"
    elif issue == "make":
        text = (
            "Кои се точната марка и модел? Напиши ги или фотографирај ја ознаката."
            if lang == "mk" else
            "What are the exact make and model? Type them or photograph the label."
        )
        field = "make"
    else:
        make = f" {item.make}" if item.make else ""
        text = (
            f"Кој е точниот модел на{make}? Напиши го или фотографирај ја ознаката на предметот."
            if lang == "mk" else
            f"What exact{make} model is this? Type it or photograph the label on the item."
        )
        field = "model"

    return IdentityQuestion(
        text=text,
        target_field=field,
        source_unknown=matching_unknown(item, field),
    )


def confidence_after_answer(item: Item) -> Item:
    """Promote user-confirmed complete identity without inventing missing fields."""
    if not requires_exact_identity(item):
        return item
    if item.item_type and item.make and item.model:
        return replace(item, identity_confidence="high")
    if item.item_type and (item.make or item.model):
        return replace(item, identity_confidence="medium")
    return replace(item, identity_confidence="low")


def calibrated_confidence(item: Item) -> Item:
    """Prevent an optimistic model confidence from bypassing missing identity."""
    if not requires_exact_identity(item):
        return item
    if not item.item_type or not item.make or not item.model:
        return replace(item, identity_confidence="low")
    return item


def matching_unknown(item: Item, field: IdentityField) -> str | None:
    terms = {
        "item_type": ("type", "kind", "тип", "предмет"),
        "make": ("make", "brand", "manufacturer", "марка", "бренд", "производител"),
        "model": ("model", "reference", "serial", "модел", "референт", "сериск"),
    }[field]
    return next(
        (unknown for unknown in item.unknowns if any(term in unknown.casefold() for term in terms)),
        None,
    )
