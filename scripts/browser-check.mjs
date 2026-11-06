// End-to-end app checks use a fake physical camera and a deterministic recognition
// adapter. These checks validate the camera/storage/UI flow, NOT model accuracy.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = Number(process.env.TEST_PORT || 8067);
const baseURL = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += chunk; });
server.stderr.on('data', chunk => { serverOutput += chunk; });
const results = [];
let browser;
let activePage;

async function check(name, run) {
  await run();
  results.push({ name, status: 'passed' });
  console.log(`PASS ${name}`);
}

async function poll(fn, message, timeout = 10_000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await fn()) return;
    await delay(100);
  }
  throw new Error(message);
}

async function discoveries(page) {
  return page.evaluate(async () => {
    const { listDiscoveries } = await import('/src/storage.js');
    return Promise.all((await listDiscoveries()).map(async record => ({
      ...record,
      photo: { size: record.photo.size, type: record.photo.type },
      digest: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await record.photo.arrayBuffer()))).join(','),
      dimensions: await createImageBitmap(record.photo).then(image => {
        const size = { width: image.width, height: image.height }; image.close(); return size;
      }),
    })));
  });
}

async function prepare(page, mode = 'match') {
  await page.addInitScript(({ mode }) => {
    window.__recognitionMode = mode;
    window.__stoppedCameraTracks = 0;
    if (navigator.mediaDevices?.getUserMedia) {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        const stream = await original(constraints);
        for (const track of stream.getTracks()) {
          const stop = track.stop.bind(track);
          track.stop = () => { window.__stoppedCameraTracks++; stop(); };
        }
        return stream;
      };
    }
  }, { mode });
  await page.route('**/src/recognition/index.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `import { FLOWERS } from '../catalog.js';
      export async function createRecognizer() {
        return { async identify() {
          if (window.__recognitionMode === 'error') throw new Error('Test model unavailable');
          if (window.__recognitionMode === 'unknown') return { status: 'unknown', reason: 'insufficient-confidence', diagnostics: {} };
          return { status: 'match', candidate: FLOWERS[0], confidence: 0.99, diagnostics: {} };
        }, close() {} };
      }`,
  }));
  await page.goto(baseURL);
  await page.locator('#open-camera').waitFor();
}

async function openAndCapture(page) {
  await page.locator('#open-camera').click();
  await page.waitForFunction(() => {
    const video = document.querySelector('#camera-video');
    return video?.videoWidth > 0 && video?.readyState >= 2;
  });
  const dimensions = await page.locator('#camera-video').evaluate(video => ({ width: video.videoWidth, height: video.videoHeight }));
  await page.locator('#capture-photo').click();
  return dimensions;
}

try {
  await mkdir('test-results', { recursive: true });
  await poll(async () => {
    try { return (await fetch(baseURL)).ok; } catch { return false; }
  }, `Test server did not start: ${serverOutput}`);
  browser = await chromium.launch({
    channel: process.env.TEST_BROWSER_CHANNEL || 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  activePage = page;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await prepare(page);

  await check('Mobile collection is camera-only and fits viewport', async () => {
    assert.equal(await page.locator('input[type=file]').count(), 0);
    assert.equal(await page.locator('#flower-grid .flower-card').count(), 30);
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.equal(await page.locator('#open-camera').innerText(), 'Photograph a flower');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: 'test-results/mobile-collection.png', fullPage: true });
  });

  let first;
  await check('New camera capture requires confirmation and stores the full-resolution photo', async () => {
    const frame = await openAndCapture(page);
    await page.locator('#confirm-discovery').waitFor({ state: 'visible' });
    assert.equal((await discoveries(page)).length, 0);
    await page.locator('#confirm-discovery').click();
    await poll(async () => (await discoveries(page)).length === 1, 'Discovery was not saved');
    [first] = await discoveries(page);
    assert.equal(first.captureCount, 1);
    assert.ok(first.dimensions.width >= frame.width && first.dimensions.height >= frame.height,
      'Stored capture must preserve the source camera resolution');
    assert.ok(first.photo.size > 0);
    assert.ok(Number.isFinite(Date.parse(first.discoveredAt)));
  });

  await check('Unlocked coin flips to the saved photograph and persists after reload', async () => {
    const card = page.locator(`#flower-grid .flower-card[data-species-id="${first.speciesId}"]`);
    await card.click();
    assert.equal(await card.getAttribute('aria-pressed'), 'true');
    const photo = card.locator('.coin-back img');
    assert.ok(await photo.evaluate(image => image.complete && image.naturalWidth > 0));
    await page.waitForTimeout(750); // Capture the settled reverse face, not mid-flip.
    const geometry = await card.evaluate(button => {
      const coin = getComputedStyle(button.querySelector('.coin'));
      const back = getComputedStyle(button.querySelector('.coin-back'));
      const front = getComputedStyle(button.querySelector('.coin-front'));
      const matrix = new DOMMatrixReadOnly(coin.transform);
      return { m11: matrix.m11, m22: matrix.m22, m33: matrix.m33,
        backface: back.backfaceVisibility, frontface: front.backfaceVisibility,
        transformStyle: coin.transformStyle };
    });
    assert.ok(geometry.m11 < -0.99 && geometry.m22 > 0.99 && geometry.m33 < -0.99,
      'Coin must visibly rotate 180 degrees around its vertical axis');
    assert.equal(geometry.backface, 'hidden');
    assert.equal(geometry.frontface, 'hidden');
    assert.equal(geometry.transformStyle, 'preserve-3d');
    await page.screenshot({ path: 'test-results/mobile-discovery.png', fullPage: true });
    await card.click();
    assert.equal(await card.getAttribute('aria-pressed'), 'false');
    await page.reload();
    const restored = page.locator(`#flower-grid .flower-card.found[data-species-id="${first.speciesId}"]`);
    await restored.waitFor();
    assert.equal(await page.locator('#found-count').innerText(), '1');
    assert.equal(await restored.getAttribute('aria-pressed'), 'false');
    assert.equal((await discoveries(page))[0].digest, first.digest);
  });

  await check('Repeated capture increments sightings and preserves representative photo and date', async () => {
    await openAndCapture(page);
    await page.locator('#confirm-discovery').waitFor({ state: 'visible' });
    await page.locator('#confirm-discovery').click();
    await poll(async () => (await discoveries(page))[0]?.captureCount === 2, 'Repeated capture was not recorded');
    const records = await discoveries(page);
    assert.equal(records.length, 1);
    assert.equal(records[0].digest, first.digest);
    assert.equal(records[0].discoveredAt, first.discoveredAt);
  });

  await check('Unknown image cannot unlock a circle', async () => {
    await page.evaluate(() => { window.__recognitionMode = 'unknown'; });
    await openAndCapture(page);
    await page.locator('#retake-photo').waitFor({ state: 'visible' });
    assert.ok(await page.locator('#confirm-discovery').isHidden());
    assert.equal((await discoveries(page))[0].captureCount, 2);
    await page.locator('#close-camera').click();
  });

  await check('Recognition failure cannot offer confirmation or change discoveries', async () => {
    await page.evaluate(() => { window.__recognitionMode = 'error'; });
    await openAndCapture(page);
    await page.locator('#camera-status.error').waitFor({ state: 'visible' });
    assert.ok(await page.locator('#confirm-discovery').isHidden());
    assert.equal((await discoveries(page))[0].captureCount, 2);
    await page.locator('#retake-photo').waitFor({ state: 'visible' });
    await page.locator('#close-camera').click();
  });

  await check('IndexedDB write failure keeps circle locked and confirmation can be retried', async () => {
    const isolated = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const limited = await isolated.newPage();
    await limited.addInitScript(() => {
      window.__allowWrites = false;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (!window.__allowWrites && this.name === 'discoveries') throw new DOMException('Full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await prepare(limited);
    await openAndCapture(limited);
    await limited.locator('#confirm-discovery').waitFor({ state: 'visible' });
    await limited.locator('#confirm-discovery').click();
    await limited.locator('#camera-status.error').waitFor({ state: 'visible' });
    assert.equal((await discoveries(limited)).length, 0);
    assert.equal(await limited.locator('#flower-grid .flower-card.found').count(), 0);
    assert.ok(await limited.locator('#confirm-discovery').isEnabled());
    await limited.evaluate(() => { window.__allowWrites = true; });
    await limited.locator('#confirm-discovery').click();
    await poll(async () => (await discoveries(limited)).length === 1, 'Retry did not save the capture');
    await isolated.close();
  });

  await check('Closing the camera stops media tracks', async () => {
    const before = await page.evaluate(() => window.__stoppedCameraTracks);
    await page.locator('#open-camera').click();
    await page.waitForFunction(() => document.querySelector('#camera-video')?.videoWidth > 0);
    await page.locator('#close-camera').click();
    assert.ok(await page.evaluate(before => window.__stoppedCameraTracks > before, before));
  });

  await check('Camera denial gives a recoverable error without a file-picker fallback', async () => {
    const denied = await context.newPage();
    await denied.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
    });
    await denied.goto(baseURL);
    await denied.locator('#open-camera').click();
    await denied.locator('#camera-status.error').waitFor({ state: 'visible' });
    assert.match(await denied.locator('#camera-status').innerText(), /Allow camera access/);
    assert.equal(await denied.locator('input[type=file]').count(), 0);
    await denied.locator('#close-camera').click();
    await denied.close();
  });

  await check('Browser without camera support keeps collection usable and has no upload fallback', async () => {
    const unsupported = await context.newPage();
    await unsupported.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    });
    await unsupported.goto(baseURL);
    await unsupported.locator('#open-camera').click();
    await unsupported.locator('#camera-status.error').waitFor({ state: 'visible' });
    assert.match(await unsupported.locator('#camera-status').innerText(), /HTTPS|compatible/);
    assert.equal(await unsupported.locator('input[type=file]').count(), 0);
    await unsupported.locator('#close-camera').click();
    assert.ok(await unsupported.locator('#flower-grid .flower-card').count() > 0);
    await unsupported.close();
  });

  await check('Desktop layout fits and has no uncaught browser exceptions', async () => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const positions = await page.locator('.flower-card').evaluateAll(cards => cards.map(card => {
      const box = card.querySelector('.coin').getBoundingClientRect();
      return { top: Math.round(box.top), width: box.width };
    }));
    assert.equal(positions.filter(position => position.top === positions[0].top).length, 8);
    assert.ok(positions.every(position => position.width <= 112));
    assert.deepEqual(errors, []);
    await page.screenshot({ path: 'test-results/desktop-collection.png', fullPage: true });
  });
  await check('Rarity borders stay neutral until hover or keyboard focus', async () => {
    const card = page.locator('.flower-card').first();
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.activeElement?.blur());
    const borderColor = () => card.locator('.coin-front').evaluate(face => getComputedStyle(face).borderColor);
    await page.waitForTimeout(180);
    const neutral = await borderColor();
    assert.equal(neutral, 'rgb(216, 223, 213)');
    await card.hover();
    await page.waitForTimeout(180);
    assert.notEqual(await borderColor(), neutral);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(180);
    assert.equal(await borderColor(), neutral);
    await page.keyboard.press('Tab');
    await card.focus();
    await page.waitForTimeout(180);
    assert.notEqual(await borderColor(), neutral);
    await page.locator('.collection-header h1').click();
  });
  await check('Collection fits narrow phones and tablet widths', async () => {
    for (const width of [320, 360, 768]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal overflow at ${width}px`);
      const cameraButton = await page.locator('#open-camera').boundingBox();
      assert.ok(cameraButton.width >= 44 && cameraButton.height >= 44);
      assert.ok(cameraButton.x >= 0 && cameraButton.x + cameraButton.width <= width);
    }
    await page.setViewportSize({ width: 320, height: 700 });
    await page.screenshot({ path: 'test-results/narrow-collection.png', fullPage: true });
  });
  console.log(`${results.length} browser checks passed (recognition mocked; camera and IndexedDB real).`);
} catch (error) {
  await activePage?.screenshot({ path: 'test-results/browser-failure.png', fullPage: true }).catch(() => {});
  results.push({ name: 'Browser run', status: 'failed', error: error.stack });
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile('test-results/browser-results.json', JSON.stringify({
    generatedAt: new Date().toISOString(), recognition: 'mocked adapter; does not measure model accuracy', results,
  }, null, 2));
  await browser?.close();
  server.kill();
}
