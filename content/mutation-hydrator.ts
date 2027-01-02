/**
 * MutationObserver, Full-Body Replacement Observer, and Zero-Layout-Read
 * Pre-Paint Synchronous Cache Hydration Controller.
 * Extracted from `content/translator.js`.
 */

import type { LanguagePairSpec } from "../shared/lang.ts";
import type { SiteRule, TranslationArea } from "../shared/types.ts";
import { isOwnExtensionShadowHost, nextParentOrShadowHost } from "./dom-style-cache.ts";
import { matchesAnySelector } from "./dom-rules-filter.ts";
import {
  INLINE_RUN_CLASS,
  QUEUED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  collectTranslatableElementsAsync,
  hasTranslationBoundaryAncestor,
  hasTranslationBoundaryDescendant,
  isElementVisible,
  isExcludedElement,
  isPreLikeElement,
  resolveTranslationRoots,
  withStyleCache,
  yieldToHostScheduler,
} from "./dom-walker.ts";
import { loadEditOverrideSync } from "./edit-store.ts";
import { revertInPlaceTextReplacement } from "./inplace-mapper.ts";
import {
  type ApplyRecordItem,
  type TranslatorHost,
  readLiveElementText,
} from "./record-renderer.ts";
import { normalizeCompare, normalizePlainLookup } from "./translation-cache.ts";

const HIDDEN_INLINE_STYLE_RE =
  /display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|content-visibility\s*:\s*hidden/i;

const SYNC_HYDRATE_SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "G", "PATH", "MATH", "CANVAS",
  "IFRAME", "VIDEO", "AUDIO", "IMG", "PICTURE", "INPUT", "TEXTAREA",
  "SELECT", "OPTION", "OBJECT", "EMBED", "HEAD", "META", "LINK", "TEMPLATE",
]);

const INLINE_HYDRATE_TAGS = new Set(["SPAN", "A", "STRONG", "EM", "B", "I", "SMALL", "MARK"]);

export const MO_OBSERVE_OPTS: MutationObserverInit = Object.freeze({
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeOldValue: true,
  attributeFilter: ["hidden", "aria-hidden", "style", "class"],
});

export interface ScopedMutationTargetsResult {
  deduped: Element[];
  scanTargets: Element[];
}

/**
 * Deduplicate nested descendants and scope mutation roots against active main-area roots.
 * Shared between async `flushMutations` and synchronous pre-paint cache hydration.
 */
function containsPiercingShadow(ancestor: Element, descendant: Element): boolean {
  if (ancestor === descendant) return true;
  if (ancestor.contains?.(descendant)) return true;
  let cur: Element | null = nextParentOrShadowHost(descendant);
  while (cur) {
    if (cur === ancestor) return true;
    if (ancestor.contains?.(cur)) return true;
    cur = nextParentOrShadowHost(cur);
  }
  return false;
}

export function resolveScopedMutationTargets(
  nodes: readonly Element[],
  area: TranslationArea | string,
  siteRule: SiteRule | null,
  doc: Document = document,
  { skipLayoutReads = false }: { skipLayoutReads?: boolean } = {},
): ScopedMutationTargetsResult {
  const eligible = nodes.filter((n) => n?.isConnected && !hasTranslationBoundaryAncestor(n));
  if (!eligible.length) return { deduped: [], scanTargets: [] };

  const eligibleSet = new Set(eligible);
  const deduped: Element[] = [];
  for (const n of eligibleSet) {
    let cur: Element | null = nextParentOrShadowHost(n);
    let nested = false;
    while (cur) {
      if (eligibleSet.has(cur)) {
        nested = true;
        break;
      }
      cur = nextParentOrShadowHost(cur);
    }
    if (!nested) deduped.push(n);
  }

  const activeRoots =
    area === "main"
      ? resolveTranslationRoots(doc, siteRule, "main", skipLayoutReads ? { skipLayoutReads: true } : undefined)
      : null;
  const scanTargets: Element[] = [];
  const seenTargets = new Set<Element>();
  const pushTarget = (t: Element | null | undefined): void => {
    if (t && t.isConnected && !seenTargets.has(t) && !hasTranslationBoundaryAncestor(t)) {
      seenTargets.add(t);
      scanTargets.push(t);
    }
  };

  for (const node of deduped) {
    if (!activeRoots) {
      pushTarget(node);
      continue;
    }
    if (activeRoots.some((r) => containsPiercingShadow(r, node))) {
      pushTarget(node);
      continue;
    }
    for (const r of activeRoots) {
      if (containsPiercingShadow(node, r)) pushTarget(r);
    }
  }
  return { deduped, scanTargets };
}

export class MutationHydrator {
  setupMutationObserver(host: TranslatorHost): void {
    host.mo?.disconnect();
    clearTimeout(host.moTimer ?? undefined);
    host.moTimer = null;
    host.moFirstQueuedAt = 0;
    const addedNodes = new Set<Element>();
    const dirtyWalkedElements = new Set<Element>();
    const moGen = host.generation;

    const getMoIgnoreSelectors = (): string[] => {
      const filterOpts = host._ruleFilterOpts();
      const baseExcludes = (filterOpts.excludeSelectors || []).filter(
        (s) => s !== ".notranslate" && s !== "[translate='no']",
      );
      return [...(host.siteRule?.mutationExcludeSelectors || []), ...baseExcludes];
    };

    const matchesMoIgnore = (el: Element | null | undefined, selectors: readonly string[]): boolean => {
      if (!el || el.nodeType !== 1) return false;
      if (matchesAnySelector(el, selectors)) return true;
      const containsExcludes = host.siteRule?.mutationExcludeContainsSelectors;
      if (Array.isArray(containsExcludes) && containsExcludes.length) {
        for (const sel of containsExcludes) {
          try {
            if (el.querySelector?.(sel)) return true;
          } catch {}
        }
      }
      return false;
    };

    let flushingMutations = false;
    const flushMutations = async (): Promise<void> => {
      if (host.moTimer !== null) {
        clearTimeout(host.moTimer);
        host.moTimer = null;
      }
      host.moFirstQueuedAt = 0;
      if (flushingMutations) return;
      if (!host.active || moGen !== host.generation) return;
      flushingMutations = true;
      try {
        await yieldToHostScheduler("background", 150);
        if (!host.active || moGen !== host.generation) return;
        const rawSnapshot = Array.from(addedNodes);
        addedNodes.clear();
        const dirtySnapshot = Array.from(dirtyWalkedElements);
        dirtyWalkedElements.clear();

        // Detect SPA/framework in-place text reuse inside already-translated containers
        // with optional `paragraphStableWindow` so streaming AI chats/live feeds settle before re-translating.
        const stableWindowMs =
          host.siteRule?.paragraphStableWindow === false
            ? 0
            : Math.max(0, Number(host.siteRule?.paragraphStableWindowMs ?? 220));
        const retranslateTargets: Element[] = [];
        for (const dirtyEl of dirtySnapshot) {
          if (!dirtyEl?.isConnected) continue;
          if (
            dirtyEl.getAttribute?.("data-bf-editing") === "true" ||
            dirtyEl.querySelector?.('[data-bf-editing="true"]')
          ) {
            continue;
          }
          const rec = host.recordByEl.get(dirtyEl);
          if (!rec || !rec.translated) continue;
          const liveNorm = normalizeCompare(readLiveElementText(dirtyEl));
          const expectedTrans = normalizeCompare(rec.translated, Boolean(rec.tagMap?.length));
          const expectedOrig = normalizeCompare(rec.text, Boolean(rec.tagMap?.length));
          const isTranslationOnly = Boolean(rec.inPlaceBackup);
          if (
            !liveNorm ||
            (rec.appliedLiveNorm && liveNorm === rec.appliedLiveNorm) ||
            liveNorm === expectedTrans ||
            (!isTranslationOnly && liveNorm === expectedOrig)
          ) {
            continue;
          }

          if (stableWindowMs > 0) {
            const prevSnap = host._stableDirtySnapshots.get(dirtyEl);
            if (!prevSnap || prevSnap.text !== liveNorm) {
              host._stableDirtySnapshots.set(dirtyEl, { text: liveNorm, at: Date.now() });
              const existingTimer = host._stableDirtyTimers.get(dirtyEl);
              if (existingTimer !== undefined) clearTimeout(existingTimer);
              const tId = setTimeout(() => {
                host._stableDirtyTimers.delete(dirtyEl);
                if (!host.active || moGen !== host.generation || !dirtyEl.isConnected) return;
                dirtyWalkedElements.add(dirtyEl);
                if (!flushingMutations) flushMutations();
              }, stableWindowMs);
              host._stableDirtyTimers.set(dirtyEl, tId);
              continue;
            }
            host._stableDirtySnapshots.delete(dirtyEl);
          }

          // Sliding-window oscillation guard (max 6 retranslates per 10s)
          const now = Date.now();
          const prevWin = host.retranslateCounts.get(dirtyEl);
          const withinWindow = Boolean(prevWin && now - prevWin.windowStart < 10000);
          const nextCount = withinWindow && prevWin ? prevWin.count + 1 : 1;
          if (nextCount > 6) continue;
          host.retranslateCounts.set(dirtyEl, {
            count: nextCount,
            windowStart: withinWindow && prevWin ? prevWin.windowStart : now,
          });
          host._detachStaleRecord(rec);
          retranslateTargets.push(dirtyEl);
        }

        const area = host._effectiveArea(host.config, host.siteRule);
        const { deduped, scanTargets } = resolveScopedMutationTargets(
          [...rawSnapshot, ...retranslateTargets],
          area,
          host.siteRule,
          document,
        );
        if (deduped.length) host._applyGlobalRuleAdjustments(deduped);

        const configuredPairs = (host.config?.translationLanguagePairs || []) as readonly LanguagePairSpec[];
        for (const target of scanTargets) {
          if (!host.active || moGen !== host.generation) return;
          if (!target.isConnected || hasTranslationBoundaryAncestor(target)) continue;
          const els = await collectTranslatableElementsAsync(target, host.siteRule, host.config?.targetLanguage, {
            translationArea: area,
            onShadowRoot: (sr) => host._registerShadowRoot(sr),
            onHiddenSkipped: (el) => host.hiddenSkippedElements.add(el),
            isAborted: () => !host.active || moGen !== host.generation,
            onBeforeMutate: (el) => host._markPluginMutation(el),
            configuredPairs,
            enablePreLineTranslation: host.config?.enablePreLineTranslation !== false,
            lineBreakMaxTextCount: host.config?.lineBreakMaxTextCount || 0,
            strictSelectors: area === "main" && Boolean(host.siteRule?.selectors?.length),
            schedulerPriority: "background",
          });
          if (!host.active || moGen !== host.generation) return;
          if (host.immediateMode) host.enqueueImmediateElements(els);
          else for (const el of els) host._observeElement(el);
        }
      } finally {
        flushingMutations = false;
        host._pruneDisconnectedRecords();
        if ((addedNodes.size > 0 || dirtyWalkedElements.size > 0) && !host.moTimer && host.active && moGen === host.generation) {
          host.moFirstQueuedAt = Date.now();
          host.moTimer = setTimeout(flushMutations, dirtyWalkedElements.size > 0 ? 16 : 120);
        }
      }
    };

    const scheduleFlush = (): void => {
      const now = Date.now();
      if (!host.moFirstQueuedAt) host.moFirstQueuedAt = now;
      const elapsed = now - host.moFirstQueuedAt;
      const debounceMs = Math.max(50, Number(host.siteRule?.mutationChangeDelay) || 120);
      const maxWaitMs = Math.max(debounceMs * 2, Number(host.siteRule?.domCheckTimeout) || 300);
      if (elapsed >= maxWaitMs) {
        if (!host.moTimer) {
          host.moTimer = setTimeout(flushMutations, 0);
        }
        return;
      }
      const remaining = Math.min(debounceMs, Math.max(16, maxWaitMs - elapsed));
      clearTimeout(host.moTimer ?? undefined);
      host.moTimer = setTimeout(flushMutations, remaining);
    };

    host.mo = new MutationObserver((mutations) => {
      if (!host.active || moGen !== host.generation) return;
      // Fallback URL transition check for main-world history.pushState/replaceState when Navigation API isn't fired
      if (typeof location !== "undefined" && host._lastKnownHref && location.href !== host._lastKnownHref) {
        host._notifyUrlChange?.({ type: "mutation-url-change" });
      }
      let moIgnore: string[] | null = null;
      const getMoIgnore = (): string[] => (moIgnore ??= getMoIgnoreSelectors());
      let addedAny = false;
      const syncAdded: Element[] = [];
      const syncDirty: Element[] = [];
      const queueNode = (node: Node | null | undefined): void => {
        if (!node || node.nodeType !== 1) return;
        const el = node as Element;
        if (!addedNodes.has(el)) {
          addedNodes.add(el);
          addedAny = true;
          syncAdded.push(el);
        }
      };

      for (const m of mutations) {
        if (m.type === "attributes") {
          const attrTarget = m.target as Element;
          if (!attrTarget || attrTarget.nodeType !== 1 || attrTarget === document.body || attrTarget === document.documentElement) {
            continue;
          }
          // Run O(1) attribute/WeakSet checks BEFORE boundary traversal & selector matching
          let becameVisibleCandidate = false;
          if (m.attributeName === "class") {
            becameVisibleCandidate =
              host.hiddenSkippedElements.has(attrTarget) &&
              m.oldValue !== attrTarget.getAttribute("class");
          } else if (m.attributeName === "style") {
            becameVisibleCandidate =
              HIDDEN_INLINE_STYLE_RE.test(m.oldValue || "") &&
              !HIDDEN_INLINE_STYLE_RE.test(attrTarget.getAttribute("style") || "");
          } else {
            becameVisibleCandidate =
              !attrTarget.hasAttribute("hidden") && attrTarget.getAttribute("aria-hidden") !== "true";
          }
          if (!becameVisibleCandidate) continue;
          if (!hasTranslationBoundaryAncestor(attrTarget) && !matchesMoIgnore(attrTarget, getMoIgnore())) {
            host.hiddenSkippedElements.delete(attrTarget);
            queueNode(attrTarget);
          }
          continue;
        }
        let hadAddedElement = false;
        let allInternal = m.addedNodes.length > 0;
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) {
            allInternal = false;
            continue;
          }
          const el = node as Element;
          if (
            isOwnExtensionShadowHost(el) ||
            el.getAttribute?.("data-bf-search") === "1" ||
            el.classList?.contains("bf-br-segment") ||
            el.classList?.contains(INLINE_RUN_CLASS) ||
            el.classList?.contains(WRAPPER_CLASS)
          ) {
            continue;
          }
          allInternal = false;
          hadAddedElement = true;
          if (hasTranslationBoundaryAncestor(el)) continue;
          if (matchesMoIgnore(el, getMoIgnore())) continue;
          queueNode(el);
        }
        if (allInternal) continue;
        // Catch late React/Polymer hydration into an existing empty container AND host JS in-place text updates
        const tgt = (m.target?.nodeType === 3 ? m.target.parentElement : m.target) as Element | null;
        if (tgt && tgt.nodeType === 1 && tgt !== document.body && tgt !== document.documentElement) {
          if (host._isPluginMutation(tgt)) continue;
          if (tgt.classList?.contains(WRAPPER_CLASS) || tgt.closest?.(`.${WRAPPER_CLASS}`)) continue;
          const walkedEl = tgt.hasAttribute?.(WALKED_ATTR) ? tgt : tgt.closest?.(`[${WALKED_ATTR}]`);
          if (walkedEl) {
            if (!dirtyWalkedElements.has(walkedEl)) {
              dirtyWalkedElements.add(walkedEl);
              syncDirty.push(walkedEl);
              addedAny = true;
            }
            continue;
          }
          if (!hasTranslationBoundaryAncestor(tgt) && !matchesMoIgnore(tgt, getMoIgnore())) {
            const activeArea = host._effectiveArea(host.config, host.siteRule);
            const ruleSelectors =
              activeArea === "main" && Array.isArray(host.siteRule?.selectors) ? host.siteRule.selectors : [];
            let matchedContainer: Element | null = null;
            for (const sel of ruleSelectors) {
              try {
                const hit = tgt.closest?.(sel);
                if (hit) {
                  matchedContainer = hit;
                  break;
                }
              } catch {}
            }
            if (matchedContainer) {
              if (!hasTranslationBoundaryAncestor(matchedContainer) && !matchesMoIgnore(matchedContainer, getMoIgnore())) {
                queueNode(matchedContainer);
              }
            } else if (!hadAddedElement && !hasTranslationBoundaryDescendant(tgt)) {
              queueNode(tgt);
            }
          }
        }
      }
      if (!addedAny) return;
      // Pre-paint synchronous cache hydration (runs inside the MutationObserver microtask BEFORE browser paint)
      if (syncAdded.length > 0 || syncDirty.length > 0) {
        host._syncHydrateCachedMutations(syncAdded, syncDirty, dirtyWalkedElements);
      }
      if (addedNodes.size > 0 || dirtyWalkedElements.size > 0) {
        scheduleFlush();
      }
    });

    const limitSelectors = host.siteRule?.mutationObserverLimitTargetSelectors;
    const observedTargets: Element[] = [];
    if (Array.isArray(limitSelectors) && limitSelectors.length > 0) {
      for (const sel of limitSelectors) {
        try {
          document.querySelectorAll(sel).forEach((el) => observedTargets.push(el));
        } catch {}
      }
    }
    host._observedBody = document.body || document.documentElement;
    if (observedTargets.length > 0) {
      for (const t of new Set(observedTargets)) host.mo.observe(t, MO_OBSERVE_OPTS);
    } else if (host._observedBody) {
      host.mo.observe(host._observedBody, MO_OBSERVE_OPTS);
    }

    // Watch document.documentElement for full <body> replacement (Turbo / Turbolinks / HTMX / PJAX)
    host.bodyReplacementObserver?.disconnect();
    host.bodyReplacementObserver = null;
    if (document.documentElement && typeof MutationObserver === "function") {
      host.bodyReplacementObserver = new MutationObserver(() => {
        if (!host.active || moGen !== host.generation) return;
        if (document.body && host._observedBody && document.body !== host._observedBody) {
          host._observedBody = document.body;
          try {
            host.mo?.observe(document.body, MO_OBSERVE_OPTS);
          } catch {}
          host._pruneDisconnectedRecords(true);
          host._rescanActivePage(moGen);
        }
      });
      try {
        host.bodyReplacementObserver.observe(document.documentElement, { childList: true });
      } catch {}
    }
  }

  /**
   * Synchronous zero-layout-read pre-paint cache hydration inside the MutationObserver microtask.
   * Discovers cached elements via O(1) `plainTextCache` lookup + single-pass CSS selector / tag-guided DFS
   * without calling `getBoundingClientRect()`, `innerText`, `checkVisibility()`, or `clientHeight`/`scrollHeight`,
   * then replaces all cache hits in one write batch BEFORE the browser paints Frame 1.
   */
  syncHydrateCachedMutations(
    host: TranslatorHost,
    addedList: Element[],
    dirtyList: Element[],
    dirtyWalkedSet: Set<Element> | null = null,
  ): void {
    if (
      host._syncHydrating ||
      !host.active ||
      host.config?.enableCache === false ||
      host.textCache.size === 0 ||
      host.plainTextCache.size === 0
    ) {
      return;
    }
    host._syncHydrating = true;
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const SELECTOR_BUDGET_MS = 24;
    const DFS_BUDGET_MS = 16;
    const MAX_HITS = 120;
    const MAX_WALKED_NODES = 3200;
    const hitsToApply: Array<ApplyRecordItem & { isNew?: boolean }> = [];
    const currentMode = host._effectiveMode(host.config, host.siteRule);
    const cachePrefix = host._cacheKeyPrefix();
    const seenPrepared = new Set<Element>();
    const styleCache = new WeakMap<Element, CSSStyleDeclaration>();
    const filterOpts = host._ruleFilterOpts();
    const preLineEnabled =
      host.config?.enablePreLineTranslation !== false &&
      (host.siteRule?.isTransformPreTagNewLine === true || host.siteRule?.advanceTransformPreTagNewLine === true);

    const tryHydrateCandidate = (el: Element): boolean => {
      if (!el?.isConnected || host.recordByEl.has(el) || host._hasActiveRelation(el)) return false;
      const isPreLike = preLineEnabled && isPreLikeElement(el, host.siteRule);
      if (
        isExcludedElement(el, filterOpts.excludeSelectors, filterOpts.stayOriginalSelectors, {
          allowPre: isPreLike,
          excludeSelectorsRegexes: filterOpts.excludeSelectorsRegexes,
          allowNotranslate: filterOpts.allowNotranslate,
          includeSelectors: filterOpts.includeSelectors,
          skipIgnoreSelectors: filterOpts.skipIgnoreSelectors,
        })
      ) {
        return false;
      }
      if (!isElementVisible(el, { checkAncestors: true, styleCache, skipLayoutReads: true })) {
        host.hiddenSkippedElements.add(el);
        return false;
      }
      const item = host._prepareRecord(el, null, "webpage", seenPrepared, styleCache, { skipLayoutReads: true });
      if (!item) return false;
      const { rec, mode } = item;
      const cached = loadEditOverrideSync(rec.text, rec.targetLang) || host._getTextCache(rec.cacheKey);
      if (!cached) return false;

      // Defer all attribute/text writes to Phase 2 to avoid N full-document style recalcs
      rec.translated = cached;
      hitsToApply.push({ rec, mode, isNew: true });
      return true;
    };

    try {
      withStyleCache(() => {
        // Part A: If host framework overwrote an existing translated node back to its exact original text
        // OR recycled a virtualized DOM node with a DIFFERENT already-cached text, hydrate synchronously before paint.
        for (const dirtyEl of dirtyList) {
          if (!dirtyEl?.isConnected) continue;
          if (
            dirtyEl.getAttribute?.("data-bf-editing") === "true" ||
            dirtyEl.querySelector?.('[data-bf-editing="true"]')
          ) {
            continue;
          }
          const rec = host.recordByEl.get(dirtyEl);
          if (!rec || !rec.translated) continue;
          const liveText = readLiveElementText(dirtyEl);
          const liveNorm = normalizeCompare(liveText);
          const hasTagMap = Boolean(rec.tagMap?.length);
          const expectedOrig = normalizeCompare(rec.text, hasTagMap);
          const expectedTrans = normalizeCompare(rec.translated, hasTagMap);
          if (!liveNorm || liveNorm === expectedTrans) continue;

          const now = Date.now();
          const prevWin = host.retranslateCounts.get(dirtyEl);
          const withinWindow = Boolean(prevWin && now - prevWin.windowStart < 10000);
          const nextCount = withinWindow && prevWin ? prevWin.count + 1 : 1;
          if (nextCount > 6) continue;

          if (rec.inPlaceBackup && liveNorm === expectedOrig) {
            host.retranslateCounts.set(dirtyEl, {
              count: nextCount,
              windowStart: withinWindow && prevWin ? prevWin.windowStart : now,
            });
            host._markPluginMutation(dirtyEl);
            revertInPlaceTextReplacement(dirtyEl, rec.inPlaceBackup, { preserveHostMutations: true });
            rec.inPlaceBackup = null;
            hitsToApply.push({ rec, mode: rec.forcedMode || currentMode });
            dirtyWalkedSet?.delete(dirtyEl);
            continue;
          }

          // Recycled DOM node carrying a different cached text (common in virtualized SPA feeds)
          if (host._getPlainTextCacheEntry(cachePrefix, liveText)) {
            host.retranslateCounts.set(dirtyEl, {
              count: nextCount,
              windowStart: withinWindow && prevWin ? prevWin.windowStart : now,
            });
            host._detachStaleRecord(rec);
            if (tryHydrateCandidate(dirtyEl)) {
              dirtyWalkedSet?.delete(dirtyEl);
            }
          }
        }

        // Part B: Newly mounted subtrees whose leaf blocks already exist in `host.textCache`
        if (addedList.length > 0) {
          const area = host._effectiveArea(host.config, host.siteRule);
          const { scanTargets } = resolveScopedMutationTargets(addedList, area, host.siteRule, document, {
            skipLayoutReads: true,
          });
          if (scanTargets.length > 0) {
            const combinedSel = host._getCombinedRuleSelector();
            const hasRuleSelectors = Boolean(combinedSel);
            const expandedTargets: Element[] = [];
            const expandedSeen = new Set<Element>();
            const pushExpanded = (t: Element | null | undefined): void => {
              if (t && t.isConnected && !expandedSeen.has(t) && !hasTranslationBoundaryAncestor(t)) {
                expandedSeen.add(t);
                expandedTargets.push(t);
              }
            };
            for (const t of scanTargets) {
              if (hasRuleSelectors) {
                try {
                  const ruleAncestor = t.closest?.(combinedSel);
                  if (ruleAncestor && !hasTranslationBoundaryAncestor(ruleAncestor)) {
                    pushExpanded(ruleAncestor);
                    continue;
                  }
                } catch {}
              }
              const tTag = String(t.tagName || "").toUpperCase();
              if (
                INLINE_HYDRATE_TAGS.has(tTag) &&
                t.parentElement &&
                t.parentElement !== document.body &&
                t.parentElement !== document.documentElement &&
                !hasTranslationBoundaryAncestor(t.parentElement)
              ) {
                pushExpanded(t.parentElement);
                continue;
              }
              pushExpanded(t);
            }

            const candidateSet = new Set<Element>();
            const candidates: Element[] = [];
            const addCandidate = (el: Element | null | undefined): void => {
              if (!el || candidateSet.has(el)) return;
              candidateSet.add(el);
              candidates.push(el);
            };

            const hasDirectNonEmptyTextNode = (node: Element): boolean => {
              for (let c = node.firstChild; c; c = c.nextSibling) {
                if (c.nodeType === 3 && (c.nodeValue || "").trim().length > 0) return true;
              }
              return false;
            };

            let walkedNodes = 0;
            const collectCachedByDfs = (rootNode: Element): void => {
              const stack: Element[] = [rootNode];
              while (stack.length > 0) {
                if (walkedNodes >= MAX_WALKED_NODES || candidates.length >= MAX_HITS) break;
                if ((walkedNodes & 127) === 127) {
                  const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                  if (nowMs - startedAt > DFS_BUDGET_MS) break;
                }
                const el = stack.pop();
                walkedNodes += 1;
                if (!el || el.nodeType !== 1 || candidateSet.has(el)) continue;
                const tag = String(el.tagName || "").toUpperCase();
                if (SYNC_HYDRATE_SKIP_TAGS.has(tag)) continue;
                if (
                  el.hasAttribute?.(WALKED_ATTR) ||
                  el.hasAttribute?.(QUEUED_ATTR) ||
                  el.classList?.contains?.(WRAPPER_CLASS)
                ) {
                  continue;
                }
                const kids = el.children;
                const skipOwnTextCheck = Boolean(kids && kids.length > 6 && !hasDirectNonEmptyTextNode(el));
                if (!skipOwnTextCheck) {
                  const raw = el.textContent || "";
                  if (raw.length < host.cache.minCachedPlainLen) continue;

                  const entry = host._getPlainTextCacheEntry(cachePrefix, raw);
                  if (entry) {
                    let best: Element = el;
                    let drilling = true;
                    while (drilling && best.children?.length > 0) {
                      drilling = false;
                      const bestNorm = normalizePlainLookup(best.textContent || "");
                      if (hasRuleSelectors) {
                        try {
                          if (best.matches?.(combinedSel)) break;
                        } catch {}
                      }
                      const bestTag = String(best.tagName || "").toUpperCase();
                      const bestMatchesCachedTag = entry.tags.size > 0 && entry.tags.has(bestTag);
                      for (const child of best.children) {
                        const cTag = String(child.tagName || "").toUpperCase();
                        if (SYNC_HYDRATE_SKIP_TAGS.has(cTag)) continue;
                        const cMatchesCachedTag = entry.tags.size > 0 && entry.tags.has(cTag);
                        if (bestMatchesCachedTag && !cMatchesCachedTag && INLINE_HYDRATE_TAGS.has(cTag)) continue;
                        const cNorm = normalizePlainLookup(child.textContent || "");
                        if (cNorm === bestNorm) {
                          best = child;
                          drilling = true;
                          break;
                        }
                      }
                    }
                    addCandidate(best);
                    continue;
                  }
                }

                if (kids && kids.length > 0) {
                  for (let i = kids.length - 1; i >= 0; i--) {
                    stack.push(kids[i]);
                  }
                }
                if (el.shadowRoot && host.shadowRoots.has(el.shadowRoot)) {
                  const sKids = el.shadowRoot.children;
                  for (let i = sKids.length - 1; i >= 0; i--) {
                    stack.push(sKids[i]);
                  }
                }
              }
            };

            const collectFromSelectorScope = (scope: Document | Element | ShadowRoot | null | undefined): void => {
              if (!scope || candidates.length >= MAX_HITS) return;
              try {
                if ("nodeType" in scope && scope.nodeType === 1 && (scope as Element).matches?.(combinedSel)) {
                  const scopeEl = scope as Element;
                  const entry = host._getPlainTextCacheEntry(cachePrefix, scopeEl.textContent || "");
                  if (entry) addCandidate(scopeEl);
                  else if (scopeEl.children?.length > 0) collectCachedByDfs(scopeEl);
                }
                const matched = scope.querySelectorAll?.(combinedSel);
                if (matched) {
                  for (let i = 0; i < matched.length; i++) {
                    if (candidates.length >= MAX_HITS) break;
                    const m = matched[i];
                    if (
                      m.hasAttribute?.(WALKED_ATTR) ||
                      m.hasAttribute?.(QUEUED_ATTR) ||
                      m.classList?.contains?.(WRAPPER_CLASS)
                    ) {
                      continue;
                    }
                    const entry = host._getPlainTextCacheEntry(cachePrefix, m.textContent || "");
                    if (entry) {
                      addCandidate(m);
                    } else if (m.children?.length > 0) {
                      collectCachedByDfs(m);
                    }
                  }
                }
              } catch {}
            };

            let preparedIdx = 0;
            const prepareNewCandidates = (budgetMs: number): void => {
              while (preparedIdx < candidates.length && hitsToApply.length < MAX_HITS) {
                const checkMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (hitsToApply.length > 0 && checkMs - startedAt > budgetMs) break;
                tryHydrateCandidate(candidates[preparedIdx++]);
              }
            };

            if (hasRuleSelectors) {
              for (const target of expandedTargets) {
                const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (nowMs - startedAt > SELECTOR_BUDGET_MS || candidates.length >= MAX_HITS) break;
                collectFromSelectorScope(target);
                if (host.shadowRoots.size > 0) {
                  for (const sr of host.shadowRoots) {
                    if (sr?.host && (sr.host === target || target.contains?.(sr.host))) {
                      collectFromSelectorScope(sr);
                    }
                  }
                }
              }
              prepareNewCandidates(SELECTOR_BUDGET_MS);
            }

            if (area !== "main" || !hasRuleSelectors) {
              for (const target of expandedTargets) {
                const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
                if (nowMs - startedAt > DFS_BUDGET_MS || candidates.length >= MAX_HITS || walkedNodes >= MAX_WALKED_NODES) {
                  break;
                }
                collectCachedByDfs(target);
              }
              prepareNewCandidates(hasRuleSelectors ? SELECTOR_BUDGET_MS : DFS_BUDGET_MS + 6);
            }
          }
        }
      });

      if (hitsToApply.length > 0) {
        const toRender: ApplyRecordItem[] = [];
        for (const item of hitsToApply) {
          const { rec } = item;
          if (!rec?.el?.isConnected) continue;
          if (item.isNew) {
            if (host.recordByEl.has(rec.el)) continue;
            host._markPluginMutation(rec.el);
            rec.el.setAttribute(WALKED_ATTR, "1");
            host.records.add(rec);
            host.recordByEl.set(rec.el, rec);
            host.elementCache.set(rec.el, { key: rec.cacheKey, translated: rec.translated || "" });
            if (normalizeCompare(rec.translated, Boolean(rec.tagMap?.length)) === normalizeCompare(rec.text, Boolean(rec.tagMap?.length))) {
              rec.appliedLiveNorm = normalizeCompare(readLiveElementText(rec.el));
              continue;
            }
          }
          toRender.push({ rec, mode: item.mode });
        }
        if (toRender.length > 0) {
          host._applyRecordsBatch(toRender, { useCachedBeforeMetrics: true, skipLayoutReads: true });
          host._notifyStats();
        }
      }
    } finally {
      host._syncHydrating = false;
    }
  }
}
