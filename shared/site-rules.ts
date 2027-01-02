/**
 * Full Site Rules Engine (Service Worker & Node Tests).
 * Wraps `shared/site-rules-core.js` with the 630+ generated rules from `builtin-rules-generated.js`
 * and exposes `getGeneratedRulesForUrl(url)` so Content Scripts never parse the 230KB corpus.
 */

import { EXTRACTED_GENERAL_DEFAULTS, GENERATED_SITE_RULES } from "./builtin-rules-generated.ts";
import {
  CURATED_HAND_TUNED_RULES,
  GENERAL_RULE as CORE_GENERAL_RULE,
  computePatternSpecificity,
  computeRuleMatchDetail,
  globToRegExp,
  isDangerousRuleCss,
  isSafeRuleAttribute,
  matchUrlPattern,
  matchesRuleEntry,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRuleWithGenerated,
  resolveMergedSiteRuleWithGeneratedAndTrace,
  sanitizeRuleCssList,
  validateSiteRules,
  type ResolveSiteRuleOptions,
} from "./site-rules-core.ts";
import type { MergedSiteRuleResult, SiteRule } from "./types.ts";

export {
  CURATED_HAND_TUNED_RULES,
  computePatternSpecificity,
  computeRuleMatchDetail,
  globToRegExp,
  isDangerousRuleCss,
  isSafeRuleAttribute,
  matchUrlPattern,
  matchesRuleEntry,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRuleWithGenerated,
  resolveMergedSiteRuleWithGeneratedAndTrace,
  sanitizeRuleCssList,
  validateSiteRules,
};

const extractedDefaults = EXTRACTED_GENERAL_DEFAULTS as SiteRule | undefined;
const SAFE_EXTRACTED_DEFAULTS: SiteRule | undefined = extractedDefaults?.mutationExcludeSelectors
  ? {
      ...extractedDefaults,
      additionalMutationExcludeSelectors: [
        ...(extractedDefaults.additionalMutationExcludeSelectors || []),
        ...extractedDefaults.mutationExcludeSelectors,
      ],
      mutationExcludeSelectors: undefined,
    }
  : extractedDefaults;

export const GENERAL_RULE: SiteRule = mergeSiteRules(CORE_GENERAL_RULE, SAFE_EXTRACTED_DEFAULTS);

const GENERATED_RULES_TYPED = GENERATED_SITE_RULES as readonly SiteRule[];

export const BUILTIN_SITE_RULES: SiteRule[] = [
  ...(CURATED_HAND_TUNED_RULES as readonly SiteRule[]),
  ...GENERATED_RULES_TYPED,
];

interface IndexedRuleEntry {
  idx: number;
  rule: SiteRule;
}

let indexInitialized = false;
const HOST_INDEX = new Map<string, IndexedRuleEntry[]>();
const WILDCARD_RULES: IndexedRuleEntry[] = [];
const SELECTOR_ONLY_RULES: SiteRule[] = [];

function extractPatternIndexHost(raw: unknown): string | null {
  const lp = String(raw || "").trim().toLowerCase();
  if (!lp) return null;
  if (lp === "*" || lp === "*://*/*" || lp === "<all_urls>") return "*";

  let auth = "";
  const schemeEnd = lp.indexOf("://");
  if (schemeEnd >= 0) {
    const rest = lp.slice(schemeEnd + 3);
    const suffixStart = rest.search(/[/?#]/);
    auth = suffixStart < 0 ? rest : rest.slice(0, suffixStart);
  } else {
    const cleanBare = lp.replace(/\/+$/, "");
    if (!cleanBare) return null;
    const slashIdx = cleanBare.indexOf("/");
    auth = slashIdx < 0 ? cleanBare : cleanBare.slice(0, slashIdx);
  }

  if (auth.startsWith("*.")) auth = auth.slice(2);
  if (!auth || auth.includes("*")) return "*";

  // Strip numeric :port (supporting IPv6 [::1]:3000); treat non-port scheme prefixes (e.g. about:blank) as wildcard
  if (auth.startsWith("[")) {
    const closeIdx = auth.indexOf("]");
    if (closeIdx > 0) {
      const rest = auth.slice(closeIdx + 1);
      if (!rest || /^:\d+$/.test(rest)) {
        auth = auth.slice(0, closeIdx + 1);
      } else {
        return "*";
      }
    }
  } else if (auth.includes(":")) {
    const colonIdx = auth.lastIndexOf(":");
    const maybePort = auth.slice(colonIdx + 1);
    if (/^\d+$/.test(maybePort)) {
      auth = auth.slice(0, colonIdx);
    } else {
      return "*";
    }
  }

  return auth && !auth.includes("*") ? auth : "*";
}

function addHostBucket(key: string, entry: IndexedRuleEntry): void {
  let list = HOST_INDEX.get(key);
  if (!list) {
    list = [];
    HOST_INDEX.set(key, list);
  }
  if (!list.includes(entry)) list.push(entry);
}

function ensureRuleIndex(): void {
  if (indexInitialized) return;
  indexInitialized = true;
  GENERATED_RULES_TYPED.forEach((rule, idx) => {
    const hasMatches = Array.isArray(rule.matches) && rule.matches.length > 0;
    if (!hasMatches) {
      if (Array.isArray(rule.selectorMatches) && rule.selectorMatches.length > 0) {
        SELECTOR_ONLY_RULES.push(rule);
      }
      return;
    }
    const entry: IndexedRuleEntry = { idx, rule };
    let addedToWildcard = false;
    for (const raw of rule.matches || []) {
      const hostKey = extractPatternIndexHost(raw);
      if (!hostKey) continue;
      if (hostKey === "*") {
        if (!addedToWildcard) {
          WILDCARD_RULES.push(entry);
          addedToWildcard = true;
        }
      } else {
        addHostBucket(hostKey, entry);
      }
    }
  });
}

/**
 * Extract only the tiny subset of generated rules relevant to `url` (URL matches + selector-only probes)
 * for lightweight SW -> Content Script delivery, using an O(1) host suffix index.
 */
export function getGeneratedRulesForUrl(url: string): SiteRule[] {
  ensureRuleIndex();
  if (!url) return [...SELECTOR_ONLY_RULES];

  let host = "";
  let parseFailed = false;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    parseFailed = true;
  }

  if (parseFailed) {
    const matched = GENERATED_RULES_TYPED.filter((r) => {
      if (!Array.isArray(r.matches) || r.matches.length === 0) return false;
      if (!matchUrlPattern(url, r.matches)) return false;
      if (r.excludeMatches?.length && matchUrlPattern(url, r.excludeMatches)) return false;
      return true;
    });
    return [...matched, ...SELECTOR_ONLY_RULES];
  }

  const candidateMap = new Map<number, SiteRule>();
  const collectBucket = (list: readonly IndexedRuleEntry[] | undefined): void => {
    if (!list) return;
    for (const entry of list) {
      if (!candidateMap.has(entry.idx)) candidateMap.set(entry.idx, entry.rule);
    }
  };

  if (host) {
    let cursor = host;
    while (cursor) {
      collectBucket(HOST_INDEX.get(cursor));
      const dot = cursor.indexOf(".");
      if (dot < 0) break;
      cursor = cursor.slice(dot + 1);
    }
  }
  collectBucket(WILDCARD_RULES);

  const matchedEntries: IndexedRuleEntry[] = [];
  for (const [idx, r] of candidateMap.entries()) {
    if (!matchUrlPattern(url, r.matches)) continue;
    if (r.excludeMatches?.length && matchUrlPattern(url, r.excludeMatches)) continue;
    matchedEntries.push({ idx, rule: r });
  }
  matchedEntries.sort((a, b) => a.idx - b.idx);

  return [...matchedEntries.map((e) => e.rule), ...SELECTOR_ONLY_RULES];
}

export function getBuiltinRulesSummary(): { total: number; previewIds: string[] } {
  return {
    total: BUILTIN_SITE_RULES.length,
    previewIds: BUILTIN_SITE_RULES.slice(0, 24).map((r) => r.id).filter((id): id is string => Boolean(id)),
  };
}

export function resolveMergedSiteRule(url: string, opts: ResolveSiteRuleOptions = {}): SiteRule {
  return resolveMergedSiteRuleWithGenerated(url, getGeneratedRulesForUrl(url), opts) || GENERAL_RULE;
}

export function resolveMergedSiteRuleWithTrace(url: string, opts: ResolveSiteRuleOptions = {}): MergedSiteRuleResult {
  return resolveMergedSiteRuleWithGeneratedAndTrace(url, getGeneratedRulesForUrl(url), opts);
}

export function findSiteRule(
  url: string,
  customRules: readonly SiteRule[] = [],
  remoteRules: readonly SiteRule[] = [],
  doc: { querySelector?: (sel: string) => unknown } | null = null,
): SiteRule | null {
  return resolveMergedSiteRuleWithGenerated(url, getGeneratedRulesForUrl(url), {
    customRules,
    remoteRules,
    doc,
    includeGeneral: false,
  });
}
