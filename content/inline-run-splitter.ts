/**
 * Layout Descent Heuristics, Mixed-Block Inline Run & <br> Segment Splitters,
 * TextNode Collection, and Rich Inline HTML Serialization.
 */

import {
  BLOCK_RUN_EXCLUDE_TAGS,
  CONTAINER_BLOCK_TAGS,
  EXCLUDE_TAGS,
  INLINE_RUN_CLASS,
  MEDIA_OR_CONTROL_TAGS,
  PRESERVED_INLINE_TAGS,
  PROSE_PHRASING_TAGS,
  PROSE_SEMANTIC_TAGS,
  QUEUED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  getActiveBlockDescendantCache,
  getSafeStyle,
  isBlockFlowDisplay,
  isElementVisible,
  isForeignNamespaceNode,
  isInlineDisplayStyle,
  isOwnExtensionShadowHost,
  upperTagOf,
} from "./dom-style-cache.ts";
import {
  type RegexSpec,
  matchesAnySelector,
  matchesSelectorDirect,
  matchesSelectorRegexes,
  resolveRuleStayOriginalTagSet,
} from "./dom-rules-filter.ts";
import { type TagMapSpec, escapeHtmlText } from "./inline-serializer.ts";
import { isTranslatableText } from "./text-filters.ts";

export interface InlineLayoutOptions {
  extraInlineSelectors?: readonly string[];
  extraBlockSelectors?: readonly string[];
  inlineTagSet?: Set<string> | null;
  extraBlockTagSet?: Set<string> | null;
  forSerialization?: boolean;
  styleCache?: WeakMap<Element, CSSStyleDeclaration> | null;
  blockDescendantCache?: WeakMap<Element, boolean> | null;
}

export interface MixedBlockOptions extends InlineLayoutOptions {
  excludeSelectors?: readonly string[];
  stayOriginalSelectors?: readonly string[];
  excludeSelectorsRegexes?: RegexSpec;
  minTextCount?: number;
  canTranslateText?: (plain: string) => boolean;
}

export interface CollectTextNodesOptions {
  checkVisibility?: boolean;
  excludeSelectors?: readonly string[];
  stayOriginalSelectors?: readonly string[];
  skipLayoutReads?: boolean;
}

export interface SerializeInlineOptions {
  excludeSelectors?: readonly string[];
  stayOriginalSelectors?: readonly string[];
  extraInlineSelectors?: readonly string[];
  extraBlockSelectors?: readonly string[];
  ignoreRichSelectors?: readonly string[];
  stayOriginalTags?: readonly string[];
  removeStayOriginalTags?: readonly string[];
  excludeTagSet?: Set<string>;
  allowNotranslate?: boolean;
  preserveNewlines?: boolean;
  skipLayoutReads?: boolean;
}

export interface SerializedInlineResult {
  serializedText: string;
  tagMap: TagMapSpec[];
}

const BLOCK_DESCENT_PROTECTED_PROSE_TAGS = new Set([
  "P", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "FIGCAPTION", "DD", "DT",
]);

export function hasDirectNonEmptyText(el: Element | null | undefined): boolean {
  if (!el?.childNodes) return false;
  for (const n of el.childNodes) {
    if (n.nodeType === 3 && (n.nodeValue || "").trim().length > 0) return true;
  }
  return false;
}

export function isVisibleLineBreak(
  node: Node | null | undefined,
  extraInlineSelectors: readonly string[] = [],
  styleCache: WeakMap<Element, CSSStyleDeclaration> | null = null,
): boolean {
  if (!node || node.nodeType !== 1 || upperTagOf(node as Element) !== "BR") return false;
  const el = node as HTMLElement;
  if (matchesSelectorDirect(el, extraInlineSelectors)) return false;
  if (el.hidden === true || el.hasAttribute?.("hidden")) return false;
  const cs = getSafeStyle(el, styleCache);
  if (cs && cs.display === "none") return false;
  return true;
}

export function hasBlockDescendant(
  el: Element | null | undefined,
  opts: InlineLayoutOptions = {},
  depth = 0,
): boolean {
  if (!el?.children?.length || depth > 4) return false;
  const cache = depth === 0 ? (opts.blockDescendantCache || getActiveBlockDescendantCache()) : null;
  if (cache && cache.has(el)) {
    return Boolean(cache.get(el));
  }
  const {
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    inlineTagSet = null,
    extraBlockTagSet = null,
    styleCache = null,
  } = opts;
  let result = false;
  for (const child of el.children) {
    const tag = upperTagOf(child);
    if (matchesSelectorDirect(child, extraInlineSelectors) || inlineTagSet?.has(tag)) continue;
    if (isVisibleLineBreak(child, extraInlineSelectors, styleCache)) {
      result = true;
      break;
    }
    if (!isElementVisible(child, { styleCache })) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors) || extraBlockTagSet?.has(tag)) {
      result = true;
      break;
    }
    if (CONTAINER_BLOCK_TAGS.has(tag) && tag !== "DIV") {
      result = true;
      break;
    }
    const cs = getSafeStyle(child, styleCache);
    if (tag === "DIV") {
      if (!isInlineDisplayStyle(cs)) {
        result = true;
        break;
      }
    } else if (cs && isBlockFlowDisplay(cs.display)) {
      result = true;
      break;
    }
    if (hasBlockDescendant(child, opts, depth + 1)) {
      result = true;
      break;
    }
  }
  if (cache) cache.set(el, result);
  return result;
}

function hasInlineProseContext(
  parent: Element | null | undefined,
  selfEl: Element,
  opts: InlineLayoutOptions = {},
): boolean {
  if (!parent) return false;
  if (hasDirectNonEmptyText(parent)) return true;
  if (PROSE_SEMANTIC_TAGS.has(upperTagOf(parent))) return true;
  for (const sib of parent.children || []) {
    if (sib === selfEl) continue;
    if (
      PROSE_PHRASING_TAGS.has(upperTagOf(sib)) &&
      (sib.textContent || "").trim().length > 0 &&
      !hasBlockDescendant(sib, opts)
    ) {
      return true;
    }
  }
  return false;
}

export function isInlineLayoutDiv(
  el: Element | null | undefined,
  parent: Element | null = null,
  {
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    inlineTagSet = null,
    extraBlockTagSet = null,
    forSerialization = false,
    styleCache = null,
    blockDescendantCache = null,
  }: InlineLayoutOptions = {},
): boolean {
  if (!el || el.nodeType !== 1) return false;
  const tag = upperTagOf(el);
  if (matchesSelectorDirect(el, extraInlineSelectors) || inlineTagSet?.has(tag)) return true;
  if (matchesSelectorDirect(el, extraBlockSelectors) || extraBlockTagSet?.has(tag)) return false;
  if (tag !== "DIV") return false;
  const cs = getSafeStyle(el, styleCache);
  if (!cs || !isInlineDisplayStyle(cs)) return false;
  const opts: InlineLayoutOptions = {
    extraInlineSelectors,
    extraBlockSelectors,
    inlineTagSet,
    extraBlockTagSet,
    styleCache,
    blockDescendantCache,
  };
  if (hasBlockDescendant(el, opts)) return false;
  if (String(cs.display || "").trim().toLowerCase() === "inline" || forSerialization) return true;
  return hasInlineProseContext(parent, el, opts);
}

function isFlexOrGridBlockifiedInline(
  child: Element | null | undefined,
  parentEl: Element,
  parentStyle: CSSStyleDeclaration | null | undefined,
  opts: InlineLayoutOptions = {},
): boolean {
  if (!child || child.nodeType !== 1 || !parentStyle) return false;
  const parentDisp = String(parentStyle.display || "").toLowerCase();
  if (parentDisp !== "inline-flex" && parentDisp !== "flex" && parentDisp !== "inline-grid") return false;
  const childTag = upperTagOf(child);
  if (CONTAINER_BLOCK_TAGS.has(childTag)) return false;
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
  if (childTag === "SVG") return true;
  if (hasDirectNonEmptyText(parentEl)) return true;
  return false;
}

export function shouldDescendIntoChildren(
  el: Element | null | undefined,
  atomicBlockSelectors: readonly string[] = [],
  {
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    inlineTagSet = null,
    extraBlockTagSet = null,
    styleCache = null,
    blockDescendantCache = null,
  }: InlineLayoutOptions = {},
): boolean {
  if (!el || el.nodeType !== 1) return false;
  if (el.shadowRoot) return true;
  if (matchesAnySelector(el, atomicBlockSelectors)) return false;

  const allChildren = Array.from(el.children || []).filter((c) => !c.classList?.contains(WRAPPER_CLASS));
  if (!allChildren.length) return false;

  const inlineOpts: InlineLayoutOptions = {
    extraInlineSelectors,
    extraBlockSelectors,
    inlineTagSet,
    extraBlockTagSet,
    styleCache,
    blockDescendantCache,
  };

  // Single-pass visibility filter + block boundary check (skips hidden children so hidden
  // dropdowns/menus do not trigger unnecessary inline-run splitting alongside visible direct text).
  const children: Element[] = [];
  for (const child of allChildren) {
    const childTag = upperTagOf(child);
    if (!inlineTagSet?.has("BR") && isVisibleLineBreak(child, extraInlineSelectors, styleCache)) return true;
    const childVisible = isElementVisible(child, {
      checkZeroRect: !child.shadowRoot && !(child.children?.length > 0),
      styleCache,
    });
    if (!childVisible) continue;
    children.push(child);

    if (matchesSelectorDirect(child, extraInlineSelectors) || inlineTagSet?.has(childTag)) continue;
    if (matchesSelectorDirect(child, extraBlockSelectors) || extraBlockTagSet?.has(childTag)) return true;
    if (child.shadowRoot) return true;
    if (childTag === "HR") return true;
    if (CONTAINER_BLOCK_TAGS.has(childTag)) {
      if (childTag === "DIV" && isInlineLayoutDiv(child, el, inlineOpts)) continue;
      return true;
    }
    if (hasBlockDescendant(child, inlineOpts)) return true;
    if (childTag.includes("-") && child.children?.length > 0 && !matchesAnySelector(child, atomicBlockSelectors)) {
      if (shouldDescendIntoChildren(child, atomicBlockSelectors, inlineOpts)) {
        return true;
      }
    }
  }

  if (!children.length) {
    return !hasDirectNonEmptyText(el);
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
    const textChildren = children.filter((c) => (c.textContent || "").trim().length > 0);
    if (!hasDirectNonEmptyText(el) && textChildren.length >= 1) return true;
  }

  const isPreWrappedProse = Boolean(
    selfStyle && (selfStyle.whiteSpace?.startsWith("pre") || selfStyle.whiteSpace === "break-spaces"),
  );
  const allInlineFragments = children.every((c) => {
    const cTag = upperTagOf(c);
    return (
      PROSE_PHRASING_TAGS.has(cTag) ||
      cTag === "A" ||
      cTag === "CODE" ||
      (cTag === "DIV" && isInlineLayoutDiv(c, el, inlineOpts))
    );
  });
  const hasAdjacentSpaceInChild =
    allInlineFragments &&
    !children.every((c) => upperTagOf(c) === "A") &&
    children.some((c) => /^ | $/.test(c.textContent || ""));

  if (
    !isPreWrappedProse &&
    !hasAdjacentSpaceInChild &&
    !BLOCK_DESCENT_PROTECTED_PROSE_TAGS.has(upperTagOf(el))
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

function isBlockBoundaryForRun(
  node: Node | null | undefined,
  parentEl: Element,
  opts: MixedBlockOptions,
  parentStyle: CSSStyleDeclaration | null = null,
): boolean {
  if (!node || node.nodeType !== 1) return true;
  const el = node as Element;
  if (
    el.classList?.contains(WRAPPER_CLASS) ||
    el.classList?.contains(INLINE_RUN_CLASS) ||
    el.classList?.contains("bf-br-segment") ||
    el.hasAttribute?.(WALKED_ATTR) ||
    el.hasAttribute?.(QUEUED_ATTR)
  ) {
    return true;
  }
  if (el.shadowRoot && !isOwnExtensionShadowHost(el)) return true;
  const tag = upperTagOf(el);
  if (BLOCK_RUN_EXCLUDE_TAGS.has(tag)) return true;
  if (matchesSelectorDirect(el, opts.extraInlineSelectors) || opts.inlineTagSet?.has(tag)) return false;
  if (tag === "BR" || tag === "HR") return true;
  if (matchesSelectorDirect(el, opts.extraBlockSelectors) || opts.extraBlockTagSet?.has(tag)) return true;
  if (tag === "DIV" && isInlineLayoutDiv(el, parentEl, opts)) return false;
  if (CONTAINER_BLOCK_TAGS.has(tag)) return true;
  if (isFlexOrGridBlockifiedInline(el, parentEl, parentStyle || getSafeStyle(parentEl, opts.styleCache), opts)) {
    return hasBlockDescendant(el, opts);
  }
  const cs = getSafeStyle(el, opts.styleCache);
  if (
    cs &&
    (isBlockFlowDisplay(cs.display) ||
      (cs.float && cs.float !== "none") ||
      cs.position === "absolute" ||
      cs.position === "fixed")
  ) {
    return true;
  }
  if (hasBlockDescendant(el, opts)) return true;
  return false;
}

/**
 * Pure read-only planner for contiguous mixed text + inline nodes alongside block children.
 * Separating planning from DOM insertion prevents interleaved style/layout thrashing on
 * large pages with complex CSS (:has() / Tailwind v4).
 */
export function planMixedBlockInlineRuns(el: Element | null | undefined, opts: MixedBlockOptions = {}): ChildNode[][] {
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
  const runs: ChildNode[][] = [];
  let current: ChildNode[] = [];

  const flush = (): void => {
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
          const nEl = n as Element;
          if (upperTagOf(nEl) === "BR") return false;
          return !matchesAnySelector(nEl, excludeSelectors) && !matchesSelectorRegexes(nEl, excludeSelectorsRegexes);
        })
        .map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent) || "")
        .join("")
        .trim();
      if (isTranslatableText(plain, minTextCount) && (!opts.canTranslateText || opts.canTranslateText(plain))) {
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
    const childEl = child as Element;
    const childTag = upperTagOf(childEl);
    const isInlineStayOriginal =
      childTag === "CODE" ||
      childTag === "TT" ||
      childTag === "SAMP" ||
      childEl.getAttribute?.("translate") === "no" ||
      childEl.classList?.contains("notranslate") ||
      matchesAnySelector(childEl, stayOriginalSelectors);
    if (childTag !== "BR" && !isInlineStayOriginal && matchesAnySelector(childEl, excludeSelectors)) {
      flush();
      continue;
    }
    current.push(child);
  }
  flush();
  return runs;
}

export function applyMixedBlockInlineRuns(el: Element, runs: readonly ChildNode[][]): HTMLElement[] {
  if (!runs?.length || !el?.isConnected) return [];
  const doc = el?.ownerDocument || document;
  if (!doc?.createElement || typeof el.insertBefore !== "function") return [];

  const created: HTMLElement[] = [];
  for (const nodes of runs) {
    const attached = nodes?.filter((n) => n?.parentNode === el) || [];
    if (!attached.length) continue;
    // Use <font> (matching official 1.35.4_0) so author CSS selectors like `div > span` / `li > span`
    // never accidentally style synthetic inline run wrappers.
    const runEl = doc.createElement("font");
    runEl.className = INLINE_RUN_CLASS;
    el.insertBefore(runEl, attached[0]);
    for (const n of attached) {
      if (n.parentNode === el) runEl.appendChild(n);
    }
    if (runEl.childNodes.length > 0) {
      created.push(runEl);
    } else {
      runEl.remove();
    }
  }
  return created;
}

/**
 * Wraps contiguous mixed text + inline nodes alongside block children into <font class="bf-inline-run">
 * so prose next to nested lists, quotes, or divs is never dropped during child descent.
 */
export function splitMixedBlockInlineRuns(el: Element, opts: MixedBlockOptions = {}): boolean {
  const runs = planMixedBlockInlineRuns(el, opts);
  return applyMixedBlockInlineRuns(el, runs).length > 0;
}

export function planBrSegments(
  el: Element,
  lineBreakMaxTextCount = 0,
  { extraInlineSelectors = [], styleCache = null }: { extraInlineSelectors?: readonly string[]; styleCache?: WeakMap<Element, CSSStyleDeclaration> | null } = {},
): ChildNode[][] | null {
  if (!lineBreakMaxTextCount || lineBreakMaxTextCount <= 0) return null;
  const brs = el.querySelectorAll?.("br");
  if (!brs || brs.length === 0) return null;
  const totalLen = (el.textContent || "").trim().length;
  if (totalLen <= lineBreakMaxTextCount) return null;
  // Check only visible direct-child BRs to avoid splitting on hidden <br> or corrupting nested inline markup
  const isBreakChild = (n: Node): boolean =>
    n.nodeType === 1 && upperTagOf(n as Element) === "BR" && isVisibleLineBreak(n, extraInlineSelectors, styleCache);
  const hasDirectBr = Array.from(el.childNodes || []).some(isBreakChild);
  if (!hasDirectBr) return null;

  const groups: ChildNode[][] = [[]];
  for (const child of Array.from(el.childNodes)) {
    if (isBreakChild(child)) {
      groups.push([]);
    } else {
      groups[groups.length - 1].push(child);
    }
  }
  const nodeText = (n: Node | null | undefined): string => (n?.nodeType === 3 ? n.nodeValue : n?.textContent) || "";
  const nonEmpty = groups.filter((g) => g.some((n) => nodeText(n).trim().length > 0));
  if (nonEmpty.length < 2) return null;
  return groups;
}

export function applyBrSegments(el: Element, groups: readonly ChildNode[][] | null | undefined): HTMLElement[] {
  if (!groups?.length) return [];
  const doc = el.ownerDocument || document;
  const nodeText = (n: Node | null | undefined): string => (n?.nodeType === 3 ? n.nodeValue : n?.textContent) || "";
  const created: HTMLElement[] = [];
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
export function expandBrSegmentsIfNeeded(el: Element, lineBreakMaxTextCount = 0): boolean {
  const groups = planBrSegments(el, lineBreakMaxTextCount);
  if (!groups) return false;
  return applyBrSegments(el, groups).length > 0;
}

export function unwrapSingleInlineRun(run: Element | null | undefined): void {
  const parent = run?.parentNode;
  if (!parent || !run) return;
  while (run.firstChild) parent.insertBefore(run.firstChild, run);
  run.remove();
  try {
    parent.normalize?.();
  } catch {}
}

export function unwrapInlineRuns(root: Document | Element | ShadowRoot | null | undefined): void {
  if (!root?.querySelectorAll) return;
  for (const sel of [`.${INLINE_RUN_CLASS}`, ".bf-br-segment"]) {
    root.querySelectorAll(sel).forEach(unwrapSingleInlineRun);
  }
}

export function collectElementTextNodes(
  el: Element,
  {
    checkVisibility = el?.isConnected !== false,
    excludeSelectors = [],
    stayOriginalSelectors = [],
    skipLayoutReads = false,
  }: CollectTextNodesOptions = {},
): Text[] {
  const nodes: Text[] = [];
  function dfs(node: Node): void {
    if (node.nodeType === 3) {
      if ((node.nodeValue || "").trim().length > 0) nodes.push(node as Text);
      return;
    }
    if (node.nodeType !== 1) return;
    const nodeEl = node as Element;
    if (isForeignNamespaceNode(nodeEl) || EXCLUDE_TAGS.has(upperTagOf(nodeEl)) || nodeEl.classList?.contains(WRAPPER_CLASS)) return;
    if (nodeEl.getAttribute?.("translate") === "no" || nodeEl.classList?.contains("notranslate")) return;
    if (nodeEl !== el && checkVisibility && !isElementVisible(nodeEl, { skipLayoutReads })) return;
    if (nodeEl !== el && matchesAnySelector(nodeEl, excludeSelectors)) return;
    if (nodeEl !== el && matchesAnySelector(nodeEl, stayOriginalSelectors)) return;
    for (const child of nodeEl.childNodes) dfs(child);
  }
  dfs(el);
  return nodes;
}

const MAX_INLINE_TAGS = 24;

export function serializeInlineHtml(
  el: Element,
  {
    excludeSelectors = [],
    stayOriginalSelectors = [],
    extraInlineSelectors = [],
    extraBlockSelectors = [],
    ignoreRichSelectors = [],
    stayOriginalTags = [],
    removeStayOriginalTags = [],
    excludeTagSet = EXCLUDE_TAGS,
    allowNotranslate = false,
    preserveNewlines = false,
    skipLayoutReads = false,
  }: SerializeInlineOptions = {},
): SerializedInlineResult {
  const tagMap: TagMapSpec[] = [];
  const stayTagSet = resolveRuleStayOriginalTagSet({
    stayOriginalTags: stayOriginalTags?.length ? [...stayOriginalTags] : undefined,
    removeStayOriginalTags: [...removeStayOriginalTags],
  });

  function walk(node: Node): string {
    if (node.nodeType === 3) return escapeHtmlText(node.nodeValue || "");
    if (node.nodeType !== 1) return "";
    const nodeEl = node as Element;
    if (nodeEl.classList?.contains(WRAPPER_CLASS)) return "";
    const tag = upperTagOf(nodeEl);
    if (isForeignNamespaceNode(nodeEl)) return "";
    if (tag === "BR") {
      return isVisibleLineBreak(nodeEl, extraInlineSelectors) ? (preserveNewlines ? "\n" : "\uE000") : "";
    }
    if (!isElementVisible(nodeEl, { skipLayoutReads })) return "";
    if (
      CONTAINER_BLOCK_TAGS.has(tag) &&
      !isInlineLayoutDiv(nodeEl, nodeEl.parentElement, { extraInlineSelectors, extraBlockSelectors, forSerialization: true })
    ) {
      return "";
    }

    const isStayOriginal =
      stayTagSet.has(tag) ||
      (!allowNotranslate && (nodeEl.getAttribute?.("translate") === "no" || nodeEl.classList?.contains("notranslate"))) ||
      matchesAnySelector(nodeEl, stayOriginalSelectors);

    if (isStayOriginal) {
      const rawText = nodeEl.textContent || "";
      if (tagMap.length < MAX_INLINE_TAGS && rawText.trim().length > 0) {
        const idx = tagMap.length;
        tagMap.push({ stayOriginal: true, originalEl: nodeEl });
        return `<span id="${idx}" translate="no"></span>`;
      }
      // Preserve escaped text instead of silently dropping content when inline tag cap is exceeded
      return escapeHtmlText(rawText);
    }

    if (matchesAnySelector(nodeEl, excludeSelectors)) return "";

    if (excludeTagSet.has(tag)) return "";

    if (ignoreRichSelectors?.length && matchesAnySelector(nodeEl, ignoreRichSelectors)) {
      return Array.from(nodeEl.childNodes).map(walk).join("");
    }

    const shouldWrap =
      tagMap.length < MAX_INLINE_TAGS &&
      PRESERVED_INLINE_TAGS.has(tag) &&
      (tag !== "SPAN" || Boolean(nodeEl.getAttribute("class")));

    if (shouldWrap) {
      // Reserve index pre-order so nested descendants cannot push tagMap.length past MAX_INLINE_TAGS.
      const idx = tagMap.length;
      const attrs: Record<string, string> = {};
      if (tag === "A") {
        const href = nodeEl.getAttribute("href");
        if (href && !/^(?:javascript|vbscript|data):/i.test(href.replace(/[\u0000-\u001F\s]+/g, ""))) {
          attrs.href = href;
          const target = nodeEl.getAttribute("target");
          if (target) attrs.target = target;
          attrs.rel = "noopener noreferrer";
        }
      }
      const cls = nodeEl.getAttribute("class");
      if (cls) attrs.class = cls;
      const styleAttr = nodeEl.getAttribute("style");
      if (styleAttr) attrs.style = styleAttr;
      const title = nodeEl.getAttribute("title");
      if (title) attrs.title = title;
      const roleAttr = nodeEl.getAttribute("role");
      if (roleAttr) attrs.role = roleAttr;
      const ariaLabel = nodeEl.getAttribute("aria-label");
      if (ariaLabel) attrs["aria-label"] = ariaLabel;

      tagMap.push({ tag: tag.toLowerCase(), attrs, originalEl: nodeEl });
      const inner = Array.from(nodeEl.childNodes).map(walk).join("");
      if (!inner.trim()) {
        // Empty inner guarantees no descendant emitted a kept placeholder, so rolling back to `idx` is lossless.
        tagMap.length = idx;
        return inner;
      }
      return `<span id="${idx}">${inner}</span>`;
    }

    return Array.from(nodeEl.childNodes).map(walk).join("");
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
