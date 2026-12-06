"""Recognition and routing must speak one category language."""

from verify.categories import CATEGORIES, MODEL_CATEGORIES, UNKNOWN_CATEGORY


def test_canonical_categories_match_the_product_taxonomy():
    assert CATEGORIES == (
        "electronics", "computer", "monitor", "appliance", "furniture",
        "clothing", "shoes", "books", "toys", "houseware", "battery",
        "other",
    )


def test_unknown_is_a_model_sentinel_not_a_routable_category():
    assert UNKNOWN_CATEGORY == "unknown"
    assert MODEL_CATEGORIES == (*CATEGORIES, "unknown")
