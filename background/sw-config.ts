/**
 * Service Worker Config Store, Sender Privilege Enforcement, Secret Sanitization,
 * Encrypted Backup Import/Export & Site-Rule Picker Persistence.
 * Extracted from `background/service-worker.js`.
 */

import { CONFIG_STORAGE_KEY, DEFAULT_CONFIG, mergeConfig } from "../shared/constants.ts";
import { isDangerousRuleCss, validateSiteRules } from "../shared/site-rules.ts";
import type { OpenTranslateConfig, SiteRule } from "../shared/types.ts";
import {
  decryptConfigSecrets,
  encryptConfigSecrets,
  hasEncryptedSecrets,
  PROVIDER_SECRET_FIELDS,
} from "./crypto.ts";
import { isAllowedRemoteUrl, syncRemoteRulesAlarm } from "./remote-rules.ts";

export interface ExportConfigRequest {
  includeTerms?: boolean;
  includeSecrets?: boolean;
  password?: string;
}

export interface ImportConfigRequest {
  config?: Record<string, unknown>;
  password?: string;
  preserveLocalSecrets?: boolean;
}

export interface UpsertSiteRuleRequest {
  field?: string;
  selector?: string;
  pageUrl?: string;
  remove?: boolean;
}

export const PICKER_ALLOWED_RULE_FIELDS = new Set([
  "additionalExcludeSelectors",
  "additionalStayOriginalSelectors",
  "additionalSelectors",
  "skipIgnoreSelectors",
  "additionalAtomicBlockSelectors",
]);

export const CONTENT_WRITABLE_CONFIG_KEYS = new Set([
  "translationMode",
  "translationArea",
  "translationMask",
  "floatBallBlockUrls",
  "floatBallTopPct",
  "inputTargetLanguage",
]);

export const SUBFRAME_WRITABLE_CONFIG_KEYS = new Set(["inputTargetLanguage"]);

export const ALLOWED_FRAME_BROADCAST_ACTIONS = new Set([
  "syncFrameState",
  "toggleTranslatePage",
  "toggleTranslationMode",
  "setTranslationArea",
  "immediateTranslateToEnd",
]);

const EXTRA_REDACT_FIELDS = ["accessKeyId", "secretId", "appId", "appKey", "clientId"] as const;
const PRESERVE_SECRET_FIELDS = [...PROVIDER_SECRET_FIELDS, ...EXTRA_REDACT_FIELDS] as const;
const SENSITIVE_QUERY_KEYS = /^(?:key|api[_-]?key|token|access[_-]?token|auth|secret|password|sig|signature)$/i;

export function isPrivilegedExtensionSender(sender: chrome.runtime.MessageSender | null | undefined): boolean {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  const extOrigin = chrome.runtime.getURL("");
  if (typeof sender.url !== "string" || !sender.url.startsWith(extOrigin)) return false;
  if (sender.tab) {
    // Top-level extension pages opened in a browser tab (e.g. options_page) include sender.tab.
    // Only allow the top frame of a tab whose URL belongs to this extension's own origin.
    if (sender.frameId !== undefined && sender.frameId !== 0) return false;
    if (typeof sender.tab.url !== "string" || !sender.tab.url.startsWith(extOrigin)) {
      return false;
    }
  }
  return true;
}

export function assertPrivilegedSender(sender: chrome.runtime.MessageSender | null | undefined, method: string): void {
  if (!isPrivilegedExtensionSender(sender)) {
    throw new Error(`Permission denied for RPC "${method}"`);
  }
}

export function sanitizeUrlSecrets(rawUrl: string): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return rawUrl;
  try {
    const u = new URL(rawUrl);
    let mutated = false;
    if (u.username || u.password) {
      u.username = "";
      u.password = "";
      mutated = true;
    }
    for (const k of Array.from(u.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.test(k)) {
        u.searchParams.set(k, "");
        mutated = true;
      }
    }
    return mutated ? u.toString() : rawUrl;
  } catch {
    return rawUrl;
  }
}

export function scrubErrorMessage(raw: unknown): string {
  return String(raw || "")
    .replace(/\b(Bearer|DeepL-Auth-Key)\s+[A-Za-z0-9._~+/:=-]{8,}/gi, "$1 [REDACTED]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_KEY]")
    .replace(/\bsk-(?:proj|ant|svcacct|live|test)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_KEY]")
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_KEY]")
    .replace(/\b(?:gh[pous]|glpat|hf|github_pat)_[A-Za-z0-9._-]{8,}/g, "[REDACTED_KEY]")
    .replace(/\bglpat-[A-Za-z0-9._-]{12,}/g, "[REDACTED_KEY]")
    .replace(/([?&](?:key|api[_-]?key|token|access[_-]?token|auth|secret|password|sig|signature)=)[^&\s"'<>]+/gi, "$1[REDACTED]")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^:@\s/]+:[^@\s/]+@)/gi, "$1[REDACTED]@");
}

export function sanitizeConfigForContent(config: OpenTranslateConfig): OpenTranslateConfig {
  const clone = structuredClone(config);
  for (const p of Object.values(clone.providers || {})) {
    if (!p || typeof p !== "object") continue;
    for (const field of PROVIDER_SECRET_FIELDS) {
      if (field === "headersJson") {
        if (p[field]) p[field] = "{}";
      } else if (p[field]) {
        p[field] = "";
      }
    }
    for (const field of EXTRA_REDACT_FIELDS) {
      if (p[field]) p[field] = "";
    }
    if (p.apiUrl) p.apiUrl = sanitizeUrlSecrets(p.apiUrl);
    if (p.url) p.url = sanitizeUrlSecrets(p.url);
    if (p.endpoint) p.endpoint = sanitizeUrlSecrets(p.endpoint);
  }
  if (clone.remoteRules?.url) {
    clone.remoteRules.url = sanitizeUrlSecrets(clone.remoteRules.url);
  }
  return clone;
}

let saveConfigChain: Promise<unknown> = Promise.resolve();
let editOverrideChain: Promise<unknown> = Promise.resolve();
let cachedConfig: OpenTranslateConfig | null = null;
let loadConfigPromise: Promise<OpenTranslateConfig> | null = null;
let configWriteEpoch = 0;

export const EDIT_OVERRIDES_STORAGE_KEY = "bilingualFlowEditOverrides";
const MAX_EDIT_OVERRIDES = 400;
const EDIT_OVERRIDE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

let internalConfigWriteDepth = 0;

function broadcastPayloadToTabs(payload: Record<string, unknown>): void {
  if (!chrome.tabs?.query || !chrome.tabs?.sendMessage) return;
  try {
    chrome.tabs
      .query({})
      .then((tabs) => {
        for (const tab of tabs || []) {
          if (typeof tab?.id !== "number") continue;
          const u = String(tab.url || "");
          if (u && !/^(?:https?|file):/i.test(u)) continue;
          chrome.tabs.sendMessage(tab.id, payload).catch?.(() => {});
        }
      })
      .catch?.(() => {});
  } catch {}
}

function broadcastSanitizedConfigToTabs(next: OpenTranslateConfig): void {
  const sanitized = sanitizeConfigForContent(next);
  broadcastPayloadToTabs({ namespace: "bilingualFlow", action: "configUpdated", config: sanitized });
}

export function registerConfigStorageListener(): void {
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes[CONFIG_STORAGE_KEY]) {
      configWriteEpoch += 1;
      cachedConfig = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue as Partial<OpenTranslateConfig>);
      if (internalConfigWriteDepth === 0) {
        broadcastSanitizedConfigToTabs(cachedConfig);
      }
    }
  });
}

export async function getConfig(): Promise<OpenTranslateConfig> {
  if (cachedConfig) return structuredClone(cachedConfig);
  if (!loadConfigPromise) {
    const startEpoch = configWriteEpoch;
    loadConfigPromise = chrome.storage.local
      .get(CONFIG_STORAGE_KEY)
      .then((data) => {
        const loaded = mergeConfig(data[CONFIG_STORAGE_KEY] as Partial<OpenTranslateConfig> | undefined);
        if (configWriteEpoch === startEpoch) {
          cachedConfig = loaded;
        }
        return cachedConfig || loaded;
      })
      .finally(() => {
        loadConfigPromise = null;
      });
  }
  const cfg = await loadConfigPromise;
  return structuredClone(cfg);
}

function enqueueConfigTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const task = saveConfigChain.then(fn, fn);
  saveConfigChain = task.catch(() => {});
  return task;
}

async function writeConfigCommitted(
  next: OpenTranslateConfig,
  syncRemoteAlarm: boolean,
): Promise<OpenTranslateConfig> {
  internalConfigWriteDepth += 1;
  try {
    await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: next });
  } finally {
    internalConfigWriteDepth = Math.max(0, internalConfigWriteDepth - 1);
  }
  configWriteEpoch += 1;
  cachedConfig = next;
  broadcastSanitizedConfigToTabs(next);
  if (syncRemoteAlarm) {
    syncRemoteRulesAlarm(next).catch(() => {});
  }
  return structuredClone(next);
}

export function saveConfig(
  partial: Partial<OpenTranslateConfig> | Record<string, unknown>,
  { replaceAll = false }: { replaceAll?: boolean } = {},
): Promise<OpenTranslateConfig> {
  return enqueueConfigTransaction(async () => {
    const cleanPartial = partial && typeof partial === "object" && !Array.isArray(partial) ? partial : {};
    const next = replaceAll
      ? mergeConfig(cleanPartial as Partial<OpenTranslateConfig>)
      : mergeConfig({ ...(await getConfig()), ...cleanPartial } as Partial<OpenTranslateConfig>);
    return writeConfigCommitted(
      next,
      replaceAll || Object.prototype.hasOwnProperty.call(cleanPartial, "remoteRules"),
    );
  });
}

export async function exportConfigData(data?: ExportConfigRequest | null): Promise<OpenTranslateConfig> {
  const config = await getConfig();
  let out = structuredClone(config);
  if (data?.includeTerms === false) {
    out.glossary = [];
    out.glossaries = [];
  }
  if (data?.includeSecrets) {
    const pass = typeof data?.password === "string" && data.password.trim() ? data.password : "";
    if (pass) {
      out = await encryptConfigSecrets(out, pass);
    }
  } else {
    out = sanitizeConfigForContent(out);
  }
  return out;
}

function validateImportedUrls(cfg: Record<string, unknown>): void {
  const remoteRules = cfg?.remoteRules as { url?: unknown } | undefined;
  const remoteUrl = String(remoteRules?.url || "").trim();
  if (remoteUrl) {
    let parsed: URL;
    try {
      parsed = new URL(remoteUrl);
    } catch {
      throw new Error("导入配置中的远程规则 URL 格式无效");
    }
    if (!isAllowedRemoteUrl(parsed)) {
      throw new Error("导入配置中的远程规则 URL 仅允许 HTTPS（或本地 localhost 调试地址）");
    }
  }
  const providers = (cfg?.providers || {}) as Record<string, unknown>;
  for (const [id, p] of Object.entries(providers)) {
    if (!p || typeof p !== "object") continue;
    const pObj = p as Record<string, unknown>;
    for (const key of ["apiUrl", "url", "endpoint"]) {
      const raw = String(pObj[key] || "").trim();
      if (!raw) continue;
      let u: URL;
      try {
        u = new URL(raw);
      } catch {
        throw new Error(`导入配置中服务 "${id}" 的 ${key} 格式无效`);
      }
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        throw new Error(`导入配置中服务 "${id}" 的 ${key} 仅支持 http/https 协议`);
      }
    }
  }
}

export async function importEncryptedConfigData(data?: ImportConfigRequest | null): Promise<OpenTranslateConfig> {
  const rawCfg = data?.config;
  if (!rawCfg || typeof rawCfg !== "object" || Array.isArray(rawCfg)) {
    throw new Error("配置数据格式无效（需要 JSON 对象）");
  }
  if (hasEncryptedSecrets(rawCfg) && !data?.password) {
    throw new Error("该备份包含加密凭据，请先填写解密口令后再导入");
  }
  if (Array.isArray(rawCfg.customSiteRules) && rawCfg.customSiteRules.length > 0) {
    const check = validateSiteRules(rawCfg.customSiteRules);
    if (!check.ok) {
      throw new Error(`自定义规则无效：${check.errors.join("; ")}`);
    }
  }
  if (typeof rawCfg.customGlobalCss === "string" && isDangerousRuleCss(rawCfg.customGlobalCss)) {
    throw new Error("导入配置中的 customGlobalCss 包含不安全的 CSS 指令（@import / url / expression / behavior）");
  }
  validateImportedUrls(rawCfg);
  const plain = data?.password
    ? await decryptConfigSecrets(rawCfg as unknown as OpenTranslateConfig, data.password)
    : (structuredClone(rawCfg) as unknown as OpenTranslateConfig);
  if (data?.preserveLocalSecrets) {
    const currentCfg = await getConfig();
    for (const [id, curP] of Object.entries(currentCfg.providers || {})) {
      const incomingP = plain.providers?.[id];
      if (!incomingP || typeof incomingP !== "object" || !curP || typeof curP !== "object") continue;
      for (const field of PRESERVE_SECRET_FIELDS) {
        const incomingVal = incomingP[field];
        const isEmptySecret = !incomingVal || (field === "headersJson" && String(incomingVal).trim() === "{}");
        if (isEmptySecret && curP[field]) {
          incomingP[field] = curP[field];
        }
      }
    }
  }
  return saveConfig(plain, { replaceAll: true });
}

export async function resetConfigData(): Promise<OpenTranslateConfig> {
  return saveConfig(structuredClone(DEFAULT_CONFIG), { replaceAll: true });
}

export async function upsertCustomSiteRuleData(
  data: UpsertSiteRuleRequest | null | undefined,
  sender: chrome.runtime.MessageSender | null | undefined,
  isContentSender: boolean,
): Promise<{ saved: boolean; host: string; rule: SiteRule | null }> {
  if (isContentSender) {
    if (sender?.frameId !== undefined && sender.frameId !== 0) {
      throw new Error("Only top frame can modify site rules");
    }
  } else {
    assertPrivilegedSender(sender, "upsertCustomSiteRule");
  }
  const field = String(data?.field || "").trim();
  if (!PICKER_ALLOWED_RULE_FIELDS.has(field)) {
    throw new Error(`Disallowed site rule field: ${field}`);
  }
  const selector = String(data?.selector || "").trim();
  if (!selector || selector.length > 300 || /[\u0000-\u001F\u007F]/.test(selector)) {
    throw new Error("Invalid CSS selector");
  }
  const rawUrl = isContentSender ? (sender?.tab?.url || "") : (data?.pageUrl || "");
  let host = "";
  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
      host = parsedUrl.hostname.toLowerCase();
    }
  } catch {}
  if (!host) {
    throw new Error("Unsupported page URL for site rule picker");
  }
  return enqueueConfigTransaction(async () => {
    const cfg = await getConfig();
    const existing: SiteRule[] = Array.isArray(cfg.customSiteRules) ? structuredClone(cfg.customSiteRules) : [];
    const pickerId = `picker-${host}`;
    const idx = existing.findIndex(
      (r) =>
        r &&
        (r.id === pickerId ||
          (Array.isArray(r.matches) && r.matches.length === 1 && String(r.matches[0]).toLowerCase() === host)),
    );
    const remove = Boolean(data?.remove);
    let updatedRule: SiteRule | null = null;
    if (remove) {
      if (idx >= 0) {
        const rule = existing[idx];
        if (Array.isArray(rule[field])) {
          const filtered = (rule[field] as string[]).filter((s) => s !== selector);
          if (filtered.length === 0) delete rule[field];
          else rule[field] = filtered;
        }
        const hasRemainingFields = Object.keys(rule).some((k) => k !== "id" && k !== "matches");
        if (!hasRemainingFields && rule.id === pickerId) {
          existing.splice(idx, 1);
        } else {
          updatedRule = rule;
        }
      }
    } else if (idx < 0) {
      if (existing.length >= 500) {
        throw new Error("Custom site rules limit (500) reached");
      }
      updatedRule = { id: pickerId, matches: [host], [field]: [selector] };
      existing.push(updatedRule);
    } else {
      const rule = existing[idx];
      const prevList = Array.isArray(rule[field]) ? (rule[field] as string[]) : [];
      if (!prevList.includes(selector)) {
        if (prevList.length >= 200) {
          throw new Error("Site rule selector limit (200) reached");
        }
        rule[field] = [...prevList, selector];
      }
      updatedRule = rule;
    }
    if (existing.length > 0) {
      const validation = validateSiteRules(existing);
      if (!validation.ok) {
        throw new Error(validation.errors?.[0] || "Site rule validation failed");
      }
    }
    const next = mergeConfig({ ...cfg, customSiteRules: existing } as Partial<OpenTranslateConfig>);
    await writeConfigCommitted(next, false);
    return { saved: true, host, rule: updatedRule };
  });
}

export async function importCustomSiteRuleForSiteData(
  rawRuleInput: unknown,
  pageUrlInput: unknown,
  sender: chrome.runtime.MessageSender | null | undefined,
  isContentSender: boolean,
): Promise<{ ok: boolean; host: string; rule: SiteRule; config: OpenTranslateConfig }> {
  if (isContentSender) {
    if (sender?.frameId !== undefined && sender.frameId !== 0) {
      throw new Error("Only top frame can import site rules");
    }
  } else {
    assertPrivilegedSender(sender, "importCustomSiteRuleForSite");
  }

  let parsed: unknown = rawRuleInput;
  if (typeof rawRuleInput === "string") {
    const trimmed = rawRuleInput.trim();
    if (!trimmed || trimmed.length > 64_000) throw new Error("规则 JSON 为空或体积超限 (64KB)");
    parsed = JSON.parse(trimmed);
  }
  if (Array.isArray(parsed)) {
    if (parsed.length !== 1) throw new Error("单站点导入仅支持单个规则对象");
    parsed = parsed[0];
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("规则 JSON 必须为单个对象");
  }

  const rawUrl = isContentSender ? (sender?.tab?.url || "") : String(pageUrlInput || "");
  let host = "";
  try {
    const parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
      host = parsedUrl.hostname.toLowerCase();
    }
  } catch {}
  if (!host) {
    throw new Error("当前页面不支持导入站点规则");
  }

  const ruleCopy = structuredClone(parsed) as SiteRule;
  const pickerId = `picker-${host}`;
  if (isContentSender) {
    // Content-scoped import is strictly pinned to the active tab's hostname and strips CSS/attribute injection
    ruleCopy.matches = [host];
    ruleCopy.id = typeof ruleCopy.id === "string" && ruleCopy.id.trim() ? ruleCopy.id.trim().slice(0, 80) : pickerId;
    delete ruleCopy.injectedCss;
    delete ruleCopy.additionalInjectedCss;
    delete ruleCopy.immediatelyInjectedCss;
    delete ruleCopy.globalStyles;
    delete ruleCopy.additionalGlobalStyles;
    delete ruleCopy.globalAttributes;
    delete ruleCopy.initialGlobalAttributes;
    delete ruleCopy.additionalInitialGlobalAttributes;
  } else {
    if (!Array.isArray(ruleCopy.matches) || !ruleCopy.matches.length) ruleCopy.matches = [host];
    if (!ruleCopy.id) ruleCopy.id = pickerId;
  }

  const validation = validateSiteRules([ruleCopy]);
  if (!validation.ok) {
    throw new Error(validation.errors?.[0] || "站点规则校验失败");
  }

  return enqueueConfigTransaction(async () => {
    const cfg = await getConfig();
    const existing: SiteRule[] = Array.isArray(cfg.customSiteRules) ? structuredClone(cfg.customSiteRules) : [];
    const idx = existing.findIndex(
      (r) =>
        r &&
        (r.id === ruleCopy.id ||
          r.id === pickerId ||
          (Array.isArray(r.matches) && r.matches.length === 1 && String(r.matches[0]).toLowerCase() === host)),
    );
    if (idx >= 0) {
      existing[idx] = ruleCopy;
    } else {
      if (existing.length >= 500) throw new Error("Custom site rules limit (500) reached");
      existing.push(ruleCopy);
    }
    const next = mergeConfig({ ...cfg, customSiteRules: existing } as Partial<OpenTranslateConfig>);
    const saved = await writeConfigCommitted(next, false);
    return {
      ok: true,
      host,
      rule: ruleCopy,
      config: isContentSender ? sanitizeConfigForContent(saved) : saved,
    };
  });
}

function enqueueEditOverrideTx<T>(fn: () => Promise<T>): Promise<T> {
  const task = editOverrideChain.then(fn, fn);
  editOverrideChain = task.catch(() => {});
  return task;
}

export async function getEditOverridesData(): Promise<Record<string, { value: string; at: number }>> {
  const now = Date.now();
  const out: Record<string, { value: string; at: number }> = {};
  try {
    const data = await chrome.storage?.local?.get?.(EDIT_OVERRIDES_STORAGE_KEY);
    const raw = data?.[EDIT_OVERRIDES_STORAGE_KEY];
    if (raw && typeof raw === "object") {
      for (const [k, entry] of Object.entries(raw as Record<string, { value?: unknown; at?: unknown } | undefined>)) {
        if (entry && typeof entry.value === "string") {
          const at = typeof entry.at === "number" && Number.isFinite(entry.at) ? entry.at : now;
          if (now - at <= EDIT_OVERRIDE_TTL_MS) {
            out[k] = { value: entry.value, at };
          }
        }
      }
    }
  } catch {}
  return out;
}

export function setEditOverrideData(key: unknown, value: unknown): Promise<boolean> {
  const cleanKey = typeof key === "string" ? key.trim() : "";
  if (!cleanKey || cleanKey.length > 512) return Promise.resolve(false);
  return enqueueEditOverrideTx(async () => {
    const now = Date.now();
    const map = new Map<string, { value: string; at: number }>(Object.entries(await getEditOverridesData()));
    if (value === null || value === undefined) {
      map.delete(cleanKey);
    } else {
      const strVal = String(value).slice(0, 8000);
      if (map.has(cleanKey)) map.delete(cleanKey);
      map.set(cleanKey, { value: strVal, at: now });
    }
    for (const [k, v] of map.entries()) {
      if (now - v.at > EDIT_OVERRIDE_TTL_MS) map.delete(k);
    }
    while (map.size > MAX_EDIT_OVERRIDES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
    await chrome.storage?.local?.set?.({ [EDIT_OVERRIDES_STORAGE_KEY]: Object.fromEntries(map.entries()) });
    broadcastPayloadToTabs({
      namespace: "bilingualFlow",
      action: "editOverridesUpdated",
      key: cleanKey,
      value: value === null || value === undefined ? null : String(value).slice(0, 8000),
      at: now,
    });
    return true;
  });
}

export function clearEditOverridesData(): Promise<boolean> {
  return enqueueEditOverrideTx(async () => {
    await chrome.storage?.local?.remove?.(EDIT_OVERRIDES_STORAGE_KEY).catch?.(() => {});
    broadcastPayloadToTabs({
      namespace: "bilingualFlow",
      action: "editOverridesUpdated",
      cleared: true,
    });
    return true;
  });
}
