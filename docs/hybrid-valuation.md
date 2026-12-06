# Hybrid valuation: market evidence first, explicit rough fallbacks

## Activate and try it

The new policy is enabled by default. These settings are documented in
`.env.example`; keep real keys only in your ignored `.env`:

```dotenv
VREDI_HYBRID_PRICING=true
VREDI_PRICE_WEB_SEARCH=true
COMPARABLES_MODE=live
```

Restart the API/Expo launcher after changing settings, and reload the app. Valid
eBay credentials are needed for the optional official eBay fallback. `cached`
still restricts marketplace retrieval to existing local JSON files; it does not
disable the separate pricing web search. For no web research, set
`VREDI_PRICE_WEB_SEARCH=false` too.

This feature adds paid requests during real scans. Automated implementation tests
use mocked model responses; they do not establish live model/account compatibility
or price accuracy. Use the [paired benchmark](pipeline-benchmark.md) to record
real-model results explicitly, and the [pipeline overview](pipeline.md) for the full flow.
The existing configured vision/text models are unchanged. An unsupported or
failed web-search request falls back visibly rather than silently switching models.

## Sequence

1. Identify the object and resolve required identity/function questions as before.
2. Keep the optional debug-only guess independent; it is not used by this policy.
3. Make a separate production AI estimate from known item facts, without prices,
   marketplace results or candidate source URLs.
4. Research a query such as `Apple iPhone 13 smartphone used price Macedonia`.
   Collect up to six references, never an unsupported search-summary average.
5. Retrieve local marketplace listings, then eBay when local retrieval is thin.
   Validate listing compatibility. If apparently sufficient local listings all
   fail validation, try eBay once if it was not already tried (live mode only).
6. Produce a market-first valuation, or a clearly labelled rough fallback.
7. Use the final range in the recommendation and display provenance in the UI.

## How the price is composed

- Accepted, usable local listings take precedence over foreign listings. Even a
  small local set anchors its own wider range instead of being overwhelmed by
  numerous foreign prices. Foreign listings anchor the price only if no usable
  local listings remain.
- The existing median, duplicate/staleness filtering, outlier handling and
  thin-market range rules remain. Condition adjustment is now **relative**:
  `listing price × target condition factor / listing condition factor`.
  Used versus used has factor 1, avoiding a second 30% discount. The inherited
  condition factors are heuristics, not empirically calibrated depreciation.
- Market bounds remain unchanged by AI. An AI-informed **suggested price** can
  move within those bounds. A twofold-or-greater disagreement keeps the market
  midpoint and lowers confidence; no average conceals the disagreement.
- Without marketplace evidence, eligible web references produce a broad range:
  at least 65–135% of their median, widened to cover their observed extremes.
  The blind estimate can select a suggestion within that band. A large blind/web
  disagreement keeps the research midpoint and adds a warning.
- Without eligible web references, the AI-only range is widened to at least
  50–150% of its midpoint. It is always low-confidence. If neither an estimate nor
  usable evidence exists, the system abstains.

These widths and disagreement limits are explicit **experimental safeguards**,
not measured confidence intervals or statistically justified weights. No permanent
market/AI percentage blend is used. No arbitrary charger/accessory discount is
invented: unknown differences remain uncertainty rather than fabricated arithmetic.
New/refurbished references are displayed as context but do not anchor used prices.

The identity gate still blocks unsupported exact-model pricing. Production AI
fallbacks additionally abstain for missing item type, low identity confidence or
missing condition. Known broken items still follow the recycling policy.

## Evidence and trust

Each retained web reference has a URL, retrieval timestamp, product/model, price,
original currency, conversion rate, condition, country, asking/completed-sale/
refurbished/new-retail classification, short price excerpt and compatibility reason.
Only URLs present in the hosted search tool's returned source list are retained.
Missing prices, fabricated URLs, malformed outputs and inconsistent price excerpts
are rejected. Deterministic accessory/model/condition checks protect eligibility;
the model's extraction still can be wrong.

**A tool-returned source URL is provenance, not independent price verification.**
Every web reference has `verified: false`. The UI explicitly says prices are not
independently verified. Source classification, quoted content, availability and
completed-sale claims are model-extracted, not an audited transaction record.
Web references never masquerade as collected marketplace comparables.

Listing and web text are untrusted data. The price suggestion cannot overwrite an
original listing price. No credentials, photos or raw prompts are added to the
result. `EUR_TO_DEN` is the existing configured conversion, not a live FX quote.

## Recommendation and frontend contract

`price` retains its existing fields and adds optional `valuation` metadata:

- `basis`: `local_market`, `foreign_market`, `web_estimate`, `ai_only`, `unavailable`.
- `confidence`: `medium` or `low` (heuristic labels, not probabilities).
- `suggested_den`: AI-refined suggestion bounded by the final range.
- `disagreement`, `research_disagreement`, `refinement`: why a suggestion was or
  was not adjusted.
- `references`, `market_range`, `research`: provenance and reproducible diagnostics.

Old mobile history without this metadata still loads. Both mobile and web show
the basis, confidence, indicative price and clickable references. Warnings stay
visible even on donation/recycling tabs, not only on the sell tab.

A rough range entirely above the existing sell threshold can recommend selling;
an entirely low range can still recommend donation when appropriate. If a rough
range crosses that threshold, the result is `unknown` rather than confidently
picking sell or donate. The user can still choose an action. Broken/disposable
item safeguards remain first. Optional listing-text generation failure no longer
discards a successful hybrid valuation.

## Limits, diagnostics and comparison

The production blind estimate uses one request with a 20-second SDK timeout and
no retry. Research uses one Responses request, up to three built-in tool calls,
six references, 4,096 output tokens and a 25-second SDK timeout without retries.
Other pipeline stages retain their existing timeouts; these are not a 45-second
end-to-end scan deadline.

With `VREDI_DEBUG_TRACE=true`, expand **Independent resale estimate**, **Research
resale references online**, **Validate comparable listings** and **Combine market
and independent valuation** in diagnostics. The mobile app also has Macedonian
labels for these stages. Failures show safe type/reason codes, not raw secrets.

Set `VREDI_HYBRID_PRICING=false` to restore market-only pricing and the original
condition arithmetic for a baseline. The benchmark records this policy as a
deliberate intervention; it still checks datasets, answers and evidence settings.
Its `--web off` blocks hosted research, so that measures the AI-only fallback,
not the full web-assisted policy. Live searches vary over time: a comparison
using live web evidence is observational, not a fully controlled experiment.

Run free automated checks:

```bash
OPENAI_API_KEY= .venv/bin/python -m pytest -q
cd mobile
npm run typecheck
npm run test:camera
cd ../web
npm run build
```

Passing these tests verifies safeguards and integration, not real-world price
accuracy. The fixture manifest is unchanged. Do not claim improved accuracy until
the saved baseline and candidate have been compared against human price labels.

Implementation follows the [official web-search guide](https://developers.openai.com/api/docs/guides/tools-web-search)
for source provenance and the [Responses API reference](https://developers.openai.com/api/reference/cli/resources/responses/methods/create)
for tool-call limits, checked using the OpenAI Docs skill.
