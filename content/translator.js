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
import { debugLog } from "../shared/debug.js";
import { detectPageLanguage } from "../shared/lang.js";
import { maskPiiText } from "../shared/pii-guard.js";
import {
  INLINE_RUN_CLASS,
  QUEUED_ATTR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  collectElementTextNodes,
  collectTranslatableElementsAsync,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isAlreadyTargetLanguage,
  isElementVisible,
  isExcludedElement,
  isInlineDisplayStyle,
  isPreLikeElement,
  isTranslatableText,
  joinPreLikeTranslation,
  renderTranslatedIntoFragment,
  resolveTranslationRoots,
  serializeInlineHtml,
  shouldPreserveElementNewlines,
  splitPreLikeText,
  stripPlaceholderTags,
  unwrapInlineRuns,
  waitForRuleSelectors,
  withStyleCache,
  yieldToHostScheduler,
} from "./dom-walker.js";
import {
  loadEditOverrideSync,
  preloadEditOverrides,
  saveEditOverride as persistEditOverride,
} from "./edit-store.js";
import { applyInPlaceTextReplacement, collectCleanTextNodes, revertInPlaceTextReplacement } from "./inplace-mapper.js";
import { clearClampTargets, collectUnlockActions, measureAncestorsBefore } from "./layout-unlocker.js";
import { StyleManager } from "./style-manager.js";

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

function normalizePlainLookup(str) {
  return String(str || "").replace(/\s+/g, " ").trim();
}

const SYNC_HYDRATE_SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "G", "PATH", "MATH", "CANVAS",
  "IFRAME", "VIDEO", "AUDIO", "IMG", "PICTURE", "INPUT", "TEXTAREA",
  "SELECT", "OPTION", "OBJECT", "EMBED", "HEAD", "META", "LINK", "TEMPLATE",
]);

export function saveEditOverride(sourceText, targetLang, editedText) {
  persistEditOverride(sourceText, targetLang, editedText);
}

export function loadEditOverride(sourceText, targetLang) {
  return loadEditOverrideSync(sourceText, targetLang);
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

  const escapeTermRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const SKIP_HIGHLIGHT_TAGS = new Set(["CODE", "PRE", "KBD", "VAR", "SCRIPT", "STYLE", "BUTTON"]);

  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === 1) {
      const tag = String(node.tagName || "").toUpperCase();
      if (
        node.classList?.contains("bf-term-highlight") ||
        node.classList?.contains("notranslate") ||
        node.getAttribute?.("translate") === "no" ||
        SKIP_HIGHLIGHT_TAGS.has(tag)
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
        const srcTrim = String(src).trim();
        if (srcTrim.length >= 3) {
          const isAsciiWord = /^[A-Za-z0-9]/.test(srcTrim) && /[A-Za-z0-9]$/.test(srcTrim);
          const re = new RegExp(
            isAsciiWord ? `(?<![A-Za-z0-9_])${escapeTermRe(srcTrim)}(?![A-Za-z0-9_])` : escapeTermRe(srcTrim),
            "i",
          );
          const m = re.exec(text);
          if (m) {
            idx = m.index;
            matched = m[0];
          }
        }
      }
      if (idx < 0 || !matched || !node.parentNode) continue;

      const parent = node.parentNode;
      const before = text.slice(0, idx);
      const after = text.slice(idx + matched.length);
      const inserted = [];
      let beforeNode = null;
      let afterNode = null;
      if (before) {
        beforeNode = doc.createTextNode(before);
        inserted.push(beforeNode);
      }
      const span = doc.createElement("span");
      span.className = "bf-term-highlight";
      span.setAttribute("data-term", String(src));
      span.title = `术语对照：${src} → ${tgt}`;
      span.textContent = matched;
      inserted.push(span);
      if (after) {
        afterNode = doc.createTextNode(after);
        inserted.push(afterNode);
      }

      const frag = doc.createDocumentFragment();
      for (const n of inserted) frag.appendChild(n);
      parent.replaceChild(frag, node);
      undoOps.push({ parent, origNode: node, inserted });
      highlightedOnce.add(targetStr);
      count += 1;
      if (beforeNode) walk(beforeNode);
      if (afterNode) walk(afterNode);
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
    this.activePorts = new Set();
    this.trackedElements = new Set();
    this.records = new Set();
    this.recordByEl = new Map();
    this.shadowRoots = new Set();
    this.elementCache = new WeakMap();
    this.textCache = new Map();
    this.plainTextCache = new Map();
    this._minCachedPlainLen = Infinity;
    this._maxCachedPlainLen = 0;
    this._cachedRuleSelectorRef = null;
    this._cachedCombinedRuleSelector = "";
    this._syncHydrating = false;
    this.pluginMutatedNodes = new WeakMap();
    this.retranslateCounts = new WeakMap();
    this._pendingUnlockQueue = [];
    this._unlockRafId = null;
    this._unlockMicrotaskQueued = false;
    this._lastPruneAt = 0;
    this.generation = 0;
    this.inFlightBatches = 0;
    this.originalTitle = null;
    this.translatedTitle = null;
    this.articleContext = null;
    this.activeProviderUsed = null;
    this.immediateMode = false;
    this.runtimeAreaOverride = null;
  }

  get styleInjectionMode() {
    return this.styleManager.styleInjectionMode;
  }

  get stylesInjected() {
    return this.styleManager.stylesInjected;
  }

  setRemoteRules(rules = []) {
    this.remoteRules = Array.isArray(rules) ? rules : [];
  }

  setGeneratedRules(rules = []) {
    this.generatedRules = Array.isArray(rules) ? rules : [];
  }

  /**
   * Extract a clean, PII-aware article body excerpt for SidePanel AI Chat grounded context.
   */
  getPageTextSnapshot(maxChars = 3000) {
    const area = this._effectiveArea(this.config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    const chunks = [];
    let total = 0;
    const cap = Math.max(400, Math.min(8000, Number(maxChars) || 3000));
    const pushText = (raw) => {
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
        pushText(b.innerText ?? b.textContent);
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

  getStats() {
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
    this.styleManager.ensureStyles(targetRoot, () => this.active || this.records.size > 0);
  }

  async ensureStylesAsync(targetRoot = null) {
    return this.styleManager.ensureStylesAsync(targetRoot);
  }

  _injectSiteCss() {
    this.styleManager.injectSiteAndCustomCss(this.siteRule, this.config, this.shadowRoots);
  }

  _syncRecordStyleAttrs(rec, theme, mask, position) {
    const targets = [];
    if (rec?.wrapper?.isConnected) targets.push(rec.wrapper);
    if (rec?.el?.isConnected && rec.el.hasAttribute("data-bf-translation-only")) targets.push(rec.el);
    for (const t of targets) {
      t.setAttribute("data-bf-theme", theme || "default");
      t.setAttribute("data-bf-position", position || "after");
      if (mask) t.setAttribute("data-bf-mask", "1");
      else t.removeAttribute("data-bf-mask");
    }
  }

  _syncAllRecordStyleAttrs() {
    const theme = this._effectiveTheme(this.config, this.siteRule);
    const mask = Boolean(this.config?.translationMask);
    const position = this.config?.translationPosition || "after";
    for (const rec of this.records) {
      this._syncRecordStyleAttrs(rec, theme, mask, position);
    }
  }

  _resolveRule(config) {
    return resolveMergedSiteRule(location.href, {
      generatedRules: this.generatedRules,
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
    this.siteRule = this._resolveRule(config);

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

  installUrlListener() {
    this._installSpaUrlListener();
  }

  _installSpaUrlListener() {
    if (this.urlUnsub || typeof window === "undefined") return;
    this._lastKnownHref = location.href;
    let timer = null;
    let pendingHref = "";

    const handleHrefTransition = (reason = "navigation") => {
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
      if (matchUrlPattern(nextHref, cfg.userBlockUrls)) {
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

      // Only do a full restore + restart when the matched site rule ID or translation area changed.
      // Staying on the same rule/area uses an incremental zero-flash transition so already-translated
      // nodes (and newly mounted nodes already translated by MutationObserver) NEVER flash back to original!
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

    const notifyIfChanged = (ev) => {
      const curHref = location.href;
      if (curHref === this._lastKnownHref) return;
      // Do NOT clear/starve an already-scheduled timer for the SAME pending URL;
      // busy SPAs (e.g. X.com) stream DOM mutations for 500ms+ after pushState/popstate.
      if (timer && pendingHref === curHref) return;
      const reason = ev?.detail?.method || ev?.type || "navigation";
      clearTimeout(timer);
      pendingHref = curHref;
      const delay = reason === "popstate" || reason === "navigatesuccess" ? 40 : 80;
      timer = setTimeout(() => handleHrefTransition(reason), delay);
    };
    this._notifyUrlChange = notifyIfChanged;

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

    let pendingNavType = null;
    const onNavigate = (ev) => {
      pendingNavType = ev?.navigationType === "replace" ? "replaceState" : ev?.navigationType || null;
    };
    const onNavigateSuccess = () => {
      const reason = pendingNavType || "navigatesuccess";
      pendingNavType = null;
      notifyIfChanged({ type: reason });
    };

    window.addEventListener("bf:urlchange", notifyIfChanged);
    window.addEventListener("popstate", notifyIfChanged);
    window.addEventListener("hashchange", notifyIfChanged);
    const navApi = typeof window.navigation?.addEventListener === "function" ? window.navigation : null;
    navApi?.addEventListener("navigate", onNavigate);
    navApi?.addEventListener("navigatesuccess", onNavigateSuccess);
    this.urlUnsub = () => {
      clearTimeout(timer);
      clearTimeout(this.spaRescanTimer);
      this._notifyUrlChange = null;
      window.removeEventListener("bf:urlchange", notifyIfChanged);
      window.removeEventListener("popstate", notifyIfChanged);
      window.removeEventListener("hashchange", notifyIfChanged);
      navApi?.removeEventListener("navigate", onNavigate);
      navApi?.removeEventListener("navigatesuccess", onNavigateSuccess);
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
          onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
          configuredPairs: this.config.translationLanguagePairs || [],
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

  async start(config, { immediateToEnd = false, articleContext = null } = {}) {
    if (this.active) this.restore();
    this.generation += 1;
    const gen = this.generation;
    this.config = config;
    this.siteRule = this._resolveRule(config);
    this.immediateMode = Boolean(immediateToEnd || config.translateToPageEndImmediately);
    debugLog(config, "translator", "start", { url: location.href, siteRule: this.siteRule?.id, immediateMode: this.immediateMode });
    await Promise.all([this.ensureStylesAsync(), preloadEditOverrides()]);
    if (gen !== this.generation) return;
    this._installSpaUrlListener();

    this.articleContext = articleContext || null;
    this.activeProviderUsed = this._effectiveProviderId(config, this.siteRule);
    this.active = true;
    this.skippedByPattern = 0;

    this.applyDocumentState(config);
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

    const area = this._effectiveArea(config, this.siteRule);
    const roots = resolveTranslationRoots(document, this.siteRule, area);
    this._applyGlobalRuleAdjustments([document, ...this.shadowRoots]);
    this._setupMutationObserver(roots);

    const walkStart = typeof performance !== "undefined" ? performance.now() : Date.now();
    const allCollected = [];
    let skippedTotal = 0;
    for (const root of roots) {
      const elements = await collectTranslatableElementsAsync(root, this.siteRule, config.targetLanguage, {
        translationArea: area,
        onShadowRoot: (sr) => this._registerShadowRoot(sr),
        onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
        onStats: (st) => {
          if (st?.skippedByPattern) skippedTotal += st.skippedByPattern;
        },
        configuredPairs: config.translationLanguagePairs || [],
        enablePreLineTranslation: config.enablePreLineTranslation !== false,
        lineBreakMaxTextCount: config.lineBreakMaxTextCount || 0,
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
      for (const item of elements) remaining.push(item);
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
    for (const timerId of this._stableDirtyTimers.values()) clearTimeout(timerId);
    this._stableDirtyTimers.clear();
    this._stableDirtySnapshots = new WeakMap();
    clearTimeout(this.spaRescanTimer);
    this.spaRescanTimer = null;
    if (this._cancelWaitForSelectors) {
      this._cancelWaitForSelectors();
      this._cancelWaitForSelectors = null;
    }
    if (this._unlockRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this._unlockRafId);
      this._unlockRafId = null;
    }
    this._pendingUnlockQueue = [];
    this._unlockMicrotaskQueued = false;
    this.pendingQueue = [];
    for (const port of this.activePorts) {
      try {
        port.postMessage({ type: "abort" });
        port.disconnect();
      } catch {}
    }
    this.activePorts.clear();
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

    const cleanRoot = (r) => {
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
    this._syncAllRecordStyleAttrs();
  }

  setMask(enabled) {
    if (this.config) this.config.translationMask = Boolean(enabled);
    if (enabled) document.documentElement.setAttribute("data-bf-mask", "1");
    else document.documentElement.removeAttribute("data-bf-mask");
    this._syncAllRecordStyleAttrs();
  }

  async translateSingleElement(el, config, scene = "mouseHover") {
    this.config = config;
    this.siteRule = this._resolveRule(config);
    const filterOpts = this._ruleFilterOpts();
    if (!el || isExcludedElement(el, filterOpts.excludeSelectors, filterOpts.stayOriginalSelectors, filterOpts)) return;
    await preloadEditOverrides();
    this.ensureStyles();
    const rn = el.getRootNode?.();
    if (rn && rn.host && rn !== document) {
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
      attributeFilter: ["hidden", "aria-hidden", "style", "class"],
    });
  }

  _syncAllRecordsToMode(mode) {
    const items = [];
    for (const rec of this.records) {
      if (!rec.translated || !rec.el.isConnected) continue;
      items.push({ rec, mode: rec.forcedMode || mode });
    }
    if (items.length) this._applyRecordsBatch(items, { useCachedBeforeMetrics: false });
  }

  _clearClampTargets(rec) {
    clearClampTargets(rec);
  }

  _measureAncestorsBefore(el, styleCache = null) {
    return measureAncestorsBefore(el, this.siteRule, styleCache);
  }

  _collectUnlockActions(mode, beforeMetrics, rec = null) {
    return collectUnlockActions(mode, beforeMetrics, this.siteRule, rec);
  }

  _markPluginMutation(el) {
    if (!el || typeof el !== "object") return;
    const prev = this.pluginMutatedNodes.get(el) || 0;
    this.pluginMutatedNodes.set(el, prev + 1);
    const release = () => {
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
      revertInPlaceTextReplacement(rec.el, rec.inPlaceBackup, { preserveHostMutations: true });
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
    this.records.delete(rec);
    if (rec.el) {
      this.resizeObserver?.unobserve?.(rec.el);
      this._observedResizeTargets.delete(rec.el);
      if (this.recordByEl.get(rec.el) === rec) this.recordByEl.delete(rec.el);
      this.trackedElements.delete(rec.el);
      this.elementCache.delete(rec.el);
    }
  }

  _pruneDisconnectedRecords(force = false) {
    const now = Date.now();
    if (!force && (this.records.size < 300 || now - this._lastPruneAt < 5000)) return;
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
    if (force && this.shadowRoots.size) {
      for (const sr of Array.from(this.shadowRoots)) {
        if (sr?.host && !sr.host.isConnected) this.shadowRoots.delete(sr);
      }
    }
  }

  _revertRecord(rec) {
    if (rec?.el) {
      this._markPluginMutation(rec.el);
      this.resizeObserver?.unobserve?.(rec.el);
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
      rec.el.removeAttribute("data-bf-theme");
      rec.el.removeAttribute("data-bf-position");
      rec.el.removeAttribute("data-bf-mask");
    }
  }

  _ruleFilterOpts() {
    const area = this._effectiveArea(this.config, this.siteRule);
    const isWholePage = area !== "main";
    return {
      excludeSelectors: isWholePage
        ? this.siteRule?.coreExcludeSelectors || this.siteRule?.excludeSelectors || []
        : this.siteRule?.excludeSelectors || [],
      excludeSelectorsRegexes: isWholePage ? [] : this.siteRule?.excludeSelectorsRegexes || [],
      stayOriginalSelectors: this.siteRule?.stayOriginalSelectors || [],
      extraInlineSelectors: this.siteRule?.extraInlineSelectors || [],
      extraBlockSelectors: this.siteRule?.extraBlockSelectors || [],
      ignoreRichSelectors: this.siteRule?.ignoreRichSelectors || [],
      stayOriginalTags: this.siteRule?.stayOriginalTags || [],
      removeStayOriginalTags: this.siteRule?.removeStayOriginalTags || [],
      skipIgnoreSelectors: this.siteRule?.skipIgnoreSelectors || [],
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
        targetEl.removeEventListener("blur", commit);
        targetEl.removeEventListener("keydown", onKey);
        targetEl.removeAttribute("contenteditable");
        targetEl.removeAttribute("data-bf-editing");
        const nextText = (targetEl.textContent || "").trim();
        if (nextText) {
          rec.translated = nextText;
          this.elementCache.set(rec.el, { key: rec.cacheKey, translated: nextText });
          this._putTextCache(rec.cacheKey, nextText, rec.rawTextNorm || rec.text, rec.el);
          saveEditOverride(rec.text, rec.targetLang, nextText);
        }
      };

      const onKey = (kev) => {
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
          if (rec.tagMap?.length > 0) {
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

  _measureSourceLeafTypography(el, { skipLayoutReads = false } = {}) {
    try {
      if (typeof getComputedStyle !== "function") return null;
      const nodes = collectElementTextNodes(el, {
        ...this._ruleFilterOpts(),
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

  _isDeferredRenderEnabled() {
    return Boolean(
      this.config?.enableDeferredRender === true || this.siteRule?.enableDeferredRender === true,
    );
  }

  _isNearViewport(el, marginPx = 800) {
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

  _setupDeferredRenderObserver() {
    this.deferredIo?.disconnect();
    this.deferredIo = null;
    if (typeof IntersectionObserver !== "function") return;
    this.deferredIo = new IntersectionObserver(
      (entries) => {
        if (!this.active) return;
        const ready = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          this.deferredIo?.unobserve(el);
          const rec = this.recordByEl.get(el);
          if (rec && rec.translated && rec.deferred) {
            rec.deferred = false;
            ready.push({ rec, mode: rec.forcedMode || this._effectiveMode(this.config, this.siteRule) });
          }
        }
        if (ready.length) {
          this._applyRecordsBatch(ready, { forceMount: true });
          this._notifyStats();
        }
      },
      { rootMargin: "800px 0px 800px 0px", threshold: 0.01 },
    );
  }

  _setupResizeObserver() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (typeof ResizeObserver !== "function") return;
    this.resizeObserver = new ResizeObserver((entries) => {
      if (!this.active) return;
      for (const entry of entries) {
        const meta = this._observedResizeTargets.get(entry.target);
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
        if (Math.abs(nextWidth - meta.lastWidth) <= 2) continue;
        meta.lastWidth = nextWidth;
        this._pendingResizeRecs.add(meta.rec);
      }
      if (this._pendingResizeRecs.size > 0 && this._resizeRafId === null && typeof requestAnimationFrame === "function") {
        this._resizeRafId = requestAnimationFrame(() => {
          this._resizeRafId = null;
          if (!this.active) return;
          const batch = Array.from(this._pendingResizeRecs);
          this._pendingResizeRecs.clear();
          const currentMode = this._effectiveMode(this.config, this.siteRule);
          // Temporarily remove existing unlock attributes before re-measuring natural overflow
          for (const rec of batch) {
            if (!rec.el?.isConnected || !rec.translated || !rec.clampTargets?.length) continue;
            for (const old of rec.clampTargets) {
              if (old.el?.isConnected) old.el.removeAttribute(old.attr);
            }
          }
          const nextBatch = [];
          for (const rec of batch) {
            if (!rec.el?.isConnected || !rec.translated) continue;
            const actions = this._collectUnlockActions(rec.forcedMode || currentMode, rec.beforeMetrics, rec);
            nextBatch.push({ rec, actions });
          }
          for (const { rec, actions } of nextBatch) {
            for (const item of actions) item.el.setAttribute(item.attr, "1");
            rec.clampTargets = actions.length ? actions : null;
          }
        });
      }
    });
  }

  _setupContentVisibilityListener() {
    if (this._cvListener) {
      document.removeEventListener("contentvisibilityautostatechange", this._cvListener, { capture: true });
      this._cvListener = null;
    }
    const gen = this.generation;
    this._cvListener = async (ev) => {
      if (!this.active || gen !== this.generation || ev?.skipped) return;
      const target = ev?.target;
      if (!target || target.nodeType !== 1 || !target.isConnected || hasTranslationBoundaryAncestor(target)) return;
      const area = this._effectiveArea(this.config, this.siteRule);
      const els = await collectTranslatableElementsAsync(target, this.siteRule, this.config?.targetLanguage, {
        translationArea: area,
        onShadowRoot: (sr) => this._registerShadowRoot(sr),
        onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
        configuredPairs: this.config?.translationLanguagePairs || [],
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

  _applyRecordsBatch(items, { useCachedBeforeMetrics = true, forceMount = false, skipLayoutReads = false } = {}) {
    if (!items?.length) return;
    const allActive = items.filter((it) => it?.rec?.el?.isConnected && it.rec.translated);
    if (!allActive.length) return;

    // Optional deferredRender for huge immediateToEnd pages: keep offscreen translations in memory
    // and mount wrappers lazily when IntersectionObserver reports them near the viewport.
    let activeItems = allActive;
    if (!forceMount && this._isDeferredRenderEnabled() && this.deferredIo) {
      const immediateItems = [];
      for (const it of allActive) {
        if (this._isNearViewport(it.rec.el)) {
          it.rec.deferred = false;
          immediateItems.push(it);
        } else {
          if (it.rec.inPlaceBackup) {
            revertInPlaceTextReplacement(it.rec.el, it.rec.inPlaceBackup);
            it.rec.inPlaceBackup = null;
          }
          if (it.rec.wrapper?.isConnected) {
            it.rec.wrapper.remove();
            it.rec.wrapper = null;
          }
          it.rec.deferred = true;
          this.deferredIo.observe(it.rec.el);
        }
      }
      activeItems = immediateItems;
      if (!activeItems.length) return;
    }

    // Phase A: write-only cleanup of previous state/spinners
    for (const { rec } of activeItems) {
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
    }

    // Phase B: reuse beforeMetrics captured cleanly during _prepareRecord (before spinner write)
    // to avoid forcing full-document :has() style recalcs on every arriving batch.
    // For translation-only mode, also pre-collect visible text nodes in Phase B so Phase C
    // never interleaves DOM text mutations with isElementVisible()/getComputedStyle() reads.
    const filterOpts = this._ruleFilterOpts();
    const needMeasure = activeItems.some((it) => !useCachedBeforeMetrics || !it.rec.beforeMetrics);
    const needInPlaceNodes = activeItems.some((it) => it.mode === "translation");
    const styleCache = needMeasure || needInPlaceNodes ? new WeakMap() : null;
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
          it.rec.sourceTypography = this._measureSourceLeafTypography(it.rec.el, { skipLayoutReads });
        }
        const beforeMetrics =
          useCachedBeforeMetrics && it.rec.beforeMetrics
            ? it.rec.beforeMetrics
            : skipLayoutReads && it.mode === "translation"
              ? new Map()
              : this._measureAncestorsBefore(it.rec.el, styleCache);
        const precollectedSourceNodes =
          it.mode === "translation" && it.rec.el?.isConnected
            ? collectCleanTextNodes(it.rec.el, {
                ...collectNodesOpts,
                checkVisibility: it.rec.el.isConnected !== false,
              })
            : null;
        return { ...it, beforeMetrics, precollectedSourceNodes };
      }),
    );

    const highlightTerms =
      this.config?.aiRefined?.enabled &&
      this.config?.aiRefined?.showHighlights !== false &&
      this.articleContext?.terms
        ? this.articleContext.terms
        : null;
    const hasCustomFontSize =
      Boolean(this.config?.translationFontSize?.trim()) && this.config.translationFontSize.trim() !== "inherit";
    const hasCustomLineHeight =
      Boolean(this.config?.translationLineHeight?.trim()) && this.config.translationLineHeight.trim() !== "inherit";
    const putBefore = this.config?.translationPosition === "before";

    // Phase C: write-only DOM rendering (zero style/layout reads between records)
    for (const { rec, mode, precollectedSourceNodes } of measured) {
      if (mode === "translation") {
        rec.inPlaceBackup = applyInPlaceTextReplacement(
          rec.el,
          rec.translated,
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
        this._syncRecordStyleAttrs(
          rec,
          this._effectiveTheme(this.config, this.siteRule),
          Boolean(this.config?.translationMask),
          this.config?.translationPosition || "after",
        );
        if (highlightTerms && !rec.preLines) {
          const hl = applyTermHighlightsToElement(rec.el, highlightTerms);
          rec.undoHighlights = hl.undo;
        }
        continue;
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
        const rawPrefix = this.siteRule?.wrapperPrefix;
        const rawSuffix = this.siteRule?.wrapperSuffix;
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
      this._syncRecordStyleAttrs(
        rec,
        this._effectiveTheme(this.config, this.siteRule),
        Boolean(this.config?.translationMask),
        this.config?.translationPosition || "after",
      );
    }

    // Phase D: coalesce clipped-ancestor overflow checks via microtask before the browser paints,
    // eliminating the 1-frame clipped -> snapped-open visual flash while still batching multi-record updates.
    const clippedItems = measured.filter((m) => m.beforeMetrics?.size > 0);
    if (clippedItems.length) {
      const gen = this.generation;
      for (const { rec, mode, beforeMetrics } of clippedItems) {
        this._pendingUnlockQueue.push({
          rec,
          mode: mode === "translation" ? "translation" : "dual",
          beforeMetrics,
          gen,
        });
      }
      if (typeof queueMicrotask === "function") {
        if (!this._unlockMicrotaskQueued) {
          this._unlockMicrotaskQueued = true;
          queueMicrotask(() => {
            this._unlockMicrotaskQueued = false;
            this._flushPendingUnlocks();
          });
        }
      } else {
        this._flushPendingUnlocks();
      }
    }

    // Record live normalized text (pure textNode read; no style/layout recalc)
    for (const { rec } of measured) {
      rec.appliedLiveNorm = normalizeCompare(this._readLiveElementText(rec.el));
    }
  }

  _flushPendingUnlocks() {
    if (!this._pendingUnlockQueue.length) return;
    const queue = this._pendingUnlockQueue;
    this._pendingUnlockQueue = [];
    // Phase 1: Pure DOM reads (collect unlock actions + current widths before mutating any attribute)
    const unlockBatch = [];
    for (const { rec, mode, beforeMetrics, gen } of queue) {
      if ((!this.active && !this.recordByEl.has(rec?.el)) || gen !== this.generation || !rec?.el?.isConnected) continue;
      const actions = this._collectUnlockActions(mode, beforeMetrics, rec);
      if (actions.length) {
        const needsObserve = Boolean(this.resizeObserver && !this._observedResizeTargets.has(rec.el));
        unlockBatch.push({ rec, actions, needsObserve });
      }
    }
    // Phase 2: Pure DOM writes (eliminates interleaved read/write layout thrashing)
    for (const { rec, actions, needsObserve } of unlockBatch) {
      for (const item of actions) item.el.setAttribute(item.attr, "1");
      rec.clampTargets = actions;
      if (needsObserve && rec.el?.isConnected) {
        this._observedResizeTargets.set(rec.el, { rec, lastWidth: null, initialized: false });
        this.resizeObserver.observe(rec.el);
      }
    }
  }

  _applyRecordMode(rec, mode) {
    this._applyRecordsBatch([{ rec, mode }]);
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

  _applyTitleDisplay() {
    if (!this.originalTitle || !this.translatedTitle) return;
    document.title =
      this._effectiveMode(this.config, this.siteRule) === "translation"
        ? this.translatedTitle
        : `${this.translatedTitle} | ${this.originalTitle}`;
  }

  _setupIntersectionObserver() {
    this.io?.disconnect();
    // When deferredRender is enabled in lazy mode, pre-fetch ~2 screens ahead (matching 1.36.5_0)
    const margin = this._isDeferredRenderEnabled() ? "160% 0px 160% 0px" : "320px 0px 320px 0px";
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
      { rootMargin: margin, threshold: 0.01 },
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
      if (!el || el.nodeType !== 1) return false;
      for (const sel of selectors) {
        try {
          if (el.matches?.(sel) || el.closest?.(sel)) return true;
        } catch {}
      }
      const containsExcludes = this.siteRule?.mutationExcludeContainsSelectors;
      if (Array.isArray(containsExcludes) && containsExcludes.length) {
        for (const sel of containsExcludes) {
          try {
            if (el.querySelector?.(sel)) return true;
          } catch {}
        }
      }
      return false;
    };

    let flushingMutations = false;
    const flushMutations = async () => {
      if (this.moTimer) {
        clearTimeout(this.moTimer);
        this.moTimer = null;
      }
      this.moFirstQueuedAt = 0;
      if (flushingMutations) return;
      if (!this.active || moGen !== this.generation) return;
      flushingMutations = true;
      try {
      await yieldToHostScheduler("background", 150);
      if (!this.active || moGen !== this.generation) return;
      const rawSnapshot = Array.from(addedNodes);
      addedNodes.clear();
      const dirtySnapshot = Array.from(dirtyWalkedElements);
      dirtyWalkedElements.clear();

      // Detect SPA/framework in-place text reuse inside already-translated containers (matching 1.35.4_0 dirty roots)
      // with optional `paragraphStableWindow` so streaming AI chats/live feeds settle before re-translating.
      const stableWindowMs =
        this.siteRule?.paragraphStableWindow === false
          ? 0
          : Math.max(0, Number(this.siteRule?.paragraphStableWindowMs ?? 220));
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
        const isTranslationOnly = Boolean(rec.inPlaceBackup);
        if (
          !liveNorm ||
          (rec.appliedLiveNorm && liveNorm === rec.appliedLiveNorm) ||
          liveNorm === expectedTrans ||
          (!isTranslationOnly && liveNorm === expectedOrig)
        ) {
          continue;
        }

        // If text changed again inside the stability window, defer until mutations stop for `stableWindowMs`
        if (stableWindowMs > 0) {
          const prevSnap = this._stableDirtySnapshots.get(dirtyEl);
          if (!prevSnap || prevSnap.text !== liveNorm) {
            this._stableDirtySnapshots.set(dirtyEl, { text: liveNorm, at: Date.now() });
            const existingTimer = this._stableDirtyTimers.get(dirtyEl);
            if (existingTimer) clearTimeout(existingTimer);
            const tId = setTimeout(() => {
              this._stableDirtyTimers.delete(dirtyEl);
              if (!this.active || moGen !== this.generation || !dirtyEl.isConnected) return;
              dirtyWalkedElements.add(dirtyEl);
              if (!flushingMutations) flushMutations();
            }, stableWindowMs);
            this._stableDirtyTimers.set(dirtyEl, tId);
            continue;
          }
          // Text is identical to snapshot captured >= stableWindowMs ago -> ready to retranslate
          this._stableDirtySnapshots.delete(dirtyEl);
        }

        // Sliding-window oscillation guard (max 6 retranslates per 10s) instead of a lifetime cap of 4,
        // so paginating through 5, 10, 50+ SPA pages that reuse DOM nodes never stalls.
        const now = Date.now();
        const prevWin = this.retranslateCounts.get(dirtyEl);
        const withinWindow = prevWin && now - prevWin.windowStart < 10000;
        const nextCount = withinWindow ? prevWin.count + 1 : 1;
        if (nextCount > 6) continue;
        this.retranslateCounts.set(dirtyEl, {
          count: nextCount,
          windowStart: withinWindow ? prevWin.windowStart : now,
        });
        this._detachStaleRecord(rec);
        retranslateTargets.push(dirtyEl);
      }

      // Filter disconnected / boundary-ancestor nodes FIRST, then deduplicate nested descendants in O(K * depth).
      const eligible = [...rawSnapshot, ...retranslateTargets].filter(
        (n) => n.isConnected && !hasTranslationBoundaryAncestor(n),
      );
      const eligibleSet = new Set(eligible);
      const snapshot = [];
      for (const n of eligibleSet) {
        let cur = n.parentElement;
        let nested = false;
        while (cur) {
          if (eligibleSet.has(cur)) {
            nested = true;
            break;
          }
          cur = cur.parentElement;
        }
        if (!nested) snapshot.push(n);
      }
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
          onHiddenSkipped: (el) => this.hiddenSkippedElements.add(el),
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
      } finally {
        flushingMutations = false;
        this._pruneDisconnectedRecords();
        if ((addedNodes.size > 0 || dirtyWalkedElements.size > 0) && !this.moTimer && this.active && moGen === this.generation) {
          this.moFirstQueuedAt = Date.now();
          this.moTimer = setTimeout(flushMutations, dirtyWalkedElements.size > 0 ? 16 : 120);
        }
      }
    };

    const scheduleFlush = () => {
      const now = Date.now();
      if (!this.moFirstQueuedAt) this.moFirstQueuedAt = now;
      const elapsed = now - this.moFirstQueuedAt;
      const debounceMs = Math.max(50, Number(this.siteRule?.mutationChangeDelay) || 120);
      const maxWaitMs = Math.max(debounceMs * 2, Number(this.siteRule?.domCheckTimeout) || 300);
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
      // Fallback URL transition check for main-world history.pushState/replaceState when Navigation API isn't fired
      if (typeof location !== "undefined" && this._lastKnownHref && location.href !== this._lastKnownHref) {
        this._notifyUrlChange?.({ type: "mutation-url-change" });
      }
      const moIgnore = getMoIgnoreSelectors();
      let addedAny = false;
      const syncAdded = [];
      const syncDirty = [];
      const queueNode = (node) => {
        if (!node || node.nodeType !== 1) return;
        if (!addedNodes.has(node)) {
          addedNodes.add(node);
          addedAny = true;
          syncAdded.push(node);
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
            if (m.attributeName === "class") {
              // O(1) WeakSet check: only re-scan class toggles on containers previously skipped as hidden
              // (catches CSS class-toggled Page 2 tabs/panels/drawers/modals with zero hover-animation overhead).
              if (
                this.hiddenSkippedElements.has(attrTarget) &&
                m.oldValue !== attrTarget.getAttribute("class")
              ) {
                this.hiddenSkippedElements.delete(attrTarget);
                queueNode(attrTarget);
              }
            } else if (m.attributeName === "style") {
              // O(1) guard: only rescan when an inline style previously hid this container (ignores 60fps transform/layout animations)
              if (HIDDEN_INLINE_STYLE_RE.test(m.oldValue || "") && !HIDDEN_INLINE_STYLE_RE.test(attrTarget.getAttribute("style") || "")) {
                this.hiddenSkippedElements.delete(attrTarget);
                queueNode(attrTarget);
              }
            } else if (!attrTarget.hasAttribute("hidden") && attrTarget.getAttribute("aria-hidden") !== "true") {
              this.hiddenSkippedElements.delete(attrTarget);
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
            node.id === "bf-selection-shadow-host" ||
            node.id === "bf-input-bar-host" ||
            node.id === "bf-translate-area-root" ||
            node.getAttribute?.("data-bf-search") === "1" ||
            node.classList?.contains("bf-br-segment") ||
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
              syncDirty.push(walkedEl);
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
      // Pre-paint synchronous cache hydration (runs inside the MutationObserver microtask BEFORE browser paint):
      // eliminates English-flash frames when SPA frameworks (e.g. X.com React) remount, recycle, or overwrite
      // tweets/posts whose translations are already in tab memory (`this.textCache`).
      if (syncAdded.length > 0 || syncDirty.length > 0) {
        this._syncHydrateCachedMutations(syncAdded, syncDirty, dirtyWalkedElements);
      }
      if (addedNodes.size > 0 || dirtyWalkedElements.size > 0) {
        scheduleFlush();
      }
    });

    const moOpts = {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["hidden", "aria-hidden", "style", "class"],
    };
    const limitSelectors = this.siteRule?.mutationObserverLimitTargetSelectors;
    let observedTargets = [];
    if (Array.isArray(limitSelectors) && limitSelectors.length > 0) {
      for (const sel of limitSelectors) {
        try {
          document.querySelectorAll(sel).forEach((el) => observedTargets.push(el));
        } catch {}
      }
    }
    this._observedBody = document.body || document.documentElement;
    if (observedTargets.length > 0) {
      for (const t of new Set(observedTargets)) this.mo.observe(t, moOpts);
    } else if (this._observedBody) {
      this.mo.observe(this._observedBody, moOpts);
    }

    // Watch document.documentElement for full <body> replacement (Turbo / Turbolinks / HTMX / PJAX — matching official 1.36.5_0)
    this.bodyReplacementObserver?.disconnect();
    this.bodyReplacementObserver = null;
    if (document.documentElement && typeof MutationObserver === "function") {
      this.bodyReplacementObserver = new MutationObserver(() => {
        if (!this.active || moGen !== this.generation) return;
        if (document.body && this._observedBody && document.body !== this._observedBody) {
          this._observedBody = document.body;
          try {
            this.mo?.observe(document.body, moOpts);
          } catch {}
          this._rescanActivePage(moGen);
        }
      });
      try {
        this.bodyReplacementObserver.observe(document.documentElement, { childList: true });
      } catch {}
    }
  }

  _applyGlobalRuleAdjustments(roots = [document]) {
    this.styleManager.applyGlobalRuleAdjustments(this.siteRule, roots);
  }

  _revertGlobalRuleAdjustments() {
    this.styleManager.revertGlobalRuleAdjustments();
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

  _cacheKeyPrefix() {
    const providerId = this._effectiveProviderId(this.config, this.siteRule);
    return `${providerId}|${this.config?.targetLanguage || ""}|${this.config?.activeExpertId || ""}|`;
  }

  _cacheKeyFor(serializedText) {
    return `${this._cacheKeyPrefix()}${serializedText}`;
  }

  _getTextCache(key) {
    if (!key || this.config?.enableCache === false) return null;
    const hit = this.textCache.get(key);
    if (hit === undefined) return null;
    this.textCache.delete(key);
    this.textCache.set(key, hit);
    return hit;
  }

  _indexPlainTextCache(prefix, plainText, tagName = "") {
    const norm = normalizePlainLookup(plainText);
    if (!norm) return;
    const pKey = `${prefix}${norm}`;
    let entry = this.plainTextCache.get(pKey);
    if (entry) {
      this.plainTextCache.delete(pKey);
      if (tagName) entry.tags.add(tagName);
      this.plainTextCache.set(pKey, entry);
    } else {
      const tags = new Set();
      if (tagName) tags.add(tagName);
      this.plainTextCache.set(pKey, { tags });
      if (norm.length < this._minCachedPlainLen) this._minCachedPlainLen = norm.length;
      if (norm.length > this._maxCachedPlainLen) this._maxCachedPlainLen = norm.length;
      if (this.plainTextCache.size > 3000) {
        const oldest = this.plainTextCache.keys().next().value;
        if (oldest !== undefined) this.plainTextCache.delete(oldest);
      }
    }
  }

  _putTextCache(key, translated, rawTextNorm = null, el = null) {
    if (!key || !translated || this.config?.enableCache === false) return;
    if (this.textCache.has(key)) this.textCache.delete(key);
    this.textCache.set(key, translated);
    if (this.textCache.size > 2000) {
      const oldest = this.textCache.keys().next().value;
      if (oldest !== undefined) this.textCache.delete(oldest);
    }
    const prefix = this._cacheKeyPrefix();
    const tagName = el?.tagName ? String(el.tagName).toUpperCase() : "";
    if (rawTextNorm) this._indexPlainTextCache(prefix, rawTextNorm, tagName);
    if (key.startsWith(prefix)) {
      const serializedPart = key.slice(prefix.length);
      const strippedPlain = normalizePlainLookup(stripTags(serializedPart));
      if (strippedPlain && strippedPlain !== rawTextNorm) {
        this._indexPlainTextCache(prefix, strippedPlain, tagName);
      }
    }
  }

  _getPlainTextCacheEntry(prefix, rawText) {
    if (this.plainTextCache.size === 0 || !rawText) return null;
    const len = rawText.length;
    if (len < this._minCachedPlainLen) return null;
    // Fast skip for huge wrapper containers (e.g. <section> wrapping 25 tweets) without running whitespace regex
    if (this._maxCachedPlainLen > 0 && len > this._maxCachedPlainLen * 2 + 64) return null;
    const norm = normalizePlainLookup(rawText);
    if (!norm || norm.length < this._minCachedPlainLen || norm.length > this._maxCachedPlainLen) return null;
    return this.plainTextCache.get(`${prefix}${norm}`) || null;
  }

  _getCombinedRuleSelector() {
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

  /**
   * Synchronous zero-layout-read pre-paint cache hydration inside the MutationObserver microtask.
   * Discovers cached elements via O(1) `plainTextCache` lookup + single-pass CSS selector / tag-guided DFS
   * without calling `getBoundingClientRect()`, `innerText`, `checkVisibility()`, or `clientHeight`/`scrollHeight`,
   * then replaces all cache hits in one write batch BEFORE the browser paints Frame 1.
   * Eliminates English flashes AND vertical layout bounce on SPA Back/Forward/remount/recycle.
   */
  _syncHydrateCachedMutations(addedList, dirtyList, dirtyWalkedSet = null) {
    if (
      this._syncHydrating ||
      !this.active ||
      this.config?.enableCache === false ||
      this.textCache.size === 0 ||
      this.plainTextCache.size === 0
    ) {
      return;
    }
    this._syncHydrating = true;
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const SELECTOR_BUDGET_MS = 24;
    const DFS_BUDGET_MS = 10;
    const MAX_HITS = 120;
    const MAX_WALKED_NODES = 3200;
    const hitsToApply = [];
    const currentMode = this._effectiveMode(this.config, this.siteRule);
    const cachePrefix = this._cacheKeyPrefix();
    const seenPrepared = new Set();
    const styleCache = new WeakMap();
    const filterOpts = this._ruleFilterOpts();
    const preLineEnabled =
      this.config?.enablePreLineTranslation !== false &&
      (this.siteRule?.isTransformPreTagNewLine === true || this.siteRule?.advanceTransformPreTagNewLine === true);

    const tryHydrateCandidate = (el) => {
      if (!el?.isConnected || this.recordByEl.has(el) || this._hasActiveRelation(el)) return false;
      const isPreLike = preLineEnabled && isPreLikeElement(el, this.siteRule);
      if (
        isExcludedElement(el, filterOpts.excludeSelectors, filterOpts.stayOriginalSelectors, {
          allowPre: isPreLike,
          excludeSelectorsRegexes: filterOpts.excludeSelectorsRegexes,
          allowNotranslate: filterOpts.allowNotranslate,
          includeSelectors: filterOpts.includeSelectors,
          skipIgnoreSelectors: filterOpts.skipIgnoreSelectors,
        })
      ) {
        return false;
      }
      if (!isElementVisible(el, { checkAncestors: true, styleCache, skipLayoutReads: true })) {
        this.hiddenSkippedElements.add(el);
        return false;
      }
      const item = this._prepareRecord(el, null, "webpage", seenPrepared, styleCache, { skipLayoutReads: true });
      if (!item) return false;
      const { rec, mode } = item;
      const cached = loadEditOverride(rec.text, rec.targetLang) || this._getTextCache(rec.cacheKey);
      if (!cached) return false;

      // IMPORTANT: Do NOT mutate DOM attributes (like WALKED_ATTR) here during the Read phase!
      // Deferring all attribute/text writes to Phase 2 prevents N full-document style recalcs across N tweets.
      rec.translated = cached;
      hitsToApply.push({ rec, mode, isNew: true });
      return true;
    };

    try {
      withStyleCache(() => {
        // Part A: If host framework overwrote an existing translated node back to its exact original text
        // OR recycled a virtualized DOM node with a DIFFERENT already-cached text, hydrate synchronously before paint.
        for (const dirtyEl of dirtyList) {
          if (!dirtyEl?.isConnected) continue;
          if (
            dirtyEl.getAttribute?.("data-bf-editing") === "true" ||
            dirtyEl.querySelector?.('[data-bf-editing="true"]')
          ) {
            continue;
          }
          const rec = this.recordByEl.get(dirtyEl);
          if (!rec || !rec.translated) continue;
          const liveText = this._readLiveElementText(dirtyEl);
          const liveNorm = normalizeCompare(liveText);
          const expectedOrig = normalizeCompare(rec.text);
          const expectedTrans = normalizeCompare(rec.translated);
          if (!liveNorm || liveNorm === expectedTrans) continue;

          const now = Date.now();
          const prevWin = this.retranslateCounts.get(dirtyEl);
          const withinWindow = prevWin && now - prevWin.windowStart < 10000;
          const nextCount = withinWindow ? prevWin.count + 1 : 1;
          if (nextCount > 6) continue;

          if (rec.inPlaceBackup && liveNorm === expectedOrig) {
            this.retranslateCounts.set(dirtyEl, {
              count: nextCount,
              windowStart: withinWindow ? prevWin.windowStart : now,
            });
            rec.inPlaceBackup = null;
            hitsToApply.push({ rec, mode: rec.forcedMode || currentMode });
            dirtyWalkedSet?.delete(dirtyEl);
            continue;
          }

          // Recycled DOM node carrying a different cached text (common in virtualized SPA feeds)
          if (this._getPlainTextCacheEntry(cachePrefix, liveText)) {
            this.retranslateCounts.set(dirtyEl, {
              count: nextCount,
              windowStart: withinWindow ? prevWin.windowStart : now,
            });
            this._detachStaleRecord(rec);
            if (tryHydrateCandidate(dirtyEl)) {
              dirtyWalkedSet?.delete(dirtyEl);
            }
          }
        }

        // Part B: Newly mounted subtrees whose leaf blocks already exist in `this.textCache`
        if (addedList.length > 0) {
          const eligible = addedList.filter((n) => n?.isConnected && !hasTranslationBoundaryAncestor(n));
          if (eligible.length > 0) {
            const eligibleSet = new Set(eligible);
            const deduped = [];
            for (const n of eligibleSet) {
              let cur = n.parentElement;
              let nested = false;
              while (cur) {
                if (eligibleSet.has(cur)) {
                  nested = true;
                  break;
                }
                cur = cur.parentElement;
              }
              if (!nested) deduped.push(n);
            }

            const area = this._effectiveArea(this.config, this.siteRule);
            const activeRoots =
              area === "main" ? resolveTranslationRoots(document, this.siteRule, "main", { skipLayoutReads: true }) : null;
            const scanTargets = [];
            const seenTargets = new Set();
            const pushTarget = (t) => {
              if (t && t.isConnected && !seenTargets.has(t) && !hasTranslationBoundaryAncestor(t)) {
                seenTargets.add(t);
                scanTargets.push(t);
              }
            };
            for (const node of deduped) {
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

            const combinedSel = this._getCombinedRuleSelector();
            const hasRuleSelectors = Boolean(combinedSel);
            const INLINE_HYDRATE_TAGS = new Set(["SPAN", "A", "STRONG", "EM", "B", "I", "SMALL", "MARK"]);
            const expandedTargets = [];
            const expandedSeen = new Set();
            const pushExpanded = (t) => {
              if (t && t.isConnected && !expandedSeen.has(t) && !hasTranslationBoundaryAncestor(t)) {
                expandedSeen.add(t);
                expandedTargets.push(t);
              }
            };
            for (const t of scanTargets) {
              if (hasRuleSelectors) {
                try {
                  const ruleAncestor = t.closest?.(combinedSel);
                  if (ruleAncestor && !hasTranslationBoundaryAncestor(ruleAncestor)) {
                    pushExpanded(ruleAncestor);
                    continue;
                  }
                } catch {}
              }
              const tTag = String(t.tagName || "").toUpperCase();
              if (
                INLINE_HYDRATE_TAGS.has(tTag) &&
                t.parentElement &&
                t.parentElement !== document.body &&
                t.parentElement !== document.documentElement &&
                !hasTranslationBoundaryAncestor(t.parentElement)
              ) {
                pushExpanded(t.parentElement);
                continue;
              }
              pushExpanded(t);
            }

            const candidateSet = new Set();
            const candidates = [];
            const addCandidate = (el) => {
              if (!el || candidateSet.has(el)) return;
              candidateSet.add(el);
              candidates.push(el);
            };

            const hasDirectNonEmptyTextNode = (node) => {
              for (let c = node.firstChild; c; c = c.nextSibling) {
                if (c.nodeType === 3 && (c.nodeValue || "").trim().length > 0) return true;
              }
              return false;
            };

            let walkedNodes = 0;
            const collectCachedByDfs = (rootNode) => {
              const stack = [rootNode];
              while (stack.length > 0) {
                if (walkedNodes >= MAX_WALKED_NODES || candidates.length >= MAX_HITS) break;
                if ((walkedNodes & 127) === 127) {
                  const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                  if (nowMs - startedAt > DFS_BUDGET_MS) break;
                }
                const el = stack.pop();
                walkedNodes += 1;
                if (!el || el.nodeType !== 1 || candidateSet.has(el)) continue;
                const tag = String(el.tagName || "").toUpperCase();
                if (SYNC_HYDRATE_SKIP_TAGS.has(tag)) continue;
                if (
                  el.hasAttribute?.(WALKED_ATTR) ||
                  el.hasAttribute?.(QUEUED_ATTR) ||
                  el.classList?.contains?.(WRAPPER_CLASS)
                ) {
                  continue;
                }
                const kids = el.children;
                const skipOwnTextCheck = Boolean(kids && kids.length > 6 && !hasDirectNonEmptyTextNode(el));
                if (!skipOwnTextCheck) {
                  const raw = el.textContent || "";
                  if (raw.length < this._minCachedPlainLen) continue;

                  const entry = this._getPlainTextCacheEntry(cachePrefix, raw);
                  if (entry) {
                    // Drill past outer wrapper elements (e.g. <div class="card"><div><p>text</p></div></div>)
                    // down to the exact matched rule selector or deepest element with identical normalized text,
                    // preferring a cached tag when an outer container wraps an inline <span> child.
                    let best = el;
                    let drilling = true;
                    while (drilling && best.children?.length > 0) {
                      drilling = false;
                      const bestNorm = normalizePlainLookup(best.textContent || "");
                      if (hasRuleSelectors) {
                        try {
                          if (best.matches?.(combinedSel)) break;
                        } catch {}
                      }
                      const bestTag = String(best.tagName || "").toUpperCase();
                      const bestMatchesCachedTag = entry.tags.size > 0 && entry.tags.has(bestTag);
                      for (const child of best.children) {
                        const cTag = String(child.tagName || "").toUpperCase();
                        if (SYNC_HYDRATE_SKIP_TAGS.has(cTag)) continue;
                        const cMatchesCachedTag = entry.tags.size > 0 && entry.tags.has(cTag);
                        // Stop at a cached block container (e.g. <div data-testid="tweetText">) rather than
                        // drilling into an inline phrasing child (e.g. <span>), while still drilling through
                        // block wrappers (e.g. <div> -> <div> -> <p>).
                        if (bestMatchesCachedTag && !cMatchesCachedTag && INLINE_HYDRATE_TAGS.has(cTag)) continue;
                        const cNorm = normalizePlainLookup(child.textContent || "");
                        if (cNorm === bestNorm) {
                          best = child;
                          drilling = true;
                          break;
                        }
                      }
                    }
                    addCandidate(best);
                    continue;
                  }
                }

                if (kids && kids.length > 0) {
                  for (let i = kids.length - 1; i >= 0; i--) {
                    stack.push(kids[i]);
                  }
                }
                if (el.shadowRoot && this.shadowRoots.has(el.shadowRoot)) {
                  const sKids = el.shadowRoot.children;
                  for (let i = sKids.length - 1; i >= 0; i--) {
                    stack.push(sKids[i]);
                  }
                }
              }
            };

            const collectFromSelectorScope = (scope) => {
              if (!scope || candidates.length >= MAX_HITS) return;
              try {
                if (scope.nodeType === 1 && scope.matches?.(combinedSel)) {
                  const entry = this._getPlainTextCacheEntry(cachePrefix, scope.textContent || "");
                  if (entry) addCandidate(scope);
                  else if (scope.children?.length > 0) collectCachedByDfs(scope);
                }
                const matched = scope.querySelectorAll?.(combinedSel);
                if (matched) {
                  for (let i = 0; i < matched.length; i++) {
                    if (candidates.length >= MAX_HITS) break;
                    const m = matched[i];
                    if (
                      m.hasAttribute?.(WALKED_ATTR) ||
                      m.hasAttribute?.(QUEUED_ATTR) ||
                      m.classList?.contains?.(WRAPPER_CLASS)
                    ) {
                      continue;
                    }
                    const entry = this._getPlainTextCacheEntry(cachePrefix, m.textContent || "");
                    if (entry) {
                      addCandidate(m);
                    } else if (m.children?.length > 0) {
                      collectCachedByDfs(m);
                    }
                  }
                }
              } catch {}
            };

            // Run C++ selector fast-path & hydrate those rule-matched candidates FIRST in both `main` and `all` modes
            // so heavy SPAs like X.com always hydrate all mounted tweets BEFORE any whole-page DFS runs.
            let preparedIdx = 0;
            const prepareNewCandidates = (budgetMs) => {
              while (preparedIdx < candidates.length && hitsToApply.length < MAX_HITS) {
                const checkMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (hitsToApply.length > 0 && checkMs - startedAt > budgetMs) break;
                tryHydrateCandidate(candidates[preparedIdx++]);
              }
            };

            if (hasRuleSelectors) {
              for (const target of expandedTargets) {
                const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (nowMs - startedAt > SELECTOR_BUDGET_MS || candidates.length >= MAX_HITS) break;
                collectFromSelectorScope(target);
                if (this.shadowRoots.size > 0) {
                  for (const sr of this.shadowRoots) {
                    if (sr?.host && (sr.host === target || target.contains?.(sr.host))) {
                      collectFromSelectorScope(sr);
                    }
                  }
                }
              }
              prepareNewCandidates(SELECTOR_BUDGET_MS);
            }

            if (area !== "main" || !hasRuleSelectors) {
              for (const target of expandedTargets) {
                const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (nowMs - startedAt > DFS_BUDGET_MS || candidates.length >= MAX_HITS || walkedNodes >= MAX_WALKED_NODES) {
                  break;
                }
                collectCachedByDfs(target);
              }
              prepareNewCandidates(hasRuleSelectors ? SELECTOR_BUDGET_MS : DFS_BUDGET_MS + 6);
            }
          }
        }
      });

      if (hitsToApply.length > 0) {
        // Phase 2 (Write-Only): register all new records and set WALKED_ATTR together AFTER all style reads finished.
        const toRender = [];
        for (const item of hitsToApply) {
          const { rec } = item;
          if (!rec?.el?.isConnected) continue;
          if (item.isNew) {
            if (this.recordByEl.has(rec.el)) continue;
            this._markPluginMutation(rec.el);
            rec.el.setAttribute(WALKED_ATTR, "1");
            this.records.add(rec);
            this.recordByEl.set(rec.el, rec);
            this.elementCache.set(rec.el, { key: rec.cacheKey, translated: rec.translated });
            if (normalizeCompare(rec.translated) === normalizeCompare(rec.text)) continue;
          }
          toRender.push(item);
        }
        if (toRender.length > 0) {
          this._applyRecordsBatch(toRender, { useCachedBeforeMetrics: true, skipLayoutReads: true });
          this._notifyStats();
        }
      }
    } finally {
      this._syncHydrating = false;
    }
  }

  _prepareRecord(el, forcedMode = null, scene = "webpage", seenInBatch = null, styleCache = null, { skipLayoutReads = false } = {}) {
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
        skipLayoutReads,
      };
      ({ serializedText, tagMap } = useRich
        ? serializeInlineHtml(el, filterOpts)
        : { serializedText: (skipLayoutReads ? el.textContent || "" : el.innerText || el.textContent || "").trim(), tagMap: [] });
    }

    const targetLang = this.config?.targetLanguage || "zh-CN";
    const plainSource = stripTags(serializedText).trim();
    const area = this._effectiveArea(this.config, this.siteRule);
    const rawMinLen = this.siteRule?.paragraphMinTextCount ?? 2;
    const minLen = area !== "main" ? Math.min(rawMinLen, 2) : rawMinLen;
    const minWordCount = area !== "main" ? 1 : Math.max(1, this.siteRule?.paragraphMinWordCount ?? 1);
    const noTranslateRegexes = [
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
      .filter(Boolean);
    const skipLangCheck =
      this.siteRule?.detectParagraphLanguage === false || this.siteRule?.sameLangCheck === false;
    if (
      !serializedText ||
      !isTranslatableText(plainSource, minLen, noTranslateRegexes, minWordCount) ||
      (!skipLangCheck && isAlreadyTargetLanguage(plainSource, targetLang, this.config?.translationLanguagePairs || []))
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
      skipLayoutReads && mode === "translation" ? new Map() : this._measureAncestorsBefore(el, styleCache);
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

  _enqueueElementsBatch(elements, { immediate = false, forcedMode = null, scene = "webpage" } = {}) {
    if (!elements?.length) return;
    // Phase 1: pure read-only preparation with shared WeakMap style cache
    const prepared = [];
    const seenInBatch = new Set();
    const prepareStyleCache = new WeakMap();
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
        if (normalizeCompare(rec.translated) !== normalizeCompare(rec.text)) {
          cacheHitsToApply.push({ rec, mode });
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
      this.inFlightBatches += 1;
      this.onLoadingChange(true);
      try {
        const workers = Array.from({ length: Math.min(conc, batches.length) }, async () => {
          while (idx < batches.length) {
            const b = batches[idx++];
            if (b) await this._dispatchBatch(b);
          }
        });
        await Promise.all(workers);
      } finally {
        this.inFlightBatches = Math.max(0, this.inFlightBatches - 1);
        if (this.inFlightBatches === 0) this.onLoadingChange(false);
        this._notifyStats();
      }
      return;
    }

    const lazyConc = Math.min(6, batches.length);
    if (batches.length <= lazyConc) {
      await Promise.all(batches.map((batch) => this._dispatchBatch(batch)));
      return;
    }
    let lazyIdx = 0;
    const lazyWorkers = Array.from({ length: lazyConc }, async () => {
      while (lazyIdx < batches.length) {
        const b = batches[lazyIdx++];
        if (b) await this._dispatchBatch(b);
      }
    });
    await Promise.all(lazyWorkers);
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

  _commitTranslatedItem(rec, rawTranslated, currentMode, plainRetries, applyQueue = null) {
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
    this._putTextCache(rec.cacheKey, translated, rec.rawTextNorm, rec.el);
    const targetMode = rec.forcedMode || currentMode;
    if (applyQueue) applyQueue.push({ rec, mode: targetMode });
    else this._applyRecordMode(rec, targetMode);
  }

  async _dispatchBatch(batch) {
    const batchGen = batch[0]?.gen;
    if (batchGen !== this.generation) return;

    this.inFlightBatches += 1;
    this.onLoadingChange(true);
    this._notifyStats();
    const streamedSet = new Set();

    try {
      const providerId = this._effectiveProviderId(this.config, this.siteRule);
      const siteRuleGlossaries = Array.isArray(this.siteRule?.glossaries) ? this.siteRule.glossaries : [];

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
          siteRuleGlossaries,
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
        this._putTextCache(rec.cacheKey, joined, rec.rawTextNorm, rec.el);
        this._applyRecordMode(rec, rec.forcedMode || this._effectiveMode(this.config, this.siteRule));
        return;
      }

      const currentMode = this._effectiveMode(this.config, this.siteRule);
      const plainRetries = [];

      const res = await this._sendBatch(
        {
          texts: batch.map((b) => b.text),
          scene: batch[0]?.scene || "webpage",
          providerId,
          pageUrl: location.href,
          articleContext: this.articleContext,
          siteRuleGlossaries,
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
      const applyQueue = [];
      batch.forEach((rec, idx) => {
        if (streamedSet.has(idx)) return;
        this._commitTranslatedItem(rec, translations[idx], currentMode, plainRetries, applyQueue);
      });
      if (applyQueue.length) {
        this._applyRecordsBatch(applyQueue);
      }

      if (plainRetries.length > 0 && batchGen === this.generation) {
        this._dispatchBatch(plainRetries);
      }
    } catch (err) {
      if (batchGen !== this.generation) return;
      const msg = err?.message || "翻译失败";
      batch.forEach((rec, idx) => {
        if (!rec.el.isConnected) return;
        // Preserve already-committed partial translations streamed before an error occurred
        if (streamedSet.has(idx) || rec.translated) return;
        rec.hasError = true;
        this._markPluginMutation(rec.el);
        if (!rec.wrapper?.isConnected) {
          rec.wrapper = this._createWrapper(rec.targetLang);
          rec.el.appendChild(rec.wrapper);
        } else {
          rec.wrapper.classList.remove("bf-loading-wrapper");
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
          rec.wrapper.classList.add("bf-loading-wrapper");
          rec.wrapper.textContent = "";
          const spinner = document.createElement("span");
          spinner.className = "bf-translate-loading-spinner";
          rec.wrapper.appendChild(spinner);
          this._dispatchBatch([rec]);
        });
        rec.wrapper.appendChild(retry);
      });
    } finally {
      if (batchGen === this.generation) {
        this.inFlightBatches = Math.max(0, this.inFlightBatches - 1);
        if (this.inFlightBatches === 0) {
          this.onLoadingChange(false);
        }
        this._notifyStats();
      }
    }
  }
}
