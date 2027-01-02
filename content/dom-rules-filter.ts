/**
 * SiteRule Selector Evaluation, Exclusion Precedence, Pre-Like Detection,
 * Walker Context Factory, and Shadow-DOM-Piercing Selector Waiter.
 */

import type { LanguagePairSpec } from "../shared/lang.ts";
import type { SiteRule, TranslationArea } from "../shared/types.ts";
import {
  CORE_EXCLUDE_TAGS,
  EXCLUDE_TAGS,
  WRAPPER_CLASS,
  getSafeStyle,
  getSelectorCacheMap,
  isForeignNamespaceNode,
  isOwnExtensionShadowHost,
  upperTagOf,
} from "./dom-style-cache.ts";
import {
  compileRegexList,
  isAlreadyTargetLanguage,
  isTranslatableText,
} from "./text-filters.ts";

export type RegexSpec = string[] | Record<string, string | string[]>;

export interface SelectorMatchDetail {
  selector: string;
  direct: boolean;
  hit: Element;
}

export interface IsExcludedOptions {
  allowPre?: boolean;
  excludeSelectorsRegexes?: RegexSpec;
  excludeTagSet?: Set<string>;
  allowNotranslate?: boolean;
  includeSelectors?: string[];
  skipIgnoreSelectors?: string[];
}

export interface RuleWalkerContextOptions {
  translationArea?: TranslationArea | string;
  configuredPairs?: readonly LanguagePairSpec[];
  enablePreLineTranslation?: boolean;
  lineBreakMaxTextCount?: number;
  checkContentVisibilityAuto?: boolean;
  enableBatchPattern?: boolean;
}

export interface RuleWalkerContext {
  translationArea: TranslationArea | string;
  isWholePage: boolean;
  useRuleSelectors: boolean;
  includeSelectors: string[];
  skipIgnoreSelectors: string[];
  targetLanguage: string;
  configuredPairs: readonly LanguagePairSpec[];
  excludeSelectors: string[];
  stayOriginalSelectors: string[];
  atomicBlockSelectors: string[];
  extraInlineSelectors: string[];
  extraBlockSelectors: string[];
  inlineTagSet: Set<string> | null;
  extraBlockTagSet: Set<string> | null;
  excludeSelectorsRegexes: RegexSpec;
  excludeTagSet: Set<string>;
  allowNotranslate: boolean;
  skipTargetLangCheck: boolean;
  minTextCount: number;
  minWordCount: number;
  noTranslateRegexes: RegExp[];
  preLineActive: boolean;
  brLimit: number;
  checkContentVisibilityAuto: boolean;
  enableBatchPattern: boolean;
  styleCache: WeakMap<Element, CSSStyleDeclaration> | null;
  blockDescendantCache: WeakMap<Element, boolean> | null;
  mixedOpts: {
    excludeSelectors: string[];
    stayOriginalSelectors: string[];
    extraInlineSelectors: string[];
    extraBlockSelectors: string[];
    inlineTagSet: Set<string> | null;
    extraBlockTagSet: Set<string> | null;
    excludeSelectorsRegexes: RegexSpec;
    minTextCount: number;
  };
  isExcluded(el: Element, allowPre?: boolean): boolean;
  canTranslateElement(el: Element): boolean;
}

export interface WaitForSelectorsOptions {
  root?: Document | Element | ShadowRoot | null;
  timeoutMs?: number;
  isAborted?: (() => boolean) | null;
  onCancel?: ((cancelFn: () => void) => void) | null;
}

export interface WaitForSelectorsResult {
  matched: boolean;
  timedOut: boolean;
  aborted: boolean;
}

interface CompoundSelectorEntry {
  len: number;
  joined: string;
  allInvalid: boolean;
}

const COMPOUND_SELECTOR_CACHE = new WeakMap<readonly string[], CompoundSelectorEntry>();
let compoundProbeEl: Element | null = null;

function getCompoundSelectorInfo(selectors: readonly string[]): CompoundSelectorEntry {
  if (!Array.isArray(selectors) || selectors.length === 0) {
    return { len: 0, joined: "", allInvalid: false };
  }
  const cached = COMPOUND_SELECTOR_CACHE.get(selectors);
  if (cached && cached.len === selectors.length) return cached;
  const cleaned: string[] = [];
  for (let i = 0; i < selectors.length; i++) {
    const s = String(selectors[i] || "").trim();
    if (s) cleaned.push(s);
  }
  if (!cleaned.length) {
    const entry: CompoundSelectorEntry = { len: selectors.length, joined: "", allInvalid: true };
    COMPOUND_SELECTOR_CACHE.set(selectors, entry);
    return entry;
  }
  let joined = cleaned.join(", ");
  let allInvalid = false;
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    if (!compoundProbeEl) compoundProbeEl = document.createElement("div");
    try {
      compoundProbeEl.matches(joined);
    } catch {
      const valid = cleaned.filter((s) => {
        try {
          compoundProbeEl!.matches(s);
          return true;
        } catch {
          return false;
        }
      });
      joined = valid.join(", ");
      allInvalid = valid.length === 0;
    }
  }
  const entry: CompoundSelectorEntry = { len: selectors.length, joined, allInvalid };
  COMPOUND_SELECTOR_CACHE.set(selectors, entry);
  return entry;
}

export function matchesAnySelector(el: Element | null | undefined, selectors: readonly string[] | null | undefined): boolean {
  if (!selectors?.length || !el) return false;
  const { joined: compound, allInvalid } = getCompoundSelectorInfo(selectors);
  if (allInvalid) return false;
  if (compound) {
    const memo = getSelectorCacheMap(selectors);
    if (memo) {
      const path: Element[] = [];
      let cur: Element | null = el;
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

export function matchesSelectorDirect(el: Element | null | undefined, selectors: readonly string[] | null | undefined): boolean {
  if (!selectors?.length || !el) return false;
  const { joined: compound, allInvalid } = getCompoundSelectorInfo(selectors);
  if (allInvalid) return false;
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

const REGEX_CACHE = new Map<string, RegExp | null>();
function getCachedRegex(raw: unknown, defaultFlags = ""): RegExp | null {
  const key = `${defaultFlags}\u0000${raw}`;
  if (REGEX_CACHE.has(key)) return REGEX_CACHE.get(key) ?? null;
  let compiled: RegExp | null = null;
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

export function findMatchingSelectorRegexDetail(el: Element | null | undefined, regexSpec: RegexSpec | null | undefined): string | null {
  if (!regexSpec || !el) return null;
  if (Array.isArray(regexSpec)) {
    if (!regexSpec.length) return null;
    const cls = typeof el.className === "string" ? el.className : el.getAttribute?.("class") || "";
    const id = el.id || "";
    const descriptor = `${upperTagOf(el)} ${id} ${cls}`.trim();
    if (!descriptor) return null;
    for (const raw of regexSpec) {
      const re = getCachedRegex(raw, "i");
      if (re?.test(descriptor)) return String(raw);
    }
    return null;
  }
  if (typeof regexSpec === "object") {
    const text = (el.textContent || "").trim();
    for (const [sel, patterns] of Object.entries(regexSpec)) {
      const list = Array.isArray(patterns) ? patterns : typeof patterns === "string" && patterns ? [patterns] : [];
      if (!list.length) continue;
      let matched = false;
      try {
        matched = Boolean(el.matches?.(sel) || el.closest?.(sel));
      } catch {}
      if (!matched) continue;
      for (const raw of list) {
        const re = getCachedRegex(raw, "");
        if (re?.test(text)) return `${sel} ~ ${raw}`;
      }
    }
  }
  return null;
}

export function matchesSelectorRegexes(el: Element | null | undefined, regexSpec: RegexSpec | null | undefined): boolean {
  return findMatchingSelectorRegexDetail(el, regexSpec) !== null;
}

export function findMatchingSelectorDetail(
  el: Element | null | undefined,
  selectors: readonly string[] = [],
): SelectorMatchDetail | null {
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

export function shouldPreserveElementNewlines(el: Element | null | undefined, siteRule: SiteRule | null = null): boolean {
  if (!el || el.nodeType !== 1) return false;
  if (upperTagOf(el) === "PRE") return true;
  if (
    siteRule?.likePreSelectors?.some((s) => {
      try {
        return el.matches?.(s) || el.closest?.(s);
      } catch {
        return false;
      }
    })
  ) {
    return true;
  }
  const cs = getSafeStyle(el);
  if (cs && (cs.whiteSpace?.startsWith("pre") || cs.whiteSpace === "break-spaces")) {
    return true;
  }
  return false;
}

export function isPreLikeElement(el: Element | null | undefined, siteRule: SiteRule | null = null): boolean {
  if (!el || el.nodeType !== 1) return false;
  if (upperTagOf(el) === "PRE") return true;
  const likePre = siteRule?.likePreSelectors;
  if (!likePre?.length || !matchesSelectorDirect(el, likePre)) return false;
  const raw = el.textContent || "";
  if (!raw.includes("\n")) return false;
  // Preserve rich interactive markup (e.g. YouTube timestamp links) unless forceFormatPre is explicitly enabled
  if (!siteRule?.forceFormatPre && el.querySelector?.("a, button, code, input")) return false;
  return true;
}

export function resolveRuleExcludeTagSet(siteRule: SiteRule | null = null): Set<string> {
  const tags = new Set(CORE_EXCLUDE_TAGS);
  const ruleTags = Array.isArray(siteRule?.excludeTags) ? siteRule.excludeTags : Array.from(EXCLUDE_TAGS);
  for (const t of ruleTags) tags.add(String(t || "").toUpperCase());
  for (const t of siteRule?.removeExcludeTags || []) tags.delete(String(t || "").toUpperCase());
  return tags;
}

export function resolveRuleStayOriginalTagSet(siteRule: SiteRule | null = null): Set<string> {
  const base = Array.isArray(siteRule?.stayOriginalTags) ? siteRule.stayOriginalTags : ["CODE", "TT", "SAMP"];
  const tags = new Set(base.map((t) => String(t || "").toUpperCase()));
  for (const t of siteRule?.removeStayOriginalTags || []) tags.delete(String(t || "").toUpperCase());
  return tags;
}

export const CONTENTEDITABLE_SELECTOR = "[contenteditable]:not([contenteditable='false'])";

export function isExcludedElement(
  el: Element | null | undefined,
  excludeSelectors: readonly string[] = [],
  stayOriginalSelectors: readonly string[] = [],
  {
    allowPre = false,
    excludeSelectorsRegexes = [],
    excludeTagSet = EXCLUDE_TAGS,
    allowNotranslate = false,
    includeSelectors = [],
    skipIgnoreSelectors = [],
  }: IsExcludedOptions = {},
): boolean {
  if (!el || el.nodeType !== 1) return true;
  if (isOwnExtensionShadowHost(el)) return true;
  const tagUpper = upperTagOf(el);
  if (isForeignNamespaceNode(el)) return true;
  if (!(allowPre && tagUpper === "PRE") && excludeTagSet.has(tagUpper)) return true;
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.classList?.contains(WRAPPER_CLASS) || el.closest?.(`.${WRAPPER_CLASS}`)) return true;
  const rescuedBySkipIgnore = Boolean(skipIgnoreSelectors?.length && matchesSelectorDirect(el, skipIgnoreSelectors));
  if (
    !allowNotranslate &&
    !rescuedBySkipIgnore &&
    (el.getAttribute?.("translate") === "no" || el.classList?.contains("notranslate"))
  ) {
    return true;
  }
  const closestIgnore =
    allowNotranslate || rescuedBySkipIgnore
      ? `svg, math, ${CONTENTEDITABLE_SELECTOR}`
      : `svg, math, [translate='no'], .notranslate, ${CONTENTEDITABLE_SELECTOR}`;
  if (allowPre && tagUpper === "PRE") {
    if (el.closest?.(closestIgnore)) return true;
  } else {
    const ancestorBlockTags: string[] = [];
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
    if (matchesAnySelector(el, excludeSelectors)) {
      let directExcluded = false;
      let ancestorExcluded = false;
      for (const sel of excludeSelectors) {
        let matchedSelf = false;
        let ancestorHit: Element | null = null;
        try {
          matchedSelf = Boolean(el.matches?.(sel));
          if (matchedSelf) {
            directExcluded = true;
            // Still check strict ancestors even when `el` itself matches `sel` so an unrescued
            // excluded ancestor still prunes its subtree even if `el` matches `includeSelectors`.
            ancestorHit = el.parentElement?.closest?.(sel) || null;
          } else {
            const hit: Element | null = el.closest?.(sel) || null;
            if (hit === el) {
              directExcluded = true;
              ancestorHit = el.parentElement?.closest?.(sel) || null;
            } else {
              ancestorHit = hit;
            }
          }
        } catch {}
        if (ancestorHit && ancestorHit !== el) {
          // Match official 1.36.5_0 hb(): an excluded strict ancestor prunes its entire subtree
          // unless that ancestor itself is matched by `includeSelectors` / `skipIgnoreSelectors`.
          // Broad descendant selectors must NOT rescue children out of excluded ancestors.
          const ancestorRescued =
            (skipIgnoreSelectors?.length && matchesSelectorDirect(ancestorHit, skipIgnoreSelectors)) ||
            (includeSelectors?.length && matchesSelectorDirect(ancestorHit, includeSelectors));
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
  }

  // Pierce Open Shadow DOM host boundary so Light DOM exclusions (.notranslate, [translate="no"],
  // <pre>, [contenteditable], excludeSelectors) protect elements rendered inside ShadowRoots.
  const shadowHost = (el.getRootNode?.() as ShadowRoot | undefined)?.host;
  if (shadowHost && shadowHost.nodeType === 1 && shadowHost !== el) {
    if (rescuedBySkipIgnore) {
      return isExcludedElement(shadowHost, [], [], {
        allowPre,
        excludeSelectorsRegexes: [],
        excludeTagSet,
        allowNotranslate: true,
        includeSelectors,
        skipIgnoreSelectors,
      });
    }
    return isExcludedElement(shadowHost, excludeSelectors, stayOriginalSelectors, {
      allowPre,
      excludeSelectorsRegexes,
      excludeTagSet,
      allowNotranslate,
      includeSelectors,
      skipIgnoreSelectors,
    });
  }
  return false;
}

export function createRuleWalkerContext(
  siteRule: SiteRule | null = null,
  targetLanguage = "zh-CN",
  opts: RuleWalkerContextOptions = {},
): RuleWalkerContext {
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
  const excludeSelectorsRegexes: RegexSpec = isWholePage ? [] : siteRule?.excludeSelectorsRegexes || [];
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
    blockDescendantCache: null,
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
    isExcluded(el: Element, allowPre = false): boolean {
      return isExcludedElement(el, excludeSelectors, stayOriginalSelectors, {
        allowPre,
        excludeSelectorsRegexes,
        excludeTagSet,
        allowNotranslate,
        includeSelectors,
        skipIgnoreSelectors,
      });
    },
    canTranslateElement(el: Element): boolean {
      const htmlEl = el as HTMLElement;
      let text = (htmlEl.innerText ?? el.textContent ?? "").trim();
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

export function collectUniqueSelectorTargets(
  root: Document | Element | ShadowRoot | null | undefined,
  selectors: readonly string[] = [],
  onShadowRoot: ((sr: ShadowRoot) => void) | null = null,
): Element[] {
  const targets: Element[] = [];
  const pushed = new Set<Element>();
  const visitedRoots = new Set<Document | Element | ShadowRoot>();

  const scanRoot = (scope: Document | Element | ShadowRoot | null | undefined): void => {
    if (!scope || visitedRoots.has(scope)) return;
    visitedRoots.add(scope);
    for (const sel of selectors) {
      try {
        if ("nodeType" in scope && scope.nodeType === 1 && (scope as Element).matches?.(sel) && !pushed.has(scope as Element)) {
          pushed.add(scope as Element);
          targets.push(scope as Element);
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
      if ("nodeType" in scope && scope.nodeType === 1 && (scope as Element).shadowRoot && !isOwnExtensionShadowHost(scope as Element)) {
        onShadowRoot?.((scope as Element).shadowRoot!);
        scanRoot((scope as Element).shadowRoot);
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

function querySelectorDeep(root: Document | Element | ShadowRoot | null | undefined, sel: string): Element | null {
  if (!root || !sel) return null;
  try {
    if ("nodeType" in root && root.nodeType === 1 && (root as Element).matches?.(sel)) return root as Element;
    const direct = root.querySelector?.(sel) || root.querySelectorAll?.(sel)?.[0] || null;
    if (direct) return direct;
    if ("nodeType" in root && root.nodeType === 1 && (root as Element).shadowRoot && !isOwnExtensionShadowHost(root as Element)) {
      const ownShadowHit = querySelectorDeep((root as Element).shadowRoot, sel);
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
  selectors: readonly string[] = [],
  { root = typeof document !== "undefined" ? document : null, timeoutMs = 2500, isAborted = null, onCancel = null }: WaitForSelectorsOptions = {},
): Promise<WaitForSelectorsResult> {
  if (!Array.isArray(selectors) || !selectors.length || !root) {
    return Promise.resolve({ matched: true, timedOut: false, aborted: false });
  }
  const allPresent = (): boolean => selectors.every((sel) => querySelectorDeep(root, sel) !== null);
  if (isAborted?.()) {
    return Promise.resolve({ matched: false, timedOut: false, aborted: true });
  }
  if (allPresent()) {
    return Promise.resolve({ matched: true, timedOut: false, aborted: false });
  }
  if (typeof MutationObserver !== "function") {
    return Promise.resolve({ matched: false, timedOut: false, aborted: false });
  }

  const target = (root as Document).body || (root as Document).documentElement || root;
  if (!target || (target.nodeType !== 1 && target.nodeType !== 9 && target.nodeType !== 11)) {
    return Promise.resolve({ matched: false, timedOut: false, aborted: false });
  }

  const boundedMs = Math.min(Math.max(50, Number(timeoutMs) || 2500), 6000);
  return new Promise<WaitForSelectorsResult>((resolve) => {
    let settled = false;
    let obs: MutationObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let checkTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (result: WaitForSelectorsResult): void => {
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
      const observer = obs;
      observer.observe(target as Node, { childList: true, subtree: true });
      const observeOpenShadowRoots = (rootNode: ParentNode, budget: { remaining: number }): void => {
        if (budget.remaining <= 0) return;
        const els = typeof (rootNode as Element).querySelectorAll === "function" ? (rootNode as Element).querySelectorAll("*") : [];
        for (const node of els) {
          if (budget.remaining <= 0) break;
          budget.remaining -= 1;
          const sr = (node as Element).shadowRoot;
          if (sr && !isOwnExtensionShadowHost(node as Element)) {
            try {
              observer.observe(sr, { childList: true, subtree: true });
              observeOpenShadowRoots(sr, budget);
            } catch {}
          }
        }
      };
      observeOpenShadowRoots(target, { remaining: 500 });
    } catch {
      finish({ matched: false, timedOut: false, aborted: false });
      return;
    }

    timer = setTimeout(() => {
      finish({ matched: allPresent(), timedOut: !allPresent(), aborted: false });
    }, boundedMs);
  });
}
