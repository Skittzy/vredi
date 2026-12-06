# Comparable-listing validation

This document describes the evidence-review layer. The current [hybrid valuation
policy](hybrid-valuation.md) additionally supports labelled web/AI fallbacks when
no marketplace evidence survives. These are not accepted marketplace comparables.

## Where it runs

After listing retrieval and before market-based pricing, for both scans and
follow-up answers. The independent debug price still runs before marketplace
retrieval and does not receive these listings or the review.

1. Give each retrieved listing a request-local ID, such as `listing-0001`.
2. Reject obvious accessory, model, capacity, bundle and condition conflicts.
3. Leave missing essential information uncertain; do not manufacture a match.
4. Review up to 12 remaining candidates in one batch using the existing text
   model. Titles and each text field are limited to 500 characters. Over-limit
   candidates are excluded, not truncated into apparently acceptable evidence.
5. Validate the complete response against exactly the supplied IDs and allowed
   decision/reason codes. Duplicate, missing or invented IDs invalidate the batch.
6. Send only accepted **original listing objects** to the existing pricing agent.

Examples: a case *for* an iPhone is not an iPhone; an iPhone *with* an ordinary
case can still qualify. A case can qualify when the scanned target is itself a
case. Broken/parts-only units cannot price an ordinary working device. Different
known storage capacities cannot be substituted. Missing model/condition metadata
is uncertainty rather than evidence of equivalence.

The model receives target facts plus listing IDs, titles and conditions. It gets
no listing prices or URLs, no browsing capability, and cannot supply replacement
prices, specifications or source claims. Listing text is explicitly untrusted.
Fixed reason codes generate the diagnostic explanations. Accepted means
**compatible according to supplied metadata**, not verified authenticity, seller
honesty, availability, completed sale or an independently verified market value.

## Failure and uncertainty

A failed model request or invalid response makes the whole pending batch
uncertain. Deterministic rejections remain rejected. The scan continues; unchecked
listings never become pricing evidence. If nothing is accepted, the market price
is unknown and the existing donation/recycling/recommendation rules still run.
Bilingual notices explain uncertain exclusions and when retrieved listings were
all unsuitable. A partial accepted batch can still reach the existing price gate;
that gate retains its own minimum-evidence and price-range rules.

Local collectors preserve missing condition as an empty string, map explicit
schema.org condition values at the source boundary, and no longer automatically
label every listing “used.” Cached/live rows and eBay results also retain missing
condition as unknown. Existing cache values are not rewritten or retroactively
verified. This conservative rule can reduce price coverage until better source
metadata is available.

The review adds one batch model call where useful, using the existing SDK timeout
and at most one retry. It is not an open-ended agent loop and does not change the
configured model. Listings outside the batch remain uncertain.

## See the diagnostics

Restart the API after updating the code. With the existing `VREDI_DEBUG_TRACE=true`
setting, open **Дијагностика** during a scan and expand **Validate comparable
listings** (`comparable_review`). It appears between search and pricing.

- `accepted`, `rejected`, `uncertain`: counts over all retrieved rows.
- `review_failed`: whether the AI batch failed or returned invalid output.
- `decisions`: original listing ID, title and URL, decision, concise reason and
  whether it came from deterministic checks or the model.
- `decisions_omitted`: decisions beyond the first 20, to bound trace size.

The same fields appear in saved evaluation traces. No client redesign is needed:
the existing inspector displays new stages and their details automatically.

## Verification and limits

`tests/test_comparable_review.py` covers matched devices, legitimate accessories,
device-versus-case confusion, variants, bundles, conditions, missing data, bounded
batches, malicious listing text, malformed/foreign IDs, original-data preservation,
and usable API results after review failure. API integration tests ensure only
accepted evidence reaches market pricing. Review itself does not rewrite prices;
hybrid mode separately applies relative-condition arithmetic as documented above.
All model calls in these tests are mocked.

Run free regression checks from the repository root:

```bash
OPENAI_API_KEY= .venv/bin/python -m pytest -q
```

No paid evaluation is part of these tests. Passing tests demonstrates contract and
failure-handling behavior, **not measured improvement in real-model accuracy**.
The reviewer can still misjudge compatibility; compare saved baseline/candidate
evaluations separately before making an accuracy claim. The manifest, model,
pricing formula, independent debug estimate and recommendation policy are unchanged.
