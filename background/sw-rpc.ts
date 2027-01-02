/**
 * Service Worker Typed RPC Router (`chrome.runtime.onMessage`).
 * Extracted from `background/service-worker.js`.
 */

import { resolveSceneProviderId } from "../shared/constants.ts";
import {
  getBuiltinRulesSummary,
  getGeneratedRulesForUrl,
  matchUrlPattern,
  resolveMergedSiteRule,
  validateSiteRules,
} from "../shared/site-rules.ts";
import type { SceneName, TranslateBatchPayload } from "../shared/types.ts";
import { clearAllCache, getCacheStats } from "./cache.ts";
import {
  cancelChatgptOauth,
  getChatgptModels,
  getChatgptOauthStatus,
  importCodexCliAuth,
  logoutChatgptOauth,
  startChatgptOauth,
} from "./chatgpt-oauth.ts";
import type { NavigationContinuityStore, TabFrameState } from "./navigation-state.ts";
import {
  analyzeArticleContext,
  lookupDictionaryWord,
  testTranslationService,
  translateImageWithVision,
} from "./providers.ts";
import { getActiveRemoteRules, refreshRemoteRulesNow } from "./remote-rules.ts";
import {
  ALLOWED_FRAME_BROADCAST_ACTIONS,
  CONTENT_WRITABLE_CONFIG_KEYS,
  SUBFRAME_WRITABLE_CONFIG_KEYS,
  assertPrivilegedSender,
  clearEditOverridesData,
  exportConfigData,
  getConfig,
  getEditOverridesData,
  importCustomSiteRuleForSiteData,
  importEncryptedConfigData,
  isPrivilegedExtensionSender,
  resetConfigData,
  sanitizeConfigForContent,
  saveConfig,
  scrubErrorMessage,
  setEditOverrideData,
  upsertCustomSiteRuleData,
  type ExportConfigRequest,
  type ImportConfigRequest,
  type UpsertSiteRuleRequest,
} from "./sw-config.ts";
import { applyTabBadge, syncScopedDnrRules } from "./sw-dnr.ts";
import {
  abortControllersForTab,
  handleTranslateBatch,
  permitGate,
  registerController,
  releaseController,
} from "./sw-translate.ts";

interface RpcMessage {
  namespace?: string;
  method?: string;
  data?: Record<string, unknown>;
}

const guardInstanceRegistry = new Map<string, string>();

export function clearGuardTab(tabId: number): void {
  const prefix = `${tabId}:`;
  for (const key of guardInstanceRegistry.keys()) {
    if (key.startsWith(prefix)) guardInstanceRegistry.delete(key);
  }
}

export function registerRpcRouter(navStore: NavigationContinuityStore): void {
  chrome.runtime.onMessage.addListener((rawMsg: unknown, sender, sendResponse) => {
    const msg = rawMsg as RpcMessage | null | undefined;
    if (!msg || msg.namespace !== "bilingualFlow") return false;
    if (sender?.id !== chrome.runtime.id) return false;

    (async () => {
      const method = String(msg.method || "");
      const data = (msg.data && typeof msg.data === "object" ? msg.data : {}) as Record<string, unknown>;
      const isPrivileged = isPrivilegedExtensionSender(sender);
      const isContentSender = !isPrivileged;
      const isTopFrameContent = Boolean(sender?.tab && (sender?.frameId === 0 || sender?.frameId === undefined));

      switch (method) {
        case "getConfig": {
          const cfg = await getConfig();
          return isPrivileged ? cfg : sanitizeConfigForContent(cfg);
        }
        case "getFrameBootstrap": {
          await navStore.ensureHydrated();
          const cfg = await getConfig();
          const url = String(data?.pageUrl || sender?.url || sender?.tab?.url || "");
          const remoteRules = await getActiveRemoteRules(cfg).catch(() => []);
          const generatedRules = getGeneratedRulesForUrl(url);
          let continueTranslation = null;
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
              referrer: typeof data?.referrer === "string" ? data.referrer : "",
              navigationType: typeof data?.navigationType === "string" ? data.navigationType : "navigate",
              config: cfg,
              siteRule,
            });
          }
          return {
            config: isPrivileged ? cfg : sanitizeConfigForContent(cfg),
            remoteRules,
            generatedRules,
            continueTranslation,
          };
        }
        case "getGeneratedRulesForUrl": {
          const url = String(data?.pageUrl || sender?.url || sender?.tab?.url || "");
          return getGeneratedRulesForUrl(url);
        }
        case "getBuiltinRulesSummary":
          assertPrivilegedSender(sender, method);
          return getBuiltinRulesSummary();
        case "saveConfig": {
          if (isContentSender) {
            const allowedKeys = isTopFrameContent ? CONTENT_WRITABLE_CONFIG_KEYS : SUBFRAME_WRITABLE_CONFIG_KEYS;
            const filtered: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(msg.data && typeof msg.data === "object" ? msg.data : {})) {
              if (!allowedKeys.has(k)) continue;
              if (k === "floatBallBlockUrls") {
                if (!Array.isArray(v)) continue;
                filtered[k] = v.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(0, 500);
              } else if (k === "translationMode") {
                if (v === "dual" || v === "translation") filtered[k] = v;
              } else if (k === "translationArea") {
                if (v === "all" || v === "main") filtered[k] = v;
              } else if (k === "translationMask") {
                if (typeof v === "boolean") filtered[k] = v;
              } else if (k === "inputTargetLanguage") {
                if (typeof v === "string" && v.length <= 32) filtered[k] = v;
              }
            }
            const saved = await saveConfig(filtered);
            return sanitizeConfigForContent(saved);
          }
          assertPrivilegedSender(sender, method);
          return saveConfig(msg.data ?? {});
        }
        case "translateBatch":
          return handleTranslateBatch(msg.data as Partial<TranslateBatchPayload> | undefined, sender);
        case "cancelTranslation": {
          const tabId = isContentSender ? (sender?.tab?.id ?? null) : ((data?.tabId as number | null | undefined) ?? null);
          const reqId = (data?.requestId as string | null | undefined) || null;
          if (isContentSender && !isTopFrameContent && !reqId) {
            throw new Error("Subframes must provide requestId to cancel translation");
          }
          abortControllersForTab(tabId, reqId);
          return true;
        }
        case "translateImage": {
          if (isContentSender && !isTopFrameContent) {
            throw new Error("Only top frame can run screenshot OCR");
          }
          await syncScopedDnrRules();
          const config = await getConfig();
          const scene = (data?.scene as SceneName | undefined) || "screenshotArea";
          const providerId = (data?.providerId as string | undefined) || resolveSceneProviderId(config, scene);
          if (typeof data?.dataUrl !== "string" || !data.dataUrl) throw new Error("缺少截图数据");
          const { key, controller } = registerController(sender?.tab?.id ?? null, data?.requestId as string | undefined);
          try {
            const boxes = await translateImageWithVision(data.dataUrl, config, {
              providerId,
              to: typeof data?.to === "string" ? data.to : undefined,
              signal: controller.signal,
            });
            return { boxes };
          } finally {
            releaseController(key, controller);
          }
        }
        case "captureVisibleTab": {
          if (isContentSender) {
            if (!isTopFrameContent || !sender?.tab?.id) {
              throw new Error("Only active top frame can capture visible tab");
            }
            const tab =
              typeof chrome.tabs?.get === "function"
                ? await chrome.tabs.get(sender.tab.id).catch(() => sender.tab)
                : sender.tab;
            if (tab && tab.active === false) {
              throw new Error("Cannot capture screenshot from a background tab");
            }
          }
          let windowId = sender?.tab?.windowId;
          if (!windowId && sender?.tab?.id && typeof chrome.tabs?.get === "function") {
            windowId = (await chrome.tabs.get(sender.tab.id)).windowId;
          }
          return chrome.tabs.captureVisibleTab(windowId as number, { format: "jpeg", quality: 92 });
        }
        case "analyzeArticleContext": {
          if (isContentSender && !isTopFrameContent) {
            throw new Error("Only top frame can analyze article context");
          }
          await syncScopedDnrRules();
          const config = await getConfig();
          const { key, controller } = registerController(sender?.tab?.id ?? null, data?.requestId as string | undefined);
          try {
            return await analyzeArticleContext(
              {
                title: typeof data?.title === "string" ? data.title : "",
                excerpts: Array.isArray(data?.excerpts) ? (data.excerpts as string[]) : [],
                to: typeof data?.to === "string" ? data.to : config.targetLanguage,
                pageUrl: String(data?.pageUrl || sender?.tab?.url || ""),
              },
              config,
              { signal: controller.signal },
            );
          } finally {
            releaseController(key, controller);
          }
        }
        case "lookupDictionary": {
          await syncScopedDnrRules();
          const config = await getConfig();
          const { key, controller } = registerController(sender?.tab?.id ?? null, data?.requestId as string | undefined);
          try {
            return await lookupDictionaryWord(typeof data?.word === "string" ? data.word : "", config, {
              from: typeof data?.from === "string" ? data.from : "auto",
              to: typeof data?.to === "string" ? data.to : config.targetLanguage || "zh-CN",
              signal: controller.signal,
            });
          } finally {
            releaseController(key, controller);
          }
        }
        case "testService": {
          assertPrivilegedSender(sender, method);
          await syncScopedDnrRules();
          const config = await getConfig();
          return testTranslationService((data?.providerId as string | undefined) || config.activeProvider, config);
        }
        case "getCacheStats":
          assertPrivilegedSender(sender, method);
          return getCacheStats();
        case "clearCache": {
          assertPrivilegedSender(sender, method);
          const before = await getCacheStats();
          await clearAllCache();
          await clearEditOverridesData();
          return { clearedCount: before.entries || 0 };
        }
        case "getPermitSnapshot":
          assertPrivilegedSender(sender, method);
          return permitGate.snapshot();
        case "validateRules":
          assertPrivilegedSender(sender, method);
          return validateSiteRules(data?.rules ?? msg.data);
        case "upsertCustomSiteRule":
          return upsertCustomSiteRuleData(msg.data as UpsertSiteRuleRequest | undefined, sender, isContentSender);
        case "importCustomSiteRuleForSite":
          return importCustomSiteRuleForSiteData(data?.rule, data?.pageUrl, sender, isContentSender);
        case "registerGuardInstance": {
          const instanceId = typeof data?.instanceId === "string" ? data.instanceId.trim().slice(0, 128) : "";
          if (!instanceId) throw new Error("Missing guard instanceId");
          const cfg = await getConfig();
          const pageUrl = String(data?.pageUrl || sender?.url || sender?.tab?.url || "");
          const blocked = cfg.enabled === false || matchUrlPattern(pageUrl, cfg.userBlockUrls);
          const tabId = typeof sender?.tab?.id === "number" ? sender.tab.id : null;
          const frameId = typeof sender?.frameId === "number" ? sender.frameId : 0;
          if (tabId !== null) {
            const key = `${tabId}:${frameId}`;
            const prev = guardInstanceRegistry.get(key);
            guardInstanceRegistry.set(key, instanceId);
            if (prev && prev !== instanceId && chrome.tabs?.sendMessage) {
              chrome.tabs
                .sendMessage(
                  tabId,
                  { namespace: "bilingualFlow", action: "retireGuardInstance", activeInstanceId: instanceId },
                  { frameId },
                )
                .catch?.(() => {});
            }
          }
          return { ok: true, blocked, instanceId, tabId, frameId };
        }
        case "getEditOverrides":
          return getEditOverridesData();
        case "setEditOverride":
          return setEditOverrideData(data?.key, data?.value);
        case "clearEditOverrides":
          assertPrivilegedSender(sender, method);
          return clearEditOverridesData();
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
          return importCodexCliAuth(typeof data?.json === "string" ? data.json : "");
        case "chatgptOauthModels":
          assertPrivilegedSender(sender, method);
          return getChatgptModels(Boolean(data?.force));
        case "exportConfig":
          assertPrivilegedSender(sender, method);
          return exportConfigData(msg.data as ExportConfigRequest | undefined);
        case "importEncryptedConfig":
          assertPrivilegedSender(sender, method);
          return importEncryptedConfigData(msg.data as ImportConfigRequest | undefined);
        case "resetConfig":
          assertPrivilegedSender(sender, method);
          return resetConfigData();
        case "openSidePanel": {
          if (isContentSender && !isTopFrameContent) {
            throw new Error("Only top frame can open side panel");
          }
          const winId = sender?.tab?.windowId ?? (await chrome.windows.getCurrent()).id;
          if (winId !== undefined) {
            await chrome.sidePanel.open({ windowId: winId });
          }
          return true;
        }
        case "openOptions":
          assertPrivilegedSender(sender, method);
          await chrome.runtime.openOptionsPage();
          return true;
        case "setBadge": {
          if (isContentSender && !isTopFrameContent) {
            throw new Error("Only top frame can update badge");
          }
          const tabId = isContentSender ? sender?.tab?.id : ((data?.tabId as number | undefined) || sender?.tab?.id);
          if (tabId) {
            if (typeof data?.status === "string" && data.status) {
              applyTabBadge(tabId, {
                status: data.status,
                count: typeof data.count === "number" ? data.count : 0,
                errors: typeof data.errors === "number" ? data.errors : 0,
              });
            } else {
              await chrome.action.setBadgeText({ tabId, text: typeof data?.text === "string" ? data.text : "" });
              await chrome.action.setBadgeBackgroundColor({
                tabId,
                color: typeof data?.color === "string" ? data.color : "#4f46e5",
              });
            }
          }
          return true;
        }
        case "syncTopFrameState": {
          await navStore.ensureHydrated();
          const tabId = sender?.tab?.id;
          if (!tabId || (sender?.frameId !== undefined && sender.frameId !== 0)) return false;
          const cfg = await getConfig();
          const patch: TabFrameState = {
            url: String(data?.url || sender?.url || sender?.tab?.url || "").slice(0, 2048),
          };
          if (data?.active !== undefined) patch.active = Boolean(data.active);
          if (data?.mode === "dual" || data?.mode === "translation") patch.mode = data.mode;
          if (data?.area === "all" || data?.area === "main") patch.area = data.area;
          if (data?.mask !== undefined) patch.mask = Boolean(data.mask);
          if (data?.articleContext !== undefined) patch.articleContext = data.articleContext as TabFrameState["articleContext"];
          navStore.recordTopFrameState(
            tabId,
            patch,
            { tempTranslateDomainMinutes: Number(cfg.tempTranslateDomainMinutes) || 0 },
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
          if (isContentSender && !isTopFrameContent) {
            throw new Error("Only top frame can broadcast frame state");
          }
          const action = typeof data?.action === "string" ? data.action : "";
          if (!ALLOWED_FRAME_BROADCAST_ACTIONS.has(action)) {
            throw new Error(`Disallowed frame broadcast action: ${action}`);
          }
          const tabId = isContentSender ? sender?.tab?.id : ((data?.tabId as number | null | undefined) ?? null);
          if (!tabId) return false;
          const isTopSender = isPrivileged || isTopFrameContent;
          const payload = data?.payload && typeof data.payload === "object" ? (data.payload as Record<string, unknown>) : null;
          if (isTopSender && payload) {
            const cfg = await getConfig();
            const patch: TabFrameState = {};
            if (payload.active !== undefined) patch.active = Boolean(payload.active);
            if (payload.mode !== undefined) patch.mode = payload.mode as TabFrameState["mode"];
            if (payload.area !== undefined) patch.area = payload.area as TabFrameState["area"];
            if (payload.mask !== undefined) patch.mask = Boolean(payload.mask);
            if (payload.articleContext !== undefined) patch.articleContext = payload.articleContext as TabFrameState["articleContext"];
            if (payload.url || sender?.tab?.url) patch.url = String(payload.url || sender?.tab?.url);
            navStore.recordTopFrameState(tabId, patch, {
              tempTranslateDomainMinutes: Number(cfg.tempTranslateDomainMinutes) || 0,
            });
          }
          return chrome.tabs
            .sendMessage(tabId, {
              ...(payload || {}),
              namespace: "bilingualFlow",
              action,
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
      .catch((err) => sendResponse({ ok: false, error: scrubErrorMessage(err instanceof Error ? err.message : String(err)) }));

    return true;
  });
}
