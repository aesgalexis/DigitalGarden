import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { createDiscoveryStore } from '../src/storage.js';

const photo = text => new Blob([text], { type: 'image/jpeg' });
const firstDate = '2026-11-05T10:00:00.000Z';
const laterDate = '2026-11-06T10:00:00.000Z';

function setup() {
  return createDiscoveryStore({ indexedDB: new IDBFactory(), dbName: 'test-garden' });
}

test('a discovery persists its full original photo and metadata across reopen', async () => {
  const garden = setup();
  const result = await garden.saveCapture({ speciesId: 'sunflower', photo: photo('original photo bytes'), capturedAt: firstDate });
  assert.equal(result.isNew, true);
  await garden.close();
  const [record] = await garden.listDiscoveries();
  assert.equal(record.speciesId, 'sunflower');
  assert.equal(await record.photo.text(), 'original photo bytes');
  assert.equal(record.photo.type, 'image/jpeg');
  assert.equal(record.discoveredAt, firstDate);
  assert.equal(record.lastSeenAt, firstDate);
  assert.equal(record.captureCount, 1);
  await garden.close();
});

test('repeated captures retain the first photo and date and increment the count', async () => {
  const garden = setup();
  await garden.saveCapture({ speciesId: 'sunflower', photo: photo('first'), capturedAt: firstDate });
  const result = await garden.saveCapture({ speciesId: 'sunflower', photo: photo('second'), capturedAt: laterDate });
  assert.equal(result.isNew, false);
  assert.equal(await result.record.photo.text(), 'first');
  const records = await garden.listDiscoveries();
  assert.equal(records.length, 1);
  assert.equal(records[0].discoveredAt, firstDate);
  assert.equal(records[0].lastSeenAt, laterDate);
  assert.equal(records[0].captureCount, 2);
  await garden.close();
});

test('simultaneous repeated captures do not lose updates or replace the original', async () => {
  const garden = setup();
  await Promise.all(Array.from({ length: 5 }, (_, index) => garden.saveCapture({
    speciesId: 'sunflower', photo: photo(String(index)), capturedAt: firstDate,
  })));
  const [record] = await garden.listDiscoveries();
  assert.equal(record.captureCount, 5);
  assert.equal(await record.photo.text(), '0');
  await garden.close();
});

test('two browser connections serialize captures for the same species', async () => {
  const indexedDB = new IDBFactory();
  const firstTab = createDiscoveryStore({ indexedDB });
  const secondTab = createDiscoveryStore({ indexedDB });
  await firstTab.saveCapture({ speciesId: 'sunflower', photo: photo('original'), capturedAt: firstDate });
  await Promise.all([
    firstTab.saveCapture({ speciesId: 'sunflower', photo: photo('tab one'), capturedAt: laterDate }),
    secondTab.saveCapture({ speciesId: 'sunflower', photo: photo('tab two'), capturedAt: laterDate }),
  ]);
  const [record] = await secondTab.listDiscoveries();
  assert.equal(record.captureCount, 3);
  assert.equal(await record.photo.text(), 'original');
  await Promise.all([firstTab.close(), secondTab.close()]);
});

test('an older capture cannot move lastSeenAt backwards', async () => {
  const garden = setup();
  await garden.saveCapture({ speciesId: 'sunflower', photo: photo('first'), capturedAt: laterDate });
  await garden.saveCapture({ speciesId: 'sunflower', photo: photo('second'), capturedAt: firstDate });
  assert.equal((await garden.listDiscoveries())[0].lastSeenAt, laterDate);
  await garden.close();
});

test('invalid photos, species and dates never create discoveries', async () => {
  const garden = setup();
  const valid = { speciesId: 'sunflower', photo: photo('valid'), capturedAt: firstDate };
  for (const change of [
    { photo: new Blob([], { type: 'image/jpeg' }) },
    { photo: new Blob(['text'], { type: 'text/plain' }) },
    { photo: 'not a photo' },
    { speciesId: '' },
    { speciesId: '   ' },
    { capturedAt: 'not a date' },
    { capturedAt: '' },
  ]) {
    await assert.rejects(garden.saveCapture({ ...valid, ...change }), TypeError);
  }
  assert.deepEqual(await garden.listDiscoveries(), []);
  await garden.close();
});

test('a failed write does not report success or persist a partial discovery', async () => {
  const garden = setup();
  await garden.listDiscoveries();
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function () { throw new DOMException('Full', 'QuotaExceededError'); };
  try {
    await assert.rejects(garden.saveCapture({ speciesId: 'sunflower', photo: photo('full'), capturedAt: firstDate }), /space/);
  } finally {
    IDBObjectStore.prototype.put = originalPut;
  }
  assert.deepEqual(await garden.listDiscoveries(), []);
  await garden.close();
});

test('an aborted repeat transaction preserves the committed photo and count', async () => {
  const garden = setup();
  await garden.saveCapture({ speciesId: 'sunflower', photo: photo('original'), capturedAt: firstDate });
  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    const request = originalPut.apply(this, args);
    this.transaction.abort();
    return request;
  };
  try {
    await assert.rejects(garden.saveCapture({ speciesId: 'sunflower', photo: photo('uncommitted'), capturedAt: laterDate }));
  } finally {
    IDBObjectStore.prototype.put = originalPut;
  }
  const [record] = await garden.listDiscoveries();
  assert.equal(record.captureCount, 1);
  assert.equal(record.lastSeenAt, firstDate);
  assert.equal(await record.photo.text(), 'original');
  await garden.close();
});

test('a timestamp-only record cannot unlock a circle and a real capture repairs it', async () => {
  const indexedDB = new IDBFactory();
  const garden = createDiscoveryStore({ indexedDB });
  await garden.listDiscoveries();
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('digitalgarden.discoveries');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('discoveries', 'readwrite');
    transaction.objectStore('discoveries').put({ speciesId: 'sunflower', discoveredAt: firstDate });
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
  db.close();
  assert.deepEqual(await garden.listDiscoveries(), []);
  const result = await garden.saveCapture({ speciesId: 'sunflower', photo: photo('real capture'), capturedAt: laterDate });
  assert.equal(result.isNew, true);
  assert.equal((await garden.listDiscoveries()).length, 1);
  await garden.close();
});

test('unavailable IndexedDB fails explicitly without a memory-only discovery', async () => {
  const garden = createDiscoveryStore({ indexedDB: null });
  await assert.rejects(garden.listDiscoveries(), /IndexedDB/);
  await assert.rejects(garden.saveCapture({ speciesId: 'sunflower', photo: photo('capture') }), /IndexedDB/);
});
