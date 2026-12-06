# From photograph to next life

Implementation guide, updated 22 September 2026. This describes the current
hybrid policy, not a promise of recognition or resale accuracy.

![Vredi hybrid pipeline](pipeline-hybrid.png)

The image is a simplified overview. Skipping valuation can still lead to donation
or recycling, not only unknown. Answers resume the pipeline with updated facts.
The ordered rules below are authoritative.

## 1. Establish the object and the facts

`POST /api/scan` validates the upload. A user-selected crop accompanies the full
image. Ambiguous scenes ask which object the user means before identity research
or valuation. Recognition extracts category, item type, make/model, material,
condition, identity confidence, resale plausibility and unknowns.

Price-sensitive objects must pass the identity gate: a Casio brand is not a
confirmed A158W model. Web/market identity candidates require user confirmation.
At most two focused questions and three uploaded photographs are supported:

- Visible evidence, such as a model label or damage: request a detail photo.
- Non-visible facts, such as charging or functionality: request text.
- Text uses `/api/answer`; detail photographs use `/api/answer/photo`.
- Unresolved required identity and no-resale items skip valuation.

Example: whole watch → model-label close-up → “Does it work correctly?”

## 2. Keep the two AI estimates separate

The optional **debug-only guess** uses known item facts before pricing-market
evidence. It is an evaluation aid and never feeds the recommendation.

With hybrid pricing enabled, a separate **production independent estimate** also
uses known facts before research or marketplace results. It abstains when item
type/condition is missing or identity confidence is low. Pricing research then
searches for item/model/condition resale context, including Macedonia.

The production estimate allows one 20-second request without retries. Pricing
research allows one 25-second request without retries, at most three hosted tool
calls and six retained references. These are stage limits, not an end-to-end SLA.

References retain source URL, retrieval time, product/model, price/currency,
condition, country, sale type and extraction rationale. URLs must occur in the
search tool's source list. Prices and sale claims are still model extractions:
**`verified: false`**, not independently audited records. New/retail and refurbished
references provide context rather than used-resale anchors.

## 3. Retrieve and validate marketplace evidence

The model invokes `search_comparables`; the server validates its arguments.
Live mode tries Pazar3/Reklama5 and optional eBay.de when local retrieval is thin.
Cached mode reads saved marketplace evidence. If no usable listings survive
review, live mode may try eBay once if it was not already attempted.

Review uses deterministic conflict checks and a bounded AI batch of up to twelve
listings. It checks product versus accessory, model/variant, bundles and working
versus parts-only condition. A protective case cannot price a phone, but can be
evidence when the target itself is a case.

Reviewer output must reference original IDs. Accepted listings retain original
prices and source fields. Missing information remains uncertain; review failure
never upgrades unchecked listings to accepted evidence. Diagnostics show counts
and reasons. Listing text is untrusted input.

## 4. Compose a transparent price

Priority: **local market → foreign market → web estimate → AI-only → unavailable**.
Even a thin usable local set anchors its own broader range; foreign listings do
not overwhelm it simply by being more numerous.

The model invokes `estimate_price`; deterministic code calculates the market band.
Duplicate/stale filtering, outlier handling and median arithmetic remain. Hybrid
condition adjustment is relative to the source condition, avoiding an extra used
discount when both items are already used.

- Market evidence: AI can select a suggestion inside the market band, not move
  its bounds. A twofold disagreement retains the market midpoint and warns.
- No usable marketplace evidence: eligible web references anchor a broad range,
  at least 65–135% of their median, widened to observed extremes.
- No eligible references: a production AI-only estimate is widened to at least
  50–150% of its midpoint, explicitly low-confidence.
- No usable estimate: return unknown price, not zero.

There is no fixed market/AI weighted average. Range widths, condition factors and
confidence labels are experimental heuristics, not measured confidence intervals.
See [the valuation method](hybrid-valuation.md) for exact limits and metadata.

## 5. Apply ordered recommendation rules

`agents/decide.py::outcome_for` evaluates these in order:

1. Broken condition, battery category or recognised disposable container → **recycle**.
2. Web/AI rough range with `low < 1500 <= high` MKD → **unknown**.
3. Numeric price with upper bound at least 1,500 MKD → **sell**.
4. Donation candidate exists and condition is new, like-new, used or worn → **give**.
5. Otherwise → **unknown**.

Earlier identity/resale gates can prevent a numeric price. Missing listings alone
do not mean an item is waste. A reusable item can be donated without a price when
a suitable directory candidate exists. Rough ranges crossing the threshold
deliberately avoid a confident sell/donate recommendation.

## 6. Return an actionable, honest result

Routing selects configured destinations and preserves verification metadata.
Phone verification is reported by the team for the directory; public map markers
are separate and do not prove acceptance of the scanned object. Selling text is
an AI-generated draft, not a published advertisement. Hybrid listing-generation
failure preserves the valuation and adds a notice.

The result contains item facts, outcome, price range and basis/confidence,
references, warnings, destinations/options, optional listing, potential impact and
the optional separate debug guess. Clients show rough-price notices, including
on donation/recycling results. Completed mobile scans save to local History.

Environmental impact is a sourced, conditional scenario, not proof of a handover,
avoided purchase or measured CO₂/resource saving. Unsupported metrics are not
invented to make a result more impressive.

## Diagnostics, testing and limitations

`VREDI_DEBUG_TRACE=true` enables the live inspector. It shows timing, known facts,
tool activity, evidence decisions and sanitised errors, not private model reasoning.
Minimise it to answer questions, then reopen it. Disable it in normal deployment.
Never publish credentials or unreviewed scan traces.

Use the [phone checklist](recognition-testing-plan.md) and [benchmark](pipeline-benchmark.md).
Noninteractive runs stop cases at unanswered questions; they do not manufacture
answers or bypass identity. Category/route labels support dataset agreement,
**not price accuracy**. Live evidence changes between runs, making comparisons
observational. Mocked automated tests do not require paid evaluations.

This is a development prototype. In-memory pending sessions, model mistakes,
limited marketplace coverage and uncalibrated price heuristics remain limitations.

## Diagram provenance

`pipeline-hybrid.png` was created with the built-in image-generation tool and
visually checked against this flow. It is documentation, not a screenshot or test
result.
