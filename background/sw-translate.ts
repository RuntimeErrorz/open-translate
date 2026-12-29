/**
 * Service Worker Active Request Controllers, Per-Provider PermitGate Failover Accounting,
 * and Sharded Paragraph Cache Batch Execution.
 * Extracted from `background/service-worker.js`.
 */

import { resolveSceneProviderId } from "../shared/constants.ts";
import { debugLog } from "../shared/debug.ts";
import { resolveMergedSiteRule } from "../shared/site-rules.ts";
import type { GlossaryEntry, SceneName, TranslateBatchPayload, TranslateBatchResult } from "../shared/types.ts";
import { queryParagraphCacheBatch, setParagraphCacheBatch } from "./cache.ts";
import type { HttpError } from "./http-utils.ts";
import { PermitGate } from "./permit-gate.ts";
import { computeTranslationVariant, translateTextsWithMeta } from "./providers.ts";
import { getActiveRemoteRules } from "./remote-rules.ts";
import { getConfig } from "./sw-config.ts";
import { syncScopedDnrRules } from "./sw-dnr.ts";

interface ActiveControllerEntry {
  tabId: number | null;
  controller: AbortController;
}

export const permitGate = new PermitGate();

// Track active translation AbortControllers per tab / requestId for instant cancellation
const activeControllers = new Map<string, ActiveControllerEntry>(); // key: `${tabId}:${requestId}` -> { tabId, controller }

export function registerController(
  tabId: number | null | undefined,
  requestId?: string | null,
): { key: string; controller: AbortController } {
  const controller = new AbortController();
  const key = `${tabId ?? "bg"}:${requestId || crypto.randomUUID()}`;
  const prev = activeControllers.get(key);
  if (prev) {
    try {
      prev.controller.abort(new Error("Superseded by newer request"));
    } catch {}
  }
  activeControllers.set(key, { tabId: tabId ?? null, controller });
  return { key, controller };
}

export function releaseController(key: string, controller: AbortController | null = null): void {
  const existing = activeControllers.get(key);
  if (!existing) return;
  if (controller && existing.controller !== controller) return;
  activeControllers.delete(key);
}

export function abortControllersForTab(tabId: number | null | undefined, requestId: string | null = null): void {
  if (!requestId && tabId == null) return;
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

export async function handleTranslateBatch(
  data: Partial<TranslateBatchPayload> | null | undefined,
  sender: chrome.runtime.MessageSender | null | undefined,
  externalSignal: AbortSignal | null = null,
  onPartial: ((index: number, text: string, providerId: string) => void) | null = null,
): Promise<TranslateBatchResult> {
  if (externalSignal?.aborted) {
    throw externalSignal.reason || Object.assign(new Error("Translation cancelled"), { name: "AbortError" });
  }
  const config = await getConfig();
  const texts = Array.isArray(data?.texts) ? data.texts : [];
  if (!texts.length) return { translations: [] };

  const scene: SceneName = data?.scene || "webpage";
  const providerId = data?.providerId || resolveSceneProviderId(config, scene);
  const from = data?.from || config.sourceLanguage || "auto";
  const to = data?.to || config.targetLanguage || "zh-CN";
  const pageUrl = data?.pageUrl || sender?.tab?.url || "";
  const articleContext = data?.articleContext || null;
  const pageContext = data?.pageContext || null;
  let siteRuleGlossaries: Array<GlossaryEntry | string> | null = Array.isArray(data?.siteRuleGlossaries)
    ? data.siteRuleGlossaries
    : null;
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
  const tabId = sender?.tab?.id ?? null;

  const variant = computeTranslationVariant(config, pageUrl, articleContext, providerId, siteRuleGlossaries || [], {
    scene,
    pageContext,
  });
  debugLog(Boolean(config.debug), "sw", "handleTranslateBatch", { providerId, scene, count: texts.length, variant });
  const results = new Array<string | null>(texts.length).fill(null);
  const missIndices: number[] = [];
  const missTexts: string[] = [];
  const useCache = Boolean(config.enableCache && !data?.skipCache);

  if (useCache) {
    const hits = await queryParagraphCacheBatch({
      service: providerId,
      from,
      to,
      variant,
      texts,
      maxAgeDays: config.cacheMaxAgeDays || 30,
    });
    if (externalSignal?.aborted) {
      throw externalSignal.reason || Object.assign(new Error("Translation cancelled"), { name: "AbortError" });
    }
    for (let i = 0; i < texts.length; i++) {
      if (hits[i]?.translatedText) {
        results[i] = hits[i]!.translatedText;
        if (typeof onPartial === "function") {
          onPartial(i, hits[i]!.translatedText, providerId);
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
    return { translations: results as string[], cacheHits: texts.length, providerId };
  }

  const { key, controller } = registerController(tabId, data?.requestId);
  const abortForward = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) controller.abort(externalSignal.reason);
  else externalSignal?.addEventListener("abort", abortForward, { once: true });

  const isInteractiveScene =
    data?.priority === "high" ||
    scene === "selection" ||
    scene === "mouseHover" ||
    scene === "inputBox" ||
    scene === "screenshotArea";

  // Per-provider PermitGate wrapper: acquires concurrency & pacing permits on the ACTUAL executing
  // provider (primary OR fallbackService) and reports 429/success strictly to that provider's bucket.
  const runWithPermit = async (targetProviderId: string, fn: () => Promise<string[]>): Promise<string[]> => {
    const targetCfg = config.providers?.[targetProviderId] || {};
    const ownerId = await permitGate.acquire(targetProviderId, {
      limit: targetCfg.limit || 5,
      minIntervalMs: targetCfg.minIntervalMs || 0,
      tabId,
      priority: isInteractiveScene ? "high" : "normal",
      signal: controller.signal,
    });
    try {
      const out = await fn();
      permitGate.reportSuccess(targetProviderId);
      return out;
    } catch (err) {
      const httpErr = err as HttpError | null;
      if (httpErr?.status === 429 || /\b429\b/.test(err instanceof Error ? err.message : String(err))) {
        permitGate.reportRateLimit(targetProviderId, httpErr?.retryAfterMs || 0);
      }
      throw err;
    } finally {
      permitGate.release(targetProviderId, ownerId);
    }
  };

  try {
    await syncScopedDnrRules();
    const resMeta = await translateTextsWithMeta(missTexts, config, {
      providerId,
      scene,
      pageUrl,
      articleContext,
      pageContext,
      siteRuleGlossaries: siteRuleGlossaries || [],
      from,
      to,
      signal: controller.signal,
      runWithPermit,
      onItem:
        typeof onPartial === "function"
          ? (missPos, text, itemProviderId) => {
              const origIdx = missIndices[missPos];
              if (origIdx !== undefined && text) {
                onPartial(origIdx, text, itemProviderId || providerId);
              }
            }
          : undefined,
    });

    const translatedMisses = resMeta.translations;
    const actualProviderId = resMeta.providerId;
    const fallbackRecoveredSet =
      Array.isArray(resMeta.fallbackRecoveredIndices) && resMeta.fallbackRecoveredIndices.length
        ? new Set(resMeta.fallbackRecoveredIndices)
        : null;

    const cacheWrites: Array<{ text: string; translatedText: string }> = [];
    for (let j = 0; j < missIndices.length; j++) {
      const idx = missIndices[j];
      const rawOut = translatedMisses[j];
      const hasValidOut = typeof rawOut === "string" && rawOut.trim().length > 0;
      const out = hasValidOut ? rawOut : missTexts[j];
      results[idx] = out;
      if (useCache && hasValidOut && !fallbackRecoveredSet?.has(j)) {
        cacheWrites.push({ text: missTexts[j], translatedText: rawOut });
      }
    }
    if (cacheWrites.length) {
      const cacheProviderId = actualProviderId || providerId;
      const cacheVariant =
        cacheProviderId === providerId
          ? variant
          : computeTranslationVariant(config, pageUrl, articleContext, cacheProviderId, siteRuleGlossaries || [], {
              scene,
              pageContext,
            });
      setParagraphCacheBatch({
        service: cacheProviderId,
        from,
        to,
        variant: cacheVariant,
        entries: cacheWrites,
      }).catch(() => {});
    }
    return {
      translations: results as string[],
      cacheHits: texts.length - missTexts.length,
      providerId: actualProviderId || providerId,
    };
  } finally {
    externalSignal?.removeEventListener("abort", abortForward);
    releaseController(key, controller);
  }
}
