/**
 * Sharded IndexedDB paragraph translation cache with:
 * - Connection pooling (`dbPool`) to eliminate per-batch open/close churn
 * - Automatic in-memory LRU `Map` fallback when IndexedDB is unavailable/blocked
 * - Per-shard bounded entry quota (`MAX_ENTRIES_PER_SHARD`) with oldest-first eviction
 * - SHA-256 keys scoped by `(service, from, to, variant)`
 */

const DB_PREFIX = "bilingualFlow";
const LIST_DB_NAME = `${DB_PREFIX}-cacheList`;
const LIST_STORE = "cache_list";
const CACHE_STORE = "cache";
const MAX_ENTRIES_PER_SHARD = 4000;
const MAX_MEM_ENTRIES = 2000;

let knownDbs = null;
let knownDbsPromise = null;
const dbPool = new Map(); // dbName -> Promise<IDBDatabase>
const memCache = new Map(); // `${dbName}:${key}` -> { key, translatedText, detectedLanguage, updatedAt }
const shardWriteCounters = new Map(); // dbName -> count since last quota check
const pruningShards = new Set(); // dbName currently running enforceShardQuota

function memGet(dbName, key) {
  const fullKey = `${dbName}:${key}`;
  const entry = memCache.get(fullKey);
  if (!entry) return null;
  // Refresh LRU order
  memCache.delete(fullKey);
  memCache.set(fullKey, entry);
  return entry;
}

function memSet(dbName, key, value) {
  const fullKey = `${dbName}:${key}`;
  if (memCache.has(fullKey)) memCache.delete(fullKey);
  memCache.set(fullKey, value);
  while (memCache.size > MAX_MEM_ENTRIES) {
    const oldest = memCache.keys().next().value;
    if (oldest === undefined) break;
    memCache.delete(oldest);
  }
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function dbNameFor(service, from, to) {
  return `${DB_PREFIX}-${service}@${from || "auto"}->${to}`;
}

function openDbRaw(name, storeName, keyPath) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(`IndexedDB open blocked (${name})`));
  });
}

function getPooledDb(name, storeName, keyPath) {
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

async function closeAllPooledDbs() {
  const entries = Array.from(dbPool.entries());
  dbPool.clear();
  for (const [, p] of entries) {
    try {
      const db = await p;
      db.close();
    } catch {}
  }
}

async function getKnownDbs() {
  if (knownDbs) return knownDbs;
  if (knownDbsPromise) return knownDbsPromise;
  knownDbsPromise = (async () => {
    const db = await getPooledDb(LIST_DB_NAME, LIST_STORE, "key");
    const names = await new Promise((resolve, reject) => {
      const tx = db.transaction([LIST_STORE], "readonly");
      const req = tx.objectStore(LIST_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
    if (!knownDbs) knownDbs = new Set();
    for (const n of names) knownDbs.add(n);
    return knownDbs;
  })();
  try {
    return await knownDbsPromise;
  } finally {
    knownDbsPromise = null;
  }
}

async function registerDbName(name) {
  const set = await getKnownDbs();
  if (set.has(name)) return;
  const db = await getPooledDb(LIST_DB_NAME, LIST_STORE, "key");
  await new Promise((resolve, reject) => {
    const tx = db.transaction([LIST_STORE], "readwrite");
    tx.objectStore(LIST_STORE).put({ key: name, createdAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
  set.add(name);
}

async function buildCacheKey(text, variant = "") {
  return sha256Hex(variant ? `${variant}\u0000${text}` : String(text));
}

async function enforceShardQuota(db, dbName) {
  if (pruningShards.has(dbName)) return;
  pruningShards.add(dbName);
  try {
    const total = await new Promise((resolve) => {
      const tx = db.transaction([CACHE_STORE], "readonly");
      const req = tx.objectStore(CACHE_STORE).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    });
    if (total <= MAX_ENTRIES_PER_SHARD) return;
    const toDelete = total - Math.floor(MAX_ENTRIES_PER_SHARD * 0.85);
    const items = await new Promise((resolve) => {
      const rows = [];
      const tx = db.transaction([CACHE_STORE], "readonly");
      const req = tx.objectStore(CACHE_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        rows.push({ key: cursor.key, updatedAt: cursor.value?.updatedAt || 0 });
        cursor.continue();
      };
      tx.oncomplete = () => resolve(rows);
      tx.onerror = () => resolve(rows);
      tx.onabort = () => resolve(rows);
    });
    items.sort((a, b) => a.updatedAt - b.updatedAt);
    const victims = items.slice(0, toDelete);
    if (!victims.length) return;
    await new Promise((resolve) => {
      const tx = db.transaction([CACHE_STORE], "readwrite");
      const store = tx.objectStore(CACHE_STORE);
      for (const v of victims) store.delete(v.key);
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

export async function queryParagraphCacheBatch({ service, from, to, variant = "", texts }) {
  if (!texts?.length) return [];
  const name = dbNameFor(service, from, to);
  const keys = await Promise.all(texts.map((t) => buildCacheKey(t, variant)));

  if (typeof indexedDB === "undefined") {
    return keys.map((k) => memGet(name, k));
  }

  try {
    const set = await getKnownDbs();
    if (!set.has(name)) return keys.map((k) => memGet(name, k));

    const db = await getPooledDb(name, CACHE_STORE, "key");
    return await new Promise((resolve) => {
      const results = new Array(keys.length).fill(null);
      const tx = db.transaction([CACHE_STORE], "readonly");
      const store = tx.objectStore(CACHE_STORE);
      keys.forEach((k, idx) => {
        const req = store.get(k);
        req.onsuccess = () => {
          results[idx] = req.result || memGet(name, k);
        };
      });
      tx.oncomplete = () => resolve(results);
      tx.onerror = () => resolve(keys.map((k) => memGet(name, k)));
      tx.onabort = () => resolve(keys.map((k) => memGet(name, k)));
    });
  } catch {
    return keys.map((k) => memGet(name, k));
  }
}

export async function setParagraphCacheBatch({ service, from, to, variant = "", entries }) {
  if (!entries?.length) return false;
  const name = dbNameFor(service, from, to);
  const keyed = await Promise.all(
    entries.map(async (e) => ({
      key: await buildCacheKey(e.text, variant),
      translatedText: e.translatedText,
      detectedLanguage: e.detectedLanguage || from || "auto",
      updatedAt: Date.now(),
    })),
  );

  for (const item of keyed) memSet(name, item.key, item);

  if (typeof indexedDB === "undefined") return true;

  try {
    await registerDbName(name);
    const db = await getPooledDb(name, CACHE_STORE, "key");
    await new Promise((resolve, reject) => {
      const tx = db.transaction([CACHE_STORE], "readwrite");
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
  } catch {
    return true; // Cached in in-memory fallback
  }
}

export async function queryParagraphCache({ service, from, to, variant = "", text }) {
  if (!text) return null;
  const [hit] = await queryParagraphCacheBatch({ service, from, to, variant, texts: [text] });
  return hit || null;
}

export async function setParagraphCache({ service, from, to, variant = "", text, translatedText, detectedLanguage }) {
  if (!text || !translatedText) return false;
  return setParagraphCacheBatch({
    service,
    from,
    to,
    variant,
    entries: [{ text, translatedText, detectedLanguage }],
  });
}

export async function pruneExpiredCache(maxAgeDays = 30) {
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
        removed += await new Promise((resolve) => {
          let count = 0;
          const tx = db.transaction([CACHE_STORE], "readwrite");
          const store = tx.objectStore(CACHE_STORE);
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) return;
            if ((cursor.value?.updatedAt || 0) < cutoff) {
              cursor.delete();
              count += 1;
            }
            cursor.continue();
          };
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

export async function getCacheStats() {
  if (typeof indexedDB === "undefined") {
    return { databases: memCache.size > 0 ? 1 : 0, entries: memCache.size, mode: "memory" };
  }
  try {
    const set = await getKnownDbs();
    let entries = 0;
    for (const name of set) {
      try {
        const db = await getPooledDb(name, CACHE_STORE, "key");
        entries += await new Promise((resolve) => {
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

export async function clearAllCache() {
  memCache.clear();
  if (typeof indexedDB === "undefined") return true;
  let set = new Set();
  try {
    set = new Set(await getKnownDbs());
  } catch {}
  await closeAllPooledDbs();
  for (const name of set) {
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }
  await new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(LIST_DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
  knownDbs = new Set();
  return true;
}
