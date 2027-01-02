/**
 * Typed Shared RPC & Tab Messaging Helpers.
 * Used across Content Scripts, Popup, SidePanel, and Options to eliminate duplicated wrappers.
 */

import type { RpcMethodMap, TabActionMap } from "./types.ts";

const RPC_NAMESPACE = "bilingualFlow";

export interface RpcOptions {
  timeoutMs?: number;
}

export interface TabMessageOptions {
  timeoutMs?: number;
  frameId?: number;
}

export interface TabMessageResult<T = unknown> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function rpc<K extends keyof RpcMethodMap>(
  method: K,
  data?: RpcMethodMap[K]["req"] | Record<string, unknown>,
  opts?: RpcOptions,
): Promise<RpcMethodMap[K]["res"]>;
export function rpc<T = unknown>(
  method: string,
  data?: Record<string, unknown>,
  opts?: RpcOptions,
): Promise<T>;
export function rpc<T = unknown>(
  method: string,
  data: Record<string, unknown> = {},
  { timeoutMs = 120000 }: RpcOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!globalThis.chrome?.runtime?.id) {
      reject(new Error("Extension context invalidated"));
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`RPC timeout (${method})`));
      }, timeoutMs);
    }
    const finish = <A>(fn: (arg: A) => void, arg: A): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(arg);
    };
    try {
      chrome.runtime.sendMessage({ namespace: RPC_NAMESPACE, method, data }, (resp?: { ok?: boolean; value?: T; error?: string }) => {
        if (chrome.runtime.lastError) {
          finish(reject, new Error(chrome.runtime.lastError.message));
        } else if (!resp?.ok) {
          finish(reject, new Error(resp?.error || "RPC error"));
        } else {
          finish(resolve, resp.value as T);
        }
      });
    } catch (err) {
      finish(reject, err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

export function sendTabMessage<K extends keyof TabActionMap>(
  tabId: number | null | undefined,
  action: K,
  payload?: TabActionMap[K]["req"] | Record<string, unknown>,
  opts?: TabMessageOptions,
): Promise<TabMessageResult<TabActionMap[K]["res"]>>;
export function sendTabMessage<T = unknown>(
  tabId: number | null | undefined,
  action: string,
  payload?: Record<string, unknown>,
  opts?: TabMessageOptions,
): Promise<TabMessageResult<T>>;
export function sendTabMessage<T = unknown>(
  tabId: number | null | undefined,
  action: string,
  payload: Record<string, unknown> = {},
  { timeoutMs = 15000, frameId }: TabMessageOptions = {},
): Promise<TabMessageResult<T>> {
  return new Promise<TabMessageResult<T>>((resolve) => {
    if (!tabId) {
      resolve({ ok: false, error: "No active tab" });
      return;
    }
    if (!globalThis.chrome?.tabs?.sendMessage) {
      resolve({ ok: false, error: "Tabs API unavailable" });
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve({ ok: false, error: `Tab message timeout (${action})` });
      }, timeoutMs);
    }
    const finish = (val: TabMessageResult<T>): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(val);
    };
    const safePayload = payload && typeof payload === "object" ? payload : {};
    const msg = { ...safePayload, namespace: RPC_NAMESPACE, action };
    const cb = (resp?: { ok?: boolean; value?: T; error?: string }): void => {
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
      if (typeof frameId === "number" && Number.isInteger(frameId)) {
        chrome.tabs.sendMessage(tabId, msg, { frameId }, cb);
      } else {
        chrome.tabs.sendMessage(tabId, msg, cb);
      }
    } catch (err) {
      finish({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}
