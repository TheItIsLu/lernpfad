// IndexedDB: Pakete, Fortschritt, Meta (Einstellungen, aktive Tage)

import { emptyProgress } from './progress.js';

const DB_NAME = 'lernpfad';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('packages')) db.createObjectStore('packages', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('progress')) db.createObjectStore('progress', { keyPath: 'packageId' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Datenbank ist blockiert – bitte andere Tabs der App schließen.'));
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(storeNames, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    Promise.resolve(fn(tx)).then((r) => (result = r), reject);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaktion abgebrochen'));
  });
}

// ---------------------------------------------------------------- Pakete
// Datensatz: { id, version, data: <Lernpaket>, importedAt, updatedAt }

export const getAllPackages = () => run(['packages'], 'readonly', (tx) => wrap(tx.objectStore('packages').getAll()));
export const getPackage = (id) => run(['packages'], 'readonly', (tx) => wrap(tx.objectStore('packages').get(id)));

/** Paket und Fortschritt gemeinsam (atomar) speichern */
export function savePackageAndProgress(pkg, progress, { isNew }) {
  const now = new Date().toISOString();
  return run(['packages', 'progress'], 'readwrite', async (tx) => {
    const store = tx.objectStore('packages');
    const old = isNew ? null : await wrap(store.get(pkg.id));
    store.put({ id: pkg.id, version: pkg.version, data: pkg, importedAt: old?.importedAt || now, updatedAt: now });
    tx.objectStore('progress').put({ ...progress, packageId: pkg.id });
  });
}

export function deletePackage(id) {
  return run(['packages', 'progress'], 'readwrite', (tx) => {
    tx.objectStore('packages').delete(id);
    tx.objectStore('progress').delete(id);
  });
}

// ---------------------------------------------------------------- Fortschritt

export async function getProgress(packageId) {
  const p = await run(['progress'], 'readonly', (tx) => wrap(tx.objectStore('progress').get(packageId)));
  const out = p || emptyProgress(packageId);
  out.lessons ||= {};
  out.review ||= {};
  out.cards ||= {};
  out.deckPrefs ||= {};
  return out;
}

export const getAllProgress = () => run(['progress'], 'readonly', (tx) => wrap(tx.objectStore('progress').getAll()));
export const putProgress = (p) => run(['progress'], 'readwrite', (tx) => void tx.objectStore('progress').put(p));
export const resetProgress = (packageId) => putProgress({ packageId, lessons: {}, review: {}, cards: {}, deckPrefs: {} });

// ---------------------------------------------------------------- Meta

export async function getMeta(key, fallback) {
  const rec = await run(['meta'], 'readonly', (tx) => wrap(tx.objectStore('meta').get(key)));
  return rec ? rec.value : fallback;
}
export const setMeta = (key, value) => run(['meta'], 'readwrite', (tx) => void tx.objectStore('meta').put({ key, value }));
