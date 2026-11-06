// Only camera captures with a real photo are discoveries. Legacy localStorage
// entries contain dates only and are deliberately left untouched and locked.
const DB_NAME = 'digitalgarden.discoveries';
const DB_VERSION = 1;
const STORE_NAME = 'discoveries';

function validPhoto(photo) {
  return typeof Blob !== 'undefined' && photo instanceof Blob &&
    photo.size > 0 && photo.type.startsWith('image/');
}

function validDate(value) {
  return typeof value === 'string' && value.length > 0 &&
    Number.isFinite(Date.parse(value));
}

function validRecord(record) {
  return record && typeof record.speciesId === 'string' &&
    record.speciesId.trim().length > 0 && validPhoto(record.photo) &&
    validDate(record.discoveredAt) && validDate(record.lastSeenAt) &&
    Number.isSafeInteger(record.captureCount) && record.captureCount > 0;
}

function storageError(cause) {
  const message = cause?.name === 'QuotaExceededError'
    ? 'There is not enough space to save the photograph. Free up storage and try again.'
    : 'Could not save or read the collection in this browser.';
  return new Error(message, { cause });
}

/** Create an isolated store; the default export functions use the browser DB. */
export function createDiscoveryStore({
  indexedDB = globalThis.indexedDB,
  dbName = DB_NAME,
} = {}) {
  let connection;
  let opening;

  function open() {
    if (connection) return Promise.resolve(connection);
    if (opening) return opening;
    if (!indexedDB) {
      return Promise.reject(new Error('This browser does not support saving the collection with IndexedDB.'));
    }
    opening = new Promise((resolve, reject) => {
      let settled = false;
      let request;
      try {
        request = indexedDB.open(dbName, DB_VERSION);
      } catch (error) {
        reject(storageError(error));
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'speciesId' });
        }
      };
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        connection = request.result;
        connection.onversionchange = () => {
          connection?.close();
          connection = undefined;
          opening = undefined;
        };
        connection.onclose = () => {
          connection = undefined;
          opening = undefined;
        };
        resolve(connection);
      };
      request.onerror = () => {
        settled = true;
        reject(storageError(request.error));
      };
      request.onblocked = () => {
        settled = true;
        reject(new Error('Close your other DigitalGarden tabs and try again.'));
      };
    }).catch(error => {
      opening = undefined;
      throw error;
    });
    return opening;
  }

  async function listDiscoveries() {
    const db = await open();
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).getAll();
        let records = [];
        request.onsuccess = () => { records = request.result; };
        transaction.oncomplete = () => {
          // Incomplete records must never illuminate a circle with no photo.
          resolve(records.filter(validRecord).sort((a, b) =>
            a.discoveredAt.localeCompare(b.discoveredAt)));
        };
        transaction.onabort = () => reject(storageError(transaction.error));
        transaction.onerror = () => {}; // onabort is the final transaction result.
      } catch (error) {
        reject(storageError(error));
      }
    });
  }

  async function saveCapture({ speciesId, photo, capturedAt = new Date().toISOString() } = {}) {
    if (typeof speciesId !== 'string' || !speciesId.trim() || speciesId.length > 128) {
      throw new TypeError('A capture requires a valid species.');
    }
    if (!validPhoto(photo)) throw new TypeError('A capture requires a valid photograph.');
    if (!validDate(capturedAt)) throw new TypeError('The capture date is invalid.');
    const timestamp = new Date(capturedAt).toISOString();
    const db = await open();
    return new Promise((resolve, reject) => {
      let transaction;
      let result;
      let writeError;
      try {
        // Reading and writing within one transaction also serializes simultaneous
        // captures from separate tabs; the representative photo is never replaced.
        transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(speciesId);
        request.onsuccess = () => {
          const existing = request.result;
          const isNew = !validRecord(existing);
          const record = isNew ? {
            speciesId,
            photo,
            discoveredAt: timestamp,
            lastSeenAt: timestamp,
            captureCount: 1,
          } : {
            ...existing,
            lastSeenAt: new Date(Math.max(Date.parse(existing.lastSeenAt), Date.parse(timestamp))).toISOString(),
            captureCount: existing.captureCount + 1,
          };
          try {
            store.put(record);
            result = { record, isNew };
          } catch (error) {
            writeError = error;
            transaction.abort();
          }
        };
        // Only successful commit may unlock the circle in the application.
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(storageError(writeError || transaction.error));
        transaction.onerror = () => {};
      } catch (error) {
        reject(storageError(error));
      }
    });
  }

  async function close() {
    if (opening) {
      try { await opening; } catch { /* No connection to close. */ }
    }
    connection?.close();
    connection = undefined;
    opening = undefined;
  }

  return { listDiscoveries, saveCapture, close };
}

let defaultStore;
function browserStore() {
  defaultStore ||= createDiscoveryStore();
  return defaultStore;
}

export const listDiscoveries = () => browserStore().listDiscoveries();
export const saveCapture = capture => browserStore().saveCapture(capture);
export const closeDiscoveryStore = () => defaultStore?.close();
