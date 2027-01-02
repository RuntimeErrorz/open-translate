/**
 * Visual Rule Inspector & Durable CSS Selector Generator.
 * Powers the zero-code Rule Picker UI across both Light DOM and Open Shadow DOMs.
 */

import type { LanguagePairSpec } from "../shared/lang.ts";
import type {
  OpenTranslateConfig,
  SiteRule,
  SiteRuleLayer,
  SiteRuleMatchTrace,
  SiteRuleTrace,
  TranslationArea,
} from "../shared/types.ts";
import {
  MAIN_AREA_CHROME_SELECTOR,
  TRANSLATED_ATTR,
  WALKED_ATTR,
  WRAPPER_CLASS,
  isElementVisible,
  isForeignNamespaceNode,
  isOwnExtensionShadowHost,
  upperTagOf,
} from "./dom-style-cache.ts";
import {
  CONTENTEDITABLE_SELECTOR,
  createRuleWalkerContext,
  findMatchingSelectorDetail,
  findMatchingSelectorRegexDetail,
  isPreLikeElement,
  matchesSelectorDirect,
} from "./dom-rules-filter.ts";
import { shouldDescendIntoChildren } from "./inline-run-splitter.ts";
import {
  isAlreadyTargetLanguage,
  isTranslatableText,
  shouldSkipRepetitiveWidget,
} from "./text-filters.ts";

export type QueryScope = Document | Element | ShadowRoot;

export interface DiagnoseElementConfig extends Partial<OpenTranslateConfig> {
  translationLanguagePairs?: readonly LanguagePairSpec[];
}

export interface DiagnoseElementOptions {
  translationArea?: TranslationArea | string;
  root?: QueryScope | null;
  trace?: SiteRuleTrace | null;
}

export interface MatchedRuleSource {
  ruleId: string;
  layer: SiteRuleLayer;
  field: string;
}

export interface ElementDiagnosisResult {
  eligible: boolean;
  alreadyTranslated: boolean;
  status: string;
  reason: string;
  matchedSelector: string | null;
  matchedRuleSource: MatchedRuleSource | null;
  activeRuleChain: SiteRuleMatchTrace[];
  siteRuleId: string;
  effectiveArea: TranslationArea | string;
  suggestedSelector: string;
  matchCount: number;
  tagName: string;
  sampleText: string;
}

export interface RuleDiffSimulationOptions {
  translationArea?: TranslationArea | string;
  maxElements?: number;
}

export interface RuleDiffSimulationResult {
  newlyTranslated: Element[];
  newlyExcluded: Element[];
  unchangedCount: number;
  scannedCount: number;
  truncated: boolean;
}

function escapeCssToken(str: unknown): string {
  const s = String(str || "");
  if (typeof globalThis.CSS?.escape === "function") {
    try {
      return globalThis.CSS.escape(s);
    } catch {}
  }
  return s.replace(/([^\w-])/g, "\\$1");
}

function isVolatileCssToken(token: string): boolean {
  if (!token || token.length > 48) return true;
  if (/^(?:bf-|css-[a-z0-9]{4,}|sc-[a-z0-9]{4,}|jsx-\d+|ember\d+|:r\d+:|\d)/i.test(token)) return true;
  if (/[[\]:/()!@#%^&*+=]/.test(token)) return true;
  if (/[0-9a-f]{6,}/i.test(token) && !/^[a-z]+(?:-[a-z]+)*$/i.test(token)) return true;
  return false;
}

function resolveQueryRoot(el: Element | null | undefined, explicitRoot: QueryScope | null = null): QueryScope | null {
  if (explicitRoot && typeof explicitRoot.querySelectorAll === "function") {
    return explicitRoot;
  }
  const rn = el?.getRootNode?.() as QueryScope | undefined;
  if (rn && typeof rn.querySelectorAll === "function") {
    return rn;
  }
  return el?.ownerDocument || (typeof document !== "undefined" ? document : null);
}

function countSelectorMatches(queryRoot: QueryScope | null, sel: string): number {
  if (!queryRoot || !sel) return 0;
  try {
    return queryRoot.querySelectorAll(sel).length;
  } catch {
    return 0;
  }
}

function describeSingleElementSegment(el: Element): string {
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
export function generateRuleSelector(el: Element | null | undefined): string {
  if (!el || el.nodeType !== 1) return "";
  const queryRoot = resolveQueryRoot(el);
  const direct = describeSingleElementSegment(el);
  if (direct.startsWith("[data-") || direct.startsWith("#")) {
    return direct;
  }
  if (direct.includes(".") || direct.includes("[role=")) {
    if (!queryRoot || countSelectorMatches(queryRoot, direct) <= 80) {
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
    if (
      seg.startsWith("#") ||
      seg.startsWith("[data-") ||
      seg.includes(".") ||
      ["MAIN", "ARTICLE", "ASIDE", "NAV", "HEADER", "FOOTER"].includes(pTag)
    ) {
      break;
    }
    cur = cur.parentElement;
  }
  const candidate = parts.join(" > ");
  if (queryRoot && countSelectorMatches(queryRoot, candidate) > 0) return candidate;
  return direct;
}

function lookupRuleSource(
  trace: SiteRuleTrace | null | undefined,
  fields: string[],
  selector?: string | null,
): MatchedRuleSource | null {
  if (!trace) return null;
  if (selector) {
    for (const field of fields) {
      const owner = trace.selectorOwners?.[field]?.[selector];
      if (owner) {
        return { ruleId: owner.ruleId, layer: owner.layer, field };
      }
    }
  }
  for (const field of fields) {
    const list = trace.fieldContributions?.[field];
    const contrib = Array.isArray(list) && list.length ? list[list.length - 1] : null;
    if (contrib) {
      return { ruleId: contrib.ruleId, layer: contrib.layer, field };
    }
  }
  return null;
}

/**
 * Explains exactly why an element will or will not be translated under the active SiteRule & config.
 * Powers the zero-code visual Rule Inspector & Studio v2.
 */
export function diagnoseElement(
  el: Element | null | undefined,
  siteRule: SiteRule | null = null,
  config: DiagnoseElementConfig = {},
  { translationArea = "all", root = null, trace = null }: DiagnoseElementOptions = {},
): ElementDiagnosisResult {
  const siteRuleId = siteRule?.id || "general";
  const activeRuleChain = trace?.matchedRules ? [...trace.matchedRules] : [];
  if (!el || el.nodeType !== 1) {
    return {
      eligible: false,
      alreadyTranslated: false,
      status: "invalid",
      reason: "非有效 DOM 元素",
      matchedSelector: null,
      matchedRuleSource: null,
      activeRuleChain,
      siteRuleId,
      effectiveArea: translationArea,
      suggestedSelector: "",
      matchCount: 0,
      tagName: "",
      sampleText: "",
    };
  }

  const queryRoot = resolveQueryRoot(el, root);
  const tagUpper = upperTagOf(el);
  const tagName = tagUpper.toLowerCase();
  const suggestedSelector = generateRuleSelector(el);
  const matchCount = countSelectorMatches(queryRoot, suggestedSelector);
  const htmlEl = el as HTMLElement;
  const rawText = (htmlEl.innerText ?? el.textContent ?? "").trim();
  const sampleText = rawText.replace(/\s+/g, " ").slice(0, 120);
  const alreadyTranslated = Boolean(
    el.hasAttribute?.(TRANSLATED_ATTR) ||
      el.hasAttribute?.(WALKED_ATTR) ||
      el.classList?.contains(WRAPPER_CLASS),
  );

  const makeResult = (
    eligible: boolean,
    status: string,
    reason: string,
    matchedSelector: string | null = null,
    matchedRuleSource: MatchedRuleSource | null = null,
  ): ElementDiagnosisResult => ({
    eligible,
    alreadyTranslated,
    status,
    reason,
    matchedSelector,
    matchedRuleSource,
    activeRuleChain,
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
  if (el.closest?.("svg, math")) {
    return makeResult(false, "excluded_tag", "位于 SVG / MathML 容器内", "svg, math");
  }
  if (!(isPreLike && tagUpper === "PRE") && ctx.excludeTagSet.has(tagUpper)) {
    return makeResult(
      false,
      "excluded_tag",
      `标签 <${tagName}> 默认排除翻译`,
      tagName,
      lookupRuleSource(trace, ["excludeTags", "stayOriginalTags"], tagName),
    );
  }
  if (htmlEl.isContentEditable || el.closest?.(CONTENTEDITABLE_SELECTOR)) {
    return makeResult(false, "excluded_editable", "处于可编辑输入区域 (contenteditable)", CONTENTEDITABLE_SELECTOR);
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
    const codeAncestorTags: string[] = [];
    if (ctx.excludeTagSet.has("PRE")) codeAncestorTags.push("pre");
    if (ctx.excludeTagSet.has("CODE")) codeAncestorTags.push("code");
    if (codeAncestorTags.length && el.closest?.(codeAncestorTags.join(", "))) {
      return makeResult(false, "excluded_tag", "位于代码块 (<pre>/<code>) 内", codeAncestorTags.join(", "));
    }
  }

  if (!rescuedBySkipIgnore) {
    const stayHit = findMatchingSelectorDetail(el, ctx.stayOriginalSelectors);
    if (stayHit) {
      return makeResult(
        false,
        "stay_original",
        `命中保持原文选择器: ${stayHit.selector}`,
        stayHit.selector,
        lookupRuleSource(trace, ["stayOriginalSelectors"], stayHit.selector),
      );
    }
    const regexMatchDetail = findMatchingSelectorRegexDetail(el, ctx.excludeSelectorsRegexes);
    if (regexMatchDetail !== null) {
      return makeResult(
        false,
        "excluded_by_rule",
        "命中站点排除正则 (excludeSelectorsRegexes)",
        regexMatchDetail,
        lookupRuleSource(trace, ["excludeSelectorsRegexes"], regexMatchDetail),
      );
    }
  }

  if (ctx.excludeSelectors?.length) {
    const excludeFields = translationArea !== "main" ? ["coreExcludeSelectors", "excludeSelectors"] : ["excludeSelectors"];
    for (const sel of ctx.excludeSelectors) {
      let direct = false;
      let ancestorHit: Element | null = null;
      try {
        if (el.matches?.(sel)) {
          direct = true;
          ancestorHit = el.parentElement?.closest?.(sel) || null;
        } else {
          const hit: Element | null = el.closest?.(sel) || null;
          if (hit === el) {
            direct = true;
            ancestorHit = el.parentElement?.closest?.(sel) || null;
          } else {
            ancestorHit = hit;
          }
        }
      } catch {}
      if (ancestorHit && ancestorHit !== el) {
        const ancestorRescued =
          (ctx.skipIgnoreSelectors?.length && matchesSelectorDirect(ancestorHit, ctx.skipIgnoreSelectors)) ||
          (ctx.includeSelectors?.length && matchesSelectorDirect(ancestorHit, ctx.includeSelectors));
        if (!ancestorRescued && !rescuedBySkipIgnore) {
          return makeResult(
            false,
            "excluded_by_rule",
            `祖先节点命中排除规则: ${sel}`,
            sel,
            lookupRuleSource(trace, excludeFields, sel),
          );
        }
      }
      if (direct) {
        const selfRescued =
          rescuedBySkipIgnore || (ctx.includeSelectors?.length && matchesSelectorDirect(el, ctx.includeSelectors));
        if (!selfRescued) {
          return makeResult(
            false,
            "excluded_by_rule",
            `命中排除规则选择器: ${sel}`,
            sel,
            lookupRuleSource(trace, excludeFields, sel),
          );
        }
      }
    }
  }

  if (!isElementVisible(el, { checkAncestors: true })) {
    return makeResult(false, "invisible", "元素当前不可见（display:none / hidden / 零尺寸）");
  }

  if (translationArea === "main" && el.closest?.(MAIN_AREA_CHROME_SELECTOR)) {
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
    return makeResult(
      false,
      "non_translatable_text",
      "文本过短、纯数字/符号或命中忽略正则",
      null,
      lookupRuleSource(trace, ["noTranslateRegexp", "excludeRegexps", "minTextCount", "minWordCount"]),
    );
  }

  if (!ctx.skipTargetLangCheck && isAlreadyTargetLanguage(rawText, targetLanguage, ctx.configuredPairs)) {
    return makeResult(false, "already_target_lang", `文本已被识别为目标语言 (${targetLanguage})`);
  }

  let positiveSource: MatchedRuleSource | null = null;
  let positiveSel: string | null = null;
  if (rescuedBySkipIgnore) {
    const skipHit = findMatchingSelectorDetail(el, ctx.skipIgnoreSelectors);
    if (skipHit) {
      positiveSel = skipHit.selector;
      positiveSource = lookupRuleSource(trace, ["skipIgnoreSelectors"], skipHit.selector);
    }
  }
  if (!positiveSource && ctx.includeSelectors?.length) {
    const incHit = findMatchingSelectorDetail(el, ctx.includeSelectors);
    if (incHit) {
      positiveSel = incHit.selector;
      positiveSource = lookupRuleSource(trace, ["selectors"], incHit.selector);
    }
  }
  if (!positiveSource && ctx.atomicBlockSelectors?.length) {
    const atomicHit = findMatchingSelectorDetail(el, ctx.atomicBlockSelectors);
    if (atomicHit) {
      positiveSel = atomicHit.selector;
      positiveSource = lookupRuleSource(trace, ["atomicBlockSelectors"], atomicHit.selector);
    }
  }

  return makeResult(
    true,
    "eligible",
    alreadyTranslated ? "已翻译（符合当前规则，可按需排除或调整）" : "可翻译（将被引擎纳入翻译队列）",
    positiveSel,
    positiveSource,
  );
}

const DIFF_SKIP_TAGS = new Set([
  "HTML",
  "HEAD",
  "BODY",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "META",
  "LINK",
  "TITLE",
  "SVG",
  "PATH",
  "MATH",
  "BR",
  "HR",
  "IMG",
  "VIDEO",
  "AUDIO",
  "CANVAS",
  "IFRAME",
]);

/**
 * Pure, bounded Dry-Run rule impact simulation for Rule Studio v2.
 * Compares element eligibility under `currentRule` vs `candidateRule` without modifying storage or DOM.
 */
export function simulateRuleDiff(
  root: QueryScope | null | undefined,
  currentRule: SiteRule | null,
  candidateRule: SiteRule | null,
  config: DiagnoseElementConfig = {},
  { translationArea = "all", maxElements = 400 }: RuleDiffSimulationOptions = {},
): RuleDiffSimulationResult {
  const newlyTranslated: Element[] = [];
  const newlyExcluded: Element[] = [];
  let unchangedCount = 0;
  let scannedCount = 0;
  let truncated = false;
  if (!root || typeof root.querySelectorAll !== "function") {
    return { newlyTranslated, newlyExcluded, unchangedCount, scannedCount, truncated };
  }

  const limit = Math.max(20, Math.min(2000, Number(maxElements) || 400));
  const queryBase: QueryScope =
    "body" in root && root.body ? (root.body as Element) : root;
  const all = queryBase.querySelectorAll("*");

  for (let i = 0; i < all.length; i++) {
    if (scannedCount >= limit) {
      truncated = true;
      break;
    }
    const el = all[i];
    if (!el || el.nodeType !== 1) continue;
    const tag = upperTagOf(el);
    if (DIFF_SKIP_TAGS.has(tag)) continue;
    if (isOwnExtensionShadowHost(el) || el.classList?.contains(WRAPPER_CLASS) || el.closest?.(`.${WRAPPER_CLASS}`)) {
      continue;
    }
    const txt = ((el as HTMLElement).innerText ?? el.textContent ?? "").trim();
    if (!txt) continue;

    scannedCount += 1;
    const before = diagnoseElement(el, currentRule, config, { translationArea, root });
    const after = diagnoseElement(el, candidateRule, config, { translationArea, root });
    if (!before.eligible && after.eligible) {
      newlyTranslated.push(el);
    } else if (before.eligible && !after.eligible) {
      newlyExcluded.push(el);
    } else {
      unchangedCount += 1;
    }
  }

  return { newlyTranslated, newlyExcluded, unchangedCount, scannedCount, truncated };
}
