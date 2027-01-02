/**
 * Translation Record DOM Renderer, Typography Measurer, Double-Click Editor,
 * Deferred Mount Observer, and Responsive ResizeObserver.
 * Extracted from `content/translator.js`.
 */

import type {
  ArticleContext,
  LightweightPageContext,
  OpenTranslateConfig,
  SceneName,
  SiteRule,
  TranslationArea,
  TranslationMode,
} from "../shared/types.ts";
import {
  INLINE_RUN_CLASS,
  TRANSLATED_ATTR,
  WRAPPER_CLASS,
  collectElementTextNodes,
  isInlineDisplayStyle,
  renderTranslatedIntoFragment,
  withStyleCache,
} from "./dom-walker.ts";
import type { TagMapSpec } from "./inline-serializer.ts";
import {
  type InPlaceBackup,
  applyInPlaceTextReplacement,
  collectCleanTextNodes,
  revertInPlaceTextReplacement,
} from "./inplace-mapper.ts";
import {
  type BeforeAncestorMetric,
  type UnlockAction,
  applyUnlockActions,
} from "./layout-unlocker.ts";
import { applyTermHighlightsToElement } from "./term-highlighter.ts";
import {
  type ElementCacheEntry,
  type PlainCacheEntry,
  type TranslationCache,
  normalizeCompare,
  stripTags,
} from "./translation-cache.ts";
import type { PreLikeLine } from "./text-filters.ts";

export interface SourceTypography {
  fontSize: string | null;
  differsFromContainer: boolean;
  lineHeight: string | null;
  fontWeight: string | null;
}

export interface TranslationRecord {
  el: Element;
  text: string;
  rawTextNorm: string;
  preLines: PreLikeLine[] | null;
  preserveNewlines: boolean;
  tagMap: TagMapSpec[];
  sourceTypography: SourceTypography | null | undefined;
  beforeMetrics: Map<Element, BeforeAncestorMetric>;
  targetLang: string;
  isBlock: boolean;
  isVertical: boolean;
  forcedMode: TranslationMode | null;
  scene: SceneName | string;
  cacheKey: string;
  gen: number;
  translated: string | null;
  hasError: boolean;
  wrapper: HTMLElement | null;
  inPlaceBackup: InPlaceBackup | null;
  clampTargets?: UnlockAction[] | null;
  deferred?: boolean;
  undoHighlights?: (() => void) | null;
  preFormattedAdded?: boolean;
  appliedLiveNorm?: string;
  retriedPlain?: boolean;
}

export interface ApplyRecordItem {
  rec: TranslationRecord;
  mode: TranslationMode;
}

export interface ApplyRecordsBatchOptions {
  useCachedBeforeMetrics?: boolean;
  forceMount?: boolean;
  skipLayoutReads?: boolean;
}

export interface PendingUnlockEntry {
  rec: TranslationRecord;
  mode: TranslationMode;
  beforeMetrics: Map<Element, BeforeAncestorMetric>;
  gen: number;
}

export interface ObservedResizeMeta {
  rec: TranslationRecord;
  lastWidth: number | null;
  initialized: boolean;
}

export interface RuleFilterOptions {
  excludeSelectors: string[];
  excludeSelectorsRegexes: string[] | Record<string, string | string[]>;
  stayOriginalSelectors: string[];
  extraInlineSelectors: string[];
  extraBlockSelectors: string[];
  ignoreRichSelectors: string[];
  stayOriginalTags: string[];
  removeStayOriginalTags: string[];
  skipIgnoreSelectors: string[];
  allowNotranslate: boolean;
  includeSelectors: string[];
}

export interface TranslatorHost {
  active: boolean;
  generation: number;
  config: OpenTranslateConfig | null;
  siteRule: SiteRule | null;
  deferredIo: IntersectionObserver | null;
  resizeObserver: ResizeObserver | null;
  mo: MutationObserver | null;
  bodyReplacementObserver: MutationObserver | null;
  _observedBody: Element | null;
  _lastKnownHref: string;
  _notifyUrlChange: ((ev?: { detail?: { method?: string }; type?: string }) => void) | null;
  moTimer: ReturnType<typeof setTimeout> | null;
  moFirstQueuedAt: number;
  hiddenSkippedElements: WeakSet<Element>;
  _stableDirtyTimers: Map<Element, ReturnType<typeof setTimeout>>;
  _stableDirtySnapshots: WeakMap<Element, { text: string; at: number }>;
  retranslateCounts: WeakMap<Element, { count: number; windowStart: number }>;
  shadowRoots: Set<ShadowRoot>;
  _syncHydrating: boolean;
  cache: TranslationCache;
  elementCache: WeakMap<object, ElementCacheEntry>;
  textCache: Map<string, string>;
  plainTextCache: Map<string, PlainCacheEntry>;
  recordByEl: Map<Element, TranslationRecord>;
  records: Set<TranslationRecord>;
  trackedElements: Set<Element>;
  _observedResizeTargets: WeakMap<Element, ObservedResizeMeta>;
  _pendingResizeRecs: Set<TranslationRecord>;
  _resizeRafId: number | null;
  _pendingUnlockQueue: PendingUnlockEntry[];
  _unlockMicrotaskQueued: boolean;
  pendingQueue: TranslationRecord[];
  immediateMode: boolean;
  inFlightBatches: number;
  articleContext: ArticleContext | null;
  lightweightPageContext: LightweightPageContext | null;
  activeProviderUsed: string | null;
  onLoadingChange: (loading: boolean) => void;
  rpcCall: (method: string, payload?: Record<string, unknown>) => Promise<any>;
  _effectiveMode(config: OpenTranslateConfig | null, siteRule: SiteRule | null): TranslationMode;
  _effectiveTheme(config: OpenTranslateConfig | null, siteRule: SiteRule | null): string;
  _effectiveProviderId(config: OpenTranslateConfig | null, siteRule?: SiteRule | null): string;
  _effectiveArea(config?: OpenTranslateConfig | null, siteRule?: SiteRule | null): TranslationArea;
  _applyRecordsBatch(items: ApplyRecordItem[], opts?: ApplyRecordsBatchOptions): void;
  _applyRecordMode(rec: TranslationRecord, mode: TranslationMode): void;
  _notifyStats(): void;
  _collectUnlockActions(
    mode: TranslationMode | string,
    beforeMetrics: Map<Element, BeforeAncestorMetric> | null | undefined,
    rec?: TranslationRecord | null,
  ): UnlockAction[];
  _measureAncestorsBefore(
    el: Element,
    styleCache?: WeakMap<Element, CSSStyleDeclaration> | null,
  ): Map<Element, BeforeAncestorMetric>;
  _clearClampTargets(rec: TranslationRecord): void;
  _isDeferredRenderEnabled(): boolean;
  _markPluginMutation(el: Element): void;
  _isPluginMutation(node: Node | null | undefined): boolean;
  _ruleFilterOpts(): RuleFilterOptions;
  _attachEditHandler(targetEl: HTMLElement, rec: TranslationRecord): void;
  _putTextCache(key: string, translated: string, rawTextNorm?: string | null, el?: Element | null): void;
  _getTextCache(key: string): string | null;
  _getPlainTextCacheEntry(prefix: string, rawText: string): PlainCacheEntry | null;
  _cacheKeyPrefix(): string;
  _getCombinedRuleSelector(): string;
  _hasActiveRelation(el: Element): boolean;
  _prepareRecord(
    el: Element,
    forcedMode?: TranslationMode | null,
    scene?: SceneName | string,
    seenInBatch?: Set<Element> | null,
    styleCache?: WeakMap<Element, CSSStyleDeclaration> | null,
    opts?: { skipLayoutReads?: boolean },
  ): { mode: TranslationMode; rec: TranslationRecord } | null;
  _detachStaleRecord(rec: TranslationRecord): void;
  _applyGlobalRuleAdjustments(roots?: Array<Document | Element | ShadowRoot | null | undefined>): void;
  enqueueImmediateElements(elements: Element[]): void;
  _observeElement(el: Element): void;
  _registerShadowRoot(sr: ShadowRoot): void;
  _pruneDisconnectedRecords(force?: boolean): void;
  _rescanActivePage(gen: number): Promise<void>;
  _syncHydrateCachedMutations(
    addedList: Element[],
    dirtyList: Element[],
    dirtyWalkedSet?: Set<Element> | null,
  ): void;
}

const BLOCK_DUAL_TAGS = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI", "FIGCAPTION", "DD", "DT", "DIV",
]);
const RTL_LANGS = new Set(["ar", "he", "fa", "ur"]);

export function createWrapper(targetLang: string, doc: Document = globalThis.document): HTMLElement {
  const wrapper = doc.createElement("font");
  wrapper.className = `notranslate ${WRAPPER_CLASS}`;
  wrapper.setAttribute("translate", "no");
  wrapper.setAttribute("lang", targetLang);
  if (RTL_LANGS.has(String(targetLang || "").split("-")[0].toLowerCase())) {
    wrapper.setAttribute("dir", "rtl");
  }
  return wrapper;
}

export function isBlockForDual(el: Element, text: string, siteRule: SiteRule | null = null): boolean {
  if (el.classList?.contains(INLINE_RUN_CLASS)) {
    return (
      text.length >= (siteRule?.blockMinTextCount ?? 24) &&
      Boolean(el.nextElementSibling || el.previousElementSibling)
    );
  }
  if (siteRule?.extraInlineSelectors?.some((s) => { try { return el.matches?.(s); } catch { return false; } })) return false;
  if (siteRule?.extraBlockSelectors?.some((s) => { try { return el.matches?.(s); } catch { return false; } })) return true;
  if (typeof getComputedStyle === "function") {
    try {
      const cs = getComputedStyle(el);
      if (cs) {
        if (el.tagName === "DIV" && isInlineDisplayStyle(cs)) return false;
        const d = String(cs.display || "").toLowerCase();
        // Inside horizontal flex / inline-flex / grid containers, inserting <br> + block-wrapper
        // turns the translation into a broken horizontal flex/grid item; match 1.35.4_0 by rendering inline.
        if (d === "inline-flex" || d === "grid" || d === "inline-grid") return false;
        if (d === "flex") {
          const dir = String(cs.flexDirection || "row").toLowerCase();
          if (!dir.startsWith("column")) return false;
        }
      }
    } catch {}
  }
  if (!BLOCK_DUAL_TAGS.has(el.tagName)) return false;
  if (el.tagName === "DIV" && text.length < (siteRule?.blockMinTextCount ?? 24)) return false;
  return true;
}

export function measureSourceLeafTypography(
  el: Element,
  filterOpts: Partial<RuleFilterOptions>,
  { skipLayoutReads = false }: { skipLayoutReads?: boolean } = {},
): SourceTypography | null {
  try {
    if (typeof getComputedStyle !== "function") return null;
    const nodes = collectElementTextNodes(el, {
      ...filterOpts,
      checkVisibility: el.isConnected !== false,
      skipLayoutReads,
    });
    const first = nodes.find((n) => (n.textContent || "").trim().length > 0);
    const leaf = first?.parentElement || el;
    const leafCs = getComputedStyle(leaf);
    const elCs = getComputedStyle(el);
    const leafSize = parseFloat(leafCs.fontSize);
    const elSize = parseFloat(elCs.fontSize);
    return {
      fontSize: Number.isFinite(leafSize) && leafSize > 0 ? leafCs.fontSize : null,
      differsFromContainer:
        Number.isFinite(leafSize) && Number.isFinite(elSize) && Math.abs(leafSize - elSize) >= 0.5,
      lineHeight: leafCs.lineHeight || null,
      fontWeight: leafCs.fontWeight || null,
    };
  } catch {
    return null;
  }
}

export function syncRecordStyleAttrs(
  rec: TranslationRecord | null | undefined,
  theme: string | undefined,
  mask: boolean,
  position: string | undefined,
): void {
  const targets: Element[] = [];
  if (rec?.wrapper?.isConnected) targets.push(rec.wrapper);
  if (rec?.el?.isConnected && rec.el.hasAttribute("data-bf-translation-only")) targets.push(rec.el);
  for (const t of targets) {
    t.setAttribute("data-bf-theme", theme || "default");
    t.setAttribute("data-bf-position", position || "after");
    if (mask) t.setAttribute("data-bf-mask", "1");
    else t.removeAttribute("data-bf-mask");
  }
}

export function readLiveElementText(el: Node | null | undefined): string {
  if (!el) return "";
  const parts: string[] = [];
  const walk = (n: Node | null | undefined): void => {
    if (!n) return;
    if (n.nodeType === 3) {
      parts.push(n.nodeValue || "");
      return;
    }
    if (n.nodeType !== 1) return;
    const nEl = n as Element;
    if (nEl.classList?.contains(WRAPPER_CLASS) && !nEl.classList?.contains("bf-translation-only-fallback")) {
      return;
    }
    for (const ch of nEl.childNodes || []) walk(ch);
  };
  walk(el);
  return parts.join("").replace(/\s+/g, " ").trim();
}

export function isNearViewport(el: Element | null | undefined, marginPx = 800): boolean {
  if (!el || typeof el.getBoundingClientRect !== "function" || typeof window === "undefined") return true;
  try {
    // Offscreen elements inside `content-visibility: auto` subtrees report a 0x0 rect at (0,0);
    // checkVisibility({ contentVisibilityAuto: true }) detects them reliably without false near-viewport hits.
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({ contentVisibilityAuto: true })) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    return rect.bottom >= -marginPx && rect.top <= vh + marginPx;
  } catch {
    return true;
  }
}

export function attachEditHandler(
  targetEl: HTMLElement | null | undefined,
  rec: TranslationRecord,
  {
    config,
    onCommit,
  }: { config?: OpenTranslateConfig | null; onCommit?: (rec: TranslationRecord, nextText: string) => void } = {},
): void {
  if (config?.enableEditTranslation === false || !targetEl) return;
  targetEl.addEventListener("dblclick", (ev) => {
    ev.stopPropagation();
    if (targetEl.getAttribute("data-bf-editing") === "true") return;
    targetEl.setAttribute("data-bf-editing", "true");
    try {
      targetEl.contentEditable = "plaintext-only";
    } catch {
      targetEl.contentEditable = "true";
    }
    targetEl.focus();

    const commit = (): void => {
      targetEl.removeEventListener("blur", commit);
      targetEl.removeEventListener("keydown", onKey);
      targetEl.removeAttribute("contenteditable");
      targetEl.removeAttribute("data-bf-editing");
      const nextText = (targetEl.textContent || "").trim();
      if (nextText) {
        rec.translated = nextText;
        // Plain-text manual override replaces inline placeholder structure; clear stale tagMap
        rec.tagMap = [];
        onCommit?.(rec, nextText);
      }
    };

    const onKey = (kev: KeyboardEvent): void => {
      if (kev.key === "Enter" && !kev.shiftKey) {
        kev.preventDefault();
        commit();
      } else if (kev.key === "Escape") {
        kev.preventDefault();
        targetEl.removeEventListener("blur", commit);
        targetEl.removeEventListener("keydown", onKey);
        targetEl.removeAttribute("contenteditable");
        targetEl.removeAttribute("data-bf-editing");
        targetEl.textContent = "";
        if (rec.tagMap?.length > 0 && rec.translated) {
          targetEl.appendChild(renderTranslatedIntoFragment(rec.translated, rec.tagMap));
        } else {
          targetEl.textContent = stripTags(rec.translated);
        }
      }
    };

    targetEl.addEventListener("blur", commit);
    targetEl.addEventListener("keydown", onKey);
  });
}

export function createDeferredRenderObserver(host: TranslatorHost): IntersectionObserver | null {
  if (typeof IntersectionObserver !== "function") return null;
  return new IntersectionObserver(
    (entries) => {
      if (!host.active) return;
      const ready: ApplyRecordItem[] = [];
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        host.deferredIo?.unobserve(el);
        const rec = host.recordByEl.get(el);
        if (rec && rec.translated && rec.deferred) {
          rec.deferred = false;
          ready.push({ rec, mode: rec.forcedMode || host._effectiveMode(host.config, host.siteRule) });
        }
      }
      if (ready.length) {
        host._applyRecordsBatch(ready, { forceMount: true });
        host._notifyStats();
      }
    },
    { rootMargin: "800px 0px 800px 0px", threshold: 0.01 },
  );
}

export function createResizeObserver(host: TranslatorHost): ResizeObserver | null {
  if (typeof ResizeObserver !== "function") return null;
  return new ResizeObserver((entries) => {
    if (!host.active) return;
    for (const entry of entries) {
      const meta = host._observedResizeTargets.get(entry.target);
      if (!meta?.rec || !meta.rec.translated || !meta.rec.el?.isConnected || !meta.rec.beforeMetrics?.size) {
        continue;
      }
      // Only re-evaluate unlock constraints when horizontal width actually changed (e.g. viewport resize).
      // Seed initial post-unlock width on the first callback so applying data-bf-nowrap-unlocked never triggers
      // a spurious 1-frame unlock -> relock -> unlock flash.
      const nextWidth = Math.round(
        entry.contentRect?.width ?? entry.target.getBoundingClientRect?.().width ?? (meta.lastWidth ?? 0),
      );
      if (!meta.initialized) {
        meta.initialized = true;
        meta.lastWidth = nextWidth;
        continue;
      }
      if (Math.abs(nextWidth - (meta.lastWidth ?? 0)) <= 2) continue;
      meta.lastWidth = nextWidth;
      host._pendingResizeRecs.add(meta.rec);
    }
    if (host._pendingResizeRecs.size > 0 && host._resizeRafId === null && typeof requestAnimationFrame === "function") {
      host._resizeRafId = requestAnimationFrame(() => {
        host._resizeRafId = null;
        if (!host.active) return;
        const batch = Array.from(host._pendingResizeRecs);
        host._pendingResizeRecs.clear();
        const currentMode = host._effectiveMode(host.config, host.siteRule);
        // Temporarily remove existing unlock attributes before re-measuring natural overflow
        for (const rec of batch) {
          if (!rec.el?.isConnected || !rec.translated || !rec.clampTargets?.length) continue;
          for (const old of rec.clampTargets) {
            if (old.el?.isConnected) old.el.removeAttribute(old.attr);
          }
        }
        const nextBatch: Array<{ rec: TranslationRecord; actions: UnlockAction[] }> = [];
        for (const rec of batch) {
          if (!rec.el?.isConnected || !rec.translated) continue;
          const actions = host._collectUnlockActions(rec.forcedMode || currentMode, rec.beforeMetrics, rec);
          nextBatch.push({ rec, actions });
        }
        for (const { rec, actions } of nextBatch) {
          applyUnlockActions(rec, actions);
        }
      });
    }
  });
}

export function flushPendingUnlocks(host: TranslatorHost): void {
  if (!host._pendingUnlockQueue.length) return;
  const queue = host._pendingUnlockQueue;
  host._pendingUnlockQueue = [];
  // Phase 1: Pure DOM reads (collect unlock actions before mutating any attribute)
  const unlockBatch: Array<{ rec: TranslationRecord; actions: UnlockAction[]; needsObserve: boolean }> = [];
  for (const { rec, mode, beforeMetrics, gen } of queue) {
    if ((!host.active && !host.recordByEl.has(rec?.el)) || gen !== host.generation || !rec?.el?.isConnected) continue;
    const actions = host._collectUnlockActions(mode, beforeMetrics, rec);
    if (actions.length) {
      const needsObserve = Boolean(host.resizeObserver && !host._observedResizeTargets.has(rec.el));
      unlockBatch.push({ rec, actions, needsObserve });
    }
  }
  // Phase 2: Pure DOM writes (eliminates interleaved read/write layout thrashing)
  for (const { rec, actions, needsObserve } of unlockBatch) {
    applyUnlockActions(rec, actions);
    if (needsObserve && rec.el?.isConnected) {
      host._observedResizeTargets.set(rec.el, { rec, lastWidth: null, initialized: false });
      host.resizeObserver!.observe(rec.el);
    }
  }
}

export function applyRecordsBatch(
  host: TranslatorHost,
  items: ApplyRecordItem[],
  { useCachedBeforeMetrics = true, forceMount = false, skipLayoutReads = false }: ApplyRecordsBatchOptions = {},
): void {
  if (!items?.length) return;
  const allActive = items.filter((it) => it?.rec?.el?.isConnected && it.rec.translated);
  if (!allActive.length) return;

  // Optional deferredRender for huge immediateToEnd pages: keep offscreen translations in memory
  // and mount wrappers lazily when IntersectionObserver reports them near the viewport.
  let activeItems = allActive;
  if (!forceMount && host._isDeferredRenderEnabled() && host.deferredIo) {
    const immediateItems: ApplyRecordItem[] = [];
    const deferredItems: ApplyRecordItem[] = [];
    // Pure read pass (avoid interleaved layout reads and DOM writes)
    for (const it of allActive) {
      if (isNearViewport(it.rec.el)) immediateItems.push(it);
      else deferredItems.push(it);
    }
    for (const it of immediateItems) it.rec.deferred = false;
    for (const it of deferredItems) {
      host._markPluginMutation(it.rec.el);
      if (it.rec.undoHighlights) {
        it.rec.undoHighlights();
        it.rec.undoHighlights = null;
      }
      host._clearClampTargets(it.rec);
      if (it.rec.preFormattedAdded && it.rec.el?.classList) {
        it.rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
        it.rec.preFormattedAdded = false;
      }
      if (it.rec.inPlaceBackup) {
        revertInPlaceTextReplacement(it.rec.el, it.rec.inPlaceBackup);
        it.rec.inPlaceBackup = null;
        it.rec.el.removeAttribute("data-bf-theme");
        it.rec.el.removeAttribute("data-bf-position");
        it.rec.el.removeAttribute("data-bf-mask");
      }
      if (it.rec.wrapper?.isConnected) {
        it.rec.wrapper.remove();
        it.rec.wrapper = null;
      }
      it.rec.deferred = true;
      host.deferredIo.observe(it.rec.el);
    }
    activeItems = immediateItems;
    if (!activeItems.length) return;
  }

  // Phase A: write-only cleanup of previous state/spinners
  for (const { rec } of activeItems) {
    host._markPluginMutation(rec.el);
    if (rec.undoHighlights) {
      rec.undoHighlights();
      rec.undoHighlights = null;
    }
    host._clearClampTargets(rec);
    if (rec.preFormattedAdded && rec.el?.classList) {
      rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
      rec.preFormattedAdded = false;
    }
    if (rec.inPlaceBackup) {
      revertInPlaceTextReplacement(rec.el, rec.inPlaceBackup);
      rec.inPlaceBackup = null;
      rec.el.removeAttribute("data-bf-theme");
      rec.el.removeAttribute("data-bf-position");
      rec.el.removeAttribute("data-bf-mask");
    }
    if (rec.wrapper?.isConnected) {
      host._markPluginMutation(rec.el);
      rec.wrapper.remove();
      rec.wrapper = null;
    }
  }

  // Phase B: reuse beforeMetrics captured cleanly during _prepareRecord (before spinner write)
  // to avoid forcing full-document :has() style recalcs on every arriving batch.
  // For translation-only mode, also pre-collect visible text nodes in Phase B so Phase C
  // never interleaves DOM text mutations with isElementVisible()/getComputedStyle() reads.
  const filterOpts = host._ruleFilterOpts();
  const needMeasure = activeItems.some((it) => !useCachedBeforeMetrics || !it.rec.beforeMetrics);
  const needInPlaceNodes = activeItems.some((it) => it.mode === "translation");
  const styleCache = needMeasure || needInPlaceNodes ? new WeakMap<Element, CSSStyleDeclaration>() : null;
  const collectNodesOpts = needInPlaceNodes
    ? {
        checkVisibility: true,
        excludeSelectors: filterOpts.excludeSelectors || [],
        stayOriginalSelectors: filterOpts.stayOriginalSelectors || [],
        skipLayoutReads,
      }
    : null;
  const measured = withStyleCache(() =>
    activeItems.map((it) => {
      if (it.mode !== "translation" && it.rec.sourceTypography === undefined) {
        it.rec.sourceTypography = measureSourceLeafTypography(it.rec.el, filterOpts, { skipLayoutReads });
      }
      const beforeMetrics =
        useCachedBeforeMetrics && it.rec.beforeMetrics
          ? it.rec.beforeMetrics
          : skipLayoutReads && it.mode === "translation"
            ? new Map<Element, BeforeAncestorMetric>()
            : host._measureAncestorsBefore(it.rec.el, styleCache);
      const precollectedSourceNodes =
        it.mode === "translation" && it.rec.el?.isConnected
          ? collectCleanTextNodes(it.rec.el, {
              ...collectNodesOpts,
              checkVisibility: (it.rec.el.isConnected as boolean | undefined) !== false,
            })
          : null;
      return { ...it, beforeMetrics, precollectedSourceNodes };
    }),
  );

  const highlightTerms =
    host.config?.aiRefined?.enabled &&
    host.config?.aiRefined?.showHighlights !== false &&
    host.articleContext?.terms
      ? host.articleContext.terms
      : null;
  const hasCustomFontSize =
    Boolean(host.config?.translationFontSize?.trim()) && host.config?.translationFontSize.trim() !== "inherit";
  const hasCustomLineHeight =
    Boolean(host.config?.translationLineHeight?.trim()) && host.config?.translationLineHeight.trim() !== "inherit";
  const putBefore = host.config?.translationPosition === "before";
  const theme = host._effectiveTheme(host.config, host.siteRule);
  const mask = Boolean(host.config?.translationMask);
  const position = host.config?.translationPosition || "after";

  // Phase C: write-only DOM rendering (zero style/layout reads between records)
  for (const { rec, mode, precollectedSourceNodes } of measured) {
    const translatedText = rec.translated || "";
    if (mode === "translation") {
      rec.inPlaceBackup = applyInPlaceTextReplacement(
        rec.el,
        translatedText,
        rec.preLines ? [] : rec.tagMap,
        rec.targetLang,
        document,
        precollectedSourceNodes
          ? { ...filterOpts, skipLayoutReads, precollectedSourceNodes }
          : { ...filterOpts, skipLayoutReads },
      );
      if (rec.preLines && rec.el?.classList && !rec.el.classList.contains("bf-preformatted")) {
        rec.el.classList.add("bf-preformatted");
        rec.preFormattedAdded = true;
      }
      rec.el.setAttribute(TRANSLATED_ATTR, "1");
      syncRecordStyleAttrs(rec, theme, mask, position);
      if (highlightTerms && !rec.preLines) {
        const hl = applyTermHighlightsToElement(rec.el, highlightTerms);
        rec.undoHighlights = hl.undo;
      }
      continue;
    }

    const wrapper = createWrapper(rec.targetLang);
    const inner = document.createElement("font");
    inner.className = "bf-translate-inner";
    if (rec.preLines) {
      inner.classList.add("bf-preformatted");
      inner.textContent = translatedText;
    } else {
      if (rec.preserveNewlines || translatedText.includes("\n")) {
        inner.classList.add("bf-preserve-whitespace");
      }
      if (rec.tagMap?.length > 0) {
        inner.appendChild(renderTranslatedIntoFragment(translatedText, rec.tagMap));
      } else {
        inner.textContent = stripTags(translatedText);
      }
    }

    if (highlightTerms && !rec.preLines) {
      applyTermHighlightsToElement(inner, highlightTerms);
    }
    host._attachEditHandler(inner, rec);

    if (!hasCustomFontSize && rec.sourceTypography?.differsFromContainer && rec.sourceTypography.fontSize) {
      inner.style.fontSize = rec.sourceTypography.fontSize;
      if (!hasCustomLineHeight && rec.sourceTypography.lineHeight && rec.sourceTypography.lineHeight !== "normal") {
        inner.style.lineHeight = rec.sourceTypography.lineHeight;
      }
      if (rec.sourceTypography.fontWeight) {
        inner.style.fontWeight = rec.sourceTypography.fontWeight;
      }
    }

    if (rec.isBlock || rec.preLines) {
      const blockWrap = document.createElement("font");
      blockWrap.className = rec.isVertical
        ? "bf-translate-block-wrapper bf-vertical-block-wrapper"
        : "bf-translate-block-wrapper";
      blockWrap.appendChild(inner);
      if (putBefore) {
        wrapper.appendChild(blockWrap);
        rec.el.insertBefore(wrapper, rec.el.firstChild);
      } else {
        wrapper.appendChild(document.createElement("br"));
        wrapper.appendChild(blockWrap);
        rec.el.appendChild(wrapper);
      }
    } else {
      const inlineWrap = document.createElement("font");
      inlineWrap.className = "bf-translate-inline-wrapper";
      const rawPrefix = host.siteRule?.wrapperPrefix;
      const rawSuffix = host.siteRule?.wrapperSuffix;
      const prefixText =
        rawPrefix === undefined || rawPrefix === null || rawPrefix === "smart"
          ? " "
          : String(rawPrefix);
      const suffixText =
        rawSuffix === undefined || rawSuffix === null || rawSuffix === "smart"
          ? ""
          : String(rawSuffix);
      if (putBefore) {
        if (prefixText && prefixText !== " ") inlineWrap.appendChild(document.createTextNode(prefixText));
        inlineWrap.appendChild(inner);
        inlineWrap.appendChild(document.createTextNode(suffixText || " "));
        wrapper.appendChild(inlineWrap);
        rec.el.insertBefore(wrapper, rec.el.firstChild);
      } else {
        if (prefixText) inlineWrap.appendChild(document.createTextNode(prefixText));
        inlineWrap.appendChild(inner);
        if (suffixText) inlineWrap.appendChild(document.createTextNode(suffixText));
        wrapper.appendChild(inlineWrap);
        rec.el.appendChild(wrapper);
      }
    }

    rec.wrapper = wrapper;
    rec.el.setAttribute(TRANSLATED_ATTR, "1");
    syncRecordStyleAttrs(rec, theme, mask, position);
  }

  // Phase D: coalesce clipped-ancestor overflow checks via microtask before the browser paints,
  // eliminating the 1-frame clipped -> snapped-open visual flash while still batching multi-record updates.
  const clippedItems = measured.filter((m) => m.beforeMetrics?.size > 0);
  if (clippedItems.length) {
    const gen = host.generation;
    for (const { rec, mode, beforeMetrics } of clippedItems) {
      host._pendingUnlockQueue.push({
        rec,
        mode: mode === "translation" ? "translation" : "dual",
        beforeMetrics,
        gen,
      });
    }
    if (typeof queueMicrotask === "function") {
      if (!host._unlockMicrotaskQueued) {
        host._unlockMicrotaskQueued = true;
        queueMicrotask(() => {
          host._unlockMicrotaskQueued = false;
          flushPendingUnlocks(host);
        });
      }
    } else {
      flushPendingUnlocks(host);
    }
  }

  // Record live normalized text (pure textNode read; no style/layout recalc)
  for (const { rec } of measured) {
    rec.appliedLiveNorm = normalizeCompare(readLiveElementText(rec.el));
  }
}
