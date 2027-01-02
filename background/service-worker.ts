/**
 * MV3 Service Worker Entrypoint for BilingualFlow (Open Translate).
 * Thin lifecycle hub delegating config, DNR/badge, batch translation, streaming ports,
 * and typed RPC handling to cohesive native ES modules (`sw-config`, `sw-dnr`, `sw-translate`, `sw-ports`, `sw-rpc`).
 */

import { pruneExpiredCache } from "./cache.ts";
import { registerChatgptOauthPolling } from "./chatgpt-oauth.ts";
import { NavigationContinuityStore } from "./navigation-state.ts";
import { registerRemoteRulesScheduler } from "./remote-rules.ts";
import { getConfig, registerConfigStorageListener, saveConfig } from "./sw-config.ts";
import { applyTabBadge, syncScopedDnrRules } from "./sw-dnr.ts";
import { registerPortHandlers } from "./sw-ports.ts";
import { clearGuardTab, registerRpcRouter } from "./sw-rpc.ts";
import { abortControllersForTab, permitGate } from "./sw-translate.ts";

const navStore = new NavigationContinuityStore();
const CACHE_PRUNE_ALARM = "bf:cache-prune";

function enforceTrustedStorageAccess(): void {
  try {
    (chrome.storage?.local as { setAccessLevel?: (opts: { accessLevel: string }) => Promise<void> } | undefined)
      ?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" })
      ?.catch?.(() => {});
  } catch {}
}

async function sendToActiveTab(
  message: Record<string, unknown>,
  opts?: chrome.tabs.MessageSendOptions,
): Promise<unknown> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  return (opts ? chrome.tabs.sendMessage(tab.id, message, opts) : chrome.tabs.sendMessage(tab.id, message)).catch(() => null);
}

// --- Register Core Listeners ---
enforceTrustedStorageAccess();
registerConfigStorageListener();
registerRpcRouter(navStore);
registerPortHandlers();

// --- Tab Lifecycle Cleanup ---
chrome.tabs.onRemoved.addListener(async (tabId) => {
  try {
    clearGuardTab(tabId);
    abortControllersForTab(tabId);
    permitGate.releaseTab(tabId);
    await navStore.ensureHydrated();
    navStore.onTabRemoved(tabId);
  } catch {}
});

chrome.tabs.onReplaced?.addListener(async (_addedTabId, removedTabId) => {
  try {
    clearGuardTab(removedTabId);
    abortControllersForTab(removedTabId);
    permitGate.releaseTab(removedTabId);
    await navStore.ensureHydrated();
    navStore.onTabRemoved(removedTabId);
  } catch {}
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    try {
      clearGuardTab(tabId);
      abortControllersForTab(tabId);
      permitGate.releaseTab(tabId);
      await navStore.ensureHydrated();
      navStore.onTabLoading(tabId);
      applyTabBadge(tabId, { status: "idle" });
    } catch {}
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
  try {
    if (command === "toggle-side-panel") {
      const winId = tab?.windowId ?? (await chrome.windows.getCurrent().catch(() => null))?.id;
      if (winId !== undefined) {
        chrome.sidePanel.open({ windowId: winId }).catch(() => {});
      }
      return;
    }
    const actionMap: Record<string, string> = {
      "toggle-translate-page": "toggleTranslatePage",
      "toggle-translation-mode": "toggleTranslationMode",
      "translate-input-box": "translateInputBox",
    };
    const action = actionMap[command];
    if (action) {
      const targetTabId = tab?.id;
      const opts = action === "translateInputBox" ? undefined : { frameId: 0 };
      if (targetTabId) {
        if (opts) {
          chrome.tabs.sendMessage(targetTabId, { namespace: "bilingualFlow", action }, opts).catch(() => {});
        } else {
          chrome.tabs.sendMessage(targetTabId, { namespace: "bilingualFlow", action }).catch(() => {});
        }
      } else {
        await sendToActiveTab({ namespace: "bilingualFlow", action }, opts);
      }
    }
  } catch {}
});

// --- Daily Cache Expiration Prune Alarm ---
chrome.alarms?.onAlarm?.addListener(async (alarm) => {
  if (alarm?.name === CACHE_PRUNE_ALARM) {
    try {
      const cfg = await getConfig();
      await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
    } catch {}
  }
});

async function ensureDailyCachePruneAlarm() {
  if (!chrome.alarms?.create) return;
  const existing = await chrome.alarms.get?.(CACHE_PRUNE_ALARM).catch(() => null);
  if (existing) return;
  chrome.alarms.create(CACHE_PRUNE_ALARM, { periodInMinutes: 24 * 60 });
}

// --- Background Alarms & Extension-Scoped DNR Rules ---
registerChatgptOauthPolling();
registerRemoteRulesScheduler(getConfig);
syncScopedDnrRules();

// --- Install & Startup ---
chrome.runtime.onInstalled.addListener(async () => {
  try {
    enforceTrustedStorageAccess();
    setupContextMenus();
    await syncScopedDnrRules({ force: true });
    await ensureDailyCachePruneAlarm();
    const cfg = await saveConfig({});
    await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
  } catch {}
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    enforceTrustedStorageAccess();
    await syncScopedDnrRules({ force: true });
    await ensureDailyCachePruneAlarm();
    const cfg = await getConfig();
    await pruneExpiredCache(cfg.cacheMaxAgeDays || 30);
  } catch {}
});
