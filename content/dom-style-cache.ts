/**
 * Shared DOM Constants, Per-Walk WeakMap Style/Selector/Layout Caches,
 * Display Classification, Visibility Checks, and Scheduler Yield Helper.
 * Leaf module (zero imports from `content/`) to keep the DOM walker DAG strictly acyclic.
 */

export const WALKED_ATTR = "data-bf-walked";
export const QUEUED_ATTR = "data-bf-queued";
export const TRANSLATED_ATTR = "data-bf-translated";
export const WRAPPER_CLASS = "bf-translate-wrapper";
export const INLINE_RUN_CLASS = "bf-inline-run";

export const OWN_UI_SHADOW_HOST_IDS = new Set([
  "bilingual-flow-shadow-host",
  "bf-selection-shadow-host",
  "bf-input-bar-host",
  "bf-translate-area-root",
  "bf-rule-picker-host",
]);

export const CORE_EXCLUDE_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "G", "PATH", "MATH", "CANVAS",
  "IFRAME", "VIDEO", "AUDIO", "IMG", "PICTURE", "INPUT", "TEXTAREA",
  "SELECT", "OPTION", "OBJECT", "EMBED", "TITLE", "LINK", "META", "BASE",
]);

export const EXCLUDE_TAGS = new Set([
  ...CORE_EXCLUDE_TAGS,
  "CODE", "PRE", "KBD", "SAMP", "VAR", "RT", "RP", "WBR",
]);

export const MEDIA_OR_CONTROL_TAGS = new Set([
  "IMG", "SVG", "PICTURE", "CANVAS", "VIDEO", "AUDIO", "IFRAME",
  "INPUT", "TEXTAREA", "SELECT", "OBJECT", "EMBED",
]);

export const CONTAINER_BLOCK_TAGS = new Set([
  "DIV", "SECTION", "ARTICLE", "MAIN", "ASIDE", "HEADER", "FOOTER", "NAV",
  "UL", "OL", "DL", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "FORM", "FIELDSET",
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "TD", "TH", "DT", "DD",
  "FIGCAPTION", "DETAILS", "SUMMARY", "FIGURE",
]);

export const BLOCK_RUN_EXCLUDE_TAGS = new Set([
  "IFRAME", "VIDEO", "AUDIO", "CANVAS", "INPUT", "TEXTAREA", "SELECT", "OPTION",
  "OBJECT", "EMBED", "PRE", "SCRIPT", "STYLE", "NOSCRIPT",
]);

export const PRESERVED_INLINE_TAGS = new Set([
  "A", "CODE", "STRONG", "B", "EM", "I", "MARK", "SUB", "SUP", "U", "S", "DEL", "INS", "SPAN", "SMALL", "ABBR",
]);

export const PROSE_SEMANTIC_TAGS = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD",
]);

export const PROSE_PHRASING_TAGS = new Set([
  "SPAN", "EM", "STRONG", "B", "I", "MARK", "SMALL", "SUB", "SUP",
]);

export const NON_SPLITTING_DIV_DISPLAYS = new Set([
  "inline",
  "inline-block",
  "inline-flex",
  "inline-grid",
  "inline-table",
  "contents",
  "ruby",
  "ruby-base",
  "ruby-base-container",
  "ruby-text",
  "ruby-text-container",
  "math",
  "inline-math",
  "inline flow",
  "inline flow-root",
  "inline flex",
  "inline grid",
  "inline table",
]);

export interface IsElementVisibleOptions {
  checkZeroRect?: boolean;
  checkAncestors?: boolean;
  contentVisibilityAuto?: boolean;
  styleCache?: WeakMap<Element, CSSStyleDeclaration> | null;
  skipLayoutReads?: boolean;
}

export const MAIN_AREA_CHROME_SELECTOR =
  "nav, aside, header, footer, [role='navigation'], [role='complementary'], [role='banner'], [role='contentinfo']";

export function isOwnExtensionShadowHost(node: Node | null | undefined): boolean {
  if (!node || node.nodeType !== 1) return false;
  const el = node as Element;
  if (el.id && OWN_UI_SHADOW_HOST_IDS.has(el.id)) return true;
  if (el.getAttribute?.("data-bf-search") === "1") return true;
  return false;
}

export function upperTagOf(node: { tagName?: string } | null | undefined): string {
  return String(node?.tagName || "").toUpperCase();
}

export function isForeignNamespaceNode(node: { namespaceURI?: string | null } | null | undefined): boolean {
  const ns = node?.namespaceURI;
  return Boolean(ns && ns !== "http://www.w3.org/1999/xhtml");
}

export function nextParentOrShadowHost(el: Element | null | undefined): Element | null {
  if (!el) return null;
  if (el.parentElement) return el.parentElement;
  const rn = el.getRootNode?.() as ShadowRoot | undefined;
  return rn?.host && rn.host.nodeType === 1 ? rn.host : null;
}

/**
 * Non-inline exclusion check (surpasses 1.35.4_0 `BGe` + CSS Display Level 3 multi-keyword values):
 * any rendered CSS `display` value outside inline/ruby/contents/none establishes block/grid/flex/table flow.
 */
export function isBlockFlowDisplay(display: string | null | undefined): boolean {
  if (!display) return false;
  const d = String(display).trim().toLowerCase();
  if (!d || d === "none" || NON_SPLITTING_DIV_DISPLAYS.has(d)) return false;
  if (d.startsWith("inline ") || d.startsWith("inline-")) return false;
  return true;
}

export function isInlineDisplayStyle(style: CSSStyleDeclaration | null | undefined): boolean {
  if (!style) return false;
  const d = String(style.display || "").trim().toLowerCase();
  if (!d || d === "none" || isBlockFlowDisplay(d)) return false;
  return (
    (!style.float || style.float === "none") &&
    style.position !== "absolute" &&
    style.position !== "fixed"
  );
}

export function hasTranslationBoundaryAncestor(
  el: Element | null | undefined,
  seen: Set<Element> | null = null,
): boolean {
  let cur: Element | null | undefined = el;
  while (cur && cur.nodeType === 1) {
    if (seen?.has(cur) && cur !== el) return true;
    if (
      cur.hasAttribute?.(WALKED_ATTR) ||
      cur.hasAttribute?.(QUEUED_ATTR) ||
      cur.classList?.contains?.(WRAPPER_CLASS)
    ) {
      return true;
    }
    cur = nextParentOrShadowHost(cur);
  }
  return false;
}

export function hasTranslationBoundaryDescendant(
  el: Element | null | undefined,
  seen: Set<Element> | null = null,
): boolean {
  if (!el) return false;
  if (el.querySelector?.(`[${WALKED_ATTR}], [${QUEUED_ATTR}], .${WRAPPER_CLASS}`)) {
    return true;
  }
  if (seen && seen.size > 0) {
    for (const s of seen) {
      if (s !== el && el.contains?.(s)) return true;
    }
  }
  return false;
}

let activeStyleCache: WeakMap<Element, CSSStyleDeclaration> | null = null;
let activeSelectorCache: WeakMap<object, WeakMap<Element, boolean>> | null = null;
let activeBlockDescendantCache: WeakMap<Element, boolean> | null = null;

export function getActiveStyleCache(): WeakMap<Element, CSSStyleDeclaration> | null {
  return activeStyleCache;
}

export function getActiveBlockDescendantCache(): WeakMap<Element, boolean> | null {
  return activeBlockDescendantCache;
}

export function getSelectorCacheMap(selectors: object | null | undefined): WeakMap<Element, boolean> | null {
  if (!activeSelectorCache || !selectors) return null;
  let map = activeSelectorCache.get(selectors);
  if (!map) {
    map = new WeakMap();
    activeSelectorCache.set(selectors, map);
  }
  return map;
}

export function getSafeStyle(
  el: Element | null | undefined,
  styleCache: WeakMap<Element, CSSStyleDeclaration> | null = null,
): CSSStyleDeclaration | null {
  if (!el || typeof getComputedStyle !== "function") return null;
  const cache = styleCache || activeStyleCache;
  if (cache && cache.has(el)) {
    return cache.get(el) ?? null;
  }
  try {
    const cs = getComputedStyle(el);
    if (cache && cs) cache.set(el, cs);
    return cs;
  } catch {
    return null;
  }
}

export function withStyleCache<T>(fn: () => T): T {
  const prevStyle = activeStyleCache;
  const prevSel = activeSelectorCache;
  const prevBlockDesc = activeBlockDescendantCache;
  activeStyleCache = new WeakMap();
  activeSelectorCache = new WeakMap();
  activeBlockDescendantCache = new WeakMap();
  try {
    return fn();
  } finally {
    activeStyleCache = prevStyle;
    activeSelectorCache = prevSel;
    activeBlockDescendantCache = prevBlockDesc;
  }
}

const SR_ONLY_CLIP_RE = /^\s*rect\(\s*(?:0(?:px)?|1px)(?:(?:\s*,\s*|\s+)(?:0(?:px)?|1px)){3}\s*\)\s*$/i;
const SR_ONLY_CIRCLE_RE = /^\s*circle\(\s*0(?:px|%|em|rem|vw|vh|ch|ex|vmin|vmax)?(?:\s+at\b[^)]*)?\s*\)\s*$/i;
const INSET_CLIP_RE = /^\s*inset\(\s*([^)]+)\s*\)\s*$/i;

function parseInsetPercent(token: unknown): number {
  const m = String(token || "").match(/^([+-]?\d+(?:\.\d+)?)%$/);
  if (m) return parseFloat(m[1]);
  return 0;
}

function isVisuallyHiddenClipPath(clipPath: string | null | undefined): boolean {
  if (!clipPath || clipPath === "none") return false;
  const s = String(clipPath);
  if (SR_ONLY_CIRCLE_RE.test(s)) return true;
  const insetMatch = s.match(INSET_CLIP_RE);
  if (!insetMatch) return false;
  const beforeRound = insetMatch[1].split(/\bround\b/i)[0].trim();
  const parts = beforeRound.split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 4) return false;
  const vals = parts.map(parseInsetPercent);
  if (vals.length === 1) return vals[0] >= 50;
  if (vals.length === 2) return vals[0] >= 50 || vals[1] >= 50;
  if (vals.length === 3) return vals[0] + vals[2] >= 100 || vals[1] >= 50;
  return vals[0] + vals[2] >= 100 || vals[1] + vals[3] >= 100;
}

export function isVisuallyHiddenStyle(style: CSSStyleDeclaration | null | undefined): boolean {
  if (!style) return false;
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.visibility === "collapse" ||
    style.contentVisibility === "hidden"
  ) {
    return true;
  }
  if (style.opacity !== "" && style.opacity != null) {
    const op = parseFloat(style.opacity);
    if (Number.isFinite(op) && op === 0) return true;
  }
  if (style.clip && SR_ONLY_CLIP_RE.test(String(style.clip))) {
    return true;
  }
  if (style.clipPath && isVisuallyHiddenClipPath(style.clipPath)) {
    return true;
  }
  return false;
}

export function isElementVisible(
  el: Element | null | undefined,
  {
    checkZeroRect = true,
    checkAncestors = false,
    contentVisibilityAuto = false,
    styleCache = null,
    skipLayoutReads = false,
  }: IsElementVisibleOptions = {},
): boolean {
  if (!el || el.nodeType !== 1) return false;
  const htmlEl = el as HTMLElement;
  if (htmlEl.hidden === true || el.hasAttribute?.("hidden")) return false;
  const style = getSafeStyle(el, styleCache);
  const isContents = style?.display === "contents";
  if (isVisuallyHiddenStyle(style)) return false;

  // CSS-only visibility fast path for pre-paint cache hydration: checks hidden/display/visibility/opacity/clip
  // via getComputedStyle (Style Recalc only, ZERO synchronous Layout/Reflow).
  if (skipLayoutReads) {
    if (checkAncestors) {
      let cur = nextParentOrShadowHost(el);
      while (cur && cur.nodeType === 1) {
        if ((cur as HTMLElement).hidden === true || cur.hasAttribute?.("hidden")) return false;
        const cs = getSafeStyle(cur, styleCache);
        if (isVisuallyHiddenStyle(cs)) return false;
        const curTag = upperTagOf(cur);
        if (curTag === "BODY" || curTag === "HTML") break;
        cur = nextParentOrShadowHost(cur);
      }
    }
    return true;
  }

  // Native Chromium C++ visibility check covers ancestor display:none / opacity:0 / visibility:hidden / content-visibility:hidden
  // across Shadow DOM boundaries. Skip for `display: contents` because Chromium's checkVisibility() returns false for boxless wrappers.
  // When `contentVisibilityAuto: true` is requested (lazy viewport scan paired with `contentvisibilityautostatechange`),
  // Chromium skips offscreen `content-visibility: auto` subtrees until they scroll near the viewport.
  let usedNativeCheck = false;
  if (!isContents && typeof el.checkVisibility === "function") {
    try {
      usedNativeCheck = true;
      const cvOpts = contentVisibilityAuto
        ? { checkOpacity: true, checkVisibilityCSS: true, contentVisibilityAuto: true }
        : { checkOpacity: true, checkVisibilityCSS: true };
      if (!el.checkVisibility(cvOpts)) {
        return false;
      }
    } catch {
      usedNativeCheck = false;
    }
  }

  if (style && !isContents && typeof el.getBoundingClientRect === "function") {
    const rect = el.getBoundingClientRect();
    const clipped =
      style.overflow === "hidden" ||
      style.overflow === "clip" ||
      style.overflowY === "hidden" ||
      style.overflowY === "clip";
    const clippedZero = (rect.width <= 1 || rect.height <= 1) && clipped;
    const zeroBox =
      rect.width === 0 &&
      rect.height === 0 &&
      (checkZeroRect || clipped || (!el.children?.length && !el.shadowRoot));

    if (clippedZero || zeroBox) {
      // When contentVisibilityAuto is false (e.g. immediate-to-page-end translation),
      // offscreen `content-visibility: auto` subtrees report a 0x0 rect because layout is skipped
      // even though the element is visible. Detect that case via native checkVisibility so we don't drop it.
      let skippedByContentVisibilityAuto = false;
      if (!contentVisibilityAuto && typeof el.checkVisibility === "function") {
        try {
          skippedByContentVisibilityAuto = !el.checkVisibility({ contentVisibilityAuto: true });
        } catch {}
      }
      if (!skippedByContentVisibilityAuto) {
        return false;
      }
    }
  }

  // Always check ancestors when requested: even when native `checkVisibility()` passed,
  // it does not detect CSS sr-only clipping (`clip: rect(...)`, `clip-path: inset(50%)`, `circle(0)`) on ancestors.
  if (checkAncestors) {
    let cur = nextParentOrShadowHost(el);
    while (cur && cur.nodeType === 1) {
      if (!usedNativeCheck && ((cur as HTMLElement).hidden === true || cur.hasAttribute?.("hidden"))) return false;
      const cs = getSafeStyle(cur, styleCache);
      if (isVisuallyHiddenStyle(cs)) return false;
      const curTag = upperTagOf(cur);
      if (curTag === "BODY" || curTag === "HTML") break;
      cur = nextParentOrShadowHost(cur);
    }
  }

  return true;
}

export function yieldToHostScheduler(
  priority: "user-blocking" | "user-visible" | "background" = "background",
  idleTimeoutMs = 120,
): Promise<void> {
  if (typeof globalThis.scheduler?.postTask === "function") {
    return globalThis.scheduler.postTask(() => {}, { priority }) as Promise<void>;
  }
  if (typeof globalThis.requestIdleCallback === "function") {
    if (priority === "user-blocking" || priority === "user-visible") {
      return new Promise((r) => setTimeout(r, 0));
    }
    return new Promise((r) => globalThis.requestIdleCallback(() => r(), { timeout: idleTimeoutMs }));
  }
  return new Promise((r) => setTimeout(r, 0));
}
