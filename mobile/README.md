# Vredi — React Native frontend

This is the native Android/iOS frontend, built with React Native, Expo, and TypeScript. `web/` is the older Vite browser prototype; it is not used by this app.

## Run

Requirements: Node 22.13+, npm, `uv`, and `OPENAI_API_KEY` in the repository `.env`. The launcher requests Python 3.12 through `uv`; no existing `.venv` is required. Use an Expo Go version compatible with SDK 57, or a matching development build. For local iOS simulation, install Xcode and a simulator runtime. For Android simulation, start an Android emulator first.

```bash
cd mobile
npm ci
npm start
```

`npm start` starts both the local recognition API and Expo. It reuses an API already listening on `VREDI_API_PORT` when one is running. This avoids opening the camera successfully while silently leaving recognition offline.

### Live pipeline inspector

For real-object testing, set `VREDI_DEBUG_TRACE=true` in the repository `.env`
and restart `npm start`. Development scans then show a **Дијагностика** button
during processing and on question, result, and error screens. It reports the
actual completed/running/failed stages, structured identification, model and
request IDs, token counts when available, marketplace mode and query, comparable
evidence, price gate, route, durations, and sanitized error details.

The inspector is opt-in, keeps at most 50 traces in backend memory for 15
minutes, and never records the API key, authorization headers, encoded photo,
full prompts, or hidden model reasoning. Set the flag back to `false` outside
local testing. Full testing instructions live in
`docs/recognition-testing-plan.md`.

Open the displayed QR code in the compatible Expo Go app on a phone on the same network. For simulators:

```bash
npm run ios
# or
npm run android
```

Camera capture requires a physical device with a camera. The native library picker can also select an existing image. A resized full photo enters the backend scan pipeline; model credentials and marketplace integrations stay server-side.

To run only the backend manually from the repository root:

```bash
uv run --python 3.12 --with-requirements requirements.txt uvicorn api.main:app --host 127.0.0.1 --port 8000
```

During development, Metro forwards `/vredi-api/scan`, `/vredi-api/answer`, `/vredi-api/answer/photo`, and `/vredi-api/health` to the local backend. This works over the same LAN or Expo tunnel URL as the app, so the phone does not need access to a second port. Set `VREDI_API_PORT` when starting Expo if the local backend uses another port. The proxy caps upload size, concurrent pipeline calls, request frequency, and duration; it is a development convenience, not production authentication. A standalone build requires `EXPO_PUBLIC_API_URL` pointing to the deployed API origin. Never put an API key in an `EXPO_PUBLIC_` variable.

For object examples and failure branches, see [the scenario guide](../docs/scenarios.md).

## Implemented scope

- Native `View`, `Text`, `Pressable`, `ScrollView`, and image components. No WebView, HTML, CSS, or React DOM.
- Compact Macedonian home screen using warm filled surfaces and the supplied green/lime visual references.
- Native recycling map reached through a compact row below the scan action. It combines 1,459 public Pakomak containers with 251 Recycle.mk collection points, supports city/address/place search, and filters glass, plastic/cans, paper, vehicles, used oil, tires, and textiles. Dense locations are grouped until the user zooms in.
- Compact floating navigation with equal-width Home, Camera, and History destinations. Its focus capsule springs between taps, follows horizontal drags, and settles on the nearest option. On supported iOS 26+ devices it uses native Liquid Glass; other platforms receive a solid translucent fallback.
- Completed scans save their photo and result locally. History supports reopening, search, status filters, status changes and confirmed deletion, with an honest empty state and storage-error recovery.
- Full-screen animated loading tied to the request state: it holds below completion while analysis is pending, accelerates when the response arrives, and opens the next screen immediately after reaching 100%. Recovery-focused error and two-question flows are included.
- A full-screen camera embedded inside Vredi, with camera permission handling, flash, camera/library selection, cancellation, selected photo display, and Android pending-picker recovery.
- Continuous camera autofocus, a tap target for composing around the intended subject, and object selection before full-pipeline analysis after capture/library selection. Unknown objects, connection failures, and timeouts retain the photo and allow retry; canceling aborts stale requests.
- `POST /api/scan` either returns the complete result or the first focused question. Each question explicitly accepts text, a targeted photo, or either. Visible facts use photos; functionality, charging, accessories, and hidden problems use text. A scan uses at most two questions and three photos total.
- The result screen opens on the pipeline's recommendation and keeps valid alternatives available. Disposable packaging and other no-resale items omit Sell entirely. Sell has evidence-based pricing and listing text; Give away shows real public organizations with address/contact and clearly marks contacts that still require confirmation; Recycle requests foreground location only when opened and shows the nearest real Pakomak/Recycle.mk points on a compact map.
- Captured photos use an aspect-fit area measured above the review controls, so the full item stays visible instead of being cropped to the screen.
- The experimental contour and cloth blanket are disabled. Their source remains isolated for reference, but neither runs nor renders in the capture flow.
- Safe-area layout, scrollable content, scalable text, accessible button labels, and Android back navigation.
- Development-only screen gallery: question, sell, give away, recycle, busy, and error. Open **„Преглед на екраните · за развој“** at the bottom of home.
- All gallery screens display a design-preview banner. There are no invented prices, live listing links, destination contacts, or impact estimates.

## Integration boundary

`POST /api/scan` accepts a `photo` multipart field. The mobile app bounds the whole-object photo to 1600px and requested detail photos to 2400px; the backend enforces a 2400px maximum. An already-bounded JPEG is reused instead of being lossily encoded a second time. A response with `scan_id` and `question` opens the question UI and includes `input_kind`, `photo_target`, optional web- or marketplace-supported identity `suggestions`, question progress, and photo progress. Identity questions always provide an “I don’t know” choice. Text answers go to `POST /api/answer`; requested close-ups go to `POST /api/answer/photo`. For a photo answer the model receives the whole-object image followed by the close-up, never more than three images. Either endpoint may return the second and final question or a completed result. Every response is validated before entering UI state.

Pricing, comparable search, question resolution, routing, and listing generation now come from the merged backend pipeline. The mobile client only presents returned evidence.

### Local history

Completed scans automatically save their photo and full result in the app's document directory. This includes scans completed after a follow-up answer. History lists newest entries first; tapping one reopens the saved result without another API request. Saved estimates are labelled as historical.

History stays on this device across app restarts. It is not a cloud account or an album in the phone's Photos app; clearing app data or uninstalling the app removes it. Failed, cancelled and unfinished scans are not saved. Previous scans from before this feature cannot be recovered. A save failure offers a retry without hiding the successful result; unreadable entries produce a warning while healthy entries remain accessible.

Verified on 2026-09-20 in iPhone 17 Pro / iOS 26.5 simulator: a temporary native integration probe ran the real image resizing/upload and API flow, handled a follow-up answer when requested, saved a cup photo and returned result, and reloaded both from app documents. After removing the probe and terminating/reopening Expo Go, the History UI still listed the entry and reopened its saved result. This verifies simulator persistence; it does not establish physical-camera reliability. The test photo was [Coffee cup – beskaaret 2](https://commons.wikimedia.org/wiki/File:Coffee_cup_-_beskaaret_2.JPG), Øyvind Holmstad, CC0. No test harness or test image is shipped with the app.


Expo Camera in Expo Go does not expose coordinate-based optical focus. Tapping shows the intended subject while continuous autofocus remains enabled; the complete captured image is sent to cloud identification.

The gallery is a local design preview, **not a mock of the missing API contract**. Its yes/no buttons switch between sample outcomes only. It is available in development (`__DEV__`) and is not a production scan flow.


## Files

| File | Purpose |
|---|---|
| `App.tsx` | Navigation, library picker, and preview gallery |
| `src/camera-screen.tsx` | Embedded camera, autofocus, capture, and library handoff |
| `src/contour.ts`, `src/contour-core.ts` | Disabled experimental foreground-contour implementation |
| `src/cloth.ts`, `src/contour-blanket.tsx` | Disabled experimental cloth-overlay implementation |
| `src/pipeline.ts` | Resized upload, scan/answer requests, response types, and validation |
| `src/recycling-map.tsx` | Native Pakomak + Recycle.mk map, marker grouping, search, filters, directions, and source attribution |
| `src/result-recycling.tsx` | Foreground location, distance ranking, and the compact nearest-place result map |
| `metro.config.js` | Development proxy through the existing Expo connection |
| `scripts/start.mjs` | Starts the local recognition API and Expo together |
| `../api/main.py` | Complete photo → question/result and answer → result pipeline API |
| `src/screens.tsx` | Home, history, question, result variants, animated busy, error |
| `src/glass-tab-bar.tsx` | Liquid Glass navigation with a cross-platform fallback |
| `src/ui.tsx` | Shared buttons, icons, thumbnails, section labels |
| `src/styles.ts` | Native style tokens and layouts |
| `app.json` | App name and native permission descriptions |

## Checks

```bash
npm run typecheck
npm run test:camera
npm run export:native
```

The export command checks Android and iOS JavaScript/Hermes bundles. It does not compile an APK/IPA or verify device permissions.

Verified on 2026-09-20: TypeScript check, camera tests, and Android/iOS exports passed. In an iPhone 17 Pro simulator running iOS 26.5, the simplified home and native recycling map rendered 1,710 live locations from Pakomak and Recycle.mk. The simulator observation covers rendering, not physical-camera operation.

The merged pipeline has backend coverage for direct results, two-question continuation, ordered multi-image identity, photo-versus-text evidence enforcement, the three-photo cap, evidence-preserving pricing, listing validation, destinations, notices, and error translation. The mobile development proxy exposes that same scan/answer contract to Expo Go. The experimental contour overlay remains disabled.

Implementation references: [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/), [embedded camera](https://docs.expo.dev/versions/v57.0.0/sdk/camera/), [foreground location](https://docs.expo.dev/versions/v57.0.0/sdk/location/), [native maps](https://docs.expo.dev/versions/v57.0.0/sdk/map-view/), [image manipulation](https://docs.expo.dev/versions/v57.0.0/sdk/imagemanipulator/), [SVG](https://docs.expo.dev/versions/v57.0.0/sdk/svg/), [native image picker](https://docs.expo.dev/versions/v57.0.0/sdk/imagepicker/), [Liquid Glass](https://docs.expo.dev/versions/v57.0.0/sdk/glass-effect/), [safe areas](https://docs.expo.dev/versions/v57.0.0/sdk/safe-area-context/).


### Location card provenance

Public recycling locations on the map and in nearby result cards show the source-listed material category and a link to Pakomak or Recycle.mk. These feeds do not provide team verification records. The source category is not a guarantee that a particular scanned object is accepted; users are prompted to check the source rules before travelling. The selected map card scrolls on smaller screens, and missing addresses are labeled rather than invented.

Completed History entries open a status-specific local summary: sold items show the historical estimate (not a recorded sale price), given-away items show saved item details, and recycled items show their material/category. Undecided entries retain the complete result and its three options. Changing a status does not alter the saved AI result; resetting it to undecided restores the full result view.


### Impact cards and Home totals

Results and completed History details can show the saved API impact report for any selected circular action (sell, give or recycle). The current helper does not require that action to match the original recommendation, including for older saved reports. This is one potential scenario, not three independently calculated benefits. Cards display supplied numerical estimates and qualitative materials, with expandable explanations, reference products and source links. Reviewed smartphone, laptop and monitor proxies can include explicitly labelled representative material or factory-water estimates; they are never described as measurements of the scanned item. Missing values are omitted, not replaced by zero or model-generated guesses.

Home reloads local History whenever it mounts. It counts completed records and sums available matching estimates by metric ID and unit, excluding undecided and deleted records, with unavailable reports contributing no metrics. Counts are self-reported; totals remain potential estimates, not measured environmental savings. Repeated scans are distinct history records. Older entries without impact data contribute to completed-item counts but not numerical totals.
