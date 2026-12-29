/**
 * MV3 Service Worker Hub for BilingualFlow (Open Translate)
 * Responsibilities:
 * - Typed RPC router (translateBatch, cancelTranslation, translateImage, analyzeArticleContext,
 *   lookupDictionary, validateRules, remoteRules, ChatGPT OAuth, cache, config crypto)
 * - Long-lived Ports ("fetchStream" for LLM / AI chat streaming, "translateStream" for abortable batch translation)
 * - Per-tab AbortController cancellation on tab reload/close/port disconnect
 * - Per-tab PageBadge state management (translating / translated count / error / reset)
 * - Global cross-tab concurrency permit gate with tab-lifecycle cleanup
 * - Sharded IndexedDB cache (expert/glossary/context variant-aware) + 24h remote rules alarm
 */

import {
  CONFIG_STORAGE_KEY,
  DEFAULT_CONFIG,
  mergeConfig,
  resolveSceneProviderId,
} from "../shared/constants.js";
import {
  getBuiltinRulesSummary,
  getGeneratedRulesForUrl,
  resolveMergedSiteRule,
  validateSiteRules,
} from "../shared/site-rules.js";
import { debugLog } from "../shared/debug.js";
import { NavigationContinuityStore } from "./navigation-state.js";
import { PermitGate } from "./permit-gate.js";
import {
  clearAllCache,
  getCacheStats,
  pruneExpiredCache,
  queryParagraphCacheBatch,
  setParagraphCacheBatch,
} from "./cache.js";
import {
  decryptConfigSecrets,
  encryptConfigSecrets,
  hasEncryptedSecrets,
  PROVIDER_SECRET_FIELDS,
} from "./crypto.js";
import {
  cancelChatgptOauth,
  getChatgptModels,
  getChatgptOauthStatus,
  importCodexCliAuth,
  logoutChatgptOauth,
  registerChatgptOauthPolling,
  startChatgptOauth,
} from "./chatgpt-oauth.js";
import {
  getActiveRemoteRules,
  refreshRemoteRulesNow,
  registerRemoteRulesScheduler,
  syncRemoteRulesAlarm,
} from "./remote-rules.js";
import {
  analyzeArticleContext,
  completeAssistantChat,
  computeTranslationVariant,
  lookupDictionaryWord,
  testTranslationService,
  translateImageWithVision,
  translateTextsWithMeta,
} from "./providers.js";

const permitGate = new PermitGate();

// Track active translation AbortControllers per tab / requestId for instant cancellation
const activeControllers = new Map(); // key: `${tabId}:${requestId}` -> { tabId, controller }
// Top-frame -> nested iframe & same-site navigation continuity state per tab (persisted to storage.session)
const navStore = new NavigationContinuityStore();

// Register extension-scoped DNR session rules (initiatorDomains = [chrome.runtime.id])
// so local LLM Origin rewrites NEVER apply to arbitrary third-party webpages (CSRF protection).
async function syncScopedDnrRules() {
  if (!chrome.declarativeNetRequest?.updateSessionRules || !chrome.runtime?.id) return;
  const extId = chrome.runtime.id;
  const rules = [
    {
      id: 1001,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "origin", operation: "set", value: "http://127.0.0.1:11434" }],
      },
      condition: {
        urlFilter: "http://*:11434/*",
        requestDomains: ["127.0.0.1", "localhost"],
        initiatorDomains: [extId],
        resourceTypes: ["xmlhttprequest"],
      },
    },
    {
      id: 1002,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "origin", operation: "set", value: "http://127.0.0.1:1234" }],
      },
      condition: {
        urlFilter: "http://*:1234/*",
        requestDomains: ["127.0.0.1", "localhost"],
        initiatorDomains: [extId],
        resourceTypes: ["xmlhttprequest"],
      },
    },
    {
      id: 1003,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "origin", operation: "set", value: "https://transmart.qq.com" },
          { header: "referer", operation: "set", value: "https://transmart.qq.com/" },
        ],
      },
      condition: {
        urlFilter: "https://transmart.qq.com/api/imt*",
        initiatorDomains: [extId],
        resourceTypes: ["xmlhttprequest"],
      },
    },
  ];
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [1001, 1002, 1003],
      addRules: rules,
    });
  } catch {
    // Ignore on browsers without session DNR support
  }
}

const PICKER_ALLOWED_RULE_FIELDS = new Set([
  "additionalExcludeSelectors",
  "additionalStayOriginalSelectors",
  "additionalSelectors",
  "skipIgnoreSelectors",
  "additionalAtomicBlockSelectors",
]);

function isPrivilegedExtensionSender(sender) {
  if (!sender || sender.id !== chrome.runtime.id) return false;
  if (sender.tab) return false;
  const extOrigin = chrome.runtime.getURL("");
  return typeof sender.url === "string" && sender.url.startsWith(extOrigin);
}

function assertPrivilegedSender(sender, method) {
  if (!isPrivilegedExtensionSender(sender)) {
    throw new Error(`Permission denied for RPC "${method}"`);
  }
}

function sanitizeConfigForContent(config) {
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
  }
  return clone;
}

const CONTENT_WRITABLE_CONFIG_KEYS = new Set([
  "translationMode",
  "translationArea",
  "translationMask",
  "floatBallBlockUrls",
  "inputTargetLanguage",
]);

function registerController(tabId, requestId) {
  const controller = new AbortController();
  const key = `${tabId ?? "bg"}:${requestId || crypto.randomUUID()}`;
  const prev = activeControllers.get(key);
  if (prev) {
    try { prev.controller.abort(new Error("Superseded by newer request")); } catch {}
  }
  activeControllers.set(key, { tabId: tabId ?? null, controller });
  return { key, controller };
}

function releaseController(key, controller = null) {
  const existing = activeControllers.get(key);
  if (!existing) return;
  if (controller && existing.controller !== controller) return;
  activeControllers.delete(key);
}

function abortControllersForTab(tabId, requestId = null) {
  for (const [key, entry] of activeControllers.entries()) {
    if (requestId) {
      if (key === `${tabId ?? "bg"}:${requestId}`) {
        entry.controller.abort(new Error("Translation cancelled"));
        activeControllers.delete(key);
      }
    } else if (entry.tabId === tabId) {
      entry.controller.abort(new Error("Tab navigated or closed"));
      activeControllers.delete(key);
    }
  }
}

// Per-tab PageBadge helper
function applyTabBadge(tabId, { status = "idle", count = 0, errors = 0 } = {}) {
  if (!tabId || !chrome.action?.setBadgeText) return;
  if (status === "translating") {
    chrome.action.setBadgeText({ tabId, text: "..." }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#2563eb" }).catch(() => {});
  } else if (status === "error" || (errors > 0 && count === 0)) {
    chrome.action.setBadgeText({ tabId, text: "!" }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#dc2626" }).catch(() => {});
  } else if (status === "done" || status === "active") {
    const label = count > 999 ? "999+" : count > 0 ? String(count) : "✓";
    chrome.action.setBadgeText({ tabId, text: label }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color: "#16a34a" }).catch(() => {});
  } else {
    chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
  }
}

let saveConfigChain = Promise.resolve();
let cachedConfig = null;

chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === "local" && changes[CONFIG_STORAGE_KEY]) {
    cachedConfig = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue);
  }
});

async function getConfig() {
  if (cachedConfig) return structuredClone(cachedConfig);
  const data = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  cachedConfig = mergeConfig(data[CONFIG_STORAGE_KEY]);
  return structuredClone(cachedConfig);
}

function saveConfig(partial, { replaceAll = false } = {}) {
  const run = async () => {
    const cleanPartial = partial && typeof partial === "object" && !Array.isArray(partial) ? partial : {};
    const next = replaceAll ? mergeConfig(cleanPartial) : mergeConfig({ ...(await getConfig()), ...cleanPartial });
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

async function sendToActiveTab(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  return chrome.tabs.sendMessage(tab.id, message).catch(() => null);
}

async function handleTranslateBatch(data, sender, externalSignal = null, onPartial = null) {
  if (externalSignal?.aborted) {
    throw externalSignal.reason || Object.assign(new Error("Translation cancelled"), { name: "AbortError" });
  }
  const config = await getConfig();
  const texts = Array.isArray(data?.texts) ? data.texts : [];
  if (!texts.length) return { translations: [] };

  const scene = data.scene || "webpage";
  const providerId = data.providerId || resolveSceneProviderId(config, scene);
  const from = data.from || config.sourceLanguage || "auto";
  const to = data.to || config.targetLanguage || "zh-CN";
  const pageUrl = data.pageUrl || sender?.tab?.url || "";
  const articleContext = data.articleContext || null;
  let siteRuleGlossaries = Array.isArray(data.siteRuleGlossaries) ? data.siteRuleGlossaries : null;
  if (!siteRuleGlossaries && pageUrl) {
    try {
      const remoteRules = await getActiveRemoteRules(config).catch(() => []);
      const rule = resolveMergedSiteRule(pageUrl, {
        customRules: config.customSiteRules || [],
        remoteRules,
      });
      siteRuleGlossaries = Array.isArray(rule?.glossaries) ? rule.glossaries : [];
    } catch {
      siteRuleGlossaries = [];
    }
  }
  const providerCfg = config.providers?.[providerId] || {};
  const tabId = sender?.tab?.id ?? null;

  const variant = computeTranslationVariant(config, pageUrl, articleContext, providerId, siteRuleGlossaries || []);
  debugLog(config, "sw", "handleTranslateBatch", { providerId, scene, count: texts.length, variant });
  const results = new Array(texts.length).fill(null);
  const missIndices = [];
  const missTexts = [];
  const useCache = config.enableCache && !data.skipCache;

  if (useCache) {
    const hits = await queryParagraphCacheBatch({ service: providerId, from, to, variant, texts });
    if (externalSignal?.aborted) {
      throw externalSignal.reason || Object.assign(new Error("Translation cancelled"), { name: "AbortError" });
    }
    for (let i = 0; i < texts.length; i++) {
      if (hits[i]?.translatedText) {
        results[i] = hits[i].translatedText;
        if (typeof onPartial === "function") {
          onPartial(i, hits[i].translatedText, providerId);
        }
      } else {
        missIndices.push(i);
        missTexts.push(texts[i]);
      }
    }
  } else {
    for (let i = 0; i < texts.length; i++) {
      missIndices.push(i);
      missTexts.push(texts[i]);
    }
  }

  if (!missTexts.length) {
    return { translations: results, cacheHits: texts.length, providerId };
  }

  const { key, controller } = registerController(tabId, data.requestId);
  const abortForward = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) controller.abort(externalSignal.reason);
  else externalSignal?.addEventListener("abort", abortForward, { once: true });

  const isInteractiveScene =
    data.priority === "high" ||
    scene === "selection" ||
    scene === "mouseHover" ||
    scene === "inputBox" ||
    scene === "screenshotArea";

  let ownerId = null;
  try {
    ownerId = await permitGate.acquire(providerId, {
      limit: providerCfg.limit || 5,
      minIntervalMs: providerCfg.minIntervalMs || 0,
      tabId,
      priority: isInteractiveScene ? "high" : "normal",
      signal: controller.signal,
    });

    let translatedMisses;
    let actualProviderId;
    try {
      const resMeta = await translateTextsWithMeta(
        missTexts,
        config,
        {
          providerId,
          scene,
          pageUrl,
          articleContext,
          siteRuleGlossaries: siteRuleGlossaries || [],
          from,
          to,
          signal: controller.signal,
          onItem: typeof onPartial === "function"
            ? (missPos, text, itemProviderId) => {
                const origIdx = missIndices[missPos];
                if (origIdx !== undefined && text) {
                  onPartial(origIdx, text, itemProviderId || providerId);
                }
              }
            : undefined,
        },
      );
      translatedMisses = resMeta.translations;
      actualProviderId = resMeta.providerId;
      if (resMeta.primaryError) {
        const pErr = resMeta.primaryError;
        if (pErr?.status === 429 || /\b429\b/.test(String(pErr?.message || ""))) {
          permitGate.reportRateLimit(providerId, pErr?.retryAfterMs || 0);
        }
      } else {
        permitGate.reportSuccess(providerId);
      }
    } catch (err) {
      if (err?.status === 429 || /\b429\b/.test(String(err?.message || ""))) {
        permitGate.reportRateLimit(providerId, err?.retryAfterMs || 0);
      }
      throw err;
    }

    const cacheWrites = [];
    for (let j = 0; j < missIndices.length; j++) {
      const idx = missIndices[j];
      const rawOut = translatedMisses[j];
      const hasValidOut = typeof rawOut === "string" && rawOut.trim().length > 0;
      const out = hasValidOut ? rawOut : missTexts[j];
      results[idx] = out;
      if (useCache && hasValidOut) {
        cacheWrites.push({ text: missTexts[j], translatedText: rawOut });
      }
    }
    if (cacheWrites.length) {
      const cacheProviderId = actualProviderId || providerId;
      const cacheVariant =
        cacheProviderId === providerId
          ? variant
          : computeTranslationVariant(config, pageUrl, articleContext, cacheProviderId, siteRuleGlossaries || []);
      setParagraphCacheBatch({
        service: cacheProviderId,
        from,
        to,
        variant: cacheVariant,
        entries: cacheWrites,
      }).catch(() => {});
    }
    return {
      translations: results,
      cacheHits: texts.length - missTexts.length,
      providerId: actualProviderId || providerId,
    };
  } finally {
    externalSignal?.removeEventListener("abort", abortForward);
    releaseController(key, controller);
    if (ownerId !== null) permitGate.release(providerId, ownerId);
  }
}

// --- RPC Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.namespace !== "bilingualFlow") return false;
  if (sender?.id && sender.id !== chrome.runtime.id) return false;

  (async () => {
    const { method, data } = msg;
    const isContentSender = Boolean(sender?.tab);
    switch (method) {
      case "getConfig": {
        const cfg = await getConfig();
        return isContentSender ? sanitizeConfigForContent(cfg) : cfg;
      }
      case "getFrameBootstrap": {
        await navStore.ensureHydrated();
        const cfg = await getConfig();
        const url = data?.pageUrl || sender?.url || sender?.tab?.url || "";
        const remoteRules = await getActiveRemoteRules(cfg).catch(() => []);
        const generatedRules = getGeneratedRulesForUrl(url);
        let continueTranslation = null;
        // Trust Chrome's authoritative sender.frameId === 0 instead of client-spoofable data.isTopFrame
        const isTopFrame = sender?.frameId === 0 || (sender?.frameId === undefined && data?.isTopFrame !== false);
        if (isTopFrame && url) {
          const tabId = sender?.tab?.id ?? null;
          let openerTabId = sender?.tab?.openerTabId ?? null;
          if (openerTabId == null && tabId != null && chrome.tabs?.get) {
            const tabInfo = await chrome.tabs.get(tabId).catch(() => null);
            openerTabId = tabInfo?.openerTabId ?? null;
          }
          const siteRule = resolveMergedSiteRule(url, {
            customRules: cfg.customSiteRules || [],
            remoteRules,
          });
          continueTranslation = navStore.resolveContinuation({
            tabId,
            openerTabId,
            pageUrl: url,
            referrer: data?.referrer || "",
            navigationType: data?.navigationType || "navigate",
            config: cfg,
            siteRule,
          });
        }
        return {
          config: isContentSender ? sanitizeConfigForContent(cfg) : cfg,
          remoteRules,
          generatedRules,
          continueTranslation,
        };
      }
      case "getGeneratedRulesForUrl": {
        const url = data?.pageUrl || sender?.url || sender?.tab?.url || "";
        return getGeneratedRulesForUrl(url);
      }
      case "getBuiltinRulesSummary":
        return getBuiltinRulesSummary();
      case "saveConfig": {
        if (isContentSender) {
          // Content scripts may only update UI-facing preference keys, never provider credentials/endpoints
          const filtered = {};
          for (const [k, v] of Object.entries(data && typeof data === "object" ? data : {})) {
            if (CONTENT_WRITABLE_CONFIG_KEYS.has(k)) filtered[k] = v;
          }
          const saved = await saveConfig(filtered);
          return sanitizeConfigForContent(saved);
        }
        assertPrivilegedSender(sender, method);
        return saveConfig(data);
      }
      case "translateBatch":
        return handleTranslateBatch(data, sender);
      case "cancelTranslation": {
        const tabId = isContentSender ? sender.tab.id : (data?.tabId ?? null);
        abortControllersForTab(tabId, data?.requestId || null);
        return true;
      }
      case "translateImage": {
        const config = await getConfig();
        const scene = data?.scene || "screenshotArea";
        const providerId = data?.providerId || resolveSceneProviderId(config, scene);
        if (!data?.dataUrl) throw new Error("缺少截图数据");
        const boxes = await translateImageWithVision(data.dataUrl, config, {
          providerId,
          to: data?.to,
        });
        return { boxes };
      }
      case "captureVisibleTab": {
        if (isContentSender && sender?.frameId !== undefined && sender.frameId !== 0) {
          throw new Error("Only top frame can capture visible tab");
        }
        let windowId = sender?.tab?.windowId;
        if (!windowId && sender?.tab?.id) {
          windowId = (await chrome.tabs.get(sender.tab.id)).windowId;
        }
        return chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 92 });
      }
      case "analyzeArticleContext": {
        const config = await getConfig();
        return analyzeArticleContext(
          {
            title: data?.title || "",
            excerpts: data?.excerpts || [],
            to: data?.to || config.targetLanguage,
            pageUrl: data?.pageUrl || sender?.tab?.url || "",
          },
          config,
        );
      }
      case "lookupDictionary": {
        const config = await getConfig();
        return lookupDictionaryWord(data?.word || "", config, {
          from: data?.from || "auto",
          to: data?.to || config.targetLanguage || "zh-CN",
        });
      }
      case "testService": {
        assertPrivilegedSender(sender, method);
        const config = await getConfig();
        return testTranslationService(data?.providerId || config.activeProvider, config);
      }
      case "getCacheStats":
        assertPrivilegedSender(sender, method);
        return getCacheStats();
      case "clearCache": {
        assertPrivilegedSender(sender, method);
        const before = await getCacheStats();
        await clearAllCache();
        await chrome.storage?.local?.remove?.("bilingualFlowEditOverrides").catch?.(() => {});
        return { clearedCount: before.entries || 0 };
      }
      case "getPermitSnapshot":
        assertPrivilegedSender(sender, method);
        return permitGate.snapshot();
      case "validateRules":
        return validateSiteRules(data?.rules ?? data);
      case "upsertCustomSiteRule": {
        if (isContentSender) {
          if (sender?.frameId !== undefined && sender.frameId !== 0) {
            throw new Error("Only top frame can modify site rules");
          }
        } else {
          assertPrivilegedSender(sender, method);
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
        const existing = Array.isArray(cfg.customSiteRules) ? structuredClone(cfg.customSiteRules) : [];
        const pickerId = `picker-${host}`;
        let idx = existing.findIndex(
          (r) =>
            r &&
            (r.id === pickerId ||
              (Array.isArray(r.matches) && r.matches.length === 1 && String(r.matches[0]).toLowerCase() === host)),
        );
        const remove = Boolean(data?.remove);
        let updatedRule = null;
        if (remove) {
          if (idx >= 0) {
            const rule = existing[idx];
            if (Array.isArray(rule[field])) {
              rule[field] = rule[field].filter((s) => s !== selector);
              if (rule[field].length === 0) delete rule[field];
            }
            const hasRemainingFields = Object.keys(rule).some((k) => k !== "id" && k !== "matches");
            if (!hasRemainingFields && rule.id === pickerId) {
              existing.splice(idx, 1);
            } else {
              updatedRule = rule;
            }
          }
        } else {
          if (idx < 0) {
            updatedRule = { id: pickerId, matches: [host], [field]: [selector] };
            existing.push(updatedRule);
          } else {
            const rule = existing[idx];
            const prevList = Array.isArray(rule[field]) ? rule[field] : [];
            if (!prevList.includes(selector)) {
              rule[field] = [...prevList, selector];
            }
            updatedRule = rule;
          }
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
      case "getRemoteRules": {
        const config = await getConfig();
        return getActiveRemoteRules(config);
      }
      case "refreshRemoteRules": {
        assertPrivilegedSender(sender, method);
        const config = await getConfig();
        return refreshRemoteRulesNow(config);
      }
      case "chatgptOauthStatus":
        assertPrivilegedSender(sender, method);
        return getChatgptOauthStatus();
      case "chatgptOauthStart":
        assertPrivilegedSender(sender, method);
        return startChatgptOauth();
      case "chatgptOauthCancel":
        assertPrivilegedSender(sender, method);
        return cancelChatgptOauth();
      case "chatgptOauthLogout":
        assertPrivilegedSender(sender, method);
        return logoutChatgptOauth();
      case "chatgptOauthImportCodex":
        assertPrivilegedSender(sender, method);
        return importCodexCliAuth(data?.json || "");
      case "chatgptOauthModels":
        assertPrivilegedSender(sender, method);
        return getChatgptModels(Boolean(data?.force));
      case "exportConfig": {
        assertPrivilegedSender(sender, method);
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
          for (const p of Object.values(out.providers || {})) {
            if (!p || typeof p !== "object") continue;
            for (const field of PROVIDER_SECRET_FIELDS) {
              if (field === "headersJson") {
                if (p[field]) p[field] = "{}";
              } else if (p[field]) {
                p[field] = "";
              }
            }
          }
        }
        return out;
      }
      case "importEncryptedConfig": {
        assertPrivilegedSender(sender, method);
        const rawCfg = data?.config;
        if (!rawCfg || typeof rawCfg !== "object" || Array.isArray(rawCfg)) {
          throw new Error("配置数据格式无效（需要 JSON 对象）");
        }
        if (hasEncryptedSecrets(rawCfg) && !data.password) {
          throw new Error("该备份包含加密凭据，请先填写解密口令后再导入");
        }
        if (Array.isArray(rawCfg.customSiteRules) && rawCfg.customSiteRules.length > 0) {
          const check = validateSiteRules(rawCfg.customSiteRules);
          if (!check.ok) {
            throw new Error(`自定义规则无效：${check.errors.join("; ")}`);
          }
        }
        const plain = data.password
          ? await decryptConfigSecrets(rawCfg, data.password)
          : structuredClone(rawCfg);
        if (data.preserveLocalSecrets) {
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
      case "resetConfig": {
        assertPrivilegedSender(sender, method);
        return saveConfig(structuredClone(DEFAULT_CONFIG), { replaceAll: true });
      }
      case "openSidePanel": {
        const winId = sender?.tab?.windowId ?? (await chrome.windows.getCurrent()).id;
        await chrome.sidePanel.open({ windowId: winId });
        return true;
      }
      case "openOptions":
        await chrome.runtime.openOptionsPage();
        return true;
      case "setBadge": {
        const tabId = isContentSender ? sender.tab.id : (data?.tabId || sender?.tab?.id);
        if (tabId) {
          if (data?.status) {
            applyTabBadge(tabId, data);
          } else {
            await chrome.action.setBadgeText({ tabId, text: data?.text || "" });
            await chrome.action.setBadgeBackgroundColor({ tabId, color: data?.color || "#4f46e5" });
          }
        }
        return true;
      }
      case "syncTopFrameState": {
        await navStore.ensureHydrated();
        const tabId = sender?.tab?.id;
        if (!tabId || (sender?.frameId !== undefined && sender.frameId !== 0)) return false;
        const cfg = await getConfig();
        navStore.recordTopFrameState(
          tabId,
          { ...(data || {}), url: data?.url || sender?.url || sender?.tab?.url || "" },
          { tempTranslateDomainMinutes: cfg.tempTranslateDomainMinutes || 0 },
        );
        return true;
      }
      case "queryTabFrameState": {
        await navStore.ensureHydrated();
        const tabId = sender?.tab?.id;
        if (!tabId) return null;
        return navStore.getTabState(tabId);
      }
      case "broadcastToTabFrames": {
        await navStore.ensureHydrated();
        const tabId = isContentSender ? sender.tab.id : (data?.tabId ?? null);
        if (!tabId) return false;
        const isTopSender = !isContentSender || sender?.frameId === 0 || sender?.frameId === undefined;
        if (isTopSender && data?.payload && typeof data.payload === "object") {
          const cfg = await getConfig();
          const patch = {};
          if (data.payload.active !== undefined) patch.active = data.payload.active;
          if (data.payload.mode !== undefined) patch.mode = data.payload.mode;
          if (data.payload.area !== undefined) patch.area = data.payload.area;
          if (data.payload.mask !== undefined) patch.mask = data.payload.mask;
          if (data.payload.articleContext !== undefined) patch.articleContext = data.payload.articleContext;
          if (data.payload.url || sender?.tab?.url) patch.url = data.payload.url || sender?.tab?.url;
          navStore.recordTopFrameState(tabId, patch, {
            tempTranslateDomainMinutes: cfg.tempTranslateDomainMinutes || 0,
          });
        }
        return chrome.tabs
          .sendMessage(tabId, {
            namespace: "bilingualFlow",
            action: data?.action,
            ...(data?.payload || {}),
            _fromFrameBroadcast: true,
            _senderFrameToken: data?.senderFrameToken || null,
          })
          .catch(() => false);
      }
      default:
        throw new Error(`Unsupported RPC method: ${method}`);
    }
  })()
    .then((value) => sendResponse({ ok: true, value }))
    .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));

  return true;
});

function safePostPort(port, controller, payload) {
  if (controller.signal.aborted) return false;
  try {
    port.postMessage(payload);
    return true;
  } catch {
    controller.abort(new Error("Port disconnected"));
    return false;
  }
}

// --- Long-lived Ports ("fetchStream" for LLM / AI Chat streaming & "translateStream" for abortable batching) ---
chrome.runtime.onConnect.addListener((port) => {
  if (port.sender?.id && port.sender.id !== chrome.runtime.id) {
    try { port.disconnect(); } catch {}
    return;
  }

  if (port.name === "fetchStream") {
    const controller = new AbortController();
    port.onDisconnect.addListener(() => controller.abort());
    port.onMessage.addListener(async (msg) => {
      if (msg?.type === "abort") {
        controller.abort();
        return;
      }
      if (msg?.type !== "start") return;
      try {
        const config = await getConfig();
        if (msg.mode === "chat") {
          const full = await completeAssistantChat({
            messages: msg.messages || [],
            systemPrompt: msg.systemPrompt || "",
            pageContext: msg.pageContext || "",
            providerId: msg.providerId,
            config,
            signal: controller.signal,
            onDelta: (delta, acc) => safePostPort(port, controller, { type: "delta", delta, full: acc }),
          });
          safePostPort(port, controller, { type: "done", full });
          return;
        }
        const { translations } = await translateTextsWithMeta([msg.text], config, {
          providerId: msg.providerId,
          from: msg.from,
          to: msg.to,
          signal: controller.signal,
          onDelta: (delta, full) => {
            safePostPort(port, controller, { type: "delta", delta, full });
          },
        });
        safePostPort(port, controller, { type: "done", full: translations[0] || "" });
      } catch (err) {
        if (!controller.signal.aborted) {
          safePostPort(port, controller, { type: "error", error: err?.message || String(err) });
        }
      }
    });
    return;
  }

  if (port.name === "translateStream") {
    const controller = new AbortController();
    port.onDisconnect.addListener(() => controller.abort());
    port.onMessage.addListener(async (msg) => {
      if (msg?.type === "abort") {
        controller.abort();
        return;
      }
      if (msg?.type !== "start") return;
      try {
        const res = await handleTranslateBatch(
          msg.data || {},
          port.sender,
          controller.signal,
          (index, text, providerId) => {
            safePostPort(port, controller, { type: "partial", requestId: msg.requestId, index, text, providerId });
          },
        );
        safePostPort(port, controller, { type: "done", requestId: msg.requestId, value: res });
      } catch (err) {
        if (!controller.signal.aborted) {
          safePostPort(port, controller, { type: "error", requestId: msg.requestId, error: err?.message || String(err) });
        }
      }
    });
  }
});

// --- Tab Lifecycle Cleanup ---
chrome.tabs.onRemoved.addListener(async (tabId) => {
  abortControllersForTab(tabId);
  permitGate.releaseTab(tabId);
  await navStore.ensureHydrated();
  navStore.onTabRemoved(tabId);
});

chrome.tabs.onReplaced?.addListener(async (_addedTabId, removedTabId) => {
  abortControllersForTab(removedTabId);
  permitGate.releaseTab(removedTabId);
  await navStore.ensureHydrated();
  navStore.onTabRemoved(removedTabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    abortControllersForTab(tabId);
    permitGate.releaseTab(tabId);
    await navStore.ensureHydrated();
    navStore.onTabLoading(tabId);
    applyTabBadge(tabId, { status: "idle" });
  }
});

// --- Context Menus ---
function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: "bf-toggle-page",
        title: "切换双语翻译当前网页",
        contexts: ["page"],
      },
      () => void chrome.runtime.lastError,
    );
    chrome.contextMenus.create(
      {
        id: "bf-translate-selection",
        title: "翻译选中文本",
        contexts: ["selection"],
      },
      () => void chrome.runtime.lastError,
    );
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "bf-toggle-page") {
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "toggleTranslatePage" }, { frameId: 0 }).catch(() => {});
  } else if (info.menuItemId === "bf-translate-selection") {
    chrome.tabs
      .sendMessage(
        tab.id,
        {
          namespace: "bilingualFlow",
          action: "translateSelection",
          text: info.selectionText,
        },
        { frameId: info.frameId ?? 0 },
      )
      .catch(() => {});
  }
});

// --- Keyboard Shortcuts ---
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "toggle-side-panel") {
    const winId = tab?.windowId ?? (await chrome.windows.getCurrent()).id;
    chrome.sidePanel.open({ windowId: winId }).catch(() => {});
    return;
  }
  const actionMap = {
    "toggle-translate-page": "toggleTranslatePage",
    "toggle-translation-mode": "toggleTranslationMode",
    "translate-input-box": "translateInputBox",
  };
  const action = actionMap[command];
  if (action) {
    const targetTabId = tab?.id;
    const opts = action === "translateInputBox" ? undefined : { frameId: 0 };
    if (targetTabId) {
      chrome.tabs.sendMessage(targetTabId, { namespace: "bilingualFlow", action }, opts).catch(() => {});
    } else {
      await sendToActiveTab({ namespace: "bilingualFlow", action });
    }
  }
});

// --- Background Alarms & Extension-Scoped DNR Rules ---
registerChatgptOauthPolling();
registerRemoteRulesScheduler(getConfig);
syncScopedDnrRules();

// --- Install & Startup ---
chrome.runtime.onInstalled.addListener(async () => {
  setupContextMenus();
  await syncScopedDnrRules();
  const cfg = await getConfig();
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: cfg });
  await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
});

chrome.runtime.onStartup.addListener(async () => {
  await syncScopedDnrRules();
  const cfg = await getConfig();
  await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
});
