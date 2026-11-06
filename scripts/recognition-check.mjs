// Runs the real shipped model against attributed public photographs. This is an
// exploratory smoke check, not an estimate of field accuracy. Expected known
// images may be conservatively rejected; any wrong accepted label fails the run.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { FLOWERS } from '../src/catalog.js';

const square = process.argv.includes('--square');
const requireCoverage = process.argv.includes('--require-coverage');
const outputIndex = process.argv.indexOf('--output');
const output = outputIndex >= 0 ? process.argv[outputIndex + 1]
  : square ? 'tests/recognition-square-results.json' : 'tests/recognition-results.json';
if (!output) throw new Error('--output requires a path');
const port = Number(process.env.RECOGNITION_TEST_PORT || 8068);
const baseURL = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
server.stdout.on('data', chunk => { serverOutput += chunk; });
server.stderr.on('data', chunk => { serverOutput += chunk; });
let browser;

try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(`Server failed: ${serverOutput}`);
    try { if ((await fetch(baseURL)).ok) { ready = true; break; } } catch {}
    await delay(100);
  }
  if (!ready) throw new Error(`Server did not start: ${serverOutput}`);
  browser = await chromium.launch({ channel: process.env.TEST_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage();
  const externalRequests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname)) externalRequests.push(request.url());
  });
  await page.goto(`${baseURL}/tests/recognition-harness.html`);
  await page.waitForFunction(() => typeof window.runRecognitionSmoke === 'function');
  const report = square ? await page.evaluate(async () => {
    const { createRecognizer, MODEL_INFO } = await import('/src/recognition/index.js');
    const { FLOWERS } = await import('/src/catalog.js');
    const recognizer = await createRecognizer();
    const manifest = await (await fetch('/tests/fixtures/recognition/manifest.json')).json();
    const results = [];
    try {
      for (const fixture of manifest) {
        const image = new Image();
        image.src = '/tests/fixtures/recognition/' + fixture.file;
        await image.decode();
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = side;
        canvas.getContext('2d').drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
          side, side, 0, 0, side, side);
        const start = performance.now();
        const result = await recognizer.identify(canvas);
        const sourceTaxon = fixture.query.split(' ').slice(0, 2).join(' ');
        const expected = FLOWERS.find(flower => flower.id === fixture.expected || flower.latin === sourceTaxon)?.id || null;
        results.push({ id: fixture.id, expected, originalCatalogId: fixture.expected,
          group: fixture.expected === null ? 'negative-control' : expected === null ? 'deferred-species' : 'catalog-species', actual: result.candidate?.id || null,
          status: result.status, reason: result.reason, elapsedMs: Math.round(performance.now() - start),
          pass: (result.candidate?.id || null) === expected, diagnostics: result.diagnostics });
      }
    } finally { recognizer.close(); }
    return { generatedAt: new Date().toISOString(), model: MODEL_INFO,
      note: 'Exploratory center-square preprocessing comparison, same fixtures; not a holdout or field accuracy estimate.', results };
  }) : await page.evaluate(() => window.runRecognitionSmoke());
  report.browser = await browser.version();
  report.preprocessing = square ? 'center-square before shipped recognizer' : 'shipped recognizer';
  report.externalRequests = externalRequests;
  const known = report.results.filter(result => result.expected !== null);
  const negatives = report.results.filter(result => result.expected === null);
  const wrongAccepted = report.results.filter(result => result.actual !== null && result.actual !== result.expected);
  const uncoveredSpecies = FLOWERS.filter(flower => !known.some(result => result.pass && result.actual === flower.id)).map(flower => flower.id);
  report.summary = {
    total: report.results.length,
    known: known.length, correctlyAccepted: known.filter(result => result.pass).length,
    knownRejected: known.filter(result => result.actual === null).length,
    negatives: negatives.length, negativesRejected: negatives.filter(result => result.actual === null).length,
    wrongAccepted: wrongAccepted.length,
    uncoveredSpecies,
    coverageStatus: uncoveredSpecies.length ? 'incomplete' : 'complete',
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  for (const result of report.results) {
    console.log(`${result.pass ? 'PASS' : result.actual === null ? 'REJECT' : 'WRONG'} ${result.id}: ${result.actual || result.reason || 'unknown'} (${result.elapsedMs} ms)`);
  }
  console.log(JSON.stringify(report.summary));
  if (uncoveredSpecies.length) console.warn(`COVERAGE INCOMPLETE: ${uncoveredSpecies.length} catalog species had no accepted photo in this small smoke set: ${uncoveredSpecies.join(', ')}`);
  console.log(`Report: ${output}. Small exploratory set; known rejections are reported, wrong unlocks fail the check.`);
  // Safety failures always fail. Full per-species coverage is a separate gate;
  // an expanded experimental catalog must not be reported as validated coverage.
  if (wrongAccepted.length || externalRequests.length || !known.some(result => result.pass) || (requireCoverage && uncoveredSpecies.length)) process.exitCode = 1;
} catch (error) {
  console.error(error); process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
