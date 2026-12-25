/**
 * BilingualFlow — Remote Site Rules Feed Subscription, Validation & 24h Alarm Sync
 */

import { validateSiteRules } from "../shared/site-rules.js";

export const REMOTE_RULES_ALARM = "bf:remote-rules";
export const REMOTE_RULES_STORAGE_KEY = "bilingualFlowRemoteRulesCache";
const MAX_REMOTE_BYTES = 1_500_000;

export function parseRemoteRulePayload(value) {
  const rules = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray(value.rules)
      ? value.rules
      : [];
  return rules.filter((r) => validateSiteRules(r).ok);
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
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error("Remote rule URL must be http or https.");
    }
  } catch (err) {
    const entry = { url, fetchedAt: Date.now(), rules: [], error: err.message };
    if (globalThis.chrome?.storage?.local) {
      await chrome.storage.local.set({ [REMOTE_RULES_STORAGE_KEY]: entry });
    }
    return entry;
  }

  try {
    const res = await fetchImpl(parsedUrl.href, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > MAX_REMOTE_BYTES) throw new Error("Remote rule payload exceeds 1.5MB.");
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
  }
}

export async function getActiveRemoteRules(config) {
  if (!config?.remoteRules?.enabled || !config?.remoteRules?.url) return [];
  const cache = await readRemoteRulesCache();
  const refreshMs = Math.max(1, Number(config.remoteRules.refreshHours) || 24) * 3600 * 1000;
  if (cache.url === config.remoteRules.url && Date.now() - (cache.fetchedAt || 0) < refreshMs) {
    return cache.rules || [];
  }
  const fresh = await refreshRemoteRulesNow(config);
  return fresh.rules || [];
}

export async function syncRemoteRulesAlarm(config) {
  if (!globalThis.chrome?.alarms) return;
  if (config?.remoteRules?.enabled && config?.remoteRules?.url) {
    const periodInMinutes = Math.max(60, (Number(config.remoteRules.refreshHours) || 24) * 60);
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
