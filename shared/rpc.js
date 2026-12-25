/**
 * Lightweight Shared RPC & Tab Messaging Helpers (zero-build native ESM).
 * Used across Content Scripts, Popup, SidePanel, and Options to eliminate duplicated wrappers.
 */

export function rpc(method, data = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ namespace: "bilingualFlow", method, data }, (resp) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else if (!resp?.ok) {
        reject(new Error(resp?.error || "RPC error"));
      } else {
        resolve(resp.value);
      }
    });
  });
}

export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

export function sendTabMessage(tabId, action, payload = {}) {
  return new Promise((resolve) => {
    if (!tabId) {
      resolve({ ok: false, error: "No active tab" });
      return;
    }
    chrome.tabs.sendMessage(tabId, { namespace: "bilingualFlow", action, ...payload }, (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        resolve({
          ok: false,
          error: chrome.runtime.lastError?.message || resp?.error || "Tab unreachable",
        });
      } else {
        resolve({ ok: true, value: resp.value });
      }
    });
  });
}
