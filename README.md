# DigitalGarden

A minimal collection of real flowers: photograph → identify → confirm → unlock a circle. Tap a discovered flower to flip its coin and reveal your original photograph.

An independent experiment inspired by [mbarbosa1 and Sofi's original concept](https://github.com/mbarbosa1/DigitalGarden). No virtual garden, currency, missions, plant care, accounts or social features.

**Early prototype:** the collection contains 30 flowers, but recognition coverage is incomplete. The interface works; reliable identification of all 30 species has not been established. See the [validation results](docs/recognition-validation.md).

![DigitalGarden's current 30-flower collection, before any discoveries](docs/images/collection-desktop.png)

[Mobile view](docs/images/collection-mobile.png)

## Run locally

```sh
npm start
```

Open **http://127.0.0.1:4173**. There is no build step or application backend; the model and runtime are included. A static server also works:

```sh
python -m http.server 4173
```

Camera access requires **HTTPS or localhost**, a supported browser and camera permission. A phone opening an ordinary HTTP LAN address cannot use the camera. There is no file picker or gallery fallback.

## Collection and interaction

- **30 flowers**, with English common names and scientific names. Existing discovery IDs and IndexedDB photos are preserved.
- Smaller circular coins: **eight per row on desktop**, six on tablets, four on most phones and three on narrow phones.
- Neutral borders by default. Rarity colours appear on hover, keyboard focus or an active touch; the reverse face follows the same behaviour.
- Discovered coins flip 180 degrees to the saved photo. Keyboard operation and reduced motion are supported.
- The integrated camera prefers the rear camera and never requests audio. Tracks stop on capture, close or when the page becomes hidden.
- The original capture is a full-resolution **video frame encoded as PNG**, not the sensor's maximum-resolution JPEG. Analysis alone uses smaller images.
- IndexedDB stores the photo Blob, species ID, discovery date, latest sighting and capture count. Repeated sightings preserve the first representative photograph. A failed transaction never unlocks a flower.
- All application text, accessibility labels, camera/storage errors and displayed dates are English.

## Catalog and rarity

All 30 scientific names are verified against the **actual label map packaged in the shipped model**. This means the model can output these labels; it does **not** establish reliable recognition of every species. The expanded catalog remains experimental. Some species were deliberately excluded from the earlier four-flower release because their sample photos were often rejected; they are now present in the requested larger collection, without relaxing acceptance thresholds.

The catalog includes poppy, foxglove, marigold, sunflower, daisy, calla lily, bluebell, bird of paradise, hibiscus, daffodil, lavender, cowslip, primrose, violet, pansy, wood anemone, hepatica, columbine, coneflower, cosmos, dahlia, yellow iris, martagon lily, cornflower, forget-me-not, snapdragon, periwinkle, passionflower, buttercup and Herb-Robert.

Rarity is a reproducible **frequency-of-records proxy**, not abundance, conservation status or random odds:

| Level | GBIF records in Spain | Hover border |
| --- | ---: | --- |
| Common | ≥ 10,000 | Green |
| Uncommon | 1,000–9,999 | Blue |
| Rare | < 1,000 | Violet |

Each entry in `src/catalog-data.js` records the exact GBIF species match, accepted taxon key, count, source URL and snapshot date. GBIF observations have geographic, sampling and cultivated-plant biases. A common garden flower can have few records. Refresh deliberately with `python scripts/catalog-snapshot.py` (network access required); the app never contacts GBIF.

## Recognition

The product's adapter, catalog and rejection policy are separate from the open model and runtime. **Google AIY Plants V1** contains 2,102 labels. **MediaPipe Tasks Vision 0.10.21** runs it locally via WASM. The model is **5,056,146 bytes**; initial model plus selected runtime is approximately **15 MB**, before HTTP compression/caching. See [sources, pinned versions and licences](models/README.md).

No photo is uploaded to an identification service. All runtime assets are served locally from this repository. There is no service worker or guaranteed offline availability.

A full view and an 85% central crop must agree on the same catalog species. Each top score must be ≥ 0.75, their mean ≥ 0.80, and each margin over the runner-up ≥ 0.30. All model labels, including background and out-of-catalog species, stay in competition. Weak or inconsistent results return `unknown`; failures never return simulated predictions. Scores are **not calibrated probabilities of botanical correctness**. The loader verifies model size and SHA-256.

## Architecture

| File | Responsibility |
| --- | --- |
| `app.js` | Collection, confirmation and interface states |
| `src/camera.js` | Camera permissions, native frame capture and stream lifecycle |
| `src/storage.js` | Atomic IndexedDB persistence |
| `src/catalog.js`, `src/catalog-data.js` | Species, icons and documented rarity |
| `src/recognition/index.js` | Model/runtime adapter and image analysis |
| `src/recognition/policy.js` | Acceptance/rejection without UI dependencies |
| `models/` | Pinned model, runtime, label map and licences |

## Verification

```sh
npm ci
npm test
npm run test:browser
npm run test:recognition
npm run test:recognition:coverage
```

- Node checks storage, concurrency, camera cancellation, rejection policy, 30 unique catalog entries and membership in the shipped label map.
- Browser checks use installed Chrome, a virtual camera and controlled recognition to test the real UI/IndexedDB. They check eight desktop columns, coin size, rarity visibility, English interface/errors, persisted photos, repeated sightings, transaction failures, camera failures and responsive layouts. These are **not accuracy tests**.
- The real model smoke set contains **57 attributed public photographs**. It accepted 15 of 46 catalog photos, rejected 31, and rejected all 11 out-of-catalog controls. No wrong label was accepted in this small set. **20 of the 30 species have no accepted sample yet.** This is incomplete coverage, not a validated 30-species identifier.
- The regular recognition check fails on wrong accepted labels, external requests, runtime errors or no successful catalog matches. It prominently reports incomplete coverage. The separate **coverage command intentionally exits with failure until every species has an accepted sample**. Passing the regular smoke check does not imply passing coverage.

Results, historical evidence and limits: [recognition validation](docs/recognition-validation.md). Use `TEST_BROWSER_CHANNEL=msedge` for installed Edge. Fixture authors, licences and checksums are in `tests/fixtures/recognition/manifest.json`. Add missing catalog test photos with `python scripts/recognition-fixtures.py --catalog`; there is no upload path in the product.

## Limits and pending work

- Recognition remains experimental. Similar species, hybrids, unfamiliar objects and poor photos can be misidentified or rejected. User confirmation reduces errors without guaranteeing correctness.
- More independent flowering close-ups, difficult negatives and field validation are needed, especially for the 20 species without an accepted smoke sample. Thresholds were not lowered to make the expansion appear successful.
- Automated testing uses desktop Chrome. Physical cameras, Safari iOS, Android and low-memory devices remain unverified.
- Emoji are approximate, sometimes repeated, and platform dependent.
- Data stays in the current browser/origin. Clearing site data, private browsing or storage eviction can remove the collection. There is no sync or backup.
- Legacy timestamp-only `localStorage` remains untouched, but does not unlock flowers because it has no photos.
- Camera-only input cannot prove the subject is a physical flower: someone could photograph a screen or print.

This fork is an independent web prototype. It has not been merged into or contributed back to the original repository.
