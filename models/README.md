# Local model and runtime

The application sends no photographs to an inference service. Model and runtime
are served from this repository. There are no credentials or CDN imports.

## AIY Plants V1, TFLite deployment version 3

- Creator: Google; MobileNetV2 trained on the iNaturalist 2017 competition subset.
- 2,101 plant species plus background (`None` in the packaged English labels).
- Model: `aiy-plants-v1.tflite`, **5,056,146 bytes**; quantized uint8 input.
- SHA-256: `9ff2cc02d066fc266045ce299f04fb76907d9313d576881b61c255aa19433521`.
- Model license: Apache-2.0, confirmed by the [original TensorFlow model card](https://github.com/tensorflow/tfhub.dev/blob/master/assets/docs/google/models/aiy/vision/classifier/plants_V1/1.md).
- [TFLite v3 card](https://github.com/tensorflow/tfhub.dev/blob/master/assets/docs/google/models/aiy/vision/classifier/plants_V1/lite/3.md), including the label-mapping bug fixes in versions 2 and 3.
- [Canonical Google artifact](https://storage.googleapis.com/visionkit/aiy/classifier/natural_world_plants_V1/2/quantized_input_uint8/757aba121fe453b375e0c3b40999f5523caead01-model-with-metadata.tflite).
- Initial download was from the [Apache-2.0 Android example mirror](https://github.com/Rishit-dagli/ML-with-Android-11/blob/master/Trained%20Models/lite-model_aiy_vision_classifier_plants_V1_3.tflite); canonical checksum was subsequently verified.

The English scientific label map is packaged in the model's metadata. MediaPipe
reads this metadata, including the model's preprocessing. Never substitute the
old external CSV by index: v3 fixed metadata mapping. Never remove or renormalize
the background score. The engine keeps all model classes in competition and then
applies the application's supported catalog and rejection policy.

## MediaPipe Tasks Vision

- Google `@mediapipe/tasks-vision@0.10.21`, Apache-2.0.
- `mediapipe/vision_bundle.mjs`, `mediapipe/wasm/*` are unmodified files from that
  exact npm release, downloaded via jsDelivr. Source: [MediaPipe](https://github.com/google-ai-edge/mediapipe).
- Apache-2.0 text is in `LICENSE-APACHE-2.0.txt`.
- SIMD WASM is 9,574,032 bytes; the non-SIMD compatibility binary is 9,448,638
  bytes. The browser selects one. Initial transfer is roughly 15 MB including
  model and runtime, before HTTP compression/caching; this is not a 5 MB app.
- [Browser API documentation](https://developers.google.com/edge/mediapipe/solutions/vision/image_classifier).

The model is not a botanical verification service. In particular it must not be
used to establish whether a plant is edible, poisonous, or medicinal.

## Validation

`../tests/recognition-harness.html` executes the genuine browser model on public,
attributed photos in `../tests/fixtures/recognition/manifest.json`. These photos
have their own licenses, authors and source links; they are test assets only.
`../scripts/recognition-fixtures.py` can resume/reproduce their download.

Rejection thresholds live in `../src/recognition/policy.js`. Scores are quantized
model outputs, not calibrated probabilities of correctness. Two crops are not
independent evidence. The small exploratory smoke set is not a held-out accuracy
benchmark and does not establish a zero false-positive rate in the real world.
