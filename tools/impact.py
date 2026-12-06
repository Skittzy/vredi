"""Transparent, source-backed environmental impact scenarios.

The scan result is a recommendation, not proof that an item changed hands. This
module therefore reports *potential* impact, keeps every assumption in the JSON,
and leaves unsupported quantities as ``not_estimated`` instead of inventing them.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from verify.types import Item, Outcome

METHOD_VERSION = "2026-09-21.2"


@dataclass(frozen=True)
class ReferenceFactor:
    kg_co2e: float
    reference_product: str
    source_id: str
    basis: str = "manufacturing"
    representative_mass_kg: float | None = None


@dataclass(frozen=True)
class ResourceProfile:
    """Reviewed representative-product inputs, never item measurements."""

    reference_product: str
    materials_kg: dict[str, float]
    factory_water_litres: float | None
    material_source_ids: tuple[str, ...]
    water_source_ids: tuple[str, ...]


# Manufacturing/construction figures for representative products, not full
# lifecycle footprints. Categories without a reviewed reference stay at zero.
REFERENCE_FACTORS: dict[str, ReferenceFactor] = {
    "appliance": ReferenceFactor(
        341.0, "7 kg washing machine", "ademe_washing_machine"
    ),
    "electronics": ReferenceFactor(
        79.3, "smartphone", "ademe_digital_devices", basis="construction"
    ),
    "computer": ReferenceFactor(
        182.0, "14.6-inch laptop", "ademe_laptop"
    ),
    "monitor": ReferenceFactor(
        65.9, "24-inch computer monitor", "ademe_monitor"
    ),
    "furniture": ReferenceFactor(
        80.2, "wooden table", "ademe_wooden_table"
    ),
    # EEA per-person footprint divided by kilograms consumed.
    "clothing": ReferenceFactor(
        355.0 / 19.0,
        "1 kg of EU textile consumption",
        "eea_textiles_2025",
        basis="supply-chain footprint",
        representative_mass_kg=1.0,
    ),
    "shoes": ReferenceFactor(
        355.0 / 19.0,
        "1 kg of EU textile consumption",
        "eea_textiles_2025",
        basis="supply-chain footprint",
        representative_mass_kg=1.0,
    ),
}

# Public compatibility constant for the existing helper and tests.
FACTORS: dict[str, float] = {
    category: round(REFERENCE_FACTORS.get(
        category, ReferenceFactor(0.0, "none", "none")
    ).kg_co2e, 1)
    for category in (
        "appliance", "electronics", "computer", "monitor", "furniture",
        "clothing", "shoes", "books", "toys", "houseware", "battery",
        "other",
    )
}

OUTCOME_ALIASES = {
    "sell": "sell", "sold": "sell",
    "give": "give", "given": "give",
    "recycle": "recycle", "recycled": "recycle",
    "unknown": "unknown",
}
OUTCOME_WEIGHT = {
    "sell": 1.0, "give": 1.0, "recycle": 1.0, "unknown": 0.0,
    # Legacy spellings remain accepted by impact().
    "sold": 1.0, "given": 1.0, "recycled": 1.0,
}
CONDITION_WEIGHT = {
    "new": 1.0,
    "like-new": 1.0,
    "used": 0.8,
    "worn": 0.5,
    "broken": 0.1,
}

SOURCES: dict[str, dict[str, Any]] = {
    "ademe_washing_machine": {
        "organization": "ADEME Impact CO2",
        "title": "Washing machine carbon footprint",
        "url": "https://impactco2.fr/outils/electromenager/lavelinge",
        "value_used": "341 kg CO2e manufacturing per representative unit",
    },
    "ademe_digital_devices": {
        "organization": "ADEME Impact CO2",
        "title": "Digital device carbon footprints",
        "url": "https://impactco2.fr/outils/usagenumerique",
        "value_used": "79.3 kg CO2e construction per representative smartphone",
    },
    "ademe_laptop": {
        "organization": "ADEME Impact CO2",
        "title": "Laptop carbon footprint",
        "url": "https://impactco2.fr/outils/numerique/ordinateurportable",
        "value_used": "182 kg CO2e manufacturing per representative unit",
    },
    "ademe_monitor": {
        "organization": "ADEME Impact CO2",
        "title": "Computer monitor carbon footprint",
        "url": "https://impactco2.fr/outils/numerique/ecran",
        "value_used": "65.9 kg CO2e manufacturing per representative unit",
    },
    "ademe_wooden_table": {
        "organization": "ADEME Impact CO2",
        "title": "Wooden table carbon footprint",
        "url": "https://impactco2.fr/outils/mobilier/tableenbois",
        "value_used": "80.2 kg CO2e manufacturing per representative unit",
    },
    "eea_textiles_2025": {
        "organization": "European Environment Agency",
        "title": "Circularity of the EU textiles value chain in numbers",
        "url": (
            "https://www.eea.europa.eu/en/analysis/publications/"
            "circularity-of-the-eu-textiles-value-chain-in-numbers"
        ),
        "value_used": (
            "2022 EU averages: 19 kg textiles, 355 kg CO2e, 523 kg raw "
            "materials, 12 m3 blue water and 323 m2 land per person"
        ),
    },
    "eu_jrc_smartphone_materials": {
        "organization": "European Commission Joint Research Centre",
        "title": "Guidance for Assessment of Material Efficiency: Application to Smartphones",
        "url": "https://publications.jrc.ec.europa.eu/repository/handle/JRC116106",
        "value_used": (
            "Representative smartphone bill of materials: about 51 g of listed "
            "metals and 9.5 g of plastics"
        ),
    },
    "ademe_equipment_inventory_2018": {
        "organization": "ADEME",
        "title": "Modélisation et évaluation des impacts environnementaux de produits de consommation",
        "url": (
            "https://librairie.ademe.fr/ged/1193/"
            "poids_carbone-biens-equipement-201809-rapport.pdf?modal=false"
        ),
        "value_used": (
            "Representative factory-water assumptions: 176 L per smartphone, "
            "1,262 L per laptop and 880 L per 23.8-inch monitor"
        ),
    },
    "apple_macbook_materials": {
        "organization": "Apple",
        "title": "MacBook Environmental Report",
        "url": "https://www.apple.com/environment/reports/docs/MacBook-Environmental-Report.pdf",
        "value_used": (
            "Representative product material use: 640 g aluminium, 146 g other "
            "metals and 103 g glass"
        ),
    },
}

RESOURCE_PROFILES: dict[str, ResourceProfile] = {
    "electronics": ResourceProfile(
        reference_product="representative smartphone",
        materials_kg={"metals": 0.051, "plastics": 0.0095},
        factory_water_litres=176.0,
        material_source_ids=("eu_jrc_smartphone_materials",),
        water_source_ids=("ademe_equipment_inventory_2018",),
    ),
    "computer": ResourceProfile(
        reference_product="representative MacBook/laptop proxy",
        materials_kg={"metals": 0.786, "glass": 0.103},
        factory_water_litres=1262.0,
        material_source_ids=("apple_macbook_materials",),
        water_source_ids=("ademe_equipment_inventory_2018",),
    ),
    "monitor": ResourceProfile(
        reference_product="representative 23.8-inch monitor",
        materials_kg={},
        factory_water_litres=880.0,
        material_source_ids=(),
        water_source_ids=("ademe_equipment_inventory_2018",),
    ),
}

RESOURCE_LABELS = {
    "wood": ("Дрво", "Wood"),
    "metals": ("Метали", "Metals"),
    "plastics": ("Пластика", "Plastics"),
    "glass": ("Стакло", "Glass"),
    "textiles": ("Текстил", "Textiles"),
    "leather": ("Кожа", "Leather"),
    "paper": ("Хартија", "Paper"),
    "rubber": ("Гума", "Rubber"),
    "battery_materials": ("Материјали од батерии", "Battery materials"),
    "critical_minerals": ("Критични минерали", "Critical minerals"),
}

RESOURCE_TERMS = {
    "wood": ("wood", "timber", "дрво"),
    "metals": (
        "metal", "steel", "aluminium", "aluminum", "copper", "iron",
        "метал", "челик", "алуминиум", "бакар", "железо",
    ),
    "plastics": ("plastic", "пластик"),
    "glass": ("glass", "стакло"),
    "textiles": (
        "textile", "fabric", "cotton", "wool", "polyester", "текстил",
        "ткаенина", "памук", "волна",
    ),
    "leather": ("leather", "кожа"),
    "paper": ("paper", "cardboard", "хартија", "картон"),
    "rubber": ("rubber", "гума"),
    "battery_materials": ("battery", "lithium", "батерија", "литиум"),
}

CATEGORY_RESOURCES = {
    "electronics": ("metals", "plastics", "glass", "critical_minerals"),
    "computer": ("metals", "plastics", "glass", "critical_minerals"),
    "monitor": ("metals", "plastics", "glass"),
    "appliance": ("metals", "plastics"),
    "furniture": ("wood",),
    "clothing": ("textiles",),
    "shoes": ("textiles", "rubber"),
    "books": ("paper",),
    "toys": ("plastics",),
    "houseware": ("plastics", "glass", "metals"),
    "battery": ("battery_materials", "critical_minerals"),
}

REFERENCE_TYPE_TERMS = {
    "appliance": (
        "washing machine", "clothes washer", "машина за перење",
    ),
    "electronics": (
        "smartphone", "smart phone", "mobile phone", "cell phone", "телефон",
        "смартфон",
    ),
    "computer": (
        "laptop", "notebook computer", "macbook", "chromebook", "лаптоп",
        "преносен компјутер",
    ),
    "monitor": ("computer monitor", "monitor", "монитор"),
    "furniture": ("wooden table", "table", "desk", "маса", "биро"),
}


def _normalise_outcome(outcome: str) -> str:
    return OUTCOME_ALIASES.get((outcome or "").strip().lower(), "unknown")


def _condition_weight(condition: Optional[str]) -> float:
    return CONDITION_WEIGHT.get((condition or "used").strip().lower(), 0.8)


def _reference_factor_for(item: Item) -> tuple[ReferenceFactor | None, str | None]:
    """Use a numeric reference only when it resembles the identified item."""
    if item.category in {"clothing", "shoes"}:
        return REFERENCE_FACTORS[item.category], "one_kg_textile_proxy"

    item_type = (item.item_type or "").strip().lower()
    if not item_type or not any(
        term in item_type for term in REFERENCE_TYPE_TERMS.get(item.category, ())
    ):
        return None, None

    if item.category == "furniture":
        material = (item.material or "").strip().lower()
        if not any(term in material for term in RESOURCE_TERMS["wood"]):
            return None, None

    return REFERENCE_FACTORS.get(item.category), "item_type"


def _resource_profile_for(item: Item) -> ResourceProfile | None:
    """Match composition/water proxies only to their reviewed product type."""
    item_type = (item.item_type or "").strip().lower()
    if not item_type or not any(
        term in item_type for term in REFERENCE_TYPE_TERMS.get(item.category, ())
    ):
        return None
    return RESOURCE_PROFILES.get(item.category)


def impact(category: str, outcome: str, condition: Optional[str] = None) -> float:
    """Return the legacy scalar potential avoided-manufacturing estimate."""
    factor = FACTORS.get(category, FACTORS["other"])
    weight = OUTCOME_WEIGHT.get(_normalise_outcome(outcome), 0.0)
    return round(factor * weight * _condition_weight(condition), 2)


def _metric(
    metric_id: str,
    *,
    status: str,
    unit: str,
    label_mk: str,
    label_en: str,
    explanation_mk: str,
    explanation_en: str,
    value: float | int | None = None,
    source_ids: list[str] | None = None,
    conditional_on_action: bool = True,
) -> dict[str, Any]:
    return {
        "id": metric_id,
        "status": status,
        "value": value,
        "unit": unit,
        "label_mk": label_mk,
        "label_en": label_en,
        "explanation_mk": explanation_mk,
        "explanation_en": explanation_en,
        "source_ids": source_ids or [],
        "conditional_on_action": conditional_on_action,
    }


def _resources_for(
    item: Item,
    outcome: str,
    profile: ResourceProfile | None = None,
) -> list[dict[str, Any]]:
    material = (item.material or "").strip().lower()
    resource_ids = [
        resource_id
        for resource_id, terms in RESOURCE_TERMS.items()
        if any(term in material for term in terms)
    ]
    basis = "identified_material"
    if not resource_ids:
        resource_ids = list(CATEGORY_RESOURCES.get(item.category, ()))
        basis = "category_typical"

    if outcome in {"sell", "give"}:
        state = "kept_in_use"
    elif outcome == "recycle":
        state = "sent_for_recovery"
    else:
        state = "identified_only"

    return [
        {
            "id": resource_id,
            "label_mk": RESOURCE_LABELS[resource_id][0],
            "label_en": RESOURCE_LABELS[resource_id][1],
            "status": state,
            "quantity": profile.materials_kg.get(resource_id) if profile else None,
            "unit": "kg" if profile and resource_id in profile.materials_kg else None,
            "quantity_status": (
                "estimated" if profile and resource_id in profile.materials_kg
                else "not_measured"
            ),
            "basis": (
                "representative_product"
                if profile and resource_id in profile.materials_kg else basis
            ),
        }
        for resource_id in dict.fromkeys(resource_ids)
    ]


def _textile_metrics(condition_weight: float) -> list[dict[str, Any]]:
    # Intensity = EEA per-person pressure / 19 kg per-person consumption.
    values = {
        "raw_material_demand": round((523.0 / 19.0) * condition_weight, 1),
        "blue_water_demand": round((12_000.0 / 19.0) * condition_weight),
        "land_use": round((323.0 / 19.0) * condition_weight, 1),
    }
    common = {"status": "estimated", "source_ids": ["eea_textiles_2025"]}
    return [
        _metric(
            "potential_raw_material_demand_avoided",
            unit="kg raw material input",
            label_mk="Потенцијално избегната побарувачка за суровини",
            label_en="Potential raw-material demand avoided",
            explanation_mk=(
                "Проценка за репрезентативен текстилен предмет од 1 kg. "
                "Избраната циркуларна постапка придонесува кон овој потенцијал."
            ),
            explanation_en=(
                "Estimate for a representative 1 kg textile item. The chosen "
                "circular action contributes toward this potential."
            ),
            value=values["raw_material_demand"],
            **common,
        ),
        _metric(
            "potential_blue_water_demand_avoided",
            unit="litres",
            label_mk="Потенцијално избегната побарувачка за вода",
            label_en="Potential blue-water demand avoided",
            explanation_mk=(
                "Сценарио за површинска и подземна вода за репрезентативен "
                "текстилен предмет од 1 kg."
            ),
            explanation_en=(
                "Surface- and groundwater scenario for a representative "
                "1 kg textile item."
            ),
            value=values["blue_water_demand"],
            **common,
        ),
        _metric(
            "potential_land_use_avoided",
            unit="m2",
            label_mk="Потенцијално избегнато користење земјиште",
            label_en="Potential land use avoided",
            explanation_mk="Сценарио за репрезентативен текстилен предмет од 1 kg.",
            explanation_en="Scenario for a representative 1 kg textile item.",
            value=values["land_use"],
            **common,
        ),
    ]


def _representative_resource_metrics(
    profile: ResourceProfile,
    *,
    condition_weight: float,
) -> list[dict[str, Any]]:
    metrics: list[dict[str, Any]] = []
    for resource_id, kilograms in profile.materials_kg.items():
        value = kilograms * condition_weight
        label_mk, label_en = RESOURCE_LABELS[resource_id]
        metric = _metric(
            f"potential_{resource_id}_input_avoided",
            status="estimated",
            unit="kg",
            label_mk=f"Потенцијално заштедени {label_mk.lower()}",
            label_en=f"Potential {label_en.lower()} saved",
            explanation_mk=(
                f"Ниско-сигурносна проценка според {profile.reference_product}; "
                "составот на скенираниот предмет не е измерен. Продажбата, "
                "подарувањето или рециклирањето придонесуваат различно."
            ),
            explanation_en=(
                f"Low-confidence proxy from a {profile.reference_product}; the "
                "scanned item's composition was not measured. Selling, giving, "
                "and recycling contribute in different ways."
            ),
            value=round(value, 3),
            source_ids=list(profile.material_source_ids),
        )
        metric["confidence"] = "low"
        metric["calculation"] = "representative_mass_x_condition_multiplier"
        metrics.append(metric)

    if profile.factory_water_litres is not None:
        water = _metric(
            "potential_factory_water_demand_avoided",
            status="estimated",
            unit="litres",
            label_mk="Потенцијално избегната фабричка побарувачка за вода",
            label_en="Potential factory-water demand avoided",
            explanation_mk=(
                f"Ниско-сигурносно сценарио според {profile.reference_product}, "
                "за потенцијалот од задржување на производот или материјалите "
                "во циркулација."
            ),
            explanation_en=(
                f"Low-confidence scenario from a {profile.reference_product}, "
                "representing the potential of keeping the product or its "
                "materials in circulation."
            ),
            value=round(profile.factory_water_litres * condition_weight),
            source_ids=list(profile.water_source_ids),
        )
        water["confidence"] = "low"
        water["calculation"] = "representative_factory_water_x_condition_multiplier"
        metrics.append(water)
    return metrics


def estimate_impact(item: Item, outcome: Outcome | str) -> dict[str, Any]:
    """Build the stable impact payload returned after a completed pipeline."""
    routed_outcome = _normalise_outcome(outcome)
    has_circular_path = item.category != "unknown"
    factor, factor_match = _reference_factor_for(item)
    resource_profile = _resource_profile_for(item)
    resources = _resources_for(item, routed_outcome, resource_profile)
    condition_multiplier = _condition_weight(item.condition)
    carbon = round(factor.kg_co2e * condition_multiplier, 1) if factor else 0.0
    metrics: list[dict[str, Any]] = []
    recycling = routed_outcome == "recycle"

    metrics.append(
        _metric(
            "items_routed_circularly",
            status=(
                "conditional_count" if routed_outcome != "unknown"
                else "not_estimated"
            ),
            value=1 if routed_outcome != "unknown" else None,
            unit="item",
            label_mk=(
                "Предмети насочени кон обновување материјали"
                if recycling else "Предмети со можност за нов живот"
            ),
            label_en=(
                "Items directed to material recovery"
                if recycling else "Items with a chance for another life"
            ),
            explanation_mk=(
                "Се брои само ако корисникот ја заврши избраната циркуларна постапка."
            ),
            explanation_en=(
                "Counted only if the user completes the chosen circular action."
            ),
        )
    )

    carbon_metric = _metric(
        "potential_avoided_manufacturing_co2e",
        status="estimated" if has_circular_path and factor else "not_estimated",
        value=carbon if has_circular_path and factor else None,
        unit="kg CO2e",
        label_mk="Потенцијално избегнати емисии од производство",
        label_en="Potential manufacturing emissions avoided",
        explanation_mk=(
            "Потенцијално сценарио за производниот отпечаток што може да се "
            "избегне со задржување на производот или материјалите во циркулација."
        ),
        explanation_en=(
            "Potential production-footprint scenario from keeping the product "
            "or its materials in circulation."
        ),
        source_ids=[factor.source_id] if has_circular_path and factor else [],
    )
    carbon_metric["confidence"] = "low" if carbon_metric["value"] is not None else None
    carbon_metric["calculation"] = (
        "reference_factor_x_condition_multiplier"
        if carbon_metric["value"] is not None else None
    )
    metrics.append(carbon_metric)

    if has_circular_path and item.category in {"clothing", "shoes"}:
        metrics.extend(_textile_metrics(condition_multiplier))
    if has_circular_path and resource_profile:
        metrics.extend(_representative_resource_metrics(
            resource_profile,
            condition_weight=condition_multiplier,
        ))

    metrics.extend(
        [
            _metric(
                "energy",
                status="not_estimated",
                value=None,
                unit="kWh",
                label_mk="Енергија",
                label_en="Energy",
                explanation_mk=(
                    "Потребни се тежина, состав и проверен фактор за конкретниот "
                    "производ. CO2 не се претвора во енергија."
                ),
                explanation_en=(
                    "Item mass, composition and a reviewed product-specific factor "
                    "are required. CO2 is not converted into energy."
                ),
            ),
            _metric(
                "labour",
                status="not_estimated",
                value=None,
                unit="person-hours",
                label_mk="Човечки труд",
                label_en="Labour",
                explanation_mk=(
                    "Нема проверен фактор по предмет. Секторски број на работни "
                    "места не може чесно да се припише на едно скенирање."
                ),
                explanation_en=(
                    "No reviewed per-item factor exists. Sector-wide jobs cannot "
                    "honestly be assigned to one scan."
                ),
            ),
        ]
    )

    quantified = [
        metric for metric in metrics
        if metric["status"] == "estimated" and metric["value"] is not None
    ]
    if carbon_metric["value"] is not None:
        headline = {
            "metric_id": carbon_metric["id"],
            "value": carbon_metric["value"],
            "unit": carbon_metric["unit"],
            "label_mk": carbon_metric["label_mk"],
            "label_en": carbon_metric["label_en"],
        }
        status = "estimated"
    elif quantified:
        primary = quantified[0]
        headline = {
            "metric_id": primary["id"],
            "value": primary["value"],
            "unit": primary["unit"],
            "label_mk": primary["label_mk"],
            "label_en": primary["label_en"],
        }
        status = "estimated"
    elif routed_outcome != "unknown" or resources:
        headline = {
            "metric_id": "items_routed_circularly",
            "value": 1,
            "unit": "item",
            "label_mk": (
                "1 предмет насочен кон обновување материјали"
                if recycling else "1 предмет со можност за нов живот"
            ),
            "label_en": (
                "1 item directed to material recovery"
                if recycling else "1 item with a chance for another life"
            ),
        }
        status = "qualitative"
    else:
        headline = None
        status = "unavailable"

    source_ids = {
        source_id
        for metric in metrics
        for source_id in metric["source_ids"]
    }
    ordered_source_ids: list[str] = []
    if factor and factor.source_id in source_ids:
        ordered_source_ids.append(factor.source_id)
    ordered_source_ids.extend(sorted(source_ids - set(ordered_source_ids)))
    assumptions = {
        "recommended_action_completed": False,
        "circular_action_completed": False,
        "new_purchase_displaced": False,
        "condition_multiplier": condition_multiplier if has_circular_path else 0.0,
        "reference_product": factor.reference_product if factor else None,
        "reference_value_kg_co2e": factor.kg_co2e if factor else None,
        "reference_match": factor_match if factor else None,
        "item_mass_measured": False,
        "material_composition_measured": False,
        "resource_reference_product": (
            resource_profile.reference_product if resource_profile else None
        ),
    }

    return {
        "version": METHOD_VERSION,
        "status": status,
        "confidence": "low" if status == "estimated" else None,
        "scenario": "circular_action",
        "outcome": routed_outcome,
        "realized": False,
        "used_for_decision": False,
        "headline": headline,
        "metrics": metrics,
        "resources": resources,
        "assumptions": assumptions,
        "caveats": {
            "mk": (
                "Ова е потенцијално сценарио, не измерена заштеда. Влијанието "
                "се остварува само ако продажбата, подарувањето или рециклирањето "
                "навистина се спроведе; реалниот ефект зависи од повторната "
                "употреба и стапката на обновување материјали."
            ),
            "en": (
                "This is a potential scenario, not a measured saving. Impact is "
                "realized only when selling, giving or recycling is completed; "
                "the actual benefit depends on reuse and material recovery."
            ),
        },
        "sources": [
            SOURCES[source_id] | {"id": source_id}
            for source_id in ordered_source_ids
        ],
        "methodology_path": "docs/impact-method.md",
    }


def factors_are_stubs() -> bool:
    return all(value == 0.0 for value in FACTORS.values())
