"""Deterministic resale exclusions for obvious single-use packaging."""

from __future__ import annotations

from verify.types import Item

_DISPOSABLE_TYPE_TERMS = (
    "beverage can", "drink can", "soda can", "aluminum can", "aluminium can",
    "tin can", "food can", "pet bottle", "plastic bottle", "disposable bottle",
    "single-use bottle", "лименка", "конзерва", "пластично шише",
    "пет шише", "еднократно шише",
)
_GENERIC_BOTTLE_TERMS = (
    "water bottle", "drink bottle", "bottle", "шише за вода", "шише",
)
_DISPOSABLE_MATERIAL_TERMS = (
    "plastic", "pet", "glass", "aluminium", "aluminum", "tin", "steel",
    "пластик", "стакло", "алуминиум", "лимен",
)


def is_disposable_container(item: Item) -> bool:
    """Recognize packaging that should go directly to reuse/recycling routes.

    Named reusable products are deliberately excluded: a known insulated bottle
    can have a resale market, while an unbranded PET bottle or drinks can cannot.
    """
    item_type = (item.item_type or "").casefold()
    if any(term in item_type for term in _DISPOSABLE_TYPE_TERMS):
        return True
    material = (item.material or "").casefold()
    return (
        not item.make
        and not item.model
        and any(term in item_type for term in _GENERIC_BOTTLE_TERMS)
        and any(term in material for term in _DISPOSABLE_MATERIAL_TERMS)
    )
