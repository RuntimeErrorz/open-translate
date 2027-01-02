/**
 * Batch Queue Dispatcher, Abortable Streaming Port Transport, Plain-Text Fallback Retries,
 * and Error Retry UI Controller.
 * Extracted from `content/translator.js`.
 */

import type { SceneName, TranslateBatchPayload, TranslateBatchResult, TranslationMode } from "../shared/types.ts";
import { t } from "../shared/i18n.ts";
import { WALKED_ATTR, joinPreLikeTranslation } from "./dom-walker.ts";
import { decodeHtmlEntitiesText } from "./inline-serializer.ts";
import {
  type ApplyRecordItem,
  type TranslationRecord,
  type TranslatorHost,
  createWrapper,
  readLiveElementText,
} from "./record-renderer.ts";
import { normalizeCompare, stripTags } from "./translation-cache.ts";

interface StreamPortMessage {
  type?: string;
  index?: number;
  text?: string;
  providerId?: string;
  value?: TranslateBatchResult;
  error?: string;
}

type AbortPortFn = (bfcache?: boolean) => void;
type PartialCallback = (idx: number, partialText: string, partialProviderId?: string) => void;

function localizedFallback(key: string, fallback: string): string {
  const val = t(key);
  return val && val !== key ? val : fallback;
}

export class BatchDispatcher {
  activePorts: Map<chrome.runtime.Port, AbortPortFn>;

  constructor() {
    this.activePorts = new Map();
  }

  abortAll({ bfcache = false }: { bfcache?: boolean } = {}): void {
    for (const abortPort of Array.from(this.activePorts.values())) {
      try {
        abortPort(bfcache);
      } catch {}
    }
    this.activePorts.clear();
  }

  sendBatch(
    host: TranslatorHost,
    payload: TranslateBatchPayload,
    onPartial: PartialCallback | null = null,
  ): Promise<TranslateBatchResult> {
    if (typeof chrome?.runtime?.connect === "function") {
      return new Promise<TranslateBatchResult>((resolve, reject) => {
        const requestId = Math.random().toString(36).slice(2);
        let settled = false;
        let port: chrome.runtime.Port | null = null;
        try {
          port = chrome.runtime.connect({ name: "translateStream" });
        } catch {
          host.rpcCall("translateBatch", payload).then(resolve, reject);
          return;
        }
        const connectedPort = port;

        const cleanup = (): void => {
          this.activePorts.delete(connectedPort);
          try {
            connectedPort.disconnect();
          } catch {}
        };

        const abortPort: AbortPortFn = (bfcache = false): void => {
          if (settled) return;
          settled = true;
          this.activePorts.delete(connectedPort);
          try {
            connectedPort.postMessage({ type: "abort" });
          } catch {}
          try {
            connectedPort.disconnect();
          } catch {}
          const err = new Error(bfcache ? "BFCache pause" : "Translation aborted") as Error & { bfcache?: boolean };
          if (bfcache) err.bfcache = true;
          reject(err);
        };

        this.activePorts.set(connectedPort, abortPort);

        connectedPort.onMessage.addListener((msg: StreamPortMessage) => {
          if (settled) return;
          if (msg?.type === "partial" && typeof onPartial === "function") {
            onPartial(msg.index ?? 0, msg.text ?? "", msg.providerId);
            return;
          }
          if (msg?.type === "done") {
            settled = true;
            cleanup();
            resolve(msg.value as TranslateBatchResult);
          } else if (msg?.type === "error") {
            settled = true;
            cleanup();
            reject(new Error(msg.error || "Batch translation failed"));
          }
        });

        connectedPort.onDisconnect.addListener(() => {
          this.activePorts.delete(connectedPort);
          if (!settled) {
            settled = true;
            reject(new Error("Translation aborted"));
          }
        });

        try {
          connectedPort.postMessage({ type: "start", requestId, data: { ...payload, requestId } });
        } catch (err) {
          if (!settled) {
            settled = true;
            cleanup();
            reject(err);
          }
        }
      });
    }
    return host.rpcCall("translateBatch", payload);
  }

  async flushQueue(host: TranslatorHost): Promise<void> {
    if (!host.pendingQueue.length) return;
    const activeId = host._effectiveProviderId(host.config, host.siteRule);
    const providerCfg = host.config?.providers?.[activeId];
    const batchSize = Math.max(1, Number(providerCfg?.batchSize) || Number(host.config?.batchSize) || 4);
    const maxChars = Math.max(400, Number(providerCfg?.maxCharsPerBatch) || Number(host.config?.maxCharsPerBatch) || 2400);

    const batches: TranslationRecord[][] = [];
    let current: TranslationRecord[] = [];
    let chars = 0;

    while (host.pendingQueue.length > 0) {
      const rec = host.pendingQueue.shift()!;
      if (rec.gen !== host.generation || !rec.el.isConnected) continue;
      if (rec.preLines) {
        // Pre-like multi-line element runs as its own line-batch
        if (current.length) {
          batches.push(current);
          current = [];
          chars = 0;
        }
        batches.push([rec]);
        continue;
      }
      if (current.length >= batchSize || (current.length > 0 && chars + rec.text.length > maxChars)) {
        batches.push(current);
        current = [];
        chars = 0;
      }
      current.push(rec);
      chars += rec.text.length;
    }
    if (current.length) batches.push(current);

    if (host.immediateMode) {
      const flushGen = host.generation;
      const conc = Math.max(1, Math.min(8, Number(host.config?.immediateConcurrency) || 4));
      let idx = 0;
      host.inFlightBatches += 1;
      host.onLoadingChange(true);
      try {
        const workers = Array.from({ length: Math.min(conc, batches.length) }, async () => {
          while (idx < batches.length) {
            if (flushGen !== host.generation) return;
            const b = batches[idx++];
            if (b) await this.dispatchBatch(host, b);
          }
        });
        await Promise.all(workers);
      } finally {
        if (flushGen === host.generation) {
          host.inFlightBatches = Math.max(0, host.inFlightBatches - 1);
          if (host.inFlightBatches === 0) host.onLoadingChange(false);
          host._notifyStats();
        }
      }
      return;
    }

    const lazyConc = Math.min(6, batches.length);
    if (batches.length <= lazyConc) {
      await Promise.all(batches.map((batch) => this.dispatchBatch(host, batch)));
      return;
    }
    let lazyIdx = 0;
    const lazyWorkers = Array.from({ length: lazyConc }, async () => {
      while (lazyIdx < batches.length) {
        const b = batches[lazyIdx++];
        if (b) await this.dispatchBatch(host, b);
      }
    });
    await Promise.all(lazyWorkers);
  }

  commitTranslatedItem(
    host: TranslatorHost,
    rec: TranslationRecord | null | undefined,
    rawTranslated: string | undefined,
    currentMode: TranslationMode,
    plainRetries: TranslationRecord[],
    applyQueue: ApplyRecordItem[] | null = null,
  ): void {
    if (!rec || rec.gen !== host.generation || !rec.el.isConnected || host.recordByEl.get(rec.el) !== rec) return;
    const translated = String(rawTranslated || "").trim();

    if (rec.wrapper?.isConnected) {
      host._markPluginMutation(rec.el);
      rec.wrapper.remove();
      rec.wrapper = null;
    }

    const hasTagMap = Boolean(rec.tagMap?.length > 0);
    const origPlain = stripTags(rec.text, hasTagMap).trim();
    const transPlain = stripTags(translated, hasTagMap).trim();

    if (
      hasTagMap &&
      !rec.retriedPlain &&
      origPlain.length >= 25 &&
      transPlain.length < Math.max(4, origPlain.length * 0.12)
    ) {
      const plainText = decodeHtmlEntitiesText(origPlain);
      const plainRec: TranslationRecord = {
        ...rec,
        text: plainText,
        cacheKey: `${rec.cacheKey}::plain`,
        tagMap: [],
        retriedPlain: true,
      };
      host.records.delete(rec);
      host.records.add(plainRec);
      host.recordByEl.set(rec.el, plainRec);
      plainRetries.push(plainRec);
      return;
    }

    if (!transPlain) {
      if (rec.el?.isConnected) {
        host._markPluginMutation(rec.el);
        rec.el.removeAttribute(WALKED_ATTR);
      }
      host.records.delete(rec);
      if (host.recordByEl.get(rec.el) === rec) host.recordByEl.delete(rec.el);
      return;
    }

    if (normalizeCompare(translated, hasTagMap) === normalizeCompare(rec.text, hasTagMap)) {
      // Keep record tracked with `rec.translated` so recycled SPA nodes trigger re-translation cleanly
      rec.translated = translated;
      rec.hasError = false;
      rec.appliedLiveNorm = normalizeCompare(readLiveElementText(rec.el));
      host.elementCache.set(rec.el, { key: rec.cacheKey, translated });
      host._putTextCache(rec.cacheKey, translated, rec.rawTextNorm, rec.el);
      return;
    }

    rec.translated = translated;
    rec.hasError = false;
    host.elementCache.set(rec.el, { key: rec.cacheKey, translated });
    host._putTextCache(rec.cacheKey, translated, rec.rawTextNorm, rec.el);
    const targetMode = rec.forcedMode || currentMode;
    if (applyQueue) applyQueue.push({ rec, mode: targetMode });
    else host._applyRecordMode(rec, targetMode);
  }

  async dispatchBatch(host: TranslatorHost, batch: TranslationRecord[]): Promise<void> {
    const batchGen = batch[0]?.gen;
    if (batchGen !== host.generation) return;

    host.inFlightBatches += 1;
    host.onLoadingChange(true);
    host._notifyStats();
    const streamedSet = new Set<number>();
    const plainRetries: TranslationRecord[] = [];

    try {
      const providerId = host._effectiveProviderId(host.config, host.siteRule);
      const siteRuleGlossaries = Array.isArray(host.siteRule?.glossaries) ? host.siteRule.glossaries : [];

      // Handle line-by-line pre-like element
      if (batch.length === 1 && batch[0].preLines) {
        const rec = batch[0];
        const lineTexts = rec.preLines!.map((l) => l.text).filter(Boolean);
        const res = await this.sendBatch(host, {
          texts: lineTexts,
          scene: (rec.scene || "webpage") as SceneName,
          providerId,
          pageUrl: location.href,
          articleContext: host.articleContext,
          pageContext: host.lightweightPageContext || null,
          siteRuleGlossaries,
        });
        if (batchGen !== host.generation || !rec.el.isConnected || host.recordByEl.get(rec.el) !== rec) return;
        if (rec.wrapper?.isConnected) {
          host._markPluginMutation(rec.el);
          rec.wrapper.remove();
          rec.wrapper = null;
        }
        const joined = joinPreLikeTranslation(rec.preLines!, res?.translations || []);
        if (!joined.trim() || normalizeCompare(joined) === normalizeCompare(rec.text)) {
          rec.translated = joined || rec.text;
          rec.hasError = false;
          return;
        }
        rec.translated = joined;
        rec.hasError = false;
        if (res?.providerId) host.activeProviderUsed = res.providerId;
        host.elementCache.set(rec.el, { key: rec.cacheKey, translated: joined });
        host._putTextCache(rec.cacheKey, joined, rec.rawTextNorm, rec.el);
        host._applyRecordMode(rec, rec.forcedMode || host._effectiveMode(host.config, host.siteRule));
        return;
      }

      const res = await this.sendBatch(
        host,
        {
          texts: batch.map((b) => b.text),
          scene: (batch[0]?.scene || "webpage") as SceneName,
          providerId,
          pageUrl: location.href,
          articleContext: host.articleContext,
          pageContext: host.lightweightPageContext || null,
          siteRuleGlossaries,
        },
        (idx, partialText, partialProviderId) => {
          if (batchGen !== host.generation || idx < 0 || idx >= batch.length || streamedSet.has(idx)) return;
          streamedSet.add(idx);
          if (partialProviderId) host.activeProviderUsed = partialProviderId;
          const liveMode = host._effectiveMode(host.config, host.siteRule);
          this.commitTranslatedItem(host, batch[idx], partialText, liveMode, plainRetries);
          host._notifyStats();
        },
      );
      if (batchGen !== host.generation) return;
      if (res?.providerId) host.activeProviderUsed = res.providerId;

      const liveMode = host._effectiveMode(host.config, host.siteRule);
      const translations = res?.translations || [];
      const applyQueue: ApplyRecordItem[] = [];
      batch.forEach((rec, idx) => {
        if (streamedSet.has(idx)) return;
        this.commitTranslatedItem(host, rec, translations[idx], liveMode, plainRetries, applyQueue);
      });
      if (applyQueue.length) {
        host._applyRecordsBatch(applyQueue);
      }

      if (plainRetries.length > 0 && batchGen === host.generation) {
        await this.dispatchBatch(host, plainRetries);
      }
    } catch (err: unknown) {
      if (batchGen !== host.generation) return;
      const errObj = err as { bfcache?: boolean; message?: string } | null | undefined;
      if (errObj?.bfcache) {
        // Gracefully pause in-flight nodes for BFCache without stamping error retry buttons
        for (let i = 0; i < batch.length; i++) {
          if (streamedSet.has(i) || batch[i]?.translated) continue;
          const rec = batch[i];
          if (!rec) continue;
          if (rec.wrapper?.isConnected) {
            host._markPluginMutation(rec.el);
            rec.wrapper.remove();
            rec.wrapper = null;
          }
          if (rec.el?.isConnected) {
            host._markPluginMutation(rec.el);
            rec.el.removeAttribute(WALKED_ATTR);
          }
          host.records.delete(rec);
          if (host.recordByEl.get(rec.el) === rec) host.recordByEl.delete(rec.el);
          host.trackedElements.delete(rec.el);
        }
        return;
      }
      const msg = errObj?.message || localizedFallback("selection.failed", "翻译失败");
      const retryLabel = localizedFallback("translator.clickToRetry", "点击重试");
      batch.forEach((rec, idx) => {
        if (!rec.el.isConnected || host.recordByEl.get(rec.el) !== rec) return;
        // Preserve already-committed partial translations streamed before an error occurred
        if (streamedSet.has(idx) || rec.translated) return;
        rec.hasError = true;
        host._markPluginMutation(rec.el);
        if (!rec.wrapper?.isConnected) {
          rec.wrapper = createWrapper(rec.targetLang);
          rec.el.appendChild(rec.wrapper);
        } else {
          rec.wrapper.classList.remove("bf-loading-wrapper");
        }
        rec.wrapper.textContent = "";
        const retry = document.createElement("span");
        retry.className = "bf-translate-retry";
        retry.textContent = "↻";
        retry.title = `${msg}（${retryLabel}）`;
        retry.addEventListener("click", (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          if (!rec.el?.isConnected || !rec.wrapper?.isConnected) return;
          if (host.recordByEl.get(rec.el) !== rec) return;
          rec.hasError = false;
          rec.gen = host.generation;
          host._markPluginMutation(rec.el);
          rec.wrapper.classList.add("bf-loading-wrapper");
          rec.wrapper.textContent = "";
          const spinner = document.createElement("span");
          spinner.className = "bf-translate-loading-spinner";
          rec.wrapper.appendChild(spinner);
          this.dispatchBatch(host, [rec]);
        });
        rec.wrapper.appendChild(retry);
      });

      // Dispatch any plain-text fallback retries queued by streamed partials before the error
      if (plainRetries.length > 0 && batchGen === host.generation) {
        await this.dispatchBatch(host, plainRetries);
      }
    } finally {
      if (batchGen === host.generation) {
        host.inFlightBatches = Math.max(0, host.inFlightBatches - 1);
        if (host.inFlightBatches === 0) {
          host.onLoadingChange(false);
        }
        host._notifyStats();
      }
    }
  }
}
