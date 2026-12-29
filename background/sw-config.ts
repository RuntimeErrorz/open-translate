/**
 * Service Worker Config Store, Sender Privilege Enforcement, Secret Sanitization,
 * Encrypted Backup Import/Export & Site-Rule Picker Persistence.
 * Extracted from `background/service-worker.js`.
 */

import { CONFIG_STORAGE_KEY, DEFAULT_CONFIG, mergeConfig } from "../shared/constants.ts";
import { validateSiteRules } from "../shared/site-rules.ts";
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
  "inputTargetLanguage",
]);

export const SUBFRAME_WRITABLE_CONFIG_KEYS = new Set(["inputTargetLanguage"]);

export const ALLOWED_FRAME_BROADCAST_ACTIONS = new Set([
  "syncFrameState",
  "toggleTranslatePage",
  "toggleTranslationMode",
  "setTranslationArea",
]);

const EXTRA_REDACT_FIELDS = ["accessKeyId", "secretId", "appId", "appKey", "clientId"] as const;
const SENSITIVE_QUERY_KEYS = /^(?:key|api[_-]?key|token|access[_-]?token|auth|secret|password|sig|signature)$/i;

export function isPrivilegedExtensionSender(sender: chrome.runtime.MessageSender | null | undefined): boolean {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  const extOrigin = chrome.runtime.getURL("");
  if (typeof sender.url !== "string" || !sender.url.startsWith(extOrigin)) return false;
  if (sender.tab) {
    // Top-level extension pages opened in a browser tab (e.g. options_page) include sender.tab.
    // Only allow the top frame of a tab whose URL belongs to this extension's own origin.
    if (sender.frameId !== undefined && sender.frameId !== 0) return false;
    if (typeof sender.tab.url === "string" && sender.tab.url && !sender.tab.url.startsWith(extOrigin)) {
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
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]")
    .replace(/\b(?:sk|sk-proj|sk-ant|AIza|gh[pous]|glpat|hf)_[A-Za-z0-9._-]{8,}/g, "[REDACTED_KEY]")
    .replace(/\b(?:sk-[A-Za-z0-9]{16,})\b/g, "[REDACTED_KEY]");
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
let cachedConfig: OpenTranslateConfig | null = null;
let loadConfigPromise: Promise<OpenTranslateConfig> | null = null;
let configWriteEpoch = 0;

export function registerConfigStorageListener(): void {
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && changes[CONFIG_STORAGE_KEY]) {
      configWriteEpoch += 1;
      cachedConfig = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue as Partial<OpenTranslateConfig>);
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

export function saveConfig(
  partial: Partial<OpenTranslateConfig> | Record<string, unknown>,
  { replaceAll = false }: { replaceAll?: boolean } = {},
): Promise<OpenTranslateConfig> {
  const run = async (): Promise<OpenTranslateConfig> => {
    const cleanPartial = partial && typeof partial === "object" && !Array.isArray(partial) ? partial : {};
    const next = replaceAll
      ? mergeConfig(cleanPartial as Partial<OpenTranslateConfig>)
      : mergeConfig({ ...(await getConfig()), ...cleanPartial } as Partial<OpenTranslateConfig>);
    configWriteEpoch += 1;
    cachedConfig = next;
    await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: next });
    if (replaceAll || Object.prototype.hasOwnProperty.call(cleanPartial, "remoteRules")) {
      syncRemoteRulesAlarm(next).catch(() => {});
    }
    return structuredClone(next);
  };
  const task = saveConfigChain.then(run, run);
  saveConfigChain = task.catch(() => {});
  return task;
}

export async function exportConfigData(data?: ExportConfigRequest | null): Promise<OpenTranslateConfig> {
  const config = await getConfig();
  let out = structuredClone(config);
  if (data?.includeTerms === false) {
    out.glossary = [];
    out.glossaries = [];
  }
  if (data?.includeSecrets) {
    if (data?.password) {
      out = await encryptConfigSecrets(out, data.password);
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
  validateImportedUrls(rawCfg);
  const plain = data?.password
    ? await decryptConfigSecrets(rawCfg as unknown as OpenTranslateConfig, data.password)
    : (structuredClone(rawCfg) as unknown as OpenTranslateConfig);
  if (data?.preserveLocalSecrets) {
    const currentCfg = await getConfig();
    for (const [id, curP] of Object.entries(currentCfg.providers || {})) {
      const incomingP = plain.providers?.[id];
      if (!incomingP || typeof incomingP !== "object" || !curP || typeof curP !== "object") continue;
      for (const field of PROVIDER_SECRET_FIELDS) {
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
    updatedRule = { id: pickerId, matches: [host], [field]: [selector] };
    existing.push(updatedRule);
  } else {
    const rule = existing[idx];
    const prevList = Array.isArray(rule[field]) ? (rule[field] as string[]) : [];
    if (!prevList.includes(selector)) {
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
  await saveConfig({ customSiteRules: existing });
  return { saved: true, host, rule: updatedRule };
}
