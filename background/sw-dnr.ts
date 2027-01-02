/**
 * Extension-Scoped Dynamic Session DNR Rules & Per-Tab Badge Management.
 * Extracted from `background/service-worker.js`.
 */

let dnrReadyPromise: Promise<void> | null = null;
let dnrSyncChain: Promise<void> = Promise.resolve();

// Register extension-scoped DNR session rules (initiatorDomains = [chrome.runtime.id])
// so local LLM Origin rewrites NEVER apply to arbitrary third-party webpages (CSRF protection).
export async function syncScopedDnrRules({ force = false }: { force?: boolean } = {}): Promise<void> {
  if (!chrome.declarativeNetRequest?.updateSessionRules || !chrome.runtime?.id) return;
  if (!force && dnrReadyPromise) return dnrReadyPromise;
  const run = async () => {
    const extId = chrome.runtime.id;
    if (!force && typeof chrome.declarativeNetRequest.getSessionRules === "function") {
      try {
        const existing = await chrome.declarativeNetRequest.getSessionRules();
        const ids = new Set((existing || []).map((r) => r.id));
        if (ids.has(1001) && ids.has(1002) && ids.has(1003)) return;
      } catch {
        // Fall through to register
      }
    }
    const rules: chrome.declarativeNetRequest.Rule[] = [
      {
        id: 1001,
        priority: 1,
        action: {
          type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType,
          requestHeaders: [
            {
              header: "origin",
              operation: "set" as chrome.declarativeNetRequest.HeaderOperation,
              value: "http://127.0.0.1:11434",
            },
          ],
        },
        condition: {
          urlFilter: "http://*:11434/*",
          requestDomains: ["127.0.0.1", "localhost"],
          initiatorDomains: [extId],
          resourceTypes: ["xmlhttprequest" as chrome.declarativeNetRequest.ResourceType],
        },
      },
      {
        id: 1002,
        priority: 1,
        action: {
          type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType,
          requestHeaders: [
            {
              header: "origin",
              operation: "set" as chrome.declarativeNetRequest.HeaderOperation,
              value: "http://127.0.0.1:1234",
            },
          ],
        },
        condition: {
          urlFilter: "http://*:1234/*",
          requestDomains: ["127.0.0.1", "localhost"],
          initiatorDomains: [extId],
          resourceTypes: ["xmlhttprequest" as chrome.declarativeNetRequest.ResourceType],
        },
      },
      {
        id: 1003,
        priority: 1,
        action: {
          type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType,
          requestHeaders: [
            {
              header: "origin",
              operation: "set" as chrome.declarativeNetRequest.HeaderOperation,
              value: "https://transmart.qq.com",
            },
            {
              header: "referer",
              operation: "set" as chrome.declarativeNetRequest.HeaderOperation,
              value: "https://transmart.qq.com/",
            },
          ],
        },
        condition: {
          urlFilter: "https://transmart.qq.com/api/imt*",
          initiatorDomains: [extId],
          resourceTypes: ["xmlhttprequest" as chrome.declarativeNetRequest.ResourceType],
        },
      },
    ];
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [1001, 1002, 1003],
      addRules: rules,
    });
  };
  const task = dnrSyncChain.then(run, run);
  dnrSyncChain = task.catch(() => {});
  const pending = task.catch(() => {
    if (dnrReadyPromise === pending) dnrReadyPromise = null;
  });
  dnrReadyPromise = pending;
  return pending;
}

// Per-tab PageBadge helper
export function applyTabBadge(
  tabId: number | null | undefined,
  { status = "idle", count = 0, errors = 0 }: { status?: string; count?: number; errors?: number } = {},
): void {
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
