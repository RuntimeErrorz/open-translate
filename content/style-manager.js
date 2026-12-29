/**
 * Style & Host-Polarity Manager (extracted from `content/translator.js`).
 * Responsibilities:
 * - Constructable `adoptedStyleSheets` shared sheet for `content/styles.css` + `<link>` fallback
 * - Shadow-scoped adoption of `siteRule.injectedCss`, `siteRule.immediatelyInjectedCss`, and `config.customGlobalCss`
 *   into BOTH `document` AND every registered Open ShadowRoot (closing parity with OIT/official 1.36.7_0)
 * - Host-page background/foreground luminance detection (`data-bf-color-scheme="dark"|"light"`)
 *   so light-only webpages viewed on dark-mode OSes never get dark theme surfaces over black text
 * - Declarative `globalStyles` / `globalAttributes` / `initialGlobalAttributes` application & clean restore
 */

import { isSafeRuleAttribute } from "../shared/site-rules-core.js";

function parseRgbLuminance(colorStr) {
  if (!colorStr || typeof colorStr !== "string") return null;
  const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(colorStr);
  if (!m) return null;
  const a = m[4] !== undefined ? Number(m[4]) : 1;
  if (!Number.isFinite(a) || a < 0.15) return null;
  const r = Number(m[1]) / 255;
  const g = Number(m[2]) / 255;
  const b = Number(m[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Detect whether the host webpage itself renders a light or dark surface
 * (independent of OS `prefers-color-scheme`) to prevent unreadable contrast inversions.
 */
export function detectHostColorScheme(doc = globalThis.document) {
  if (!doc || typeof globalThis.getComputedStyle !== "function") return null;
  try {
    for (const el of [doc.body, doc.documentElement]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      const bgLum = parseRgbLuminance(cs?.backgroundColor);
      if (bgLum !== null) return bgLum < 0.42 ? "dark" : "light";
    }
    const fgEl = doc.body || doc.documentElement;
    if (fgEl) {
      const cs = getComputedStyle(fgEl);
      const fgLum = parseRgbLuminance(cs?.color);
      if (fgLum !== null) return fgLum > 0.62 ? "dark" : "light";
    }
  } catch {}
  return null;
}

export class StyleManager {
  constructor({ markPluginMutation = () => {} } = {}) {
    this.markPluginMutation = markPluginMutation;
    this._sharedStyleSheet = null;
    this._sharedStyleSheetPromise = null;
    this._extraStyleSheet = null;
    this._extraCssText = "";
    this.styleInjectionMode = "pending";
    this.stylesInjected = false;
    this.siteCssEl = null;
    this.customGlobalCssEl = null;
    this._lastSiteCssText = "";
    this._lastCustomCssText = "";
    this.globalStyleBackups = [];
    this.backedUpGlobalStyleEls = new WeakSet();
    this.globalAttrBackups = [];
    this.appliedGlobalStyleSelectors = new WeakMap();
    this.appliedGlobalAttrKeys = new WeakMap();
  }

  _canAdoptStyleSheets(target) {
    return Boolean(
      target &&
        typeof CSSStyleSheet === "function" &&
        typeof CSSStyleSheet.prototype?.replaceSync === "function" &&
        Array.isArray(target.adoptedStyleSheets),
    );
  }

  _adoptSheet(target, sheet) {
    if (!sheet || !this._canAdoptStyleSheets(target)) return false;
    try {
      if (!target.adoptedStyleSheets.includes(sheet)) {
        target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
      }
      return true;
    } catch {
      return false;
    }
  }

  _detachSheet(target, sheet) {
    if (!target || !sheet || !Array.isArray(target.adoptedStyleSheets)) return;
    try {
      if (target.adoptedStyleSheets.includes(sheet)) {
        target.adoptedStyleSheets = target.adoptedStyleSheets.filter((s) => s !== sheet);
      }
    } catch {}
  }

  async _loadSharedStyleSheet() {
    if (this._sharedStyleSheet) return this._sharedStyleSheet;
    if (this._sharedStyleSheetPromise) return this._sharedStyleSheetPromise;
    if (typeof fetch !== "function" || typeof CSSStyleSheet !== "function" || typeof CSSStyleSheet.prototype?.replaceSync !== "function") {
      return null;
    }
    const cssUrl = chrome.runtime.getURL("content/styles.css");
    this._sharedStyleSheetPromise = fetch(cssUrl)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((cssText) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(cssText);
        this._sharedStyleSheet = sheet;
        return sheet;
      })
      .catch(() => {
        this._sharedStyleSheetPromise = null;
        return null;
      });
    return this._sharedStyleSheetPromise;
  }

  _injectStyleLinkFallback(targetRoot = null) {
    const cssUrl = chrome.runtime.getURL("content/styles.css");
    if (targetRoot) {
      if (!targetRoot.querySelector?.("#bf-translate-styles")) {
        const link = document.createElement("link");
        link.id = "bf-translate-styles";
        link.rel = "stylesheet";
        link.href = cssUrl;
        targetRoot.appendChild(link);
      }
      this.styleInjectionMode = "link";
      return;
    }
    if (!document.getElementById("bf-translate-styles")) {
      const link = document.createElement("link");
      link.id = "bf-translate-styles";
      link.rel = "stylesheet";
      link.href = cssUrl;
      (document.head || document.documentElement).appendChild(link);
    }
    this.styleInjectionMode = "link";
    this.stylesInjected = true;
  }

  ensureStyles(targetRoot = null, isStillActive = () => true) {
    const adoptTarget = targetRoot || document;
    if (this._sharedStyleSheet && this._adoptSheet(adoptTarget, this._sharedStyleSheet)) {
      this.styleInjectionMode = "adopted";
      if (!targetRoot) this.stylesInjected = true;
      if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
      return;
    }

    if (this._canAdoptStyleSheets(adoptTarget) && typeof fetch === "function") {
      this._loadSharedStyleSheet().then((sheet) => {
        if (!isStillActive()) return;
        if (sheet && this._adoptSheet(adoptTarget, sheet)) {
          this.styleInjectionMode = "adopted";
          const existingLink = targetRoot
            ? targetRoot.querySelector?.("#bf-translate-styles")
            : document.getElementById("bf-translate-styles");
          existingLink?.remove?.();
        } else {
          this._injectStyleLinkFallback(targetRoot);
        }
        if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
      });
      if (!targetRoot) this.stylesInjected = true;
      return;
    }

    this._injectStyleLinkFallback(targetRoot);
    if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
  }

  async ensureStylesAsync(targetRoot = null) {
    const adoptTarget = targetRoot || document;
    if (this._canAdoptStyleSheets(adoptTarget)) {
      const sheet = await this._loadSharedStyleSheet();
      if (sheet && this._adoptSheet(adoptTarget, sheet)) {
        this.styleInjectionMode = "adopted";
        if (!targetRoot) this.stylesInjected = true;
        if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
        return "adopted";
      }
    }
    this._injectStyleLinkFallback(targetRoot);
    if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
    return "link";
  }

  _applyExtraCssToShadowRoot(sr) {
    if (!sr) return;
    if (this._extraStyleSheet && this._canAdoptStyleSheets(sr)) {
      this._adoptSheet(sr, this._extraStyleSheet);
      sr.querySelector?.("#bf-site-rule-css")?.remove?.();
      return;
    }
    const existing = sr.querySelector?.("#bf-site-rule-css") || null;
    if (!this._extraCssText) {
      existing?.remove?.();
      return;
    }
    try {
      if (existing) {
        if (existing.textContent !== this._extraCssText) {
          existing.textContent = this._extraCssText;
        }
        return;
      }
      const style = document.createElement("style");
      style.id = "bf-site-rule-css";
      style.textContent = this._extraCssText;
      sr.appendChild(style);
    } catch {}
  }

  /**
   * Injects `immediatelyInjectedCss` + `injectedCss` + `customGlobalCss` into document AND all ShadowRoots.
   */
  injectSiteAndCustomCss(siteRule, config, shadowRoots = []) {
    const immRules = siteRule?.immediatelyInjectedCss;
    const siteRules = siteRule?.injectedCss;
    const siteChunks = [];
    if (immRules?.length) siteChunks.push(Array.isArray(immRules) ? immRules.join("\n") : String(immRules));
    if (siteRules?.length) siteChunks.push(Array.isArray(siteRules) ? siteRules.join("\n") : String(siteRules));
    const combinedSiteCss = siteChunks.join("\n").trim();

    if (combinedSiteCss !== this._lastSiteCssText || (combinedSiteCss && !this.siteCssEl?.isConnected)) {
      this._lastSiteCssText = combinedSiteCss;
      if (combinedSiteCss) {
        if (!this.siteCssEl || !this.siteCssEl.isConnected) {
          this.siteCssEl = document.createElement("style");
          this.siteCssEl.id = "bf-site-rule-css";
          (document.head || document.documentElement).appendChild(this.siteCssEl);
        }
        this.siteCssEl.textContent = combinedSiteCss;
      } else if (this.siteCssEl) {
        this.siteCssEl.remove();
        this.siteCssEl = null;
      }
    }

    const customCss = config?.customGlobalCss?.trim() || "";
    if (customCss !== this._lastCustomCssText || (customCss && !this.customGlobalCssEl?.isConnected)) {
      this._lastCustomCssText = customCss;
      if (customCss) {
        if (!this.customGlobalCssEl || !this.customGlobalCssEl.isConnected) {
          this.customGlobalCssEl = document.createElement("style");
          this.customGlobalCssEl.id = "bf-custom-global-css";
          (document.head || document.documentElement).appendChild(this.customGlobalCssEl);
        }
        this.customGlobalCssEl.textContent = customCss;
      } else if (this.customGlobalCssEl) {
        this.customGlobalCssEl.remove();
        this.customGlobalCssEl = null;
      }
    }

    // Build shared constructable extra sheet for Shadow DOM parity
    const combinedExtra = [combinedSiteCss, customCss].filter(Boolean).join("\n");
    if (combinedExtra !== this._extraCssText) {
      this._extraCssText = combinedExtra;
      if (combinedExtra && typeof CSSStyleSheet === "function" && typeof CSSStyleSheet.prototype?.replaceSync === "function") {
        try {
          if (!this._extraStyleSheet) this._extraStyleSheet = new CSSStyleSheet();
          this._extraStyleSheet.replaceSync(combinedExtra);
        } catch {
          this._extraStyleSheet = null;
        }
      } else if (!combinedExtra && this._extraStyleSheet) {
        try { this._extraStyleSheet.replaceSync(""); } catch {}
      }
    }

    for (const sr of shadowRoots) {
      if (combinedExtra) {
        this._applyExtraCssToShadowRoot(sr);
      } else {
        this._detachSheet(sr, this._extraStyleSheet);
        sr.querySelector?.("#bf-site-rule-css")?.remove?.();
      }
    }
  }

  applyDocumentPolarity(doc = globalThis.document) {
    const rootEl = doc?.documentElement;
    if (!rootEl) return null;
    const scheme = detectHostColorScheme(doc);
    if (scheme) rootEl.setAttribute("data-bf-color-scheme", scheme);
    else rootEl.removeAttribute("data-bf-color-scheme");
    return scheme;
  }

  applyGlobalRuleAdjustments(siteRule, roots = [document]) {
    const globalStyles = siteRule?.globalStyles;
    const initialAttrs = {
      ...(siteRule?.initialGlobalAttributes || {}),
      ...(siteRule?.globalAttributes || {}),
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
              if (!isSafeRuleAttribute(attr, val)) continue;
              if (!backed.has(attr)) {
                backed.add(attr);
                const prev = el.hasAttribute(attr) ? el.getAttribute(attr) : null;
                this.globalAttrBackups.push({ el, attr, prev });
              }
              this.markPluginMutation(el);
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
            if (!this.backedUpGlobalStyleEls.has(el)) {
              this.backedUpGlobalStyleEls.add(el);
              const prevStyle = el.hasAttribute("style") ? el.getAttribute("style") : null;
              this.globalStyleBackups.push({ el, prevStyle });
            }
            const cur = (el.style?.cssText || "").trim();
            const sep = cur && !cur.endsWith(";") ? ";" : "";
            try {
              this.markPluginMutation(el);
              el.style.cssText = `${cur}${sep}${cssDecl}`;
            } catch {}
          }
        }
      }
    }
  }

  revertGlobalRuleAdjustments() {
    for (let i = this.globalStyleBackups.length - 1; i >= 0; i--) {
      const { el, prevStyle } = this.globalStyleBackups[i];
      if (!el?.isConnected) continue;
      if (prevStyle === null) el.removeAttribute("style");
      else el.setAttribute("style", prevStyle);
    }
    this.globalStyleBackups = [];
    this.backedUpGlobalStyleEls = new WeakSet();
    this.appliedGlobalStyleSelectors = new WeakMap();

    for (let i = this.globalAttrBackups.length - 1; i >= 0; i--) {
      const { el, attr, prev } = this.globalAttrBackups[i];
      if (!el?.isConnected) continue;
      if (prev === null) el.removeAttribute(attr);
      else el.setAttribute(attr, prev);
    }
    this.globalAttrBackups = [];
    this.appliedGlobalAttrKeys = new WeakMap();
  }

  restoreAll(shadowRoots = []) {
    this.revertGlobalRuleAdjustments();
    if (this.siteCssEl) {
      this.siteCssEl.remove();
      this.siteCssEl = null;
    }
    if (this.customGlobalCssEl) {
      this.customGlobalCssEl.remove();
      this.customGlobalCssEl = null;
    }
    this._lastSiteCssText = "";
    this._lastCustomCssText = "";
    this._extraCssText = "";
    this._detachSheet(document, this._sharedStyleSheet);
    for (const sr of shadowRoots) {
      this._detachSheet(sr, this._sharedStyleSheet);
      this._detachSheet(sr, this._extraStyleSheet);
      sr.querySelector?.("#bf-translate-styles")?.remove();
      sr.querySelector?.("#bf-site-rule-css")?.remove();
    }
    this.stylesInjected = false;
    document.getElementById("bf-translate-styles")?.remove();
    const rootEl = document.documentElement;
    if (rootEl) {
      for (const attr of [
        "data-bf-state",
        "data-bf-mask",
        "data-bf-theme",
        "data-bf-position",
        "data-bf-color-scheme",
        "data-bf-custom-font",
        "data-bf-custom-font-size",
        "data-bf-custom-line-height",
        "data-bf-custom-color",
      ]) {
        rootEl.removeAttribute(attr);
      }
      for (const prop of [
        "--bf-translation-spacing",
        "--bf-target-font",
        "--bf-target-font-size",
        "--bf-target-line-height",
        "--bf-target-color",
      ]) {
        rootEl.style.removeProperty(prop);
      }
    }
  }
}
