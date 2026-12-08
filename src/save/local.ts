// Local persistence: IndexedDB with a rotating backup slot and a checksum so a
// corrupted / half-written save never destroys progress. Falls back to
// localStorage when IndexedDB is unavailable (e.g. some private modes).

const DB = 'pcbs';
const STORE = 'kv';

export interface Envelope<T> {
  v: number;
  savedAt: number;
  checksum: string;
  data: T;
}

export function checksum(s: string): string {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export function wrap<T>(data: T): Envelope<T> {
  const json = JSON.stringify(data);
  return { v: 1, savedAt: Date.now(), checksum: checksum(json), data };
}

export function verify<T>(env: unknown): env is Envelope<T> {
  if (!env || typeof env !== 'object') return false;
  const e = env as Envelope<T>;
  if (!('data' in e) || typeof e.checksum !== 'string') return false;
  return checksum(JSON.stringify(e.data)) === e.checksum;
}

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbp;
}

async function rawGet(key: string): Promise<unknown> {
  const d = await db();
  if (!d) {
    const s = localStorage.getItem(`${DB}:${key}`);
    try {
      return s ? JSON.parse(s) : undefined;
    } catch {
      return undefined;
    }
  }
  return new Promise((resolve) => {
    const tx = d.transaction(STORE, 'readonly');
    const r = tx.objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(undefined);
  });
}

async function rawPut(key: string, value: unknown): Promise<void> {
  const d = await db();
  if (!d) {
    localStorage.setItem(`${DB}:${key}`, JSON.stringify(value));
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function rawDel(key: string): Promise<void> {
  const d = await db();
  if (!d) {
    localStorage.removeItem(`${DB}:${key}`);
    return;
  }
  return new Promise((resolve) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Save with backup rotation: the previous valid save becomes the backup. */
export async function saveLocal<T>(key: string, data: T): Promise<void> {
  const prev = await rawGet(key);
  if (verify(prev)) await rawPut(`${key}.bak`, prev);
  await rawPut(key, wrap(data));
}

export interface LoadResult<T> {
  data: T | null;
  source: 'main' | 'backup' | 'none';
  savedAt: number;
  corrupted: boolean;
}

export async function loadLocal<T>(key: string): Promise<LoadResult<T>> {
  const main = await rawGet(key);
  if (verify<T>(main)) return { data: main.data, source: 'main', savedAt: main.savedAt, corrupted: false };
  const bak = await rawGet(`${key}.bak`);
  if (verify<T>(bak)) return { data: bak.data, source: 'backup', savedAt: bak.savedAt, corrupted: main !== undefined };
  return { data: null, source: 'none', savedAt: 0, corrupted: main !== undefined };
}

export async function deleteLocal(key: string): Promise<void> {
  await rawDel(key);
  await rawDel(`${key}.bak`);
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await rawGet(`setting:${key}`)) as T | undefined;
}
export async function putSetting<T>(key: string, v: T): Promise<void> {
  await rawPut(`setting:${key}`, v);
}

/** Export a save as a downloadable file. */
export function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(wrap(data), null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Parse an exported save file (with or without the envelope). */
export function parseSaveFile<T>(text: string): { data: T | null; error?: string } {
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object' && 'checksum' in j) {
      if (!verify<T>(j)) return { data: null, error: 'Checksum mismatch – the file is damaged or was edited.' };
      return { data: j.data };
    }
    return { data: j as T };
  } catch (e) {
    return { data: null, error: 'Not a valid save file: ' + (e as Error).message };
  }
}
