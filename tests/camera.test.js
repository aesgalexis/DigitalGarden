import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera, CameraError } from '../src/camera.js';

function video(overrides = {}) {
  return { srcObject: null, play: async () => {}, videoWidth: 1920, videoHeight: 1080, readyState: 4, ...overrides };
}
function stream() {
  const track = { stopped: false, stop() { this.stopped = true; } };
  return { track, getTracks: () => [track] };
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('camera requests rear-facing video without microphone and stops all tracks', async () => {
  const source = stream(); let constraints;
  const target = video();
  const camera = new Camera(target, { mediaDevices: { getUserMedia: async request => { constraints = request; return source; } } });
  assert.equal(await camera.start(), true);
  assert.equal(constraints.audio, false);
  assert.equal(constraints.video.facingMode.ideal, 'environment');
  assert.equal(target.srcObject, source);
  camera.stop();
  assert.equal(source.track.stopped, true);
  assert.equal(target.srcObject, null);
});

test('late permission resolution after closing cannot reactivate camera', async () => {
  const request = deferred(); const source = stream(); const target = video();
  const camera = new Camera(target, { mediaDevices: { getUserMedia: () => request.promise } });
  const starting = camera.start();
  camera.stop();
  request.resolve(source);
  assert.equal(await starting, false);
  assert.equal(source.track.stopped, true);
  assert.equal(target.srcObject, null);
});

test('superseded permission request stops its stream without replacing newer camera', async () => {
  const request = deferred(); const oldSource = stream(); const newSource = stream(); const target = video(); let calls = 0;
  const camera = new Camera(target, { mediaDevices: { getUserMedia: () => ++calls === 1 ? request.promise : Promise.resolve(newSource) } });
  const first = camera.start();
  assert.equal(await camera.start(), true);
  request.resolve(oldSource);
  assert.equal(await first, false);
  assert.equal(oldSource.track.stopped, true);
  assert.equal(newSource.track.stopped, false);
  assert.equal(target.srcObject, newSource);
  camera.stop();
});

test('camera denied and unsupported states have actionable errors', async () => {
  const denied = new Camera(video(), { mediaDevices: { getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError'); } } });
  await assert.rejects(denied.start(), error => error instanceof CameraError && /Allow camera access/.test(error.message));
  const unsupported = new Camera(video(), { mediaDevices: null });
  await assert.rejects(unsupported.start(), /HTTPS|compatible/);
});

test('failed video playback releases the opened camera', async () => {
  const source = stream();
  const camera = new Camera(video({ play: async () => { throw new Error('Cannot play'); } }), { mediaDevices: { getUserMedia: async () => source } });
  await assert.rejects(camera.start(), /start the camera preview/);
  assert.equal(source.track.stopped, true);
  assert.equal(camera.stream, null);
});

test('capture preserves the complete native camera frame as PNG', async () => {
  const originalDocument = globalThis.document;
  const source = stream(); const target = video(); const expected = new Blob(['camera pixels'], { type: 'image/png' });
  let drawArgs; let imageType;
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: (...args) => { drawArgs = args; } }), toBlob: (done, type) => { imageType = type; done(expected); } };
  globalThis.document = { createElement: name => { assert.equal(name, 'canvas'); return canvas; } };
  const camera = new Camera(target, { mediaDevices: { getUserMedia: async () => source } });
  try {
    await camera.start();
    const result = await camera.capture();
    assert.equal(canvas.width, 1920); assert.equal(canvas.height, 1080);
    assert.deepEqual(drawArgs, [target, 0, 0]);
    assert.equal(imageType, 'image/png');
    assert.equal(result.photo, expected);
    assert.ok(Number.isFinite(Date.parse(result.capturedAt)));
  } finally {
    camera.stop(); globalThis.document = originalDocument;
  }
});

test('camera cannot capture before a frame is available', async () => {
  const source = stream();
  const camera = new Camera(video({ videoWidth: 0, readyState: 1 }), { mediaDevices: { getUserMedia: async () => source } });
  await camera.start();
  await assert.rejects(camera.capture(), /camera is ready/);
  camera.stop();
});
