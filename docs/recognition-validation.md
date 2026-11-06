# Recognition validation — 6 November 2026

## Current catalog: 30 flowers

All 30 names are exact scientific labels extracted from the shipped AIY Plants TFLite model. GBIF species matches and Spain record counts were refreshed on 6 November 2026. This validates label compatibility and the origin of rarity data, not botanical recognition accuracy.

The model and thresholds were **not changed** for the expanded catalog. Full image and 85% crop must agree; minimum per-view score is 0.75, mean 0.80 and margin 0.30. The complete set of model labels stays in competition. No photo leaves the local browser.

## Latest real-model smoke set

Executed using the production adapter, MediaPipe 0.10.21 and Chrome on Windows, with 57 public photographs. Twenty newly downloaded photos extend the original 37-image development set. Every catalog species has at least one labelled photo in the set. Labels come from Wikimedia source descriptions and were not independently reviewed by a botanist. We cannot rule out overlap with the model's original training data.

| Group | Photos | Correctly accepted | Rejected | Wrong accepted labels |
| --- | ---: | ---: | ---: | ---: |
| Catalog species | 46 | 15 | 31 | 0 |
| Out-of-catalog flowers and objects | 11 | — | 11 | 0 |
| Total | 57 | 15 | 42 | 0 |

Ten species have an accepted photo: sunflower, poppy, foxglove, marigold, daisy, calla lily, dahlia, cornflower, periwinkle and passionflower. The remaining **20 species have no accepted sample** in this set. A single accepted image does not establish a species-level success rate. A rejected sample does not show that the model can never recognise that species.

The unchanged conservative policy avoids forced matches but has substantial false negatives. The larger requested collection must therefore be described as experimental. **Do not advertise reliable recognition of 30 species or infer a field accuracy percentage from these results.** No wrong accepted label in 11 negative controls is not proof of a zero false-positive rate.

The fixture manifest retains its original expected IDs and source taxon queries. The harness resolves whether each photographed taxon belongs to the current catalog. For example, hibiscus and daffodil were negative controls in the earlier release but are catalog species now; their unchanged source labels are treated accordingly. No source label was changed to fit predictions.

All fixture files include author, source URL, licence and SHA-256 in `tests/fixtures/recognition/manifest.json`. Photographs include difficult non-flowering or cultivar examples; these have not been discarded. Runtime requests are recorded and must remain loopback-only.

## Reproduce and interpret the checks

```sh
npm ci
npm run test:recognition
npm run test:recognition:coverage
```

The first command runs the actual model through a temporary local server and writes `tests/recognition-results.json`. It fails on wrong accepted labels, external HTTP requests, runtime errors or no successful known matches. It prints `COVERAGE INCOMPLETE` and all uncovered species. The separate coverage command also fails when any species has no accepted sample; **that gate is currently failing**. This distinction is explicit so a successful safety smoke run cannot be mistaken for complete recognition coverage.

The current recorded run is [recognition-validation.json](recognition-validation.json). Use `python scripts/recognition-fixtures.py --catalog` to download missing openly licensed fixture photos. Existing files are retained; the committed manifest and hashes, rather than future search ordering, define the reproducible set. The test UI is `tests/recognition-harness.html`.

## Earlier release, 5 November 2026

The earlier catalog contained only four flowers, selected after an exploratory eight-species comparison. Its 37-image run accepted nine of 12 catalog photos, rejected three, and rejected all 25 out-of-catalog controls. Those numbers **do not apply to the expanded catalog**.

The initial policy (per-view 0.80, mean 0.85, margin 0.30) accepted five of 16 known photos in the first 22-image set. Scores were adjusted on that development set to 0.75/0.80/0.30, adding three correct accepts. A further 15 photos were then evaluated. Catalog selection also used those results, so the set was never an independent final-product benchmark. A square-crop experiment did not improve the accepted total.

Earlier evidence is retained in `tests/recognition-baseline.json`, `tests/recognition-square-results.json`, `docs/recognition-development-catalog8.json` and `docs/recognition-validation-2026-11-05.json`. These are historical snapshots, not current coverage claims.

## Application checks, separate from model recognition

`npm test`: storage transactions/repeats/concurrency/quota failures, camera permission cancellation and full-frame capture, catalog uniqueness, embedded model-label membership and recognition policy.

`npm run test:browser`: installed Chrome, a virtual camera and a controlled recognition adapter. Actual camera frames, IndexedDB and CSS transforms are used. Checks include confirmation, photo persistence after reload, repeat preservation, 180-degree flips, camera release, permission denial, missing camera, recognition failure, storage failure/retry, English UI/errors, 30 cards, eight desktop columns, smaller coins, neutral/hover/focus rarity borders and responsive widths. This does not measure the model's accuracy. Snapshot: [browser-validation.json](browser-validation.json).

## Next validation work

- Independent, botanically reviewed photo sets for each species; close-ups, distant views, varied backgrounds and lighting.
- More hard negatives: related species, artificial flowers, printed images and household objects.
- Real capture sessions and performance checks on physical Android and iOS devices.
- Diagnose the 20 uncovered species before making reliability claims. Do not force confidence or silently relabel negative controls.
