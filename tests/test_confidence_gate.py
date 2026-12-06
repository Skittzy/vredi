"""
the gate is the thing that separates this from every other ai value scanner,
so it is the thing with the most tests.
"""
import pytest

from verify.confidence_gate import (MAX_COMP_AGE_DAYS, needs_question,
                                    price_verdict, skip_pricing, usable)
from verify.types import Comparable, Item


def comp(price, days=10, title="Delonghi Magnifica"):
    return Comparable(title=title, price_den=price,
                      url=f"https://example.mk/{price}-{days}-{title}",
                      posted_days_ago=days)


def test_no_comparables_means_no_number():
    v = price_verdict([])
    assert v.kind == "unknown"
    assert v.low_den is None and v.high_den is None
    assert not v.has_number
    assert "not guessing" in v.reason


def test_one_comparable_gives_a_wide_range_not_a_price():
    v = price_verdict([comp(6000)])
    assert v.kind == "range"
    assert v.high_den > v.low_den * 2
    assert "only 1 comparable" in v.reason


def test_enough_tight_comparables_gives_a_point():
    v = price_verdict([comp(6000), comp(6200), comp(5800), comp(6100)])
    assert v.kind == "point"
    assert v.low_den < v.high_den
    assert len(v.comparables) == 4


def test_market_disagreement_widens_instead_of_averaging():
    # a sofa: 2,000 to 40,000. averaging these would be a lie.
    v = price_verdict([comp(2000), comp(9000), comp(40000), comp(15000)])
    assert v.kind == "range"
    assert "range from" in v.reason


def test_stale_listings_are_dropped():
    old = comp(6000, days=MAX_COMP_AGE_DAYS + 1)
    assert usable([old]) == []
    assert price_verdict([old]).kind == "unknown"


def test_zero_and_negative_prices_are_dropped():
    assert usable([comp(0), comp(-5)]) == []


def test_token_price_is_dropped():
    assert usable([comp(1)]) == []
    assert price_verdict([comp(1)]).kind == "unknown"


def test_duplicate_reposts_count_once():
    original = comp(6000)
    duplicate_url = Comparable(title="Different copy", price_den=6000,
                               url=original.url + "?ref=home", posted_days_ago=5)
    duplicate_content = Comparable(title=original.title.upper(), price_den=6000,
                                   url="https://example.mk/another", posted_days_ago=5)
    assert usable([original, duplicate_url, duplicate_content]) == [original]


def test_single_extreme_outlier_is_trimmed_when_market_is_deep_enough():
    comps = [comp(5800), comp(6000), comp(6100), comp(6200), comp(999999)]
    verdict = price_verdict(comps)
    assert verdict.kind == "point"
    assert len(verdict.comparables) == 4


def test_condition_moves_the_estimate_down():
    comps = [comp(6000), comp(6200), comp(5800)]
    like_new = price_verdict(comps, "like-new")
    worn = price_verdict(comps, "worn")
    assert worn.high_den < like_new.high_den


def test_broken_is_worth_almost_nothing():
    v = price_verdict([comp(6000), comp(6200), comp(5800)], "broken")
    assert v.high_den < 1500


def test_price_is_never_negative():
    v = price_verdict([comp(100)], "broken")
    assert v.low_den >= 0


def test_a_powered_item_still_asks_about_functionality_with_a_confident_price():
    item = Item(category="appliance", unknowns=["whether the motor runs"])
    v = price_verdict([comp(6000), comp(6200), comp(5800)])
    assert v.kind == "point"
    assert needs_question(item, v) == "whether the motor runs"


def test_a_confident_verdict_asks_no_question_for_a_non_powered_item():
    item = Item(category="furniture", unknowns=["the exact shade of blue"])
    v = price_verdict([comp(6000), comp(6200), comp(5800)])
    assert v.kind == "point"
    assert needs_question(item, v) is None


def test_a_wide_range_with_a_known_unknown_asks_exactly_one():
    item = Item(category="furniture",
                unknowns=["whether the frame is solid wood or chipboard",
                          "whether the cushions are foam or feather"])
    v = price_verdict([comp(2000), comp(40000), comp(9000), comp(15000)])
    q = needs_question(item, v)
    assert q == "whether the frame is solid wood or chipboard"


def test_a_chair_model_is_not_asked_when_it_cannot_change_the_result():
    item = Item(
        category="furniture",
        item_type="dining chair",
        unknowns=["the exact chair make and model"],
    )

    assert needs_question(item, price_verdict([])) is None


def test_nothing_unknown_means_no_question():
    item = Item(category="appliance", unknowns=[])
    assert needs_question(item, price_verdict([])) is None


def test_batteries_skip_pricing_entirely():
    assert skip_pricing(Item(category="battery", resale_plausible=False)) is True
    assert skip_pricing(Item(category="appliance", resale_plausible=True)) is False
