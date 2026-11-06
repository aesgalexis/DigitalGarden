import { decideRecognition } from './policy.js';

const MODEL_URL = new URL('../../models/aiy-plants-v1.tflite', import.meta.url);
const RUNTIME_URL = new URL('../../models/mediapipe/vision_bundle.mjs', import.meta.url);
const WASM_URL = new URL('../../models/mediapipe/wasm', import.meta.url);
export const MODEL_INFO = Object.freeze({
  id: 'google-aiy-plants-v1-3', bytes: 5056146,
  sha256: '9ff2cc02d066fc266045ce299f04fb76907d9313d576881b61c255aa19433521',
  runtime: '@mediapipe/tasks-vision@0.10.21',
});

export async function createRecognizer({ onProgress = () => {} } = {}) {
  onProgress('Preparing local recognition…');
  const [{ FilesetResolver, ImageClassifier }, response] = await Promise.all([
    import(RUNTIME_URL.href), fetch(MODEL_URL),
  ]);
  if (!response.ok) throw new Error(`Model unavailable (${response.status})`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== MODEL_INFO.bytes) throw new Error('Invalid model size');
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== MODEL_INFO.sha256) throw new Error('Model integrity check failed');
  onProgress('Loading the flower model…');
  const vision = await FilesetResolver.forVisionTasks(WASM_URL.href);
  const classifier = await ImageClassifier.createFromOptions(vision, {
    baseOptions: { modelAssetBuffer: new Uint8Array(buffer), delegate: 'CPU' },
    runningMode: 'IMAGE', maxResults: 5, displayNamesLocale: 'en', scoreThreshold: 0,
  });
  let closed = false;
  return {
    async identify(image) {
      if (closed) throw new Error('Recognizer is closed');
      const width = image.videoWidth || image.naturalWidth || image.width;
      const height = image.videoHeight || image.naturalHeight || image.height;
      if (!(width >= 224 && height >= 224)) return { status: 'unknown', candidate: null, reason: 'image-too-small' };
      const canvas = document.createElement('canvas');
      canvas.width = 224;
      canvas.height = 224;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Canvas unavailable');
      const views = [];
      // Compare the whole image with an 85% central crop; disagreement rejects.
      // No class allowlist: 2,102 plant labels remain in the competition.
      for (const fraction of [1, 0.85]) {
        context.drawImage(image, width * (1 - fraction) / 2, height * (1 - fraction) / 2,
          width * fraction, height * fraction, 0, 0, 224, 224);
        const result = classifier.classify(canvas);
        views.push((result.classifications[0]?.categories || []).map(category => ({
          label: category.displayName || category.categoryName,
          score: category.score,
        })));
        // Yield so capture status can paint before the second CPU pass.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      return decideRecognition(views);
    },
    close() { if (!closed) classifier.close(); closed = true; },
  };
}
