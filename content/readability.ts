/**
 * Zero-Allocation Readability Main-Area Scoring & Translation Root Resolver.
 * Extracted from `content/dom-walker.js` for modularity while preserving zero-build native ESM.
 */

import type { LightweightPageContext, SiteRule, TranslationArea } from "../shared/types.ts";

const READABILITY_CANDIDATES = "article, main, [role='main'], section, div";
const READABILITY_EXPLICIT = "article, main, [role='main']";
const READABILITY_EXCLUDED_ANCESTORS =
  "nav, aside, footer, header, [role='navigation'], [role='complementary'], [role='banner'], [role='contentinfo']";
const READABILITY_PROSE_TAGS = new Set(["P", "LI", "BLOCKQUOTE", "H1", "H2", "H3"]);
const READABILITY_SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "MATH",
  "TEXTAREA", "SELECT", "OPTION", "CANVAS", "IFRAME", "PRE", "CODE",
]);
const READABILITY_CANDIDATE_CAP = 120;

export type VisibilityCheckFn = (el: Element, opts?: { checkAncestors?: boolean }) => boolean;

function upperTagOf(node: { tagName?: string } | null | undefined): string {
  return String(node?.tagName || "").toUpperCase();
}

function isHiddenOrNonProseElement(node: Node | null | undefined): boolean {
  if (!node || node.nodeType !== 1) return true;
  const el = node as Element & { hidden?: boolean };
  if (READABILITY_SKIP_TAGS.has(upperTagOf(el))) return true;
  if (el.hidden === true || el.hasAttribute?.("hidden")) return true;
  return false;
}

function isExcludedReadabilityNode(element: Element): boolean {
  try {
    return Boolean(
      element.matches?.(READABILITY_EXCLUDED_ANCESTORS) ||
        element.closest?.(READABILITY_EXCLUDED_ANCESTORS) ||
        upperTagOf(element) === "A" ||
        element.closest?.("a"),
    );
  } catch {
    return false;
  }
}

/**
 * Counts visible prose text length excluding script/style/code/SVG/hidden subtrees
 * so inline JSON payloads or massive <script>/<style> tags never skew main-area ratios.
 */
function measureProseTextLength(root: Element | null | undefined): number {
  if (!root || root.nodeType !== 1) return 0;
  if (!root.childNodes || typeof root.childNodes[Symbol.iterator] !== "function") {
    return (root.textContent || "").replace(/\s+/g, " ").trim().length;
  }
  let textLen = 0;
  const walk = (node: Node): void => {
    for (const child of node.childNodes || []) {
      if (child.nodeType === 3) {
        const s = (child.nodeValue || "").replace(/\s+/g, " ").trim();
        if (s.length) textLen += s.length + (textLen > 0 ? 1 : 0);
        continue;
      }
      if (child.nodeType !== 1) continue;
      if (isHiddenOrNonProseElement(child)) continue;
      walk(child);
    }
  };
  walk(root);
  return textLen;
}

/**
 * Readability-style main prose scoring heuristic (zero-allocation single pass, no cloneNode).
 */
export function mainContentScore(element: Element | null | undefined): number {
  if (!element || element.nodeType !== 1) return 0;
  if (isHiddenOrNonProseElement(element) || isExcludedReadabilityNode(element)) {
    return 0;
  }

  let textLen = 0;
  let linkLen = 0;
  let descendants = 0;
  let paragraphs = 0;

  const walk = (node: Element, insideLink: boolean): void => {
    for (const child of node.childNodes || []) {
      if (child.nodeType === 3) {
        const s = (child.nodeValue || "").replace(/\s+/g, " ").trim();
        if (s.length) {
          textLen += s.length + (textLen > 0 ? 1 : 0);
          if (insideLink) linkLen += s.length;
        }
        continue;
      }
      if (child.nodeType !== 1) continue;
      const childEl = child as Element;
      if (isHiddenOrNonProseElement(childEl)) continue;
      let excluded = false;
      try {
        excluded = Boolean(childEl.matches?.(READABILITY_EXCLUDED_ANCESTORS));
      } catch {}
      if (excluded) continue;
      descendants += 1;
      const tag = upperTagOf(childEl);
      if (READABILITY_PROSE_TAGS.has(tag)) paragraphs += 1;
      walk(childEl, insideLink || tag === "A");
    }
  };
  walk(element, false);

  if (textLen < 40) return 0;
  const linkRatio = Math.min(1, linkLen / textLen);
  let isExplicit = false;
  try {
    isExplicit = Boolean(element.matches?.(READABILITY_EXPLICIT));
  } catch {}
  const semanticBonus = isExplicit ? 1.8 : 1;
  return (textLen * Math.max(0.08, 1 - linkRatio) * semanticBonus * (1 + Math.log2(paragraphs + 1))) / Math.sqrt((descendants || 1) + 1);
}

export function dedupeNestedRoots(elements: Array<Element | null | undefined>): Element[] {
  const uniqueSet = new Set(elements.filter((el): el is Element => Boolean(el)));
  if (uniqueSet.size <= 1) return Array.from(uniqueSet);
  const out: Element[] = [];
  for (const el of uniqueSet) {
    let cur = el.parentElement;
    let nested = false;
    while (cur) {
      if (uniqueSet.has(cur)) {
        nested = true;
        break;
      }
      cur = cur.parentElement;
    }
    if (!nested) out.push(el);
  }
  return out;
}

/**
 * Resolves the root container(s) to translate based on `translationArea` ("main" | "all")
 * and `siteRule.mainFrameSelector` + Readability mainContentScore fallback.
 */
export function resolveTranslationRootsWithVisibility(
  doc: Document | null | undefined,
  siteRule: SiteRule | null = null,
  translationArea: TranslationArea | string = "all",
  isElementVisibleFn: VisibilityCheckFn = () => true,
  { skipLayoutReads = false }: { skipLayoutReads?: boolean } = {},
): Element[] {
  const body = doc?.body;
  if (!body) return [];
  if (translationArea !== "main") return [body];

  // 1. Explicit site rule mainFrameSelector / containerSelectors
  const mainSel = siteRule?.mainFrameSelector || (siteRule?.containerSelectors?.length ? siteRule.containerSelectors.join(", ") : "");
  if (mainSel) {
    try {
      const matched = Array.from(doc.querySelectorAll(mainSel)).filter((el) =>
        isElementVisibleFn(el, { checkAncestors: true }),
      );
      if (matched.length > 0) return dedupeNestedRoots(matched);
    } catch {}
  }

  const minFrameText = Number.isInteger(siteRule?.mainFrameMinTextCount) ? (siteRule?.mainFrameMinTextCount as number) : 120;

  // 2. Semantic HTML5 main / article / role="main" (+ visible WAI-ARIA live log panes like chat panels)
  const semanticCandidates: Element[] = [];
  for (const sel of ["main", "[role='main']", "article", "#main-content", "#content", ".post-content", ".article-content"]) {
    try {
      const els = Array.from(doc.querySelectorAll(sel)).filter(
        (el) =>
          !isExcludedReadabilityNode(el) &&
          isElementVisibleFn(el, { checkAncestors: true }) &&
          (el.textContent || "").trim().length >= minFrameText,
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
        if (!isElementVisibleFn(el, { checkAncestors: true })) return false;
        if (!skipLayoutReads && typeof el.getBoundingClientRect === "function") {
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
  // Filter visibility & excluded ancestors BEFORE applying the candidate cap so
  // hidden/nav/header/footer divs do not crowd out the real article container.
  try {
    const rawPool = [
      ...(body.matches?.(READABILITY_CANDIDATES) ? [body] : []),
      ...Array.from(body.querySelectorAll(READABILITY_CANDIDATES)),
    ];
    const candidates: Element[] = [];
    for (const el of rawPool) {
      if (candidates.length >= READABILITY_CANDIDATE_CAP) break;
      if (isHiddenOrNonProseElement(el) || isExcludedReadabilityNode(el)) continue;
      if (!isElementVisibleFn(el, { checkAncestors: true })) continue;
      candidates.push(el);
    }
    let best: Element | null = null;
    let bestScore = 0;
    for (const c of candidates) {
      const score = mainContentScore(c);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best && best !== body && bestScore > 25) {
      const bodyTextLen = measureProseTextLength(body);
      const bestTextLen = measureProseTextLength(best);
      if (bestTextLen >= minFrameText && (bodyTextLen < 400 || bestTextLen >= bodyTextLen * 0.2)) {
        return [best];
      }
    }
  } catch {}

  return [body];
}

/**
 * Zero-latency lightweight page context extractor (title + ~80-word lead excerpt)
 * using `Intl.Segmenter` when available. Performs zero layout reads and zero LLM calls.
 */
export function extractLightweightPageContext(
  doc: Document | null | undefined = globalThis.document,
  roots: Element[] = [],
): LightweightPageContext | null {
  const title = String(doc?.title || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const rootList: Element[] = Array.isArray(roots) && roots.length ? roots : doc?.body ? [doc.body] : [];
  const snippets: string[] = [];
  let charBudget = 0;

  const collect = (node: Element | null | undefined, depth = 0): void => {
    if (!node || depth > 8 || charBudget >= 600 || snippets.length >= 6) return;
    if (node.nodeType !== 1) return;
    if (isHiddenOrNonProseElement(node) || isExcludedReadabilityNode(node)) return;
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "P" || tag === "H1" || tag === "H2" || tag === "BLOCKQUOTE" || tag === "LI") {
      const txt = String(node.textContent || "").replace(/\s+/g, " ").trim();
      if (txt.length >= 24 && txt !== title) {
        snippets.push(txt);
        charBudget += txt.length;
        return;
      }
    }
    const kids = node.children || [];
    for (let i = 0; i < kids.length && charBudget < 600 && snippets.length < 6; i++) {
      collect(kids[i], depth + 1);
    }
  };
  for (const r of rootList) collect(r, 0);

  let rawSummary = snippets.join(" ").replace(/\s+/g, " ").trim();
  if (rawSummary) {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      try {
        const seg = new Intl.Segmenter(undefined, { granularity: "word" });
        let words = 0;
        let cut = rawSummary.length;
        for (const part of seg.segment(rawSummary)) {
          if (part.isWordLike) {
            words += 1;
            if (words > 80) {
              cut = part.index;
              break;
            }
          }
        }
        rawSummary = rawSummary.slice(0, cut).trim();
      } catch {}
    } else {
      rawSummary = rawSummary.split(/\s+/).slice(0, 80).join(" ");
    }
    rawSummary = rawSummary.slice(0, 420).trim();
  }

  if (!title && !rawSummary) return null;
  return { title, summary: rawSummary };
}
