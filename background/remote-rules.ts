/**
 * BilingualFlow — Remote Site Rules Feed Subscription, Validation & 24h Alarm Sync
 */

import { isDangerousRuleCss, validateSiteRules } from "../shared/site-rules.ts";
import type { OpenTranslateConfig, SiteRule } from "../shared/types.ts";

export interface RemoteRulesCacheEntry {
  url: string;
  fetchedAt: number;
  failedAt?: number;
  rules: SiteRule[];
  error: string;
}

export const REMOTE_RULES_ALARM = "bf:remote-rules";
export const REMOTE_RULES_STORAGE_KEY = "bilingualFlowRemoteRulesCache";
const MAX_REMOTE_BYTES = 1_500_000;
const REMOTE_FETCH_TIMEOUT_MS = 8_000;
const REMOTE_ERROR_RETRY_COOLDOWN_MS = 10 * 60 * 1000;
const MAX_REMOTE_REDIRECTS = 5;

let refreshInFlight: Promise<RemoteRulesCacheEntry> | null = null;
let refreshInFlightUrl = "";
let refreshSeq = 0;

export function sanitizeRemoteCss(rule: SiteRule): SiteRule {
  if (!rule || typeof rule !== "object") return rule;
  const cleanCssList = (list: unknown): string[] | unknown =>
    Array.isArray(list) ? list.filter((css): css is string => typeof css === "string" && !isDangerousRuleCss(css)) : list;
  const out: SiteRule = { ...rule };
  if (out.injectedCss) out.injectedCss = cleanCssList(out.injectedCss) as string[];
  if (out.additionalInjectedCss) out.additionalInjectedCss = cleanCssList(out.additionalInjectedCss) as string[];
  if (out.immediatelyInjectedCss) out.immediatelyInjectedCss = cleanCssList(out.immediatelyInjectedCss) as string[];
  for (const field of ["globalStyles", "additionalGlobalStyles"] as const) {
    const fieldVal = out[field];
    if (fieldVal && typeof fieldVal === "object" && !Array.isArray(fieldVal)) {
      const cleaned: Record<string, unknown> = {};
      for (const [sel, val] of Object.entries(fieldVal)) {
        if (sel === "__proto__" || sel === "constructor" || sel === "prototype" || isDangerousRuleCss(sel)) continue;
        if (typeof val === "string") {
          if (!isDangerousRuleCss(val)) cleaned[sel] = val;
        }
      }
      out[field] = cleaned as Record<string, string>;
    }
  }
  return out;
}

export function parseRemoteRulePayload(value: unknown): SiteRule[] {
  const rules = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { rules?: unknown }).rules)
      ? ((value as { rules: unknown[] }).rules)
      : [];
  return rules.filter((r): r is SiteRule => validateSiteRules(r).ok).map(sanitizeRemoteCss);
}

function normalizeRemoteUrl(raw: unknown): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).href;
  } catch {
    return trimmed;
  }
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

function isBlockedPrivateOrMetadataHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  const bare = h.startsWith("[") && h.endsWith("]") ? h.slice(1, -1) : h;
  if (
    bare === "metadata.google.internal" ||
    bare === "metadata" ||
    bare === "0.0.0.0" ||
    bare === "::" ||
    bare === "::1" ||
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare === "fd00:ec2::254"
  ) {
    return true;
  }
  if (/^(?:0|127|10)\./.test(bare) || /^192\.168\./.test(bare) || /^169\.254\./.test(bare)) {
    return true;
  }
  const m100 = /^100\.(\d+)\./.exec(bare);
  if (m100 && Number(m100[1]) >= 64 && Number(m100[1]) <= 127) return true;
  const m172 = /^172\.(\d+)\./.exec(bare);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (/^(?:fe80:|fc|fd|::ffff:(?:127\.|10\.|192\.168\.|169\.254\.|0\.|7f|a9fe:))/i.test(bare)) {
    return true;
  }
  return false;
}

export function isAllowedRemoteUrl(parsedUrl: URL | string): boolean {
  const u = parsedUrl instanceof URL ? parsedUrl : new URL(String(parsedUrl || ""));
  if (u.protocol === "https:") {
    return !isBlockedPrivateOrMetadataHost(u.hostname);
  }
  if (u.protocol === "http:") {
    return isLoopbackHost(u.hostname);
  }
  return false;
}

function isAllowedRedirectHop(fromUrl: URL, nextUrl: URL): boolean {
  if (!isAllowedRemoteUrl(nextUrl)) return false;
  // Never allow HTTPS -> HTTP downgrade or external host -> loopback redirect
  if (fromUrl.protocol === "https:" && nextUrl.protocol !== "https:") return false;
  if (!isLoopbackHost(fromUrl.hostname) && isLoopbackHost(nextUrl.hostname)) return false;
  return true;
}

async function readResponseWithLimit(res: Response, maxBytes: number): Promise<string> {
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

export async function readRemoteRulesCache(): Promise<RemoteRulesCacheEntry> {
  if (!globalThis.chrome?.storage?.local) return { url: "", fetchedAt: 0, rules: [], error: "" };
  const data = await chrome.storage.local.get(REMOTE_RULES_STORAGE_KEY);
  return (data[REMOTE_RULES_STORAGE_KEY] as RemoteRulesCacheEntry | undefined) || { url: "", fetchedAt: 0, rules: [], error: "" };
}

export async function refreshRemoteRulesNow(
  config: Partial<OpenTranslateConfig> | null | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<RemoteRulesCacheEntry> {
  const url = config?.remoteRules?.url?.trim();
  if (!config?.remoteRules?.enabled || !url) {
    return { url: "", fetchedAt: 0, rules: [], error: "" };
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
    if (!isAllowedRemoteUrl(parsedUrl)) {
      throw new Error("Remote rule URL must use https (or localhost http for development).");
    }
  } catch (err) {
    const entry: RemoteRulesCacheEntry = {
      url,
      fetchedAt: 0,
      failedAt: Date.now(),
      rules: [],
      error: err instanceof Error ? err.message : String(err),
    };
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
    }
    return entry;
  }

  if (fetchImpl === fetch && refreshInFlight && refreshInFlightUrl === parsedUrl.href) {
    return refreshInFlight;
  }

  const seq = ++refreshSeq;
  const run = (async (): Promise<RemoteRulesCacheEntry> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("Remote rule fetch timeout")), REMOTE_FETCH_TIMEOUT_MS);
    try {
      let currentUrl = parsedUrl;
      let res!: Response;
      for (let hop = 0; hop <= MAX_REMOTE_REDIRECTS; hop++) {
        res = await fetchImpl(currentUrl.href, {
          cache: "no-store",
          credentials: "omit",
          redirect: "manual",
          signal: ctrl.signal,
        });
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers?.get?.("location");
          if (!loc) throw new Error(`HTTP ${res.status}`);
          if (hop === MAX_REMOTE_REDIRECTS) {
            throw new Error("Remote rule fetch exceeded maximum redirects.");
          }
          let nextUrl: URL;
          try {
            nextUrl = new URL(loc, currentUrl);
          } catch {
            throw new Error("Remote rule redirect resolved to an invalid URL.");
          }
          if (!isAllowedRedirectHop(currentUrl, nextUrl)) {
            throw new Error("Remote rule redirect target is not allowed (SSRF protection).");
          }
          res.body?.cancel?.().catch(() => {});
          currentUrl = nextUrl;
          continue;
        }
        break;
      }
      if (res.url) {
        let finalUrl: URL;
        try {
          finalUrl = new URL(res.url);
        } catch {
          throw new Error("Remote rule redirect resolved to an invalid URL.");
        }
        if (finalUrl.href !== currentUrl.href ? !isAllowedRedirectHop(currentUrl, finalUrl) : !isAllowedRemoteUrl(finalUrl)) {
          throw new Error("Remote rule redirect target is not allowed (SSRF protection).");
        }
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await readResponseWithLimit(res, MAX_REMOTE_BYTES);
      const json: unknown = JSON.parse(text);
      const rules = parseRemoteRulePayload(json);
      const entry: RemoteRulesCacheEntry = { url: parsedUrl.href, fetchedAt: Date.now(), failedAt: 0, rules, error: "" };
      if (globalThis.chrome?.storage?.local && seq === refreshSeq) {
        await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
      }
      return entry;
    } catch (err) {
      const prev = await readRemoteRulesCache();
      const sameUrl = prev.url === parsedUrl.href;
      const entry: RemoteRulesCacheEntry = {
        url: parsedUrl.href,
        fetchedAt: sameUrl ? prev.fetchedAt || 0 : 0,
        failedAt: Date.now(),
        rules: sameUrl ? prev.rules || [] : [],
        error: err instanceof Error && err.message ? err.message : "Failed to load remote rules.",
      };
      if (globalThis.chrome?.storage?.local && seq === refreshSeq) {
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

export async function getActiveRemoteRules(config: Partial<OpenTranslateConfig> | null | undefined): Promise<SiteRule[]> {
  if (!config?.remoteRules?.enabled || !config?.remoteRules?.url) return [];
  const normalizedTarget = normalizeRemoteUrl(config.remoteRules.url);
  const cache = await readRemoteRulesCache();
  const refreshMs = Math.max(1, Number(config.remoteRules.refreshHours) || 24) * 3600 * 1000;
  const sameUrl = normalizeRemoteUrl(cache.url) === normalizedTarget;
  const now = Date.now();
  if (sameUrl && cache.fetchedAt > 0 && now - cache.fetchedAt < refreshMs) {
    return cache.rules || [];
  }
  if (sameUrl && cache.failedAt && now - cache.failedAt < REMOTE_ERROR_RETRY_COOLDOWN_MS) {
    return cache.rules || [];
  }
  // Stale-while-revalidate when we already have cached rules for this URL
  if (sameUrl && cache.rules?.length) {
    refreshRemoteRulesNow(config).catch(() => {});
    return cache.rules;
  }
  const fresh = await refreshRemoteRulesNow(config);
  return fresh.rules || [];
}

export async function syncRemoteRulesAlarm(config: Partial<OpenTranslateConfig> | null | undefined): Promise<void> {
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

export function registerRemoteRulesScheduler(getConfig: () => Promise<OpenTranslateConfig>): () => void {
  if (!globalThis.chrome?.alarms) return () => {};
  const ensureAlarm = async () => {
    const cfg = await getConfig();
    await syncRemoteRulesAlarm(cfg);
  };
  const onAlarm = async (alarm: chrome.alarms.Alarm) => {
    if (alarm?.name === REMOTE_RULES_ALARM) {
      try {
        const cfg = await getConfig();
        await refreshRemoteRulesNow(cfg);
      } catch {}
    }
  };
  chrome.alarms.onAlarm.addListener(onAlarm);
  ensureAlarm().catch(() => {});
  return () => chrome.alarms.onAlarm.removeListener(onAlarm);
}
