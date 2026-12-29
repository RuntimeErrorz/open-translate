/**
 * Lightweight Shared RPC & Tab Messaging Helpers (zero-build native ESM).
 * Used across Content Scripts, Popup, SidePanel, and Options to eliminate duplicated wrappers.
 */

const RPC_NAMESPACE = "bilingualFlow";

export function rpc(method, data = {}, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.runtime?.id) {
      reject(new Error("Extension context invalidated"));
      return;
    }
    let settled = false;
    let timer = null;
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`RPC timeout (${method})`));
      }, timeoutMs);
    }
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(arg);
    };
    try {
      chrome.runtime.sendMessage({ namespace: RPC_NAMESPACE, method, data }, (resp) => {
        if (chrome.runtime.lastError) {
          finish(reject, new Error(chrome.runtime.lastError.message));
        } else if (!resp?.ok) {
          finish(reject, new Error(resp?.error || "RPC error"));
        } else {
          finish(resolve, resp.value);
        }
      });
    } catch (err) {
      finish(reject, err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

export function sendTabMessage(tabId, action, payload = {}, { timeoutMs = 15000, frameId } = {}) {
  return new Promise((resolve) => {
    if (!tabId) {
      resolve({ ok: false, error: "No active tab" });
      return;
    }
    if (!globalThis.chrome?.tabs?.sendMessage) {
      resolve({ ok: false, error: "Tabs API unavailable" });
      return;
    }
    let settled = false;
    let timer = null;
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, error: `Tab message timeout (${action})` });
      }, timeoutMs);
    }
    const finish = (val) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(val);
    };
    const safePayload = payload && typeof payload === "object" ? payload : {};
    const msg = { ...safePayload, namespace: RPC_NAMESPACE, action };
    const cb = (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        finish({
          ok: false,
          error: chrome.runtime.lastError?.message || resp?.error || "Tab unreachable",
        });
      } else {
        finish({ ok: true, value: resp.value });
      }
    };
    try {
      if (Number.isInteger(frameId)) {
        chrome.tabs.sendMessage(tabId, msg, { frameId }, cb);
      } else {
        chrome.tabs.sendMessage(tabId, msg, cb);
      }
    } catch (err) {
      finish({ ok: false, error: err?.message || String(err) });
    }
  });
}
