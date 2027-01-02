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

import type { OpenTranslateConfig, SiteRule } from "../shared/types.ts";
import { isDangerousRuleCss, isSafeRuleAttribute, sanitizeRuleCssList } from "../shared/site-rules-core.ts";

export interface StyleBackupEntry {
  el: HTMLElement;
  prevStyle: string | null;
}

export interface AttrBackupEntry {
  el: Element;
  attr: string;
  prev: string | null;
}

export type AdoptTarget = Document | ShadowRoot;

let _colorNormCtx: CanvasRenderingContext2D | null = null;

function parseCssChannel(raw: string | undefined | null): number {
  if (raw === undefined || raw === null) return NaN;
  const s = String(raw).trim();
  if (s.endsWith("%")) return Math.max(0, Math.min(1, parseFloat(s) / 100));
  return Math.max(0, Math.min(1, Number(s) / 255));
}

function parseCssAlpha(raw: string | undefined | null): number {
  if (raw === undefined || raw === null) return 1;
  const s = String(raw).trim();
  if (s.endsWith("%")) return Math.max(0, Math.min(1, parseFloat(s) / 100));
  return Number(s);
}

function parseCanvasColorLuminance(colorStr: string): number | null {
  try {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
    if (!_colorNormCtx) {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      _colorNormCtx = canvas.getContext?.("2d", { willReadFrequently: true }) || canvas.getContext?.("2d") || null;
    }
    if (!_colorNormCtx) return null;
    _colorNormCtx.clearRect(0, 0, 1, 1);
    _colorNormCtx.fillStyle = "rgba(0, 0, 0, 0)";
    _colorNormCtx.fillStyle = colorStr;
    _colorNormCtx.fillRect(0, 0, 1, 1);
    const data = _colorNormCtx.getImageData?.(0, 0, 1, 1)?.data;
    if (!data || data.length < 4) return null;
    const a = data[3] / 255;
    if (!Number.isFinite(a) || a < 0.15) return null;
    return 0.2126 * (data[0] / 255) + 0.7152 * (data[1] / 255) + 0.0722 * (data[2] / 255);
  } catch {
    return null;
  }
}

function parseRgbLuminance(colorStr: string | null | undefined): number | null {
  if (!colorStr || typeof colorStr !== "string") return null;
  const trimmed = colorStr.trim();
  if (!trimmed || trimmed === "transparent") return null;
  // Legacy comma-separated rgba?(r, g, b[, a]) AND CSS Color 4 space-separated rgb(r g b [/ a])
  const m =
    /^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)(?:\s*,\s*([\d.]+%?))?\s*\)$/i.exec(trimmed) ||
    /^rgba?\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(trimmed);
  if (m) {
    const a = parseCssAlpha(m[4]);
    if (!Number.isFinite(a) || a < 0.15) return null;
    const r = parseCssChannel(m[1]);
    const g = parseCssChannel(m[2]);
    const b = parseCssChannel(m[3]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return parseCanvasColorLuminance(trimmed);
}

/**
 * Detect whether the host webpage itself renders a light or dark surface
 * (independent of OS `prefers-color-scheme`) to prevent unreadable contrast inversions.
 */
export function detectHostColorScheme(doc: Document | null | undefined = globalThis.document): "dark" | "light" | null {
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
  markPluginMutation: (el: Element) => void;
  _sharedStyleSheet: CSSStyleSheet | null;
  _sharedStyleSheetPromise: Promise<CSSStyleSheet | null> | null;
  _extraStyleSheet: CSSStyleSheet | null;
  _extraCssText: string;
  styleInjectionMode: string;
  stylesInjected: boolean;
  siteCssEl: HTMLStyleElement | null;
  customGlobalCssEl: HTMLStyleElement | null;
  _lastSiteCssText: string;
  _lastCustomCssText: string;
  globalStyleBackups: StyleBackupEntry[];
  backedUpGlobalStyleEls: WeakSet<Element>;
  globalAttrBackups: AttrBackupEntry[];
  appliedGlobalStyleSelectors: WeakMap<Element, Set<string>>;
  appliedGlobalAttrKeys: WeakMap<Element, Set<string>>;

  constructor({ markPluginMutation = () => {} }: { markPluginMutation?: (el: Element) => void } = {}) {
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

  _canAdoptStyleSheets(target: AdoptTarget | null | undefined): target is AdoptTarget {
    return Boolean(
      target &&
        typeof CSSStyleSheet === "function" &&
        typeof CSSStyleSheet.prototype?.replaceSync === "function" &&
        Array.isArray(target.adoptedStyleSheets),
    );
  }

  _adoptSheet(target: AdoptTarget | null | undefined, sheet: CSSStyleSheet | null): boolean {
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

  _detachSheet(target: AdoptTarget | null | undefined, sheet: CSSStyleSheet | null): void {
    if (!target || !sheet || !Array.isArray(target.adoptedStyleSheets)) return;
    try {
      if (target.adoptedStyleSheets.includes(sheet)) {
        target.adoptedStyleSheets = target.adoptedStyleSheets.filter((s) => s !== sheet);
      }
    } catch {}
  }

  async _loadSharedStyleSheet(): Promise<CSSStyleSheet | null> {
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

  _injectStyleLinkFallback(targetRoot: ShadowRoot | null = null): void {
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

  ensureStyles(targetRoot: ShadowRoot | null = null, isStillActive: () => boolean = () => true): void {
    const adoptTarget: AdoptTarget = targetRoot || document;
    if (this._sharedStyleSheet && this._adoptSheet(adoptTarget, this._sharedStyleSheet)) {
      this.styleInjectionMode = "adopted";
      if (!targetRoot) this.stylesInjected = true;
      if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
      return;
    }

    if (this._canAdoptStyleSheets(adoptTarget) && typeof fetch === "function") {
      this._loadSharedStyleSheet().then((sheet) => {
        if (!isStillActive()) return;
        if (targetRoot && !targetRoot.host?.isConnected) return;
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

  async ensureStylesAsync(
    targetRoot: ShadowRoot | null = null,
    isStillActive: () => boolean = () => true,
  ): Promise<"adopted" | "link" | "aborted"> {
    const adoptTarget: AdoptTarget = targetRoot || document;
    if (this._canAdoptStyleSheets(adoptTarget)) {
      const sheet = await this._loadSharedStyleSheet();
      if (!isStillActive() || (targetRoot?.host && !targetRoot.host.isConnected)) {
        return "aborted";
      }
      if (sheet && this._adoptSheet(adoptTarget, sheet)) {
        this.styleInjectionMode = "adopted";
        if (!targetRoot) this.stylesInjected = true;
        if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
        return "adopted";
      }
    }
    if (!isStillActive() || (targetRoot?.host && !targetRoot.host.isConnected)) {
      return "aborted";
    }
    this._injectStyleLinkFallback(targetRoot);
    if (targetRoot && this._extraCssText) this._applyExtraCssToShadowRoot(targetRoot);
    return "link";
  }

  _applyExtraCssToShadowRoot(sr: ShadowRoot | null | undefined): void {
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
  injectSiteAndCustomCss(
    siteRule: SiteRule | null,
    config: (Partial<OpenTranslateConfig> & { customGlobalCss?: string }) | null,
    shadowRoots: Iterable<ShadowRoot> = [],
  ): void {
    const immRules = sanitizeRuleCssList(siteRule?.immediatelyInjectedCss);
    const siteRules = sanitizeRuleCssList(siteRule?.injectedCss);
    const siteChunks: string[] = [];
    if (immRules.length) siteChunks.push(immRules.join("\n"));
    if (siteRules.length) siteChunks.push(siteRules.join("\n"));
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

    const rawCustomCss = typeof config?.customGlobalCss === "string" ? config.customGlobalCss.trim() : "";
    const customCss = rawCustomCss && !isDangerousRuleCss(rawCustomCss) ? rawCustomCss : "";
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
          if (this._extraStyleSheet) {
            for (const sr of shadowRoots) {
              this._detachSheet(sr, this._extraStyleSheet);
            }
          }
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

  applyDocumentPolarity(doc: Document | null | undefined = globalThis.document): "dark" | "light" | null {
    const rootEl = doc?.documentElement;
    if (!rootEl) return null;
    const scheme = detectHostColorScheme(doc);
    if (scheme) rootEl.setAttribute("data-bf-color-scheme", scheme);
    else rootEl.removeAttribute("data-bf-color-scheme");
    return scheme;
  }

  applyGlobalRuleAdjustments(
    siteRule: SiteRule | null,
    roots: Array<Document | Element | ShadowRoot | null | undefined> = [document],
  ): void {
    const globalStyles = siteRule?.globalStyles;
    const initialAttrs: Record<string, Record<string, string | null>> = {};
    for (const source of [siteRule?.initialGlobalAttributes, siteRule?.globalAttributes]) {
      if (!source || typeof source !== "object") continue;
      for (const [sel, map] of Object.entries(source)) {
        if (!map || typeof map !== "object") continue;
        initialAttrs[sel] = { ...(initialAttrs[sel] || {}), ...map };
      }
    }
    const hasStyles = Boolean(globalStyles && typeof globalStyles === "object" && Object.keys(globalStyles).length > 0);
    const hasAttrs = Object.keys(initialAttrs).length > 0;
    if (!hasStyles && !hasAttrs) return;

    const queryTargets = (root: Document | Element | ShadowRoot, sel: string): Element[] => {
      const out: Element[] = [];
      try {
        if ("nodeType" in root && root.nodeType === 1 && (root as Element).matches?.(sel)) out.push(root as Element);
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
              const prev = el.hasAttribute(attr) ? el.getAttribute(attr) : null;
              const desired = val === null || val === undefined ? null : String(val);
              if (!backed.has(attr)) {
                backed.add(attr);
                this.globalAttrBackups.push({ el, attr, prev });
              }
              if (prev === desired) continue;
              this.markPluginMutation(el);
              if (desired === null) el.removeAttribute(attr);
              else el.setAttribute(attr, desired);
            }
          }
        }
      }
      if (hasStyles && globalStyles) {
        for (const [sel, cssDecl] of Object.entries(globalStyles)) {
          if (!cssDecl || typeof cssDecl !== "string") continue;
          if (isDangerousRuleCss(cssDecl)) continue;
          for (const el of queryTargets(root, sel)) {
            const htmlEl = el as HTMLElement;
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
              this.globalStyleBackups.push({ el: htmlEl, prevStyle });
            }
            const cur = (htmlEl.style?.cssText || "").trim();
            const sep = cur && !cur.endsWith(";") ? ";" : "";
            try {
              this.markPluginMutation(el);
              htmlEl.style.cssText = `${cur}${sep}${cssDecl}`;
            } catch {}
          }
        }
      }
    }
  }

  pruneDisconnectedBackups(): void {
    if (this.globalStyleBackups.length) {
      this.globalStyleBackups = this.globalStyleBackups.filter((b) => b?.el?.isConnected);
    }
    if (this.globalAttrBackups.length) {
      this.globalAttrBackups = this.globalAttrBackups.filter((b) => b?.el?.isConnected);
    }
  }

  revertGlobalRuleAdjustments(): void {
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

  restoreAll(shadowRoots: Iterable<ShadowRoot> = []): void {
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
