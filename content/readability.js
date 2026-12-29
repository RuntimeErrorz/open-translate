/**
 * Zero-Allocation Readability Main-Area Scoring & Translation Root Resolver.
 * Extracted from `content/dom-walker.js` for modularity while preserving zero-build native ESM.
 */

const READABILITY_CANDIDATES = "article, main, [role='main'], section, div";
const READABILITY_EXPLICIT = "article, main, [role='main']";
const READABILITY_EXCLUDED_ANCESTORS = "nav, aside, footer, header, [role='navigation'], [role='complementary'], [role='banner'], [role='contentinfo']";
const READABILITY_PROSE_TAGS = new Set(["P", "LI", "BLOCKQUOTE", "H1", "H2", "H3"]);

function upperTagOf(node) {
  return String(node?.tagName || "").toUpperCase();
}

/**
 * Readability-style main prose scoring heuristic (zero-allocation single pass, no cloneNode).
 */
export function mainContentScore(element) {
  if (!element || element.nodeType !== 1) return 0;
  try {
    if (
      element.matches?.(READABILITY_EXCLUDED_ANCESTORS) ||
      element.closest?.(READABILITY_EXCLUDED_ANCESTORS) ||
      upperTagOf(element) === "A" ||
      element.closest?.("a")
    ) {
      return 0;
    }
  } catch {}

  let textLen = 0;
  let linkLen = 0;
  let descendants = 0;
  let paragraphs = 0;

  const walk = (node, insideLink) => {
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
      let excluded = false;
      try {
        excluded = Boolean(child.matches?.(READABILITY_EXCLUDED_ANCESTORS));
      } catch {}
      if (excluded) continue;
      descendants += 1;
      const tag = upperTagOf(child);
      if (READABILITY_PROSE_TAGS.has(tag)) paragraphs += 1;
      walk(child, insideLink || tag === "A");
    }
  };
  walk(element, false);

  if (textLen < 40) return 0;
  const linkRatio = Math.min(1, linkLen / textLen);
  const semanticBonus = element.matches?.(READABILITY_EXPLICIT) ? 1.8 : 1;
  return (textLen * Math.max(0.08, 1 - linkRatio) * semanticBonus * (1 + Math.log2(paragraphs + 1))) / Math.sqrt((descendants || 1) + 1);
}

export function dedupeNestedRoots(elements) {
  const uniqueSet = new Set(elements.filter(Boolean));
  if (uniqueSet.size <= 1) return Array.from(uniqueSet);
  const out = [];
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
export function resolveTranslationRootsWithVisibility(doc, siteRule = null, translationArea = "all", isElementVisibleFn = () => true) {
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

  const minFrameText = Number.isInteger(siteRule?.mainFrameMinTextCount) ? siteRule.mainFrameMinTextCount : 120;

  // 2. Semantic HTML5 main / article / role="main" (+ visible WAI-ARIA live log panes like chat panels)
  const semanticCandidates = [];
  for (const sel of ["main", "[role='main']", "article", "#main-content", "#content", ".post-content", ".article-content"]) {
    try {
      const els = Array.from(doc.querySelectorAll(sel)).filter(
        (el) => isElementVisibleFn(el, { checkAncestors: true }) && (el.textContent || "").trim().length >= minFrameText,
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
    ].filter((el) => isElementVisibleFn(el));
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
      if (bestTextLen >= minFrameText && (bodyTextLen < 400 || bestTextLen >= bodyTextLen * 0.2)) {
        return [best];
      }
    }
  } catch {}

  return [body];
}
