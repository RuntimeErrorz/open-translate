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
import { NavigationContinuityStore } from "./navigation-state.js";
import { PermitGate } from "./permit-gate.js";
import {
  clearAllCache,
  getCacheStats,
  pruneExpiredCache,
  queryParagraphCacheBatch,
  setParagraphCacheBatch,
} from "./cache.js";
import { decryptConfigSecrets, encryptConfigSecrets, hasEncryptedSecrets } from "./crypto.js";
import { detectLanguageOnDevice } from "./browser-translator.js";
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

function registerController(tabId, requestId) {
  const controller = new AbortController();
  const key = `${tabId ?? "bg"}:${requestId || crypto.randomUUID()}`;
  activeControllers.set(key, { tabId: tabId ?? null, controller });
  return { key, controller };
}

function releaseController(key) {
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

async function getConfig() {
  const data = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  return mergeConfig(data[CONFIG_STORAGE_KEY]);
}

function saveConfig(partial) {
  const run = async () => {
    const current = await getConfig();
    const next = mergeConfig({ ...current, ...(partial && typeof partial === "object" && !Array.isArray(partial) ? partial : {}) });
    await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: next });
    if (partial && Object.prototype.hasOwnProperty.call(partial, "remoteRules")) {
      syncRemoteRulesAlarm(next).catch(() => {});
    }
    return next;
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
  const config = await getConfig();
  const texts = Array.isArray(data?.texts) ? data.texts : [];
  if (!texts.length) return { translations: [] };

  const scene = data.scene || "webpage";
  const providerId = data.providerId || resolveSceneProviderId(config, scene);
  const from = data.from || config.sourceLanguage || "auto";
  const to = data.to || config.targetLanguage || "zh-CN";
  const pageUrl = data.pageUrl || sender?.tab?.url || "";
  const articleContext = data.articleContext || null;
  const providerCfg = config.providers?.[providerId] || {};
  const tabId = sender?.tab?.id ?? null;

  const variant = computeTranslationVariant(config, pageUrl, articleContext, providerId);
  const results = new Array(texts.length).fill(null);
  const missIndices = [];
  const missTexts = [];
  const useCache = config.enableCache && !data.skipCache;

  if (useCache) {
    const hits = await queryParagraphCacheBatch({ service: providerId, from, to, variant, texts });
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
          from,
          to,
          signal: controller.signal,
          onItem: typeof onPartial === "function"
            ? (missPos, text) => {
                const origIdx = missIndices[missPos];
                if (origIdx !== undefined && text) {
                  onPartial(origIdx, text, providerId);
                }
              }
            : undefined,
        },
      );
      translatedMisses = resMeta.translations;
      actualProviderId = resMeta.providerId;
      permitGate.reportSuccess(providerId);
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
      const out = rawOut ?? missTexts[j];
      results[idx] = out;
      if (useCache && typeof rawOut === "string" && rawOut.trim()) {
        cacheWrites.push({ text: missTexts[j], translatedText: rawOut });
      }
    }
    if (cacheWrites.length) {
      setParagraphCacheBatch({
        service: actualProviderId || providerId,
        from,
        to,
        variant,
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
    releaseController(key);
    if (ownerId !== null) permitGate.release(providerId, ownerId);
  }
}

// --- RPC Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.namespace !== "bilingualFlow") return false;

  (async () => {
    const { method, data } = msg;
    switch (method) {
      case "ping":
        return "pong";
      case "getConfig":
        return getConfig();
      case "getFrameBootstrap": {
        await navStore.ensureHydrated();
        const cfg = await getConfig();
        const url = data?.pageUrl || sender?.url || sender?.tab?.url || "";
        const remoteRules = await getActiveRemoteRules(cfg).catch(() => []);
        const generatedRules = getGeneratedRulesForUrl(url);
        let continueTranslation = null;
        const isTopFrame = data?.isTopFrame ?? (sender?.frameId === 0 || sender?.frameId === undefined);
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
          config: cfg,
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
      case "saveConfig":
        return saveConfig(data);
      case "translateBatch":
        return handleTranslateBatch(data, sender);
      case "cancelTranslation":
        abortControllersForTab(sender?.tab?.id ?? data?.tabId ?? null, data?.requestId || null);
        return true;
      case "translateImage": {
        const config = await getConfig();
        const scene = data.scene || "screenshotArea";
        const providerId = data.providerId || resolveSceneProviderId(config, scene);
        if (!data?.dataUrl) throw new Error("缺少截图数据");
        const boxes = await translateImageWithVision(data.dataUrl, config, {
          providerId,
          to: data.to,
        });
        return { boxes };
      }
      case "captureVisibleTab": {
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
        const config = await getConfig();
        return testTranslationService(data?.providerId || config.activeProvider, config);
      }
      case "detectLanguage":
        return detectLanguageOnDevice(data?.text || "");
      case "getCacheStats":
        return getCacheStats();
      case "clearCache": {
        const before = await getCacheStats();
        await clearAllCache();
        return { clearedCount: before.entries || 0 };
      }
      case "getPermitSnapshot":
        return permitGate.snapshot();
      case "validateRules":
        return validateSiteRules(data?.rules ?? data);
      case "getRemoteRules": {
        const config = await getConfig();
        return getActiveRemoteRules(config);
      }
      case "refreshRemoteRules": {
        const config = await getConfig();
        return refreshRemoteRulesNow(config);
      }
      case "chatgptOauthStatus":
        return getChatgptOauthStatus();
      case "chatgptOauthStart":
        return startChatgptOauth();
      case "chatgptOauthCancel":
        return cancelChatgptOauth();
      case "chatgptOauthLogout":
        return logoutChatgptOauth();
      case "chatgptOauthImportCodex":
        return importCodexCliAuth(data?.json || "");
      case "chatgptOauthModels":
        return getChatgptModels(Boolean(data?.force));
      case "exportConfig": {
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
            if (p.apiKey) p.apiKey = "";
            if (p.secretKey) p.secretKey = "";
            if (p.accessKeySecret) p.accessKeySecret = "";
            if (p.clientSecret) p.clientSecret = "";
            if (p.token) p.token = "";
            if (p.headersJson) p.headersJson = "{}";
          }
        }
        return out;
      }
      case "exportEncryptedConfig": {
        const config = await getConfig();
        if (!data?.password) throw new Error("需要提供加密口令");
        return encryptConfigSecrets(config, data.password);
      }
      case "importEncryptedConfig": {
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
          : rawCfg;
        return saveConfig(plain);
      }
      case "resetConfig": {
        const fresh = structuredClone(DEFAULT_CONFIG);
        await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: fresh });
        return fresh;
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
        const tabId = data?.tabId || sender?.tab?.id;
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
        const tabId = sender?.tab?.id ?? data?.tabId;
        if (!tabId) return false;
        if (data?.payload && typeof data.payload === "object") {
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

// --- Long-lived Ports ("fetchStream" for LLM / AI Chat streaming & "translateStream" for abortable batching) ---
chrome.runtime.onConnect.addListener((port) => {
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
            onDelta: (delta, acc) => port.postMessage({ type: "delta", delta, full: acc }),
          });
          port.postMessage({ type: "done", full });
          return;
        }
        const { translations } = await translateTextsWithMeta([msg.text], config, {
          providerId: msg.providerId,
          from: msg.from,
          to: msg.to,
          signal: controller.signal,
          onDelta: (delta, full) => {
            port.postMessage({ type: "delta", delta, full });
          },
        });
        port.postMessage({ type: "done", full: translations[0] || "" });
      } catch (err) {
        if (!controller.signal.aborted) {
          port.postMessage({ type: "error", error: err?.message || String(err) });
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
            if (!controller.signal.aborted) {
              try {
                port.postMessage({ type: "partial", requestId: msg.requestId, index, text, providerId });
              } catch {}
            }
          },
        );
        if (!controller.signal.aborted) {
          port.postMessage({ type: "done", requestId: msg.requestId, value: res });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          port.postMessage({ type: "error", requestId: msg.requestId, error: err?.message || String(err) });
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
    chrome.contextMenus.create({
      id: "bf-toggle-page",
      title: "切换双语翻译当前网页",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "bf-translate-selection",
      title: "翻译选中文本",
      contexts: ["selection"],
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === "bf-toggle-page") {
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "toggleTranslatePage" }).catch(() => {});
  } else if (info.menuItemId === "bf-translate-selection") {
    chrome.tabs.sendMessage(tab.id, {
      namespace: "bilingualFlow",
      action: "translateSelection",
      text: info.selectionText,
    }).catch(() => {});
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
    await sendToActiveTab({ namespace: "bilingualFlow", action });
  }
});

// --- Background Alarms (OAuth polling + 24h Remote Rule Sync) ---
registerChatgptOauthPolling();
registerRemoteRulesScheduler(getConfig);

// --- Install & Startup ---
chrome.runtime.onInstalled.addListener(async () => {
  setupContextMenus();
  const cfg = await getConfig();
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: cfg });
  await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
});

chrome.runtime.onStartup.addListener(async () => {
  const cfg = await getConfig();
  await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
});
