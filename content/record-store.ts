/**
 * Authoritative Translation Record Store & Single Teardown Choke Point.
 * Extracted from `content/translator.ts` to unify DOM reversion, highlight/clamp/observer cleanup,
 * disconnected-node pruning, and element/ShadowRoot tracking invariants.
 */

import { QUEUED_ATTR, TRANSLATED_ATTR, WALKED_ATTR } from "./dom-walker.ts";
import { revertInPlaceTextReplacement } from "./inplace-mapper.ts";
import { clearClampTargets } from "./layout-unlocker.ts";
import type { ObservedResizeMeta, TranslationRecord } from "./record-renderer.ts";
import type { ElementCacheEntry } from "./translation-cache.ts";

export interface RecordTeardownContext {
  markPluginMutation: (el: Node | object | null | undefined) => void;
  io: IntersectionObserver | null;
  deferredIo: IntersectionObserver | null;
  resizeObserver: ResizeObserver | null;
  observedResizeTargets: WeakMap<Element, ObservedResizeMeta>;
  pendingResizeRecs: Set<TranslationRecord>;
  elementCache: WeakMap<object, ElementCacheEntry>;
}

export interface TeardownRecordOptions {
  preserveHostMutations?: boolean;
  removeFromTracking?: boolean;
}

export class RecordStore {
  readonly records: Set<TranslationRecord> = new Set();
  readonly recordByEl: Map<Element, TranslationRecord> = new Map();
  readonly trackedElements: Set<Element> = new Set();
  readonly shadowRoots: Set<ShadowRoot> = new Set();
  private _lastPruneAt = 0;

  teardownRecord(
    rec: TranslationRecord | null | undefined,
    ctx: RecordTeardownContext,
    { preserveHostMutations = false, removeFromTracking = false }: TeardownRecordOptions = {},
  ): void {
    if (!rec) return;
    ctx.pendingResizeRecs.delete(rec);
    if (rec.el) {
      ctx.markPluginMutation(rec.el);
      ctx.resizeObserver?.unobserve?.(rec.el);
      ctx.deferredIo?.unobserve?.(rec.el);
      ctx.observedResizeTargets.delete(rec.el);
    }
    if (rec.undoHighlights) {
      rec.undoHighlights();
      rec.undoHighlights = null;
    }
    if (rec.preFormattedAdded && rec.el?.classList) {
      rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
      rec.preFormattedAdded = false;
    }
    if (rec.inPlaceBackup) {
      revertInPlaceTextReplacement(rec.el, rec.inPlaceBackup, { preserveHostMutations });
      rec.inPlaceBackup = null;
    }
    if (rec.wrapper?.isConnected) {
      rec.wrapper.remove();
    }
    rec.wrapper = null;
    clearClampTargets(rec);
    if (rec.el?.isConnected) {
      rec.el.removeAttribute(WALKED_ATTR);
      rec.el.removeAttribute(QUEUED_ATTR);
      rec.el.removeAttribute(TRANSLATED_ATTR);
      rec.el.removeAttribute("data-bf-translation-only");
      rec.el.removeAttribute("data-bf-editing");
      rec.el.removeAttribute("data-bf-theme");
      rec.el.removeAttribute("data-bf-position");
      rec.el.removeAttribute("data-bf-mask");
    }
    if (removeFromTracking) {
      this.records.delete(rec);
      if (rec.el) {
        ctx.io?.unobserve?.(rec.el);
        if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
        this.trackedElements.delete(rec.el);
        ctx.elementCache.delete(rec.el);
      }
    }
  }

  pruneDisconnected(
    ctx: RecordTeardownContext,
    pendingQueue: TranslationRecord[],
    force = false,
  ): TranslationRecord[] {
    const now = Date.now();
    const aboveThreshold =
      this.records.size >= 300 || this.trackedElements.size >= 500 || this.shadowRoots.size >= 50;
    if (!force && (!aboveThreshold || now - this._lastPruneAt < 5000)) {
      return pendingQueue;
    }
    this._lastPruneAt = now;

    for (const rec of Array.from(this.records)) {
      if (!rec.el?.isConnected) {
        clearClampTargets(rec);
        ctx.pendingResizeRecs.delete(rec);
        ctx.resizeObserver?.unobserve?.(rec.el);
        ctx.deferredIo?.unobserve?.(rec.el);
        ctx.io?.unobserve?.(rec.el);
        ctx.observedResizeTargets.delete(rec.el);
        this.records.delete(rec);
        if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
        this.trackedElements.delete(rec.el);
      }
    }
    for (const el of Array.from(this.trackedElements)) {
      if (!el?.isConnected) {
        ctx.io?.unobserve?.(el);
        this.trackedElements.delete(el);
      }
    }
    const nextQueue = force && pendingQueue.length
      ? pendingQueue.filter((rec) => rec?.el?.isConnected)
      : pendingQueue;
    if (this.shadowRoots.size) {
      for (const sr of Array.from(this.shadowRoots)) {
        if (!sr?.host?.isConnected) this.shadowRoots.delete(sr);
      }
    }
    return nextQueue;
  }

  clearAll(): void {
    this.records.clear();
    this.recordByEl.clear();
    this.trackedElements.clear();
    this.shadowRoots.clear();
  }
}
