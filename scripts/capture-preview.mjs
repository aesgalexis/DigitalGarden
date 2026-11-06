// Capture the real empty collection in an isolated browser profile for the README.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = Number(process.env.PREVIEW_CAPTURE_PORT || 8069);
const baseURL = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
server.stdout.on('data', chunk => { output += chunk; });
server.stderr.on('data', chunk => { output += chunk; });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(output);
    try { if ((await fetch(baseURL)).ok) { ready = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(ready, 'Preview server must be available');
  browser = await chromium.launch({ channel: process.env.TEST_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(baseURL);
  await page.waitForFunction(() => document.querySelector('#open-camera')?.disabled === false);
  assert.equal(await page.locator('.flower-card').count(), 30);
  assert.equal(await page.locator('#found-count').innerText(), '0');
  await page.evaluate(() => document.fonts.ready);
  await mkdir('docs/images', { recursive: true });
  await page.screenshot({ path: 'docs/images/collection-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'docs/images/collection-mobile.png', fullPage: true });
  console.log('Saved clean desktop and mobile collection previews; no user data or simulated discoveries.');
} finally {
  await browser?.close();
  server.kill();
}
