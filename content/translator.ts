/**
 * Bilingual Webpage Translation Controller — Surpassing Official & Open-Source Parity:
 * - Token-level structural in-place TextNode replacement (`inplace-mapper.js`)
 * - Hierarchical Merged Site Rules (`resolveMergedSiteRule`, `selectorMatches`, `additional*`, remote rules)
 * - Open Shadow DOM recursive traversal & automatic style injection (`style-manager.js`)
 * - Smart Readability + Main-Area ("main") vs Whole-Page ("all") modes
 * - SPA `history` / `popstate` / `hashchange` URL change detection & `body` MutationObserver (`mutation-hydrator.js`)
 * - 24 visual themes, typography vars, independent blur mask, double-click edit persistence (`record-renderer.js`)
 * - Stage-1 AI Refined bounded synchronous pre-analysis + real DOM term highlighting (`term-highlighter.js`)
 * - Immediate-to-Page-End mode, `<br>` splitting, `pre`-like line translation, and live per-tab badge
 * - Abortable `translateStream` Port (`batch-dispatcher.js`, falls back to injected `rpcCall` cleanly for unit tests)
 */

import type { LanguagePairSpec } from "../shared/lang.ts";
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
  matchUrlPattern,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRule,
  resolveSceneProviderId,
} from "../shared/constants.ts";
import { debugLog } from "../shared/debug.ts";
import { detectPageLanguage } from "../shared/lang.ts";
import { maskPiiText } from "../shared/pii-guard.ts";
import { BatchDispatcher } from "./batch-dispatcher.ts";
import {
  QUEUED_ATTR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  collectTranslatableElementsAsync,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isAlreadyTargetLanguage,
  isExcludedElement,
  isPreLikeElement,
  isTranslatableText,
  resolveTranslationRoots,
  serializeInlineHtml,
  shouldPreserveElementNewlines,
  splitPreLikeText,
  unwrapInlineRuns,
  waitForRuleSelectors,
  withStyleCache,
} from "./dom-walker.ts";
import type { TagMapSpec } from "./inline-serializer.ts";
import {
  loadEditOverrideSync,
  preloadEditOverrides,
  saveEditOverride as persistEditOverride,
} from "./edit-store.ts";
import { type InPlaceBackup, revertInPlaceTextReplacement } from "./inplace-mapper.ts";
import {
  type BeforeAncestorMetric,
  clearClampTargets,
  collectUnlockActions,
  measureAncestorsBefore,
} from "./layout-unlocker.ts";
import { MO_OBSERVE_OPTS, MutationHydrator } from "./mutation-hydrator.ts";
import { extractLightweightPageContext } from "./readability.ts";
import {
  type ApplyRecordItem,
  type ApplyRecordsBatchOptions,
  type ObservedResizeMeta,
  type PendingUnlockEntry,
  type RuleFilterOptions,
  type SourceTypography,
  type TranslationRecord,
  type TranslatorHost,
  applyRecordsBatch,
  attachEditHandler,
  createDeferredRenderObserver,
  createResizeObserver,
  createWrapper,
  flushPendingUnlocks,
  isBlockForDual,
  isNearViewport,
  measureSourceLeafTypography,
  readLiveElementText,
  syncRecordStyleAttrs,
} from "./record-renderer.ts";
import { StyleManager } from "./style-manager.ts";
import { applyTermHighlightsToElement } from "./term-highlighter.ts";
import type { PreLikeLine } from "./text-filters.ts";
import {
  type ElementCacheEntry,
  type PlainCacheEntry,
  TranslationCache,
  normalizeCompare,
  normalizePlainLookup,
  stripTags,
} from "./translation-cache.ts";

export { applyTermHighlightsToElement };

export interface TranslatorStats {
  active: boolean;
  translatedCount: number;
  errorCount: number;
  deferredPending: number;
  providerId: string;
  siteRuleId: string;
  styleInjectionMode: string;
  lastWalkMs: number;
  lastWalkCount: number;
  skippedByPattern: number;
  articleContext: ArticleContext | null;
}

export interface PageTranslatorCallbacks {
  onLoadingChange?: (loading: boolean) => void;
  onStatsChange?: (stats: TranslatorStats) => void;
  onUrlChange?: (url: string, reason: string) => void;
  onContextReady?: (ctx: ArticleContext) => void;
}

export type RpcCallFn = (method: string, payload?: Record<string, unknown>) => Promise<any>;

export function saveEditOverride(sourceText: string, targetLang: string, editedText: unknown): void {
  persistEditOverride(sourceText, targetLang, editedText);
}

export function loadEditOverride(sourceText: string, targetLang: string): string | null {
  return loadEditOverrideSync(sourceText, targetLang);
}

export class PageTranslator implements TranslatorHost {
  rpcCall: RpcCallFn;
  onLoadingChange: (loading: boolean) => void;
  onStatsChange: (stats: TranslatorStats) => void;
  onUrlChange: (url: string, reason: string) => void;
  onContextReady: (ctx: ArticleContext) => void;
  active: boolean;
  config: OpenTranslateConfig | null;
  siteRule: SiteRule | null;
  remoteRules: SiteRule[];
  generatedRules: SiteRule[];
  io: IntersectionObserver | null;
  deferredIo: IntersectionObserver | null;
  mo: MutationObserver | null;
  bodyReplacementObserver: MutationObserver | null;
  _observedBody: Element | null;
  _lastKnownHref: string;
  _notifyUrlChange: ((ev?: { detail?: { method?: string }; type?: string }) => void) | null;
  hiddenSkippedElements: WeakSet<Element>;
  _stableDirtyTimers: Map<Element, ReturnType<typeof setTimeout>>;
  _stableDirtySnapshots: WeakMap<Element, { text: string; at: number }>;
  resizeObserver: ResizeObserver | null;
  _observedResizeTargets: WeakMap<Element, ObservedResizeMeta>;
  _pendingResizeRecs: Set<TranslationRecord>;
  _resizeRafId: number | null;
  _cvListener: ((ev: Event & { skipped?: boolean }) => void) | null;
  styleManager: StyleManager;
  cache: TranslationCache;
  dispatcher: BatchDispatcher;
  hydrator: MutationHydrator;
  lastWalkMs: number;
  lastWalkCount: number;
  skippedByPattern: number;
  urlUnsub: (() => void) | null;
  pendingQueue: TranslationRecord[];
  flushTimer: ReturnType<typeof setTimeout> | null;
  moTimer: ReturnType<typeof setTimeout> | null;
  moFirstQueuedAt: number;
  spaRescanTimer: ReturnType<typeof setTimeout> | null;
  _cancelWaitForSelectors: (() => void) | null;
  activePorts: Map<chrome.runtime.Port, (bfcache?: boolean) => void>;
  trackedElements: Set<Element>;
  records: Set<TranslationRecord>;
  recordByEl: Map<Element, TranslationRecord>;
  shadowRoots: Set<ShadowRoot>;
  elementCache: WeakMap<object, ElementCacheEntry>;
  textCache: Map<string, string>;
  plainTextCache: Map<string, PlainCacheEntry>;
  _cachedRuleSelectorRef: SiteRule | null;
  _cachedCombinedRuleSelector: string;
  _cachedNoTranslateRuleRef: SiteRule | null;
  _cachedNoTranslateRegexes: RegExp[];
  _syncHydrating: boolean;
  pluginMutatedNodes: WeakMap<object, number>;
  retranslateCounts: WeakMap<Element, { count: number; windowStart: number }>;
  _pendingUnlockQueue: PendingUnlockEntry[];
  _unlockMicrotaskQueued: boolean;
  _lastPruneAt: number;
  generation: number;
  inFlightBatches: number;
  originalTitle: string | null;
  translatedTitle: string | null;
  articleContext: ArticleContext | null;
  lightweightPageContext: LightweightPageContext | null;
  activeProviderUsed: string | null;
  immediateMode: boolean;
  runtimeAreaOverride: TranslationArea | null;

  constructor(
    rpcCall: RpcCallFn,
    { onLoadingChange, onStatsChange, onUrlChange, onContextReady }: PageTranslatorCallbacks = {},
  ) {
    this.rpcCall = rpcCall;
    this.onLoadingChange = onLoadingChange || (() => {});
    this.onStatsChange = onStatsChange || (() => {});
    this.onUrlChange = onUrlChange || (() => {});
    this.onContextReady = onContextReady || (() => {});
    this.active = false;
    this.config = null;
    this.siteRule = null;
    this.remoteRules = [];
    this.generatedRules = [];
    this.io = null;
    this.deferredIo = null;
    this.mo = null;
    this.bodyReplacementObserver = null;
    this._observedBody = null;
    this._lastKnownHref = typeof location !== "undefined" ? location.href : "";
    this._notifyUrlChange = null;
    this.hiddenSkippedElements = new WeakSet();
    this._stableDirtyTimers = new Map();
    this._stableDirtySnapshots = new WeakMap();
    this.resizeObserver = null;
    this._observedResizeTargets = new WeakMap();
    this._pendingResizeRecs = new Set();
    this._resizeRafId = null;
    this._cvListener = null;
    this.styleManager = new StyleManager({
      markPluginMutation: (el) => this._markPluginMutation(el),
    });
    this.cache = new TranslationCache();
    this.dispatcher = new BatchDispatcher();
    this.hydrator = new MutationHydrator();
    this.lastWalkMs = 0;
    this.lastWalkCount = 0;
    this.skippedByPattern = 0;
    this.urlUnsub = null;
    this.pendingQueue = [];
    this.flushTimer = null;
    this.moTimer = null;
    this.moFirstQueuedAt = 0;
    this.spaRescanTimer = null;
    this._cancelWaitForSelectors = null;
    this.activePorts = this.dispatcher.activePorts;
    this.trackedElements = new Set();
    this.records = new Set();
    this.recordByEl = new Map();
    this.shadowRoots = new Set();
    this.elementCache = this.cache.elementCache;
    this.textCache = this.cache.textCache;
    this.plainTextCache = this.cache.plainTextCache;
    this._cachedRuleSelectorRef = null;
    this._cachedCombinedRuleSelector = "";
    this._cachedNoTranslateRuleRef = null;
    this._cachedNoTranslateRegexes = [];
    this._syncHydrating = false;
    this.pluginMutatedNodes = new WeakMap();
    this.retranslateCounts = new WeakMap();
    this._pendingUnlockQueue = [];
    this._unlockMicrotaskQueued = false;
    this._lastPruneAt = 0;
    this.generation = 0;
    this.inFlightBatches = 0;
    this.originalTitle = null;
    this.translatedTitle = null;
    this.articleContext = null;
    this.lightweightPageContext = null;
    this.activeProviderUsed = null;
    this.immediateMode = false;
    this.runtimeAreaOverride = null;
  }

  get styleInjectionMode(): string {
    return this.styleManager.styleInjectionMode;
  }

  get stylesInjected(): boolean {
    return this.styleManager.stylesInjected;
  }

  setRemoteRules(rules: SiteRule[] = []): void {
    this.remoteRules = Array.isArray(rules) ? rules : [];
  }

  setGeneratedRules(rules: SiteRule[] = []): void {
    this.generatedRules = Array.isArray(rules) ? rules : [];
  }

  /**
   * Extract a clean, PII-aware article body excerpt for SidePanel AI Chat grounded context.
   */
  getPageTextSnapshot(maxChars = 3000): string {
    const area = this._effectiveArea(this.config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    const chunks: string[] = [];
    let total = 0;
    const cap = Math.max(400, Math.min(8000, Number(maxChars) || 3000));
    const pushText = (raw: string | null | undefined): void => {
      const clean = String(raw || "").replace(/\s+/g, " ").trim();
      if (clean.length < 12) return;
      chunks.push(clean);
      total += clean.length + 2;
    };
    for (const root of roots) {
      if (!root) continue;
      const blocks = root.querySelectorAll?.("h1, h2, h3, p, li, blockquote, pre") || [];
      for (const b of blocks) {
        if (b.closest?.(`.${WRAPPER_CLASS}`)) continue;
        pushText((b as HTMLElement).innerText ?? b.textContent);
        if (total >= cap) break;
      }
      if (total >= cap) break;
    }
    if (!chunks.length && document.body) {
      pushText(document.body.innerText ?? document.body.textContent);
    }
    let snapshot = chunks.join("\n\n").slice(0, cap);
    if (this.config?.enablePiiMasking && snapshot) {
      snapshot = maskPiiText(snapshot).maskedText;
    }
    return snapshot;
  }

  getStats(): TranslatorStats {
    let translatedCount = 0;
    let errorCount = 0;
    let deferredPending = 0;
    for (const rec of this.records) {
      if (rec.translated) {
        translatedCount += 1;
        if (rec.deferred) deferredPending += 1;
      } else if (rec.hasError) errorCount += 1;
    }
    return {
      active: this.active,
      translatedCount,
      errorCount,
      deferredPending,
      providerId: this.activeProviderUsed || (this.config ? this._effectiveProviderId(this.config) : ""),
      siteRuleId: this.siteRule?.id || "general",
      styleInjectionMode: this.styleInjectionMode,
      lastWalkMs: this.lastWalkMs,
      lastWalkCount: this.lastWalkCount,
      skippedByPattern: this.skippedByPattern,
      articleContext: this.articleContext,
    };
  }

  _notifyStats(): void {
    const stats = this.getStats();
    this.onStatsChange(stats);
    if (window === window.top) {
      const badgeStatus =
        !this.active
          ? "idle"
          : this.inFlightBatches > 0
            ? "translating"
            : stats.errorCount > 0 && stats.translatedCount === 0
              ? "error"
              : "done";
      this.rpcCall("setBadge", {
        status: badgeStatus,
        count: stats.translatedCount,
        errors: stats.errorCount,
      }).catch(() => {});
    }
  }

  ensureStyles(targetRoot: ShadowRoot | null = null): void {
    this.styleManager.ensureStyles(targetRoot, () => this.active || this.records.size > 0);
  }

  async ensureStylesAsync(
    targetRoot: ShadowRoot | null = null,
    isStillActive: () => boolean = () => true,
  ): Promise<"adopted" | "link" | "aborted"> {
    return this.styleManager.ensureStylesAsync(targetRoot, isStillActive);
  }

  _injectSiteCss(): void {
    this.styleManager.injectSiteAndCustomCss(this.siteRule, this.config, this.shadowRoots);
  }

  _syncRecordStyleAttrs(
    rec: TranslationRecord | null | undefined,
    theme: string | undefined,
    mask: boolean,
    position: string | undefined,
  ): void {
    syncRecordStyleAttrs(rec, theme, mask, position);
  }

  _syncAllRecordStyleAttrs(): void {
    const theme = this._effectiveTheme(this.config, this.siteRule);
    const mask = Boolean(this.config?.translationMask);
    const position = this.config?.translationPosition || "after";
    for (const rec of this.records) {
      syncRecordStyleAttrs(rec, theme, mask, position);
    }
  }

  _resolveRule(config: OpenTranslateConfig | null): SiteRule {
    return resolveMergedSiteRule(location.href, {
      generatedRules: this.generatedRules,
      customRules: config?.customSiteRules || [],
      remoteRules: this.remoteRules,
      doc: typeof document !== "undefined" ? document : null,
    });
  }

  _effectiveMode(config: OpenTranslateConfig | null, siteRule: SiteRule | null): TranslationMode {
    if (matchUrlPattern(location.href, config?.translationOnlyDomains as readonly string[] | undefined)) return "translation";
    if (matchUrlPattern(location.href, config?.dualModeDomains as readonly string[] | undefined)) return "dual";

    const urlPatterns = (config?.translationModeUrlPattern || {}) as Record<string, string>;
    for (const [pat, mode] of Object.entries(urlPatterns)) {
      if ((mode === "dual" || mode === "translation") && matchUrlPattern(location.href, [pat])) {
        return mode;
      }
    }

    const langPatterns = (config?.translationModeLanguagePattern || {}) as Record<string, string>;
    if (Object.keys(langPatterns).length > 0 && typeof document !== "undefined") {
      const pageLang = detectPageLanguage(document);
      if (langPatterns[pageLang] === "dual" || langPatterns[pageLang] === "translation") {
        return langPatterns[pageLang] as TranslationMode;
      }
    }

    if (siteRule?.translationMode === "dual" || siteRule?.translationMode === "translation") {
      return siteRule.translationMode;
    }
    return config?.translationMode || "dual";
  }

  _effectiveTheme(config: OpenTranslateConfig | null, siteRule: SiteRule | null): string {
    const themePatterns = (config?.translationThemePatterns || {}) as Record<string, string>;
    for (const [pat, theme] of Object.entries(themePatterns)) {
      if (theme && matchUrlPattern(location.href, [pat])) return theme;
    }
    if (siteRule?.theme) return siteRule.theme;
    return config?.theme || "default";
  }

  _effectiveProviderId(config: OpenTranslateConfig | null, siteRule: SiteRule | null = this.siteRule): string {
    if (siteRule?.service && config?.providers?.[siteRule.service]) {
      return siteRule.service;
    }
    return resolveSceneProviderId(config, "webpage");
  }

  _effectiveArea(config: OpenTranslateConfig | null = this.config, siteRule: SiteRule | null = this.siteRule): TranslationArea {
    return resolveEffectiveTranslationArea(
      typeof location !== "undefined" ? location.href : "",
      config,
      siteRule,
      this.runtimeAreaOverride,
    );
  }

  applyDocumentState(config: OpenTranslateConfig, { resolvedRule = null }: { resolvedRule?: SiteRule | null } = {}): void {
    const prev = this.config;
    const prevSiteRule = this.siteRule;
    const prevMode = prev ? this._effectiveMode(prev, prevSiteRule) : null;
    const prevProvider = prev ? this._effectiveProviderId(prev, prevSiteRule) : null;
    const prevArea = prev ? this._effectiveArea(prev, prevSiteRule) : null;

    const areaConfigChanged =
      prev &&
      (prev.translationArea !== config.translationArea ||
        JSON.stringify(prev.wholePageDomains || []) !== JSON.stringify(config.wholePageDomains || []) ||
        JSON.stringify(prev.mainAreaDomains || []) !== JSON.stringify(config.mainAreaDomains || []));
    if (areaConfigChanged) {
      this.runtimeAreaOverride = null;
    }

    this.config = config;
    this.siteRule = resolvedRule || this._resolveRule(config);

    const nextMode = this._effectiveMode(config, this.siteRule);
    const nextTheme = this._effectiveTheme(config, this.siteRule);
    const nextProvider = this._effectiveProviderId(config, this.siteRule);
    const nextArea = this._effectiveArea(config, this.siteRule);

    const rootEl = document.documentElement;
    rootEl.setAttribute("data-bf-theme", nextTheme);
    rootEl.setAttribute("data-bf-position", config.translationPosition || "after");
    this.styleManager.applyDocumentPolarity(document);

    if (config.translationMask) rootEl.setAttribute("data-bf-mask", "1");
    else rootEl.removeAttribute("data-bf-mask");

    const spacing = Number.isFinite(Number(config.translationSpacing)) ? Number(config.translationSpacing) : 8;
    rootEl.style.setProperty("--bf-translation-spacing", `${spacing}px`);
    if (config.translationFont && config.translationFont !== "inherit") {
      rootEl.setAttribute("data-bf-custom-font", "1");
      rootEl.style.setProperty("--bf-target-font", config.translationFont);
    } else {
      rootEl.removeAttribute("data-bf-custom-font");
      rootEl.style.removeProperty("--bf-target-font");
    }
    if (config.translationFontSize && config.translationFontSize !== "inherit") {
      rootEl.setAttribute("data-bf-custom-font-size", "1");
      rootEl.style.setProperty("--bf-target-font-size", config.translationFontSize);
    } else {
      rootEl.removeAttribute("data-bf-custom-font-size");
      rootEl.style.removeProperty("--bf-target-font-size");
    }
    if (config.translationLineHeight && config.translationLineHeight !== "inherit") {
      rootEl.setAttribute("data-bf-custom-line-height", "1");
      rootEl.style.setProperty("--bf-target-line-height", config.translationLineHeight);
    } else {
      rootEl.removeAttribute("data-bf-custom-line-height");
      rootEl.style.removeProperty("--bf-target-line-height");
    }
    if (config.translationColor && config.translationColor.trim()) {
      rootEl.setAttribute("data-bf-custom-color", "1");
      rootEl.style.setProperty("--bf-target-color", config.translationColor.trim());
    } else {
      rootEl.removeAttribute("data-bf-custom-color");
      rootEl.style.removeProperty("--bf-target-color");
    }

    if (this.active) {
      const needsRetranslate =
        prev &&
        (prevArea !== nextArea ||
          prev.targetLanguage !== config.targetLanguage ||
          prev.sourceLanguage !== config.sourceLanguage ||
          prevProvider !== nextProvider ||
          prev.activeExpertId !== config.activeExpertId ||
          Boolean(prev.aiRefined?.enabled) !== Boolean(config.aiRefined?.enabled) ||
          prev.enableRichInlineTags !== config.enableRichInlineTags ||
          prev.enablePreLineTranslation !== config.enablePreLineTranslation);

      if (needsRetranslate) {
        this.restore();
        this.start(config);
        return;
      }

      rootEl.setAttribute("data-bf-state", nextMode);
      this._injectSiteCss();
      this._syncAllRecordStyleAttrs();
      if (
        prev &&
        (prevMode !== nextMode || prev.translationPosition !== config.translationPosition)
      ) {
        this._syncAllRecordsToMode(nextMode);
      }
      this._applyTitleDisplay();
    } else {
      rootEl.removeAttribute("data-bf-state");
    }
  }

  installUrlListener(): void {
    this._installSpaUrlListener();
  }

  _installSpaUrlListener(): void {
    if (this.urlUnsub || typeof window === "undefined") return;
    this._lastKnownHref = location.href;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pendingHref = "";

    const handleHrefTransition = (reason = "navigation"): void => {
      timer = null;
      pendingHref = "";
      const nextHref = location.href;
      if (nextHref === this._lastKnownHref) return;
      const prevHref = this._lastKnownHref;
      this._lastKnownHref = nextHref;
      this.runtimeAreaOverride = null;
      this.onUrlChange(nextHref, reason);
      if (!this.active) return;

      // Hash-only navigation (#anchor): never tear down or restart active translations.
      if (prevHref.split("#")[0] === nextHref.split("#")[0]) return;

      const cfg = this.config;
      if (!cfg) return;

      // Navigated onto a user-blocked URL: cleanly restore and stay off.
      if (matchUrlPattern(nextHref, cfg.userBlockUrls as readonly string[] | undefined)) {
        this.restore();
        return;
      }

      const prevRule = this.siteRule;
      const prevArea = this._effectiveArea(cfg, prevRule);
      const prevMode = this._effectiveMode(cfg, prevRule);
      const prevTheme = this._effectiveTheme(cfg, prevRule);

      const nextRule = this._resolveRule(cfg);
      const nextArea = this._effectiveArea(cfg, nextRule);
      const nextMode = this._effectiveMode(cfg, nextRule);
      const nextTheme = this._effectiveTheme(cfg, nextRule);

      if (nextRule?.id !== prevRule?.id || nextArea !== prevArea) {
        this.restore();
        this.start(cfg);
        this._scheduleSpaRescan();
        return;
      }

      this.siteRule = nextRule;
      this.articleContext = null;
      this._pruneDisconnectedRecords(true);

      if (nextMode !== prevMode) this.setMode(nextMode);
      if (nextTheme !== prevTheme) this.setTheme(nextTheme);
      this._injectSiteCss();
      this._notifyStats();

      if (this.siteRule?.isTranslateTitle !== false) {
        const curTitle = document.title || "";
        const isOurTitle =
          this.translatedTitle &&
          (curTitle === this.translatedTitle ||
            curTitle === `${this.translatedTitle} | ${this.originalTitle}`);
        if (!isOurTitle) {
          this.originalTitle = null;
          this.translatedTitle = null;
          this._translatePageTitle(this.generation);
        }
      }

      this._rescanActivePage(this.generation);
      this._scheduleSpaRescan();
    };

    const notifyIfChanged = (ev?: { detail?: { method?: string }; type?: string } | Event): void => {
      const curHref = location.href;
      if (curHref === this._lastKnownHref) return;
      if (timer && pendingHref === curHref) return;
      const reason = (ev as { detail?: { method?: string }; type?: string } | undefined)?.detail?.method || ev?.type || "navigation";
      clearTimeout(timer ?? undefined);
      pendingHref = curHref;
      const delay = reason === "popstate" || reason === "navigatesuccess" ? 40 : 80;
      timer = setTimeout(() => handleHrefTransition(reason), delay);
    };
    this._notifyUrlChange = notifyIfChanged;

    const win = window as Window & {
      __bfHistoryPatched?: boolean;
      navigation?: {
        addEventListener: (type: string, listener: (ev: Event & { navigationType?: string }) => void) => void;
        removeEventListener: (type: string, listener: (ev: Event & { navigationType?: string }) => void) => void;
      };
    };
    if (!win.__bfHistoryPatched) {
      win.__bfHistoryPatched = true;
      for (const method of ["pushState", "replaceState"] as const) {
        const orig = history[method];
        history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
          const ret = orig.apply(this, args);
          window.dispatchEvent(new CustomEvent("bf:urlchange", { detail: { method } }));
          return ret;
        };
      }
    }

    let pendingNavType: string | null = null;
    const onNavigate = (ev: Event & { navigationType?: string }): void => {
      pendingNavType = ev?.navigationType === "replace" ? "replaceState" : ev?.navigationType || null;
    };
    const onNavigateSuccess = (): void => {
      const reason = pendingNavType || "navigatesuccess";
      pendingNavType = null;
      notifyIfChanged({ type: reason });
    };

    const onPageHide = (ev: PageTransitionEvent): void => {
      if (!this.active || !ev?.persisted) return;
      // Pause in-flight streaming ports cleanly before entering BFCache (no red retry errors)
      this.dispatcher.abortAll({ bfcache: true });
      this.pendingQueue = [];
      clearTimeout(this.flushTimer ?? undefined);
      this.flushTimer = null;
    };
    const onPageShow = (ev: PageTransitionEvent): void => {
      if (!this.active || !ev?.persisted) return;
      // Restored from BFCache: refresh tab badge and resume any elements paused on pagehide
      this._notifyStats();
      this._rescanActivePage(this.generation);
    };

    window.addEventListener("bf:urlchange", notifyIfChanged as EventListener);
    window.addEventListener("popstate", notifyIfChanged);
    window.addEventListener("hashchange", notifyIfChanged);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    const navApi = typeof win.navigation?.addEventListener === "function" ? win.navigation : null;
    navApi?.addEventListener("navigate", onNavigate);
    navApi?.addEventListener("navigatesuccess", onNavigateSuccess);
    this.urlUnsub = () => {
      clearTimeout(timer ?? undefined);
      clearTimeout(this.spaRescanTimer ?? undefined);
      this._notifyUrlChange = null;
      window.removeEventListener("bf:urlchange", notifyIfChanged as EventListener);
      window.removeEventListener("popstate", notifyIfChanged);
      window.removeEventListener("hashchange", notifyIfChanged);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      navApi?.removeEventListener("navigate", onNavigate);
      navApi?.removeEventListener("navigatesuccess", onNavigateSuccess);
    };
  }

  _scheduleSpaRescan(): void {
    clearTimeout(this.spaRescanTimer ?? undefined);
    const gen = this.generation;
    const delay = Math.max(400, Math.min(2500, Number(this.siteRule?.urlChangeDelay) || 1000));
    this.spaRescanTimer = setTimeout(() => {
      this.spaRescanTimer = null;
      this._rescanActivePage(gen);
    }, delay);
  }

  async _rescanActivePage(gen: number): Promise<void> {
    if (!this.active || gen !== this.generation || !this.config) return;
    this.siteRule = this._resolveRule(this.config);
    this._injectSiteCss();
    if (
      this.siteRule?.isTranslateTitle !== false &&
      !this.translatedTitle &&
      document.title &&
      document.title !== this.originalTitle
    ) {
      this.originalTitle = null;
      this._translatePageTitle(gen);
    }

    const area = this._effectiveArea(this.config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    this._applyGlobalRuleAdjustments([document, ...this.shadowRoots]);
    const configuredPairs = (this.config.translationLanguagePairs || []) as readonly LanguagePairSpec[];
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(
        root,
        this.siteRule,
        this.config.targetLanguage,
        {
          translationArea: area,
          onShadowRoot: (sr) => this._registerShadowRoot(sr),
          onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
          configuredPairs,
          enablePreLineTranslation: this.config.enablePreLineTranslation !== false,
          lineBreakMaxTextCount: this.config.lineBreakMaxTextCount || 0,
          checkContentVisibilityAuto: !this.immediateMode,
          strictSelectors: area === "main" && Boolean(this.siteRule?.selectors?.length),
        },
      );
      if (!this.active || gen !== this.generation) return;
      if (this.immediateMode) this.enqueueImmediateElements(elements);
      else for (const el of elements) this._observeElement(el);
    }
  }

  async start(
    config: OpenTranslateConfig,
    { immediateToEnd = false, articleContext = null }: { immediateToEnd?: boolean; articleContext?: ArticleContext | null } = {},
  ): Promise<void> {
    if (this.active) this.restore();
    this.generation += 1;
    const gen = this.generation;
    this.config = config;
    this.siteRule = this._resolveRule(config);
    this.immediateMode = Boolean(immediateToEnd || config.translateToPageEndImmediately);
    this.articleContext = articleContext || null;
    this.activeProviderUsed = this._effectiveProviderId(config, this.siteRule);
    this.skippedByPattern = 0;
    this.active = true;
    debugLog(Boolean(config?.debug), "translator", "start", {
      url: location.href,
      siteRule: this.siteRule?.id,
      immediateMode: this.immediateMode,
    });
    await Promise.all([
      this.ensureStylesAsync(null, () => this.active && gen === this.generation),
      preloadEditOverrides(),
    ]);
    if (!this.active || gen !== this.generation) {
      if (gen === this.generation) this.active = false;
      return;
    }
    this._installSpaUrlListener();

    this.applyDocumentState(this.config, { resolvedRule: this.siteRule });
    this._notifyStats();

    if (this.siteRule?.isTranslateTitle !== false) {
      this._translatePageTitle(gen);
    }

    if (this.siteRule?.waitForSelectors?.length) {
      await waitForRuleSelectors(this.siteRule.waitForSelectors, {
        root: document,
        timeoutMs: this.siteRule.waitForSelectorsTimeout || 2500,
        isAborted: () => !this.active || gen !== this.generation,
        onCancel: (fn) => {
          this._cancelWaitForSelectors = fn;
        },
      });
      this._cancelWaitForSelectors = null;
      if (gen !== this.generation || !this.active) return;
    }

    this._setupIntersectionObserver();
    this._setupDeferredRenderObserver();
    this._setupResizeObserver();
    this._setupContentVisibilityListener();

    const activeCfg = this.config;
    const area = this._effectiveArea(activeCfg, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    this.lightweightPageContext =
      activeCfg.enableLightweightPageContext !== false
        ? extractLightweightPageContext(document, roots)
        : null;
    this._applyGlobalRuleAdjustments([document, ...this.shadowRoots]);
    this._setupMutationObserver();

    const walkStart = typeof performance !== "undefined" ? performance.now() : Date.now();
    const allCollected = [];
    let skippedTotal = 0;
    const configuredPairs = (activeCfg.translationLanguagePairs || []) as readonly LanguagePairSpec[];
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(root, this.siteRule, activeCfg.targetLanguage, {
        translationArea: area,
        onShadowRoot: (sr) => this._registerShadowRoot(sr),
        onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
        onStats: (st) => {
          if (st?.skippedByPattern) skippedTotal += st.skippedByPattern;
        },
        configuredPairs,
        enablePreLineTranslation: activeCfg.enablePreLineTranslation !== false,
        lineBreakMaxTextCount: activeCfg.lineBreakMaxTextCount || 0,
        checkContentVisibilityAuto: !this.immediateMode,
      });
      if (gen !== this.generation || !this.active) return;
      for (const item of elements) allCollected.push(item);
    }
    this.lastWalkMs = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - walkStart);
    this.lastWalkCount = allCollected.length;
    this.skippedByPattern = skippedTotal;

    // AI Refined Stage 1: Wait up to 2.5s before sending first batch so opening viewport gets extracted terms
    if (
      !this.articleContext &&
      window === window.top &&
      activeCfg.aiRefined?.enabled &&
      activeCfg.aiRefined?.enableArticleTerminology !== false &&
      allCollected.length >= 2
    ) {
      const excerpts = allCollected
        .slice(0, 6)
        .map((el) => (el.textContent || "").trim())
        .filter((s) => s.length >= 20);
      if (excerpts.length) {
        const ctx = (await Promise.race([
          this.rpcCall("analyzeArticleContext", {
            title: document.title || "",
            excerpts,
            to: activeCfg.targetLanguage,
            pageUrl: location.href,
          }).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2500)),
        ])) as ArticleContext | null;
        if (gen !== this.generation || !this.active) return;
        if (ctx) {
          this.articleContext = ctx;
          this._notifyStats();
          this.onContextReady(ctx);
        }
      }
    }

    if (this.immediateMode) {
      this.enqueueImmediateElements(allCollected);
    } else {
      for (const el of allCollected) {
        this._observeElement(el);
      }
    }

    if (this.siteRule?.observeUrlChange) {
      this._scheduleSpaRescan();
    }
  }

  enqueueImmediateElements(elements: Element[]): void {
    if (!this.active) return;
    this.immediateMode = true;
    const eligible: Element[] = [];
    for (const el of elements) {
      if (!el?.isConnected || this._hasActiveRelation(el)) continue;
      el.removeAttribute(QUEUED_ATTR);
      this.io?.unobserve(el);
      eligible.push(el);
    }
    this._enqueueElementsBatch(eligible, { immediate: true });
  }

  async translateToPageEndNow(config?: OpenTranslateConfig): Promise<void> {
    if (!this.active) {
      await this.start(config as OpenTranslateConfig, { immediateToEnd: true });
      return;
    }
    const gen = this.generation;
    this.immediateMode = true;
    const cfg = config || this.config!;
    const area = this._effectiveArea(cfg, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    const remaining: Element[] = [];
    const configuredPairs = (cfg.translationLanguagePairs || []) as readonly LanguagePairSpec[];
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(
        root,
        this.siteRule,
        cfg.targetLanguage,
        {
          translationArea: area,
          onShadowRoot: (sr) => this._registerShadowRoot(sr),
          configuredPairs,
          enablePreLineTranslation: cfg.enablePreLineTranslation !== false,
          lineBreakMaxTextCount: cfg.lineBreakMaxTextCount || 0,
        },
      );
      if (!this.active || gen !== this.generation) return;
      for (const item of elements) remaining.push(item);
    }
    if (!this.active || gen !== this.generation) return;
    for (const el of this.trackedElements) {
      if (el.isConnected && !el.hasAttribute(WALKED_ATTR)) remaining.push(el);
    }
    this.enqueueImmediateElements(remaining);
  }

  restore(): void {
    this.generation += 1;
    this.active = false;
    this.immediateMode = false;
    this.inFlightBatches = 0;
    this.onLoadingChange(false);
    clearTimeout(this.flushTimer ?? undefined);
    this.flushTimer = null;
    clearTimeout(this.moTimer ?? undefined);
    this.moTimer = null;
    this.moFirstQueuedAt = 0;
    for (const timerId of this._stableDirtyTimers.values()) clearTimeout(timerId);
    this._stableDirtyTimers.clear();
    this._stableDirtySnapshots = new WeakMap();
    clearTimeout(this.spaRescanTimer ?? undefined);
    this.spaRescanTimer = null;
    if (this._cancelWaitForSelectors) {
      this._cancelWaitForSelectors();
      this._cancelWaitForSelectors = null;
    }
    this._pendingUnlockQueue = [];
    this._unlockMicrotaskQueued = false;
    this.pendingQueue = [];
    this.dispatcher.abortAll();
    this.rpcCall("cancelTranslation", {}).catch(() => {});

    if (this._resizeRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this._resizeRafId);
      this._resizeRafId = null;
    }
    this._pendingResizeRecs.clear();
    if (this._cvListener) {
      document.removeEventListener("contentvisibilityautostatechange", this._cvListener, { capture: true });
      this._cvListener = null;
    }
    this.io?.disconnect();
    this.deferredIo?.disconnect();
    this.mo?.disconnect();
    this.bodyReplacementObserver?.disconnect();
    this.resizeObserver?.disconnect();
    this.io = null;
    this.deferredIo = null;
    this.mo = null;
    this.bodyReplacementObserver = null;
    this._observedBody = null;
    this.hiddenSkippedElements = new WeakSet();
    this.resizeObserver = null;
    this._observedResizeTargets = new WeakMap();

    for (const rec of this.records) {
      try {
        this._revertRecord(rec);
      } catch {}
    }
    this.records.clear();
    this.recordByEl.clear();

    const cleanRoot = (r: Document | ShadowRoot): void => {
      if (!r?.querySelectorAll) return;
      r.querySelectorAll(`.${WRAPPER_CLASS}`).forEach((w) => w.remove());
      unwrapInlineRuns(r);
      r.querySelectorAll(`[${WALKED_ATTR}], [${QUEUED_ATTR}], [${TRANSLATED_ATTR}], [data-bf-translation-only], [data-bf-editing], [data-bf-clamp-unlocked], [data-bf-height-unlocked], [data-bf-nowrap-unlocked], [data-bf-theme], [data-bf-position], [data-bf-mask]`).forEach((el) => {
        el.removeAttribute(WALKED_ATTR);
        el.removeAttribute(QUEUED_ATTR);
        el.removeAttribute(TRANSLATED_ATTR);
        el.removeAttribute("data-bf-translation-only");
        el.removeAttribute("data-bf-editing");
        el.removeAttribute("data-bf-clamp-unlocked");
        el.removeAttribute("data-bf-height-unlocked");
        el.removeAttribute("data-bf-nowrap-unlocked");
        el.removeAttribute("data-bf-theme");
        el.removeAttribute("data-bf-position");
        el.removeAttribute("data-bf-mask");
      });
    };
    cleanRoot(document);
    for (const sr of this.shadowRoots) cleanRoot(sr);

    this.styleManager.restoreAll(this.shadowRoots);
    this.shadowRoots.clear();

    if (this.originalTitle !== null && this.translatedTitle !== null) {
      const curTitle = document.title;
      if (
        curTitle === this.translatedTitle ||
        curTitle === `${this.translatedTitle} | ${this.originalTitle}` ||
        curTitle === `${this.originalTitle} | ${this.translatedTitle}`
      ) {
        document.title = this.originalTitle;
      }
    }
    this.originalTitle = null;
    this.translatedTitle = null;
    this.trackedElements.clear();
    this.retranslateCounts = new WeakMap();
    this._notifyStats();
  }

  async toggle(config: OpenTranslateConfig): Promise<boolean> {
    if (this.active) {
      this.restore();
      return false;
    }
    await this.start(config);
    return true;
  }

  setMode(mode: TranslationMode): void {
    if (this.config) this.config.translationMode = mode;
    if (this.active) {
      document.documentElement.setAttribute("data-bf-state", mode);
      this._syncAllRecordsToMode(mode);
      this._applyTitleDisplay();
    }
  }

  setArea(area: TranslationArea): void {
    this.runtimeAreaOverride = area === "main" || area === "all" ? area : null;
    if (!this.config) return;
    this.config.translationArea = area;
    if (this.active) {
      this.restore();
      this.start(this.config);
    }
  }

  setTheme(theme: string): void {
    if (this.config) this.config.theme = theme;
    document.documentElement.setAttribute("data-bf-theme", theme || "default");
    this._syncAllRecordStyleAttrs();
  }

  setMask(enabled: boolean): void {
    if (this.config) this.config.translationMask = Boolean(enabled);
    if (enabled) document.documentElement.setAttribute("data-bf-mask", "1");
    else document.documentElement.removeAttribute("data-bf-mask");
    this._syncAllRecordStyleAttrs();
  }

  async translateSingleElement(
    el: Element | null | undefined,
    config: OpenTranslateConfig,
    scene: SceneName | string = "mouseHover",
  ): Promise<void> {
    this.config = config;
    this.siteRule = this._resolveRule(config);
    const filterOpts = this._ruleFilterOpts();
    if (!el || !el.isConnected || isExcludedElement(el, filterOpts.excludeSelectors, filterOpts.stayOriginalSelectors, filterOpts)) {
      return;
    }
    await Promise.all([
      this.ensureStylesAsync(null, () => Boolean(el?.isConnected)),
      preloadEditOverrides(),
    ]);
    if (!el?.isConnected) return;
    const rn = el.getRootNode?.() as ShadowRoot | Document | undefined;
    if (rn && "host" in rn && rn.host && rn !== (document as unknown)) {
      this._registerShadowRoot(rn);
    }
    this.styleManager.applyDocumentPolarity(document);
    document.documentElement.setAttribute("data-bf-theme", this._effectiveTheme(config, this.siteRule));

    const existing = this.recordByEl.get(el);
    if (existing) {
      this._revertRecord(existing);
      this.records.delete(existing);
      this.recordByEl.delete(el);
      return;
    }
    this._enqueueElement(el, true, "dual", scene);
  }

  _registerShadowRoot(sr: ShadowRoot): void {
    if (this.shadowRoots.has(sr)) return;
    this.shadowRoots.add(sr);
    this.ensureStyles(sr);
    this._applyGlobalRuleAdjustments([sr]);
    this.mo?.observe(sr, MO_OBSERVE_OPTS);
  }

  _syncAllRecordsToMode(mode: TranslationMode): void {
    const items: ApplyRecordItem[] = [];
    for (const rec of this.records) {
      if (!rec.translated || !rec.el.isConnected) continue;
      items.push({ rec, mode: rec.forcedMode || mode });
    }
    if (items.length) this._applyRecordsBatch(items, { useCachedBeforeMetrics: false });
  }

  _clearClampTargets(rec: TranslationRecord): void {
    clearClampTargets(rec);
  }

  _measureAncestorsBefore(
    el: Element,
    styleCache: WeakMap<Element, CSSStyleDeclaration> | null = null,
  ): Map<Element, BeforeAncestorMetric> {
    return measureAncestorsBefore(el, this.siteRule, styleCache);
  }

  _collectUnlockActions(
    mode: TranslationMode | string,
    beforeMetrics: Map<Element, BeforeAncestorMetric> | null | undefined,
    rec: TranslationRecord | null = null,
  ) {
    return collectUnlockActions(mode, beforeMetrics, this.siteRule, rec);
  }

  _markPluginMutation(el: Node | object | null | undefined): void {
    if (!el || typeof el !== "object") return;
    const prev = this.pluginMutatedNodes.get(el) || 0;
    this.pluginMutatedNodes.set(el, prev + 1);
    const release = (): void => {
      const cur = this.pluginMutatedNodes.get(el) || 0;
      if (cur <= 1) this.pluginMutatedNodes.delete(el);
      else this.pluginMutatedNodes.set(el, cur - 1);
    };
    // Release after 2 microtasks (AFTER MutationObserver observes our synchronous write in microtask #1,
    // but BEFORE any React 18+ MessageChannel / rAF / setTimeout host commit task can run).
    if (typeof queueMicrotask === "function") {
      queueMicrotask(() => queueMicrotask(release));
    } else {
      setTimeout(release, 0);
    }
  }

  _isPluginMutation(node: Node | null | undefined): boolean {
    let cur: Node | null | undefined = node;
    for (let depth = 0; depth < 12 && cur; depth++) {
      if ((this.pluginMutatedNodes.get(cur) ?? 0) > 0) return true;
      if ((cur as Element).parentElement) cur = (cur as Element).parentElement;
      else if (cur.parentNode && cur.parentNode.nodeType === 1) cur = cur.parentNode;
      else {
        const rn = cur.getRootNode?.() as ShadowRoot | undefined;
        cur = rn?.host && rn.host.nodeType === 1 ? rn.host : null;
      }
    }
    return false;
  }

  _readLiveElementText(el: Node | null | undefined): string {
    return readLiveElementText(el);
  }

  _teardownRecord(
    rec: TranslationRecord | null | undefined,
    { preserveHostMutations = false, removeFromTracking = false }: { preserveHostMutations?: boolean; removeFromTracking?: boolean } = {},
  ): void {
    if (!rec) return;
    if (rec.el) {
      this._markPluginMutation(rec.el);
      this.resizeObserver?.unobserve?.(rec.el);
      this.deferredIo?.unobserve?.(rec.el);
      this._observedResizeTargets.delete(rec.el);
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
    this._clearClampTargets(rec);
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
        this.io?.unobserve?.(rec.el);
        if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
        this.trackedElements.delete(rec.el);
        this.elementCache.delete(rec.el);
      }
    }
  }

  _detachStaleRecord(rec: TranslationRecord): void {
    this._teardownRecord(rec, { preserveHostMutations: true, removeFromTracking: true });
  }

  _revertRecord(rec: TranslationRecord): void {
    this._teardownRecord(rec, { preserveHostMutations: false, removeFromTracking: false });
  }

  _pruneDisconnectedRecords(force = false): void {
    const now = Date.now();
    const aboveThreshold =
      this.records.size >= 300 || this.trackedElements.size >= 500 || this.shadowRoots.size >= 50;
    if (!force && (!aboveThreshold || now - this._lastPruneAt < 5000)) return;
    this._lastPruneAt = now;
    for (const rec of Array.from(this.records)) {
      if (!rec.el?.isConnected) {
        this.resizeObserver?.unobserve?.(rec.el);
        this.deferredIo?.unobserve?.(rec.el);
        this.io?.unobserve?.(rec.el);
        this._observedResizeTargets.delete(rec.el);
        this.records.delete(rec);
        if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
        this.trackedElements.delete(rec.el);
      }
    }
    for (const el of Array.from(this.trackedElements)) {
      if (!el?.isConnected) {
        this.io?.unobserve?.(el);
        this.trackedElements.delete(el);
      }
    }
    if (force && this.pendingQueue.length) {
      this.pendingQueue = this.pendingQueue.filter((rec) => rec?.el?.isConnected);
    }
    if (this.shadowRoots.size) {
      for (const sr of Array.from(this.shadowRoots)) {
        if (sr?.host && !sr.host.isConnected) this.shadowRoots.delete(sr);
      }
    }
    this.styleManager.pruneDisconnectedBackups();
  }

  _ruleFilterOpts(): RuleFilterOptions {
    const area = this._effectiveArea(this.config, this.siteRule);
    const isWholePage = area !== "main";
    return {
      excludeSelectors: (isWholePage
        ? this.siteRule?.coreExcludeSelectors || this.siteRule?.excludeSelectors || []
        : this.siteRule?.excludeSelectors || []) as string[],
      excludeSelectorsRegexes: (isWholePage ? [] : this.siteRule?.excludeSelectorsRegexes || []) as
        | string[]
        | Record<string, string | string[]>,
      stayOriginalSelectors: (this.siteRule?.stayOriginalSelectors || []) as string[],
      extraInlineSelectors: (this.siteRule?.extraInlineSelectors || []) as string[],
      extraBlockSelectors: (this.siteRule?.extraBlockSelectors || []) as string[],
      ignoreRichSelectors: (this.siteRule?.ignoreRichSelectors || []) as string[],
      stayOriginalTags: (this.siteRule?.stayOriginalTags || []) as string[],
      removeStayOriginalTags: (this.siteRule?.removeStayOriginalTags || []) as string[],
      skipIgnoreSelectors: (this.siteRule?.skipIgnoreSelectors || []) as string[],
      allowNotranslate: Boolean(this.siteRule?.allowNotranslate),
      includeSelectors: (!isWholePage ? this.siteRule?.selectors || [] : []) as string[],
    };
  }

  _getNoTranslateRegexes(): RegExp[] {
    if (this._cachedNoTranslateRuleRef === this.siteRule) {
      return this._cachedNoTranslateRegexes;
    }
    this._cachedNoTranslateRuleRef = this.siteRule;
    this._cachedNoTranslateRegexes = [
      ...(this.siteRule?.noTranslateRegexp || []),
      ...(this.siteRule?.excludeRegexps || []),
    ]
      .map((pat) => {
        try {
          return pat ? new RegExp(pat) : null;
        } catch {
          return null;
        }
      })
      .filter((r): r is RegExp => r !== null);
    return this._cachedNoTranslateRegexes;
  }

  _attachEditHandler(targetEl: HTMLElement, rec: TranslationRecord): void {
    attachEditHandler(targetEl, rec, {
      config: this.config,
      onCommit: (committedRec, nextText) => {
        this.elementCache.set(committedRec.el, { key: committedRec.cacheKey, translated: nextText });
        this._putTextCache(committedRec.cacheKey, nextText, committedRec.rawTextNorm || committedRec.text, committedRec.el);
        saveEditOverride(committedRec.text, committedRec.targetLang, nextText);
      },
    });
  }

  _measureSourceLeafTypography(el: Element, opts: { skipLayoutReads?: boolean } = {}): SourceTypography | null {
    return measureSourceLeafTypography(el, this._ruleFilterOpts(), opts);
  }

  _isDeferredRenderEnabled(): boolean {
    return Boolean(
      this.config?.enableDeferredRender === true || this.siteRule?.enableDeferredRender === true,
    );
  }

  _isNearViewport(el: Element | null | undefined, marginPx = 800): boolean {
    return isNearViewport(el, marginPx);
  }

  _setupDeferredRenderObserver(): void {
    this.deferredIo?.disconnect();
    this.deferredIo = createDeferredRenderObserver(this);
  }

  _setupResizeObserver(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = createResizeObserver(this);
  }

  _setupContentVisibilityListener(): void {
    if (this._cvListener) {
      document.removeEventListener("contentvisibilityautostatechange", this._cvListener, { capture: true });
      this._cvListener = null;
    }
    const gen = this.generation;
    this._cvListener = async (ev: Event & { skipped?: boolean }): Promise<void> => {
      if (!this.active || gen !== this.generation || ev?.skipped) return;
      const target = ev?.target as Element | null;
      if (!target || target.nodeType !== 1 || !target.isConnected || hasTranslationBoundaryAncestor(target)) return;
      const area = this._effectiveArea(this.config, this.siteRule);
      const configuredPairs = (this.config?.translationLanguagePairs || []) as readonly LanguagePairSpec[];
      const els = await collectTranslatableElementsAsync(target, this.siteRule, this.config?.targetLanguage, {
        translationArea: area,
        onShadowRoot: (sr) => this._registerShadowRoot(sr),
        onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
        configuredPairs,
        enablePreLineTranslation: this.config?.enablePreLineTranslation !== false,
        lineBreakMaxTextCount: this.config?.lineBreakMaxTextCount || 0,
        checkContentVisibilityAuto: !this.immediateMode,
        schedulerPriority: "background",
      });
      if (!this.active || gen !== this.generation) return;
      if (this.immediateMode) this.enqueueImmediateElements(els);
      else for (const el of els) this._observeElement(el);
    };
    document.addEventListener("contentvisibilityautostatechange", this._cvListener, { capture: true });
  }

  _applyRecordsBatch(items: ApplyRecordItem[], opts: ApplyRecordsBatchOptions = {}): void {
    applyRecordsBatch(this, items, opts);
  }

  _flushPendingUnlocks(): void {
    flushPendingUnlocks(this);
  }

  _applyRecordMode(rec: TranslationRecord, mode: TranslationMode): void {
    this._applyRecordsBatch([{ rec, mode }]);
  }

  async _translatePageTitle(gen: number): Promise<void> {
    if (window !== window.top) return;
    const raw = (this.originalTitle ?? document.title ?? "").trim();
    if (!raw || raw.length < 2) return;
    const configuredPairs = (this.config?.translationLanguagePairs || []) as readonly LanguagePairSpec[];
    if (isAlreadyTargetLanguage(raw, this.config?.targetLanguage, configuredPairs)) return;
    if (this.originalTitle === null) this.originalTitle = raw;

    try {
      const res = await this.rpcCall("translateBatch", {
        texts: [raw],
        providerId: this._effectiveProviderId(this.config, this.siteRule),
        pageUrl: location.href,
        siteRuleGlossaries: this.siteRule?.glossaries || [],
      });
      if (gen !== this.generation || !this.active) return;
      const t = (res?.translations?.[0] || "").trim();
      if (t && normalizeCompare(t) !== normalizeCompare(raw)) {
        this.translatedTitle = t;
        this._applyTitleDisplay();
      }
    } catch {}
  }

  _applyTitleDisplay(): void {
    if (!this.originalTitle || !this.translatedTitle) return;
    document.title =
      this._effectiveMode(this.config, this.siteRule) === "translation"
        ? this.translatedTitle
        : `${this.translatedTitle} | ${this.originalTitle}`;
  }

  _setupIntersectionObserver(): void {
    this.io?.disconnect();
    // When deferredRender is enabled in lazy mode, pre-fetch ~2 screens ahead
    const margin = this._isDeferredRenderEnabled() ? "160% 0px 160% 0px" : "320px 0px 320px 0px";
    this.io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const batchEls: Element[] = [];
        for (const entry of visible) {
          const el = entry.target;
          this.io?.unobserve(el);
          batchEls.push(el);
        }
        if (batchEls.length) this._enqueueElementsBatch(batchEls, { immediate: false });
      },
      { rootMargin: margin, threshold: 0.01 },
    );
  }

  _setupMutationObserver(): void {
    this.hydrator.setupMutationObserver(this);
  }

  _applyGlobalRuleAdjustments(roots: Array<Document | Element | ShadowRoot | null | undefined> = [document]): void {
    this.styleManager.applyGlobalRuleAdjustments(this.siteRule, roots);
  }

  _hasActiveRelation(el: Element | null | undefined): boolean {
    if (!el || el.nodeType !== 1) return true;
    return hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el);
  }

  _observeElement(el: Element): void {
    if (this.trackedElements.has(el) || this._hasActiveRelation(el)) return;
    // In cross-origin/nested iframes, Chrome clips OOPIF IntersectionObserver against top-frame scroll bounds;
    // enqueue elements visible within the iframe's own frame viewport directly so child embeds never stall.
    if (window !== window.top && typeof el.getBoundingClientRect === "function") {
      try {
        const rect = el.getBoundingClientRect();
        const frameSpan = Math.max(window.innerHeight || 0, 800) + 320;
        if (rect.top <= frameSpan && rect.bottom >= -320) {
          this.trackedElements.add(el);
          this._enqueueElement(el, false);
          return;
        }
      } catch {}
    }
    el.setAttribute(QUEUED_ATTR, "1");
    this.trackedElements.add(el);
    this.io?.observe(el);
  }

  _createWrapper(targetLang: string): HTMLElement {
    return createWrapper(targetLang);
  }

  _isBlockForDual(el: Element, text: string): boolean {
    return isBlockForDual(el, text, this.siteRule);
  }

  _cacheKeyPrefix(): string {
    return this.cache.buildKeyPrefix({
      providerId: this._effectiveProviderId(this.config, this.siteRule),
      sourceLanguage: this.config?.sourceLanguage || "auto",
      targetLanguage: this.config?.targetLanguage || "",
      activeExpertId: this.config?.activeExpertId || "",
      aiRefinedEnabled: Boolean(this.config?.aiRefined?.enabled),
    });
  }

  _cacheKeyFor(serializedText: string): string {
    return this.cache.buildKey(this._cacheKeyPrefix(), serializedText);
  }

  _getTextCache(key: string): string | null {
    return this.cache.getText(key, this.config?.enableCache !== false);
  }

  _indexPlainTextCache(prefix: string, plainText: string, tagName = ""): void {
    this.cache.indexPlainText(prefix, plainText, tagName);
  }

  _putTextCache(
    key: string,
    translated: string,
    rawTextNorm: string | null = null,
    el: Element | null = null,
  ): void {
    this.cache.putText(key, translated, this._cacheKeyPrefix(), rawTextNorm, el, this.config?.enableCache !== false);
  }

  _getPlainTextCacheEntry(prefix: string, rawText: string): PlainCacheEntry | null {
    return this.cache.getPlainTextEntry(prefix, rawText);
  }

  _getCombinedRuleSelector(): string {
    if (this._cachedRuleSelectorRef === this.siteRule) {
      return this._cachedCombinedRuleSelector;
    }
    this._cachedRuleSelectorRef = this.siteRule;
    const list = Array.isArray(this.siteRule?.selectors)
      ? this.siteRule.selectors.map((s) => String(s || "").trim()).filter(Boolean)
      : [];
    if (!list.length) {
      this._cachedCombinedRuleSelector = "";
      return "";
    }
    const probe = typeof document !== "undefined" ? document.createElement("div") : null;
    const joined = list.join(", ");
    if (probe) {
      try {
        probe.matches(joined);
        this._cachedCombinedRuleSelector = joined;
        return joined;
      } catch {
        const valid = list.filter((s) => {
          try {
            probe.matches(s);
            return true;
          } catch {
            return false;
          }
        });
        this._cachedCombinedRuleSelector = valid.join(", ");
        return this._cachedCombinedRuleSelector;
      }
    }
    this._cachedCombinedRuleSelector = joined;
    return joined;
  }

  _syncHydrateCachedMutations(
    addedList: Element[],
    dirtyList: Element[],
    dirtyWalkedSet: Set<Element> | null = null,
  ): void {
    this.hydrator.syncHydrateCachedMutations(this, addedList, dirtyList, dirtyWalkedSet);
  }

  _prepareRecord(
    el: Element,
    forcedMode: TranslationMode | null = null,
    scene: SceneName | string = "webpage",
    seenInBatch: Set<Element> | null = null,
    styleCache: WeakMap<Element, CSSStyleDeclaration> | null = null,
    { skipLayoutReads = false }: { skipLayoutReads?: boolean } = {},
  ): { mode: TranslationMode; rec: TranslationRecord } | null {
    if (!el || !el.isConnected) return null;
    if (this.recordByEl.has(el)) return null;
    if (hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el)) return null;
    if (seenInBatch) {
      if (seenInBatch.has(el)) return null;
      seenInBatch.add(el);
    }

    const rawTextNorm = normalizePlainLookup(el.textContent || "");
    const preserveNewlines =
      this.config?.enablePreLineTranslation !== false &&
      shouldPreserveElementNewlines(el, this.siteRule);
    const preLineActive =
      this.config?.enablePreLineTranslation !== false &&
      (this.siteRule?.isTransformPreTagNewLine === true || this.siteRule?.advanceTransformPreTagNewLine === true) &&
      isPreLikeElement(el, this.siteRule);

    let serializedText = "";
    let tagMap: TagMapSpec[] = [];
    let preLines: PreLikeLine[] | null = null;
    if (preLineActive) {
      const rawText = el.textContent || "";
      preLines = splitPreLikeText(rawText);
      const nonEmpty = preLines.map((l) => l.text).filter(Boolean);
      if (!nonEmpty.length) return null;
      serializedText = nonEmpty.join("\n");
    } else {
      const useRich = this.config?.enableRichInlineTags !== false && this.siteRule?.enableRichTranslate !== false;
      const filterOpts = {
        ...this._ruleFilterOpts(),
        preserveNewlines,
        skipLayoutReads,
      };
      ({ serializedText, tagMap } = useRich
        ? serializeInlineHtml(el, filterOpts)
        : { serializedText: (skipLayoutReads ? el.textContent || "" : (el as HTMLElement).innerText || el.textContent || "").trim(), tagMap: [] });
    }

    const targetLang = this.config?.targetLanguage || "zh-CN";
    const plainSource = stripTags(serializedText, tagMap.length > 0).trim();
    const area = this._effectiveArea(this.config, this.siteRule);
    const rawMinLen = this.siteRule?.paragraphMinTextCount ?? 2;
    const minLen = area !== "main" ? Math.min(rawMinLen, 2) : rawMinLen;
    const minWordCount = area !== "main" ? 1 : Math.max(1, this.siteRule?.paragraphMinWordCount ?? 1);
    const noTranslateRegexes = this._getNoTranslateRegexes();
    const skipLangCheck =
      this.siteRule?.detectParagraphLanguage === false || this.siteRule?.sameLangCheck === false;
    const configuredPairs = (this.config?.translationLanguagePairs || []) as readonly LanguagePairSpec[];
    if (
      !serializedText ||
      !isTranslatableText(plainSource, minLen, noTranslateRegexes, minWordCount) ||
      (!skipLangCheck && isAlreadyTargetLanguage(plainSource, targetLang, configuredPairs))
    ) {
      return null;
    }

    let effectiveForcedMode = forcedMode;
    const baseMode = effectiveForcedMode || this._effectiveMode(this.config, this.siteRule);
    if (
      baseMode === "dual" &&
      Array.isArray(this.siteRule?.mixedMode?.translationOnlySelectors) &&
      this.siteRule.mixedMode.translationOnlySelectors.length > 0
    ) {
      const hitMixed = this.siteRule.mixedMode.translationOnlySelectors.some((sel) => {
        try {
          return el.matches?.(sel) || el.closest?.(sel);
        } catch {
          return false;
        }
      });
      if (hitMixed) effectiveForcedMode = "translation";
    }

    const mode = effectiveForcedMode || this._effectiveMode(this.config, this.siteRule);
    const sourceTypography = mode === "translation" ? undefined : this._measureSourceLeafTypography(el, { skipLayoutReads });
    const beforeMetrics =
      skipLayoutReads && mode === "translation" ? new Map<Element, BeforeAncestorMetric>() : this._measureAncestorsBefore(el, styleCache);
    const cacheKey = this._cacheKeyFor(serializedText);
    let isVertical = false;
    try {
      const elCs = styleCache?.get(el) || (typeof getComputedStyle === "function" ? getComputedStyle(el) : null);
      const wm = String(elCs?.writingMode || "").toLowerCase();
      if (wm.startsWith("vertical") || wm.startsWith("sideways")) isVertical = true;
    } catch {}
    return {
      mode,
      rec: {
        el,
        text: serializedText,
        rawTextNorm,
        preLines,
        preserveNewlines,
        tagMap,
        sourceTypography,
        beforeMetrics,
        targetLang,
        isBlock: this._isBlockForDual(el, serializedText),
        isVertical,
        forcedMode: effectiveForcedMode,
        scene,
        cacheKey,
        gen: this.generation,
        translated: null,
        hasError: false,
        wrapper: null,
        inPlaceBackup: null,
      },
    };
  }

  _enqueueElementsBatch(
    elements: Element[],
    { immediate = false, forcedMode = null, scene = "webpage" }: { immediate?: boolean; forcedMode?: TranslationMode | null; scene?: SceneName | string } = {},
  ): void {
    if (!elements?.length) return;
    // Phase 1: pure read-only preparation with shared WeakMap style cache
    const prepared: Array<{ mode: TranslationMode; rec: TranslationRecord }> = [];
    const seenInBatch = new Set<Element>();
    const prepareStyleCache = new WeakMap<Element, CSSStyleDeclaration>();
    withStyleCache(() => {
      for (const el of elements) {
        if (!el?.isConnected) continue;
        el.removeAttribute(QUEUED_ATTR);
        const item = this._prepareRecord(el, forcedMode, scene, seenInBatch, prepareStyleCache);
        if (item) prepared.push(item);
      }
    });
    if (!prepared.length) return;

    // Phase 2: write-only registration & spinner injection
    let queuedAny = false;
    let appliedCached = false;
    const cacheHitsToApply: ApplyRecordItem[] = [];
    for (const { rec, mode } of prepared) {
      if (!rec.el.isConnected || this.recordByEl.has(rec.el)) continue;
      rec.el.setAttribute(WALKED_ATTR, "1");
      this.records.add(rec);
      this.recordByEl.set(rec.el, rec);

      const editedOverride = loadEditOverride(rec.text, rec.targetLang);
      if (editedOverride) {
        rec.translated = editedOverride;
        this.elementCache.set(rec.el, { key: rec.cacheKey, translated: editedOverride });
        this._putTextCache(rec.cacheKey, editedOverride, rec.rawTextNorm, rec.el);
        cacheHitsToApply.push({ rec, mode });
        continue;
      }

      const memHit = this.elementCache.get(rec.el);
      const cachedText =
        memHit && memHit.key === rec.cacheKey
          ? memHit.translated
          : this._getTextCache(rec.cacheKey);
      if (cachedText) {
        rec.translated = cachedText;
        this.elementCache.set(rec.el, { key: rec.cacheKey, translated: cachedText });
        this._putTextCache(rec.cacheKey, cachedText, rec.rawTextNorm, rec.el);
        const hasTagMap = Boolean(rec.tagMap?.length);
        if (normalizeCompare(rec.translated, hasTagMap) !== normalizeCompare(rec.text, hasTagMap)) {
          cacheHitsToApply.push({ rec, mode });
        } else {
          rec.appliedLiveNorm = normalizeCompare(readLiveElementText(rec.el));
        }
        continue;
      }

      // Avoid injecting an inline spinner child into flex/grid containers (where even a 0x0 child triggers `gap`
      // and bounces sticky sidebars / toolbars during loading).
      let isFlexOrGridEl = false;
      try {
        const cs = prepareStyleCache.get(rec.el) || (typeof getComputedStyle === "function" ? getComputedStyle(rec.el) : null);
        const disp = String(cs?.display || "").toLowerCase();
        isFlexOrGridEl = disp === "flex" || disp === "inline-flex" || disp === "grid" || disp === "inline-grid";
      } catch {}
      if (!isFlexOrGridEl) {
        this._markPluginMutation(rec.el);
        const spinnerWrap = this._createWrapper(rec.targetLang);
        spinnerWrap.classList.add("bf-loading-wrapper");
        const spinner = document.createElement("span");
        spinner.className = "bf-translate-loading-spinner";
        spinnerWrap.appendChild(spinner);
        rec.el.appendChild(spinnerWrap);
        rec.wrapper = spinnerWrap;
      }

      this.pendingQueue.push(rec);
      queuedAny = true;
    }

    if (cacheHitsToApply.length) {
      this._applyRecordsBatch(cacheHitsToApply);
      appliedCached = true;
    }
    if (appliedCached) this._notifyStats();

    if (queuedAny) {
      if (immediate) {
        this._flushQueue();
      } else if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => {
          this.flushTimer = null;
          this._flushQueue();
        }, 25);
      }
    }
  }

  _enqueueElement(
    el: Element,
    immediate = false,
    forcedMode: TranslationMode | null = null,
    scene: SceneName | string = "webpage",
  ): void {
    this._enqueueElementsBatch([el], { immediate, forcedMode, scene });
  }

  async _flushQueue(): Promise<void> {
    return this.dispatcher.flushQueue(this);
  }

  _sendBatch(
    payload: import("../shared/types.ts").TranslateBatchPayload,
    onPartial: ((idx: number, partialText: string, partialProviderId?: string) => void) | null = null,
  ) {
    return this.dispatcher.sendBatch(this, payload, onPartial);
  }

  _commitTranslatedItem(
    rec: TranslationRecord,
    rawTranslated: string | undefined,
    currentMode: TranslationMode,
    plainRetries: TranslationRecord[],
    applyQueue: ApplyRecordItem[] | null = null,
  ): void {
    return this.dispatcher.commitTranslatedItem(this, rec, rawTranslated, currentMode, plainRetries, applyQueue);
  }

  async _dispatchBatch(batch: TranslationRecord[]): Promise<void> {
    return this.dispatcher.dispatchBatch(this, batch);
  }
}
