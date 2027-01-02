/**
 * Layout-Preserving DOM Paragraph & Leaf-Unit Walker Orchestrator with:
 * - Automatic open Shadow DOM traversal & registration
 * - Readability-style mainContentScore main-area heuristic + declarative mainFrameSelector
 * - SiteRule fields: selectors, excludeSelectors, excludeSelectorsRegexes, stayOriginalSelectors,
 *   atomicBlockSelectors, extraInlineSelectors, extraBlockSelectors, likePreSelectors,
 *   paragraphMinTextCount, lineBreakMaxTextCount, isTransformPreTagNewLine
 * - Multi-language script + stopword detection via shared/lang.js (all 14 languages)
 * - Structural repetition (batchPattern) guard for huge widget grids
 * - 14ms time-sliced async collector + 3-phase read -> write -> validate pipeline
 */

import type { LanguagePairSpec } from "../shared/lang.ts";
import type { SiteRule, TranslationArea } from "../shared/types.ts";
import {
  INLINE_RUN_CLASS,
  MAIN_AREA_CHROME_SELECTOR,
  PRESERVED_INLINE_TAGS,
  PROSE_PHRASING_TAGS,
  PROSE_SEMANTIC_TAGS,
  QUEUED_ATTR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  getActiveBlockDescendantCache,
  getActiveStyleCache,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isBlockFlowDisplay,
  isElementVisible,
  isInlineDisplayStyle,
  isOwnExtensionShadowHost,
  nextParentOrShadowHost,
  upperTagOf,
  withStyleCache,
  yieldToHostScheduler,
} from "./dom-style-cache.ts";
import {
  countEffectiveWords,
  detectBatchPatternIndices,
  isAlreadyTargetLanguage,
  isTranslatableText,
  joinPreLikeTranslation,
  shouldSkipRepetitiveWidget,
  splitPreLikeText,
} from "./text-filters.ts";
import {
  type RuleWalkerContext,
  collectUniqueSelectorTargets,
  createRuleWalkerContext,
  isExcludedElement,
  isPreLikeElement,
  matchesAnySelector,
  shouldPreserveElementNewlines,
  waitForRuleSelectors,
} from "./dom-rules-filter.ts";
import {
  applyBrSegments,
  applyMixedBlockInlineRuns,
  collectElementTextNodes,
  expandBrSegmentsIfNeeded,
  hasDirectNonEmptyText,
  isInlineLayoutDiv,
  planBrSegments,
  planMixedBlockInlineRuns,
  serializeInlineHtml,
  shouldDescendIntoChildren,
  splitMixedBlockInlineRuns,
  unwrapInlineRuns,
  unwrapSingleInlineRun,
} from "./inline-run-splitter.ts";
import { diagnoseElement, generateRuleSelector, simulateRuleDiff } from "./dom-inspector.ts";
import {
  decodeHtmlEntitiesText,
  renderTranslatedIntoFragment,
  stripPlaceholderTags,
} from "./inline-serializer.ts";
import { mainContentScore, resolveTranslationRootsWithVisibility } from "./readability.ts";

export interface WalkOptions {
  translationArea?: TranslationArea | string;
  configuredPairs?: readonly LanguagePairSpec[];
  enablePreLineTranslation?: boolean;
  lineBreakMaxTextCount?: number;
  checkContentVisibilityAuto?: boolean;
  enableBatchPattern?: boolean;
  strictSelectors?: boolean;
  onShadowRoot?: ((sr: ShadowRoot) => void) | null;
  onHiddenSkipped?: ((el: Element) => void) | null;
  onStats?: ((stats: { skippedByPattern: number }) => void) | null;
  isAborted?: (() => boolean) | null;
  onBeforeMutate?: ((el: Element) => void) | null;
  sliceBudgetMs?: number;
  schedulerPriority?: "user-blocking" | "user-visible" | "background";
}

interface SeenTracker {
  seen: Set<Element>;
  has(el: Element): boolean;
  hasDescendant(el: Element | null | undefined): boolean;
  add(el: Element | null | undefined): void;
}

type WalkEntry =
  | { kind: "el"; el: Element }
  | { kind: "mixed"; el: Element }
  | { kind: "br"; el: Element; groups: ChildNode[][] };

type PlannedWriteJob =
  | { slot: number; kind: "mixed"; el: Element; runs: ChildNode[][] }
  | { slot: number; kind: "br"; el: Element; groups: ChildNode[][] };

interface WalkState {
  root: Element;
  ctx: RuleWalkerContext;
  siteRule: SiteRule | null;
  tracker: SeenTracker;
  orderedEntries: WalkEntry[];
  onShadowRoot: ((sr: ShadowRoot) => void) | null;
  onHiddenSkipped: ((el: Element) => void) | null;
  checkAncestorsAll: boolean;
}

export {
  INLINE_RUN_CLASS,
  QUEUED_ATTR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  collectElementTextNodes,
  countEffectiveWords,
  decodeHtmlEntitiesText,
  detectBatchPatternIndices,
  diagnoseElement,
  expandBrSegmentsIfNeeded,
  generateRuleSelector,
  simulateRuleDiff,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isAlreadyTargetLanguage,
  isBlockFlowDisplay,
  isElementVisible,
  isExcludedElement,
  isInlineDisplayStyle,
  isInlineLayoutDiv,
  isPreLikeElement,
  isTranslatableText,
  joinPreLikeTranslation,
  mainContentScore,
  renderTranslatedIntoFragment,
  serializeInlineHtml,
  shouldDescendIntoChildren,
  shouldPreserveElementNewlines,
  shouldSkipRepetitiveWidget,
  splitMixedBlockInlineRuns,
  splitPreLikeText,
  stripPlaceholderTags,
  unwrapInlineRuns,
  waitForRuleSelectors,
  withStyleCache,
  yieldToHostScheduler,
};

const HOVER_EXTENSION_OVERLAY_SELECTOR =
  "#bilingual-flow-shadow-host, #bf-selection-shadow-host, #bf-input-bar-host, #bf-translate-selection, #bf-translate-area-root, #bf-rule-picker-host";

const HOVER_INLINE_WALK_UP = new Set([
  ...PROSE_PHRASING_TAGS,
  ...PRESERVED_INLINE_TAGS,
  "TIME", "CITE", "Q", "DFN", "DATA", "FONT",
]);

/**
 * Resolves the root container(s) to translate based on `translationArea` ("main" | "all")
 * and `siteRule.mainFrameSelector` + Readability mainContentScore fallback.
 */
export function resolveTranslationRoots(
  doc: Document | null | undefined,
  siteRule: SiteRule | null = null,
  translationArea: TranslationArea | string = "all",
  { skipLayoutReads = false }: { skipLayoutReads?: boolean } = {},
): Element[] {
  const visFn = skipLayoutReads
    ? (el: Element, visOpts: { checkAncestors?: boolean } = {}) => isElementVisible(el, { ...visOpts, skipLayoutReads: true })
    : isElementVisible;
  return resolveTranslationRootsWithVisibility(doc, siteRule, translationArea, visFn, { skipLayoutReads });
}

/**
 * Resolves the best translatable leaf block under the pointer for mouse-hover translation,
 * working universally across CSS layouts, rule selectors, and Shadow DOM (not just <p>/<li>).
 */
export function resolveHoverTranslatableElement(
  targetEl: Element | null | undefined,
  siteRule: SiteRule | null = null,
  opts: WalkOptions & { targetLanguage?: string } = {},
): Element | null {
  if (!targetEl || targetEl.nodeType !== 1) return null;
  if (isOwnExtensionShadowHost(targetEl) || targetEl.closest?.(HOVER_EXTENSION_OVERLAY_SELECTOR)) {
    return null;
  }

  return withStyleCache(() => {
    const mouseExclude = siteRule?.mouseHoverExcludeSelectors || [];
    if (mouseExclude.length && matchesAnySelector(targetEl, mouseExclude)) return null;

    const ctx = createRuleWalkerContext(siteRule, opts.targetLanguage || "zh-CN", opts);
    ctx.styleCache = getActiveStyleCache();
    ctx.blockDescendantCache = getActiveBlockDescendantCache();

    const isAcceptableHoverBlock = (el: Element | null | undefined): el is Element => {
      if (!el || el.nodeType !== 1) return false;
      const tag = upperTagOf(el);
      if (tag === "BODY" || tag === "HTML") return false;
      if (hasTranslationBoundaryAncestor(el) || hasTranslationBoundaryDescendant(el)) return false;
      if (mouseExclude.length && matchesAnySelector(el, mouseExclude)) return false;
      const isPreLike = ctx.preLineActive && isPreLikeElement(el, siteRule);
      if (ctx.isExcluded(el, isPreLike)) return false;
      if (!isElementVisible(el, { checkAncestors: true, styleCache: ctx.styleCache })) return false;
      const text = ((el as HTMLElement).innerText ?? el.textContent ?? "").trim();
      if (!text || text.length > 5000) return false;
      return ctx.canTranslateElement(el);
    };

    if (siteRule?.selectors?.length) {
      let bestRuleMatch: Element | null = null;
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

    let cur: Element | null = targetEl;
    for (let depth = 0; depth < 10 && cur && cur.nodeType === 1; depth++) {
      const curTag = upperTagOf(cur);
      if (curTag === "BODY" || curTag === "HTML") break;
      if (cur.classList?.contains(WRAPPER_CLASS)) return null;
      if (hasTranslationBoundaryAncestor(cur)) return null;

      const parent = nextParentOrShadowHost(cur);
      const parentTag = upperTagOf(parent);
      const parentIsStop = !parent || parentTag === "BODY" || parentTag === "HTML";
      const curIsInlineWalk =
        HOVER_INLINE_WALK_UP.has(curTag) ||
        (curTag === "DIV" && isInlineLayoutDiv(cur, parent, ctx));

      if (
        curIsInlineWalk &&
        parent &&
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
          PROSE_SEMANTIC_TAGS.has(curTag) ||
          isPreLikeElement(cur, siteRule)
        ) {
          return cur;
        }
      }

      cur = parent;
    }
    return null;
  });
}

function createSeenTracker(): SeenTracker {
  const seen = new Set<Element>();
  const seenAncestors = new WeakSet<Element>();
  return {
    seen,
    has(el: Element): boolean {
      return seen.has(el);
    },
    hasDescendant(el: Element | null | undefined): boolean {
      if (!el) return false;
      if (seenAncestors.has(el)) return true;
      return Boolean(el.querySelector?.(`[${WALKED_ATTR}], [${QUEUED_ATTR}], .${WRAPPER_CLASS}`));
    },
    add(el: Element | null | undefined): void {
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

function finalizeDeferredWalkEntries(
  orderedEntries: WalkEntry[],
  ctx: RuleWalkerContext,
  tracker: SeenTracker,
  onStats: ((stats: { skippedByPattern: number }) => void) | null = null,
  onBeforeMutate: ((el: Element) => void) | null = null,
): Element[] {
  // Phase 2a: pure read-only planning (zero DOM mutations while reading styles!)
  const plannedWrites: PlannedWriteJob[] = [];
  const canTranslateMixedText = (plain: string): boolean => {
    if (!plain) return false;
    if (ctx.noTranslateRegexes.length > 0 && ctx.noTranslateRegexes.some((re) => re.test(plain))) return false;
    if (!ctx.skipTargetLangCheck && isAlreadyTargetLanguage(plain, ctx.targetLanguage, ctx.configuredPairs)) return false;
    return true;
  };
  withStyleCache(() => {
    const planOpts = {
      ...ctx.mixedOpts,
      canTranslateText: canTranslateMixedText,
      styleCache: getActiveStyleCache(),
      blockDescendantCache: getActiveBlockDescendantCache(),
    };
    for (let i = 0; i < orderedEntries.length; i++) {
      const entry = orderedEntries[i];
      if (entry.kind === "mixed") {
        const runs = planMixedBlockInlineRuns(entry.el, planOpts);
        if (runs.length > 0) plannedWrites.push({ slot: i, kind: "mixed", el: entry.el, runs });
      } else if (entry.kind === "br") {
        const groups =
          entry.groups ||
          planBrSegments(entry.el, ctx.brLimit, {
            extraInlineSelectors: ctx.extraInlineSelectors,
            styleCache: planOpts.styleCache,
          });
        if (groups) plannedWrites.push({ slot: i, kind: "br", el: entry.el, groups });
      }
    }
  });

  // Phase 2b: pure write-only DOM wrapping (zero style/layout reads between writes!)
  const createdBySlot = new Map<number, HTMLElement[]>();
  const createdSet = new Set<Element>();
  const swallowedByCreated = new Set<Element>();
  const swallowedByRun = new Map<Element, Element[]>();
  for (const job of plannedWrites) {
    if (!job.el?.isConnected) continue;
    onBeforeMutate?.(job.el);
    const created =
      job.kind === "mixed"
        ? applyMixedBlockInlineRuns(job.el, job.runs)
        : applyBrSegments(job.el, job.groups);
    if (created.length > 0) {
      createdBySlot.set(job.slot, created);
      for (const n of created) createdSet.add(n);
    }
  }

  // Remove any previously collected child elements swallowed inside a newly created inline run / br segment
  // in O(N * depth) by walking ancestors against `createdSet` (avoids O(N * M) `contains` scans).
  if (createdSet.size > 0 && tracker.seen.size > 0) {
    for (const s of Array.from(tracker.seen)) {
      let cur = nextParentOrShadowHost(s);
      while (cur && cur.nodeType === 1) {
        if (createdSet.has(cur)) {
          swallowedByCreated.add(s);
          const list = swallowedByRun.get(cur) || [];
          list.push(s);
          swallowedByRun.set(cur, list);
          tracker.seen.delete(s);
          break;
        }
        cur = nextParentOrShadowHost(cur);
      }
    }
  }

  // Phase 3: read-only validation of newly wrapped segments (fresh style cache after Phase 2b writes)
  const rawResults: Element[] = [];
  const toUnwrap: Element[] = [];
  const validateAndAccept = (el: Element, styleCache: WeakMap<Element, CSSStyleDeclaration> | null): boolean => {
    if (!el || tracker.has(el)) return false;
    if (hasTranslationBoundaryAncestor(el, tracker.seen) || tracker.hasDescendant(el)) return false;
    if (ctx.isExcluded(el, false)) return false;
    if (
      !isElementVisible(el, {
        checkAncestors: true,
        contentVisibilityAuto: ctx.checkContentVisibilityAuto,
        styleCache,
      })
    ) {
      return false;
    }
    if (shouldSkipRepetitiveWidget(el)) return false;
    if (!ctx.canTranslateElement(el)) return false;
    tracker.add(el);
    return true;
  };

  withStyleCache(() => {
    const styleCache = getActiveStyleCache();
    for (let i = 0; i < orderedEntries.length; i++) {
      const entry = orderedEntries[i];
      if (entry.kind === "el") {
        if (!swallowedByCreated.has(entry.el)) rawResults.push(entry.el);
      } else {
        const created = createdBySlot.get(i);
        if (!created) continue;
        for (const node of created) {
          if (validateAndAccept(node, styleCache)) {
            rawResults.push(node);
          } else {
            toUnwrap.push(node);
          }
        }
      }
    }
  });

  let finalResults = rawResults;
  if (!ctx.enableBatchPattern) {
    onStats?.({ skippedByPattern: 0 });
  } else {
    const skipped = detectBatchPatternIndices(rawResults);
    onStats?.({ skippedByPattern: skipped.size });
    if (skipped.size > 0) {
      finalResults = [];
      for (let i = 0; i < rawResults.length; i++) {
        if (skipped.has(i)) {
          if (createdSet.has(rawResults[i])) toUnwrap.push(rawResults[i]);
        } else {
          finalResults.push(rawResults[i]);
        }
      }
    }
  }

  // Immediately unwrap any newly created <font class="bf-inline-run|bf-br-segment"> wrappers
  // that were rejected or pattern-skipped so zero orphaned wrappers remain in live DOM,
  // and restore any eligible child elements that had been swallowed by those rejected wrappers.
  const rescuedChildren: Element[] = [];
  for (const node of toUnwrap) {
    if (node.parentElement) onBeforeMutate?.(node.parentElement);
    unwrapSingleInlineRun(node);
    const absorbed = swallowedByRun.get(node);
    if (absorbed?.length) {
      for (const child of absorbed) {
        if (child.isConnected && !finalResults.includes(child)) {
          rescuedChildren.push(child);
        }
      }
    }
  }
  if (rescuedChildren.length) {
    finalResults = [...finalResults, ...rescuedChildren];
  }

  return finalResults;
}

function tryAddWalkCandidate(
  el: Element,
  ctx: RuleWalkerContext,
  siteRule: SiteRule | null,
  tracker: SeenTracker,
  orderedEntries: WalkEntry[],
  onHiddenSkipped: ((el: Element) => void) | null,
): void {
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

function processWalkNode(
  el: Element | undefined,
  state: WalkState,
  pushChildren: (kids: Element[]) => void,
): void {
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

  if (
    ctx.brLimit > 0 &&
    !matchesAnySelector(el, ctx.atomicBlockSelectors) &&
    el.querySelectorAll?.("br")?.length > 0
  ) {
    const groups = planBrSegments(el, ctx.brLimit, {
      extraInlineSelectors: ctx.extraInlineSelectors,
      styleCache: ctx.styleCache,
    });
    if (groups) {
      orderedEntries.push({ kind: "br", el, groups });
      return;
    }
  }
  tryAddWalkCandidate(el, ctx, siteRule, tracker, orderedEntries, onHiddenSkipped);
}

async function runTimeSlicedWalk(
  initialNodes: Element[],
  state: WalkState,
  sliceBudgetMs: number,
  schedulerPriority: "user-blocking" | "user-visible" | "background",
  isAborted: (() => boolean) | null = null,
): Promise<boolean> {
  const stack: Element[] = [];
  for (let i = initialNodes.length - 1; i >= 0; i--) stack.push(initialNodes[i]);
  const pushChildren = (kids: Element[]): void => {
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  };

  while (stack.length > 0) {
    if (isAborted?.()) return false;
    withStyleCache(() => {
      const sliceStart = typeof performance !== "undefined" ? performance.now() : Date.now();
      state.ctx.styleCache = getActiveStyleCache();
      state.ctx.blockDescendantCache = getActiveBlockDescendantCache();
      try {
        while (stack.length > 0) {
          if (isAborted?.()) return;
          processWalkNode(stack.pop(), state, pushChildren);
          const now = typeof performance !== "undefined" ? performance.now() : Date.now();
          if (now - sliceStart >= sliceBudgetMs && stack.length > 0) {
            break;
          }
        }
      } finally {
        state.ctx.styleCache = null;
        state.ctx.blockDescendantCache = null;
      }
    });
    if (isAborted?.()) return false;
    if (stack.length > 0) {
      await yieldToHostScheduler(schedulerPriority);
    }
  }
  return !isAborted?.();
}

function runSyncWalk(initialNodes: Element[], state: WalkState): void {
  const walk = (el: Element): void => {
    processWalkNode(el, state, (kids) => {
      for (const child of kids) walk(child);
    });
  };
  withStyleCache(() => {
    state.ctx.styleCache = getActiveStyleCache();
    state.ctx.blockDescendantCache = getActiveBlockDescendantCache();
    try {
      for (const el of initialNodes) walk(el);
    } finally {
      state.ctx.styleCache = null;
      state.ctx.blockDescendantCache = null;
    }
  });
}

export function collectTranslatableElements(
  root: Element = document.body,
  siteRule: SiteRule | null = null,
  targetLanguage = "zh-CN",
  opts: WalkOptions = {},
): Element[] {
  if (!root) return [];
  const { onShadowRoot = null, onHiddenSkipped = null, onStats = null, onBeforeMutate = null } = opts;
  const ctx = createRuleWalkerContext(siteRule, targetLanguage, opts);

  if (ctx.useRuleSelectors) {
    const targets = collectUniqueSelectorTargets(root, siteRule?.selectors || [], onShadowRoot);
    if (targets.length > 0) {
      const tracker = createSeenTracker();
      const orderedEntries: WalkEntry[] = [];
      runSyncWalk(targets, {
        root,
        ctx,
        siteRule,
        tracker,
        orderedEntries,
        onShadowRoot,
        onHiddenSkipped,
        checkAncestorsAll: true,
      });
      const finalized = finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats, onBeforeMutate);
      if (finalized.length > 0 || opts.strictSelectors) return finalized;
    } else if (opts.strictSelectors) {
      onStats?.({ skippedByPattern: 0 });
      return [];
    }

    // Fallback full-root walk with fresh context (no stale includeSelectors / tracker / entries)
    if (hasTranslationBoundaryAncestor(root)) {
      onStats?.({ skippedByPattern: 0 });
      return [];
    }
    const fallbackRule = siteRule ? { ...siteRule, selectors: [] } : null;
    const fallbackCtx = createRuleWalkerContext(fallbackRule, targetLanguage, opts);
    const fallbackTracker = createSeenTracker();
    const fallbackEntries: WalkEntry[] = [];
    runSyncWalk([root], {
      root,
      ctx: fallbackCtx,
      siteRule,
      tracker: fallbackTracker,
      orderedEntries: fallbackEntries,
      onShadowRoot,
      onHiddenSkipped,
      checkAncestorsAll: false,
    });
    return finalizeDeferredWalkEntries(fallbackEntries, fallbackCtx, fallbackTracker, onStats, onBeforeMutate);
  }

  const tracker = createSeenTracker();
  const orderedEntries: WalkEntry[] = [];
  if (!hasTranslationBoundaryAncestor(root)) {
    runSyncWalk([root], {
      root,
      ctx,
      siteRule,
      tracker,
      orderedEntries,
      onShadowRoot,
      onHiddenSkipped,
      checkAncestorsAll: false,
    });
  }
  return finalizeDeferredWalkEntries(orderedEntries, ctx, tracker, onStats, onBeforeMutate);
}

/**
 * Time-sliced non-blocking DOM walker (yields every ~14ms so 10k-node pages never freeze UI).
 * Uses a 3-phase read -> write -> validate pipeline so DOM mutations never thrash CSS style recalc.
 */
export async function collectTranslatableElementsAsync(
  root: Element = document.body,
  siteRule: SiteRule | null = null,
  targetLanguage = "zh-CN",
  opts: WalkOptions = {},
): Promise<Element[]> {
  if (!root) return [];
  const {
    onShadowRoot = null,
    onHiddenSkipped = null,
    onStats = null,
    isAborted = null,
    onBeforeMutate = null,
    sliceBudgetMs = 14,
    schedulerPriority = "user-visible",
  } = opts;
  if (isAborted?.()) return [];
  const guardedOnShadowRoot = onShadowRoot
    ? (sr: ShadowRoot) => {
        if (!isAborted?.()) onShadowRoot(sr);
      }
    : null;
  const ctx = createRuleWalkerContext(siteRule, targetLanguage, opts);
  const tracker = createSeenTracker();
  const orderedEntries: WalkEntry[] = [];
  const initialNodes: Element[] = [];
  let activeCtx = ctx;
  let checkAncestorsAll = false;
  let walkedFullRoot = false;

  if (ctx.useRuleSelectors) {
    const targets = collectUniqueSelectorTargets(root, siteRule?.selectors || [], guardedOnShadowRoot);
    if (targets.length > 0) {
      initialNodes.push(...targets);
      checkAncestorsAll = true;
    } else if (opts.strictSelectors) {
      onStats?.({ skippedByPattern: 0 });
      return [];
    } else if (!hasTranslationBoundaryAncestor(root)) {
      // No selector matched: fall back immediately to a single clean full-root walk
      // without running a duplicate fallback pass afterward.
      const fallbackRule = siteRule ? { ...siteRule, selectors: [] } : null;
      activeCtx = createRuleWalkerContext(fallbackRule, targetLanguage, opts);
      initialNodes.push(root);
      walkedFullRoot = true;
    }
  } else if (!hasTranslationBoundaryAncestor(root)) {
    initialNodes.push(root);
    walkedFullRoot = true;
  }

  const completed = await runTimeSlicedWalk(
    initialNodes,
    {
      root,
      ctx: activeCtx,
      siteRule,
      tracker,
      orderedEntries,
      onShadowRoot: guardedOnShadowRoot,
      onHiddenSkipped,
      checkAncestorsAll,
    },
    sliceBudgetMs,
    schedulerPriority,
    isAborted,
  );
  if (!completed || isAborted?.()) return [];

  const finalized = finalizeDeferredWalkEntries(orderedEntries, activeCtx, tracker, onStats, onBeforeMutate);
  if (
    !walkedFullRoot &&
    finalized.length === 0 &&
    ctx.useRuleSelectors &&
    !opts.strictSelectors &&
    !hasTranslationBoundaryAncestor(root) &&
    !isAborted?.()
  ) {
    const fallbackEntries: WalkEntry[] = [];
    const fallbackTracker = createSeenTracker();
    const fallbackRule = siteRule ? { ...siteRule, selectors: [] } : null;
    const fallbackCtx = createRuleWalkerContext(fallbackRule, targetLanguage, opts);
    const fbCompleted = await runTimeSlicedWalk(
      [root],
      {
        root,
        ctx: fallbackCtx,
        siteRule,
        tracker: fallbackTracker,
        orderedEntries: fallbackEntries,
        onShadowRoot: guardedOnShadowRoot,
        onHiddenSkipped,
        checkAncestorsAll: false,
      },
      sliceBudgetMs,
      schedulerPriority,
      isAborted,
    );
    if (!fbCompleted || isAborted?.()) return [];
    return finalizeDeferredWalkEntries(fallbackEntries, fallbackCtx, fallbackTracker, onStats, onBeforeMutate);
  }
  return finalized;
}
