"""Route decisions use independent price, reuse, and waste evidence."""

from agents.decide import outcome_for
from verify.types import Item, PriceVerdict


def verdict(kind="unknown", low=None, high=None):
    return PriceVerdict(
        kind=kind,
        low_den=low,
        high_den=high,
        reason="test evidence",
    )


def test_no_price_can_still_lead_to_donation():
    item = Item(category="shoes", condition="used", resale_plausible=True)
    assert outcome_for(
        item, verdict(), donation_available=True,
    ) == "give"


def test_no_resale_market_does_not_make_a_usable_item_waste():
    item = Item(category="clothing", condition="used", resale_plausible=False)
    assert outcome_for(
        item, verdict(), donation_available=True,
    ) == "give"


def test_broken_items_are_recycled_without_a_price():
    item = Item(category="electronics", condition="broken")
    assert outcome_for(
        item, verdict(), donation_available=True,
    ) == "recycle"


def test_batteries_are_always_routed_to_recycling():
    item = Item(category="battery", condition="used", resale_plausible=False)
    assert outcome_for(item, verdict()) == "recycle"


def test_disposable_packaging_is_recycled_even_when_it_looks_usable():
    item = Item(
        category="houseware",
        item_type="plastic water bottle",
        material="PET plastic",
        condition="used",
        resale_plausible=False,
    )
    assert outcome_for(item, verdict(), donation_available=True) == "recycle"


def test_supported_high_price_wins_for_a_usable_item():
    item = Item(category="electronics", condition="used")
    assert outcome_for(
        item,
        verdict("point", 2500, 3500),
        donation_available=True,
    ) == "sell"


def test_low_price_prefers_donation_when_an_acceptance_match_exists():
    item = Item(category="books", condition="used")
    assert outcome_for(
        item,
        verdict("point", 200, 400),
        donation_available=True,
    ) == "give"


def test_unknown_usability_or_no_donation_match_refuses_to_guess():
    assert outcome_for(
        Item(category="electronics", condition=None),
        verdict(),
        donation_available=True,
    ) == "unknown"
    assert outcome_for(
        Item(category="other", condition="used"),
        verdict(),
        donation_available=False,
    ) == "unknown"
