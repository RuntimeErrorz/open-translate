/**
 * Bilingual Webpage Translation Controller — Surpassing Official & Open-Source Parity:
 * - Token-level structural in-place TextNode replacement (`inplace-mapper.js`)
 * - Hierarchical Merged Site Rules (`resolveMergedSiteRule`, `selectorMatches`, `additional*`, remote rules)
 * - Open Shadow DOM recursive traversal & automatic style injection
 * - Smart Readability + Main-Area ("main") vs Whole-Page ("all") modes
 * - SPA `history` / `popstate` / `hashchange` URL change detection & `body` MutationObserver
 * - 24 visual themes, typography vars, independent blur mask, double-click edit persistence
 * - Stage-1 AI Refined bounded synchronous pre-analysis + real DOM term highlighting (`.bf-term-highlight`)
 * - Immediate-to-Page-End mode, `<br>` splitting, `pre`-like line translation, and live per-tab badge
 * - Abortable `translateStream` Port (falls back to injected `rpcCall` cleanly for unit tests)
 */

import {
  matchUrlPattern,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRule,
  resolveSceneProviderId,
} from "../shared/constants.js";
import { detectPageLanguage } from "../shared/lang.js";
import {
  INLINE_RUN_CLASS,
  QUEUED_ATTR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  collectElementTextNodes,
  collectTranslatableElementsAsync,
  countEffectiveWords,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isAlreadyTargetLanguage,
  isExcludedElement,
  isInlineDisplayStyle,
  isPreLikeElement,
  joinPreLikeTranslation,
  renderTranslatedIntoFragment,
  resolveTranslationRoots,
  serializeInlineHtml,
  shouldPreserveElementNewlines,
  splitPreLikeText,
  stripPlaceholderTags,
  unwrapInlineRuns,
  waitForRuleSelectors,
  yieldToHostScheduler,
} from "./dom-walker.js";
import { applyInPlaceTextReplacement, revertInPlaceTextReplacement } from "./inplace-mapper.js";

const HIDDEN_INLINE_STYLE_RE =
  /display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|content-visibility\s*:\s*hidden/i;

const BLOCK_DUAL_TAGS = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI", "FIGCAPTION", "DD", "DT", "DIV",
]);
const RTL_LANGS = new Set(["ar", "he", "fa", "ur"]);

function stripTags(str) {
  return stripPlaceholderTags(str);
}

function normalizeCompare(str) {
  return stripTags(str).replace(/\s+/g, " ").trim().toLowerCase();
}

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function overrideStorageKey(sourceText, targetLang) {
  return `bf_edit:${location.pathname}:${targetLang}:${simpleHash(sourceText)}`;
}

export function saveEditOverride(sourceText, targetLang, editedText) {
  try {
    localStorage.setItem(overrideStorageKey(sourceText, targetLang), String(editedText));
  } catch {}
}

export function loadEditOverride(sourceText, targetLang) {
  try {
    return localStorage.getItem(overrideStorageKey(sourceText, targetLang));
  } catch {
    return null;
  }
}

/**
 * Highlight extracted AI Refined glossary terms inside a translated container node.
 */
export function applyTermHighlightsToElement(container, terms = {}) {
  const undoOps = [];
  const undo = () => {
    for (let i = undoOps.length - 1; i >= 0; i--) {
      const { parent, origNode, inserted } = undoOps[i];
      if (!parent || !inserted[0]?.isConnected) continue;
      parent.insertBefore(origNode, inserted[0]);
      for (const n of inserted) n.remove();
    }
    undoOps.length = 0;
  };
  if (!container || !terms || typeof terms !== "object") return { count: 0, undo };
  const entries = Object.entries(terms)
    .filter(([src, tgt]) => src && tgt && String(tgt).trim().length >= 2)
    .sort((a, b) => String(b[1]).length - String(a[1]).length);
  if (!entries.length) return { count: 0, undo };

  const doc = container.ownerDocument || document;
  const highlightedOnce = new Set();
  let count = 0;

  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === 1) {
      if (
        node.classList?.contains("bf-term-highlight") ||
        node.tagName === "CODE" ||
        node.tagName === "SCRIPT" ||
        node.tagName === "STYLE"
      ) {
        return;
      }
      for (const child of Array.from(node.childNodes)) walk(child);
      return;
    }
    if (node.nodeType !== 3) return;
    const text = node.nodeValue || "";
    if (text.trim().length < 2) return;

    for (const [src, tgt] of entries) {
      const targetStr = String(tgt).trim();
      if (highlightedOnce.has(targetStr)) continue;
      let matched = "";
      let idx = text.indexOf(targetStr);
      if (idx >= 0) {
        matched = targetStr;
      } else {
        const lower = text.toLowerCase();
        const srcLower = String(src).trim().toLowerCase();
        if (srcLower.length >= 3) {
          idx = lower.indexOf(srcLower);
          if (idx >= 0) matched = text.slice(idx, idx + src.trim().length);
        }
      }
      if (idx < 0 || !matched || !node.parentNode) continue;

      const parent = node.parentNode;
      const before = text.slice(0, idx);
      const after = text.slice(idx + matched.length);
      const inserted = [];
      if (before) inserted.push(doc.createTextNode(before));
      const span = doc.createElement("span");
      span.className = "bf-term-highlight";
      span.setAttribute("data-term", String(src));
      span.title = `术语对照：${src} → ${tgt}`;
      span.textContent = matched;
      inserted.push(span);
      if (after) inserted.push(doc.createTextNode(after));

      const frag = doc.createDocumentFragment();
      for (const n of inserted) frag.appendChild(n);
      parent.replaceChild(frag, node);
      undoOps.push({ parent, origNode: node, inserted });
      highlightedOnce.add(targetStr);
      count += 1;
      break;
    }
  };

  walk(container);
  return { count, undo };
}

export class PageTranslator {
  constructor(rpcCall, { onLoadingChange, onStatsChange, onUrlChange, onContextReady } = {}) {
    this.rpcCall = rpcCall;
    this.onLoadingChange = onLoadingChange || (() => {});
    this.onStatsChange = onStatsChange || (() => {});
    this.onUrlChange = onUrlChange || (() => {});
    this.onContextReady = onContextReady || (() => {});
    this.active = false;
    this.config = null;
    this.siteRule = null;
    this.remoteRules = [];
    this.io = null;
    this.mo = null;
    this.urlUnsub = null;
    this.pendingQueue = [];
    this.flushTimer = null;
    this.moTimer = null;
    this.moFirstQueuedAt = 0;
    this.spaRescanTimer = null;
    this._cancelWaitForSelectors = null;
    this.activePorts = new Set();
    this.trackedElements = new Set();
    this.records = new Set();
    this.recordByEl = new Map();
    this.shadowRoots = new Set();
    this.elementCache = new WeakMap();
    this.pluginMutatedNodes = new WeakMap();
    this.retranslateCounts = new WeakMap();
    this.stylesInjected = false;
    this.siteCssEl = null;
    this.customGlobalCssEl = null;
    this.globalStyleBackups = [];
    this.globalAttrBackups = [];
    this.appliedGlobalStyleSelectors = new WeakMap();
    this.appliedGlobalAttrKeys = new WeakMap();
    this.generation = 0;
    this.inFlightBatches = 0;
    this.originalTitle = null;
    this.translatedTitle = null;
    this.articleContext = null;
    this.lastTranslatedCount = 0;
    this.lastErrorCount = 0;
    this.activeProviderUsed = null;
    this.immediateMode = false;
    this.runtimeAreaOverride = null;
  }

  setRemoteRules(rules = []) {
    this.remoteRules = Array.isArray(rules) ? rules : [];
  }

  getStats() {
    let translatedCount = 0;
    let errorCount = 0;
    for (const rec of this.records) {
      if (rec.translated) translatedCount += 1;
      else if (rec.hasError) errorCount += 1;
    }
    return {
      active: this.active,
      translatedCount,
      errorCount,
      providerId: this.activeProviderUsed || (this.config ? this._effectiveProviderId(this.config) : ""),
      siteRuleId: this.siteRule?.id || "general",
      articleContext: this.articleContext,
    };
  }

  _notifyStats() {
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

  ensureStyles(targetRoot = null) {
    const cssUrl = chrome.runtime.getURL("content/styles.css");
    if (targetRoot) {
      if (!targetRoot.querySelector("#bf-translate-styles")) {
        const link = document.createElement("link");
        link.id = "bf-translate-styles";
        link.rel = "stylesheet";
        link.href = cssUrl;
        targetRoot.appendChild(link);
      }
      return;
    }

    if (this.stylesInjected) return;
    if (!document.getElementById("bf-translate-styles")) {
      const link = document.createElement("link");
      link.id = "bf-translate-styles";
      link.rel = "stylesheet";
      link.href = cssUrl;
      (document.head || document.documentElement).appendChild(link);
    }
    this.stylesInjected = true;
  }

  _injectSiteCss() {
    if (this.siteCssEl) {
      this.siteCssEl.remove();
      this.siteCssEl = null;
    }
    const rules = this.siteRule?.injectedCss;
    if (rules?.length) {
      const style = document.createElement("style");
      style.id = "bf-site-rule-css";
      style.textContent = Array.isArray(rules) ? rules.join("\n") : String(rules);
      (document.head || document.documentElement).appendChild(style);
      this.siteCssEl = style;
    }
    if (this.customGlobalCssEl) {
      this.customGlobalCssEl.remove();
      this.customGlobalCssEl = null;
    }
    if (this.config?.customGlobalCss?.trim()) {
      const style = document.createElement("style");
      style.id = "bf-custom-global-css";
      style.textContent = this.config.customGlobalCss;
      (document.head || document.documentElement).appendChild(style);
      this.customGlobalCssEl = style;
    }
  }

  _resolveRule(config) {
    return resolveMergedSiteRule(location.href, {
      customRules: config?.customSiteRules || [],
      remoteRules: this.remoteRules,
      doc: typeof document !== "undefined" ? document : null,
    });
  }

  _effectiveMode(config, siteRule) {
    if (matchUrlPattern(location.href, config?.translationOnlyDomains)) return "translation";
    if (matchUrlPattern(location.href, config?.dualModeDomains)) return "dual";

    const urlPatterns = config?.translationModeUrlPattern || {};
    for (const [pat, mode] of Object.entries(urlPatterns)) {
      if ((mode === "dual" || mode === "translation") && matchUrlPattern(location.href, [pat])) {
        return mode;
      }
    }

    const langPatterns = config?.translationModeLanguagePattern || {};
    if (Object.keys(langPatterns).length > 0 && typeof document !== "undefined") {
      const pageLang = detectPageLanguage(document);
      if (langPatterns[pageLang] === "dual" || langPatterns[pageLang] === "translation") {
        return langPatterns[pageLang];
      }
    }

    if (siteRule?.translationMode === "dual" || siteRule?.translationMode === "translation") {
      return siteRule.translationMode;
    }
    return config?.translationMode || "dual";
  }

  _effectiveTheme(config, siteRule) {
    const themePatterns = config?.translationThemePatterns || {};
    for (const [pat, theme] of Object.entries(themePatterns)) {
      if (theme && matchUrlPattern(location.href, [pat])) return theme;
    }
    if (siteRule?.theme) return siteRule.theme;
    return config?.theme || "default";
  }

  _effectiveProviderId(config, siteRule = this.siteRule) {
    if (siteRule?.service && config?.providers?.[siteRule.service]) {
      return siteRule.service;
    }
    return resolveSceneProviderId(config, "webpage");
  }

  _effectiveArea(config = this.config, siteRule = this.siteRule) {
    return resolveEffectiveTranslationArea(
      typeof location !== "undefined" ? location.href : "",
      config,
      siteRule,
      this.runtimeAreaOverride,
    );
  }

  applyDocumentState(config) {
    const prev = this.config;
    const prevSiteRule = this.siteRule;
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
    this.siteRule = this._resolveRule(config);

    const nextMode = this._effectiveMode(config, this.siteRule);
    const nextTheme = this._effectiveTheme(config, this.siteRule);
    const nextProvider = this._effectiveProviderId(config, this.siteRule);
    const nextArea = this._effectiveArea(config, this.siteRule);

    const rootEl = document.documentElement;
    rootEl.setAttribute("data-bf-theme", nextTheme);
    rootEl.setAttribute("data-bf-position", config.translationPosition || "after");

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
      if (
        prev &&
        (prev.translationMode !== nextMode || prev.translationPosition !== config.translationPosition)
      ) {
        this._syncAllRecordsToMode(nextMode);
      }
      this._applyTitleDisplay();
    } else {
      rootEl.removeAttribute("data-bf-state");
    }
  }

  installUrlListener() {
    this._installSpaUrlListener();
  }

  _installSpaUrlListener() {
    if (this.urlUnsub || typeof window === "undefined") return;
    let lastHref = location.href;
    let timer = null;

    const handleHrefTransition = (reason = "navigation") => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      this.runtimeAreaOverride = null;
      this.onUrlChange(location.href, reason);
      if (this.active) {
        const cfg = this.config;
        this.restore();
        if (cfg) {
          this.start(cfg);
          this._scheduleSpaRescan();
        }
      }
    };

    const notifyIfChanged = (ev) => {
      const reason = ev?.detail?.method || ev?.type || "navigation";
      clearTimeout(timer);
      timer = setTimeout(() => handleHrefTransition(reason), 200);
    };

    if (!window.__bfHistoryPatched) {
      window.__bfHistoryPatched = true;
      for (const method of ["pushState", "replaceState"]) {
        const orig = history[method];
        history[method] = function (...args) {
          const ret = orig.apply(this, args);
          window.dispatchEvent(new CustomEvent("bf:urlchange", { detail: { method } }));
          return ret;
        };
      }
    }

    window.addEventListener("bf:urlchange", notifyIfChanged);
    window.addEventListener("popstate", notifyIfChanged);
    window.addEventListener("hashchange", notifyIfChanged);
    const navApi = typeof window.navigation?.addEventListener === "function" ? window.navigation : null;
    navApi?.addEventListener("navigatesuccess", notifyIfChanged);
    this.urlUnsub = () => {
      clearTimeout(timer);
      clearTimeout(this.spaRescanTimer);
      window.removeEventListener("bf:urlchange", notifyIfChanged);
      window.removeEventListener("popstate", notifyIfChanged);
      window.removeEventListener("hashchange", notifyIfChanged);
      navApi?.removeEventListener("navigatesuccess", notifyIfChanged);
    };
  }

  _scheduleSpaRescan() {
    clearTimeout(this.spaRescanTimer);
    const gen = this.generation;
    const delay = Math.max(400, Math.min(2500, Number(this.siteRule?.urlChangeDelay) || 1000));
    this.spaRescanTimer = setTimeout(() => {
      this.spaRescanTimer = null;
      this._rescanActivePage(gen);
    }, delay);
  }

  async _rescanActivePage(gen) {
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
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(
        root,
        this.siteRule,
        this.config.targetLanguage,
        {
          translationArea: area,
          onShadowRoot: (sr) => this._registerShadowRoot(sr),
          configuredPairs: this.config.translationLanguagePairs || [],
          enablePreLineTranslation: this.config.enablePreLineTranslation !== false,
          lineBreakMaxTextCount: this.config.lineBreakMaxTextCount || 0,
          strictSelectors: area === "main" && Boolean(this.siteRule?.selectors?.length),
        },
      );
      if (!this.active || gen !== this.generation) return;
      if (this.immediateMode) this.enqueueImmediateElements(elements);
      else for (const el of elements) this._observeElement(el);
    }
  }

  async start(config, { immediateToEnd = false, articleContext = null } = {}) {
    this.config = config;
    this.siteRule = this._resolveRule(config);
    this.immediateMode = Boolean(immediateToEnd || config.translateToPageEndImmediately);
    this.ensureStyles();
    this._injectSiteCss();
    this._installSpaUrlListener();

    this.generation += 1;
    const gen = this.generation;
    this.articleContext = articleContext || null;
    this.activeProviderUsed = this._effectiveProviderId(config, this.siteRule);
    this.active = true;

    const effectiveMode = this._effectiveMode(config, this.siteRule);
    this.applyDocumentState({ ...config, translationMode: effectiveMode });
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

    const area = this._effectiveArea(config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    this._applyGlobalRuleAdjustments([document, ...this.shadowRoots]);
    this._setupMutationObserver(roots);

    const allCollected = [];
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(root, this.siteRule, config.targetLanguage, {
        translationArea: area,
        onShadowRoot: (sr) => this._registerShadowRoot(sr),
        configuredPairs: config.translationLanguagePairs || [],
        enablePreLineTranslation: config.enablePreLineTranslation !== false,
        lineBreakMaxTextCount: config.lineBreakMaxTextCount || 0,
      });
      if (gen !== this.generation || !this.active) return;
      allCollected.push(...elements);
    }

    // AI Refined Stage 1: Wait up to 2.5s before sending first batch so opening viewport gets extracted terms
    if (
      !this.articleContext &&
      window === window.top &&
      config.aiRefined?.enabled &&
      config.aiRefined?.enableArticleTerminology !== false &&
      allCollected.length >= 2
    ) {
      const excerpts = allCollected
        .slice(0, 6)
        .map((el) => (el.textContent || "").trim())
        .filter((s) => s.length >= 20);
      if (excerpts.length) {
        const ctx = await Promise.race([
          this.rpcCall("analyzeArticleContext", {
            title: document.title || "",
            excerpts,
            to: config.targetLanguage,
            pageUrl: location.href,
          }).catch(() => null),
          new Promise((r) => setTimeout(() => r(null), 2500)),
        ]);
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

  enqueueImmediateElements(elements) {
    this.immediateMode = true;
    const eligible = [];
    for (const el of elements) {
      if (!el?.isConnected || this._hasActiveRelation(el)) continue;
      el.removeAttribute(QUEUED_ATTR);
      this.io?.unobserve(el);
      eligible.push(el);
    }
    this._enqueueElementsBatch(eligible, { immediate: true });
  }

  async translateToPageEndNow(config) {
    if (!this.active) {
      await this.start(config, { immediateToEnd: true });
      return;
    }
    this.immediateMode = true;
    const area = this._effectiveArea(config || this.config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    const remaining = [];
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(
        root,
        this.siteRule,
        (config || this.config).targetLanguage,
        {
          translationArea: area,
          onShadowRoot: (sr) => this._registerShadowRoot(sr),
          configuredPairs: (config || this.config).translationLanguagePairs || [],
          enablePreLineTranslation: (config || this.config).enablePreLineTranslation !== false,
          lineBreakMaxTextCount: (config || this.config).lineBreakMaxTextCount || 0,
        },
      );
      remaining.push(...elements);
    }
    for (const el of this.trackedElements) {
      if (el.isConnected && !el.hasAttribute(WALKED_ATTR)) remaining.push(el);
    }
    this.enqueueImmediateElements(remaining);
  }

  restore() {
    this.generation += 1;
    this.active = false;
    this.immediateMode = false;
    this.inFlightBatches = 0;
    this.onLoadingChange(false);
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    clearTimeout(this.moTimer);
    this.moTimer = null;
    this.moFirstQueuedAt = 0;
    clearTimeout(this.spaRescanTimer);
    this.spaRescanTimer = null;
    if (this._cancelWaitForSelectors) {
      this._cancelWaitForSelectors();
      this._cancelWaitForSelectors = null;
    }
    this.pendingQueue = [];
    for (const port of this.activePorts) {
      try {
        port.postMessage({ type: "abort" });
        port.disconnect();
      } catch {}
    }
    this.activePorts.clear();
    this.rpcCall("cancelTranslation", {}).catch(() => {});

    this.io?.disconnect();
    this.mo?.disconnect();
    this.io = null;
    this.mo = null;

    for (const rec of this.records) {
      try {
        this._revertRecord(rec);
      } catch {}
    }
    this.records.clear();
    this.recordByEl.clear();

    const cleanRoot = (r) => {
      if (!r?.querySelectorAll) return;
      r.querySelectorAll(`.${WRAPPER_CLASS}`).forEach((w) => w.remove());
      unwrapInlineRuns(r);
      r.querySelectorAll(`[${WALKED_ATTR}], [${QUEUED_ATTR}], [${TRANSLATED_ATTR}], [data-bf-translation-only], [data-bf-editing], [data-bf-clamp-unlocked], [data-bf-height-unlocked], [data-bf-nowrap-unlocked]`).forEach((el) => {
        el.removeAttribute(WALKED_ATTR);
        el.removeAttribute(QUEUED_ATTR);
        el.removeAttribute(TRANSLATED_ATTR);
        el.removeAttribute("data-bf-translation-only");
        el.removeAttribute("data-bf-editing");
        el.removeAttribute("data-bf-clamp-unlocked");
        el.removeAttribute("data-bf-height-unlocked");
        el.removeAttribute("data-bf-nowrap-unlocked");
      });
    };
    cleanRoot(document);
    for (const sr of this.shadowRoots) cleanRoot(sr);
    try {
      document.querySelectorAll("*").forEach((node) => {
        if (node.shadowRoot && node.id !== "bilingual-flow-shadow-host") {
          cleanRoot(node.shadowRoot);
        }
      });
    } catch {}

    this._revertGlobalRuleAdjustments();

    if (this.siteCssEl) {
      this.siteCssEl.remove();
      this.siteCssEl = null;
    }

    if (this.originalTitle !== null && this.translatedTitle !== null) {
      document.title = this.originalTitle;
    }
    this.originalTitle = null;
    this.translatedTitle = null;
    this.trackedElements.clear();
    this.retranslateCounts = new WeakMap();
    document.documentElement.removeAttribute("data-bf-state");
    document.documentElement.removeAttribute("data-bf-mask");
    this._notifyStats();
  }

  async toggle(config) {
    if (this.active) {
      this.restore();
      return false;
    }
    await this.start(config);
    return true;
  }

  setMode(mode) {
    if (this.config) this.config.translationMode = mode;
    if (this.active) {
      document.documentElement.setAttribute("data-bf-state", mode);
      this._syncAllRecordsToMode(mode);
      this._applyTitleDisplay();
    }
  }

  setArea(area) {
    this.runtimeAreaOverride = area === "main" || area === "all" ? area : null;
    if (!this.config) return;
    this.config.translationArea = area;
    if (this.active) {
      this.restore();
      this.start(this.config);
    }
  }

  setTheme(theme) {
    if (this.config) this.config.theme = theme;
    document.documentElement.setAttribute("data-bf-theme", theme || "default");
  }

  setMask(enabled) {
    if (this.config) this.config.translationMask = Boolean(enabled);
    if (enabled) document.documentElement.setAttribute("data-bf-mask", "1");
    else document.documentElement.removeAttribute("data-bf-mask");
  }

  async translateSingleElement(el, config, scene = "mouseHover") {
    this.config = config;
    this.siteRule = this._resolveRule(config);
    const filterOpts = this._ruleFilterOpts();
    if (!el || isExcludedElement(el, filterOpts.excludeSelectors, filterOpts.stayOriginalSelectors, filterOpts)) return;
    this.ensureStyles();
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

  _registerShadowRoot(sr) {
    if (this.shadowRoots.has(sr)) return;
    this.shadowRoots.add(sr);
    this.ensureStyles(sr);
    this._applyGlobalRuleAdjustments([sr]);
    this.mo?.observe(sr, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["hidden", "aria-hidden", "style"],
    });
  }

  _syncAllRecordsToMode(mode) {
    for (const rec of this.records) {
      if (!rec.translated || !rec.el.isConnected) continue;
      this._applyRecordMode(rec, rec.forcedMode || mode);
    }
  }

  _clearClampTargets(rec) {
    if (rec?.clampTargets?.length) {
      for (const item of rec.clampTargets) {
        if (item?.el?.isConnected) {
          item.el.removeAttribute(item.attr);
        } else if (item?.isConnected) {
          item.removeAttribute("data-bf-clamp-unlocked");
          item.removeAttribute("data-bf-height-unlocked");
          item.removeAttribute("data-bf-nowrap-unlocked");
        }
      }
      rec.clampTargets = null;
    }
    if (rec?.el?.isConnected) {
      rec.el.removeAttribute("data-bf-clamp-unlocked");
      rec.el.removeAttribute("data-bf-height-unlocked");
      rec.el.removeAttribute("data-bf-nowrap-unlocked");
    }
  }

  _measureAncestorsBefore(el) {
    const metrics = new Map();
    if (!el || typeof getComputedStyle !== "function") return metrics;
    if (this.siteRule?.mixedMode?.enable === false) return metrics;
    const stopTags = new Set(["BODY", "HTML", "MAIN", "NAV", "ASIDE", "HEADER", "FOOTER"]);
    let cur = el;
    for (let depth = 0; depth < 5 && cur && cur.nodeType === 1 && !stopTags.has(cur.tagName); depth++) {
      try {
        const cs = getComputedStyle(cur);
        const clampRaw = cs.webkitLineClamp || cs.lineClamp || "";
        const clamped = Boolean(
          clampRaw && clampRaw !== "none" && clampRaw !== "unset" && clampRaw !== "normal" && clampRaw !== "initial",
        );
        const overflowClippedCss =
          cs.overflowY === "hidden" || cs.overflowY === "clip" || cs.overflow === "hidden" || cs.overflow === "clip";
        const nowrapClippedCss =
          cs.whiteSpace === "nowrap" &&
          (cs.textOverflow === "ellipsis" ||
            cs.textOverflow === "clip" ||
            cs.overflowX === "hidden" ||
            cs.overflowX === "clip" ||
            overflowClippedCss);
        const hadOverflow = cur.clientHeight > 0 && cur.scrollHeight > cur.clientHeight + 2;
        const hadHorizOverflow = cur.clientWidth > 0 && cur.scrollWidth > cur.clientWidth + 2;
        metrics.set(cur, { clamped, overflowClippedCss, nowrapClippedCss, hadOverflow, hadHorizOverflow });
      } catch {}
      const next = cur.parentElement;
      if (next) {
        cur = next;
      } else {
        const rn = cur.getRootNode?.();
        cur = rn?.host && rn.host.nodeType === 1 ? rn.host : null;
      }
    }
    return metrics;
  }

  _unlockTruncatedAncestors(rec, mode, beforeMetrics) {
    if (!beforeMetrics?.size || typeof getComputedStyle !== "function") return;
    if (this.siteRule?.mixedMode?.enable === false) return;
    const targets = [];
    for (const [cur, info] of beforeMetrics.entries()) {
      if (!cur?.isConnected) continue;
      if (info.clamped) {
        const shouldUnlockClamp =
          mode === "dual" ||
          (!info.hadOverflow && cur.clientHeight > 0 && cur.scrollHeight > cur.clientHeight + 2);
        if (shouldUnlockClamp) {
          cur.setAttribute("data-bf-clamp-unlocked", "1");
          targets.push({ el: cur, attr: "data-bf-clamp-unlocked" });
        }
      }
      if (
        info.nowrapClippedCss &&
        (mode === "dual" || !info.hadHorizOverflow) &&
        cur.clientWidth > 0 &&
        cur.clientWidth <= 900 &&
        cur.scrollWidth > cur.clientWidth + 2 &&
        !cur.closest?.("pre, code")
      ) {
        cur.setAttribute("data-bf-nowrap-unlocked", "1");
        targets.push({ el: cur, attr: "data-bf-nowrap-unlocked" });
      }
      if (
        info.overflowClippedCss &&
        !info.hadOverflow &&
        cur.clientHeight > 0 &&
        cur.clientHeight <= 240 &&
        cur.scrollHeight > cur.clientHeight + 2 &&
        !cur.querySelector?.("video, canvas, iframe")
      ) {
        cur.setAttribute("data-bf-height-unlocked", "1");
        targets.push({ el: cur, attr: "data-bf-height-unlocked" });
      }
    }
    if (targets.length) rec.clampTargets = targets;
  }

  _markPluginMutation(el) {
    if (!el || typeof el !== "object") return;
    const prev = this.pluginMutatedNodes.get(el) || 0;
    this.pluginMutatedNodes.set(el, prev + 1);
    setTimeout(() => {
      const cur = this.pluginMutatedNodes.get(el) || 0;
      if (cur <= 1) this.pluginMutatedNodes.delete(el);
      else this.pluginMutatedNodes.set(el, cur - 1);
    }, 0);
  }

  _isPluginMutation(node) {
    let cur = node;
    for (let depth = 0; depth < 12 && cur; depth++) {
      if (this.pluginMutatedNodes.get(cur) > 0) return true;
      if (cur.parentElement) cur = cur.parentElement;
      else if (cur.parentNode && cur.parentNode.nodeType === 1) cur = cur.parentNode;
      else {
        const rn = cur.getRootNode?.();
        cur = rn?.host && rn.host.nodeType === 1 ? rn.host : null;
      }
    }
    return false;
  }

  _readLiveElementText(el) {
    if (!el) return "";
    const parts = [];
    const walk = (n) => {
      if (!n) return;
      if (n.nodeType === 3) {
        parts.push(n.nodeValue || "");
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.classList?.contains(WRAPPER_CLASS) && !n.classList?.contains("bf-translation-only-fallback")) {
        return;
      }
      for (const ch of n.childNodes || []) walk(ch);
    };
    walk(el);
    return parts.join("").replace(/\s+/g, " ").trim();
  }

  _detachStaleRecord(rec) {
    if (!rec) return;
    if (rec.el) this._markPluginMutation(rec.el);
    if (rec.undoHighlights) {
      rec.undoHighlights();
      rec.undoHighlights = null;
    }
    if (rec.preFormattedAdded && rec.el?.classList) {
      rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
      rec.preFormattedAdded = false;
    }
    if (rec.inPlaceBackup) {
      for (const item of rec.inPlaceBackup.items || []) {
        // Restore only nodes that still hold our translated string; never clobber fresh host-mutated text!
        if (item.node?.isConnected && item.node.nodeValue === item.mapped) {
          item.node.nodeValue = item.original;
        }
      }
      for (const h of rec.inPlaceBackup.hiddenOriginals || []) {
        if (h.el?.isConnected && h.el.style) {
          h.el.style.display = h.prevDisplay;
        }
      }
      if (rec.inPlaceBackup.fallbackWrapper?.isConnected) {
        rec.inPlaceBackup.fallbackWrapper.remove();
      }
      if (rec.el?.isConnected) {
        if (rec.inPlaceBackup.prevLang === null) rec.el.removeAttribute("lang");
        else rec.el.setAttribute("lang", rec.inPlaceBackup.prevLang);
        if (rec.inPlaceBackup.addedTranslationOnlyAttr) {
          rec.el.removeAttribute("data-bf-translation-only");
        }
      }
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
    }
    this.records.delete(rec);
    if (rec.el) {
      if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
      this.trackedElements.delete(rec.el);
      this.elementCache.delete(rec.el);
    }
  }

  _revertRecord(rec) {
    if (rec?.el) this._markPluginMutation(rec.el);
    if (rec.undoHighlights) {
      rec.undoHighlights();
      rec.undoHighlights = null;
    }
    if (rec.preFormattedAdded && rec.el?.classList) {
      rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
      rec.preFormattedAdded = false;
    }
    if (rec.inPlaceBackup) {
      revertInPlaceTextReplacement(rec.el, rec.inPlaceBackup);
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
    }
  }

  _ruleFilterOpts() {
    const area = this._effectiveArea(this.config, this.siteRule);
    const isWholePage = area !== "main";
    return {
      excludeSelectors: isWholePage
        ? this.siteRule?.coreExcludeSelectors || this.siteRule?.excludeSelectors || []
        : this.siteRule?.excludeSelectors || [],
      stayOriginalSelectors: this.siteRule?.stayOriginalSelectors || [],
      extraInlineSelectors: this.siteRule?.extraInlineSelectors || [],
      extraBlockSelectors: this.siteRule?.extraBlockSelectors || [],
      ignoreRichSelectors: this.siteRule?.ignoreRichSelectors || [],
      stayOriginalTags: this.siteRule?.stayOriginalTags || [],
      allowNotranslate: Boolean(this.siteRule?.allowNotranslate),
      includeSelectors: !isWholePage ? this.siteRule?.selectors || [] : [],
    };
  }

  _attachEditHandler(targetEl, rec) {
    if (this.config?.enableEditTranslation === false || !targetEl) return;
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

      const commit = () => {
        targetEl.removeAttribute("contenteditable");
        targetEl.removeAttribute("data-bf-editing");
        const nextText = (targetEl.textContent || "").trim();
        if (nextText) {
          rec.translated = nextText;
          this.elementCache.set(rec.el, { key: rec.cacheKey, translated: nextText });
          saveEditOverride(rec.text, rec.targetLang, nextText);
        }
        targetEl.removeEventListener("blur", commit);
        targetEl.removeEventListener("keydown", onKey);
      };

      const onKey = (kev) => {
        if (kev.key === "Enter" && !kev.shiftKey) {
          kev.preventDefault();
          commit();
        } else if (kev.key === "Escape") {
          kev.preventDefault();
          targetEl.textContent = stripTags(rec.translated);
          targetEl.removeAttribute("contenteditable");
          targetEl.removeAttribute("data-bf-editing");
          targetEl.removeEventListener("blur", commit);
          targetEl.removeEventListener("keydown", onKey);
        }
      };

      targetEl.addEventListener("blur", commit);
      targetEl.addEventListener("keydown", onKey);
    });
  }

  _measureSourceLeafTypography(el) {
    try {
      if (typeof getComputedStyle !== "function") return null;
      const nodes = collectElementTextNodes(el, {
        ...this._ruleFilterOpts(),
        checkVisibility: el.isConnected !== false,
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

  _applyRecordMode(rec, mode) {
    if (!rec.el.isConnected || !rec.translated) return;
    this._markPluginMutation(rec.el);

    if (rec.undoHighlights) {
      rec.undoHighlights();
      rec.undoHighlights = null;
    }
    this._clearClampTargets(rec);
    if (rec.preFormattedAdded && rec.el?.classList) {
      rec.el.classList.remove("bf-preformatted", "bf-preserve-whitespace");
      rec.preFormattedAdded = false;
    }
    if (rec.inPlaceBackup) {
      revertInPlaceTextReplacement(rec.el, rec.inPlaceBackup);
      rec.inPlaceBackup = null;
    }
    if (rec.wrapper?.isConnected) {
      this._markPluginMutation(rec.el);
      rec.wrapper.remove();
      rec.wrapper = null;
    }

    const beforeMetrics = this._measureAncestorsBefore(rec.el);

    const highlightTerms =
      this.config?.aiRefined?.enabled &&
      this.config?.aiRefined?.showHighlights !== false &&
      this.articleContext?.terms
        ? this.articleContext.terms
        : null;

    if (mode === "translation") {
      rec.inPlaceBackup = applyInPlaceTextReplacement(
        rec.el,
        rec.translated,
        rec.preLines ? [] : rec.tagMap,
        rec.targetLang,
        document,
        this._ruleFilterOpts(),
      );
      if (rec.preLines && rec.el?.classList && !rec.el.classList.contains("bf-preformatted")) {
        rec.el.classList.add("bf-preformatted");
        rec.preFormattedAdded = true;
      }
      rec.el.setAttribute(TRANSLATED_ATTR, "1");
      this._unlockTruncatedAncestors(rec, "translation", beforeMetrics);
      if (highlightTerms && !rec.preLines) {
        const hl = applyTermHighlightsToElement(rec.el, highlightTerms);
        rec.undoHighlights = hl.undo;
      }
      rec.appliedLiveNorm = normalizeCompare(this._readLiveElementText(rec.el));
      return;
    }

    const wrapper = this._createWrapper(rec.targetLang);
    const inner = document.createElement("font");
    inner.className = "bf-translate-inner";
    if (rec.preLines) {
      inner.classList.add("bf-preformatted");
      inner.textContent = rec.translated;
    } else {
      if (rec.preserveNewlines || rec.translated.includes("\n")) {
        inner.classList.add("bf-preserve-whitespace");
      }
      if (rec.tagMap.length > 0) {
        inner.appendChild(renderTranslatedIntoFragment(rec.translated, rec.tagMap));
      } else {
        inner.textContent = stripTags(rec.translated);
      }
    }

    if (highlightTerms && !rec.preLines) {
      applyTermHighlightsToElement(inner, highlightTerms);
    }
    this._attachEditHandler(inner, rec);

    const hasCustomFontSize =
      Boolean(this.config?.translationFontSize?.trim()) && this.config.translationFontSize.trim() !== "inherit";
    const hasCustomLineHeight =
      Boolean(this.config?.translationLineHeight?.trim()) && this.config.translationLineHeight.trim() !== "inherit";
    if (!hasCustomFontSize && rec.sourceTypography?.differsFromContainer && rec.sourceTypography.fontSize) {
      inner.style.fontSize = rec.sourceTypography.fontSize;
      if (!hasCustomLineHeight && rec.sourceTypography.lineHeight && rec.sourceTypography.lineHeight !== "normal") {
        inner.style.lineHeight = rec.sourceTypography.lineHeight;
      }
      if (rec.sourceTypography.fontWeight) {
        inner.style.fontWeight = rec.sourceTypography.fontWeight;
      }
    }

    const putBefore = this.config?.translationPosition === "before";

    if (rec.isBlock || rec.preLines) {
      const blockWrap = document.createElement("font");
      blockWrap.className = "bf-translate-block-wrapper";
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
      if (putBefore) {
        inlineWrap.appendChild(inner);
        inlineWrap.appendChild(document.createTextNode(" "));
        wrapper.appendChild(inlineWrap);
        rec.el.insertBefore(wrapper, rec.el.firstChild);
      } else {
        inlineWrap.appendChild(document.createTextNode(" "));
        inlineWrap.appendChild(inner);
        wrapper.appendChild(inlineWrap);
        rec.el.appendChild(wrapper);
      }
    }

    rec.wrapper = wrapper;
    rec.el.setAttribute(TRANSLATED_ATTR, "1");
    this._unlockTruncatedAncestors(rec, "dual", beforeMetrics);
    rec.appliedLiveNorm = normalizeCompare(this._readLiveElementText(rec.el));
  }

  async _translatePageTitle(gen) {
    if (window !== window.top) return;
    const raw = (this.originalTitle ?? document.title ?? "").trim();
    if (!raw || raw.length < 2) return;
    if (isAlreadyTargetLanguage(raw, this.config?.targetLanguage, this.config?.translationLanguagePairs)) return;
    if (this.originalTitle === null) this.originalTitle = raw;

    try {
      const res = await this.rpcCall("translateBatch", {
        texts: [raw],
        providerId: this._effectiveProviderId(this.config, this.siteRule),
        pageUrl: location.href,
      });
      if (gen !== this.generation || !this.active) return;
      const t = (res?.translations?.[0] || "").trim();
      if (t && normalizeCompare(t) !== normalizeCompare(raw)) {
        this.translatedTitle = t;
        this._applyTitleDisplay();
      }
    } catch {}
  }

  _applyTitleDisplay() {
    if (!this.originalTitle || !this.translatedTitle) return;
    document.title =
      this._effectiveMode(this.config, this.siteRule) === "translation"
        ? this.translatedTitle
        : `${this.translatedTitle} | ${this.originalTitle}`;
  }

  _setupIntersectionObserver() {
    this.io?.disconnect();
    this.io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const batchEls = [];
        for (const entry of visible) {
          const el = entry.target;
          this.io?.unobserve(el);
          batchEls.push(el);
        }
        if (batchEls.length) this._enqueueElementsBatch(batchEls, { immediate: false });
      },
      { rootMargin: "320px 0px 320px 0px", threshold: 0.01 },
    );
  }

  _setupMutationObserver(roots) {
    this.mo?.disconnect();
    clearTimeout(this.moTimer);
    this.moTimer = null;
    this.moFirstQueuedAt = 0;
    const addedNodes = new Set();
    const dirtyWalkedElements = new Set();
    const moGen = this.generation;

    const getMoIgnoreSelectors = () => {
      const filterOpts = this._ruleFilterOpts();
      const baseExcludes = (filterOpts.excludeSelectors || []).filter(
        (s) => s !== ".notranslate" && s !== "[translate='no']",
      );
      return [...(this.siteRule?.mutationExcludeSelectors || []), ...baseExcludes];
    };

    const matchesMoIgnore = (el, selectors) => {
      if (!el || el.nodeType !== 1 || !selectors.length) return false;
      for (const sel of selectors) {
        try {
          if (el.matches?.(sel) || el.closest?.(sel)) return true;
        } catch {}
      }
      return false;
    };

    const flushMutations = async () => {
      this.moTimer = null;
      this.moFirstQueuedAt = 0;
      if (!this.active || moGen !== this.generation) return;
      await yieldToHostScheduler("background", 150);
      if (!this.active || moGen !== this.generation) return;
      const rawSnapshot = Array.from(addedNodes);
      addedNodes.clear();
      const dirtySnapshot = Array.from(dirtyWalkedElements);
      dirtyWalkedElements.clear();

      // Detect SPA/framework in-place text reuse inside already-translated containers (matching 1.35.4_0 dirty roots)
      const retranslateTargets = [];
      for (const dirtyEl of dirtySnapshot) {
        if (!dirtyEl?.isConnected) continue;
        if (
          dirtyEl.getAttribute?.("data-bf-editing") === "true" ||
          dirtyEl.querySelector?.('[data-bf-editing="true"]')
        ) {
          continue;
        }
        const rec = this.recordByEl.get(dirtyEl);
        if (!rec || !rec.translated) continue;
        const liveNorm = normalizeCompare(this._readLiveElementText(dirtyEl));
        const expectedTrans = normalizeCompare(rec.translated);
        const expectedOrig = normalizeCompare(rec.text);
        if (
          !liveNorm ||
          (rec.appliedLiveNorm && liveNorm === rec.appliedLiveNorm) ||
          liveNorm === expectedTrans ||
          liveNorm === expectedOrig
        ) {
          continue;
        }
        const count = this.retranslateCounts.get(dirtyEl) || 0;
        if (count >= 4) continue;
        this.retranslateCounts.set(dirtyEl, count + 1);
        this._detachStaleRecord(rec);
        retranslateTargets.push(dirtyEl);
      }

      // Filter disconnected / boundary-ancestor nodes FIRST, then deduplicate nested descendants.
      // Containers with an already-translated descendant (e.g. live chat lists or panels receiving
      // new sibling messages) remain eligible so collectTranslatableElementsAsync can skip walked
      // siblings while discovering newly added ones.
      const eligible = [...rawSnapshot, ...retranslateTargets].filter(
        (n) => n.isConnected && !hasTranslationBoundaryAncestor(n),
      );
      const snapshot = eligible.filter(
        (n) => !eligible.some((other) => other !== n && other.contains?.(n)),
      );
      if (snapshot.length) this._applyGlobalRuleAdjustments(snapshot);

      const area = this._effectiveArea(this.config, this.siteRule);
      const activeRoots = area === "main" ? resolveTranslationRoots(document, this.siteRule, "main") : null;
      const scanTargets = [];
      const seenTargets = new Set();
      const pushTarget = (t) => {
        if (t && t.isConnected && !seenTargets.has(t) && !hasTranslationBoundaryAncestor(t)) {
          seenTargets.add(t);
          scanTargets.push(t);
        }
      };

      for (const node of snapshot) {
        if (!activeRoots) {
          pushTarget(node);
          continue;
        }
        if (activeRoots.some((r) => r === node || r.contains(node))) {
          pushTarget(node);
          continue;
        }
        for (const r of activeRoots) {
          if (node.contains?.(r)) pushTarget(r);
        }
      }

      for (const target of scanTargets) {
        if (!this.active || moGen !== this.generation) return;
        if (!target.isConnected || hasTranslationBoundaryAncestor(target)) continue;
        const els = await collectTranslatableElementsAsync(target, this.siteRule, this.config?.targetLanguage, {
          translationArea: area,
          onShadowRoot: (sr) => this._registerShadowRoot(sr),
          configuredPairs: this.config?.translationLanguagePairs || [],
          enablePreLineTranslation: this.config?.enablePreLineTranslation !== false,
          lineBreakMaxTextCount: this.config?.lineBreakMaxTextCount || 0,
          strictSelectors: area === "main" && Boolean(this.siteRule?.selectors?.length),
          schedulerPriority: "background",
        });
        if (!this.active || moGen !== this.generation) return;
        if (this.immediateMode) this.enqueueImmediateElements(els);
        else for (const el of els) this._observeElement(el);
      }

      if ((addedNodes.size > 0 || dirtyWalkedElements.size > 0) && !this.moTimer && this.active && moGen === this.generation) {
        this.moFirstQueuedAt = Date.now();
        this.moTimer = setTimeout(flushMutations, 120);
      }
    };

    const scheduleFlush = () => {
      const now = Date.now();
      if (!this.moFirstQueuedAt) this.moFirstQueuedAt = now;
      const elapsed = now - this.moFirstQueuedAt;
      const maxWaitMs = 300;
      const debounceMs = 120;
      if (elapsed >= maxWaitMs) {
        if (!this.moTimer) {
          this.moTimer = setTimeout(flushMutations, 0);
        }
        return;
      }
      const remaining = Math.min(debounceMs, Math.max(16, maxWaitMs - elapsed));
      clearTimeout(this.moTimer);
      this.moTimer = setTimeout(flushMutations, remaining);
    };

    this.mo = new MutationObserver((mutations) => {
      if (!this.active || moGen !== this.generation) return;
      const moIgnore = getMoIgnoreSelectors();
      let addedAny = false;
      const queueNode = (node) => {
        if (!node || node.nodeType !== 1) return;
        if (!addedNodes.has(node)) {
          addedNodes.add(node);
          addedAny = true;
        }
      };

      for (const m of mutations) {
        if (m.type === "attributes") {
          const attrTarget = m.target;
          if (
            attrTarget?.nodeType === 1 &&
            attrTarget !== document.body &&
            attrTarget !== document.documentElement &&
            !hasTranslationBoundaryAncestor(attrTarget) &&
            !matchesMoIgnore(attrTarget, moIgnore)
          ) {
            if (m.attributeName === "style") {
              // O(1) guard: only rescan when an inline style previously hid this container (ignores 60fps transform/layout animations)
              if (HIDDEN_INLINE_STYLE_RE.test(m.oldValue || "") && !HIDDEN_INLINE_STYLE_RE.test(attrTarget.getAttribute("style") || "")) {
                queueNode(attrTarget);
              }
            } else if (!attrTarget.hasAttribute("hidden") && attrTarget.getAttribute("aria-hidden") !== "true") {
              queueNode(attrTarget);
            }
          }
          continue;
        }
        let hadAddedElement = false;
        let allInternal = m.addedNodes.length > 0;
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) {
            allInternal = false;
            continue;
          }
          if (
            node.id === "bilingual-flow-shadow-host" ||
            node.id === "bf-translate-selection" ||
            node.classList?.contains(INLINE_RUN_CLASS) ||
            node.classList?.contains(WRAPPER_CLASS)
          ) {
            continue;
          }
          allInternal = false;
          hadAddedElement = true;
          if (hasTranslationBoundaryAncestor(node)) continue;
          if (matchesMoIgnore(node, moIgnore)) continue;
          queueNode(node);
        }
        if (allInternal) continue;
        // Catch late React/Polymer hydration into an existing empty container (e.g. X tweetText / YouTube comment / Reddit post)
        // AND host JS in-place text updates inside an already-translated element (SPA DOM reuse).
        const tgt = m.target?.nodeType === 3 ? m.target.parentElement : m.target;
        if (tgt && tgt.nodeType === 1 && tgt !== document.body && tgt !== document.documentElement) {
          if (this._isPluginMutation(tgt)) continue;
          if (tgt.classList?.contains(WRAPPER_CLASS) || tgt.closest?.(`.${WRAPPER_CLASS}`)) continue;
          const walkedEl = tgt.hasAttribute?.(WALKED_ATTR) ? tgt : tgt.closest?.(`[${WALKED_ATTR}]`);
          if (walkedEl) {
            if (!dirtyWalkedElements.has(walkedEl)) {
              dirtyWalkedElements.add(walkedEl);
              addedAny = true;
            }
            continue;
          }
          if (!hasTranslationBoundaryAncestor(tgt) && !matchesMoIgnore(tgt, moIgnore)) {
            const activeArea = this._effectiveArea(this.config, this.siteRule);
            const ruleSelectors =
              activeArea === "main" && Array.isArray(this.siteRule?.selectors) ? this.siteRule.selectors : [];
            let matchedContainer = null;
            for (const sel of ruleSelectors) {
              try {
                const hit = tgt.closest?.(sel);
                if (hit) {
                  matchedContainer = hit;
                  break;
                }
              } catch {}
            }
            if (matchedContainer) {
              if (!hasTranslationBoundaryAncestor(matchedContainer) && !matchesMoIgnore(matchedContainer, moIgnore)) {
                queueNode(matchedContainer);
              }
            } else if (!hadAddedElement && !hasTranslationBoundaryDescendant(tgt)) {
              queueNode(tgt);
            }
          }
        }
      }
      if (!addedAny) return;
      scheduleFlush();
    });

    this.mo.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["hidden", "aria-hidden", "style"],
    });
  }

  _applyGlobalRuleAdjustments(roots = [document]) {
    const globalStyles = this.siteRule?.globalStyles;
    const initialAttrs = {
      ...(this.siteRule?.initialGlobalAttributes || {}),
      ...(this.siteRule?.globalAttributes || {}),
    };
    const hasStyles = globalStyles && typeof globalStyles === "object" && Object.keys(globalStyles).length > 0;
    const hasAttrs = Object.keys(initialAttrs).length > 0;
    if (!hasStyles && !hasAttrs) return;

    const queryTargets = (root, sel) => {
      const out = [];
      try {
        if (root.nodeType === 1 && root.matches?.(sel)) out.push(root);
        root.querySelectorAll?.(sel).forEach((el) => out.push(el));
      } catch {}
      return out;
    };

    for (const root of roots) {
      if (!root) continue;
      if (hasAttrs) {
        for (const [sel, attrMap] of Object.entries(initialAttrs)) {
          if (!attrMap || typeof attrMap !== "object") continue;
          for (const el of queryTargets(root, sel)) {
            let backed = this.appliedGlobalAttrKeys.get(el);
            if (!backed) {
              backed = new Set();
              this.appliedGlobalAttrKeys.set(el, backed);
            }
            for (const [attr, val] of Object.entries(attrMap)) {
              if (!backed.has(attr)) {
                backed.add(attr);
                const prev = el.hasAttribute(attr) ? el.getAttribute(attr) : null;
                this.globalAttrBackups.push({ el, attr, prev });
              }
              if (val === null || val === undefined) el.removeAttribute(attr);
              else el.setAttribute(attr, String(val));
            }
          }
        }
      }
      if (hasStyles) {
        for (const [sel, cssDecl] of Object.entries(globalStyles)) {
          if (!cssDecl || typeof cssDecl !== "string") continue;
          for (const el of queryTargets(root, sel)) {
            let applied = this.appliedGlobalStyleSelectors.get(el);
            if (!applied) {
              applied = new Set();
              this.appliedGlobalStyleSelectors.set(el, applied);
            }
            if (applied.has(sel)) continue;
            applied.add(sel);
            if (!this.globalStyleBackups.some((b) => b.el === el)) {
              const prevStyle = el.hasAttribute("style") ? el.getAttribute("style") : null;
              this.globalStyleBackups.push({ el, prevStyle });
            }
            const cur = (el.style?.cssText || "").trim();
            const sep = cur && !cur.endsWith(";") ? ";" : "";
            try {
              el.style.cssText = `${cur}${sep}${cssDecl}`;
            } catch {}
          }
        }
      }
    }
  }

  _revertGlobalRuleAdjustments() {
    for (let i = this.globalStyleBackups.length - 1; i >= 0; i--) {
      const { el, prevStyle } = this.globalStyleBackups[i];
      if (!el?.isConnected) continue;
      try {
        if (prevStyle === null) el.removeAttribute("style");
        else el.setAttribute("style", prevStyle);
      } catch {}
    }
    this.globalStyleBackups = [];
    this.appliedGlobalStyleSelectors = new WeakMap();

    for (let i = this.globalAttrBackups.length - 1; i >= 0; i--) {
      const { el, attr, prev } = this.globalAttrBackups[i];
      if (!el?.isConnected) continue;
      try {
        if (prev === null) el.removeAttribute(attr);
        else el.setAttribute(attr, prev);
      } catch {}
    }
    this.globalAttrBackups = [];
    this.appliedGlobalAttrKeys = new WeakMap();
  }

  _hasActiveRelation(el) {
    if (!el || el.nodeType !== 1) return true;
    return hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el);
  }

  _observeElement(el) {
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

  _createWrapper(targetLang) {
    const wrapper = document.createElement("font");
    wrapper.className = `notranslate ${WRAPPER_CLASS}`;
    wrapper.setAttribute("translate", "no");
    wrapper.setAttribute("lang", targetLang);
    if (RTL_LANGS.has(targetLang.split("-")[0])) {
      wrapper.setAttribute("dir", "rtl");
    }
    return wrapper;
  }

  _isBlockForDual(el, text) {
    if (el.classList?.contains(INLINE_RUN_CLASS)) {
      return (
        text.length >= (this.siteRule?.blockMinTextCount ?? 24) &&
        Boolean(el.nextElementSibling || el.previousElementSibling)
      );
    }
    if (this.siteRule?.extraInlineSelectors?.some((s) => { try { return el.matches?.(s); } catch { return false; } })) return false;
    if (this.siteRule?.extraBlockSelectors?.some((s) => { try { return el.matches?.(s); } catch { return false; } })) return true;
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
    if (el.tagName === "DIV" && text.length < (this.siteRule?.blockMinTextCount ?? 24)) return false;
    return true;
  }

  _cacheKeyFor(serializedText) {
    const providerId = this._effectiveProviderId(this.config, this.siteRule);
    return `${providerId}|${this.config?.targetLanguage || ""}|${this.config?.activeExpertId || ""}|${serializedText}`;
  }

  _prepareRecord(el, forcedMode = null, scene = "webpage", seenInBatch = null) {
    if (!el || !el.isConnected) return null;
    if (this.recordByEl.has(el)) return null;
    if (hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el)) return null;
    if (seenInBatch) {
      if (seenInBatch.has(el)) return null;
      seenInBatch.add(el);
    }

    const sourceTypography = this._measureSourceLeafTypography(el);
    const preserveNewlines =
      this.config?.enablePreLineTranslation !== false &&
      shouldPreserveElementNewlines(el, this.siteRule);
    const preLineActive =
      this.config?.enablePreLineTranslation !== false &&
      (this.siteRule?.isTransformPreTagNewLine === true || this.siteRule?.advanceTransformPreTagNewLine === true) &&
      isPreLikeElement(el, this.siteRule);

    let serializedText = "";
    let tagMap = [];
    let preLines = null;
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
      };
      ({ serializedText, tagMap } = useRich
        ? serializeInlineHtml(el, filterOpts)
        : { serializedText: (el.innerText || el.textContent || "").trim(), tagMap: [] });
    }

    const targetLang = this.config?.targetLanguage || "zh-CN";
    const plainSource = stripTags(serializedText).trim();
    const area = this._effectiveArea(this.config, this.siteRule);
    const rawMinLen = this.siteRule?.paragraphMinTextCount ?? 2;
    const minLen = area !== "main" ? Math.min(rawMinLen, 2) : rawMinLen;
    const minWordCount = area !== "main" ? 1 : Math.max(1, this.siteRule?.paragraphMinWordCount ?? 1);
    if (
      !serializedText ||
      plainSource.length < minLen ||
      (minWordCount > 1 && countEffectiveWords(plainSource) < minWordCount) ||
      isAlreadyTargetLanguage(plainSource, targetLang, this.config?.translationLanguagePairs || [])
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
    const cacheKey = this._cacheKeyFor(serializedText);
    return {
      mode,
      rec: {
        el,
        text: serializedText,
        preLines,
        preserveNewlines,
        tagMap,
        sourceTypography,
        targetLang,
        isBlock: this._isBlockForDual(el, serializedText),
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

  _enqueueElementsBatch(elements, { immediate = false, forcedMode = null, scene = "webpage" } = {}) {
    if (!elements?.length) return;
    // Phase 1: pure read-only preparation (avoids interleaved DOM spinner write -> getComputedStyle thrash)
    const prepared = [];
    const seenInBatch = new Set();
    for (const el of elements) {
      if (!el?.isConnected) continue;
      el.removeAttribute(QUEUED_ATTR);
      const item = this._prepareRecord(el, forcedMode, scene, seenInBatch);
      if (item) prepared.push(item);
    }
    if (!prepared.length) return;

    // Phase 2: write-only registration & spinner injection
    let queuedAny = false;
    let appliedCached = false;
    const cacheHitsToApply = [];
    for (const { rec, mode } of prepared) {
      if (!rec.el.isConnected || this.recordByEl.has(rec.el)) continue;
      rec.el.setAttribute(WALKED_ATTR, "1");
      this.records.add(rec);
      this.recordByEl.set(rec.el, rec);

      const editedOverride = loadEditOverride(rec.text, rec.targetLang);
      if (editedOverride) {
        rec.translated = editedOverride;
        this.elementCache.set(rec.el, { key: rec.cacheKey, translated: editedOverride });
        cacheHitsToApply.push({ rec, mode });
        continue;
      }

      const memHit = this.elementCache.get(rec.el);
      if (memHit && memHit.key === rec.cacheKey) {
        rec.translated = memHit.translated;
        if (normalizeCompare(rec.translated) !== normalizeCompare(rec.text)) {
          cacheHitsToApply.push({ rec, mode });
        }
        continue;
      }

      this._markPluginMutation(rec.el);
      const spinnerWrap = this._createWrapper(rec.targetLang);
      const spinner = document.createElement("span");
      spinner.className = "bf-translate-loading-spinner";
      spinnerWrap.appendChild(spinner);
      rec.el.appendChild(spinnerWrap);
      rec.wrapper = spinnerWrap;

      this.pendingQueue.push(rec);
      queuedAny = true;
    }

    for (const { rec, mode } of cacheHitsToApply) {
      this._applyRecordMode(rec, mode);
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

  _enqueueElement(el, immediate = false, forcedMode = null, scene = "webpage") {
    this._enqueueElementsBatch([el], { immediate, forcedMode, scene });
  }

  async _flushQueue() {
    if (!this.pendingQueue.length) return;
    const activeId = this._effectiveProviderId(this.config, this.siteRule);
    const providerCfg = this.config?.providers?.[activeId] || {};
    const batchSize = Math.max(1, Number(providerCfg.batchSize) || Number(this.config?.batchSize) || 4);
    const maxChars = Math.max(400, Number(providerCfg.maxCharsPerBatch) || Number(this.config?.maxCharsPerBatch) || 2400);

    const batches = [];
    let current = [];
    let chars = 0;

    while (this.pendingQueue.length > 0) {
      const rec = this.pendingQueue.shift();
      if (rec.gen !== this.generation || !rec.el.isConnected) continue;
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

    if (this.immediateMode) {
      const conc = Math.max(1, Math.min(8, Number(this.config?.immediateConcurrency) || 4));
      let idx = 0;
      const workers = Array.from({ length: Math.min(conc, batches.length) }, async () => {
        while (idx < batches.length) {
          const b = batches[idx++];
          if (b) await this._dispatchBatch(b);
        }
      });
      await Promise.all(workers);
      return;
    }

    await Promise.all(batches.map((batch) => this._dispatchBatch(batch)));
  }

  _sendBatch(payload, onPartial = null) {
    if (typeof chrome?.runtime?.connect === "function") {
      return new Promise((resolve, reject) => {
        const requestId = Math.random().toString(36).slice(2);
        let settled = false;
        let port = null;
        try {
          port = chrome.runtime.connect({ name: "translateStream" });
        } catch {
          this.rpcCall("translateBatch", payload).then(resolve, reject);
          return;
        }
        this.activePorts.add(port);

        const cleanup = () => {
          this.activePorts.delete(port);
          try { port.disconnect(); } catch {}
        };

        port.onMessage.addListener((msg) => {
          if (settled) return;
          if (msg?.type === "partial" && typeof onPartial === "function") {
            onPartial(msg.index, msg.text, msg.providerId);
            return;
          }
          if (msg?.type === "done") {
            settled = true;
            cleanup();
            resolve(msg.value);
          } else if (msg?.type === "error") {
            settled = true;
            cleanup();
            reject(new Error(msg.error || "Batch translation failed"));
          }
        });

        port.onDisconnect.addListener(() => {
          this.activePorts.delete(port);
          if (!settled) {
            settled = true;
            reject(new Error("Translation aborted"));
          }
        });

        port.postMessage({ type: "start", requestId, data: { ...payload, requestId } });
      });
    }
    return this.rpcCall("translateBatch", payload);
  }

  _commitTranslatedItem(rec, rawTranslated, currentMode, plainRetries) {
    if (!rec || rec.gen !== this.generation || !rec.el.isConnected) return;
    const translated = String(rawTranslated || "").trim();

    if (rec.wrapper?.isConnected) {
      this._markPluginMutation(rec.el);
      rec.wrapper.remove();
      rec.wrapper = null;
    }

    const origPlain = stripTags(rec.text).trim();
    const transPlain = stripTags(translated).trim();

    if (
      rec.tagMap.length > 0 &&
      !rec.retriedPlain &&
      origPlain.length >= 25 &&
      transPlain.length < Math.max(4, origPlain.length * 0.12)
    ) {
      const plainText = origPlain
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
      const plainRec = {
        ...rec,
        text: plainText,
        tagMap: [],
        retriedPlain: true,
      };
      this.records.delete(rec);
      this.records.add(plainRec);
      this.recordByEl.set(rec.el, plainRec);
      plainRetries.push(plainRec);
      return;
    }

    if (!transPlain || normalizeCompare(translated) === normalizeCompare(rec.text)) {
      this.records.delete(rec);
      if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
      return;
    }

    rec.translated = translated;
    rec.hasError = false;
    this.elementCache.set(rec.el, { key: rec.cacheKey, translated });
    this._applyRecordMode(rec, rec.forcedMode || currentMode);
  }

  async _dispatchBatch(batch) {
    const batchGen = batch[0]?.gen;
    if (batchGen !== this.generation) return;

    this.inFlightBatches += 1;
    this.onLoadingChange(true);
    this._notifyStats();

    try {
      const providerId = this._effectiveProviderId(this.config, this.siteRule);

      // Handle line-by-line pre-like element
      if (batch.length === 1 && batch[0].preLines) {
        const rec = batch[0];
        const lineTexts = rec.preLines.map((l) => l.text).filter(Boolean);
        const res = await this._sendBatch({
          texts: lineTexts,
          scene: rec.scene || "webpage",
          providerId,
          pageUrl: location.href,
          articleContext: this.articleContext,
        });
        if (batchGen !== this.generation || !rec.el.isConnected) return;
        if (rec.wrapper?.isConnected) {
          rec.wrapper.remove();
          rec.wrapper = null;
        }
        const joined = joinPreLikeTranslation(rec.preLines, res?.translations || []);
        rec.translated = joined;
        rec.hasError = false;
        if (res?.providerId) this.activeProviderUsed = res.providerId;
        this.elementCache.set(rec.el, { key: rec.cacheKey, translated: joined });
        this._applyRecordMode(rec, rec.forcedMode || this._effectiveMode(this.config, this.siteRule));
        return;
      }

      const currentMode = this._effectiveMode(this.config, this.siteRule);
      const streamedSet = new Set();
      const plainRetries = [];

      const res = await this._sendBatch(
        {
          texts: batch.map((b) => b.text),
          scene: batch[0]?.scene || "webpage",
          providerId,
          pageUrl: location.href,
          articleContext: this.articleContext,
        },
        (idx, partialText, partialProviderId) => {
          if (batchGen !== this.generation || idx < 0 || idx >= batch.length || streamedSet.has(idx)) return;
          streamedSet.add(idx);
          if (partialProviderId) this.activeProviderUsed = partialProviderId;
          this._commitTranslatedItem(batch[idx], partialText, currentMode, plainRetries);
          this._notifyStats();
        },
      );
      if (batchGen !== this.generation) return;
      if (res?.providerId) this.activeProviderUsed = res.providerId;

      const translations = res?.translations || [];
      batch.forEach((rec, idx) => {
        if (streamedSet.has(idx)) return;
        this._commitTranslatedItem(rec, translations[idx], currentMode, plainRetries);
      });

      if (plainRetries.length > 0 && batchGen === this.generation) {
        this._dispatchBatch(plainRetries);
      }
    } catch (err) {
      if (batchGen !== this.generation) return;
      const msg = err?.message || "翻译失败";
      batch.forEach((rec) => {
        if (!rec.el.isConnected) return;
        rec.hasError = true;
        if (!rec.wrapper?.isConnected) {
          rec.wrapper = this._createWrapper(rec.targetLang);
          rec.el.appendChild(rec.wrapper);
        }
        rec.wrapper.textContent = "";
        const retry = document.createElement("span");
        retry.className = "bf-translate-retry";
        retry.textContent = "↻";
        retry.title = `${msg}（点击重试）`;
        retry.addEventListener("click", (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          rec.hasError = false;
          rec.wrapper.textContent = "";
          const spinner = document.createElement("span");
          spinner.className = "bf-translate-loading-spinner";
          rec.wrapper.appendChild(spinner);
          this._dispatchBatch([rec]);
        });
        rec.wrapper.appendChild(retry);
      });
    } finally {
      this.inFlightBatches = Math.max(0, this.inFlightBatches - 1);
      if (this.inFlightBatches === 0) {
        this.onLoadingChange(false);
      }
      this._notifyStats();
    }
  }
}
