/**
 * Encrypted IndexedDB. A non-extractable AES-GCM key is generated once per device and
 * stored in IndexedDB (CryptoKey objects are structured-cloneable but cannot be read out).
 * Every record body (forms, transcripts, audio) is encrypted with a fresh 96-bit IV.
 */
const DB = 'asha-vaani';
const VERSION = 1;
export type StoreName = 'keys' | 'outbox' | 'cache';

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      for (const s of ['keys', 'outbox', 'cache']) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => resolve(r.result);
        t.onerror = () => reject(t.error);
      }),
  );
}

export const idbGet = <T>(store: StoreName, key: string) => tx<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
export const idbPut = (store: StoreName, key: string, value: unknown) => tx(store, 'readwrite', (s) => s.put(value, key));
export const idbDelete = (store: StoreName, key: string) => tx(store, 'readwrite', (s) => s.delete(key));
export const idbKeys = (store: StoreName) => tx<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys());

let keyPromise: Promise<CryptoKey> | null = null;
function deviceKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const existing = await idbGet<CryptoKey>('keys', 'main');
    if (existing) return existing;
    const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await idbPut('keys', 'main', k);
    return k;
  })();
  return keyPromise;
}

export interface Sealed {
  iv: Uint8Array;
  data: ArrayBuffer;
}

export async function seal(bytes: ArrayBuffer | Uint8Array): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deviceKey(), bytes as BufferSource);
  return { iv, data };
}

export async function unseal(s: Sealed): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv as BufferSource }, await deviceKey(), s.data);
}

export async function sealJson(value: unknown): Promise<Sealed> {
  return seal(new TextEncoder().encode(JSON.stringify(value)));
}

export async function unsealJson<T>(s: Sealed): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await unseal(s))) as T;
}

/** Encrypted key/value cache (due list, profile) for offline use. */
export async function cachePut(key: string, value: unknown) {
  await idbPut('cache', key, await sealJson(value));
}
export async function cacheGet<T>(key: string): Promise<T | null> {
  const s = await idbGet<Sealed>('cache', key);
  return s ? unsealJson<T>(s) : null;
}
