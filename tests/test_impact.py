"""Impact reports stay sourced, conditional and safe for unknown input."""

import pytest

from tools.impact import FACTORS, estimate_impact, factors_are_stubs, impact
from verify.categories import CATEGORIES
from verify.types import Item


def test_factors_are_populated_after_sources_were_documented():
    assert factors_are_stubs() is False
    assert FACTORS["appliance"] > 0


def test_legacy_scalar_exposes_the_same_potential_for_each_circular_action():
    assert impact("appliance", "recycled") == impact("appliance", "sold")
    assert impact("appliance", "given") == impact("appliance", "sold")


def test_unknown_category_does_not_crash_or_invent_a_number():
    assert impact("something-we-never-saw", "sold") == 0.0


def test_condition_discount_is_applied():
    assert impact("computer", "sold", "worn") < impact("computer", "sold", "like-new")


def test_every_category_has_an_entry():
    for category in CATEGORIES:
        assert category in FACTORS


def metric(report, metric_id):
    return next(value for value in report["metrics"] if value["id"] == metric_id)


def test_reuse_report_exposes_a_conditional_sourced_carbon_scenario():
    report = estimate_impact(
        Item(
            category="computer",
            item_type="laptop",
            material="aluminium and plastic",
            condition="used",
        ),
        "sell",
    )

    carbon = metric(report, "potential_avoided_manufacturing_co2e")
    assert report["scenario"] == "circular_action"
    assert report["realized"] is False
    assert report["used_for_decision"] is False
    assert carbon["value"] == pytest.approx(145.6)
    assert carbon["confidence"] == "low"
    assert carbon["conditional_on_action"] is True
    assert report["assumptions"]["reference_product"] == "14.6-inch laptop"
    assert report["confidence"] == "low"
    assert report["sources"][0]["organization"] == "ADEME Impact CO2"
    assert {resource["id"] for resource in report["resources"]} == {
        "metals", "plastics",
    }


def test_broad_category_does_not_borrow_an_unrelated_product_footprint():
    report = estimate_impact(
        Item(
            category="electronics",
            item_type="digital wristwatch",
            material="metal and glass",
            condition="used",
        ),
        "sell",
    )

    assert report["status"] == "qualitative"
    assert metric(report, "potential_avoided_manufacturing_co2e")["value"] is None
    assert report["assumptions"]["reference_product"] is None


def test_matching_smartphone_can_use_the_reviewed_electronics_reference():
    report = estimate_impact(
        Item(category="electronics", item_type="smartphone", condition="used"),
        "sell",
    )

    assert metric(report, "potential_avoided_manufacturing_co2e")["value"] == 63.4
    assert report["assumptions"]["reference_match"] == "item_type"


def test_smartphone_reuse_estimates_material_and_factory_water_proxies():
    report = estimate_impact(
        Item(category="electronics", item_type="smartphone", condition="used"),
        "sell",
    )

    assert metric(report, "potential_metals_input_avoided")["value"] == 0.041
    assert metric(report, "potential_plastics_input_avoided")["value"] == 0.008
    assert metric(report, "potential_factory_water_demand_avoided")["value"] == 141
    assert report["assumptions"]["material_composition_measured"] is False
    assert {source["id"] for source in report["sources"]} >= {
        "eu_jrc_smartphone_materials",
        "ademe_equipment_inventory_2018",
    }


def test_laptop_reuse_estimates_metal_glass_and_water_proxies():
    report = estimate_impact(
        Item(category="computer", item_type="laptop", condition="like-new"),
        "give",
    )

    assert metric(report, "potential_metals_input_avoided")["value"] == 0.786
    assert metric(report, "potential_glass_input_avoided")["value"] == 0.103
    assert metric(report, "potential_factory_water_demand_avoided")["value"] == 1262


def test_smartphone_recycling_exposes_the_same_contribution_metrics():
    item = Item(category="electronics", item_type="smartphone", condition="used")
    reports = [estimate_impact(item, action) for action in ("sell", "give", "recycle")]

    for report in reports:
        assert metric(report, "potential_avoided_manufacturing_co2e")["value"] == 63.4
        assert metric(report, "potential_metals_input_avoided")["value"] == 0.041
        assert metric(report, "potential_plastics_input_avoided")["value"] == 0.008
        assert metric(report, "potential_factory_water_demand_avoided")["value"] == 141


def test_textile_report_adds_material_water_and_land_metrics():
    report = estimate_impact(
        Item(category="clothing", item_type="jacket", condition="like-new"),
        "give",
    )

    assert metric(report, "potential_raw_material_demand_avoided")["value"] == 27.5
    assert metric(report, "potential_blue_water_demand_avoided")["value"] == 632
    assert metric(report, "potential_land_use_avoided")["value"] == 17.0
    assert {source["id"] for source in report["sources"]} == {
        "eea_textiles_2025"
    }


def test_recycling_reports_the_action_neutral_circular_scenario():
    report = estimate_impact(
        Item(
            category="electronics",
            item_type="smartphone",
            material="glass, metal and plastic",
            condition="broken",
        ),
        "recycle",
    )

    assert report["status"] == "estimated"
    assert report["headline"]["metric_id"] == "potential_avoided_manufacturing_co2e"
    assert metric(report, "potential_avoided_manufacturing_co2e")["value"] == 7.9
    assert all(
        resource["status"] == "sent_for_recovery"
        for resource in report["resources"]
    )


def test_energy_and_labour_stay_unestimated_without_defensible_inputs():
    report = estimate_impact(
        Item(category="furniture", material="wood", condition="used"),
        "give",
    )

    assert metric(report, "energy")["status"] == "not_estimated"
    assert metric(report, "energy")["value"] is None
    assert metric(report, "labour")["status"] == "not_estimated"
    assert metric(report, "labour")["value"] is None


def test_unknown_outcome_returns_no_success_headline():
    report = estimate_impact(Item(category="other"), "unknown")

    assert report["status"] == "unavailable"
    assert report["headline"] is None
