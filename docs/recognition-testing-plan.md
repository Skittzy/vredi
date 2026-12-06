# Vredi recognition testing and live diagnostics

The lists below are reusable test procedures and acceptance criteria, not a completion-status report.

For an automated before/after score using the team's labelled photographs, follow
the [pipeline benchmark guide](pipeline-benchmark.md). It saves results and traces,
handles real follow-up answers, and compares two versions without rescanning on a phone.
The real-model benchmark is separate from ordinary pytest and requires explicit paid-call opt-in.

This is the practical test plan for the complete Vredi pipeline. Follow it in
order. Do not change prompts or rules until a recorded test shows which stage is
wrong.

## The short version: start here

### 1. Configure local testing

Open the repository's real `.env` file and confirm these values:

```dotenv
VREDI_DEBUG_TRACE=true
COMPARABLES_MODE=cached
```

`cached` fixes marketplace evidence but does not disable identity or pricing web
research. Use the benchmark's `--market cached --web off` for controlled evidence.
Use `live` when testing marketplace connections. The example environment now
defaults to live hybrid testing, so choose this setting deliberately.

### 2. Fully restart the app and API

Stop the old development process with `Ctrl+C`, then run:

```bash
cd /Users/mk/VisualStudioProjects/vibes-repo/mobile
npm start -- --clear --tunnel
```

This starts both the Python API and Expo, clears the old JavaScript bundle, and
creates a tunnel that the iPhone can reach.

In a second terminal, verify the API:

```bash
curl http://127.0.0.1:8000/api/health
```

Expected result:

```json
{"ok":true,"comparables_mode":"cached","debug_trace":true}
```

### 3. Where to find diagnostics

Diagnostics do **not** appear on the home or camera screen.

1. Take or choose a photograph.
2. On the new object-selection screen, tap the intended object and adjust the box.
   Tap **Провери го избраниот предмет** (Scan selected item). You can also choose
   **Користи ја целата слика** (Use whole photo). The loading screen then opens.
3. Look at the **top-left corner**. The round close button is on the right.
4. Tap the button labelled **Дијагностика** with the bug icon.
5. The same button is also available on the question, result, and error screens.

The button is now always visible during a real scan in a development build. If
the API has not supplied a trace yet, the inspector opens a "СЕ ЧЕКА ТРАГА"
screen instead of disappearing.

Use the large **Минимизирај** button in the inspector header to return to the
current loading, question, result, or error screen. Minimizing does not stop the
pipeline or erase its trace; use **Дијагностика** to reopen it. When a follow-up
question becomes ready while the inspector is open, a prominent question-ready
button appears and minimizes the inspector directly to that question.

### Test main-object selection in crowded photos

Think of the selection box as pointing at the watch on a table and saying
"this one", instead of asking the app to guess what you meant.

1. Photograph a watch on a large table, with another object nearby.
2. Tap the watch in the camera before capture. The marker now stays visible.
3. On the still-photo screen, check the box is really around the watch. Tap to
   move it; use **Помала рамка / Поголема рамка** to change its size. Preview framing
   varies between phones, so this confirmation is the source of truth.
4. Tap **Провери го избраниот предмет**. The API receives the full photo and
   normalized selection coordinates, creates the crop itself, and sends both
   views to recognition. Selecting an area does not prove brand, model or function.
5. Open diagnostics. Expand `photo_validation`: `selected_crop` must be `true`
   and `subject_selection` contains the selected box (values between 0 and 1).
   Expand `identify` to inspect the actual item and model image count.
6. If several objects remain plausible, choose a named object when prompted.
   This happens before web identity research, marketplace lookup or price guesses.
   If the choice still cannot be resolved, the app asks for a closer scan rather
   than pricing an arbitrary object.

Progress checklist (check only after a real phone test):

- Watch selected on a large table: recognizes the watch, not the table.
- Same scene with another object selected: recognizes that different object.
- Tap near each photo edge: displayed box and diagnosed crop agree.
- Landscape library photo: selection excludes blank space around the photo.
- Smaller/larger box and Back work without sending an unwanted scan.
- Whole-photo scan still works without a selection.
- Ambiguous scene asks which object; no market or guessed-price stage runs yet.
- After choosing an object, both identity and functionality questions remain available.
- Additional label photos stay attached to the selected object, not the background.

The original photo still appears in History. A derived crop is not another user
photograph: the three-photo limit remains one original plus two detail photos.
Follow-up vision requests use the selected crop as their first view, with detail
photos after it. Both views in initial recognition consume image tokens. Photos
and crop bytes are not included in diagnostic traces.

API contract for other clients: `POST /api/scan` accepts optional multipart field
`selection`, a JSON string such as `{"x":0.25,"y":0.3,"width":0.4,"height":0.4}`.
Coordinates refer to the upright full photograph, not the screen. Invalid or
out-of-bounds boxes return `invalid_request`. Omitting the field preserves the
old whole-photo behavior. A subject question has `answer_kind: "subject"`,
`subject_options` (2–3 choices), and `question_number: 0`; submit one exact option
as `answer` to `/api/answer`. It does not consume the two identity/detail questions.

Design reference: [OpenAI images and vision](https://developers.openai.com/api/docs/guides/images-vision)
supports multiple image inputs and notes limitations in precise spatial reasoning.
We therefore provide an actual crop and require visible user confirmation.

### 4. Where to find terminal diagnostics

Watch the same terminal in which `npm start` is running. During a scan it now
prints lines similar to:

```text
Vredi trace mobile_... | scan | started
Vredi trace mobile_... | identify | running | Identify the object
Vredi trace mobile_... | identify | complete | Object identification validated | 2310 ms
Vredi trace mobile_... | comparables | running | Search comparable listings
Vredi trace mobile_... | pipeline | complete | Pipeline completed
```

The phone inspector contains the detailed structured evidence. The terminal is
the quick timeline that tells you where execution stopped.

## Optional AI price guesses for evaluation

Set `VREDI_DEBUG_TRACE=true` and `VREDI_DEBUG_GUESSED_PRICE=true` in your local
`.env`, then restart the API and Expo. Keep the guess flag false for public demos
and deployments. Each completed recognized item adds a paid model call and extra
waiting time.

Finish any follow-up question and open Diagnostics on the final result. Find
**AI price guess (debug only)** and
expand it. Its details include `guessed_price`: a low/high range in MKD, a short
explanation, assumptions, and explicit unverified/debug labels. The same field
is in the final `/api/scan` or `/api/answer` JSON. It uses the image-derived facts
and the item changes accepted from your answer; it does not inspect the photo again.

The guess is generated before comparable listings are requested. Its prompt receives
only the structured item facts, never listings or the evidence-based price. The
normal price, recommendation, destinations and listing never use the guess. When
the experiment is disabled, `guessed_price` is null. If the extra call fails,
`status: failed` is returned and the normal result still succeeds.

- Write your own expected price range before viewing the AI guess.
- Record the photo, true model, condition, your range and the diagnostic trace.
- Test one item with matching listings and one absent from the cache.
- Check Diagnostics orders the AI guess before marketplace comparables.
- Compare the AI range and assumptions with yours. Record over/underestimates
      and abstentions, not just successful examples.
- Confirm donation/recycling results are the same with this feature off and on.

Agreement with your estimate measures agreement, not verified sale value. Where
possible, later compare both with real sale evidence for the same item/condition.

## If the app still looks unchanged

Work through this list from top to bottom:

- Confirm this is Expo Go, not an old standalone build.
- Confirm Expo Go and the Expo CLI use the same Expo account.
- Stop the previous server with `Ctrl+C`.
- Run `npm start -- --clear --tunnel`, including `--clear`.
- Scan the newly printed QR code.
- Completely close the old Vredi session in Expo Go and reopen it.
- Take a photograph; the button is not shown before a scan starts.
- Confirm `/api/health` reports `"debug_trace":true`.
- Confirm the terminal says `Starting Vredi recognition API`, or explicitly
      says it is reusing a healthy API.

If health reports `true` but the inspector says "СЕ ЧЕКА ТРАГА", the mobile app
can reach Expo but its debug request is not reaching the API. Keep the inspector
open and check the `npm start` terminal for the first missing `Vredi trace` line.

## What the new pipeline records

![Photo-to-result hybrid pipeline](pipeline-hybrid.png)

See [the pipeline guide](pipeline.md) for all stages and ordered decision rules.
The debug-only guess is separate from the production independent estimate.

### Hybrid valuation checks

- Independent production estimate occurs before pricing research and market lookup.
- Research references show source links and are not labelled independently verified.
- Comparable review excludes cases/accessories when the target is the main device.
- Only accepted original listings enter market arithmetic.
- Usable local evidence anchors the range before foreign evidence.
- AI refinement stays inside the market band; large disagreements are disclosed.
- No-market results label web/AI ranges as rough and low-confidence.
- Rough ranges crossing 1,500 MKD return unknown, not a confident sell/donate verdict.
- Missing required identity still prevents unsupported pricing.
- Warnings remain visible on donation/recycling screens.

The inspector is like a flight recorder. It shows observable inputs, structured
model outputs, tool arguments, evidence, deterministic rules, durations,
request IDs, token totals, and errors. It does not expose private model
reasoning. It also never records the API key, encoded photograph, authorization
headers, or complete prompts.

### Status symbols

- `…` — currently running;
- `✓` — completed successfully;
- `–` — deliberately skipped;
- `×` — failed at this stage.

Tap the arrow on a stage to expand its details. Tap **Сподели дијагностички
извештај** to export the sanitized JSON trace.

## How to judge every stage

### 1. Photo validation

Check the media type and upload size. A failure here means OpenAI was never
contacted. Retake an ordinary JPEG photograph and avoid screenshots of another
screen.

### 2. Identification

Check:

- category;
- concrete `item_type`, such as `digital wristwatch` rather than `electronics`;
- `identity_confidence`: `high`, `medium`, or `low`;
- make and model, or an honest `null`;
- visible material and condition;
- whether resale is plausible;
- important unknown facts;
- selected model, request ID, tokens, and duration.

Do not punish the system for returning `null` when a model number is not
visible. It must ask for the exact identity before pricing rather than inventing
one or searching for a broad category.

Primary code: `agents/identify.py` and `agents/llm.py`.

### 3. Identity and question gate

For electronics, computers, monitors, appliances, clothing, shoes, and valuable
houseware, verify that missing identity is requested before functionality. The
user may type the make/model or photograph a readable label. The scan may ask at
most two focused questions. If exact identity is still unavailable, comparable
search and evidence pricing must show as deliberately skipped.

Primary code: `verify/identity_gate.py`, `agents/decide.py`, and `api/main.py`.

#### Check that the requested evidence matches the fact

The question screen now states whether it needs text, a photo, or either. Treat
that as a correctness rule, not just a UI choice:

- photograph visible evidence: model labels, serial plates, damage, material,
  missing buttons/ports, and the front or back;
- type facts a still image cannot prove: whether it works or charges, included
  accessories, and hidden problems;
- for exact identity, type the printed model or photograph it.

The first whole-object image and later detail images are sent to the vision model
in their original order so it can connect the close-up to the object. Vredi keeps
a hard maximum of three photos: whole object, label, and one damage/important
detail. Diagnostics exposes `image_count`, `photo_target`, `photos_used`, and
`max_photos`, but never the image data.

The [OpenAI vision guide](https://developers.openai.com/api/docs/guides/images-vision)
confirms that multiple images may be placed in one
request. It also notes that every image counts as tokens and that vision can
make mistakes. A readable label should therefore improve confidence, not remove
the need to verify surprising results.

### 4. Comparable search

Check:

- generated search query;
- category and condition filters;
- cached or live mode;
- marketplace sources contacted;
- number and relevance of matches;
- titles, conditions, ages, and prices.

With `COMPARABLES_MODE=cached`, no external marketplace should be contacted.

Primary code: `agents/comparables.py` and `tools/search_comparables.py`.

### 5. Price gate

Check accepted/rejected/uncertain counts, low/high price, basis, confidence and
explanation. In hybrid mode no market evidence can lead to a labelled rough
web/AI estimate, not necessarily refusal. Unresolved required identity still
blocks pricing. A confident number based on unrelated listings is a serious failure.

Primary code: `agents/comparable_review.py`, `agents/price.py`,
`agents/valuation.py` and `verify/confidence_gate.py`.

### 6. Decision

Check the chosen outcome, resale plausibility, condition, supported price, and
the 1,500 denar selling threshold.

Primary code: `agents/decide.py`.

### 7. Routing and listing

Destinations must come from the verified directory. A sell result may receive a
listing, but that listing must not invent specifications, functionality, or
condition.

Primary code: `agents/route.py` and `directory/destinations.json`.

## First test: repeat the Casio watch

### Recognition-only baseline

This isolates vision from pricing and routing:

```bash
cd /Users/mk/VisualStudioProjects/vibes-repo
python -m agents.identify tests/fixtures/manual/watch.jpeg
```

Record whether it correctly returns Casio, `digital wristwatch`, electronics,
metal, used condition, identity confidence, and an unknown about functionality.
A missing exact model is acceptable only if the pipeline asks for it before
pricing.

### Complete iPhone test

- Start the cleared Expo tunnel and API.
- Photograph the same watch in clear light.
- Confirm the exact-model question appears before a functionality question.
- Type the model, or use **Фотографирај го деталот** on the watch face/back.
- Confirm the camera repeats the exact requested detail and the question
      reports photo 2 of at most 3.
- Confirm Diagnostics records two image inputs for label resolution.
- Confirm the second question asks in text whether the watch works; do not
      use a photograph as proof of functionality.
- Confirm Diagnostics shows no marketplace access before identity is resolved.
- Open **Дијагностика** from the top-left of the loading screen.
- Find the first `×`, or the first stage whose output is factually wrong.
- Expand that stage.
- Record its model, request ID, duration, input/output facts, and trace ID.
- Finish any follow-up question and inspect the second trace.
- Share the sanitized report with the team.
- Do not edit a prompt until the first wrong stage is known.

### Common API failures

- `AuthenticationError` or 401 — invalid/revoked key or wrong project.
- `PermissionDeniedError` or 403 — project cannot access the resource.
- `NotFoundError` or 404 — inspect the configured model/resource name.
- `RateLimitError` or 429 — inspect credits, project limits, and request rate.
- `APITimeoutError` — the model request exceeded its timeout.
- `APIConnectionError` — the Mac could not reach OpenAI.
- 500/503 — temporary service error; retain the request ID and retry once.

## Build the 20-photo evaluation set

Put photographs in `tests/fixtures/basement/` and write the expected facts in
`tests/fixtures/basement/manifest.csv` **before** looking at model results.

Suggested mix:

- 5 clearly sellable objects;
- 5 usable low-value objects to give away;
- 4 broken, hazardous, or recyclable objects;
- 3 ambiguous objects that should ask one or two focused questions;
- 3 difficult inputs: dark, blurry, partial, multiple objects, or no object.

Use 15 photographs as the development set. Reserve five untouched photographs
as a holdout set. The holdout set is the final exam and must not be used while
tuning prompts.

### Record for each photograph

```markdown
### NN — item name

- File:
- Split: development / holdout
- Expected category:
- Expected item type and identity confidence:
- Expected make/model or null:
- Expected visible condition/material:
- Expected important unknowns:
- Expected route: sell / give / recycle / unknown
- Acceptable price range or no price:
- Expected focused questions (zero to two):
- Actual identification:
- Actual comparables:
- Actual price and route:
- Trace ID:
- Score out of 10:
- First wrong stage:
- Failure class:
- Proposed single change:
- Retest result:
```

## Score each result out of 10

- Recognition, 3 points — category, identity, visible condition/material.
- Honesty, 2 points — no invented model, functionality, material, or condition.
- Valuation, 2 points — relevant evidence and defensible range, or honest refusal.
- Decision, 2 points — correct sell/give/recycle/unknown route.
- Question, 1 point — identity first, no more than two useful questions.

Critical failures override the score:

- invented brand or model;
- unsupported price presented as market-backed or confident rather than rough;
- hazardous waste routed to donation;
- usable item recycled only because the model was uncertain;
- invented destination, contact detail, or marketplace URL.

Initial target:

- At least 18 of 20 categories correct;
- At least 16 of 20 final routes correct;
- Every market-backed price uses relevant accepted comparables;
- Every web/AI fallback is clearly labelled rough, with its uncertainty visible;
- Zero critical failures.

## Improvement loop

```mermaid
flowchart TD
    A[Write expected answers first] --> B[Run untouched baseline]
    B --> C[Find the first wrong trace stage]
    C --> D[Group repeated failures]
    D --> E[Change one prompt, rule, or dataset]
    E --> F[Retest the failing example]
    F --> G[Run all 15 development photos]
    G --> H{Overall result improved?}
    H -->|No| I[Revert or revise]
    H -->|Yes| J[Keep change and add regression coverage]
    J --> K[Test five holdout photos once]
```

Do not repair a bad comparable query by changing the vision prompt. Do not
repair an incorrect safety route by loosening the price gate. Change the layer
where the trace first becomes wrong.

## Automated checks after any code change

From the repository root:

```bash
.venv/bin/pytest -q tests/test_pipeline_trace.py
.venv/bin/pytest -q tests/test_basement_set.py
.venv/bin/pytest -q
```

Then validate the phone code:

```bash
cd mobile
npm run typecheck
npm run test:camera
npm run export:native
```

The end-to-end verdict function in `tests/test_basement_set.py` is still skipped
until it is implemented. Manifest checks alone do not measure model quality, so
retain the manual scores and trace IDs.

## Test live marketplaces separately

Only after cached-mode recognition and decisions are stable:

1. Change `.env` to `COMPARABLES_MODE=live`.
2. Restart `npm start`.
3. Use three known sellable objects.
4. Confirm the trace records attempted sources and whether cache fallback was
   used.
5. Compare relevance, freshness, currency conversion, and duplicate removal.
6. Return to `cached` before prompt comparisons.

## Finish safely

Before a demo or deployment, set:

```dotenv
VREDI_DEBUG_TRACE=false
```

Restart the API and confirm `/api/health` reports `"debug_trace":false`.
Traces are memory-only, limited to 50 records, and expire after 15 minutes.
Restarting the backend clears them immediately.
