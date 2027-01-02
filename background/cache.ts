/**
 * Sharded IndexedDB paragraph translation cache with:
 * - Connection pooling (`dbPool`) to eliminate per-batch open/close churn
 * - Automatic in-memory LRU `Map` fallback when IndexedDB is unavailable/blocked
 * - Per-shard bounded entry quota (`MAX_ENTRIES_PER_SHARD`) with oldest-first eviction
 * - SHA-256 keys scoped by `(service, from, to, variant)`
 */

export interface CacheEntry {
  key: string;
  translatedText: string;
  detectedLanguage: string;
  updatedAt: number;
}

export interface CacheStats {
  databases: number;
  entries: number;
  mode: "memory" | "indexeddb";
}

const DB_PREFIX = "bilingualFlow";
const LIST_DB_NAME = `${DB_PREFIX}-cacheList`;
const LIST_STORE = "cache_list";
const CACHE_STORE = "cache";
const MAX_ENTRIES_PER_SHARD = 4000;
const MAX_MEM_ENTRIES = 2000;

let knownDbs: Set<string> | null = null;
let knownDbsPromise: Promise<Set<string>> | null = null;
let clearingPromise: Promise<boolean> | null = null;
let clearGeneration = 0;
const dbPool = new Map<string, Promise<IDBDatabase>>(); // dbName -> Promise<IDBDatabase>
const memCache = new Map<string, CacheEntry>(); // `${dbName}:${key}` -> { key, translatedText, detectedLanguage, updatedAt }
const shardWriteCounters = new Map<string, number>(); // dbName -> count since last quota check
const pruningShards = new Set<string>(); // dbName currently running enforceShardQuota

async function waitForClearBarrier(): Promise<void> {
  if (clearingPromise) {
    try {
      await clearingPromise;
    } catch {}
  }
}

function isFreshEntry(entry: CacheEntry | null | undefined, cutoff: number): entry is CacheEntry {
  return Boolean(entry && (entry.updatedAt || 0) >= cutoff);
}

function memGet(dbName: string, key: string, cutoff = 0): CacheEntry | null {
  const fullKey = `${dbName}:${key}`;
  const entry = memCache.get(fullKey);
  if (!entry) return null;
  if (cutoff > 0 && (entry.updatedAt || 0) < cutoff) {
    memCache.delete(fullKey);
    return null;
  }
  // Refresh LRU order
  memCache.delete(fullKey);
  memCache.set(fullKey, entry);
  return entry;
}

function memSet(dbName: string, key: string, value: CacheEntry): void {
  const fullKey = `${dbName}:${key}`;
  if (memCache.has(fullKey)) memCache.delete(fullKey);
  memCache.set(fullKey, value);
  while (memCache.size > MAX_MEM_ENTRIES) {
    const oldest = memCache.keys().next().value;
    if (oldest === undefined) break;
    memCache.delete(oldest);
  }
}

export async function sha256Hex(text: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function dbNameFor(service: string, from: string | undefined, to: string): string {
  return `${DB_PREFIX}-${service}@${from || "auto"}->${to}`;
}

const CACHE_DB_VERSION = 2;

function openDbRaw(name: string, storeName: string, keyPath: string): Promise<IDBDatabase> {
  const version = storeName === CACHE_STORE ? CACHE_DB_VERSION : 1;
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(storeName)) {
        store = db.createObjectStore(storeName, { keyPath });
      } else {
        store = req.transaction!.objectStore(storeName);
      }
      if (storeName === CACHE_STORE && !store.indexNames?.contains?.("updatedAt")) {
        try {
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        } catch {}
      }
    };
    req.onsuccess = () => {
      if (settled) {
        try { req.result.close(); } catch {}
        return;
      }
      settled = true;
      resolve(req.result);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error);
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error(`IndexedDB open blocked (${name})`));
    };
  });
}

function getPooledDb(name: string, storeName: string, keyPath: string): Promise<IDBDatabase> {
  let promise = dbPool.get(name);
  if (promise) return promise;
  promise = openDbRaw(name, storeName, keyPath)
    .then((db) => {
      db.onversionchange = () => {
        dbPool.delete(name);
        try { db.close(); } catch {}
      };
      db.onclose = () => {
        if (dbPool.get(name) === promise) dbPool.delete(name);
      };
      return db;
    })
    .catch((err) => {
      if (dbPool.get(name) === promise) dbPool.delete(name);
      throw err;
    });
  dbPool.set(name, promise);
  return promise;
}

async function closeAllPooledDbs(): Promise<void> {
  const entries = Array.from(dbPool.entries());
  dbPool.clear();
  for (const [, p] of entries) {
    try {
      const db = await p;
      db.close();
    } catch {}
  }
}

async function getKnownDbs(): Promise<Set<string>> {
  if (knownDbs) return knownDbs;
  if (knownDbsPromise) return knownDbsPromise;
  knownDbsPromise = (async () => {
    const db = await getPooledDb(LIST_DB_NAME, LIST_STORE, "key");
    const names = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction([LIST_STORE], "readonly");
      const req = tx.objectStore(LIST_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
    if (!knownDbs) knownDbs = new Set();
    for (const n of names) knownDbs.add(n as string);
    return knownDbs;
  })();
  try {
    return await knownDbsPromise;
  } finally {
    knownDbsPromise = null;
  }
}

async function registerDbName(name: string): Promise<void> {
  const set = await getKnownDbs();
  if (set.has(name)) return;
  const db = await getPooledDb(LIST_DB_NAME, LIST_STORE, "key");
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([LIST_STORE], "readwrite");
    tx.objectStore(LIST_STORE).put({ key: name, createdAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
  set.add(name);
}

async function buildCacheKey(text: unknown, variant = ""): Promise<string> {
  return sha256Hex(variant ? `${variant}\u0000${text}` : String(text));
}

async function enforceShardQuota(db: IDBDatabase, dbName: string): Promise<void> {
  if (pruningShards.has(dbName)) return;
  pruningShards.add(dbName);
  try {
    const total = await new Promise<number>((resolve) => {
      const tx = db.transaction([CACHE_STORE], "readonly");
      const req = tx.objectStore(CACHE_STORE).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    });
    if (total <= MAX_ENTRIES_PER_SHARD) return;
    const toDelete = total - Math.floor(MAX_ENTRIES_PER_SHARD * 0.85);
    const victimKeys = await new Promise<IDBValidKey[]>((resolve) => {
      const keys: IDBValidKey[] = [];
      const tx = db.transaction([CACHE_STORE], "readonly");
      const store = tx.objectStore(CACHE_STORE);
      // Fast O(toDelete) key-only scan on `updatedAt` index (zero translatedText values loaded into RAM)
      if (store.indexNames?.contains?.("updatedAt") && typeof store.index === "function") {
        const idx = store.index("updatedAt");
        const req = typeof idx.openKeyCursor === "function" ? idx.openKeyCursor() : idx.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor || keys.length >= toDelete) return;
          keys.push(cursor.primaryKey ?? cursor.key);
          cursor.continue();
        };
        tx.oncomplete = () => resolve(keys);
        tx.onerror = () => resolve(keys);
        tx.onabort = () => resolve(keys);
        return;
      }
      const rows: Array<{ key: IDBValidKey; updatedAt: number }> = [];
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        rows.push({ key: cursor.key, updatedAt: (cursor.value as CacheEntry | undefined)?.updatedAt || 0 });
        cursor.continue();
      };
      tx.oncomplete = () => {
        rows.sort((a, b) => a.updatedAt - b.updatedAt);
        resolve(rows.slice(0, toDelete).map((r) => r.key));
      };
      tx.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
    if (!victimKeys.length) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction([CACHE_STORE], "readwrite");
      const store = tx.objectStore(CACHE_STORE);
      for (const key of victimKeys) store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Non-fatal quota pruning failure
  } finally {
    pruningShards.delete(dbName);
  }
}

export async function queryParagraphCacheBatch({
  service,
  from,
  to,
  variant = "",
  texts,
  maxAgeDays = 30,
}: {
  service: string;
  from?: string;
  to: string;
  variant?: string;
  texts: string[];
  maxAgeDays?: number;
}): Promise<Array<CacheEntry | null>> {
  if (!texts?.length) return [];
  await waitForClearBarrier();
  const cutoff = Date.now() - Math.max(1, Number(maxAgeDays) || 30) * 86400 * 1000;
  const name = dbNameFor(service, from, to);
  const keys = await Promise.all(texts.map((t) => buildCacheKey(t, variant)));

  if (typeof indexedDB === "undefined") {
    return keys.map((k) => memGet(name, k, cutoff));
  }

  try {
    const set = await getKnownDbs();
    if (!set.has(name)) return keys.map((k) => memGet(name, k, cutoff));

    const db = await getPooledDb(name, CACHE_STORE, "key");
    return await new Promise<Array<CacheEntry | null>>((resolve) => {
      const results = new Array<CacheEntry | null>(keys.length).fill(null);
      const tx = db.transaction([CACHE_STORE], "readonly");
      const store = tx.objectStore(CACHE_STORE);
      keys.forEach((k, idx) => {
        const req = store.get(k);
        req.onsuccess = () => {
          const hit = req.result as CacheEntry | undefined;
          results[idx] = isFreshEntry(hit, cutoff) ? hit : memGet(name, k, cutoff);
        };
      });
      tx.oncomplete = () => resolve(results);
      tx.onerror = () => resolve(keys.map((k) => memGet(name, k, cutoff)));
      tx.onabort = () => resolve(keys.map((k) => memGet(name, k, cutoff)));
    });
  } catch {
    return keys.map((k) => memGet(name, k, cutoff));
  }
}

export async function setParagraphCacheBatch({
  service,
  from,
  to,
  variant = "",
  entries,
}: {
  service: string;
  from?: string;
  to: string;
  variant?: string;
  entries: Array<{ text: string; translatedText: string; detectedLanguage?: string }>;
}): Promise<boolean> {
  if (!entries?.length) return false;
  await waitForClearBarrier();
  const writeGen = clearGeneration;
  const name = dbNameFor(service, from, to);
  const keyed: CacheEntry[] = await Promise.all(
    entries.map(async (e) => ({
      key: await buildCacheKey(e.text, variant),
      translatedText: e.translatedText,
      detectedLanguage: e.detectedLanguage || from || "auto",
      updatedAt: Date.now(),
    })),
  );
  if (writeGen !== clearGeneration || clearingPromise) return false;

  for (const item of keyed) memSet(name, item.key, item);

  if (typeof indexedDB === "undefined") return true;

  let db: IDBDatabase | null = null;
  try {
    await registerDbName(name);
    if (writeGen !== clearGeneration || clearingPromise) return false;
    db = await getPooledDb(name, CACHE_STORE, "key");
    if (writeGen !== clearGeneration || clearingPromise) return false;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([CACHE_STORE], "readwrite");
      const store = tx.objectStore(CACHE_STORE);
      for (const item of keyed) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB write aborted"));
    });
    const writes = (shardWriteCounters.get(name) || 0) + keyed.length;
    if (writes >= 32) {
      shardWriteCounters.set(name, 0);
      enforceShardQuota(db, name).catch(() => {});
    } else {
      shardWriteCounters.set(name, writes);
    }
    return true;
  } catch (err) {
    if (db && (err as { name?: string } | null)?.name === "QuotaExceededError") {
      enforceShardQuota(db, name).catch(() => {});
    }
    return true; // Cached in in-memory fallback
  }
}

export async function queryParagraphCache({
  service,
  from,
  to,
  variant = "",
  text,
  maxAgeDays = 30,
}: {
  service: string;
  from?: string;
  to: string;
  variant?: string;
  text: string;
  maxAgeDays?: number;
}): Promise<CacheEntry | null> {
  if (!text) return null;
  const [hit] = await queryParagraphCacheBatch({ service, from, to, variant, texts: [text], maxAgeDays });
  return hit || null;
}

export async function setParagraphCache({
  service,
  from,
  to,
  variant = "",
  text,
  translatedText,
  detectedLanguage,
}: {
  service: string;
  from?: string;
  to: string;
  variant?: string;
  text: string;
  translatedText: string;
  detectedLanguage?: string;
}): Promise<boolean> {
  if (!text || !translatedText) return false;
  return setParagraphCacheBatch({
    service,
    from,
    to,
    variant,
    entries: [{ text, translatedText, detectedLanguage }],
  });
}

export async function pruneExpiredCache(maxAgeDays = 30): Promise<number> {
  await waitForClearBarrier();
  const cutoff = Date.now() - Math.max(1, maxAgeDays) * 86400 * 1000;
  let removed = 0;
  for (const [k, v] of memCache.entries()) {
    if ((v?.updatedAt || 0) < cutoff) {
      memCache.delete(k);
      removed += 1;
    }
  }
  if (typeof indexedDB === "undefined") return removed;

  try {
    const set = await getKnownDbs();
    for (const name of set) {
      try {
        const db = await getPooledDb(name, CACHE_STORE, "key");
        removed += await new Promise<number>((resolve) => {
          let count = 0;
          const tx = db.transaction([CACHE_STORE], "readwrite");
          const store = tx.objectStore(CACHE_STORE);
          if (
            store.indexNames?.contains?.("updatedAt") &&
            typeof IDBKeyRange !== "undefined" &&
            typeof store.index("updatedAt")?.openKeyCursor === "function"
          ) {
            const req = store.index("updatedAt").openKeyCursor(IDBKeyRange.upperBound(cutoff, true));
            req.onsuccess = () => {
              const cursor = req.result;
              if (!cursor) return;
              store.delete(cursor.primaryKey);
              count += 1;
              cursor.continue();
            };
          } else {
            const req = store.openCursor();
            req.onsuccess = () => {
              const cursor = req.result;
              if (!cursor) return;
              if (((cursor.value as CacheEntry | undefined)?.updatedAt || 0) < cutoff) {
                cursor.delete();
                count += 1;
              }
              cursor.continue();
            };
          }
          tx.oncomplete = () => resolve(count);
          tx.onerror = () => resolve(count);
          tx.onabort = () => resolve(count);
        });
      } catch {
        // Ignore individual DB errors during background cleanup
      }
    }
  } catch {}
  return removed;
}

export async function getCacheStats(): Promise<CacheStats> {
  await waitForClearBarrier();
  if (typeof indexedDB === "undefined") {
    return { databases: memCache.size > 0 ? 1 : 0, entries: memCache.size, mode: "memory" };
  }
  try {
    const set = await getKnownDbs();
    let entries = 0;
    for (const name of set) {
      try {
        const db = await getPooledDb(name, CACHE_STORE, "key");
        entries += await new Promise<number>((resolve) => {
          const tx = db.transaction([CACHE_STORE], "readonly");
          const req = tx.objectStore(CACHE_STORE).count();
          req.onsuccess = () => resolve(req.result || 0);
          req.onerror = () => resolve(0);
          tx.onabort = () => resolve(0);
        });
      } catch {
        // Skip unavailable DB
      }
    }
    return { databases: set.size, entries, mode: "indexeddb" };
  } catch {
    return { databases: memCache.size > 0 ? 1 : 0, entries: memCache.size, mode: "memory" };
  }
}

export async function clearAllCache(): Promise<boolean> {
  if (clearingPromise) return clearingPromise;
  clearGeneration += 1;
  let pending: Promise<boolean>;
  const run = (async () => {
    memCache.clear();
    shardWriteCounters.clear();
    pruningShards.clear();
    if (typeof indexedDB === "undefined") {
      knownDbs = new Set();
      knownDbsPromise = null;
      return true;
    }
    let set = new Set<string>();
    try {
      set = new Set(await getKnownDbs());
    } catch {}
    knownDbs = new Set();
    knownDbsPromise = null;
    shardWriteCounters.clear();
    pruningShards.clear();
    await closeAllPooledDbs();
    for (const name of set) {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    }
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(LIST_DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
    knownDbs = new Set();
    shardWriteCounters.clear();
    pruningShards.clear();
    return true;
  })();
  pending = run.finally(() => {
    if (clearingPromise === pending) clearingPromise = null;
  });
  clearingPromise = pending;
  return pending;
}
