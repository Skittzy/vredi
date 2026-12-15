# Vredi

## Demo Video

https://github.com/user-attachments/assets/506455f0-a4a5-4faa-b41e-015fe5ec375f

## About

**Photograph an unused household item and explore its next step: sell it, give it away, or recycle it.**

Built for the AI Student Hackathon at AI Tech Summit “Filip Avramchev” 2026, Skopje. The active app is **React Native with Expo**, backed by a Python/FastAPI API. The earlier browser prototype remains in `web/`.

**Evaluation evidence:** read the finished, real-model [benchmark report](BENCHMARK.md):
21 available photographs, 76.19% initial category accuracy and 71.43% terminal
coverage, with recommendation failures and limitations reported rather than hidden.

For concrete watch, bottle, donation and failure examples, read the [scenario guide](docs/scenarios.md). It separates expected behavior from recorded tests.

## What it does

Vredi combines AI photo identification, validated marketplace asking prices, labelled AI valuation fallbacks, and local reuse/recycling information:

1. Take a photo or choose one from your library. In mobile, tap the intended object
   and confirm its selection box (or use the whole photo). Recognition receives
   the selected crop alongside the full photo; ambiguous scenes ask which object
   you mean before any identity research or valuation.
2. AI identifies the item and records uncertainty. If an exact product model is still unclear, a second pass searches the web for sourced candidates; the user must confirm one, photograph the label, type the model, or choose “I don’t know.” The app asks at most two focused questions.
3. See a sell, give-away, recycle, or unknown result. Relevant local listings anchor the price first, then foreign listings. Without usable marketplace evidence, the app can show a web-supported or AI-only rough estimate, explicitly labelled with its source and uncertainty. It can also decline to price an item.
4. Completed scans save their photo and result to History on the device. Explore recycling locations from the Home map entry or the result’s recycling guidance.

The bottom navigation has **Home, Camera and History**; Map opens from Home or the result flow. The native interface has a Macedonian/English language switch. The selected language is sent with every scan and follow-up request, so backend questions, notices, errors and listing drafts follow the current app language. `VREDI_LANG` is only the fallback for clients that do not send a language.

**Current limits:** recognition and valuation can be wrong; neither asking prices nor AI estimates guarantee a sale. Web references are model-extracted, not independently verified prices. Primary routed destinations use the eight directory entries reported phone-verified by the team. Public map locations are a separate data source and are not a claim of team-verified acceptance.

## Who it is for

Vredi is designed for households with unused objects and uncertainty about their value or where to take them.

Borjan's [recorded interviews](docs/interviews.md) describe two relevant situations:

- **Bozomir, 60, Aerodrom:** does not want to throw things away and does not know what to do with some of them. He would consider selling an item with value.
- **Marina, 43, Kisela Voda:** has unused chairs downstairs and little time to dispose of them. She would give some things away if someone collected them.

These accounts support a short flow and an actionable next step. They are problem interviews, not evidence that participants tested the finished app.

The environmental aim is to support reuse and appropriate disposal. Completed API results include a source-backed potential-impact scenario from the [documented method](docs/impact-method.md). It is explicitly conditional and does not claim measured CO₂ savings or a completed handover.

## How to run it

### Requirements

- Node.js **22.13 or newer** and npm.
- `uv` on your PATH; the launcher requests Python **3.12**.
- An OpenAI API key and internet access for AI recognition.
- An Expo SDK 57-compatible Expo Go installation or development build on a phone, or a configured iOS/Android simulator. iOS simulation requires macOS and Xcode.

### Local development

```bash
git clone https://github.com/AI-Tech-Summit-Filip-Avramchev/vibes-repo.git
cd vibes-repo
cp -n .env.example .env
```

Edit the new `.env` in this repository root and set `OPENAI_API_KEY`. The example mirrors the team's **live development profile**, but all credentials are placeholders. Live research and the optional debug estimate add paid requests. Supply valid eBay credentials or set `EBAY_DE_ENABLED=false`. For normal demos/deployment disable both `VREDI_DEBUG_TRACE` and `VREDI_DEBUG_GUESSED_PRICE`. Do not overwrite an existing configured `.env`.

```bash
cd mobile
npm ci
npm start
```

The launcher starts the FastAPI backend on port 8000, or reuses an already healthy instance, then starts Expo. The development client normally reaches the API through the Metro proxy. Use `npm run ios` or `npm run android` to launch a configured simulator, or follow Expo's terminal instructions for your phone.

### Direct connection from a phone

If the development proxy cannot reach the API, stop the existing launcher and start the backend on your trusted local network. From the repository root:

```bash
uv run --python 3.12 --with-requirements requirements.txt uvicorn api.main:app --host 0.0.0.0 --port 8000
```

In another terminal, from `mobile/`, replace `YOUR_COMPUTER_IP` with the computer's LAN address:

```bash
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_IP:8000 npm start -- --go --lan
```

Phone and computer must be on the same reachable network. `localhost` on a physical phone refers to the phone itself. Check `http://YOUR_COMPUTER_IP:8000/api/health` from the phone if requests fail. This is a development setup, not a production deployment.

### Configuration and connectivity

| Setting | Purpose |
|---|---|
| `OPENAI_API_KEY` | Server-side AI calls; never put this in a public mobile variable. |
| `COMPARABLES_MODE` | `cached` reads committed asking-price data; `live` attempts marketplace lookup with cache fallback. |
| `MIN_COMPS` | Comparable-count threshold used by the price confidence gate; default 3. |
| `VREDI_LANG` | Fallback backend language (`mk` or `en`) when a client does not send `X-Vredi-Lang`; the native app sends its current language with every scan and answer. |
| `VREDI_MODEL_VISION`, `VREDI_MODEL_TEXT` | Optional server-side model overrides; both default to `gpt-5.6-terra`. |
| `VREDI_MODEL_TIMEOUT_SECONDS` | Per-attempt OpenAI timeout from 10 to 600 seconds; default 120. One automatic SDK retry remains enabled. |
| `VREDI_DEBUG_TRACE` | Opt-in development diagnostics; keep disabled for normal demos and deployment. |
| `VREDI_DEBUG_GUESSED_PRICE` | Adds a pre-market AI price guess to diagnostics only; it never affects the recommendation. |
| `VREDI_HYBRID_PRICING` | Enables the independent production estimate, market-first valuation and labelled rough fallbacks. Set false for the original market-only policy. |
| `VREDI_PRICE_WEB_SEARCH` | Enables pricing research before marketplace collection. Disabling it does not disable identity research. |
| `EXPO_PUBLIC_API_URL` | Optional mobile API origin, also needed when configuring a standalone client for a deployed backend. |

Additional optional marketplace configuration is in [.env.example](.env.example). Real credentials belong in ignored environment files, never in Git or the mobile bundle.

**Cached comparables do not make scanning offline.** Identification still calls the AI service, and identity/pricing research can still search the web. Use the benchmark's `--market cached --web off` for controlled evidence settings; model calls remain billable. Saved History can reopen without a new scan.

More native setup details: [mobile/README.md](mobile/README.md).

## Implemented features

| Area | Implementation |
|---|---|
| Native app | Expo/React Native camera, library selection, question/result flow, Home, Map and History. |
| Recognition | Exact item type and identity confidence, up to two focused text/photo questions, response validation and opt-in diagnostics. |
| Pricing | Local-first retrieval, deterministic and bounded AI comparability review, market bands, bounded AI refinement and labelled web/AI fallbacks. |
| Data | 171 cached asking-price records and 21 committed real-photo fixtures, with collection notes. |
| History | Completed photos and results persist locally, with search, status filters, user-reported outcomes and confirmed deletion. |
| Map | Search, category filters, cached location data and directions using Pakomak and Recycle.mk sources. |
| Result destinations | Primary routing uses eight phone-verified directory records and preserves verification metadata. |
| Evidence | Two interview records, automated checks, repeatable benchmark tooling and AI-use disclosure. |

History is stored locally on the device. Photos are sent to the backend/AI service for recognition. Clearing app data or uninstalling can remove saved History.

### Current team focus

- **Ljupka:** Home, History and native UI improvements.
- **Timon:** Results/verdict screen.
- **Matej:** Better recognition and failure handling.
- **Borjan:** Collecting real photos for evaluation and documenting user evidence.

These are current coordination responsibilities, not an exclusive authorship claim for every file.

## What we would build next with another week

1. **Publish a recorded real-model evaluation.** Complete the missing battery fixture, add both disposable and reusable bottle photos, freeze the labels, and publish the full benchmark results including wrong, unanswered and failed cases.
2. **Validate the finished flow with people outside the team.** Run clean-install, physical-phone sessions with new users, record where they hesitate or misunderstand the recommendation, and improve the flow from those observations.
3. **Strengthen price evidence.** Compare estimates with completed sales where that evidence is available, calibrate the current experimental ranges, and keep asking prices clearly separate from confirmed sale values.
4. **Harden deployment and recovery.** Deploy a stable backend, persist pending follow-up questions across server restarts, add automated CI checks, and rehearse the documented offline-demo fallback.
5. **Expand local coverage carefully.** Verify more donation and recycling destinations by phone, record dates and accepted categories, and refresh entries when organisations change their rules.

## User guide

No account or registration is required for the current app.

1. **Start a scan:** use the Home camera card or the Camera tab. Allow camera access when prompted, or choose an existing photo from the library.
2. **Photograph one item clearly:** keep the whole item visible and use good lighting. The photo is uploaded for analysis; recognition may fail or leave details unknown.
3. **Complete the questions, if shown:** type non-visible facts such as whether the item works, or photograph visible evidence such as a model label. The pipeline asks no more than two questions and accepts no more than three total photos.
4. **Read the recommendation:** check the available comparable listings and any uncertainty before acting on an estimated price. A recommendation does not publish a listing or arrange collection.
5. **Reopen a saved scan:** select History and tap an entry to view its saved result and photo. Completed scans save automatically; if saving fails, use the retry action shown by the app.
6. **Manage History:** search by item name or category, filter by your recorded status, and tap **Промени статус** to mark an item as sold, given away or recycled (or reset it to **Без одлука**). Deletion asks for confirmation and removes the saved photo and result from Vredi, not the original gallery image.
7. **Find recycling locations:** open Map from Home, search or filter by category, select a location and open directions. Check that the location accepts your item before travelling.

## Tech stack and dependencies

| Layer | Implementation in Vredi |
|---|---|
| Mobile | React Native 0.86.3, Expo SDK 57, React 19.2.3 and TypeScript. |
| Navigation | App-managed screen state in `mobile/App.tsx` and a custom bottom tab bar. |
| Camera and photo preparation | `expo-camera`, `expo-image-picker` and `expo-image-manipulator`. |
| Local history | `expo-file-system` stores photos and result records on the device. |
| Map | `react-native-maps` with Pakomak and Recycle.mk location sources. |
| Backend | Python, FastAPI and Uvicorn. |
| AI | Server-side OpenAI SDK calls for image identification and structured reasoning. |
| Validation and image decoding | Pydantic and Pillow. |
| Tests | pytest, Node's test runner and TypeScript checking. |

Dependency versions are declared in [mobile/package.json](mobile/package.json), [mobile/package-lock.json](mobile/package-lock.json) and [requirements.txt](requirements.txt). The current app does not use Firebase authentication, Firestore or an on-device classification model.

## Project structure

```text
vibes-repo/
├── mobile/
│   ├── App.tsx          # Screen state and scan flow
│   ├── src/             # Screens, shared UI, map, history and API client
│   ├── scripts/         # Combined backend / Expo development launcher
│   └── tests/           # Camera and history helper tests
├── api/                 # FastAPI endpoints and request handling
├── agents/              # Identification, comparables, pricing, decision and routing
├── tools/               # Marketplace lookup, price calculations and impact utility
├── verify/              # Shared types and confidence checks
├── observability/       # Opt-in pipeline diagnostics
├── data/comparables/    # Cached asking-price evidence and provenance
├── directory/           # Destination records and verification notes
├── tests/               # Backend tests and labelled real-photo fixtures
├── docs/                # Interviews, design references and evaluation documentation
└── web/                 # Earlier browser prototype
```

## How it works

![Vredi: photo selection, identity questions, independent estimate and web research, validated local-first markets, recommendation, routing and impact](docs/pipeline-hybrid.png)

```text
Expo / React Native app
  ├─ Camera or library → resized photo → FastAPI /api/scan
  │                                      ├─ exact-identity check + web fallback
  │                                      ├─ up to two text/photo questions
  │                                      ├─ independent production estimate + bounded web research
  │                                      ├─ local-first comparables + compatibility review
  │                                      ├─ market band or labelled rough fallback
  │                                      ├─ decision + verified-directory routing
  │                                      └─ potential environmental-impact report
  ├─ Text answer → /api/answer
  ├─ Detail photo → /api/answer/photo
  ├─ Completed result + photo → local History
  └─ Map → public location sources → directions
```

The pipeline passes validated data through these stages. Full details and ordered
decision rules are in [the pipeline guide](docs/pipeline.md); pricing safeguards
are in [hybrid valuation](docs/hybrid-valuation.md).

| Step | File | What it does |
|---|---|---|
| Identify | `agents/identify.py` | Concrete item type, identity confidence, make, model, material and visible condition from the photo; unresolved exact models get a hosted web-search pass whose sourced candidates remain unconfirmed. |
| Prepare valuation | `agents/valuation.py` | Independent production estimate using known facts, then bounded web research before marketplace retrieval. Separate from the debug-only guess. |
| Comparables | `agents/comparables.py` | **Tool call** — searches real Pazar3/Reklama5 listings and uses eBay.de when local evidence is thin; it can also validate visual candidate names before the user sees them. |
| Validate evidence | `agents/comparable_review.py` | Rejects incompatible products, variants, bundles and conditions; a bounded AI review handles uncertain candidates. Only accepted original listings reach market pricing. |
| Price | `agents/price.py`, `agents/valuation.py` | **Tool call** for market arithmetic, then local-first selection and bounded AI suggestion. Without usable markets, labelled web/AI ranges or abstention. |
| Decide | `agents/decide.py` | Ordered safety, price-threshold and donation rules. Rough ranges crossing the sell threshold return unknown. Follow-up helpers enforce the two-question budget. |
| Route + write | `agents/route.py` | Picks the destination from `directory/` and writes the listing draft in the request language (Macedonian or English). |

The model invokes `search_comparables` and `estimate_price` as function tools.
Code validates their arguments and retains original listing evidence. These are
abbreviated signatures, not complete API schemas:

```jsonc
{ "name": "search_comparables",
  "description": "Find real Pazar3/Reklama5/eBay.de listings for the same item.",
  "parameters": { "query": "string", "category": "string",
                  "condition": "new|like-new|used|worn|broken|null", "max_age_days": "integer" } }

{ "name": "estimate_price",
  "description": "Compute a market price band; thin evidence widens uncertainty and no usable evidence returns unknown.",
  "parameters": { "comparables": "Listing[]", "condition": "new|like-new|used|worn|broken|null" } }

```

Destination selection and the impact utility run in code; they are not claimed as
model-invoked tools. AI handles recognition, structured answers, evidence review,
independent estimates, research extraction and listing drafts. Market arithmetic
and recommendation safeguards remain explicit code. Follow-up selection is
heuristic, not proof that every question changes the verdict. Selling descriptions
are drafts; nothing is automatically published.

The backend validates uploaded images and limits their size. Mobile photos are resized before upload. Optional diagnostic traces expose sanitized pipeline stages and outcomes for debugging; they are not model chain-of-thought. See the [recognition testing plan](docs/recognition-testing-plan.md).

Exact identity comes first for price-sensitive items. Web- or marketplace-supported candidates can be offered for confirmation, but are never accepted automatically. “I don’t know” continues without a price instead of repeating the model question. Generic furniture is not asked for an irrelevant model. Visible uncertainty requests a targeted close-up; functionality, charging, accessories and hidden problems request text. The hard limits are two questions and three photos. Batteries, drinks cans, disposable bottles, and other no-resale items skip pricing and never expose a Sell route.

### Model configuration and evaluation

[agents/llm.py](agents/llm.py) centralizes model calls. The code defaults to `gpt-5.6-terra` for both vision and text; server-side `VREDI_MODEL_VISION` and `VREDI_MODEL_TEXT` environment variables can override those defaults. These are configured model identifiers, not a claim that Vredi has trained its own model.

1. **No marketplace pricing without exact identity.** `verify/identity_gate.py` blocks the comparable tools for identity-sensitive items until the type, make and model are confirmed. `verify/confidence_gate.py` then refuses unsupported precision when market evidence is thin.
2. **The basis is shown.** Prices distinguish local market, foreign market, web estimate, AI-only or unavailable. Listings/references are linked where available; AI-only prices do not pretend to have supporting listings.
3. **Uncertainty changes the result.** Thin markets widen the range. Rough fallbacks carry warnings; a rough range crossing 1,500 MKD returns unknown. Missing evidence is not by itself a reason to recycle.

Identification extracts structured attributes and unknowns before they enter the pipeline. Recognition and research use the remote API, not an offline model. The [benchmark](docs/pipeline-benchmark.md) measures category/route agreement against the team's fixture labels. It does not measure price accuracy: the manifest has no reference prices. No improvement claim should be inferred from passing unit tests or from price coverage alone.

## Visual references

The repository includes the original [Home](docs/design-preview-home.png), [follow-up question](docs/design-preview-question.png) and [result](docs/design-preview-result.png) design previews. **These are design references, not current application screenshots or proof that every pictured feature is implemented.**

The directory is the part of this project that cannot be copied from abroad. Every row was verified by phone.
The Vredi team contacted every listed source on 2026-09-20 and verified its public
contact route and the acceptance categories recorded in `directory/destinations.json`.
These are verified public details, not claims of partnership or endorsement.

## Running the app

The documented delivery path is Expo with the FastAPI backend. Native exports
validate JavaScript bundles; they are not signed store releases.

## Validation

Checks rerun locally on **22 September 2026** with model calls mocked (no paid evaluation):

| Check | Result |
|---|---|
| Backend pytest suite | 495 passed, 1 skipped; one dependency deprecation warning. |
| Mobile TypeScript check | Passed. |
| Mobile Node tests | 38 passed; Node module-type warnings. |
| Web production build | Passed. |

Run from the repository root:

```bash
uv run --python 3.12 --with-requirements requirements.txt pytest -q
```

Then from `mobile/`:

```bash
npm run typecheck
npm run test:camera
npm run export:native
```

The mobile test command covers camera, selection, valuation, impact and history helpers.
The missing battery photograph is excluded by the real-model benchmark until it
is supplied. Real-model evaluation is an explicit, paid opt-in
[benchmark command](docs/pipeline-benchmark.md), separate from pytest. Automated
checks do not establish recognition/price accuracy or physical-phone reliability.
Native bundle exports are not signed release builds; run the optional export
check above when preparing the mobile demo. See [tests](tests/) and the
[fixture manifest](tests/fixtures/basement/).

## Where the evidence is

| Evidence | Location and status |
|---|---|
| Problem interviews | [docs/interviews.md](docs/interviews.md): two recorded interviews. |
| Comparable provenance | [data/comparables/README.md](data/comparables/README.md): source and collection notes. |
| Destination records | [directory/README.md](directory/README.md) and [directory/destinations.json](directory/destinations.json): eight phone-verified public contact routes. |
| Native implementation and setup | [mobile/README.md](mobile/README.md). |
| Recognition evaluation plan | [docs/recognition-testing-plan.md](docs/recognition-testing-plan.md): plan, not completed evaluation results. |
| Independent testing | [docs/tested-by.md](docs/tested-by.md): team-reported testing summary. |
| AI-use disclosure | [docs/ai-usage.md](docs/ai-usage.md): development/runtime use, observed failures and limitations. |
| User and failure scenarios | [docs/scenarios.md](docs/scenarios.md): expected branches, code/test references and a real-run recording format. |
| Current pipeline | [docs/pipeline.md](docs/pipeline.md) and [diagram](docs/pipeline-hybrid.png): implementation walkthrough and decision rules. |
| Valuation and benchmark | [Hybrid policy](docs/hybrid-valuation.md), [listing validation](docs/comparable-validation.md) and [paired benchmark](docs/pipeline-benchmark.md). |
| Demo preparation | [docs/demo-notes.md](docs/demo-notes.md): presentation journey and explanation of price/impact evidence. |
| Environmental methodology | [docs/impact-method.md](docs/impact-method.md): integrated potential-impact scenarios, not measured outcomes. |

Expected scenarios describe code behavior; they are distinct from recorded real-phone or real-model observations.

## Related products

[Junker](https://www.junkerapp.it/en/junkerinternational/) provides local waste-sorting guidance and collection information. [Recycle Coach](https://www.recyclecoach.com/) offers sorting search and collection reminders. [Olio](https://olioapp.com/en/getting-started-on-olio/what-is-olio/) supports sharing and selling locally. These are useful references for actionable disposal and reuse flows, not integrations or partners of Vredi.

Vredi's focus is the household item's next step, combining photo identification, local asking-price evidence, reuse recommendations and recycling discovery.

## License

[MIT](LICENSE).
