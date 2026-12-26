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

const READABILITY_EXCLUDED_ANCESTORS =
  "nav, aside, footer, [role='navigation'], [aria-hidden='true']";
const READABILITY_CANDIDATES = "article, main, [role='main'], section, div";
const READABILITY_EXPLICIT = "article, main, [role='main']";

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
      if (scope.nodeType === 1 && scope.shadowRoot && scope.id !== "bilingual-flow-shadow-host") {
        onShadowRoot?.(scope.shadowRoot);
        scanRoot(scope.shadowRoot);
      }
      const allNodes = scope.querySelectorAll?.("*");
      if (allNodes) {
        for (const node of allNodes) {
          if (node.shadowRoot && node.id !== "bilingual-flow-shadow-host") {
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
    if (root.nodeType === 1 && root.shadowRoot && root.id !== "bilingual-flow-shadow-host") {
      const ownShadowHit = querySelectorDeep(root.shadowRoot, sel);
      if (ownShadowHit) return ownShadowHit;
    }
    const allNodes = root.querySelectorAll?.("*");
    if (allNodes) {
      for (const node of allNodes) {
        if (node.shadowRoot && node.id !== "bilingual-flow-shadow-host") {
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

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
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
      if (allPresent()) {
        finish({ matched: true, timedOut: false, aborted: false });
      }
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

export function stripPlaceholderTags(str) {
  return String(str || "")
    .replace(/<span\b[^>]*\bid\s*=\s*["']?[\d\s]+["']?[^>]*>/gi, "")
    .replace(/<\/span\s*>/gi, "")
    .replace(/<a\s+i\s*=\s*["']?[\d\s]+["']?\s*>/gi, "")
    .replace(/<\/a\s*>/gi, "")
    .replace(/<\/?t\s*[\d\s]+>/gi, "");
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

function matchesAnySelector(el, selectors) {
  if (!selectors?.length || !el) return false;
  for (const sel of selectors) {
    try {
      if (el.matches?.(sel) || el.closest?.(sel)) return true;
    } catch {}
  }
  return false;
}

function matchesSelectorDirect(el, selectors) {
  if (!selectors?.length || !el) return false;
  for (const sel of selectors) {
    try {
      if (el.matches?.(sel)) return true;
    } catch {}
  }
  return false;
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
      try {
        if (new RegExp(raw, "i").test(descriptor)) return true;
      } catch {}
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
        try {
          const str = String(raw || "");
          const slashMatch = str.match(/^\/(.+)\/([gimsuy]*)$/);
          const re = slashMatch ? new RegExp(slashMatch[1], slashMatch[2].replace("g", "")) : new RegExp(str);
          if (re.test(text)) return true;
        } catch {}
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
  if (!(allowPre && el.tagName === "PRE") && excludeTagSet.has(el.tagName)) return true;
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

function getSafeStyle(el) {
  if (!el || typeof getComputedStyle !== "function") return null;
  if (activeStyleCache && activeStyleCache.has(el)) {
    return activeStyleCache.get(el);
  }
  try {
    const cs = getComputedStyle(el);
    if (activeStyleCache && cs) activeStyleCache.set(el, cs);
    return cs;
  } catch {
    return null;
  }
}

export function withStyleCache(fn) {
  const prev = activeStyleCache;
  activeStyleCache = new WeakMap();
  try {
    return fn();
  } finally {
    activeStyleCache = prev;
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
  { checkZeroRect = true, checkAncestors = false, contentVisibilityAuto = false } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  if (el.hidden === true || el.hasAttribute?.("hidden")) return false;
  const style = getSafeStyle(el);
  const isContents = style?.display === "contents";
  if (isVisuallyHiddenStyle(style)) return false;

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
      const cs = getSafeStyle(cur);
      if (isVisuallyHiddenStyle(cs)) return false;
      if (cur.tagName === "BODY" || cur.tagName === "HTML") break;
      cur = nextParentOrShadowHost(cur);
    }
  }

  return true;
}

/**
 * Readability-style main prose scoring heuristic (penalizes link density & deep chrome).
 */
export function mainContentScore(element) {
  if (!element || element.nodeType !== 1) return 0;
  try {
    if (
      element.matches?.(READABILITY_EXCLUDED_ANCESTORS) ||
      element.closest?.(READABILITY_EXCLUDED_ANCESTORS) ||
      element.tagName === "A" ||
      element.closest?.("a")
    ) {
      return 0;
    }
  } catch {}
  const clone = element.cloneNode(true);
  try {
    clone.querySelectorAll?.(READABILITY_EXCLUDED_ANCESTORS).forEach((n) => n.remove());
  } catch {}
  const textLen = (clone.textContent || "").replace(/\s+/g, " ").trim().length;
  if (textLen < 40) return 0;
  let linkLen = 0;
  clone.querySelectorAll?.("a").forEach((a) => {
    linkLen += (a.textContent || "").replace(/\s+/g, " ").trim().length;
  });
  const linkRatio = Math.min(1, linkLen / textLen);
  const descendants = clone.querySelectorAll?.("*").length || 1;
  const paragraphs = clone.querySelectorAll?.("p, li, blockquote, h1, h2, h3").length || 0;
  const semanticBonus = element.matches?.(READABILITY_EXPLICIT) ? 1.8 : 1;
  return (textLen * Math.max(0.08, 1 - linkRatio) * semanticBonus * (1 + Math.log2(paragraphs + 1))) / Math.sqrt(descendants + 1);
}

function dedupeNestedRoots(elements) {
  const unique = Array.from(new Set(elements.filter(Boolean)));
  return unique.filter(
    (el) => !unique.some((other) => other !== el && other.contains?.(el)),
  );
}

/**
 * Resolves the root container(s) to translate based on `translationArea` ("main" | "all")
 * and `siteRule.mainFrameSelector` + Readability mainContentScore fallback.
 */
export function resolveTranslationRoots(doc, siteRule = null, translationArea = "all") {
  const body = doc?.body;
  if (!body) return [];
  if (translationArea !== "main") return [body];

  // 1. Explicit site rule mainFrameSelector / containerSelectors
  const mainSel = siteRule?.mainFrameSelector || (siteRule?.containerSelectors?.length ? siteRule.containerSelectors.join(", ") : "");
  if (mainSel) {
    try {
      const matched = Array.from(doc.querySelectorAll(mainSel)).filter((el) =>
        isElementVisible(el, { checkAncestors: true }),
      );
      if (matched.length > 0) return dedupeNestedRoots(matched);
    } catch {}
  }

  // 2. Semantic HTML5 main / article / role="main" (+ visible WAI-ARIA live log panes like chat panels)
  const semanticCandidates = [];
  for (const sel of ["main", "[role='main']", "article", "#main-content", "#content", ".post-content", ".article-content"]) {
    try {
      const els = Array.from(doc.querySelectorAll(sel)).filter(
        (el) => isElementVisible(el, { checkAncestors: true }) && (el.textContent || "").trim().length >= 120,
      );
      if (els.length > 0) {
        semanticCandidates.push(...els);
        break;
      }
    } catch {}
  }
  if (semanticCandidates.length > 0) {
    try {
      const liveLogs = Array.from(doc.querySelectorAll("[role='log']")).filter((el) => {
        if (!isElementVisible(el, { checkAncestors: true })) return false;
        if (typeof el.getBoundingClientRect === "function") {
          const rect = el.getBoundingClientRect();
          if (rect.width < 120 || rect.height < 80) return false;
        } else if ((el.textContent || "").trim().length < 20) {
          return false;
        }
        return !semanticCandidates.some((c) => c === el || c.contains?.(el));
      });
      if (liveLogs.length > 0) semanticCandidates.push(...liveLogs);
    } catch {}
    return dedupeNestedRoots(semanticCandidates);
  }

  // 3. Readability heuristic scoring fallback for div-heavy layouts
  try {
    const candidates = [
      ...(body.matches?.(READABILITY_CANDIDATES) ? [body] : []),
      ...Array.from(body.querySelectorAll(READABILITY_CANDIDATES)).slice(0, 120),
    ].filter(isElementVisible);
    let best = null;
    let bestScore = 0;
    for (const c of candidates) {
      const score = mainContentScore(c);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best && best !== body && bestScore > 25) {
      const bodyTextLen = (body.textContent || "").replace(/\s+/g, " ").trim().length;
      const bestTextLen = (best.textContent || "").replace(/\s+/g, " ").trim().length;
      if (bestTextLen >= 120 && (bodyTextLen < 400 || bestTextLen >= bodyTextLen * 0.2)) {
        return [best];
      }
    }
  } catch {}

  return [body];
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

function isVisibleLineBreak(node, extraInlineSelectors = []) {
  if (!node || node.nodeType !== 1 || node.tagName !== "BR") return false;
  if (matchesSelectorDirect(node, extraInlineSelectors)) return false;
  if (node.hidden === true || node.hasAttribute?.("hidden")) return false;
  const cs = getSafeStyle(node);
  if (cs && cs.display === "none") return false;
  return true;
}

function hasBlockDescendant(el, opts = {}, depth = 0) {
  if (!el?.children?.length || depth > 4) return false;
  const { extraInlineSelectors = [], extraBlockSelectors = [] } = opts;
  for (const child of el.children) {
    if (matchesSelectorDirect(child, extraInlineSelectors)) continue;
    if (isVisibleLineBreak(child, extraInlineSelectors)) return true;
    if (!isElementVisible(child)) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors)) return true;
    if (CONTAINER_BLOCK_TAGS.has(child.tagName) && child.tagName !== "DIV") return true;
    const cs = getSafeStyle(child);
    if (child.tagName === "DIV") {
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
  { extraInlineSelectors = [], extraBlockSelectors = [], forSerialization = false } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  if (matchesSelectorDirect(el, extraInlineSelectors)) return true;
  if (matchesSelectorDirect(el, extraBlockSelectors)) return false;
  if (el.tagName !== "DIV") return false;
  const cs = getSafeStyle(el);
  if (!isInlineDisplayStyle(cs)) return false;
  const opts = { extraInlineSelectors, extraBlockSelectors };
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
  const cs = getSafeStyle(child);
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
  if (child.tagName === "SVG") return true;
  if (hasDirectNonEmptyText(parentEl)) return true;
  return false;
}

export function shouldDescendIntoChildren(
  el,
  atomicBlockSelectors = [],
  { extraInlineSelectors = [], extraBlockSelectors = [] } = {},
) {
  if (!el || el.nodeType !== 1) return false;
  if (el.shadowRoot) return true;
  if (matchesAnySelector(el, atomicBlockSelectors)) return false;

  const allChildren = Array.from(el.children || []).filter((c) => !c.classList?.contains(WRAPPER_CLASS));
  if (!allChildren.length) return false;

  const inlineOpts = { extraInlineSelectors, extraBlockSelectors };
  for (const child of allChildren) {
    if (matchesSelectorDirect(child, extraInlineSelectors)) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors)) return true;
    if (child.shadowRoot) return true;
    if (isVisibleLineBreak(child, extraInlineSelectors) || child.tagName === "HR") return true;
    if (CONTAINER_BLOCK_TAGS.has(child.tagName)) {
      if (child.tagName === "DIV" && isInlineLayoutDiv(child, el, inlineOpts)) continue;
      return true;
    }
    if (hasBlockDescendant(child, inlineOpts)) return true;
    if (child.tagName?.includes("-") && child.children?.length > 0 && !matchesAnySelector(child, atomicBlockSelectors)) {
      if (shouldDescendIntoChildren(child, atomicBlockSelectors, inlineOpts)) {
        return true;
      }
    }
  }

  const children = allChildren.filter((c) => isElementVisible(c));
  if (!children.length) {
    const hasDirectText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0,
    );
    return !hasDirectText;
  }

  const selfStyle = getSafeStyle(el);
  for (const child of children) {
    if (matchesSelectorDirect(child, extraInlineSelectors)) continue;
    if (child.tagName === "DIV" && isInlineLayoutDiv(child, el, inlineOpts)) continue;
    if (isFlexOrGridBlockifiedInline(child, el, selfStyle, inlineOpts)) continue;
    const cs = getSafeStyle(child);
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
    (c) => MEDIA_OR_CONTROL_TAGS.has(c.tagName) || Boolean(c.querySelector?.("img, svg, picture")),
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
  if (node.shadowRoot && node.id !== "bilingual-flow-shadow-host") return true;
  if (BLOCK_RUN_EXCLUDE_TAGS.has(node.tagName)) return true;
  if (matchesSelectorDirect(node, opts.extraInlineSelectors)) return false;
  if (node.tagName === "BR" || node.tagName === "HR") return true;
  if (matchesSelectorDirect(node, opts.extraBlockSelectors)) return true;
  if (node.tagName === "DIV" && isInlineLayoutDiv(node, parentEl, opts)) return false;
  if (CONTAINER_BLOCK_TAGS.has(node.tagName)) return true;
  if (isFlexOrGridBlockifiedInline(node, parentEl, parentStyle || getSafeStyle(parentEl), opts)) {
    return hasBlockDescendant(node, opts);
  }
  const cs = getSafeStyle(node);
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
    parts.push(cur.tagName);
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
  el.textContent = "";
  groups.forEach((nodes, idx) => {
    const hasText = nodes.some((n) => nodeText(n).trim().length > 0);
    if (hasText) {
      const seg = doc.createElement("font");
      seg.className = "bf-br-segment";
      nodes.forEach((n) => seg.appendChild(n));
      el.appendChild(seg);
      created.push(seg);
    } else {
      nodes.forEach((n) => el.appendChild(n));
    }
    if (idx < groups.length - 1) el.appendChild(doc.createElement("br"));
  });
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
    excludeSelectorsRegexes,
    excludeTagSet,
    allowNotranslate,
    minTextCount,
    minWordCount,
    noTranslateRegexes,
    preLineActive,
    brLimit,
    checkContentVisibilityAuto: Boolean(checkContentVisibilityAuto),
    enableBatchPattern: Boolean(enableBatchPattern && siteRule?.enableBatchPatternDetection !== false),
    mixedOpts: {
      excludeSelectors,
      stayOriginalSelectors,
      extraInlineSelectors,
      extraBlockSelectors,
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
      if (isAlreadyTargetLanguage(text, targetLanguage, configuredPairs)) return false;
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
  for (const job of plannedWrites) {
    if (job.kind === "mixed") {
      const created = applyMixedBlockInlineRuns(job.el, job.runs);
      if (created.length > 0) createdBySlot.set(job.slot, created);
    } else if (job.kind === "br") {
      const created = applyBrSegments(job.el, job.groups);
      if (created.length > 0) createdBySlot.set(job.slot, created);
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
        rawResults.push(entry.el);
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

  const tryAdd = (el) => {
    if (!el || tracker.has(el)) return;
    if (hasTranslationBoundaryAncestor(el, tracker.seen) || tracker.hasDescendant(el)) return;
    const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
    if (ctx.isExcluded(el, isPreLike)) return;
    if (!isElementVisible(el, { checkAncestors: true, contentVisibilityAuto: ctx.checkContentVisibilityAuto })) {
      onHiddenSkipped?.(el);
      return;
    }
    if (shouldSkipRepetitiveWidget(el)) return;
    if (!ctx.canTranslateElement(el)) return;

    tracker.add(el);
    orderedEntries.push({ kind: "el", el });
  };

  function walk(el) {
    if (!el || el.nodeType !== 1) return;
    if (hasTranslationBoundaryAncestor(el, tracker.seen)) return;
    const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
    if (ctx.isExcluded(el, isPreLike)) return;
    if (!isElementVisible(el, { checkZeroRect: false, checkAncestors: ctx.useRuleSelectors || el === root, contentVisibilityAuto: ctx.checkContentVisibilityAuto })) {
      onHiddenSkipped?.(el);
      return;
    }

    if (ctx.translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) {
      return;
    }

    if (isPreLike) {
      tryAdd(el);
      return;
    }

    if (el.shadowRoot && el.id !== "bilingual-flow-shadow-host") {
      onShadowRoot?.(el.shadowRoot);
      if (hasDirectNonEmptyText(el)) {
        orderedEntries.push({ kind: "mixed", el });
      }
      for (const sChild of Array.from(el.shadowRoot.children || [])) walk(sChild);
      for (const lChild of Array.from(el.children || [])) walk(lChild);
      return;
    }

    const text = (el.textContent || "").trim();
    if (shouldDescendIntoChildren(el, ctx.atomicBlockSelectors, ctx)) {
      if (text && hasDirectNonEmptyText(el)) {
        orderedEntries.push({ kind: "mixed", el });
      }
      for (const child of Array.from(el.children)) walk(child);
      return;
    }
    if (!text) return;

    if (ctx.brLimit > 0 && el.querySelectorAll?.("br")?.length > 0 && planBrSegments(el, ctx.brLimit)) {
      orderedEntries.push({ kind: "br", el });
      return;
    }

    tryAdd(el);
  }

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
  const stack = [];

  if (ctx.useRuleSelectors) {
    const targets = collectUniqueSelectorTargets(root, siteRule.selectors, onShadowRoot);
    if (targets.length) {
      stack.push(...targets);
      stack.reverse();
    } else if (opts.strictSelectors) {
      onStats?.({ skippedByPattern: 0 });
      return [];
    } else if (!hasTranslationBoundaryAncestor(root)) {
      stack.push(root);
    }
  } else if (!hasTranslationBoundaryAncestor(root)) {
    stack.push(root);
  }

  const tryAdd = (el) => {
    if (!el || tracker.has(el)) return;
    if (hasTranslationBoundaryAncestor(el, tracker.seen) || tracker.hasDescendant(el)) return;
    const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
    if (ctx.isExcluded(el, isPreLike)) return;
    if (!isElementVisible(el, { checkAncestors: true, contentVisibilityAuto: ctx.checkContentVisibilityAuto })) {
      onHiddenSkipped?.(el);
      return;
    }
    if (shouldSkipRepetitiveWidget(el)) return;
    if (!ctx.canTranslateElement(el)) return;

    tracker.add(el);
    orderedEntries.push({ kind: "el", el });
  };

  let sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
  const prevCache = activeStyleCache;
  activeStyleCache = new WeakMap();
  try {
    while (stack.length > 0) {
      const el = stack.pop();
      if (!el || el.nodeType !== 1 || hasTranslationBoundaryAncestor(el, tracker.seen)) continue;
      const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
      if (ctx.isExcluded(el, isPreLike)) continue;
      if (!isElementVisible(el, { checkZeroRect: false, checkAncestors: ctx.useRuleSelectors || el === root, contentVisibilityAuto: ctx.checkContentVisibilityAuto })) {
        onHiddenSkipped?.(el);
        continue;
      }

      if (ctx.translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) continue;

      if (isPreLike) {
        tryAdd(el);
      } else if (el.shadowRoot && el.id !== "bilingual-flow-shadow-host") {
        onShadowRoot?.(el.shadowRoot);
        if (hasDirectNonEmptyText(el)) {
          orderedEntries.push({ kind: "mixed", el });
        }
        const kids = [
          ...Array.from(el.shadowRoot.children || []),
          ...Array.from(el.children || []),
        ];
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
      } else if ((el.textContent || "").trim() || el.children?.length > 0) {
        const hasText = Boolean((el.textContent || "").trim());
        if (shouldDescendIntoChildren(el, ctx.atomicBlockSelectors, ctx)) {
          if (hasText && hasDirectNonEmptyText(el)) {
            orderedEntries.push({ kind: "mixed", el });
          }
          const kids = Array.from(el.children || []);
          for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
        } else if (hasText && ctx.brLimit > 0 && el.querySelectorAll?.("br")?.length > 0 && planBrSegments(el, ctx.brLimit)) {
          orderedEntries.push({ kind: "br", el });
        } else if (hasText) {
          tryAdd(el);
        }
      }

      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now - sliceStart >= sliceBudgetMs && stack.length > 0) {
        activeStyleCache = prevCache;
        await yieldToHostScheduler(schedulerPriority);
        activeStyleCache = new WeakMap();
        sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
      }
    }
  } finally {
    activeStyleCache = prevCache;
  }

  const finalized = finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats);
  if (finalized.length === 0 && ctx.useRuleSelectors && !opts.strictSelectors && !hasTranslationBoundaryAncestor(root)) {
    const fallbackEntries = [];
    const fallbackTracker = createSeenTracker();
    const fallbackCtx = { ...ctx, useRuleSelectors: false, includeSelectors: [] };
    const fallbackStack = [root];
    const tryAddFallback = (el) => {
      if (!el || fallbackTracker.has(el)) return;
      if (hasTranslationBoundaryAncestor(el, fallbackTracker.seen) || fallbackTracker.hasDescendant(el)) return;
      const isPreLike = fallbackCtx.preLineActive && isPreLikeElement(el, siteRule);
      if (fallbackCtx.isExcluded(el, isPreLike)) return;
      if (!isElementVisible(el, { checkAncestors: true, contentVisibilityAuto: fallbackCtx.checkContentVisibilityAuto })) {
        onHiddenSkipped?.(el);
        return;
      }
      if (shouldSkipRepetitiveWidget(el)) return;
      if (!fallbackCtx.canTranslateElement(el)) return;
      fallbackTracker.add(el);
      fallbackEntries.push({ kind: "el", el });
    };
    const prevFbCache = activeStyleCache;
    activeStyleCache = new WeakMap();
    try {
      while (fallbackStack.length > 0) {
        const el = fallbackStack.pop();
        if (!el || el.nodeType !== 1 || hasTranslationBoundaryAncestor(el, fallbackTracker.seen)) continue;
        const isPreLike = fallbackCtx.preLineActive && isPreLikeElement(el, siteRule);
        if (fallbackCtx.isExcluded(el, isPreLike)) continue;
        if (!isElementVisible(el, { checkZeroRect: false, checkAncestors: el === root, contentVisibilityAuto: fallbackCtx.checkContentVisibilityAuto })) {
          onHiddenSkipped?.(el);
          continue;
        }
        if (fallbackCtx.translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) continue;
        if (isPreLike) {
          tryAddFallback(el);
        } else if (el.shadowRoot && el.id !== "bilingual-flow-shadow-host") {
          onShadowRoot?.(el.shadowRoot);
          if (hasDirectNonEmptyText(el)) fallbackEntries.push({ kind: "mixed", el });
          const kids = [...Array.from(el.shadowRoot.children || []), ...Array.from(el.children || [])];
          for (let i = kids.length - 1; i >= 0; i--) fallbackStack.push(kids[i]);
        } else if ((el.textContent || "").trim() || el.children?.length > 0) {
          const hasText = Boolean((el.textContent || "").trim());
          if (shouldDescendIntoChildren(el, fallbackCtx.atomicBlockSelectors, fallbackCtx)) {
            if (hasText && hasDirectNonEmptyText(el)) fallbackEntries.push({ kind: "mixed", el });
            const kids = Array.from(el.children || []);
            for (let i = kids.length - 1; i >= 0; i--) fallbackStack.push(kids[i]);
          } else if (hasText && fallbackCtx.brLimit > 0 && el.querySelectorAll?.("br")?.length > 0 && planBrSegments(el, fallbackCtx.brLimit)) {
            fallbackEntries.push({ kind: "br", el });
          } else if (hasText) {
            tryAddFallback(el);
          }
        }
      }
    } finally {
      activeStyleCache = prevFbCache;
    }
    return finalizeDeferredWalkEntries(fallbackEntries, fallbackCtx, fallbackTracker, onStats);
  }
  return finalized;
}

export function collectElementTextNodes(
  el,
  { checkVisibility = el?.isConnected !== false, excludeSelectors = [], stayOriginalSelectors = [] } = {},
) {
  const nodes = [];
  function dfs(node) {
    if (node.nodeType === 3) {
      if ((node.nodeValue || "").trim().length > 0) nodes.push(node);
      return;
    }
    if (node.nodeType !== 1) return;
    if (EXCLUDE_TAGS.has(node.tagName) || node.classList?.contains(WRAPPER_CLASS)) return;
    if (node.getAttribute?.("translate") === "no" || node.classList?.contains("notranslate")) return;
    if (node !== el && checkVisibility && !isElementVisible(node)) return;
    if (node !== el && matchesAnySelector(node, excludeSelectors)) return;
    if (node !== el && matchesAnySelector(node, stayOriginalSelectors)) return;
    for (const child of node.childNodes) dfs(child);
  }
  dfs(el);
  return nodes;
}

const MAX_INLINE_TAGS = 24;

function escapeHtmlText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function serializeInlineHtml(
  el,
  {
    excludeSelectors = [],
    stayOriginalSelectors = [],
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    ignoreRichSelectors = [],
    stayOriginalTags = [],
    allowNotranslate = false,
    preserveNewlines = false,
  } = {},
) {
  const tagMap = [];
  const stayTagSet = stayOriginalTags?.length
    ? new Set(stayOriginalTags.map((t) => String(t || "").toUpperCase()))
    : new Set(["CODE"]);

  function walk(node) {
    if (node.nodeType === 3) return escapeHtmlText(node.nodeValue || "");
    if (node.nodeType !== 1) return "";
    if (node.classList?.contains(WRAPPER_CLASS)) return "";
    if (node.tagName === "BR") {
      return isVisibleLineBreak(node) ? (preserveNewlines ? "\n" : "\uE000") : "";
    }
    if (!isElementVisible(node)) return "";
    if (
      CONTAINER_BLOCK_TAGS.has(node.tagName) &&
      !isInlineLayoutDiv(node, node.parentElement, { extraInlineSelectors, extraBlockSelectors, forSerialization: true })
    ) {
      return "";
    }

    const isStayOriginal =
      stayTagSet.has(node.tagName) ||
      (!allowNotranslate && (node.getAttribute?.("translate") === "no" || node.classList?.contains("notranslate"))) ||
      matchesAnySelector(node, stayOriginalSelectors);

    if (isStayOriginal) {
      if (tagMap.length < MAX_INLINE_TAGS && (node.textContent || "").trim().length > 0) {
        const idx = tagMap.length;
        tagMap.push({ stayOriginal: true, originalEl: node });
        return `<span id="${idx}" translate="no"></span>`;
      }
      return "";
    }

    if (matchesAnySelector(node, excludeSelectors)) return "";

    if (EXCLUDE_TAGS.has(node.tagName)) return "";

    const tag = node.tagName;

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
        if (href && !/^javascript:/i.test(href.trim())) {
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

export function renderTranslatedIntoFragment(
  translatedText,
  tagMap,
  doc = globalThis.document,
  { skipStayOriginal = false, onElementCreated = null } = {},
) {
  const frag = doc.createDocumentFragment();
  const text = String(translatedText || "");
  const tokenRegex = /<span\b[^>]*\bid\s*=\s*["']?(\d+)["']?[^>]*>|<\/span\s*>/gi;

  const stack = [{ node: frag, skipText: false }];
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    const top = stack[stack.length - 1];
    if (match.index > lastIndex && !top.skipText && top.node) {
      const chunk = stripPlaceholderTags(text.slice(lastIndex, match.index));
      if (chunk) top.node.appendChild(doc.createTextNode(chunk));
    }
    const rawTag = match[0];
    if (/^<\/span/i.test(rawTag)) {
      if (stack.length > 1) stack.pop();
    } else {
      const idx = Number(match[1]);
      const spec = tagMap?.[idx];
      if (spec?.stayOriginal) {
        if (!skipStayOriginal && !top.skipText && top.node && spec.originalEl?.cloneNode) {
          top.node.appendChild(spec.originalEl.cloneNode(true));
        }
        stack.push({ node: null, skipText: true });
      } else if (spec && !top.skipText && top.node) {
        const el = doc.createElement(spec.tag);
        for (const [k, v] of Object.entries(spec.attrs || {})) {
          el.setAttribute(k, v);
        }
        onElementCreated?.(el, spec);
        top.node.appendChild(el);
        stack.push({ node: el, skipText: false });
      } else {
        stack.push({ node: top.node, skipText: top.skipText });
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  const tailTop = stack[stack.length - 1];
  if (lastIndex < text.length && !tailTop.skipText && tailTop.node) {
    const tail = stripPlaceholderTags(text.slice(lastIndex));
    if (tail) tailTop.node.appendChild(doc.createTextNode(tail));
  }

  return frag;
}
