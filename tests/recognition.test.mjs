import test from 'node:test';
import assert from 'node:assert/strict';
import { decideRecognition } from '../src/recognition/policy.js';
import { FLOWERS, rarityForCount } from '../src/catalog.js';
import { readFile } from 'node:fs/promises';

const predictions = (label = 'Helianthus annuus', score = .95, second = .03) => [
  { label, score }, { label: 'Taraxacum officinale', score: second },
];
test('catalog has unique species/IDs and rarity derives from recorded frequency', () => {
  assert.equal(FLOWERS.length, 30);
  assert.equal(new Set(FLOWERS.map(f => f.id)).size, FLOWERS.length);
  assert.equal(new Set(FLOWERS.map(f => f.latin)).size, FLOWERS.length);
  for (const flower of FLOWERS) {
    assert.equal(flower.rarity, rarityForCount(flower.frequency.count));
    assert.match(flower.frequency.source, /^https:\/\/api.gbif.org\//);
  }
});

test('every catalog species exists in the shipped model label map', async () => {
  const labels = new Set(JSON.parse(await readFile(new URL('../models/plant-labels.json', import.meta.url), 'utf8')));
  for (const flower of FLOWERS) assert.ok(labels.has(flower.latin), flower.latin);
});
test('two strong consistent views produce a candidate to confirm', () => {
  const result = decideRecognition([predictions(), predictions(undefined, .92)]);
  assert.equal(result.status, 'match');
  assert.equal(result.candidate.id, 'sunflower');
});
test('high confidence outside catalog is rejected, not replaced by a catalog runner-up', () => {
  const outside = [{ label: 'Rosa canina', score: .99 }, ...predictions(undefined, .005, .003)];
  assert.equal(decideRecognition([outside, outside]).reason, 'outside-catalog');
});
test('disagreement between full frame and crop rejects', () => {
  assert.equal(decideRecognition([predictions(), predictions('Papaver rhoeas')]).reason, 'inconsistent-views');
});
test('weak or close scores and malformed outputs never produce a match', () => {
  for (const views of [[], [[], []], [predictions(undefined, .55), predictions(undefined, .55)],
    [predictions(undefined, .80, .60), predictions(undefined, .90)],
    [predictions(undefined, NaN), predictions()],
    [predictions(undefined, 1.1), predictions()]]) {
    assert.equal(decideRecognition(views).status, 'unknown');
  }
});
