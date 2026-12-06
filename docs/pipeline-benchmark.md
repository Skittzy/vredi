# Before-and-after pipeline benchmark

## Purpose

Use the team's existing photo labels to measure the current pipeline before changing
it, then run the same test against the final candidate. No iPhone or separately
running server is needed: the runner sends requests through the real FastAPI app
in a local test client. Model calls are real and billable only with `--allow-paid`.
Regular pytest tests use fake model responses and do not measure real-model accuracy.

## Quick start

Run these commands from the repository root with `uv` installed, as in the README.
`uv` supplies Python 3.12 and the pinned requirements; no existing `.venv` is required.
First-time dependency installation may require network access.

### 1. Free preflight

```bash
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline run --name baseline
```

This checks the manifest and reports available/missing photos. It does not call
OpenAI or create a benchmark score. The current set has 21 photos and a missing
battery photo; the manifest contains 22 labels. No relabelling is required to start.

### 2. Save the baseline BEFORE editing the pipeline

```bash
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline run --name baseline --allow-paid --interactive
```

The runner loads `.env` without printing or copying it. It records the configured
vision/text models, image detail, language, debug-price setting and pricing settings.
Keep this terminal open. Do not edit code, cached listings or fixtures during a run.
Answer promptly: the app's pending questions expire after ten minutes. An expired
question is recorded as an error rather than silently restarting or changing inputs.

- Type truthful answers when a question appears. Do not infer facts from a desired label.
- Press Enter to leave a question unanswered. The item is recorded as `waiting`.
- For a requested detail image, enter `/photo relative/path.jpeg`; the image must
  already exist inside `tests/fixtures/basement/` (subfolders are allowed).
- A real answer of “I don't know” can be submitted as text when the API allows text.
- Without `--interactive`, the runner stops each item at any question without a saved answer.
- `--limit 2` runs only the first two manifest entries for a quick smoke test; use
  a different run name, and do not compare that partial selection with the full set.
- Ctrl+C saves completed cases as an interrupted run. Start a new run name to rerun;
  interrupted runs cannot be used for a final comparison.

Calls use API credits and each image can require multiple requests. There is no
fixed euro cost or hard currency budget in the runner. Use the provider's spending
controls. There is no parallel request fan-out and each case allows at most four
follow-up submissions. The existing SDK timeout/retry policy still applies.

### 3. Open the result

Open `eval-results/baseline/report.html` in your browser. The HTML works offline.

Each run saves:

- `report.html`: scores, status counts, per-image results and expandable traces.
- `results.json`: machine-readable results, metadata, scoring version and documentation.
- `answers.json`: the actual answers, keyed by photo and exact question text.
- `manifest.json`: original labels and photo hashes.
- `snapshot/`: allowlisted pipeline source, cached evidence and destination data.

Run directories are never reused or overwritten. Choose `baseline-2` if rerunning.
Outputs are ignored by Git and can contain personal item details and answers.
Do not publish raw results without reviewing them. Photos are hashed, not copied;
keep the original fixtures and any detail photos unchanged. Credentials are not
snapshotted. Obvious OpenAI keys/Bearer strings are redacted from reports.

### 4. Change the pipeline, then run the candidate

```bash
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline run --name candidate --allow-paid --answers eval-results/baseline/answers.json
```

An exact matching question receives its saved answer. A different question receives
NO automatic answer: this deliberately avoids answering “Which model?” with “Yes”.
The case remains waiting and the question is shown in the report.

If changed questions need new answers, create a shared answer bank containing the
truthful answers to BOTH versions' questions. Rerun both code versions using that
same bank and fresh run names. Do not let the candidate see extra facts that the
baseline was denied. Do not use an AI to invent the user's answers.

### 5. Compare

```bash
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline compare eval-results/baseline/results.json eval-results/candidate/results.json --output eval-results/comparison.json
```

Open `eval-results/comparison.html`. It shows before/after percentages, percentage-point
changes, improved cases, regressions and remaining failures. The JSON is also saved.
The comparison refuses changed labels, images, answer banks/detail photos, cached
evidence, directory, test settings, case selections or scoring versions, and refuses
unfinished runs. A deliberate model or pipeline-code change is allowed and recorded.

## What the scores mean

All denominators include every attempted photo, including failed and unanswered cases.
Missing photos are excluded and explicitly counted. If nothing was attempted the
score is “not measured”, never 100%.

- **Initial category accuracy:** initial category matches the team's category label.
  Later user corrections cannot improve this score. A successful initial recognition
  can still count if a later pipeline stage fails; its trace preserves the initial item.
- **Recommendation agreement:** a final route matches the team's expected route.
- **End-to-end label agreement:** BOTH final category and final route match, and the
  case reached a terminal result. This is the headline dataset score, not universal
  pipeline accuracy. Waiting cases are “not passed yet”, not proven wrong classifications.
- **Terminal result coverage:** a final result or expected blank-image refusal was reached.
  A completed request can still be factually wrong.
- **Price coverage:** a completed result supplied a numeric lower price bound,
  including rough web/AI fallbacks. This does not validate the price. Separate
  debug-only guesses do not count toward this metric.
- **Median duration:** elapsed time per attempted case, including human answering time
  in interactive mode. Do not interpret interactive-vs-replay time as model speedup.

For the blank-wall category `unknown`, `no_object` is the expected refusal and maps
to a correct unknown result. An unrelated API failure does not count as a correct refusal.
Initial broad-category accuracy does NOT establish exact-object, make/model, condition,
destination-safety or price accuracy. Those need additional independent labels.

The existing manifest has provisional recommendations, not independently verified truth.
For example, a public bin labelled recycle does not establish ownership or that it is
waste; a treadmill labelled give does not establish that it works. Review disagreements
rather than changing labels merely to improve the score. Freeze any reviewed labels
and rerun BOTH versions. No reference prices exist, so **price accuracy is not measured**.

## Controlled versus live tests

Default: `--market cached --web off`. OpenAI recognition/tool calls remain real, but
the hosted web-search helper is disabled in the runner only. This is a controlled
cached-evidence benchmark, NOT a measurement of the complete live research experience.
It does not change `.env` or production code. Keep the same mode for both versions.
Future web-dependent features must also be tested in live mode; a disabled tool can
legitimately prevent those features from working in controlled mode.

For a separate live experiment add `--market live --web live` to BOTH runs. The
comparison warns that external evidence changes over time. That result is observational,
not proof that code alone caused the difference. `cached` alone does not disable
identity web research; that is why the separate `--web` setting exists.

Sources and caches are hashed and snapshotted; a concurrent edit invalidates the run.
Model aliases can change remotely, and repeated calls can vary even with identical
inputs. Rerun changed/uncertain cases (or the full set under a fresh name) before making
strong claims. One changed result in 21 images is approximately 4.76 percentage points.
Reusing this small set helps catch regressions but is not an unseen generalisation test.

## Comparing the market-only and hybrid policies

Use fresh run names. These commands do not ask terminal questions; unanswered
cases remain waiting, so they may exercise recognition more than final pricing.
Do not invent model names or functionality answers to force completion.

```bash
VREDI_HYBRID_PRICING=false VREDI_PRICE_WEB_SEARCH=true VREDI_DEBUG_GUESSED_PRICE=false \
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline run --name market-only-live-2 --market live --web live --allow-paid

VREDI_HYBRID_PRICING=true VREDI_PRICE_WEB_SEARCH=true VREDI_DEBUG_GUESSED_PRICE=false \
uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline run --name hybrid-live-2 --market live --web live --allow-paid

uv run --python 3.12 --with-requirements requirements.txt python -m tools.evaluate_pipeline compare \
  eval-results/market-only-live-2/results.json \
  eval-results/hybrid-live-2/results.json \
  --output eval-results/hybrid-comparison-2.json
```

Open `eval-results/hybrid-comparison-2.html`. Both run commands consume API credits.
For controlled evidence, use `--market cached --web off` in BOTH runs, with fresh
names. That tests the AI-only fallback, not the full web-assisted experience.
The hybrid policy is an allowed intervention; keep all other settings identical.
For more completed valuations, supply the same truthful answer bank to both runs.

## Current pipeline: brief documentation

1. `/api/scan` validates and normalises the photo, optionally crops the selected object,
   and asks the vision model for structured item facts. Ambiguity can trigger a subject question.
2. Identity-sensitive items require sufficiently precise identity before market pricing.
   Up to two focused follow-ups use text or detail photos through `/api/answer` or
   `/api/answer/photo`. Unknown answers are not permission to invent identity.
3. If enabled, the independent debugging price guess uses known item facts before
   pricing-market evidence. It is not used to decide a route.
4. Hybrid mode separately prepares an independent production estimate and bounded
   web research before marketplace retrieval. The model invokes `search_comparables`;
   compatibility review accepts only original, relevant listings. `estimate_price`
   computes a market band; local listings take precedence over foreign listings.
   AI can refine a suggestion within the band. Without market evidence, labelled
   web/AI rough fallbacks are allowed, or the system abstains. Identity gates remain.
5. Ordered rules: broken/battery/recognised disposable container → recycle;
   rough web/AI range crossing 1,500 MKD → unknown; otherwise numeric upper bound
   >= 1,500 MKD → sell; otherwise reusable condition plus donation candidate → give;
   otherwise unknown.
6. Routing selects configured destinations, generates a sale listing when needed and
   adds potential environmental-impact estimates. The API exposes development traces.

The [pipeline guide and diagram](pipeline.md) cover the current implementation.
This benchmark exercises the backend, not the mobile rendering or recycling-map UI.
Keep a short real-phone smoke test for those. When the pipeline design changes, update
this description; each saved run keeps the documentation that existed when it ran.

## Submission wording

Report exact counts and scope: “On our 21-image labelled development set, final
category-and-route agreement changed from X/21 to Y/21; Z cases remained unanswered.”
Do not substitute example numbers or claim overall price accuracy from these labels.

Evaluation design reference: [OpenAI evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices).
