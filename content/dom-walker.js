/**
 * Layout-Preserving DOM Paragraph & Leaf-Unit Walker with:
 * - Automatic open Shadow DOM traversal & registration
 * - Readability-style mainContentScore main-area heuristic + declarative mainFrameSelector
 * - SiteRule fields: selectors, excludeSelectors, excludeSelectorsRegexes, stayOriginalSelectors,
 *   atomicBlockSelectors, extraInlineSelectors, extraBlockSelectors, likePreSelectors,
 *   paragraphMinTextCount, lineBreakMaxTextCount, isTransformPreTagNewLine
 * - Multi-language script + stopword detection via shared/lang.js (all 14 languages)
 * - Structural repetition (batchPattern) guard for huge widget grids
 * - 16ms time-sliced async collector + nested <span id="N"> rich inline tag preservation
 */

import { detectLang, isSameLang, normalizeLang } from "../shared/lang.js";
import {
  decodeHtmlEntitiesText,
  escapeHtmlText,
  renderTranslatedIntoFragment,
  stripPlaceholderTags,
} from "./inline-serializer.js";
import {
  dedupeNestedRoots,
  mainContentScore,
  resolveTranslationRootsWithVisibility,
} from "./readability.js";

export { decodeHtmlEntitiesText, mainContentScore, renderTranslatedIntoFragment, stripPlaceholderTags };

const OWN_UI_SHADOW_HOST_IDS = new Set([
  "bilingual-flow-shadow-host",
  "bf-selection-shadow-host",
  "bf-input-bar-host",
  "bf-translate-area-root",
  "bf-rule-picker-host",
]);

function isOwnExtensionShadowHost(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.id && OWN_UI_SHADOW_HOST_IDS.has(node.id)) return true;
  if (node.getAttribute?.("data-bf-search") === "1") return true;
  return false;
}

function upperTagOf(node) {
  return String(node?.tagName || "").toUpperCase();
}

function isForeignNamespaceNode(node) {
  const ns = node?.namespaceURI;
  return Boolean(ns && ns !== "http://www.w3.org/1999/xhtml");
}

const CORE_EXCLUDE_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "G", "PATH", "MATH", "CANVAS",
  "IFRAME", "VIDEO", "AUDIO", "IMG", "PICTURE", "INPUT", "TEXTAREA",
  "SELECT", "OPTION", "OBJECT", "EMBED", "TITLE", "LINK", "META", "BASE",
]);

const EXCLUDE_TAGS = new Set([
  ...CORE_EXCLUDE_TAGS,
  "CODE", "PRE", "KBD", "SAMP", "VAR", "RT", "RP", "WBR",
]);

const MEDIA_OR_CONTROL_TAGS = new Set([
  "IMG", "SVG", "PICTURE", "CANVAS", "VIDEO", "AUDIO", "IFRAME",
  "INPUT", "TEXTAREA", "SELECT", "OBJECT", "EMBED",
]);

const CONTAINER_BLOCK_TAGS = new Set([
  "DIV", "SECTION", "ARTICLE", "MAIN", "ASIDE", "HEADER", "FOOTER", "NAV",
  "UL", "OL", "DL", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "FORM", "FIELDSET",
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "TD", "TH", "DT", "DD",
  "FIGCAPTION", "DETAILS", "SUMMARY", "FIGURE",
]);

const NON_SPLITTING_DIV_DISPLAYS = new Set([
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

/**
 * Non-inline exclusion check (surpasses 1.35.4_0 `BGe` + CSS Display Level 3 multi-keyword values):
 * any rendered CSS `display` value outside inline/ruby/contents/none establishes block/grid/flex/table flow.
 */
export function isBlockFlowDisplay(display) {
  if (!display) return false;
  const d = String(display).trim().toLowerCase();
  if (!d || d === "none" || NON_SPLITTING_DIV_DISPLAYS.has(d)) return false;
  if (d.startsWith("inline ") || d.startsWith("inline-")) return false;
  return true;
}

const BLOCK_RUN_EXCLUDE_TAGS = new Set([
  "IFRAME", "VIDEO", "AUDIO", "CANVAS", "INPUT", "TEXTAREA", "SELECT", "OPTION", "OBJECT", "EMBED", "PRE", "SCRIPT", "STYLE", "NOSCRIPT",
]);

const PRESERVED_INLINE_TAGS = new Set([
  "A", "CODE", "STRONG", "B", "EM", "I", "MARK", "SUB", "SUP", "U", "S", "DEL", "INS", "SPAN", "SMALL", "ABBR",
]);

const MAIN_AREA_CHROME_SELECTOR =
  "nav, aside, header, footer, [role='navigation'], [role='complementary'], [role='banner'], [role='contentinfo']";

export const WALKED_ATTR = "data-bf-walked";
export const QUEUED_ATTR = "data-bf-queued";
export const TRANSLATED_ATTR = "data-bf-translated";
export const WRAPPER_CLASS = "bf-translate-wrapper";
export const INLINE_RUN_CLASS = "bf-inline-run";

export function hasTranslationBoundaryAncestor(el, seen = null) {
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (seen?.has(cur) && cur !== el) return true;
    if (
      cur.hasAttribute?.(WALKED_ATTR) ||
      cur.hasAttribute?.(QUEUED_ATTR) ||
      cur.classList?.contains?.(WRAPPER_CLASS)
    ) {
      return true;
    }
    if (cur.parentElement) {
      cur = cur.parentElement;
    } else {
      const rn = cur.getRootNode?.();
      cur = rn?.host || null;
    }
  }
  return false;
}

export function hasTranslationBoundaryDescendant(el, seen = null) {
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

function collectUniqueSelectorTargets(root, selectors = [], onShadowRoot = null) {
  const targets = [];
  const pushed = new Set();
  const visitedRoots = new Set();

  const scanRoot = (scope) => {
    if (!scope || visitedRoots.has(scope)) return;
    visitedRoots.add(scope);
    for (const sel of selectors) {
      try {
        if (scope.nodeType === 1 && scope.matches?.(sel) && !pushed.has(scope)) {
          pushed.add(scope);
          targets.push(scope);
        }
        scope.querySelectorAll?.(sel).forEach((el) => {
          if (!pushed.has(el)) {
            pushed.add(el);
            targets.push(el);
          }
        });
      } catch {}
    }
    // Pierce open Shadow DOMs under scope so Web Component targets are discoverable in main-area mode too
    try {
      if (scope.nodeType === 1 && scope.shadowRoot && !isOwnExtensionShadowHost(scope)) {
        onShadowRoot?.(scope.shadowRoot);
        scanRoot(scope.shadowRoot);
      }
      const allNodes = scope.querySelectorAll?.("*");
      if (allNodes) {
        for (const node of allNodes) {
          if (node.shadowRoot && !isOwnExtensionShadowHost(node)) {
            onShadowRoot?.(node.shadowRoot);
            scanRoot(node.shadowRoot);
          }
        }
      }
    } catch {}
  };

  scanRoot(root);
  return targets;
}

function compileRegexList(list) {
  if (!Array.isArray(list) || !list.length) return [];
  const compiled = [];
  for (const pat of list) {
    try {
      if (pat) compiled.push(new RegExp(pat));
    } catch {}
  }
  return compiled;
}

const NON_SPACE_SCRIPT_RE =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0e00-\u0e7f\u0e80-\u0eff\u1000-\u109f\u1780-\u17ff]/;

/**
 * Counts semantic words across both space-delimited scripts (Latin, Cyrillic, Arabic, etc.)
 * and non-space-delimited scripts (CJK, Kana, Hangul, Thai, Khmer, Myanmar).
 */
export function countEffectiveWords(text) {
  const s = stripPlaceholderTags(text).trim();
  if (!s) return 0;
  if (NON_SPACE_SCRIPT_RE.test(s)) {
    return (s.match(/[\p{L}\p{N}]/gu) || []).length;
  }
  const tokens = s.split(/[\s/·•|—–]+/).filter((tok) => /\p{L}/u.test(tok));
  return tokens.length;
}

const INVISIBLE_FORMAT_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function isTranslatableText(text, minTextCount = 2, noTranslateRegexes = [], minWordCount = 1) {
  const s = String(text || "").replace(INVISIBLE_FORMAT_RE, "").trim();
  if (s.length < Math.max(1, minTextCount)) return false;
  if (/^[\d\s.,:%$€£¥￥₽₩₹+\-*/=<>()[\]{}!?@#&|^~`'"\\/_—–·•…|]+$/.test(s)) return false;
  if (/^https?:\/\/\S+$/i.test(s)) return false;
  if (/^@\w+$/.test(s)) return false;
  if (/^#[^\s#]+$/.test(s)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return false;
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s)) return false;
  if (minWordCount > 1 && countEffectiveWords(s) < minWordCount) return false;
  for (const re of noTranslateRegexes) {
    try {
      if (re.test(s)) return false;
    } catch {}
  }
  return true;
}

function querySelectorDeep(root, sel) {
  if (!root || !sel) return null;
  try {
    if (root.nodeType === 1 && root.matches?.(sel)) return root;
    const direct = root.querySelector?.(sel) || root.querySelectorAll?.(sel)?.[0] || null;
    if (direct) return direct;
    if (root.nodeType === 1 && root.shadowRoot && !isOwnExtensionShadowHost(root)) {
      const ownShadowHit = querySelectorDeep(root.shadowRoot, sel);
      if (ownShadowHit) return ownShadowHit;
    }
    const allNodes = root.querySelectorAll?.("*");
    if (allNodes) {
      for (const node of allNodes) {
        if (node.shadowRoot && !isOwnExtensionShadowHost(node)) {
          const hit = querySelectorDeep(node.shadowRoot, sel);
          if (hit) return hit;
        }
      }
    }
  } catch {}
  return null;
}

/**
 * Event-driven, Shadow-DOM-piercing, abortable waitForSelectors (surpasses official 50ms polling).
 * Resolves synchronously (0ms) when selectors already exist; otherwise observes DOM mutations up to timeoutMs.
 */
export function waitForRuleSelectors(
  selectors = [],
  { root = typeof document !== "undefined" ? document : null, timeoutMs = 2500, isAborted = null, onCancel = null } = {},
) {
  if (!Array.isArray(selectors) || !selectors.length || !root) {
    return Promise.resolve({ matched: true, timedOut: false, aborted: false });
  }
  const allPresent = () => selectors.every((sel) => querySelectorDeep(root, sel) !== null);
  if (isAborted?.()) {
    return Promise.resolve({ matched: false, timedOut: false, aborted: true });
  }
  if (allPresent()) {
    return Promise.resolve({ matched: true, timedOut: false, aborted: false });
  }
  if (typeof MutationObserver !== "function") {
    return Promise.resolve({ matched: false, timedOut: false, aborted: false });
  }

  const target = root.body || root.documentElement || root;
  if (!target || (target.nodeType !== 1 && target.nodeType !== 9 && target.nodeType !== 11)) {
    return Promise.resolve({ matched: false, timedOut: false, aborted: false });
  }

  const boundedMs = Math.min(Math.max(50, Number(timeoutMs) || 2500), 6000);
  return new Promise((resolve) => {
    let settled = false;
    let obs = null;
    let timer = null;
    let checkTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (checkTimer !== null) clearTimeout(checkTimer);
      obs?.disconnect();
      obs = null;
      resolve(result);
    };

    onCancel?.(() => finish({ matched: false, timedOut: false, aborted: true }));

    obs = new MutationObserver(() => {
      if (isAborted?.()) {
        finish({ matched: false, timedOut: false, aborted: true });
        return;
      }
      if (checkTimer !== null) return;
      checkTimer = setTimeout(() => {
        checkTimer = null;
        if (settled) return;
        if (isAborted?.()) {
          finish({ matched: false, timedOut: false, aborted: true });
          return;
        }
        if (allPresent()) {
          finish({ matched: true, timedOut: false, aborted: false });
        }
      }, 40);
    });

    try {
      obs.observe(target, { childList: true, subtree: true });
    } catch {
      finish({ matched: false, timedOut: false, aborted: false });
      return;
    }

    timer = setTimeout(() => {
      finish({ matched: allPresent(), timedOut: !allPresent(), aborted: false });
    }, boundedMs);
  });
}

export function isAlreadyTargetLanguage(text, targetLanguage = "zh-CN", configuredPairs = []) {
  const clean = stripPlaceholderTags(text)
    .replace(/https?:\/\/\S+/g, "")
    .replace(INVISIBLE_FORMAT_RE, "")
    .replace(/[\d\s\p{P}\p{S}]/gu, "");

  if (clean.length === 0) return false;

  const target = normalizeLang(targetLanguage);
  if (target === "auto") return false;

  const base = target.toLowerCase().split("-")[0];
  const total = clean.length;

  const zhCount = (clean.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const kanaCount = (clean.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const koCount = (clean.match(/[\uac00-\ud7af\u1100-\u11ff]/g) || []).length;
  const cyrCount = (clean.match(/[\u0400-\u04ff]/g) || []).length;
  const arCount = (clean.match(/[\u0600-\u06ff]/g) || []).length;
  const thCount = (clean.match(/[\u0e00-\u0e7f]/g) || []).length;
  const latinCount = (clean.match(/[A-Za-z\u00c0-\u024f]/g) || []).length;

  // Single CJK/Kana/Hangul letter mixed with digits (e.g. "1.7万", "5天", "3件") is already target language
  if (total < 2) {
    if (base === "zh" && zhCount === 1) {
      return isSameLang("zh-CN", target, configuredPairs) && isSameLang("zh-TW", target, configuredPairs);
    }
    if (base === "ja" && kanaCount === 1) return true;
    if (base === "ko" && koCount === 1) return true;
    return false;
  }

  if (base === "zh") {
    const looksChinese = zhCount / total >= 0.35 && kanaCount / total < 0.08 && koCount / total < 0.08;
    if (!looksChinese) return false;
    return isSameLang("zh-CN", target, configuredPairs) && isSameLang("zh-TW", target, configuredPairs);
  }
  if (base === "ja") return (kanaCount + zhCount) / total >= 0.45 && kanaCount >= 1;
  if (base === "ko") return koCount / total >= 0.35;
  if (base === "ru") return cyrCount / total >= 0.5;
  if (base === "ar") return arCount / total >= 0.5;
  if (base === "th") return thCount / total >= 0.45;
  if (base === "en") {
    if (latinCount / total < 0.85) return false;
    const words = String(text || "").toLowerCase().match(/\b[a-z]+\b/g) || [];
    if (words.length < 4) return false;
    const stops = new Set(["the", "and", "of", "to", "in", "is", "for", "that", "with", "on", "are", "this"]);
    return words.filter((w) => stops.has(w)).length >= 2;
  }

  // Romance, Germanic, Vietnamese stopword/script detection
  const detected = detectLang(stripPlaceholderTags(text));
  return detected !== "auto" && isSameLang(detected, target, configuredPairs);
}

const COMPOUND_SELECTOR_CACHE = new WeakMap();
let compoundProbeEl = null;

function getCompoundSelector(selectors) {
  if (!Array.isArray(selectors) || selectors.length === 0) return "";
  const cached = COMPOUND_SELECTOR_CACHE.get(selectors);
  if (cached && cached.len === selectors.length) return cached.joined;
  const cleaned = [];
  for (let i = 0; i < selectors.length; i++) {
    const s = String(selectors[i] || "").trim();
    if (s) cleaned.push(s);
  }
  if (!cleaned.length) {
    COMPOUND_SELECTOR_CACHE.set(selectors, { len: selectors.length, joined: "" });
    return "";
  }
  let joined = cleaned.join(", ");
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    if (!compoundProbeEl) compoundProbeEl = document.createElement("div");
    try {
      compoundProbeEl.matches(joined);
    } catch {
      const valid = cleaned.filter((s) => {
        try {
          compoundProbeEl.matches(s);
          return true;
        } catch {
          return false;
        }
      });
      joined = valid.join(", ");
    }
  }
  COMPOUND_SELECTOR_CACHE.set(selectors, { len: selectors.length, joined });
  return joined;
}

let activeSelectorCache = null;

function getSelectorCacheMap(selectors) {
  if (!activeSelectorCache || !selectors) return null;
  let map = activeSelectorCache.get(selectors);
  if (!map) {
    map = new WeakMap();
    activeSelectorCache.set(selectors, map);
  }
  return map;
}

function matchesAnySelector(el, selectors) {
  if (!selectors?.length || !el) return false;
  const compound = getCompoundSelector(selectors);
  if (compound) {
    const memo = getSelectorCacheMap(selectors);
    if (memo) {
      const path = [];
      let cur = el;
      let hit = false;
      while (cur && cur.nodeType === 1) {
        const cached = memo.get(cur);
        if (cached !== undefined) {
          hit = cached;
          break;
        }
        path.push(cur);
        let selfMatched = false;
        try {
          selfMatched = Boolean(cur.matches?.(compound));
        } catch {}
        if (selfMatched) {
          hit = true;
          break;
        }
        cur = cur.parentElement;
      }
      for (let i = 0; i < path.length; i++) {
        memo.set(path[i], hit);
      }
      return hit;
    }
    try {
      return Boolean(el.closest?.(compound) || el.matches?.(compound));
    } catch {}
  }
  for (const sel of selectors) {
    try {
      if (el.matches?.(sel) || el.closest?.(sel)) return true;
    } catch {}
  }
  return false;
}

function matchesSelectorDirect(el, selectors) {
  if (!selectors?.length || !el) return false;
  const compound = getCompoundSelector(selectors);
  if (compound) {
    try {
      return Boolean(el.matches?.(compound));
    } catch {}
  }
  for (const sel of selectors) {
    try {
      if (el.matches?.(sel)) return true;
    } catch {}
  }
  return false;
}

const REGEX_CACHE = new Map();
function getCachedRegex(raw, defaultFlags = "") {
  const key = `${defaultFlags}\u0000${raw}`;
  if (REGEX_CACHE.has(key)) return REGEX_CACHE.get(key);
  let compiled = null;
  try {
    const str = String(raw || "");
    const slashMatch = str.match(/^\/(.+)\/([gimsuy]*)$/);
    compiled = slashMatch
      ? new RegExp(slashMatch[1], slashMatch[2].replace("g", ""))
      : new RegExp(str, defaultFlags);
  } catch {
    compiled = null;
  }
  if (REGEX_CACHE.size > 512) REGEX_CACHE.clear();
  REGEX_CACHE.set(key, compiled);
  return compiled;
}

function matchesSelectorRegexes(el, regexSpec) {
  if (!regexSpec || !el) return false;
  if (Array.isArray(regexSpec)) {
    if (!regexSpec.length) return false;
    const cls = typeof el.className === "string" ? el.className : el.getAttribute?.("class") || "";
    const id = el.id || "";
    const descriptor = `${el.tagName || ""} ${id} ${cls}`.trim();
    if (!descriptor) return false;
    for (const raw of regexSpec) {
      const re = getCachedRegex(raw, "i");
      if (re?.test(descriptor)) return true;
    }
    return false;
  }
  if (typeof regexSpec === "object") {
    const text = (el.textContent || "").trim();
    for (const [sel, patterns] of Object.entries(regexSpec)) {
      if (!Array.isArray(patterns) || !patterns.length) continue;
      let matched = false;
      try {
        matched = Boolean(el.matches?.(sel) || el.closest?.(sel));
      } catch {}
      if (!matched) continue;
      for (const raw of patterns) {
        const re = getCachedRegex(raw, "");
        if (re?.test(text)) return true;
      }
    }
  }
  return false;
}

export function yieldToHostScheduler(priority = "background", idleTimeoutMs = 120) {
  if (typeof globalThis.scheduler?.postTask === "function") {
    return globalThis.scheduler.postTask(() => {}, { priority });
  }
  if (typeof globalThis.requestIdleCallback === "function") {
    if (priority === "user-blocking" || priority === "user-visible") {
      return new Promise((r) => setTimeout(r, 0));
    }
    return new Promise((r) => globalThis.requestIdleCallback(() => r(), { timeout: idleTimeoutMs }));
  }
  return new Promise((r) => setTimeout(r, 0));
}

export function shouldPreserveElementNewlines(el, siteRule = null) {
  if (!el || el.nodeType !== 1) return false;
  if (el.tagName === "PRE") return true;
  if (siteRule?.likePreSelectors?.some((s) => { try { return el.matches?.(s) || el.closest?.(s); } catch { return false; } })) {
    return true;
  }
  const cs = getSafeStyle(el);
  if (cs && (cs.whiteSpace?.startsWith("pre") || cs.whiteSpace === "break-spaces")) {
    return true;
  }
  return false;
}

export function isPreLikeElement(el, siteRule = null) {
  if (!el || el.nodeType !== 1) return false;
  if (el.tagName === "PRE") return true;
  const likePre = siteRule?.likePreSelectors;
  if (!likePre?.length || !matchesSelectorDirect(el, likePre)) return false;
  const raw = el.textContent || "";
  if (!raw.includes("\n")) return false;
  // Preserve rich interactive markup (e.g. YouTube timestamp links) unless forceFormatPre is explicitly enabled
  if (!siteRule?.forceFormatPre && el.querySelector?.("a, button, code, input")) return false;
  return true;
}

export function splitPreLikeText(text) {
  const lines = [];
  const pattern = /([^\r\n]*)(\r\n|\r|\n|$)/g;
  let match;
  while ((match = pattern.exec(String(text || "")))) {
    if (match[0] === "" && pattern.lastIndex === String(text || "").length) break;
    const raw = match[1];
    const leading = raw.match(/^\s*/)?.[0] ?? "";
    const trailing = raw.match(/\s*$/)?.[0] ?? "";
    const end = trailing.length ? raw.length - trailing.length : raw.length;
    lines.push({
      leading,
      text: raw.slice(leading.length, end),
      trailing,
      newline: match[2],
    });
    if (!match[2]) break;
  }
  return lines;
}

export function joinPreLikeTranslation(lines, translations) {
  let idx = 0;
  return lines
    .map((line) => {
      const translated = line.text ? (translations[idx++] ?? line.text) : "";
      return `${line.leading}${translated}${line.trailing}${line.newline}`;
    })
    .join("");
}

function resolveRuleExcludeTagSet(siteRule = null) {
  const tags = new Set(CORE_EXCLUDE_TAGS);
  const ruleTags = Array.isArray(siteRule?.excludeTags) ? siteRule.excludeTags : Array.from(EXCLUDE_TAGS);
  for (const t of ruleTags) tags.add(String(t || "").toUpperCase());
  for (const t of siteRule?.removeExcludeTags || []) tags.delete(String(t || "").toUpperCase());
  return tags;
}

function resolveRuleStayOriginalTagSet(siteRule = null) {
  const base = Array.isArray(siteRule?.stayOriginalTags) ? siteRule.stayOriginalTags : ["CODE", "TT", "SAMP"];
  const tags = new Set(base.map((t) => String(t || "").toUpperCase()));
  for (const t of siteRule?.removeStayOriginalTags || []) tags.delete(String(t || "").toUpperCase());
  return tags;
}

export function isExcludedElement(
  el,
  excludeSelectors = [],
  stayOriginalSelectors = [],
  {
    allowPre = false,
    excludeSelectorsRegexes = [],
    excludeTagSet = EXCLUDE_TAGS,
    allowNotranslate = false,
    includeSelectors = [],
    skipIgnoreSelectors = [],
  } = {},
) {
  if (!el || el.nodeType !== 1) return true;
  if (isOwnExtensionShadowHost(el)) return true;
  const tagUpper = upperTagOf(el);
  if (isForeignNamespaceNode(el)) return true;
  if (!(allowPre && tagUpper === "PRE") && excludeTagSet.has(tagUpper)) return true;
  if (el.isContentEditable) return true;
  if (el.classList?.contains(WRAPPER_CLASS) || el.closest?.(`.${WRAPPER_CLASS}`)) return true;
  const rescuedBySkipIgnore = skipIgnoreSelectors?.length && matchesSelectorDirect(el, skipIgnoreSelectors);
  if (!allowNotranslate && !rescuedBySkipIgnore && (el.getAttribute?.("translate") === "no" || el.classList?.contains("notranslate"))) return true;
  const closestIgnore = allowNotranslate || rescuedBySkipIgnore
    ? "svg, math, [contenteditable='true']"
    : "svg, math, [translate='no'], .notranslate, [contenteditable='true']";
  if (allowPre && el.tagName === "PRE") {
    if (el.closest?.(closestIgnore)) return true;
  } else {
    const ancestorBlockTags = [];
    if (excludeTagSet.has("PRE")) ancestorBlockTags.push("pre");
    if (excludeTagSet.has("CODE")) ancestorBlockTags.push("code");
    const closestSel = ancestorBlockTags.length ? `${ancestorBlockTags.join(", ")}, ${closestIgnore}` : closestIgnore;
    if (el.closest?.(closestSel)) return true;
  }
  if (!rescuedBySkipIgnore && matchesAnySelector(el, stayOriginalSelectors)) return true;
  if (!rescuedBySkipIgnore && matchesSelectorRegexes(el, excludeSelectorsRegexes)) return true;
  if (excludeSelectors?.length) {
    // Fast C++ pre-check (with ancestor memoization inside withStyleCache):
    // if neither `el` nor any ancestor matches the compound exclude selector, skip the per-selector loop completely.
    if (!matchesAnySelector(el, excludeSelectors)) return false;
    let directExcluded = false;
    let ancestorExcluded = false;
    for (const sel of excludeSelectors) {
      let hit = null;
      try {
        if (el.matches?.(sel)) {
          directExcluded = true;
          continue;
        }
        hit = el.closest?.(sel) || null;
      } catch {}
      if (!hit) continue;
      if (hit === el) {
        directExcluded = true;
      } else {
        // Match official 1.36.5_0 hb(): an excluded strict ancestor prunes its entire subtree
        // unless that ancestor itself is matched by `includeSelectors` / `skipIgnoreSelectors`.
        // Broad descendant selectors (e.g. `[data-testid='tweet'] .css-175oi2r span`) must NOT
        // rescue children out of excluded ancestors like quoted-tweet usernames or action bars.
        const ancestorRescued =
          (skipIgnoreSelectors?.length && matchesSelectorDirect(hit, skipIgnoreSelectors)) ||
          (includeSelectors?.length && matchesSelectorDirect(hit, includeSelectors));
        if (!ancestorRescued) {
          ancestorExcluded = true;
          break;
        }
      }
    }
    if (ancestorExcluded) {
      return !rescuedBySkipIgnore;
    }
    if (directExcluded) {
      if (rescuedBySkipIgnore) return false;
      if (includeSelectors?.length && matchesSelectorDirect(el, includeSelectors)) return false;
      return true;
    }
  }
  return false;
}

let activeStyleCache = null;

function getSafeStyle(el, styleCache = null) {
  if (!el || typeof getComputedStyle !== "function") return null;
  const cache = styleCache || activeStyleCache;
  if (cache && cache.has(el)) {
    return cache.get(el);
  }
  try {
    const cs = getComputedStyle(el);
    if (cache && cs) cache.set(el, cs);
    return cs;
  } catch {
    return null;
  }
}

export function withStyleCache(fn) {
  const prevStyle = activeStyleCache;
  const prevSel = activeSelectorCache;
  activeStyleCache = new WeakMap();
  activeSelectorCache = new WeakMap();
  try {
    return fn();
  } finally {
    activeStyleCache = prevStyle;
    activeSelectorCache = prevSel;
  }
}

function nextParentOrShadowHost(el) {
  if (!el) return null;
  if (el.parentElement) return el.parentElement;
  const rn = el.getRootNode?.();
  return rn?.host && rn.host.nodeType === 1 ? rn.host : null;
}

function isVisuallyHiddenStyle(style) {
  if (!style) return false;
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.visibility === "collapse" ||
    style.opacity === "0" ||
    style.contentVisibility === "hidden"
  ) {
    return true;
  }
  if (style.clip === "rect(0px, 0px, 0px, 0px)" || /^inset\(\s*(?:50|100)%\s*\)$/i.test(style.clipPath || "")) {
    return true;
  }
  return false;
}

export function isElementVisible(
  el,
  {
    checkZeroRect = true,
    checkAncestors = false,
    contentVisibilityAuto = false,
    styleCache = null,
    skipLayoutReads = false,
  } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  if (el.hidden === true || el.hasAttribute?.("hidden")) return false;
  const style = getSafeStyle(el, styleCache);
  const isContents = style?.display === "contents";
  if (isVisuallyHiddenStyle(style)) return false;

  // CSS-only visibility fast path for pre-paint cache hydration: checks hidden/display/visibility/opacity/clip
  // via getComputedStyle (Style Recalc only, ZERO synchronous Layout/Reflow).
  if (skipLayoutReads) {
    if (checkAncestors) {
      let cur = nextParentOrShadowHost(el);
      while (cur && cur.nodeType === 1) {
        if (cur.hidden === true || cur.hasAttribute?.("hidden")) return false;
        const cs = getSafeStyle(cur, styleCache);
        if (isVisuallyHiddenStyle(cs)) return false;
        if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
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
    if ((rect.width <= 1 || rect.height <= 1) && clipped) {
      return false;
    }
    if (rect.width === 0 && rect.height === 0) {
      // Container elements (especially unstyled inline Web Components or wrappers around floated/fixed/absolute children)
      // can report a 0x0 rect while their descendants are fully visible when overflow is not clipped.
      if (checkZeroRect || clipped || (!el.children?.length && !el.shadowRoot)) {
        return false;
      }
    }
  }

  if (checkAncestors && !usedNativeCheck) {
    let cur = nextParentOrShadowHost(el);
    while (cur && cur.nodeType === 1) {
      if (cur.hidden === true || cur.hasAttribute?.("hidden")) return false;
      const cs = getSafeStyle(cur, styleCache);
      if (isVisuallyHiddenStyle(cs)) return false;
      if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
      cur = nextParentOrShadowHost(cur);
    }
  }

  return true;
}

/**
 * Resolves the root container(s) to translate based on `translationArea` ("main" | "all")
 * and `siteRule.mainFrameSelector` + Readability mainContentScore fallback.
 */
export function resolveTranslationRoots(doc, siteRule = null, translationArea = "all", { skipLayoutReads = false } = {}) {
  const visFn = skipLayoutReads
    ? (el, visOpts = {}) => isElementVisible(el, { ...visOpts, skipLayoutReads: true })
    : isElementVisible;
  return resolveTranslationRootsWithVisibility(doc, siteRule, translationArea, visFn);
}

export function isInlineDisplayStyle(style) {
  return Boolean(
    style &&
      NON_SPLITTING_DIV_DISPLAYS.has(style.display) &&
      (!style.float || style.float === "none") &&
      style.position !== "absolute" &&
      style.position !== "fixed",
  );
}

function hasDirectNonEmptyText(el) {
  if (!el?.childNodes) return false;
  for (const n of el.childNodes) {
    if (n.nodeType === 3 && (n.nodeValue || "").trim().length > 0) return true;
  }
  return false;
}

function isVisibleLineBreak(node, extraInlineSelectors = [], styleCache = null) {
  if (!node || node.nodeType !== 1 || node.tagName !== "BR") return false;
  if (matchesSelectorDirect(node, extraInlineSelectors)) return false;
  if (node.hidden === true || node.hasAttribute?.("hidden")) return false;
  const cs = getSafeStyle(node, styleCache);
  if (cs && cs.display === "none") return false;
  return true;
}

function hasBlockDescendant(el, opts = {}, depth = 0) {
  if (!el?.children?.length || depth > 4) return false;
  const { extraInlineSelectors = [], extraBlockSelectors = [], inlineTagSet = null, extraBlockTagSet = null, styleCache = null } = opts;
  for (const child of el.children) {
    const tag = upperTagOf(child);
    if (matchesSelectorDirect(child, extraInlineSelectors) || inlineTagSet?.has(tag)) continue;
    if (isVisibleLineBreak(child, extraInlineSelectors, styleCache)) return true;
    if (!isElementVisible(child, { styleCache })) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors) || extraBlockTagSet?.has(tag)) return true;
    if (CONTAINER_BLOCK_TAGS.has(tag) && tag !== "DIV") return true;
    const cs = getSafeStyle(child, styleCache);
    if (tag === "DIV") {
      if (!isInlineDisplayStyle(cs)) return true;
    } else if (cs && isBlockFlowDisplay(cs.display)) {
      return true;
    }
    if (hasBlockDescendant(child, opts, depth + 1)) return true;
  }
  return false;
}

const PROSE_SEMANTIC_TAGS = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD",
]);
const PROSE_PHRASING_TAGS = new Set([
  "SPAN", "EM", "STRONG", "B", "I", "MARK", "SMALL", "SUB", "SUP",
]);

function hasInlineProseContext(parent, selfEl, opts = {}) {
  if (!parent) return false;
  if (hasDirectNonEmptyText(parent)) return true;
  if (PROSE_SEMANTIC_TAGS.has(parent.tagName)) return true;
  for (const sib of parent.children || []) {
    if (sib === selfEl) continue;
    if (PROSE_PHRASING_TAGS.has(sib.tagName) && (sib.textContent || "").trim().length > 0 && !hasBlockDescendant(sib, opts)) {
      return true;
    }
  }
  return false;
}

export function isInlineLayoutDiv(
  el,
  parent = null,
  { extraInlineSelectors = [], extraBlockSelectors = [], inlineTagSet = null, extraBlockTagSet = null, forSerialization = false, styleCache = null } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  const tag = upperTagOf(el);
  if (matchesSelectorDirect(el, extraInlineSelectors) || inlineTagSet?.has(tag)) return true;
  if (matchesSelectorDirect(el, extraBlockSelectors) || extraBlockTagSet?.has(tag)) return false;
  if (tag !== "DIV") return false;
  const cs = getSafeStyle(el, styleCache);
  if (!isInlineDisplayStyle(cs)) return false;
  const opts = { extraInlineSelectors, extraBlockSelectors, inlineTagSet, extraBlockTagSet, styleCache };
  if (hasBlockDescendant(el, opts)) return false;
  if (cs.display === "inline" || forSerialization) return true;
  return hasInlineProseContext(parent, el, opts);
}

function isFlexOrGridBlockifiedInline(child, parentEl, parentStyle, opts = {}) {
  if (!child || child.nodeType !== 1 || !parentStyle) return false;
  const parentDisp = String(parentStyle.display || "").toLowerCase();
  if (parentDisp !== "inline-flex" && parentDisp !== "flex" && parentDisp !== "inline-grid") return false;
  if (CONTAINER_BLOCK_TAGS.has(child.tagName)) return false;
  if (matchesSelectorDirect(child, opts.extraBlockSelectors)) return false;
  const cs = getSafeStyle(child, opts.styleCache);
  if (cs && ((cs.float && cs.float !== "none") || cs.position === "absolute" || cs.position === "fixed")) {
    return false;
  }
  if (parentDisp === "inline-flex" || parentDisp === "inline-grid") {
    return true;
  }
  // CSS Flexbox blockifies inline children of `display: flex` (including nested `inline-flex`
  // whose own parent is flex/grid). For horizontal flex rows, phrasing children next to direct
  // text (e.g. `<time class="inline-flex">Dec 17<span> | </span>20:58:02 PST</time>`) or inline
  // icon SVGs are flex-item-blockified rather than vertical prose block boundaries.
  const dir = String(parentStyle.flexDirection || "row").toLowerCase();
  if (!dir.startsWith("row")) return false;
  if (upperTagOf(child) === "SVG") return true;
  if (hasDirectNonEmptyText(parentEl)) return true;
  return false;
}

export function shouldDescendIntoChildren(
  el,
  atomicBlockSelectors = [],
  { extraInlineSelectors = [], extraBlockSelectors = [], inlineTagSet = null, extraBlockTagSet = null, styleCache = null } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  if (el.shadowRoot) return true;
  if (matchesAnySelector(el, atomicBlockSelectors)) return false;

  const allChildren = Array.from(el.children || []).filter((c) => !c.classList?.contains(WRAPPER_CLASS));
  if (!allChildren.length) return false;

  const inlineOpts = { extraInlineSelectors, extraBlockSelectors, inlineTagSet, extraBlockTagSet, styleCache };
  for (const child of allChildren) {
    const childTag = upperTagOf(child);
    if (matchesSelectorDirect(child, extraInlineSelectors) || inlineTagSet?.has(childTag)) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors) || extraBlockTagSet?.has(childTag)) return true;
    if (child.shadowRoot) return true;
    if (isVisibleLineBreak(child, extraInlineSelectors, styleCache) || childTag === "HR") return true;
    if (CONTAINER_BLOCK_TAGS.has(childTag)) {
      if (childTag === "DIV" && isInlineLayoutDiv(child, el, inlineOpts)) continue;
      return true;
    }
    if (hasBlockDescendant(child, inlineOpts)) return true;
    if (child.tagName?.includes("-") && child.children?.length > 0 && !matchesAnySelector(child, atomicBlockSelectors)) {
      if (shouldDescendIntoChildren(child, atomicBlockSelectors, inlineOpts)) {
        return true;
      }
    }
  }

  const children = allChildren.filter((c) => isElementVisible(c, { styleCache }));
  if (!children.length) {
    const hasDirectText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0,
    );
    return !hasDirectText;
  }

  const selfStyle = getSafeStyle(el, styleCache);
  for (const child of children) {
    const childTag = upperTagOf(child);
    if (matchesSelectorDirect(child, extraInlineSelectors) || inlineTagSet?.has(childTag)) continue;
    if (childTag === "DIV" && isInlineLayoutDiv(child, el, inlineOpts)) continue;
    if (isFlexOrGridBlockifiedInline(child, el, selfStyle, inlineOpts)) continue;
    const cs = getSafeStyle(child, styleCache);
    if (cs) {
      if (isBlockFlowDisplay(cs.display)) return true;
      if (cs.float && cs.float !== "none") return true;
      if (cs.position === "absolute" || cs.position === "fixed") return true;
    }
  }

  const isFlexOrGrid =
    selfStyle &&
    (selfStyle.display === "flex" ||
      selfStyle.display === "inline-flex" ||
      selfStyle.display === "grid" ||
      selfStyle.display === "inline-grid");

  if (isFlexOrGrid && children.length >= 2) {
    const textBearingChildren = children.filter((c) => (c.textContent || "").trim().length > 0);
    if (textBearingChildren.length >= 1) return true;
  }

  const hasMedia = children.some(
    (c) => MEDIA_OR_CONTROL_TAGS.has(upperTagOf(c)) || Boolean(c.querySelector?.("img, svg, picture")),
  );
  if (hasMedia) {
    const hasDirectText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0,
    );
    const textChildren = children.filter((c) => (c.textContent || "").trim().length > 0);
    if (!hasDirectText && textChildren.length >= 1) return true;
  }

  const isPreWrappedProse = Boolean(
    selfStyle && (selfStyle.whiteSpace?.startsWith("pre") || selfStyle.whiteSpace === "break-spaces"),
  );
  const allInlineFragments = children.every(
    (c) =>
      PROSE_PHRASING_TAGS.has(c.tagName) ||
      c.tagName === "A" ||
      c.tagName === "CODE" ||
      (c.tagName === "DIV" && isInlineLayoutDiv(c, el, inlineOpts)),
  );
  const hasAdjacentSpaceInChild =
    allInlineFragments &&
    !children.every((c) => c.tagName === "A" || c.tagName === "BUTTON") &&
    children.some((c) => /^ | $/.test(c.textContent || ""));

  if (
    !isPreWrappedProse &&
    !hasAdjacentSpaceInChild &&
    !["P", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "FIGCAPTION", "DD", "DT"].includes(el.tagName)
  ) {
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.nodeValue || "").trim())
      .join("");
    const textChildren = children.filter((c) => (c.textContent || "").trim().length > 0);
    if (!directText && textChildren.length >= 2) return true;
  }

  return false;
}

function isBlockBoundaryForRun(node, parentEl, opts, parentStyle = null) {
  if (!node || node.nodeType !== 1) return true;
  if (
    node.classList?.contains(WRAPPER_CLASS) ||
    node.classList?.contains(INLINE_RUN_CLASS) ||
    node.classList?.contains("bf-br-segment") ||
    node.hasAttribute?.(WALKED_ATTR) ||
    node.hasAttribute?.(QUEUED_ATTR)
  ) {
    return true;
  }
  if (node.shadowRoot && !isOwnExtensionShadowHost(node)) return true;
  const tag = upperTagOf(node);
  if (BLOCK_RUN_EXCLUDE_TAGS.has(tag)) return true;
  if (matchesSelectorDirect(node, opts.extraInlineSelectors) || opts.inlineTagSet?.has(tag)) return false;
  if (tag === "BR" || tag === "HR") return true;
  if (matchesSelectorDirect(node, opts.extraBlockSelectors) || opts.extraBlockTagSet?.has(tag)) return true;
  if (tag === "DIV" && isInlineLayoutDiv(node, parentEl, opts)) return false;
  if (CONTAINER_BLOCK_TAGS.has(tag)) return true;
  if (isFlexOrGridBlockifiedInline(node, parentEl, parentStyle || getSafeStyle(parentEl, opts.styleCache), opts)) {
    return hasBlockDescendant(node, opts);
  }
  const cs = getSafeStyle(node, opts.styleCache);
  if (cs && (isBlockFlowDisplay(cs.display) || (cs.float && cs.float !== "none") || cs.position === "absolute" || cs.position === "fixed")) {
    return true;
  }
  if (hasBlockDescendant(node, opts)) return true;
  return false;
}

/**
 * Pure read-only planner for contiguous mixed text + inline nodes alongside block children.
 * Separating planning from DOM insertion prevents interleaved style/layout thrashing on
 * large pages with complex CSS (:has() / Tailwind v4).
 */
function planMixedBlockInlineRuns(el, opts = {}) {
  if (!el || el.nodeType !== 1 || !el.childNodes?.length) return [];
  if (
    el.classList?.contains(INLINE_RUN_CLASS) ||
    el.classList?.contains("bf-br-segment") ||
    el.classList?.contains(WRAPPER_CLASS) ||
    el.hasAttribute?.(WALKED_ATTR) ||
    el.hasAttribute?.(QUEUED_ATTR)
  ) {
    return [];
  }
  if (!hasDirectNonEmptyText(el)) return [];

  const {
    excludeSelectors = [],
    stayOriginalSelectors = [],
    excludeSelectorsRegexes = [],
    minTextCount = 2,
  } = opts;
  const rawNodes = Array.from(el.childNodes);
  const parentStyle = getSafeStyle(el);
  const runs = [];
  let current = [];

  const flush = () => {
    if (!current.length) return;
    let start = 0;
    let end = current.length;
    while (start < end && current[start].nodeType === 3 && !(current[start].nodeValue || "").trim()) {
      start += 1;
    }
    while (end > start && current[end - 1].nodeType === 3 && !(current[end - 1].nodeValue || "").trim()) {
      end -= 1;
    }
    const trimmed = current.slice(start, end);
    current = [];
    if (!trimmed.length) return;
    const hasDirectText = trimmed.some((n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0);
    if (hasDirectText) {
      const plain = trimmed
        .filter((n) => {
          if (n.nodeType === 3) return true;
          if (n.nodeType !== 1) return false;
          if (n.tagName === "BR") return false;
          return !matchesAnySelector(n, excludeSelectors) && !matchesSelectorRegexes(n, excludeSelectorsRegexes);
        })
        .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent) || "")
        .join("")
        .trim();
      if (isTranslatableText(plain, minTextCount)) {
        runs.push(trimmed);
      }
    }
  };

  for (const child of rawNodes) {
    if (child.nodeType === 3) {
      current.push(child);
      continue;
    }
    if (child.nodeType !== 1) {
      flush();
      continue;
    }
    if (isBlockBoundaryForRun(child, el, opts, parentStyle)) {
      flush();
      continue;
    }
    const isInlineStayOriginal =
      child.tagName === "CODE" ||
      child.tagName === "TT" ||
      child.tagName === "SAMP" ||
      child.getAttribute?.("translate") === "no" ||
      child.classList?.contains("notranslate") ||
      matchesAnySelector(child, stayOriginalSelectors);
    if (child.tagName !== "BR" && !isInlineStayOriginal && matchesAnySelector(child, excludeSelectors)) {
      flush();
      continue;
    }
    current.push(child);
  }
  flush();
  return runs;
}

function applyMixedBlockInlineRuns(el, runs) {
  if (!runs?.length) return [];
  const doc = el?.ownerDocument || document;
  if (!doc?.createElement || typeof el.insertBefore !== "function") return [];

  const created = [];
  for (const nodes of runs) {
    if (!nodes?.length || nodes[0]?.parentNode !== el) continue;
    // Use <font> (matching official 1.35.4_0) so author CSS selectors like `div > span` / `li > span`
    // never accidentally style synthetic inline run wrappers.
    const runEl = doc.createElement("font");
    runEl.className = INLINE_RUN_CLASS;
    el.insertBefore(runEl, nodes[0]);
    for (const n of nodes) runEl.appendChild(n);
    created.push(runEl);
  }
  return created;
}

/**
 * Wraps contiguous mixed text + inline nodes alongside block children into <font class="bf-inline-run">
 * so prose next to nested lists, quotes, or divs is never dropped during child descent.
 */
export function splitMixedBlockInlineRuns(el, opts = {}) {
  const runs = planMixedBlockInlineRuns(el, opts);
  return applyMixedBlockInlineRuns(el, runs).length > 0;
}

export function unwrapInlineRuns(root) {
  if (!root?.querySelectorAll) return;
  for (const sel of [`.${INLINE_RUN_CLASS}`, ".bf-br-segment"]) {
    root.querySelectorAll(sel).forEach((run) => {
      const parent = run.parentNode;
      if (!parent) return;
      while (run.firstChild) parent.insertBefore(run.firstChild, run);
      run.remove();
      try { parent.normalize(); } catch {}
    });
  }
}

const BATCH_BOILERPLATE_RE =
  /^(?:v?\d+(?:\.\d+){0,3}[a-z]?|\$?\d[\d,.\s]*[%$€£¥kmbKMB+]?|[\d/:.\-\s]+(?:am|pm|utc|pst|est|gmt)?|[A-Z]{2,6}\d{0,4}|[a-z0-9_-]{1,12}\.(?:js|ts|py|go|rs|json|md|css|html)|[+-]?\d+(?:\.\d+)?\s*(?:ms|s|m|h|d|kb|mb|gb|tb|px|rem|em|pt|%))$/i;

const BATCH_PROTECTED_PROSE_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"]);

function batchStructureKey(el) {
  const parts = [];
  let cur = el;
  for (let i = 0; i < 4 && cur && cur.nodeType === 1; i++) {
    const cls = typeof cur.className === "string"
      ? cur.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).sort().join(".")
      : "";
    parts.push(cls ? `${cur.tagName}.${cls}` : cur.tagName);
    if (cur.tagName === "BODY" || cur.tagName === "MAIN" || cur.tagName === "ARTICLE") break;
    cur = cur.parentElement;
  }
  return parts.reverse().join(">");
}

function isBatchPatternBoilerplateText(text) {
  const s = String(text || "").trim();
  if (!s || s.length > 36) return false;
  if (BATCH_BOILERPLATE_RE.test(s)) return true;
  if (countEffectiveWords(s) <= 2 && s.length <= 14 && /^[A-Z0-9\s/·•|_-]+$/.test(s)) return true;
  if (s.length <= 10 && /\d/.test(s) && !/[.!?。！？]/.test(s)) return true;
  return false;
}

/**
 * Structural repetition (`batchPattern`) detector surpassing official `1.36.5_0`:
 * groups candidates by DOM ancestor/tag path and skips repetitive UI token slots
 * (prices, metrics, version tags, short codes, uppercase badges, timestamps) while
 * protecting real prose, headings, chat logs (`role="log"`), and feeds (`role="feed"`).
 */
export function detectBatchPatternIndices(
  elements = [],
  { minConsecutiveCount = 4, confidenceThreshold = 0.75 } = {},
) {
  const skipped = new Set();
  if (!Array.isArray(elements) || elements.length < minConsecutiveCount) return skipped;

  const groups = new Map();
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!el || el.nodeType !== 1) continue;
    if (BATCH_PROTECTED_PROSE_TAGS.has(el.tagName)) continue;
    const role = el.getAttribute?.("role");
    if (role === "log" || role === "feed" || el.closest?.("[role='log'], [role='feed'], article")) continue;
    const key = batchStructureKey(el);
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push({ index: i, text: (el.textContent || "").trim() });
  }

  for (const entries of groups.values()) {
    if (entries.length < minConsecutiveCount) continue;
    let boilerplateHits = 0;
    let proseHits = 0;
    for (const item of entries) {
      if (item.text.length > 36 || (/[.!?。！？]/.test(item.text) && countEffectiveWords(item.text) >= 5)) {
        proseHits += 1;
      } else if (isBatchPatternBoilerplateText(item.text)) {
        boilerplateHits += 1;
      }
    }
    if (proseHits > 0 && proseHits / entries.length >= 0.25) continue;
    if (boilerplateHits / entries.length >= confidenceThreshold) {
      for (const item of entries) {
        if (isBatchPatternBoilerplateText(item.text) || item.text.length <= 20) {
          skipped.add(item.index);
        }
      }
    }
  }
  return skipped;
}

/**
 * Guard against repetitive UI badge/tag lists (25+ sibling tiny tokens like tag clouds or pagination).
 */
export function shouldSkipRepetitiveWidget(el) {
  const parent = el?.parentElement;
  if (!parent || !el.tagName) return false;
  const parentRole = parent.getAttribute?.("role");
  if (parentRole === "log" || parentRole === "feed" || el.closest?.("[role='log'], [role='feed']")) {
    return false;
  }
  const text = (el.textContent || "").trim();
  if (text.length > 18) return false;
  const siblings = parent.children;
  if (!siblings || siblings.length < 25) return false;
  let sameTagShort = 0;
  for (const s of siblings) {
    if (s.tagName === el.tagName && (s.textContent || "").trim().length <= 18) {
      sameTagShort += 1;
      if (sameTagShort >= 25) return true;
    }
  }
  return false;
}

function planBrSegments(el, lineBreakMaxTextCount = 0) {
  if (!lineBreakMaxTextCount || lineBreakMaxTextCount <= 0) return null;
  const brs = el.querySelectorAll?.("br");
  if (!brs || brs.length === 0) return null;
  const totalLen = (el.textContent || "").trim().length;
  if (totalLen <= lineBreakMaxTextCount) return null;
  // Check only direct-child BRs to avoid corrupting nested inline markup
  const hasDirectBr = Array.from(el.childNodes || []).some((n) => n.nodeType === 1 && n.tagName === "BR");
  if (!hasDirectBr) return null;

  const groups = [[]];
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 1 && child.tagName === "BR") {
      groups.push([]);
    } else {
      groups[groups.length - 1].push(child);
    }
  }
  const nodeText = (n) => (n?.nodeType === 3 ? n.nodeValue : n?.textContent) || "";
  const nonEmpty = groups.filter((g) => g.some((n) => nodeText(n).trim().length > 0));
  if (nonEmpty.length < 2) return null;
  return groups;
}

function applyBrSegments(el, groups) {
  if (!groups?.length) return [];
  const doc = el.ownerDocument || document;
  const nodeText = (n) => (n?.nodeType === 3 ? n.nodeValue : n?.textContent) || "";
  const created = [];
  for (const nodes of groups) {
    if (!nodes?.length) continue;
    const hasText = nodes.some((n) => nodeText(n).trim().length > 0);
    if (!hasText) continue;
    const first = nodes[0];
    if (!first || first.parentNode !== el) continue;
    const seg = doc.createElement("font");
    seg.className = "bf-br-segment";
    el.insertBefore(seg, first);
    for (const n of nodes) {
      if (n.parentNode === el) seg.appendChild(n);
    }
    created.push(seg);
  }
  return created;
}

/**
 * Split multi-line `<br>` containers when `lineBreakMaxTextCount > 0` so each visual line
 * is translated cleanly as an independent block instead of one massive merged blob.
 */
export function expandBrSegmentsIfNeeded(el, lineBreakMaxTextCount = 0) {
  const groups = planBrSegments(el, lineBreakMaxTextCount);
  if (!groups) return false;
  return applyBrSegments(el, groups).length > 0;
}

function createRuleWalkerContext(siteRule = null, targetLanguage = "zh-CN", opts = {}) {
  const {
    translationArea = "all",
    configuredPairs = [],
    enablePreLineTranslation = false,
    lineBreakMaxTextCount = 0,
    checkContentVisibilityAuto = false,
    enableBatchPattern = true,
  } = opts;
  const isWholePage = translationArea !== "main";
  const useRuleSelectors = !isWholePage && Boolean(siteRule?.selectors?.length);
  const excludeSelectors = isWholePage
    ? siteRule?.coreExcludeSelectors || siteRule?.excludeSelectors || []
    : siteRule?.excludeSelectors || [];
  const stayOriginalSelectors = siteRule?.stayOriginalSelectors || [];
  const atomicBlockSelectors = siteRule?.atomicBlockSelectors || [];
  const extraInlineSelectors = siteRule?.extraInlineSelectors || [];
  const extraBlockSelectors = siteRule?.extraBlockSelectors || [];
  const excludeSelectorsRegexes = isWholePage ? [] : siteRule?.excludeSelectorsRegexes || [];
  const includeSelectors = useRuleSelectors ? siteRule?.selectors || [] : [];
  const skipIgnoreSelectors = siteRule?.skipIgnoreSelectors || [];
  const excludeTagSet = resolveRuleExcludeTagSet(siteRule);
  const allowNotranslate = Boolean(siteRule?.allowNotranslate);
  const rawMinTextCount = siteRule?.paragraphMinTextCount ?? 2;
  const minTextCount = isWholePage ? Math.min(rawMinTextCount, 2) : rawMinTextCount;
  const rawMinWordCount = siteRule?.paragraphMinWordCount ?? 1;
  const minWordCount = isWholePage ? 1 : Math.max(1, rawMinWordCount);
  const noTranslateRegexes = compileRegexList([
    ...(siteRule?.noTranslateRegexp || []),
    ...(siteRule?.excludeRegexps || []),
  ]);
  const inlineTagSet =
    Array.isArray(siteRule?.inlineTags) && siteRule.inlineTags.length
      ? new Set(siteRule.inlineTags.map((t) => String(t || "").toUpperCase()).filter(Boolean))
      : null;
  const extraBlockTagSet =
    Array.isArray(siteRule?.allBlockTags) && siteRule.allBlockTags.length
      ? new Set(siteRule.allBlockTags.map((t) => String(t || "").toUpperCase()).filter(Boolean))
      : null;
  const skipTargetLangCheck =
    siteRule?.detectParagraphLanguage === false || siteRule?.sameLangCheck === false;
  const preLineActive =
    enablePreLineTranslation &&
    (siteRule?.isTransformPreTagNewLine === true || siteRule?.advanceTransformPreTagNewLine === true);
  const brLimit = siteRule?.lineBreakMaxTextCount || lineBreakMaxTextCount || 0;

  return {
    translationArea,
    isWholePage,
    useRuleSelectors,
    includeSelectors,
    skipIgnoreSelectors,
    targetLanguage,
    configuredPairs,
    excludeSelectors,
    stayOriginalSelectors,
    atomicBlockSelectors,
    extraInlineSelectors,
    extraBlockSelectors,
    inlineTagSet,
    extraBlockTagSet,
    excludeSelectorsRegexes,
    excludeTagSet,
    allowNotranslate,
    skipTargetLangCheck,
    minTextCount,
    minWordCount,
    noTranslateRegexes,
    preLineActive,
    brLimit,
    checkContentVisibilityAuto: Boolean(checkContentVisibilityAuto),
    enableBatchPattern: Boolean(enableBatchPattern && siteRule?.enableBatchPatternDetection !== false),
    styleCache: null,
    mixedOpts: {
      excludeSelectors,
      stayOriginalSelectors,
      extraInlineSelectors,
      extraBlockSelectors,
      inlineTagSet,
      extraBlockTagSet,
      excludeSelectorsRegexes,
      minTextCount,
    },
    isExcluded(el, allowPre = false) {
      return isExcludedElement(el, excludeSelectors, stayOriginalSelectors, {
        allowPre,
        excludeSelectorsRegexes,
        excludeTagSet,
        allowNotranslate,
        includeSelectors,
        skipIgnoreSelectors,
      });
    },
    canTranslateElement(el) {
      let text = (el.innerText ?? el.textContent ?? "").trim();
      // In Chromium, `innerText` returns "" inside offscreen `content-visibility: auto` subtrees
      // because layout/paint is skipped. Fall back to `textContent` ONLY when skipped by CV:auto.
      if (
        !text &&
        typeof el.checkVisibility === "function" &&
        !el.checkVisibility({ contentVisibilityAuto: true })
      ) {
        text = (el.textContent || "").trim();
      }
      if (!isTranslatableText(text, minTextCount, noTranslateRegexes, minWordCount)) return false;
      if (!skipTargetLangCheck && isAlreadyTargetLanguage(text, targetLanguage, configuredPairs)) return false;
      return true;
    },
  };
}

/**
 * Resolves the best translatable leaf block under the pointer for mouse-hover translation,
 * working universally across CSS layouts, rule selectors, and Shadow DOM (not just <p>/<li>).
 */
export function resolveHoverTranslatableElement(targetEl, siteRule = null, opts = {}) {
  if (!targetEl || targetEl.nodeType !== 1) return null;
  if (
    targetEl.id === "bilingual-flow-shadow-host" ||
    targetEl.closest?.("#bilingual-flow-shadow-host, #bf-translate-selection, #bf-translate-area-root")
  ) {
    return null;
  }
  const mouseExclude = siteRule?.mouseHoverExcludeSelectors || [];
  if (mouseExclude.length && matchesAnySelector(targetEl, mouseExclude)) return null;

  const ctx = createRuleWalkerContext(siteRule, opts.targetLanguage || "zh-CN", opts);
  const isAcceptableHoverBlock = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === "BODY" || el.tagName === "HTML") return false;
    if (hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el)) return false;
    if (mouseExclude.length && matchesAnySelector(el, mouseExclude)) return false;
    const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
    if (ctx.isExcluded(el, isPreLike)) return false;
    if (!isElementVisible(el, { checkAncestors: true })) return false;
    const text = (el.innerText ?? el.textContent ?? "").trim();
    if (!text || text.length > 5000) return false;
    return ctx.canTranslateElement(el);
  };

  if (siteRule?.selectors?.length) {
    let bestRuleMatch = null;
    for (const sel of siteRule.selectors) {
      try {
        const hit = targetEl.closest?.(sel);
        if (hit && isAcceptableHoverBlock(hit)) {
          if (!bestRuleMatch || bestRuleMatch.contains(hit)) bestRuleMatch = hit;
        }
      } catch {}
    }
    if (bestRuleMatch) return bestRuleMatch;
  }

  const INLINE_WALK_UP = new Set([...PROSE_PHRASING_TAGS, "A", "CODE"]);
  const nextParentOrHost = (node) => {
    if (node.parentElement) return node.parentElement;
    const rn = node.getRootNode?.();
    return rn?.host?.nodeType === 1 ? rn.host : null;
  };

  let cur = targetEl;
  for (let depth = 0; depth < 10 && cur && cur.nodeType === 1; depth++) {
    if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
    if (cur.classList?.contains(WRAPPER_CLASS)) return null;
    if (hasTranslationBoundaryAncestor(cur)) return null;

    const parent = nextParentOrHost(cur);
    const parentIsStop = !parent || parent.tagName === "BODY" || parent.tagName === "HTML";
    const curIsInlineWalk =
      INLINE_WALK_UP.has(cur.tagName) ||
      (cur.tagName === "DIV" && isInlineLayoutDiv(cur, parent, ctx));

    if (
      curIsInlineWalk &&
      !parentIsStop &&
      !shouldDescendIntoChildren(parent, ctx.atomicBlockSelectors, ctx) &&
      !hasTranslationBoundaryAncestor(parent)
    ) {
      cur = parent;
      continue;
    }

    if (isAcceptableHoverBlock(cur)) {
      if (
        !shouldDescendIntoChildren(cur, ctx.atomicBlockSelectors, ctx) ||
        PROSE_SEMANTIC_TAGS.has(cur.tagName) ||
        isPreLikeElement(cur, siteRule)
      ) {
        return cur;
      }
    }

    cur = parent;
  }
  return null;
}

function createSeenTracker() {
  const seen = new Set();
  const seenAncestors = new WeakSet();
  return {
    seen,
    has(el) {
      return seen.has(el);
    },
    hasDescendant(el) {
      if (!el) return false;
      if (seenAncestors.has(el)) return true;
      return Boolean(el.querySelector?.(`[${WALKED_ATTR}], [${QUEUED_ATTR}], .${WRAPPER_CLASS}`));
    },
    add(el) {
      if (!el || seen.has(el)) return;
      seen.add(el);
      let cur = nextParentOrShadowHost(el);
      while (cur && cur.nodeType === 1) {
        if (seenAncestors.has(cur)) break;
        seenAncestors.add(cur);
        cur = nextParentOrShadowHost(cur);
      }
    },
  };
}

function finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats = null) {
  // Phase 2a: pure read-only planning (zero DOM mutations while reading styles!)
  const plannedWrites = [];
  withStyleCache(() => {
    for (let i = 0; i < orderedEntries.length; i++) {
      const entry = orderedEntries[i];
      if (entry.kind === "mixed") {
        const runs = planMixedBlockInlineRuns(entry.el, ctx.mixedOpts);
        if (runs.length > 0) plannedWrites.push({ slot: i, kind: "mixed", el: entry.el, runs });
      } else if (entry.kind === "br") {
        const groups = planBrSegments(entry.el, ctx.brLimit);
        if (groups) plannedWrites.push({ slot: i, kind: "br", el: entry.el, groups });
      }
    }
  });

  // Phase 2b: pure write-only DOM wrapping (zero style/layout reads between writes!)
  const createdBySlot = new Map();
  const swallowedByCreated = new Set();
  for (const job of plannedWrites) {
    if (job.kind === "mixed") {
      const created = applyMixedBlockInlineRuns(job.el, job.runs);
      if (created.length > 0) createdBySlot.set(job.slot, created);
    } else if (job.kind === "br") {
      const created = applyBrSegments(job.el, job.groups);
      if (created.length > 0) createdBySlot.set(job.slot, created);
    }
  }
  // Remove any previously collected child elements that were wrapped inside a newly created inline run / br segment
  if (createdBySlot.size > 0 && tracker.seen.size > 0) {
    const allCreated = [];
    for (const list of createdBySlot.values()) {
      for (const n of list) allCreated.push(n);
    }
    for (const s of Array.from(tracker.seen)) {
      if (allCreated.some((wrapper) => wrapper !== s && wrapper.contains?.(s))) {
        swallowedByCreated.add(s);
        tracker.seen.delete(s);
      }
    }
  }

  // Phase 3: read-only validation of newly wrapped segments (fresh style cache after Phase 2b writes)
  const rawResults = [];
  const validateAndAccept = (el) => {
    if (!el || tracker.has(el)) return false;
    if (hasTranslationBoundaryAncestor(el, tracker.seen) || tracker.hasDescendant(el)) return false;
    if (ctx.isExcluded(el, false)) return false;
    if (!isElementVisible(el, { checkAncestors: true, contentVisibilityAuto: ctx.checkContentVisibilityAuto })) return false;
    if (shouldSkipRepetitiveWidget(el)) return false;
    if (!ctx.canTranslateElement(el)) return false;
    tracker.add(el);
    return true;
  };

  withStyleCache(() => {
    for (let i = 0; i < orderedEntries.length; i++) {
      const entry = orderedEntries[i];
      if (entry.kind === "el") {
        if (!swallowedByCreated.has(entry.el)) rawResults.push(entry.el);
      } else {
        const created = createdBySlot.get(i);
        if (!created) continue;
        for (const node of created) {
          if (validateAndAccept(node)) rawResults.push(node);
        }
      }
    }
  });

  if (!ctx.enableBatchPattern) {
    onStats?.({ skippedByPattern: 0 });
    return rawResults;
  }
  const skipped = detectBatchPatternIndices(rawResults);
  onStats?.({ skippedByPattern: skipped.size });
  if (skipped.size === 0) return rawResults;
  return rawResults.filter((_, idx) => !skipped.has(idx));
}

function tryAddWalkCandidate(el, ctx, siteRule, tracker, orderedEntries, onHiddenSkipped) {
  if (!el || tracker.has(el)) return;
  if (hasTranslationBoundaryAncestor(el, tracker.seen) || tracker.hasDescendant(el)) return;
  const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
  if (ctx.isExcluded(el, isPreLike)) return;
  if (
    !isElementVisible(el, {
      checkAncestors: true,
      contentVisibilityAuto: ctx.checkContentVisibilityAuto,
      styleCache: ctx.styleCache,
    })
  ) {
    onHiddenSkipped?.(el);
    return;
  }
  if (shouldSkipRepetitiveWidget(el)) return;
  if (!ctx.canTranslateElement(el)) return;
  tracker.add(el);
  orderedEntries.push({ kind: "el", el });
}

function processWalkNode(el, state, pushChildren) {
  const { root, ctx, siteRule, tracker, orderedEntries, onShadowRoot, onHiddenSkipped, checkAncestorsAll } = state;
  if (!el || el.nodeType !== 1 || hasTranslationBoundaryAncestor(el, tracker.seen)) return;
  const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
  if (ctx.isExcluded(el, isPreLike)) return;
  if (
    !isElementVisible(el, {
      checkZeroRect: false,
      checkAncestors: checkAncestorsAll || el === root,
      contentVisibilityAuto: ctx.checkContentVisibilityAuto,
      styleCache: ctx.styleCache,
    })
  ) {
    onHiddenSkipped?.(el);
    return;
  }
  if (ctx.translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) return;

  if (isPreLike) {
    tryAddWalkCandidate(el, ctx, siteRule, tracker, orderedEntries, onHiddenSkipped);
    return;
  }

  if (el.shadowRoot && !isOwnExtensionShadowHost(el)) {
    onShadowRoot?.(el.shadowRoot);
    if (hasDirectNonEmptyText(el)) {
      orderedEntries.push({ kind: "mixed", el });
    }
    pushChildren([...Array.from(el.shadowRoot.children || []), ...Array.from(el.children || [])]);
    return;
  }

  const hasText = Boolean((el.textContent || "").trim());
  if (!hasText && !(el.children?.length > 0)) return;
  if (shouldDescendIntoChildren(el, ctx.atomicBlockSelectors, ctx)) {
    if (hasText && hasDirectNonEmptyText(el)) {
      orderedEntries.push({ kind: "mixed", el });
    }
    pushChildren(Array.from(el.children || []));
    return;
  }
  if (!hasText) return;

  if (ctx.brLimit > 0 && el.querySelectorAll?.("br")?.length > 0 && planBrSegments(el, ctx.brLimit)) {
    orderedEntries.push({ kind: "br", el });
    return;
  }
  tryAddWalkCandidate(el, ctx, siteRule, tracker, orderedEntries, onHiddenSkipped);
}

async function runTimeSlicedWalk(initialNodes, state, sliceBudgetMs, schedulerPriority) {
  const stack = [];
  for (let i = initialNodes.length - 1; i >= 0; i--) stack.push(initialNodes[i]);
  const pushChildren = (kids) => {
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  };
  let sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
  state.ctx.styleCache = new WeakMap();
  try {
    while (stack.length > 0) {
      processWalkNode(stack.pop(), state, pushChildren);
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - sliceStart >= sliceBudgetMs && stack.length > 0) {
        state.ctx.styleCache = null;
        await yieldToHostScheduler(schedulerPriority);
        state.ctx.styleCache = new WeakMap();
        sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
      }
    }
  } finally {
    state.ctx.styleCache = null;
  }
}

export function collectTranslatableElements(
  root = document.body,
  siteRule = null,
  targetLanguage = "zh-CN",
  opts = {},
) {
  if (!root) return [];
  const { onShadowRoot = null, onHiddenSkipped = null, onStats = null } = opts;
  const ctx = createRuleWalkerContext(siteRule, targetLanguage, opts);
  const tracker = createSeenTracker();
  const orderedEntries = [];
  const state = {
    root,
    ctx,
    siteRule,
    tracker,
    orderedEntries,
    onShadowRoot,
    onHiddenSkipped,
    checkAncestorsAll: ctx.useRuleSelectors,
  };
  const walk = (el) => {
    processWalkNode(el, state, (kids) => {
      for (const child of kids) walk(child);
    });
  };

  if (ctx.useRuleSelectors) {
    const targets = collectUniqueSelectorTargets(root, siteRule.selectors, onShadowRoot);
    withStyleCache(() => {
      for (const el of targets) walk(el);
    });
    const finalized = finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats);
    if (finalized.length > 0 || opts.strictSelectors) return finalized;
  }

  if (!hasTranslationBoundaryAncestor(root)) {
    withStyleCache(() => walk(root));
  }
  return finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats);
}

/**
 * Time-sliced non-blocking DOM walker (yields every ~14ms so 10k-node pages never freeze UI).
 * Uses a 3-phase read -> write -> validate pipeline so DOM mutations never thrash CSS style recalc.
 */
export async function collectTranslatableElementsAsync(
  root = document.body,
  siteRule = null,
  targetLanguage = "zh-CN",
  opts = {},
) {
  if (!root) return [];
  const {
    onShadowRoot = null,
    onHiddenSkipped = null,
    onStats = null,
    sliceBudgetMs = 14,
    schedulerPriority = "user-visible",
  } = opts;
  const ctx = createRuleWalkerContext(siteRule, targetLanguage, opts);
  const tracker = createSeenTracker();
  const orderedEntries = [];
  const initialNodes = [];

  if (ctx.useRuleSelectors) {
    const targets = collectUniqueSelectorTargets(root, siteRule.selectors, onShadowRoot);
    if (targets.length) {
      initialNodes.push(...targets);
    } else if (opts.strictSelectors) {
      onStats?.({ skippedByPattern: 0 });
      return [];
    } else if (!hasTranslationBoundaryAncestor(root)) {
      initialNodes.push(root);
    }
  } else if (!hasTranslationBoundaryAncestor(root)) {
    initialNodes.push(root);
  }

  await runTimeSlicedWalk(
    initialNodes,
    {
      root,
      ctx,
      siteRule,
      tracker,
      orderedEntries,
      onShadowRoot,
      onHiddenSkipped,
      checkAncestorsAll: ctx.useRuleSelectors,
    },
    sliceBudgetMs,
    schedulerPriority,
  );

  const finalized = finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats);
  if (finalized.length === 0 && ctx.useRuleSelectors && !opts.strictSelectors && !hasTranslationBoundaryAncestor(root)) {
    const fallbackEntries = [];
    const fallbackTracker = createSeenTracker();
    // Build a fresh rule context with selectors cleared so `isExcluded` does not retain stale includeSelectors
    const fallbackRule = siteRule ? { ...siteRule, selectors: [] } : null;
    const fallbackCtx = createRuleWalkerContext(fallbackRule, targetLanguage, opts);
    await runTimeSlicedWalk(
      [root],
      {
        root,
        ctx: fallbackCtx,
        siteRule,
        tracker: fallbackTracker,
        orderedEntries: fallbackEntries,
        onShadowRoot,
        onHiddenSkipped,
        checkAncestorsAll: false,
      },
      sliceBudgetMs,
      schedulerPriority,
    );
    return finalizeDeferredWalkEntries(fallbackEntries, fallbackCtx, fallbackTracker, onStats);
  }
  return finalized;
}

export function collectElementTextNodes(
  el,
  {
    checkVisibility = el?.isConnected !== false,
    excludeSelectors = [],
    stayOriginalSelectors = [],
    skipLayoutReads = false,
  } = {},
) {
  const nodes = [];
  function dfs(node) {
    if (node.nodeType === 3) {
      if ((node.nodeValue || "").trim().length > 0) nodes.push(node);
      return;
    }
    if (node.nodeType !== 1) return;
    if (isForeignNamespaceNode(node) || EXCLUDE_TAGS.has(upperTagOf(node)) || node.classList?.contains(WRAPPER_CLASS)) return;
    if (node.getAttribute?.("translate") === "no" || node.classList?.contains("notranslate")) return;
    if (node !== el && checkVisibility && !isElementVisible(node, { skipLayoutReads })) return;
    if (node !== el && matchesAnySelector(node, excludeSelectors)) return;
    if (node !== el && matchesAnySelector(node, stayOriginalSelectors)) return;
    for (const child of node.childNodes) dfs(child);
  }
  dfs(el);
  return nodes;
}

const MAX_INLINE_TAGS = 24;

export function serializeInlineHtml(
  el,
  {
    excludeSelectors = [],
    stayOriginalSelectors = [],
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    ignoreRichSelectors = [],
    stayOriginalTags = [],
    removeStayOriginalTags = [],
    allowNotranslate = false,
    preserveNewlines = false,
    skipLayoutReads = false,
  } = {},
) {
  const tagMap = [];
  const stayTagSet = resolveRuleStayOriginalTagSet({
    stayOriginalTags: stayOriginalTags?.length ? stayOriginalTags : undefined,
    removeStayOriginalTags,
  });

  function walk(node) {
    if (node.nodeType === 3) return escapeHtmlText(node.nodeValue || "");
    if (node.nodeType !== 1) return "";
    if (node.classList?.contains(WRAPPER_CLASS)) return "";
    const tag = upperTagOf(node);
    if (isForeignNamespaceNode(node)) return "";
    if (tag === "BR") {
      return isVisibleLineBreak(node) ? (preserveNewlines ? "\n" : "\uE000") : "";
    }
    if (!isElementVisible(node, { skipLayoutReads })) return "";
    if (
      CONTAINER_BLOCK_TAGS.has(tag) &&
      !isInlineLayoutDiv(node, node.parentElement, { extraInlineSelectors, extraBlockSelectors, forSerialization: true })
    ) {
      return "";
    }

    const isStayOriginal =
      stayTagSet.has(tag) ||
      (!allowNotranslate && (node.getAttribute?.("translate") === "no" || node.classList?.contains("notranslate"))) ||
      matchesAnySelector(node, stayOriginalSelectors);

    if (isStayOriginal) {
      const rawText = node.textContent || "";
      if (tagMap.length < MAX_INLINE_TAGS && rawText.trim().length > 0) {
        const idx = tagMap.length;
        tagMap.push({ stayOriginal: true, originalEl: node });
        return `<span id="${idx}" translate="no"></span>`;
      }
      // Preserve escaped text instead of silently dropping content when inline tag cap is exceeded
      return escapeHtmlText(rawText);
    }

    if (matchesAnySelector(node, excludeSelectors)) return "";

    if (EXCLUDE_TAGS.has(tag)) return "";

    if (ignoreRichSelectors?.length && matchesAnySelector(node, ignoreRichSelectors)) {
      return Array.from(node.childNodes).map(walk).join("");
    }

    const shouldWrap =
      tagMap.length < MAX_INLINE_TAGS &&
      PRESERVED_INLINE_TAGS.has(tag) &&
      (tag !== "SPAN" || Boolean(node.getAttribute("class")));

    if (shouldWrap) {
      const inner = Array.from(node.childNodes).map(walk).join("");
      if (!inner.trim()) return inner;
      const idx = tagMap.length;
      const attrs = {};
      if (tag === "A") {
        const href = node.getAttribute("href");
        if (href && !/^(?:javascript|vbscript|data):/i.test(href.replace(/[\u0000-\u001F\s]+/g, ""))) {
          attrs.href = href;
          if (node.getAttribute("target")) attrs.target = node.getAttribute("target");
          attrs.rel = "noopener noreferrer";
        }
      }
      const cls = node.getAttribute("class");
      if (cls) attrs.class = cls;
      const styleAttr = node.getAttribute("style");
      if (styleAttr) attrs.style = styleAttr;
      const title = node.getAttribute("title");
      if (title) attrs.title = title;
      const roleAttr = node.getAttribute("role");
      if (roleAttr) attrs.role = roleAttr;
      const ariaLabel = node.getAttribute("aria-label");
      if (ariaLabel) attrs["aria-label"] = ariaLabel;

      tagMap.push({ tag: tag.toLowerCase(), attrs, originalEl: node });
      return `<span id="${idx}">${inner}</span>`;
    }

    return Array.from(node.childNodes).map(walk).join("");
  }

  const rawJoined = Array.from(el.childNodes).map(walk).join("");
  const serializedText = preserveNewlines
    ? rawJoined
        .replace(/\r\n?/g, "\n")
        .replace(/[^\S\n]+/g, " ")
        .replace(/ *\n */g, "\n")
        .trim()
    : rawJoined
        .replace(/\s+/g, " ")
        .replace(/ ?\uE000 ?/g, "\n")
        .trim();
  const finalSerialized =
    tagMap.length === 0
      ? serializedText.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
      : serializedText;
  return { serializedText: finalSerialized, tagMap };
}

function escapeCssToken(str) {
  const s = String(str || "");
  if (typeof globalThis.CSS?.escape === "function") {
    try {
      return globalThis.CSS.escape(s);
    } catch {}
  }
  return s.replace(/([^\w-])/g, "\\$1");
}

function isVolatileCssToken(token) {
  if (!token || token.length > 48) return true;
  if (/^(?:bf-|css-[a-z0-9]{4,}|sc-[a-z0-9]{4,}|jsx-\d+|ember\d+|:r\d+:|\d)/i.test(token)) return true;
  if (/[[\]:/()!@#%^&*+=]/.test(token)) return true;
  if (/[0-9a-f]{6,}/i.test(token) && !/^[a-z]+(?:-[a-z]+)*$/i.test(token)) return true;
  return false;
}

function countSelectorMatches(doc, sel) {
  if (!doc || !sel) return 0;
  try {
    return doc.querySelectorAll(sel).length;
  } catch {
    return 0;
  }
}

function describeSingleElementSegment(el) {
  const tag = upperTagOf(el).toLowerCase() || "div";
  for (const attr of ["data-testid", "data-test", "data-slot", "data-component", "data-qa"]) {
    const val = el.getAttribute?.(attr);
    if (val && val.length <= 64 && !/["\\\n\r]/.test(val)) {
      return `[${attr}="${val}"]`;
    }
  }
  const id = el.getAttribute?.("id");
  if (id && !isVolatileCssToken(id)) {
    return `#${escapeCssToken(id)}`;
  }
  const rawClasses = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean) : [];
  const stableClasses = rawClasses.filter((c) => !isVolatileCssToken(c)).slice(0, 2);
  if (stableClasses.length > 0) {
    return `${tag}.${stableClasses.map(escapeCssToken).join(".")}`;
  }
  const role = el.getAttribute?.("role");
  if (role && /^[a-z-]+$/i.test(role)) {
    return `${tag}[role="${role}"]`;
  }
  return tag;
}

/**
 * Generates a concise, durable CSS selector for a DOM element suitable for SiteRule configuration.
 */
export function generateRuleSelector(el) {
  if (!el || el.nodeType !== 1) return "";
  const doc = el.ownerDocument || (typeof document !== "undefined" ? document : null);
  const direct = describeSingleElementSegment(el);
  if (direct.startsWith("[data-") || direct.startsWith("#")) {
    return direct;
  }
  if (direct.includes(".") || direct.includes("[role=")) {
    if (!doc || countSelectorMatches(doc, direct) <= 80) {
      return direct;
    }
  }
  const parts = [direct];
  let cur = el.parentElement;
  for (let depth = 0; depth < 3 && cur && cur.nodeType === 1; depth++) {
    const pTag = upperTagOf(cur);
    if (pTag === "BODY" || pTag === "HTML") break;
    const seg = describeSingleElementSegment(cur);
    parts.unshift(seg);
    if (seg.startsWith("#") || seg.startsWith("[data-") || seg.includes(".") || ["MAIN", "ARTICLE", "ASIDE", "NAV", "HEADER", "FOOTER"].includes(pTag)) {
      break;
    }
    cur = cur.parentElement;
  }
  const candidate = parts.join(" > ");
  if (doc && countSelectorMatches(doc, candidate) > 0) return candidate;
  return direct;
}

function findMatchingSelectorDetail(el, selectors = []) {
  if (!el || !Array.isArray(selectors) || !selectors.length) return null;
  for (const sel of selectors) {
    try {
      if (el.matches?.(sel)) return { selector: sel, direct: true, hit: el };
      const hit = el.closest?.(sel);
      if (hit) return { selector: sel, direct: hit === el, hit };
    } catch {}
  }
  return null;
}

/**
 * Explains exactly why an element will or will not be translated under the active SiteRule & config.
 * Powers the zero-code visual Rule Inspector & Picker.
 */
export function diagnoseElement(
  el,
  siteRule = null,
  config = {},
  { translationArea = "all", root = null } = {},
) {
  const siteRuleId = siteRule?.id || "general";
  if (!el || el.nodeType !== 1) {
    return {
      eligible: false,
      alreadyTranslated: false,
      status: "invalid",
      reason: "非有效 DOM 元素",
      matchedSelector: null,
      siteRuleId,
      effectiveArea: translationArea,
      suggestedSelector: "",
      matchCount: 0,
      tagName: "",
      sampleText: "",
    };
  }

  const doc = root || el.ownerDocument || (typeof document !== "undefined" ? document : null);
  const tagUpper = upperTagOf(el);
  const tagName = tagUpper.toLowerCase();
  const suggestedSelector = generateRuleSelector(el);
  const matchCount = countSelectorMatches(doc, suggestedSelector);
  const rawText = (el.innerText ?? el.textContent ?? "").trim();
  const sampleText = rawText.replace(/\s+/g, " ").slice(0, 120);
  const alreadyTranslated = Boolean(
    el.hasAttribute?.(TRANSLATED_ATTR) ||
      el.hasAttribute?.(WALKED_ATTR) ||
      el.classList?.contains(WRAPPER_CLASS),
  );

  const makeResult = (eligible, status, reason, matchedSelector = null) => ({
    eligible,
    alreadyTranslated,
    status,
    reason,
    matchedSelector,
    siteRuleId,
    effectiveArea: translationArea,
    suggestedSelector,
    matchCount,
    tagName,
    sampleText,
  });

  if (isOwnExtensionShadowHost(el) || el.classList?.contains(WRAPPER_CLASS) || el.closest?.(`.${WRAPPER_CLASS}`)) {
    return makeResult(false, "extension_ui", "扩展自身界面或译文容器");
  }

  const targetLanguage = config?.targetLanguage || "zh-CN";
  const ctx = createRuleWalkerContext(siteRule, targetLanguage, {
    translationArea,
    configuredPairs: config?.translationLanguagePairs || [],
    enablePreLineTranslation: config?.enablePreLineTranslation !== false,
    lineBreakMaxTextCount: config?.lineBreakMaxTextCount || 0,
  });
  const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);

  if (isForeignNamespaceNode(el)) {
    return makeResult(false, "excluded_tag", `非 HTML 命名空间节点 (<${tagName}>)`);
  }
  if (!(isPreLike && tagUpper === "PRE") && ctx.excludeTagSet.has(tagUpper)) {
    return makeResult(false, "excluded_tag", `标签 <${tagName}> 默认排除翻译`, tagName);
  }
  if (el.isContentEditable || el.closest?.("[contenteditable='true']")) {
    return makeResult(false, "excluded_editable", "处于可编辑输入区域 (contenteditable)", "[contenteditable='true']");
  }

  const rescuedBySkipIgnore = Boolean(ctx.skipIgnoreSelectors?.length && matchesSelectorDirect(el, ctx.skipIgnoreSelectors));
  if (!ctx.allowNotranslate && !rescuedBySkipIgnore) {
    if (el.getAttribute?.("translate") === "no" || el.classList?.contains("notranslate")) {
      return makeResult(false, "excluded_notranslate", "元素标记了 notranslate 或 translate=\"no\"", ".notranslate, [translate='no']");
    }
    const ntAncestor = el.closest?.("[translate='no'], .notranslate");
    if (ntAncestor) {
      return makeResult(false, "excluded_notranslate", "祖先节点标记了 notranslate 或 translate=\"no\"", ".notranslate, [translate='no']");
    }
  }

  if (!isPreLike) {
    const codeAncestorTags = [];
    if (ctx.excludeTagSet.has("PRE")) codeAncestorTags.push("pre");
    if (ctx.excludeTagSet.has("CODE")) codeAncestorTags.push("code");
    if (codeAncestorTags.length && el.closest?.(codeAncestorTags.join(", "))) {
      return makeResult(false, "excluded_tag", "位于代码块 (<pre>/<code>) 内", codeAncestorTags.join(", "));
    }
  }

  if (!rescuedBySkipIgnore) {
    const stayHit = findMatchingSelectorDetail(el, ctx.stayOriginalSelectors);
    if (stayHit) {
      return makeResult(false, "stay_original", `命中保持原文选择器: ${stayHit.selector}`, stayHit.selector);
    }
    if (ctx.excludeSelectorsRegexes?.length && matchesSelectorRegexes(el, ctx.excludeSelectorsRegexes)) {
      return makeResult(false, "excluded_by_rule", "命中站点排除正则 (excludeSelectorsRegexes)", ctx.excludeSelectorsRegexes[0] || null);
    }
  }

  if (ctx.excludeSelectors?.length) {
    for (const sel of ctx.excludeSelectors) {
      let direct = false;
      let hit = null;
      try {
        if (el.matches?.(sel)) direct = true;
        else hit = el.closest?.(sel) || null;
      } catch {}
      if (hit && hit !== el) {
        const ancestorRescued =
          (ctx.skipIgnoreSelectors?.length && matchesSelectorDirect(hit, ctx.skipIgnoreSelectors)) ||
          (ctx.includeSelectors?.length && matchesSelectorDirect(hit, ctx.includeSelectors));
        if (!ancestorRescued && !rescuedBySkipIgnore) {
          return makeResult(false, "excluded_by_rule", `祖先节点命中排除规则: ${sel}`, sel);
        }
      } else if (direct) {
        const selfRescued = rescuedBySkipIgnore || (ctx.includeSelectors?.length && matchesSelectorDirect(el, ctx.includeSelectors));
        if (!selfRescued) {
          return makeResult(false, "excluded_by_rule", `命中排除规则选择器: ${sel}`, sel);
        }
      }
    }
  }

  if (!isElementVisible(el, { checkAncestors: true })) {
    return makeResult(false, "invisible", "元素当前不可见（display:none / hidden / 零尺寸）");
  }

  if (translationArea === "main" && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) {
    return makeResult(false, "outside_main_area", "仅正文区模式下跳过了导航/侧栏/页眉页脚", MAIN_AREA_CHROME_SELECTOR);
  }

  if (!isPreLike && shouldDescendIntoChildren(el, ctx.atomicBlockSelectors, ctx)) {
    return makeResult(false, "container", "复合容器元素：引擎会继续拆解并翻译其内部子段落");
  }

  if (!rawText) {
    return makeResult(false, "empty", "元素没有可翻译文本内容");
  }

  if (shouldSkipRepetitiveWidget(el)) {
    return makeResult(false, "repetitive_widget", "重复短标签/微件列表（自动防误译跳过）");
  }

  if (!isTranslatableText(rawText, ctx.minTextCount, ctx.noTranslateRegexes, ctx.minWordCount)) {
    return makeResult(false, "non_translatable_text", "文本过短、纯数字/符号或命中忽略正则");
  }

  if (!ctx.skipTargetLangCheck && isAlreadyTargetLanguage(rawText, targetLanguage, ctx.configuredPairs)) {
    return makeResult(false, "already_target_lang", `文本已被识别为目标语言 (${targetLanguage})`);
  }

  return makeResult(
    true,
    "eligible",
    alreadyTranslated ? "已翻译（符合当前规则，可按需排除或调整）" : "可翻译（将被引擎纳入翻译队列）",
  );
}
