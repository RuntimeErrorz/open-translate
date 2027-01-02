/**
 * Extension-scoped Double-Click Edit Override Store.
 * Replaces host-page `localStorage[pathname]` (which leaked host quota, collided across query params,
 * and was readable/writable by host JS) with a bounded LRU map in `chrome.storage.local`
 * keyed by `origin + pathname + search + lang + hash` (with in-memory fallback for Node tests).
 */

import { rpc } from "../shared/rpc.ts";

export const EDIT_OVERRIDES_STORAGE_KEY = "bilingualFlowEditOverrides";
const MAX_STORED_OVERRIDES = 400;
const OVERRIDE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export interface EditOverrideEntry {
  value: string;
  at: number;
}

let memCache: Map<string, EditOverrideEntry> | null = null;
let loadPromise: Promise<Map<string, EditOverrideEntry>> | null = null;
let storageListenerFn: ((changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) | null = null;

const SENSITIVE_QUERY_PARAM_RE = /(?:^|[_-])(token|code|auth|key|apikey|secret|sig|signature|session|ticket|jwt|password|passwd|access|refresh|credential|nonce)(?:$|[_-])/i;

function syncMemCacheFromRaw(raw: unknown): Map<string, EditOverrideEntry> {
  const map = new Map<string, EditOverrideEntry>();
  const now = Date.now();
  if (raw && typeof raw === "object") {
    for (const [k, entry] of Object.entries(raw as Record<string, Partial<EditOverrideEntry> | undefined>)) {
      if (entry && typeof entry.value === "string" && now - (entry.at || 0) <= OVERRIDE_TTL_MS) {
        map.set(k, { value: entry.value, at: entry.at || now });
      }
    }
  }
  memCache = map;
  return map;
}

function attachStorageChangeListener(): void {
  if (storageListenerFn) return;
  const onChanged = globalThis.chrome?.storage?.onChanged;
  if (typeof onChanged?.addListener !== "function") return;
  storageListenerFn = (changes, areaName) => {
    if (areaName !== "local" || !changes || !(EDIT_OVERRIDES_STORAGE_KEY in changes)) return;
    syncMemCacheFromRaw(changes[EDIT_OVERRIDES_STORAGE_KEY]?.newValue);
  };
  onChanged.addListener(storageListenerFn);
}

export function detachEditStoreListener(): void {
  if (!storageListenerFn) return;
  try {
    globalThis.chrome?.storage?.onChanged?.removeListener?.(storageListenerFn);
  } catch {}
  storageListenerFn = null;
}

export function applyEditOverridesUpdate(update: {
  cleared?: boolean;
  key?: string;
  value?: string | null;
  at?: number;
} | null | undefined): void {
  if (!update || typeof update !== "object") return;
  if (update.cleared) {
    memCache = new Map();
    return;
  }
  if (!memCache || typeof update.key !== "string" || !update.key) return;
  if (update.value === null || update.value === undefined) {
    memCache.delete(update.key);
  } else {
    if (memCache.has(update.key)) memCache.delete(update.key);
    memCache.set(update.key, {
      value: String(update.value),
      at: typeof update.at === "number" && Number.isFinite(update.at) ? update.at : Date.now(),
    });
  }
}

function hashText(text: unknown): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x01000193);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export function buildEditOverrideKey(
  sourceText: string,
  targetLang: string,
  href: string = typeof location !== "undefined" ? location.href : "",
): string {
  let routePart = "/";
  try {
    const u = new URL(href || "http://localhost/");
    const safeParams = new URLSearchParams();
    for (const [k, v] of u.searchParams.entries()) {
      if (!SENSITIVE_QUERY_PARAM_RE.test(k)) safeParams.append(k, v);
    }
    const qs = safeParams.toString();
    routePart = `${u.origin}${u.pathname}${qs ? `?${qs}` : ""}`;
  } catch {
    routePart = String(href || "/").split("#")[0].split("?")[0];
  }
  return `${routePart}|${targetLang || "zh-CN"}|${hashText(sourceText)}`;
}

function canUseSwRpc(): boolean {
  return Boolean(globalThis.chrome?.runtime?.id && typeof globalThis.chrome?.runtime?.sendMessage === "function");
}

async function ensureLoaded(): Promise<Map<string, EditOverrideEntry>> {
  if (!canUseSwRpc()) attachStorageChangeListener();
  if (memCache) return memCache;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    let raw: unknown = null;
    if (canUseSwRpc()) {
      try {
        raw = await rpc("getEditOverrides");
      } catch {
        raw = null;
      }
    } else {
      try {
        const storage = globalThis.chrome?.storage?.local;
        if (storage?.get) {
          const data = await storage.get(EDIT_OVERRIDES_STORAGE_KEY);
          raw = data?.[EDIT_OVERRIDES_STORAGE_KEY];
        }
      } catch {}
    }
    return syncMemCacheFromRaw(raw);
  })();
  try {
    return await loadPromise;
  } finally {
    loadPromise = null;
  }
}

function persistEntryOrMap(map: Map<string, EditOverrideEntry>, changedKey?: string, changedVal?: string | null): void {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (now - (v?.at || 0) > OVERRIDE_TTL_MS) map.delete(k);
  }
  while (map.size > MAX_STORED_OVERRIDES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  if (canUseSwRpc() && changedKey) {
    rpc("setEditOverride", { key: changedKey, value: changedVal ?? null }).catch(() => {});
    return;
  }
  try {
    const storage = globalThis.chrome?.storage?.local;
    if (storage?.set) {
      storage.set({ [EDIT_OVERRIDES_STORAGE_KEY]: Object.fromEntries(map.entries()) }).catch?.(() => {});
    }
  } catch {}
}

export function preloadEditOverrides(): Promise<Map<string, EditOverrideEntry>> {
  return ensureLoaded();
}

export function loadEditOverrideSync(sourceText: string, targetLang: string, href?: string): string | null {
  if (!memCache) return null;
  const key = buildEditOverrideKey(sourceText, targetLang, href);
  const entry = memCache.get(key);
  if (!entry) return null;
  if (Date.now() - (entry.at || 0) > OVERRIDE_TTL_MS) {
    memCache.delete(key);
    return null;
  }
  return entry.value;
}

export async function loadEditOverride(sourceText: string, targetLang: string, href?: string): Promise<string | null> {
  const map = await ensureLoaded();
  const key = buildEditOverrideKey(sourceText, targetLang, href);
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() - (entry.at || 0) > OVERRIDE_TTL_MS) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

export async function saveEditOverride(
  sourceText: string,
  targetLang: string,
  editedText: unknown,
  href?: string,
): Promise<void> {
  const map = await ensureLoaded();
  const key = buildEditOverrideKey(sourceText, targetLang, href);
  const val = String(editedText || "");
  if (map.has(key)) map.delete(key);
  map.set(key, { value: val, at: Date.now() });
  persistEntryOrMap(map, key, val);
}

export async function clearAllEditOverrides(): Promise<void> {
  memCache = new Map();
  if (canUseSwRpc()) {
    await rpc("clearEditOverrides").catch(() => {});
    return;
  }
  try {
    const storage = globalThis.chrome?.storage?.local;
    if (storage?.remove) await storage.remove(EDIT_OVERRIDES_STORAGE_KEY);
  } catch {}
}
