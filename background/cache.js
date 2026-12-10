/**
 * Sharded IndexedDB paragraph translation cache.
 * Each (service, from, to) pair gets an isolated IndexedDB database tracked in
 * `bilingualFlow-cacheList`, keyed by SHA-256 hash of normalized source text.
 */

const DB_PREFIX = "bilingualFlow";
const LIST_DB_NAME = `${DB_PREFIX}-cacheList`;
const LIST_STORE = "cache_list";
const CACHE_STORE = "cache";

let knownDbs = null;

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

function openDb(name, storeName, keyPath) {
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
  });
}

async function getKnownDbs() {
  if (knownDbs) return knownDbs;
  const db = await openDb(LIST_DB_NAME, LIST_STORE, "key");
  try {
    const names = await new Promise((resolve, reject) => {
      const tx = db.transaction([LIST_STORE], "readonly");
      const req = tx.objectStore(LIST_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    knownDbs = new Set(names);
    return knownDbs;
  } finally {
    db.close();
  }
}

async function registerDbName(name) {
  const set = await getKnownDbs();
  if (set.has(name)) return;
  const db = await openDb(LIST_DB_NAME, LIST_STORE, "key");
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction([LIST_STORE], "readwrite");
      tx.objectStore(LIST_STORE).put({ key: name, createdAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    set.add(name);
  } finally {
    db.close();
  }
}

async function buildCacheKey(text, variant = "") {
  return sha256Hex(variant ? `${variant}\u0000${text}` : String(text));
}

export async function queryParagraphCacheBatch({ service, from, to, variant = "", texts }) {
  if (typeof indexedDB === "undefined" || !texts?.length) return new Array(texts?.length || 0).fill(null);
  const name = dbNameFor(service, from, to);
  const set = await getKnownDbs();
  if (!set.has(name)) return new Array(texts.length).fill(null);

  const keys = await Promise.all(texts.map((t) => buildCacheKey(t, variant)));
  const db = await openDb(name, CACHE_STORE, "key");
  try {
    return await new Promise((resolve) => {
      const results = new Array(keys.length).fill(null);
      const tx = db.transaction([CACHE_STORE], "readonly");
      const store = tx.objectStore(CACHE_STORE);
      keys.forEach((k, idx) => {
        const req = store.get(k);
        req.onsuccess = () => {
          results[idx] = req.result || null;
        };
      });
      tx.oncomplete = () => resolve(results);
      tx.onerror = () => resolve(results);
    });
  } finally {
    db.close();
  }
}

export async function setParagraphCacheBatch({ service, from, to, variant = "", entries }) {
  if (typeof indexedDB === "undefined" || !entries?.length) return false;
  const name = dbNameFor(service, from, to);
  await registerDbName(name);

  const keyed = await Promise.all(
    entries.map(async (e) => ({
      key: await buildCacheKey(e.text, variant),
      translatedText: e.translatedText,
      detectedLanguage: e.detectedLanguage || from || "auto",
      updatedAt: Date.now(),
    }))
  );
  const db = await openDb(name, CACHE_STORE, "key");
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction([CACHE_STORE], "readwrite");
      const store = tx.objectStore(CACHE_STORE);
      for (const item of keyed) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } finally {
    db.close();
  }
}

export async function queryParagraphCache({ service, from, to, variant = "", text }) {
  if (typeof indexedDB === "undefined" || !text) return null;
  const name = dbNameFor(service, from, to);
  const set = await getKnownDbs();
  if (!set.has(name)) return null;

  const key = await buildCacheKey(text, variant);
  const db = await openDb(name, CACHE_STORE, "key");
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([CACHE_STORE], "readonly");
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function setParagraphCache({ service, from, to, variant = "", text, translatedText, detectedLanguage }) {
  if (typeof indexedDB === "undefined" || !text || !translatedText) return false;
  const name = dbNameFor(service, from, to);
  await registerDbName(name);

  const key = await buildCacheKey(text, variant);
  const db = await openDb(name, CACHE_STORE, "key");
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction([CACHE_STORE], "readwrite");
      tx.objectStore(CACHE_STORE).put({
        key,
        translatedText,
        detectedLanguage: detectedLanguage || from || "auto",
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } finally {
    db.close();
  }
}

export async function pruneExpiredCache(maxAgeDays = 30) {
  if (typeof indexedDB === "undefined") return 0;
  const cutoff = Date.now() - Math.max(1, maxAgeDays) * 86400 * 1000;
  const set = await getKnownDbs();
  let removed = 0;

  for (const name of set) {
    try {
      const db = await openDb(name, CACHE_STORE, "key");
      try {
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
        });
      } finally {
        db.close();
      }
    } catch {
      // Ignore individual DB errors during background cleanup
    }
  }
  return removed;
}

export async function getCacheStats() {
  if (typeof indexedDB === "undefined") return { databases: 0, entries: 0 };
  const set = await getKnownDbs();
  let entries = 0;
  for (const name of set) {
    try {
      const db = await openDb(name, CACHE_STORE, "key");
      try {
        entries += await new Promise((resolve) => {
          const tx = db.transaction([CACHE_STORE], "readonly");
          const req = tx.objectStore(CACHE_STORE).count();
          req.onsuccess = () => resolve(req.result || 0);
          req.onerror = () => resolve(0);
        });
      } finally {
        db.close();
      }
    } catch {
      // Skip unavailable DB
    }
  }
  return { databases: set.size, entries };
}

export async function clearAllCache() {
  if (typeof indexedDB === "undefined") return true;
  const set = await getKnownDbs();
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
