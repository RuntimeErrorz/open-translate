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

const EXCLUDE_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "KBD", "SAMP", "VAR",
  "SVG", "G", "PATH", "MATH", "CANVAS", "IFRAME", "VIDEO", "AUDIO",
  "IMG", "PICTURE", "INPUT", "TEXTAREA", "SELECT", "OPTION",
  "OBJECT", "EMBED", "TITLE", "LINK", "META", "BASE", "RT", "RP", "WBR",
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

function collectUniqueSelectorTargets(root, selectors = []) {
  const targets = [];
  const pushed = new Set();
  for (const sel of selectors) {
    try {
      if (root.matches?.(sel) && !pushed.has(root)) {
        pushed.add(root);
        targets.push(root);
      }
      root.querySelectorAll?.(sel).forEach((el) => {
        if (!pushed.has(el)) {
          pushed.add(el);
          targets.push(el);
        }
      });
    } catch {}
  }
  return targets;
}

export function isTranslatableText(text, minTextCount = 2) {
  const s = String(text || "").trim();
  if (s.length < Math.max(1, minTextCount)) return false;
  if (/^[\d\s.,:%$€£¥+\-*/=<>()[\]{}!?@#&|^~`'"\\/_—–·•…|]+$/.test(s)) return false;
  if (/^https?:\/\/\S+$/i.test(s)) return false;
  if (/^@\w+$/.test(s)) return false;
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s)) return false;
  return true;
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
    .replace(/[\d\s\p{P}\p{S}]/gu, "");

  if (clean.length < 2) return false;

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

  if (base === "zh") {
    const looksChinese = zhCount / total >= 0.35 && kanaCount / total < 0.08 && koCount / total < 0.08;
    if (!looksChinese) return false;
    return isSameLang("zh-CN", target, configuredPairs) || isSameLang("zh-TW", target, configuredPairs);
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

function matchesSelectorRegexes(el, regexList) {
  if (!regexList?.length || !el) return false;
  const cls = typeof el.className === "string" ? el.className : el.getAttribute?.("class") || "";
  const id = el.id || "";
  const descriptor = `${el.tagName || ""} ${id} ${cls}`.trim();
  if (!descriptor) return false;
  for (const raw of regexList) {
    try {
      if (new RegExp(raw, "i").test(descriptor)) return true;
    } catch {}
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
  if (el.querySelector?.("br")) return true;
  return false;
}

export function isPreLikeElement(el, siteRule = null) {
  if (!el || el.nodeType !== 1) return false;
  if (el.tagName === "PRE") return true;
  const likePre = siteRule?.likePreSelectors;
  if (!likePre?.length || !matchesSelectorDirect(el, likePre)) return false;
  const raw = el.textContent || "";
  if (!raw.includes("\n")) return false;
  // Preserve rich interactive markup (e.g. YouTube timestamp links) instead of flattening HTML to plain lines
  if (el.querySelector?.("a, button, code, input")) return false;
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

export function isExcludedElement(
  el,
  excludeSelectors = [],
  stayOriginalSelectors = [],
  { allowPre = false, excludeSelectorsRegexes = [] } = {},
) {
  if (!el || el.nodeType !== 1) return true;
  if (!(allowPre && el.tagName === "PRE") && EXCLUDE_TAGS.has(el.tagName)) return true;
  if (el.isContentEditable) return true;
  if (el.classList?.contains(WRAPPER_CLASS) || el.closest?.(`.${WRAPPER_CLASS}`)) return true;
  if (el.getAttribute?.("translate") === "no" || el.classList?.contains("notranslate")) return true;
  if (allowPre && el.tagName === "PRE") {
    if (el.closest?.("svg, math, [translate='no'], .notranslate, [contenteditable='true']")) return true;
  } else if (el.closest?.("pre, code, svg, math, [translate='no'], .notranslate, [contenteditable='true']")) {
    return true;
  }
  if (matchesAnySelector(el, excludeSelectors)) return true;
  if (matchesAnySelector(el, stayOriginalSelectors)) return true;
  if (matchesSelectorRegexes(el, excludeSelectorsRegexes)) return true;
  return false;
}

function getSafeStyle(el) {
  if (typeof getComputedStyle !== "function") return null;
  try {
    return getComputedStyle(el);
  } catch {
    return null;
  }
}

function isElementVisible(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.hidden === true || el.getAttribute?.("aria-hidden") === "true") return false;
  const style = getSafeStyle(el);
  if (style) {
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
    if (style.clip === "rect(0px, 0px, 0px, 0px)") return false;
    if (style.display !== "contents" && typeof el.getBoundingClientRect === "function") {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
      if ((rect.width <= 1 || rect.height <= 1) && (style.overflow === "hidden" || style.overflowY === "hidden")) {
        return false;
      }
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
    if (element.matches?.(READABILITY_EXCLUDED_ANCESTORS) || element.closest?.(READABILITY_EXCLUDED_ANCESTORS)) {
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
      const matched = Array.from(doc.querySelectorAll(mainSel)).filter(isElementVisible);
      if (matched.length > 0) return matched;
    } catch {}
  }

  // 2. Semantic HTML5 main / article / role="main"
  const semanticCandidates = [];
  for (const sel of ["main", "[role='main']", "article", "#main-content", "#content", ".post-content", ".article-content"]) {
    try {
      const els = Array.from(doc.querySelectorAll(sel)).filter(
        (el) => isElementVisible(el) && (el.textContent || "").trim().length >= 120,
      );
      if (els.length > 0) {
        semanticCandidates.push(...els);
        break;
      }
    } catch {}
  }
  if (semanticCandidates.length > 0) return semanticCandidates;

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
    if (best && best !== body && bestScore > 25) return [best];
  } catch {}

  return [body];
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

  for (const child of allChildren) {
    if (CONTAINER_BLOCK_TAGS.has(child.tagName) || matchesSelectorDirect(child, extraBlockSelectors)) {
      return true;
    }
  }

  const children = allChildren.filter((c) => isElementVisible(c));
  if (!children.length) {
    const hasDirectText = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0,
    );
    return !hasDirectText;
  }

  for (const child of children) {
    if (matchesSelectorDirect(child, extraInlineSelectors)) continue;
    const cs = getSafeStyle(child);
    if (cs) {
      const d = cs.display;
      if (
        d === "block" ||
        d === "flex" ||
        d === "grid" ||
        d === "table" ||
        d === "table-row" ||
        d === "table-cell" ||
        d === "list-item"
      ) {
        return true;
      }
      if (cs.float && cs.float !== "none") return true;
      if (cs.position === "absolute" || cs.position === "fixed") return true;
    }
  }

  const selfStyle = getSafeStyle(el);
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

  if (!["P", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "FIGCAPTION", "DD", "DT"].includes(el.tagName)) {
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.nodeValue || "").trim())
      .join("");
    const textChildren = children.filter((c) => (c.textContent || "").trim().length > 0);
    if (!directText && textChildren.length >= 2) return true;
  }

  return false;
}

/**
 * Guard against repetitive UI badge/tag lists (25+ sibling tiny tokens like tag clouds or pagination).
 */
export function shouldSkipRepetitiveWidget(el) {
  const parent = el?.parentElement;
  if (!parent || !el.tagName) return false;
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

/**
 * Split multi-line `<br>` containers when `lineBreakMaxTextCount > 0` so each visual line
 * is translated cleanly as an independent block instead of one massive merged blob.
 */
export function expandBrSegmentsIfNeeded(el, lineBreakMaxTextCount = 0) {
  if (!lineBreakMaxTextCount || lineBreakMaxTextCount <= 0) return false;
  const brs = el.querySelectorAll?.("br");
  if (!brs || brs.length === 0) return false;
  const totalLen = (el.textContent || "").trim().length;
  if (totalLen <= lineBreakMaxTextCount) return false;
  // Check only direct-child BRs to avoid corrupting nested inline markup
  const hasDirectBr = Array.from(el.childNodes || []).some((n) => n.nodeType === 1 && n.tagName === "BR");
  if (!hasDirectBr) return false;

  const doc = el.ownerDocument || document;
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
  if (nonEmpty.length < 2) return false;

  el.textContent = "";
  groups.forEach((nodes, idx) => {
    const hasText = nodes.some((n) => nodeText(n).trim().length > 0);
    if (hasText) {
      const span = doc.createElement("span");
      span.className = "bf-br-segment";
      span.style.display = "inline-block";
      nodes.forEach((n) => span.appendChild(n));
      el.appendChild(span);
    } else {
      nodes.forEach((n) => el.appendChild(n));
    }
    if (idx < groups.length - 1) el.appendChild(doc.createElement("br"));
  });
  return true;
}

export function collectTranslatableElements(
  root = document.body,
  siteRule = null,
  targetLanguage = "zh-CN",
  opts = {},
) {
  if (!root) return [];
  const {
    translationArea = "all",
    onShadowRoot = null,
    configuredPairs = [],
    enablePreLineTranslation = false,
    lineBreakMaxTextCount = 0,
  } = opts;

  const excludeSelectors = siteRule?.excludeSelectors || [];
  const stayOriginalSelectors = siteRule?.stayOriginalSelectors || [];
  const atomicBlockSelectors = siteRule?.atomicBlockSelectors || [];
  const extraInlineSelectors = siteRule?.extraInlineSelectors || [];
  const extraBlockSelectors = siteRule?.extraBlockSelectors || [];
  const excludeSelectorsRegexes = siteRule?.excludeSelectorsRegexes || [];
  const minTextCount = siteRule?.paragraphMinTextCount ?? 2;
  const preLineActive =
    enablePreLineTranslation &&
    (siteRule?.isTransformPreTagNewLine === true || siteRule?.advanceTransformPreTagNewLine === true);
  const brLimit = siteRule?.lineBreakMaxTextCount || lineBreakMaxTextCount || 0;

  const results = [];
  const seen = new Set();

  const tryAdd = (el) => {
    if (!el || seen.has(el)) return;
    if (hasTranslationBoundaryAncestor(el, seen) || hasTranslationBoundaryDescendant(el, seen)) return;
    const isPreLike = preLineActive && isPreLikeElement(el, siteRule);
    if (isExcludedElement(el, excludeSelectors, stayOriginalSelectors, { allowPre: isPreLike, excludeSelectorsRegexes })) return;
    if (!isElementVisible(el)) return;
    if (shouldSkipRepetitiveWidget(el)) return;
    const text = (el.innerText ?? el.textContent ?? "").trim();
    if (!isTranslatableText(text, minTextCount)) return;
    if (isAlreadyTargetLanguage(text, targetLanguage, configuredPairs)) return;

    seen.add(el);
    results.push(el);
  };

  function walk(el) {
    if (!el || el.nodeType !== 1) return;
    if (hasTranslationBoundaryAncestor(el, seen)) return;
    const isPreLike = preLineActive && isPreLikeElement(el, siteRule);
    if (isExcludedElement(el, excludeSelectors, stayOriginalSelectors, { allowPre: isPreLike, excludeSelectorsRegexes })) return;
    if (!isElementVisible(el)) return;

    if (translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) {
      return;
    }

    if (isPreLike) {
      tryAdd(el);
      return;
    }

    if (el.shadowRoot && el.id !== "bilingual-flow-shadow-host") {
      onShadowRoot?.(el.shadowRoot);
      for (const sChild of Array.from(el.shadowRoot.children || [])) walk(sChild);
      for (const lChild of Array.from(el.children || [])) walk(lChild);
      return;
    }

    const text = (el.textContent || "").trim();
    if (!text) return;

    if (shouldDescendIntoChildren(el, atomicBlockSelectors, { extraInlineSelectors, extraBlockSelectors })) {
      for (const child of Array.from(el.children)) walk(child);
      return;
    }

    if (brLimit > 0 && expandBrSegmentsIfNeeded(el, brLimit)) {
      for (const seg of el.querySelectorAll(":scope > .bf-br-segment")) {
        tryAdd(seg);
      }
      return;
    }

    tryAdd(el);
  }

  if (siteRule?.selectors?.length) {
    const targets = collectUniqueSelectorTargets(root, siteRule.selectors);
    for (const el of targets) walk(el);
    if (results.length > 0 || opts.strictSelectors) return results;
  }

  if (!hasTranslationBoundaryAncestor(root)) walk(root);
  return results;
}

/**
 * Time-sliced non-blocking DOM walker (yields every ~16ms so 10k-node pages never freeze UI).
 */
export async function collectTranslatableElementsAsync(
  root = document.body,
  siteRule = null,
  targetLanguage = "zh-CN",
  opts = {},
) {
  if (!root) return [];
  const {
    translationArea = "all",
    onShadowRoot = null,
    configuredPairs = [],
    enablePreLineTranslation = false,
    lineBreakMaxTextCount = 0,
    sliceBudgetMs = 14,
    schedulerPriority = "user-visible",
  } = opts;

  const excludeSelectors = siteRule?.excludeSelectors || [];
  const stayOriginalSelectors = siteRule?.stayOriginalSelectors || [];
  const atomicBlockSelectors = siteRule?.atomicBlockSelectors || [];
  const extraInlineSelectors = siteRule?.extraInlineSelectors || [];
  const extraBlockSelectors = siteRule?.extraBlockSelectors || [];
  const excludeSelectorsRegexes = siteRule?.excludeSelectorsRegexes || [];
  const minTextCount = siteRule?.paragraphMinTextCount ?? 2;
  const preLineActive =
    enablePreLineTranslation &&
    (siteRule?.isTransformPreTagNewLine === true || siteRule?.advanceTransformPreTagNewLine === true);
  const brLimit = siteRule?.lineBreakMaxTextCount || lineBreakMaxTextCount || 0;

  const results = [];
  const seen = new Set();
  const stack = [];

  if (siteRule?.selectors?.length) {
    const targets = collectUniqueSelectorTargets(root, siteRule.selectors);
    if (targets.length) {
      stack.push(...targets);
      stack.reverse();
    } else if (opts.strictSelectors) {
      return results;
    } else if (!hasTranslationBoundaryAncestor(root)) {
      stack.push(root);
    }
  } else if (!hasTranslationBoundaryAncestor(root)) {
    stack.push(root);
  }

  const tryAdd = (el) => {
    if (!el || seen.has(el)) return;
    if (hasTranslationBoundaryAncestor(el, seen) || hasTranslationBoundaryDescendant(el, seen)) return;
    const isPreLike = preLineActive && isPreLikeElement(el, siteRule);
    if (isExcludedElement(el, excludeSelectors, stayOriginalSelectors, { allowPre: isPreLike, excludeSelectorsRegexes })) return;
    if (!isElementVisible(el)) return;
    if (shouldSkipRepetitiveWidget(el)) return;
    const text = (el.innerText ?? el.textContent ?? "").trim();
    if (!isTranslatableText(text, minTextCount)) return;
    if (isAlreadyTargetLanguage(text, targetLanguage, configuredPairs)) return;

    seen.add(el);
    results.push(el);
  };

  let sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
  while (stack.length > 0) {
    const el = stack.pop();
    if (!el || el.nodeType !== 1 || hasTranslationBoundaryAncestor(el, seen)) continue;
    const isPreLike = preLineActive && isPreLikeElement(el, siteRule);
    if (isExcludedElement(el, excludeSelectors, stayOriginalSelectors, { allowPre: isPreLike, excludeSelectorsRegexes })) continue;
    if (!isElementVisible(el)) continue;

    if (translationArea === "main" && el !== root && el.matches?.(MAIN_AREA_CHROME_SELECTOR)) continue;

    if (isPreLike) {
      tryAdd(el);
    } else if (el.shadowRoot && el.id !== "bilingual-flow-shadow-host") {
      onShadowRoot?.(el.shadowRoot);
      const kids = [
        ...Array.from(el.shadowRoot.children || []),
        ...Array.from(el.children || []),
      ];
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    } else if ((el.textContent || "").trim()) {
      if (shouldDescendIntoChildren(el, atomicBlockSelectors, { extraInlineSelectors, extraBlockSelectors })) {
        const kids = Array.from(el.children || []);
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
      } else if (brLimit > 0 && expandBrSegmentsIfNeeded(el, brLimit)) {
        for (const seg of el.querySelectorAll(":scope > .bf-br-segment")) tryAdd(seg);
      } else {
        tryAdd(el);
      }
    }

    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - sliceStart >= sliceBudgetMs && stack.length > 0) {
      await yieldToHostScheduler(schedulerPriority);
      sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
    }
  }

  return results;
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
  { excludeSelectors = [], stayOriginalSelectors = [], extraInlineSelectors = [], preserveNewlines = false } = {},
) {
  const tagMap = [];

  function walk(node) {
    if (node.nodeType === 3) return escapeHtmlText(node.nodeValue || "");
    if (node.nodeType !== 1) return "";
    if (node.classList?.contains(WRAPPER_CLASS)) return "";
    if (!isElementVisible(node)) return "";
    if (CONTAINER_BLOCK_TAGS.has(node.tagName) && !matchesSelectorDirect(node, extraInlineSelectors)) return "";

    const isStayOriginal =
      node.tagName === "CODE" ||
      node.getAttribute?.("translate") === "no" ||
      node.classList?.contains("notranslate") ||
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
    if (tag === "BR") return "\n";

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
      const title = node.getAttribute("title");
      if (title) attrs.title = title;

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
    : rawJoined.replace(/\s+/g, " ").trim();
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
  { skipStayOriginal = false } = {},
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
