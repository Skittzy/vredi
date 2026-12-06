# Vredi real-model benchmark

**Status:** finished  
**Run:** `final-submission-1`  
**Executed:** 22 September 2026, 12:26 UTC  
**Dataset:** 22 labelled fixture rows; 21 available photographs and 1 missing photograph  
**Model:** `gpt-5.6-terra` for vision and text  
**Evidence mode:** live marketplaces + live pricing web research  
**Policy:** hybrid market-first valuation; debug-only price guess disabled

This report records one paid, real-model run of the complete FastAPI pipeline.
It is published so reviewers can inspect both successes and failures. It is not
a claim of universal accuracy, price accuracy, or improvement over a controlled
baseline.

## Headline results

- **Initial category accuracy:** 16/21 = **76.19%**
- **Terminal result coverage:** 15/21 = **71.43%**
- **Recommendation agreement:** 5/21 = **23.81%**
- **End-to-end category + recommendation agreement:** 4/21 = **19.05%**
- **Numeric price coverage:** 2/21 = **9.52%**
- **Median attempted-case duration:** **53.71 seconds**
- **Run outcomes:** 15 complete, 5 waiting for unanswered follow-ups, 1 error,
  and 1 missing photograph excluded from score denominators
- **Price accuracy:** **not measured** because the fixture manifest has no human
  reference prices

All 21 attempted photographs stay in the denominators. Waiting and error cases
do not disappear from the score. The missing battery photograph is reported but
excluded from the 21-photo denominator.

## What was exercised

Each photograph entered the actual API pipeline rather than a mocked unit test:

1. Upload validation and vision recognition.
2. Identity confidence and focused follow-up questions.
3. Independent production estimate before market evidence.
4. Bounded web research.
5. Pazar3/Reklama5 retrieval, with optional eBay fallback.
6. Comparable-listing compatibility review.
7. Market-first price composition or labelled rough fallback.
8. Sell, give, recycle or unknown recommendation and routing.

The run used `COMPARABLES_MODE=live`, live web research, Macedonian backend
language, image detail `original`, `MIN_COMPS=3`, a 12-second marketplace timeout,
and the configured fixed EUR conversion of 61.5 MKD. Exact-question answers only
were accepted; the runner did not invent answers when a question changed.

## Case-level audit

### End-to-end matches

- `02-ashtray.jpeg`: expected houseware/give; returned houseware/give.
- `03-tshirt.jpeg`: expected clothing/give; returned clothing/give.
- `05-mattress.jpeg`: expected furniture/sell; returned furniture/sell using an
  explicitly labelled AI-only valuation basis.
- `19-kitchen-knife.jpeg`: expected houseware/give; returned houseware/give.

### Category recognised, final recommendation differed

- Coffee machine: appliance recognised; expected sell, returned give.
- SSD: computer recognised; expected sell, returned give.
- Treadmill: other recognised; expected give, returned unknown.
- Vacuum cleaner: appliance recognised; expected sell, returned give.
- Watch: electronics recognised; expected sell, returned unknown with a
  web-supported rough estimate.
- Bicycle wheel: other recognised; expected give, returned unknown.
- Camera: electronics recognised; expected sell, returned give.
- Speaker: electronics recognised; expected sell, returned unknown.

### Recognition disagreements

- Envelope: expected houseware/recycle; recognised other and returned unknown.
- Wallet: expected clothing/give; recognised other and returned unknown.
- Notebook: expected houseware/give; recognised books and returned give. The route
  agreed, but the broad category label did not.
- Kitchen scale: expected houseware/sell; initially recognised electronics and
  stopped waiting for a follow-up.
- Blank wall: expected unknown/unknown; initially recognised furniture and stopped
  waiting for clarification.

### Incomplete cases

- Blue chair, chair and jeans stopped waiting for unanswered follow-up questions.
- Bin recognition matched `other`, but a later pipeline stage returned an error.
- `22-batteries.jpg` was missing and therefore not attempted.

## Interpretation

The run provides meaningful evidence that the pipeline can recognise many broad
categories and reach a terminal response for most available images. It also makes
the remaining weakness visible: recommendation agreement is substantially lower
than initial category recognition, and exact-question safeguards leave some cases
waiting rather than guessing.

Numeric price coverage is **not price accuracy**. Only two cases returned a numeric
range, and the dataset does not contain trusted target prices. Live marketplace
and web evidence can also change between runs. This run cannot be used as a
controlled before/after comparison because the previous market-only live run was
interrupted before processing any cases.

The fixture outcomes are team-authored expectations, not independently adjudicated
ground truth. Some labels—especially ownership, condition and whether an item should
be given or recycled—cannot be proven from a photograph alone. Disagreements should
be reviewed rather than relabelled merely to increase the score.

## Reproducibility record

- Scoring version: `1`
- Tested commit: `15de9f35a1399c1dbf2a82eb4d4843322d60a2c6`
- Dataset SHA-256: `92026a4ec4afdf7c40983c467d55399555baf5dbe0d1190e09b9d7cb839472e0`
- Pipeline source SHA-256: `2a633dd30c50f1bd982494790ff3bd8f6cd9f7fa06803e1c78360c51cbac57f3`
- Marketplace evidence SHA-256: `6119852f42a8eabcd4c3f8dbfd1c24c47e91ab86319ba2509d4166fbce88c26f`
- Destination directory SHA-256: `3deac57af7e7117a6eb04737fcd469c613a5228fda05f1cbc1cfed228bf29cc6`
- Answer-bank SHA-256: `0aa74c021dce96fcbf1cc5fb51dec9b621d824866aa5814042a1d8178868faf6`

The runner recorded the working tree as dirty. It nevertheless marked the run
`finished` only after confirming that its allowlisted pipeline source, marketplace
evidence and directory hashes did not change during execution. Raw reports and
answers remain Git-ignored because they may contain personal item details.

## How to rerun

From the repository root:

```bash
VREDI_HYBRID_PRICING=true \
VREDI_PRICE_WEB_SEARCH=true \
VREDI_DEBUG_GUESSED_PRICE=false \
.venv/bin/python -m tools.evaluate_pipeline run \
  --name final-submission-rerun \
  --market live \
  --web live \
  --interactive \
  --allow-paid
```

This command makes paid model calls. For a controlled cached-evidence run, use
`--market cached --web off` for every version being compared. Full methodology,
score definitions and comparison safeguards are documented in
[`docs/pipeline-benchmark.md`](docs/pipeline-benchmark.md).
