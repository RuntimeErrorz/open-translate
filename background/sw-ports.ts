/**
 * Service Worker Long-Lived Streaming Ports ("fetchStream" & "translateStream").
 * Extracted from `background/service-worker.js`.
 */

import type { SceneName, TranslateBatchPayload } from "../shared/types.ts";
import type { LlmChatMessage } from "./llm-client.ts";
import { completeAssistantChat, translateTextsWithMeta } from "./providers.ts";
import { getConfig, isPrivilegedExtensionSender, scrubErrorMessage } from "./sw-config.ts";
import { syncScopedDnrRules } from "./sw-dnr.ts";
import { handleTranslateBatch } from "./sw-translate.ts";

interface FetchStreamMessage {
  type?: string;
  requestId?: string;
  mode?: string;
  messages?: LlmChatMessage[];
  systemPrompt?: string;
  pageContext?: string;
  providerId?: string;
  text?: string;
  scene?: SceneName;
  from?: string;
  to?: string;
}

interface TranslateStreamMessage {
  type?: string;
  requestId?: string;
  data?: Partial<TranslateBatchPayload>;
}

function safePostPort(port: chrome.runtime.Port, controller: AbortController, payload: unknown): boolean {
  if (controller.signal.aborted) return false;
  try {
    port.postMessage(payload);
    return true;
  } catch {
    controller.abort(new Error("Port disconnected"));
    return false;
  }
}

export function registerPortHandlers(): void {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.sender?.id !== chrome.runtime.id) {
      try {
        port.disconnect();
      } catch {}
      return;
    }

    if (port.name === "fetchStream") {
      if (!isPrivilegedExtensionSender(port.sender)) {
        try {
          port.disconnect();
        } catch {}
        return;
      }
      const reqControllers = new Map<string, AbortController>();
      let disconnected = false;
      const abortAll = (reason: Error) => {
        for (const ctrl of reqControllers.values()) {
          try {
            ctrl.abort(reason);
          } catch {}
        }
        reqControllers.clear();
      };
      port.onDisconnect.addListener(() => {
        disconnected = true;
        abortAll(new Error("Port disconnected"));
      });
      port.onMessage.addListener(async (rawMsg: unknown) => {
        if (disconnected) return;
        const msg = rawMsg as FetchStreamMessage | null | undefined;
        if (msg?.type === "abort") {
          if (msg.requestId && reqControllers.has(msg.requestId)) {
            reqControllers.get(msg.requestId)?.abort(new Error("Aborted"));
            reqControllers.delete(msg.requestId);
          } else {
            abortAll(new Error("Aborted"));
          }
          return;
        }
        if (msg?.type !== "start") return;
        const reqIdProp = msg.requestId ? { requestId: msg.requestId } : {};
        const reqKey = msg.requestId || `fetch-${crypto.randomUUID()}`;
        if (reqControllers.has(reqKey)) {
          try {
            reqControllers.get(reqKey)?.abort(new Error("Superseded"));
          } catch {}
        }
        const controller = new AbortController();
        reqControllers.set(reqKey, controller);
        try {
          await syncScopedDnrRules();
          if (disconnected || controller.signal.aborted) return;
          const config = await getConfig();
          if (disconnected || controller.signal.aborted) return;
          if (msg.mode === "chat") {
            const full = await completeAssistantChat({
              messages: msg.messages || [],
              systemPrompt: msg.systemPrompt || "",
              pageContext: msg.pageContext || "",
              providerId: msg.providerId,
              config,
              signal: controller.signal,
              onDelta: (delta, acc) => safePostPort(port, controller, { type: "delta", ...reqIdProp, delta, full: acc }),
            });
            safePostPort(port, controller, { type: "done", ...reqIdProp, full });
            return;
          }
          const { translations } = await translateTextsWithMeta([msg.text || ""], config, {
            providerId: msg.providerId,
            scene: msg.scene || "selection",
            from: msg.from,
            to: msg.to,
            signal: controller.signal,
            onDelta: (delta, full) => {
              safePostPort(port, controller, { type: "delta", ...reqIdProp, delta, full });
            },
          });
          safePostPort(port, controller, { type: "done", ...reqIdProp, full: translations[0] || "" });
        } catch (err) {
          if (!disconnected && !controller.signal.aborted) {
            safePostPort(port, controller, {
              type: "error",
              ...reqIdProp,
              error: scrubErrorMessage(err instanceof Error ? err.message : String(err)),
            });
          }
        } finally {
          if (reqControllers.get(reqKey) === controller) reqControllers.delete(reqKey);
        }
      });
      return;
    }

    if (port.name === "translateStream") {
      const reqControllers = new Map<string, AbortController>();
      let disconnected = false;
      const abortAll = (reason: Error) => {
        for (const ctrl of reqControllers.values()) {
          try {
            ctrl.abort(reason);
          } catch {}
        }
        reqControllers.clear();
      };
      port.onDisconnect.addListener(() => {
        disconnected = true;
        abortAll(new Error("Port disconnected"));
      });
      port.onMessage.addListener(async (rawMsg: unknown) => {
        if (disconnected) return;
        const msg = rawMsg as TranslateStreamMessage | null | undefined;
        if (msg?.type === "abort") {
          if (msg.requestId && reqControllers.has(msg.requestId)) {
            reqControllers.get(msg.requestId)?.abort(new Error("Aborted"));
            reqControllers.delete(msg.requestId);
          } else {
            abortAll(new Error("Aborted"));
          }
          return;
        }
        if (msg?.type !== "start") return;
        const reqKey = msg.requestId || `tr-${crypto.randomUUID()}`;
        if (reqControllers.has(reqKey)) {
          try {
            reqControllers.get(reqKey)?.abort(new Error("Superseded"));
          } catch {}
        }
        const controller = new AbortController();
        reqControllers.set(reqKey, controller);
        try {
          const res = await handleTranslateBatch(msg.data || {}, port.sender, controller.signal, (index, text, providerId) => {
            safePostPort(port, controller, { type: "partial", requestId: msg.requestId, index, text, providerId });
          });
          safePostPort(port, controller, { type: "done", requestId: msg.requestId, value: res });
        } catch (err) {
          if (!disconnected && !controller.signal.aborted) {
            safePostPort(port, controller, {
              type: "error",
              requestId: msg.requestId,
              error: scrubErrorMessage(err instanceof Error ? err.message : String(err)),
            });
          }
        } finally {
          if (reqControllers.get(reqKey) === controller) reqControllers.delete(reqKey);
        }
      });
      return;
    }

    try {
      port.disconnect();
    } catch {}
  });
}
