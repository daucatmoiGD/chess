// IndexedDB wrapper plus export / import / validation of all user data.
import { getSettings, replaceSettings } from '../settings/settings.js';

const DB_NAME = 'chessmango';
export const STORES = ['openings', 'userdb', 'games', 'puzzleProgress', 'exercises'];
let dbPromise;

function open() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => STORES.forEach((s) => {
      if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    });
    req.onsuccess = () => { req.result.onversionchange = () => req.result.close(); resolve(req.result); };
    req.onerror = () => { dbPromise = null; reject(req.error); };
  });
  return dbPromise;
}
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export const dbAll = (s) => run(s, 'readonly', (o) => o.getAll());
export const dbGet = (s, id) => run(s, 'readonly', (o) => o.get(id));
export const dbPut = (s, v) => run(s, 'readwrite', (o) => o.put(v));
export const dbDelete = (s, id) => run(s, 'readwrite', (o) => o.delete(id));
export const dbClear = (s) => run(s, 'readwrite', (o) => o.clear());

export async function exportAll() {
  const data = { app: 'ChessMango', format: 1, exportedAt: new Date().toISOString(), settings: getSettings(), stores: {} };
  for (const s of STORES) data.stores[s] = await dbAll(s);
  return data;
}

/** Validates a full backup. Returns the clean stores or throws with a readable reason. */
export function validateBackup(data) {
  if (!data || data.app !== 'ChessMango' || data.format !== 1 || typeof data.stores !== 'object') {
    throw new Error('This is not a ChessMango backup file.');
  }
  for (const [name, rows] of Object.entries(data.stores)) {
    if (!STORES.includes(name)) throw new Error(`Unknown data section "${name}".`);
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string')) {
      throw new Error(`Section "${name}" is damaged.`);
    }
  }
  return data.stores;
}
/** Merges a backup into the existing data (same id = overwritten, nothing else is deleted). */
export async function importAll(data) {
  const stores = validateBackup(data);
  let count = 0;
  for (const [name, rows] of Object.entries(stores)) for (const r of rows) { await dbPut(name, r); count++; }
  if (data.settings) replaceSettings(data.settings);
  return count;
}
