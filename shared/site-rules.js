/**
 * Full Site Rules Engine (Service Worker & Node Tests).
 * Wraps `shared/site-rules-core.js` with the 630+ generated rules from `builtin-rules-generated.js`
 * and exposes `getGeneratedRulesForUrl(url)` so Content Scripts never parse the 230KB corpus.
 */

import { EXTRACTED_GENERAL_DEFAULTS, GENERATED_SITE_RULES } from "./builtin-rules-generated.js";
import {
  CURATED_HAND_TUNED_RULES,
  GENERAL_RULE as CORE_GENERAL_RULE,
  globToRegExp,
  isSafeRuleAttribute,
  matchUrlPattern,
  matchesRuleEntry,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRuleWithGenerated,
  validateSiteRules,
} from "./site-rules-core.js";

export {
  CURATED_HAND_TUNED_RULES,
  globToRegExp,
  isSafeRuleAttribute,
  matchUrlPattern,
  matchesRuleEntry,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRuleWithGenerated,
  validateSiteRules,
};

// Preserve CORE_GENERAL_RULE's own mutationExcludeSelectors by appending extracted defaults
const SAFE_EXTRACTED_DEFAULTS = EXTRACTED_GENERAL_DEFAULTS?.mutationExcludeSelectors
  ? {
      ...EXTRACTED_GENERAL_DEFAULTS,
      additionalMutationExcludeSelectors: [
        ...(EXTRACTED_GENERAL_DEFAULTS.additionalMutationExcludeSelectors || []),
        ...EXTRACTED_GENERAL_DEFAULTS.mutationExcludeSelectors,
      ],
      mutationExcludeSelectors: undefined,
    }
  : EXTRACTED_GENERAL_DEFAULTS;

export const GENERAL_RULE = mergeSiteRules(CORE_GENERAL_RULE, SAFE_EXTRACTED_DEFAULTS);

export const BUILTIN_SITE_RULES = [
  ...CURATED_HAND_TUNED_RULES,
  ...GENERATED_SITE_RULES,
];

const SELECTOR_ONLY_GENERATED_RULES = Object.freeze(
  GENERATED_SITE_RULES.filter(
    (r) => (!Array.isArray(r.matches) || r.matches.length === 0) && Array.isArray(r.selectorMatches) && r.selectorMatches.length > 0,
  ),
);

/**
 * Extract only the tiny subset of generated rules relevant to `url` (URL matches + selector-only probes)
 * for lightweight SW -> Content Script delivery.
 */
export function getGeneratedRulesForUrl(url) {
  if (!url) return [...SELECTOR_ONLY_GENERATED_RULES];
  const matched = GENERATED_SITE_RULES.filter((r) => {
    if (!Array.isArray(r.matches) || r.matches.length === 0) return false;
    if (!matchUrlPattern(url, r.matches)) return false;
    if (r.excludeMatches?.length && matchUrlPattern(url, r.excludeMatches)) return false;
    return true;
  });
  return [...matched, ...SELECTOR_ONLY_GENERATED_RULES];
}

export function getBuiltinRulesSummary() {
  return {
    total: BUILTIN_SITE_RULES.length,
    previewIds: BUILTIN_SITE_RULES.slice(0, 24).map((r) => r.id).filter(Boolean),
  };
}

export function resolveMergedSiteRule(url, opts = {}) {
  return resolveMergedSiteRuleWithGenerated(url, GENERATED_SITE_RULES, opts);
}

export function findSiteRule(url, customRules = [], remoteRules = [], doc = null) {
  return resolveMergedSiteRuleWithGenerated(url, GENERATED_SITE_RULES, {
    customRules,
    remoteRules,
    doc,
    includeGeneral: false,
  });
}
