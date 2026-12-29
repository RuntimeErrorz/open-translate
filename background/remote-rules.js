/**
 * BilingualFlow — Remote Site Rules Feed Subscription, Validation & 24h Alarm Sync
 */

import { validateSiteRules } from "../shared/site-rules.js";

export const REMOTE_RULES_ALARM = "bf:remote-rules";
export const REMOTE_RULES_STORAGE_KEY = "bilingualFlowRemoteRulesCache";
const MAX_REMOTE_BYTES = 1_500_000;
const REMOTE_FETCH_TIMEOUT_MS = 8_000;
const REMOTE_CSS_DANGER_RE = /@import\b|\burl\s*\(\s*['"]?\s*(?:https?:|\/\/)/i;

let refreshInFlight = null;
let refreshInFlightUrl = "";

function sanitizeRemoteCss(rule) {
  if (!rule || typeof rule !== "object") return rule;
  const cleanCssList = (list) =>
    Array.isArray(list) ? list.filter((css) => typeof css === "string" && !REMOTE_CSS_DANGER_RE.test(css)) : list;
  const out = { ...rule };
  if (out.injectedCss) out.injectedCss = cleanCssList(out.injectedCss);
  if (out.additionalInjectedCss) out.additionalInjectedCss = cleanCssList(out.additionalInjectedCss);
  if (out.immediatelyInjectedCss) out.immediatelyInjectedCss = cleanCssList(out.immediatelyInjectedCss);
  for (const field of ["globalStyles", "additionalGlobalStyles"]) {
    if (out[field] && typeof out[field] === "object" && !Array.isArray(out[field])) {
      const cleaned = {};
      for (const [sel, styleObj] of Object.entries(out[field])) {
        if (!styleObj || typeof styleObj !== "object") continue;
        const safeProps = {};
        for (const [k, v] of Object.entries(styleObj)) {
          if (!REMOTE_CSS_DANGER_RE.test(String(v ?? ""))) safeProps[k] = v;
        }
        if (Object.keys(safeProps).length) cleaned[sel] = safeProps;
      }
      out[field] = cleaned;
    }
  }
  return out;
}

export function parseRemoteRulePayload(value) {
  const rules = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray(value.rules)
      ? value.rules
      : [];
  return rules.filter((r) => validateSiteRules(r).ok).map(sanitizeRemoteCss);
}

function normalizeRemoteUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).href;
  } catch {
    return trimmed;
  }
}

function isAllowedRemoteUrl(parsedUrl) {
  if (parsedUrl.protocol === "https:") return true;
  if (parsedUrl.protocol === "http:") {
    const h = parsedUrl.hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  }
  return false;
}

async function readResponseWithLimit(res, maxBytes) {
  const contentLen = Number(res.headers?.get?.("content-length") || 0);
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    throw new Error("Remote rule payload exceeds 1.5MB.");
  }
  if (!res.body?.getReader) {
    const text = await res.text();
    if (text.length > maxBytes) throw new Error("Remote rule payload exceeds 1.5MB.");
    return text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value?.byteLength || 0;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        throw new Error("Remote rule payload exceeds 1.5MB.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}

export async function readRemoteRulesCache() {
  if (!globalThis.chrome?.storage?.local) return { url: "", fetchedAt: 0, rules: [], error: "" };
  const data = await chrome.storage.local.get(REMOTE_RULES_STORAGE_KEY);
  return data[REMOTE_RULES_STORAGE_KEY] || { url: "", fetchedAt: 0, rules: [], error: "" };
}

export async function refreshRemoteRulesNow(config, fetchImpl = fetch) {
  const url = config?.remoteRules?.url?.trim();
  if (!config?.remoteRules?.enabled || !url) {
    return { url: "", fetchedAt: 0, rules: [], error: "" };
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
    if (!isAllowedRemoteUrl(parsedUrl)) {
      throw new Error("Remote rule URL must use https (or localhost http for development).");
    }
  } catch (err) {
    const entry = { url, fetchedAt: Date.now(), rules: [], error: err.message };
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
    }
    return entry;
  }

  if (fetchImpl === fetch && refreshInFlight && refreshInFlightUrl === parsedUrl.href) {
    return refreshInFlight;
  }

  const run = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("Remote rule fetch timeout")), REMOTE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetchImpl(parsedUrl.href, { cache: "no-store", signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await readResponseWithLimit(res, MAX_REMOTE_BYTES);
      const json = JSON.parse(text);
      const rules = parseRemoteRulePayload(json);
      const entry = { url: parsedUrl.href, fetchedAt: Date.now(), rules, error: "" };
      if (globalThis.chrome?.storage?.local) {
        await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
      }
      return entry;
    } catch (err) {
      const prev = await readRemoteRulesCache();
      const entry = {
        url: parsedUrl.href,
        fetchedAt: Date.now(),
        rules: prev.url === parsedUrl.href ? prev.rules || [] : [],
        error: err?.message || "Failed to load remote rules.",
      };
      if (globalThis.chrome?.storage?.local) {
        await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
      }
      return entry;
    } finally {
      clearTimeout(timer);
    }
  })();

  if (fetchImpl === fetch) {
    refreshInFlight = run;
    refreshInFlightUrl = parsedUrl.href;
    run.finally(() => {
      if (refreshInFlight === run) {
        refreshInFlight = null;
        refreshInFlightUrl = "";
      }
    });
  }
  return run;
}

export async function getActiveRemoteRules(config) {
  if (!config?.remoteRules?.enabled || !config?.remoteRules?.url) return [];
  const normalizedTarget = normalizeRemoteUrl(config.remoteRules.url);
  const cache = await readRemoteRulesCache();
  const refreshMs = Math.max(1, Number(config.remoteRules.refreshHours) || 24) * 3600 * 1000;
  if (
    normalizeRemoteUrl(cache.url) === normalizedTarget &&
    Date.now() - (cache.fetchedAt || 0) < refreshMs
  ) {
    return cache.rules || [];
  }
  const fresh = await refreshRemoteRulesNow(config);
  return fresh.rules || [];
}

export async function syncRemoteRulesAlarm(config) {
  if (!globalThis.chrome?.alarms) return;
  if (config?.remoteRules?.enabled && config?.remoteRules?.url) {
    const periodInMinutes = Math.max(60, (Number(config.remoteRules.refreshHours) || 24) * 60);
    // Avoid resetting the existing alarm schedule on every MV3 Service Worker wake-up
    const existing = await chrome.alarms.get?.(REMOTE_RULES_ALARM).catch(() => null);
    if (existing && existing.periodInMinutes === periodInMinutes) return;
    await chrome.alarms.create(REMOTE_RULES_ALARM, { periodInMinutes });
  } else {
    await chrome.alarms.clear(REMOTE_RULES_ALARM);
  }
}

export function registerRemoteRulesScheduler(getConfig) {
  if (!globalThis.chrome?.alarms) return () => {};
  const ensureAlarm = async () => {
    const cfg = await getConfig();
    await syncRemoteRulesAlarm(cfg);
  };
  const onAlarm = async (alarm) => {
    if (alarm?.name === REMOTE_RULES_ALARM) {
      const cfg = await getConfig();
      await refreshRemoteRulesNow(cfg);
    }
  };
  chrome.alarms.onAlarm.addListener(onAlarm);
  ensureAlarm().catch(() => {});
  return () => chrome.alarms.onAlarm.removeListener(onAlarm);
}
