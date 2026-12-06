# Environmental impact methodology

Vredi returns an environmental impact scenario after every completed scan. The
scenario describes the potential contribution of keeping a product or its
materials in circulation through selling, giving, or recycling. The same
source-backed scenario follows whichever circular action the user chooses. A
scan alone does not prove that an action took place, so the API always returns
`realized: false`.

## API contract

Every final `/api/scan`, `/api/answer`, or `/api/answer/photo` result includes:

```json
{
  "impact_kg": 63.4,
  "impact": {
    "version": "2026-09-21.2",
    "status": "estimated",
    "confidence": "low",
    "scenario": "circular_action",
    "outcome": "sell",
    "realized": false,
    "used_for_decision": false,
    "headline": {
      "metric_id": "potential_avoided_manufacturing_co2e",
      "value": 63.4,
      "unit": "kg CO2e"
    },
    "metrics": [],
    "resources": [],
    "assumptions": {},
    "caveats": {},
    "sources": []
  }
}
```

`impact_kg` is a compatibility shortcut for the web MVP. New clients should use
the structured `impact` object because it carries the sources, assumptions,
bilingual labels and unsupported-data states.

## What the report means

- `estimated` means at least one reviewed quantitative reference could be used.
- `confidence: "low"` is deliberate: the factor describes a representative
  category product, not the exact photographed object.
- `qualitative` means the circular action and relevant resources can be described,
  but their quantities cannot be defended from the scan data.
- `unavailable` means no defensible quantitative or qualitative scenario exists.
- `conditional_on_action: true` means the number applies only if the user actually
  completes a sell, give, or recycle action.
- `used_for_decision: false` prevents an impact estimate from changing whether the
  product is sold, donated, or recycled.

The `resources` list identifies wood, metals, plastics, glass, textiles, leather,
paper, rubber, battery materials or critical minerals when the model identified
them. If material is missing, the report may return typical category resources
with `basis: "category_typical"`. Quantities normally remain `not_measured`.
For a reviewed smartphone or laptop proxy, the report may instead return an
`estimated` quantity with `basis: "representative_product"`; this is still not a
measurement of the photographed item.

## Circular-action reference calculation

For sell, give, and recycle views:

```text
potential kg CO2e = representative manufacturing factor × condition multiplier
```

Condition multipliers are a transparent product heuristic: 1.0 for new or
like-new, 0.8 for used, 0.5 for worn and 0.1 for broken. Unknown conditions use
0.8. This is an upper-bound, order-of-magnitude scenario, not a product-level
life-cycle assessment. Selling and giving may extend product life; recycling may
return some material to production. Neither displacement nor recovery yield is
measured by the app.

| Vredi category | Eligible identified item | Representative reference | Factor |
|---|---|---|---:|
| `appliance` | Washing machine | 7 kg washing machine manufacturing | 341 kg CO2e |
| `electronics` | Smartphone | Smartphone construction | 79.3 kg CO2e |
| `computer` | Laptop/notebook | 14.6-inch laptop manufacturing | 182 kg CO2e |
| `monitor` | Computer monitor | 24-inch monitor manufacturing | 65.9 kg CO2e |
| `furniture` | Wooden table/desk | Wooden table manufacturing | 80.2 kg CO2e |
| `clothing`, `shoes` | Textile item | 1 kg EU textile-consumption footprint | 18.7 kg CO2e |

The product references come from [ADEME Impact CO2's washing machine](https://impactco2.fr/outils/electromenager/lavelinge),
[laptop](https://impactco2.fr/outils/numerique/ordinateurportable),
[monitor](https://impactco2.fr/outils/numerique/ecran),
[wooden table](https://impactco2.fr/outils/mobilier/tableenbois), and
[digital-device](https://impactco2.fr/outils/usagenumerique) data. ADEME cites its
Base Empreinte and relevant ADEME/ARCEP studies.

Broad categories vary substantially, so category alone is not enough to select a
number. A digital watch does not inherit the smartphone value merely because both
are electronics, and a coffee machine does not inherit the washing-machine value.
The identified `item_type` must match the reviewed reference. The API exposes
`reference_product`, `reference_value_kg_co2e` and `reference_match` so the
frontend can show exactly what the estimate is based on.

## Textiles: materials, water and land

The [European Environment Agency's 2025 textile briefing](https://www.eea.europa.eu/en/analysis/publications/circularity-of-the-eu-textiles-value-chain-in-numbers)
reports 2022 EU averages per person of 19 kg textiles consumed, 523 kg raw material
use, 355 kg CO2e, 12 m3 blue water and 323 m2 land. Vredi divides each pressure by
19 kg and uses a transparent 1 kg representative textile item. The same condition
multiplier is then applied.

These are upstream consumption-pressure scenarios. They are not measurements of
the photographed garment, and they are not displayed for non-textile categories.

## Electronics: representative materials and factory water

When the identified item type specifically matches a reviewed product, Vredi can
also show a low-confidence composition and factory-water scenario:

| Identified item | Representative inputs used |
|---|---|
| Smartphone | 0.051 kg listed metals, 0.0095 kg plastics, 176 L factory water |
| Laptop | 0.786 kg metals, 0.103 kg glass, 1,262 L factory water |
| 23.8-inch monitor | 880 L factory water; no material mass is inferred |

The smartphone material proxy comes from the European Commission JRC's
[material-efficiency assessment](https://publications.jrc.ec.europa.eu/repository/handle/JRC116106).
The laptop material proxy uses Apple's
[MacBook Environmental Report](https://www.apple.com/environment/reports/docs/MacBook-Environmental-Report.pdf).
Factory-water assumptions come from ADEME's
[equipment impact model](https://librairie.ademe.fr/ged/1193/poids_carbone-biens-equipement-201809-rapport.pdf?modal=false).

For every circular action, the representative quantity is multiplied by the same
condition multiplier. This makes the displayed potential consistent when a user
switches between Sell, Give, and Recycle; it does not claim that those routes have
identical real-world yields. The exact device composition, its mass, actual
displacement, recovery yield, and local process are unknown, so all values retain
`confidence: "low"`.

## Recycling

Recycling keeps materials in circulation. Vredi shows the same potential product
footprint on the Recycle view so the result does not disappear when the user
chooses that route, while the caveat states that actual benefit depends on local
material recovery and is not measured. The resource state is still
`sent_for_recovery`; the API never reports a measured recovered yield.

## Result-screen significance filter

The API retains all supported estimates for transparency and history. The result
screen shows at most two striking values: CO2 at or above 1 kg CO2e, water at or
above 10 litres, land at or above 1 m2, raw-material demand at or above 5 kg, or
individual material amounts at or above 0.5 kg. Tiny representative metal or
plastic fractions are therefore available in the evidence payload but do not
dominate the product result.

## Why energy and labour can be blank

CO2 is not interchangeable with energy. The API returns an energy field with
`status: "not_estimated"` until a reviewed product-specific energy coefficient,
mass and material composition are available.

Likewise, sector-level employment statistics cannot honestly be converted to
person-hours saved by one scan. Labour is returned explicitly as
`not_estimated`, rather than hiding the missing value or inventing a figure.

## Frontend wording rules

Use the supplied bilingual labels and keep the words **potential** and
**estimated** beside quantitative values. Never change:

- “potential avoided manufacturing emissions” to “CO2 saved”;
- a potential circular action into a completed action;
- an unmeasured resource into a kilogram amount, or a representative estimate
  into a measured amount;
- an unavailable energy or labour value into zero.

The implementation and source registry live in `tools/impact.py`. Contract tests
live in `tests/test_impact.py` and the API integration is checked in
`tests/test_pipeline.py`.
