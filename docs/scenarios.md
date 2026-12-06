# Vredi scenario guide

Reviewed against source at `292891e`, 22 September 2026. This guide describes
expected implementation behavior, not a completed real-phone test report.
It covers meaningful product and failure branches; arbitrary photographs cannot
be exhaustively enumerated. Recognition can be wrong, so an object name alone
never guarantees the final outcome.

## Read this first

- **Expected:** follows the current code, subject to the stated facts/configuration.
- **Automated coverage:** linked tests exercise rules or mocked responses; their
  existence does not prove that a real model recognises the example photograph.
- **Observed:** requires a dated run, tested commit, actual photo/answers and result.
  No live observations are asserted by this guide. Record them in the run log below.
- Example price bands below are synthetic rule demonstrations, not valuations.
- Results are `sell`, `give`, `recycle`, or `unknown`. Recognition/service errors
  are separate from a completed result whose recommendation is `unknown`.

## The shared journey

Camera or library → select the intended object → AI identifies visible facts →
resolve important identity/function uncertainty → retrieve/review valuation
evidence → apply recommendation rules → show next steps and potential impact →
save completed result and photo to local History.

When identity is insufficient for pricing, eligible items receive an additional
web identity search. Manufacturer pages, manuals, retailers and reviews can
support candidate identities; candidates do not automatically become confirmed
make/model. The user can confirm, provide a label photo, type facts or decline.
A separate web search researches price after identity gates permit valuation.

Ambiguous scenes ask which object is intended before identity research/pricing.
That selection does not consume the two focused item follow-ups. At most three
uploaded photos are retained; the selected crop is not an extra upload.
Visible facts may request a photo; working state requires a text/choice answer.

Sources: [pipeline](pipeline.md), [identification](../agents/identify.py),
[identity gate](../verify/identity_gate.py), [API flow](../api/main.py).

## What decides sell, give, recycle or unknown?

Rules run in this order, after earlier gates may have suppressed pricing:

1. Broken item, battery category or recognised disposable container → **recycle**.
2. Rough web/AI band with `low < 1500 <= high` MKD → **unknown**.
3. Numeric price with upper bound at least 1,500 MKD → **sell**.
4. New/like-new/used/worn item with a configured donation category match → **give**.
5. Otherwise → **unknown**.

Missing marketplace listings alone never imply waste. A reusable item can be
recommended for donation without a price. A donation category match does not
confirm a recipient currently wants this exact object. Broken-item recycling is
the current policy; the app has no repairability assessment or repair-first route.

Sources: [decision rules](../agents/decide.py), [routing](../agents/route.py),
[decision tests](../tests/test_decide.py), [hybrid tests](../tests/test_hybrid_valuation.py).

## Watch: a complete worked journey

**W01 — Working watch with sufficient evidence.** Photograph the watch. A visible
Casio logo alone does not establish its exact model. When needed, identity research
suggests sourced candidates and the app asks for confirmation or a model-label
photo. A further question may ask whether it works. Once identity is sufficient,
relevant listings are reviewed and valuation runs. If the usable price band meets
rule 3 without triggering rule 2, the result is **sell**, with price basis,
references where available, and a draft listing. Nothing is published automatically.

**W02 — Watch model remains unknown.** Answer “I don't know” or exhaust the
follow-up budget without establishing identity. Pricing stays blocked; the app
must not invent a model or repeat identity questions indefinitely. A reusable
watch with a donation match can receive **give**; otherwise **unknown** (or
**recycle** if broken). It is not automatically sold because it looks valuable.

**W03 — Watch is broken.** Once the known condition is `broken`, the recommendation
is **recycle**, even if a hypothetical resale band is high. This is a documented
policy limitation: a repairable watch may still have value, but repair is not assessed.

**W04 — Watch has uncertain resale value.** A synthetic AI-only band of
1,000–2,000 MKD crosses the threshold and returns **unknown**. A supported market
band with those same endpoints can return **sell** under the current rule. Price
basis matters, not just the displayed number.

Evidence: [watch identity tests](../tests/test_identity_gate.py) include
`test_casio_flow_uses_whole_and_label_photos_then_a_text_answer` and unresolved
identity cases; [hybrid tests](../tests/test_hybrid_valuation.py) cover threshold
uncertainty. These are not claims of a successful physical-watch demonstration.

## Object scenarios

All rows describe expected implementation branches, not observed test results.

| ID | Photograph and relevant facts | Expected path / outcome | Important boundary |
|---|---|---|---|
| O01 | Single-use PET/plastic drinks bottle | Recognised disposable container → skip resale pricing → **recycle**; packaging map filter can identify plastic collection points. | Must recognise the item/material; no guaranteed acceptance at every marker. |
| O02 | Unbranded glass drinks bottle, recognised as packaging | Disposable-container rule → **recycle**; glass packaging map filter. | A glass table is not a glass bottle. |
| O03 | Drinks can / food can | Disposable-container rule → **recycle**, no Sell route. | Packaging map groups cans under its plastic/cans filter. |
| O04 | Branded reusable/insulated bottle | Not automatically excluded merely for being a bottle; identity, condition and valuation determine **sell/give/unknown**, or **recycle** if broken. | Broad or incorrect model classification can still misroute it. |
| O05 | AA batteries | Battery category → pricing skipped → **recycle**, battery/e-waste guidance. | Battery fixture photo is still missing; do not claim real-photo coverage. |
| O06 | Working laptop / phone / camera | Confirm exact identity and necessary function facts; value meeting rules → **sell**; low/no price with reusable condition and donation match → **give**. | Low identity confidence blocks pricing; a photo does not prove functionality. |
| O07 | Broken laptop or household appliance | **Recycle** by condition; configured electronic-waste contacts. | Contact the destination about current acceptance; no booked collection. |
| O08 | Coffee machine / vacuum, model label not visible | Identity photo/text question before valuation; working-state answer may follow. | Two-question limit still applies; “brand visible” does not establish exact model. |
| O09 | Generic usable chair / table / mattress | Generic furniture need not have a model number. Supported high value → **sell**; lower/no price and donation match → **give**. | A chair's colour does not establish its composition or value. |
| O10 | Broken plastic chair / glass table | **Recycle** recommendation from condition, but no packaging-bin match based only on material. | An exact disposal destination may be unavailable; do not claim any bin accepts it. |
| O11 | Usable T-shirt / jeans / shoes | Identity-sensitive categories may ask make/model; unresolved identity prevents pricing, but reusable condition plus donation match can still give **give**. | Current identity policy can over-question generic clothing; do not invent a model. |
| O12 | Book / toy / small houseware | Apply condition, valuation and donation-match rules; no blanket “always donate” rule. | Branded/uncertain houseware can require exact identity. |
| O13 | Treadmill / bicycle wheel categorised as `other` | Outcome depends on value and condition; reusable unpriced items can be **unknown**. | Current donation directory has no `other` acceptance match; fixture “give” is not guaranteed. |
| O14 | Paper envelope / cardboard packaging | Recognition/resale facts and general rules apply; paper packaging can map to PAPER. | Unlike bottles/cans, envelopes are not an explicit automatic-recycle term in the backend. A fixture expectation is not implementation proof. |
| O15 | Public bin / someone else's property | No implemented ownership gate. Classification may proceed through normal rules. | Do not infer permission to sell/recycle public property. Treat this as a limitation, not a success scenario. |
| O16 | Blank wall / no identifiable object | `no_object` error; invite a clearer photo, no completed History entry. | A refusal differs from a completed `unknown` recommendation. |
| O17 | Several objects in one photo | User selection/crop or subject question before identity/pricing. | Still-unclear subject returns `subject_unclear`; no arbitrary mixed-object valuation. |

Sources: [resale exclusions](../verify/resale.py), [mobile waste routing](../mobile/src/waste-routing.ts),
[directory](../directory/destinations.json), [pipeline tests](../tests/test_pipeline.py),
[subject-selection tests](../tests/test_subject_selection.py),
[waste-routing tests](../mobile/tests/waste-routing.test.mjs).

## Valuation scenarios

| ID | Evidence situation | Expected behavior |
|---|---|---|
| V01 | Usable local and foreign listings | Local evidence anchors the market band; foreign volume does not override it. |
| V02 | Only usable foreign listings | Foreign-market valuation, labelled accordingly; not claimed as a local sale price. |
| V03 | Phone case returned for a phone, wrong model, bundle or parts-only mismatch | Compatibility review excludes unsuitable evidence. Missing review output does not upgrade unchecked listings. |
| V04 | AI suggestion substantially disagrees with marketplace band | Retain market band; twofold disagreement keeps midpoint and adds warning. |
| V05 | No usable marketplace listings, eligible web references | Broad web-supported rough estimate, explicitly labelled; threshold uncertainty still applies. |
| V06 | No usable market/web references, eligible independent AI estimate | Broad AI-only low-confidence range; no fabricated listing links. |
| V07 | No usable estimate or identity gate fails | Unknown price, not zero. Recommendation can still be give/recycle if rules support it. |
| V08 | Optional identity web search fails | Visual identification survives; user question/photo path remains available. |
| V09 | Listing-draft generation fails with hybrid valuation metadata | Preserve valuation with `listing_unavailable` notice; user can write their own listing. |
| V10 | Cached marketplace mode | Uses saved comparables; recognition still needs the model service. Cached does not mean offline scanning. |

Sources: [valuation method](hybrid-valuation.md), [comparable review](comparable-validation.md),
[hybrid tests](../tests/test_hybrid_valuation.py), [comparable tests](../tests/test_comparable_review.py).
Hybrid fallbacks assume `VREDI_HYBRID_PRICING=true`; disabling it changes the policy.

## Recovery, History, map and impact scenarios

| ID | Situation | Expected behavior / manual check |
|---|---|---|
| R01 | Model service unavailable, rate-limited or malformed response | Safe public error (`model_unavailable`, `rate_limited`, `processing_failed` as appropriate); no invented result. Verify phone retry. |
| R02 | Invalid/oversized upload | Reject invalid request/image; uploads over 10 MiB return `too_large`. |
| R03 | Follow-up expires, is reused, or server restarts | Pending in-memory state is unavailable; `question_expired` asks for a new scan. TTL is ten minutes. |
| R04 | Photo sent for text-only question or text for photo-only question | `text_required` / `photo_required`; enforce three-photo cap. |
| R05 | Camera permission denied / picker cancelled / analysis cancelled | Verify existing recovery UI, library path and stale-request cancellation on actual device; do not mark as phone-tested from code inspection. |
| R06 | Completed result | Save photo/result locally; reopen without rerunning AI. Failed/unfinished scans do not become completed entries. |
| R07 | Local saving fails / one history record is unreadable | Offer save retry; healthy records should remain accessible. Storage tests use a fake adapter, not phone disk failure. |
| R08 | Mark sold/given/recycled, then reopen | Status-specific summary; historical estimate is not the actual sale price. Reset to pending restores full result. |
| R09 | Delete a saved record / reopen app | Confirm deletion; remove Vredi copy, preserve original gallery image and other records. Check persistence after restart. |
| R10 | Change language | UI switches MK/EN and sends `X-Vredi-Lang` with every scan and answer, so backend questions, notices, errors and listing drafts follow the selected language. `VREDI_LANG` is the fallback only when the header is absent. Verify the whole journey, not just navigation labels. |
| R11 | Location denied / no compatible collection point | Verify map fallback and absence of false nearest/acceptance claims. Source-listed materials do not equal verified item acceptance. |
| R12 | Item has supported impact reference | Show conditional representative estimates and sources, not measured savings. Labour/energy remain unestimated. |
| R13 | Item lacks quantitative impact reference, e.g. an unsupported chair type | Qualitative materials may appear; omit unsupported quantities instead of inventing CO₂ or weight. |
| R14 | Mark a circular action completed | Home sums available estimated metrics from completed records; pending/deleted entries excluded. Same scenario currently follows any circular action. |
| R15 | Scan the same item twice | Separate History IDs can count twice if both marked completed; no physical-object deduplication. |
| R16 | Reopen old result after prices/model change | Shows saved result, not a fresh valuation; older entries may lack impact data. |

Sources: [public errors](../api/errors.py), [error tests](../tests/test_errors.py),
[history tests](../mobile/tests/history.test.mjs), [impact tests](../mobile/tests/impact-summary.test.mjs),
[impact methodology](impact-method.md).

## Existing real-photo set: what it proves and what it does not

The [manifest](../tests/fixtures/basement/manifest.csv) labels 22 cases; 21 photographs
are present. Its expected outcomes are provisional team labels, not observed model
outputs or independently verified truth. Do not rewrite labels merely to match code.

| Fixture(s) | Current expected label(s) | Scenario to inspect |
|---|---|---|
| 01 coffee roaster; 13 vacuum | sell | O08: exact identity/function still required. |
| 02 ashtray; 17 notebook; 19 kitchen knife | give | O12: condition and directory suitability. |
| 03 T-shirt; 09 wallet; 20 jeans | give | O11: generic-clothing identity limitation. |
| 04 envelope | recycle | O14: not a guaranteed automatic-recycle branch. |
| 05 mattress | sell | O09: evidence, not “new” alone, determines price. |
| 06 blue chair; 10 upholstered chair | give | O09/R13: no unsupported material/CO₂ claim. |
| 07 blank wall | unknown | O16: expected refusal, not invented object. |
| 08 SSD; 18 camera; 21 speaker | sell | O06: precise identity, reviewed comparisons. |
| 11 public bin | recycle | O15: ownership/appropriateness label needs human review. |
| 12 treadmill; 16 bicycle wheel | give | O13: `other` lacks donation match; label may disagree with policy. |
| 14 watch | sell | W01–W04: conditional on identity, condition and evidence. |
| 15 kitchen scale | sell | O12: display off is not proof of working/broken state. |
| 22 batteries (photo missing) | recycle | O05: code coverage does not fill the photo gap. |

There is no committed bottle fixture in this manifest. Add real disposable and
reusable bottle photos if demonstrating that distinction. Freeze reviewed labels
before paired evaluation; keep failure and unanswered cases in the report.
See [benchmark instructions](pipeline-benchmark.md).

## Recording an actual scenario run

For each selected case, record: scenario ID, date, commit, device/OS, network,
photo/fixture, truthful answers, model and market/web settings, actual outcome,
price basis (if any), elapsed time, History result, evidence link and any issue/fix.
Keep personal photos/answers out of public reports without permission.


Start with W01/W02, O01/O04/O05/O09/O16/O17, V03/V07, R01/R06/R09/R10.
For a live presentation choose objects already tested on the submitted build;
use a clearly labelled recording if connectivity fails. See [demo notes](demo-notes.md).
