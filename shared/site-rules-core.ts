/**
 * Core Lightweight Site Rules Engine (zero 230KB generated corpus dependency).
 * Imported by Content Scripts, Popup, and SidePanel; the 630+ generated rules stay in the
 * Service Worker (`shared/site-rules.js`) and are delivered per-URL via `getFrameBootstrap`.
 */

import { CURATED_HAND_TUNED_RULES, GENERAL_DEFAULTS_OVERLAY } from "./curated-rules.ts";
import type {
  MergedSiteRuleResult,
  OpenTranslateConfig,
  SiteRule,
  SiteRuleFieldContribution,
  SiteRuleLayer,
  SiteRuleMatchTrace,
  SiteRuleTrace,
  TranslationArea,
  ValidationResult,
} from "./types.ts";

export { CURATED_HAND_TUNED_RULES, GENERAL_DEFAULTS_OVERLAY };

interface QueryDocLike {
  querySelector?: (sel: string) => unknown;
}

export interface ResolveSiteRuleOptions {
  customRules?: readonly SiteRule[];
  remoteRules?: readonly SiteRule[];
  generatedRules?: readonly SiteRule[];
  doc?: QueryDocLike | null;
  baseOverrides?: SiteRule;
  includeGeneral?: boolean;
}

const UNSAFE_RULE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const ADDITIONAL_FIELD_MAP: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null), {
    additionalExcludeSelectors: "excludeSelectors",
    additionalStayOriginalSelectors: "stayOriginalSelectors",
    additionalAtomicBlockSelectors: "atomicBlockSelectors",
    additionalExtraInlineSelectors: "extraInlineSelectors",
    additionalExtraBlockSelectors: "extraBlockSelectors",
    additionalInlineSelectors: "extraInlineSelectors",
    additionalShadowRootSelectors: "shadowRootSelectors",
    additionalMutationExcludeSelectors: "mutationExcludeSelectors",
    additionalMouseHoverExcludeSelectors: "mouseHoverExcludeSelectors",
    additionalLikePreSelectors: "likePreSelectors",
    additionalIgnoreRichSelectors: "ignoreRichSelectors",
    additionalExcludeSelectorsRegexes: "excludeSelectorsRegexes",
    additionalInjectedCss: "injectedCss",
    additionalGlobalStyles: "globalStyles",
    additionalInitialGlobalAttributes: "initialGlobalAttributes",
    additionalGlossaries: "glossaries",
    additionalSelectors: "selectors",
  }),
);

const REMOVE_FIELD_MAP: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null), {
    removeSelectors: "selectors",
    removeExcludeSelectors: "excludeSelectors",
    removeStayOriginalSelectors: "stayOriginalSelectors",
    removeAtomicBlockSelectors: "atomicBlockSelectors",
    removeExtraBlockSelectors: "extraBlockSelectors",
    removeExcludeTags: "excludeTags",
    removeStayOriginalTags: "stayOriginalTags",
    removeInjectedCss: "injectedCss",
  }),
);

const DEFAULT_EXCLUDE_TAGS = [
  "TITLE", "LINK", "SCRIPT", "STYLE", "TEXTAREA", "SVG", "G", "NOSCRIPT",
  "BASE", "PRE", "KBD", "WBR", "RT", "RP", "META", "MATH", "CODE", "SAMP",
];

const DEFAULT_STAY_ORIGINAL_TAGS = [
  "CODE", "TT", "IMG", "SUP", "SUB", "SAMP",
  "math", "semantics", "mrow", "mo", "mfrac", "msup", "mi", "mn", "msqrt", "d-math",
];

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

const NESTED_ATTR_MAP_FIELDS = new Set([
  "initialGlobalAttributes",
  "globalAttributes",
]);

function cloneSafePlainObject(
  obj: Record<string, unknown>,
  deepOneLevel = false,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (UNSAFE_RULE_KEYS.has(k) || v === undefined) continue;
    out[k] = deepOneLevel && isPlainObject(v) ? cloneSafePlainObject(v, false) : v;
  }
  return out;
}

function mergeSafePlainObjects(
  baseObj: Record<string, unknown>,
  nextObj: Record<string, unknown>,
  deepOneLevel = false,
): Record<string, unknown> {
  const out = cloneSafePlainObject(baseObj, deepOneLevel);
  for (const [k, v] of Object.entries(nextObj)) {
    if (UNSAFE_RULE_KEYS.has(k) || v === undefined) continue;
    if (deepOneLevel && isPlainObject(out[k]) && isPlainObject(v)) {
      out[k] = mergeSafePlainObjects(out[k] as Record<string, unknown>, v, false);
    } else if (deepOneLevel && isPlainObject(v)) {
      out[k] = cloneSafePlainObject(v, false);
    } else {
      out[k] = v;
    }
  }
  return out;
}

const PROTECTED_BASELINE_ARRAY_FIELDS = new Set([
  "excludeSelectors",
  "mutationExcludeSelectors",
  "injectedCss",
  "excludeTags",
]);

function unionUniqueItems(baseItems: unknown, nextItems: unknown): unknown[] {
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const list of [baseItems, nextItems]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const sig = typeof item === "string" ? item : JSON.stringify(item);
      if (!seen.has(sig)) {
        seen.add(sig);
        out.push(item);
      }
    }
  }
  return out;
}

export function mergeSiteRules(base: SiteRule | null | undefined, ...overrides: Array<SiteRule | null | undefined>): SiteRule {
  const result: SiteRule = {};
  const coreExcludeSet = new Set<string>();
  let coreExcludeList: string[] = [];
  const generalBaselines = new Map<string, unknown[]>();
  const addCoreExclude = (items: unknown): void => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const sig = typeof item === "string" ? item : JSON.stringify(item);
      if (!coreExcludeSet.has(sig)) {
        coreExcludeSet.add(sig);
        coreExcludeList.push(String(item));
      }
    }
  };
  const removeCoreExclude = (items: unknown): void => {
    if (!Array.isArray(items) || !items.length) return;
    const rem = new Set(items.map((item) => (typeof item === "string" ? item : JSON.stringify(item))));
    coreExcludeList = coreExcludeList.filter((item) => {
      const sig = typeof item === "string" ? item : JSON.stringify(item);
      if (rem.has(sig)) {
        coreExcludeSet.delete(sig);
        return false;
      }
      return true;
    });
  };

  for (const rule of [base, ...overrides]) {
    if (!rule || typeof rule !== "object") continue;

    if (rule.id === "general") {
      if (Array.isArray(rule.excludeSelectors)) {
        addCoreExclude(rule.excludeSelectors);
      }
      for (const field of PROTECTED_BASELINE_ARRAY_FIELDS) {
        const val = rule[field];
        if (Array.isArray(val) && val.length) {
          generalBaselines.set(field, [...val]);
        }
      }
    }
    if (Array.isArray(rule.coreExcludeSelectors)) {
      addCoreExclude(rule.coreExcludeSelectors);
    }

    for (const [key, value] of Object.entries(rule)) {
      if (
        value === undefined ||
        UNSAFE_RULE_KEYS.has(key) ||
        key === "coreExcludeSelectors" ||
        Object.prototype.hasOwnProperty.call(ADDITIONAL_FIELD_MAP, key) ||
        Object.prototype.hasOwnProperty.call(REMOVE_FIELD_MAP, key) ||
        key === "additionalMainFrameSelector"
      ) {
        continue;
      }
      const existing = result[key];
      const deepAttr = NESTED_ATTR_MAP_FIELDS.has(key);
      if (isPlainObject(existing) && isPlainObject(value)) {
        result[key] = mergeSafePlainObjects(existing, value, deepAttr);
      } else if (Array.isArray(value)) {
        if (rule.id !== "general" && generalBaselines.has(key)) {
          result[key] = unionUniqueItems(generalBaselines.get(key), value);
        } else {
          result[key] = [...value];
        }
      } else if (isPlainObject(value)) {
        result[key] = cloneSafePlainObject(value, deepAttr);
      } else {
        result[key] = value;
      }
    }

    if (Array.isArray(rule.additionalMainFrameSelector) && rule.additionalMainFrameSelector.length) {
      const addStr = rule.additionalMainFrameSelector.join(", ");
      result.mainFrameSelector = result.mainFrameSelector ? `${result.mainFrameSelector}, ${addStr}` : addStr;
    }

    for (const [key, value] of Object.entries(rule)) {
      if (!Object.prototype.hasOwnProperty.call(ADDITIONAL_FIELD_MAP, key)) continue;
      const target = ADDITIONAL_FIELD_MAP[key];
      if (!target) continue;
      if (isPlainObject(value)) {
        const deepAttr = NESTED_ATTR_MAP_FIELDS.has(target);
        result[target] = mergeSafePlainObjects(
          isPlainObject(result[target]) ? (result[target] as Record<string, unknown>) : {},
          value,
          deepAttr,
        );
        continue;
      }
      if (!Array.isArray(value)) continue;
      if (key === "additionalExcludeSelectors") {
        addCoreExclude(value);
      }
      const existing = Array.isArray(result[target]) ? (result[target] as unknown[]) : [];
      const seen = new Set(existing.map((item) => (typeof item === "string" ? item : JSON.stringify(item))));
      const next = [...existing];
      for (const item of value) {
        const sig = typeof item === "string" ? item : JSON.stringify(item);
        if (!seen.has(sig)) {
          seen.add(sig);
          next.push(item);
        }
      }
      result[target] = next;
    }

    for (const [key, value] of Object.entries(rule)) {
      if (!Object.prototype.hasOwnProperty.call(REMOVE_FIELD_MAP, key)) continue;
      const target = REMOVE_FIELD_MAP[key];
      if (!target || !Array.isArray(value)) continue;
      if (key === "removeExcludeSelectors") {
        removeCoreExclude(value);
      }
      if (!Array.isArray(result[target])) continue;
      const removeSet = new Set(value.map((item) => (typeof item === "string" ? item : JSON.stringify(item))));
      if (generalBaselines.has(target)) {
        generalBaselines.set(
          target,
          generalBaselines.get(target)!.filter((item) => {
            const sig = typeof item === "string" ? item : JSON.stringify(item);
            return !removeSet.has(sig);
          }),
        );
      }
      result[target] = (result[target] as unknown[]).filter((item) => {
        const sig = typeof item === "string" ? item : JSON.stringify(item);
        return !removeSet.has(sig);
      });
    }
  }
  if (coreExcludeList.length) {
    result.coreExcludeSelectors = coreExcludeList;
  }
  return result;
}

export const GENERAL_RULE = mergeSiteRules(
  {
    id: "general",
    matches: ["<all_urls>"],
    selectors: [],
    excludeSelectors: [
      ".notranslate",
      "[translate='no']",
      "[contenteditable]",
      "[contenteditable='true']",
    ],
    stayOriginalSelectors: [],
    atomicBlockSelectors: [],
    extraInlineSelectors: [],
    extraBlockSelectors: [],
    shadowRootSelectors: [],
    likePreSelectors: ["pre"],
    globalStyles: {},
    initialGlobalAttributes: {},
    mutationExcludeSelectors: [
      "[data-bf-translated]",
      ".bf-translate-wrapper",
      "#bilingual-flow-shadow-host",
      "#bf-translate-overlay",
      "#bf-translate-selection",
      "#bf-selection-shadow-host",
      "#bf-input-bar-host",
      "#bf-translate-area-root",
    ],
    injectedCss: [],
    excludeTags: DEFAULT_EXCLUDE_TAGS,
    stayOriginalTags: DEFAULT_STAY_ORIGINAL_TAGS,
    paragraphMinTextCount: 2,
    blockMinTextCount: 24,
    lineBreakMaxTextCount: 0,
    isTransformPreTagNewLine: false,
  },
  GENERAL_DEFAULTS_OVERLAY,
);

const ALL_URLS_SCHEME_RE = /^(?:https?|ftp|file):/i;
const VALID_SCHEME_RE = /^[a-z][a-z\d+.-]*$/i;

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$+?.()|[\]{}]/g, "\\$&");
}

function compileStars(value: unknown, replacement: string): string {
  const normalized = String(value || "").replace(/\*{2,}/g, "*");
  return normalized.split("*").map(escapeRegExp).join(replacement);
}

function splitHostPort(authority: unknown): { host: string; port: string } {
  const raw = String(authority || "");
  if (!raw) return { host: "", port: "" };
  if (raw.startsWith("[")) {
    const closeIdx = raw.indexOf("]");
    if (closeIdx > 0) {
      const h = raw.slice(0, closeIdx + 1);
      const rest = raw.slice(closeIdx + 1);
      if (rest.startsWith(":")) {
        const maybePort = rest.slice(1);
        if (/^[\d*]+$/.test(maybePort)) return { host: h, port: maybePort };
      }
      return { host: h, port: "" };
    }
  }
  const colonIdx = raw.lastIndexOf(":");
  if (colonIdx > 0) {
    const maybePort = raw.slice(colonIdx + 1);
    if (/^[\d*]+$/.test(maybePort)) {
      return { host: raw.slice(0, colonIdx), port: maybePort };
    }
  }
  return { host: raw, port: "" };
}

function effectivePortFromParts(scheme: string, port: string): string {
  if (port) return String(port);
  const s = String(scheme || "").toLowerCase().replace(/:$/, "");
  if (s === "http") return "80";
  if (s === "https") return "443";
  if (s === "ftp") return "21";
  return "";
}

/**
 * Two-pointer wildcard matcher (case-insensitive, immune to exponential regex backtracking / ReDoS).
 */
function matchWildcardLinear(text: unknown, pattern: unknown): boolean {
  const s = String(text || "").toLowerCase();
  const p = String(pattern || "").toLowerCase();
  let si = 0;
  let pi = 0;
  let starIdx = -1;
  let matchIdx = 0;
  while (si < s.length) {
    if (pi < p.length && p[pi] === "*") {
      while (pi < p.length && p[pi] === "*") pi += 1;
      starIdx = pi - 1;
      matchIdx = si;
    } else if (pi < p.length && p[pi] === s[si]) {
      si += 1;
      pi += 1;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx += 1;
      si = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === "*") pi += 1;
  return pi === p.length;
}

function matchUrlGlobLinear(urlStr: unknown, pattern: unknown): boolean {
  const str = String(urlStr || "");
  const pat = String(pattern || "");
  if (pat === "<all_urls>" || pat === "*" || pat === "*://*/*") {
    return /^(?:(?:https?|ftp):\/\/|file:\/\/\/)/i.test(str);
  }
  const patSchemeEnd = pat.indexOf("://");
  if (patSchemeEnd < 0) {
    return matchWildcardLinear(str, pat);
  }
  const urlSchemeEnd = str.indexOf("://");
  if (urlSchemeEnd < 0) return false;

  const patScheme = pat.slice(0, patSchemeEnd);
  const urlScheme = str.slice(0, urlSchemeEnd);
  if (!VALID_SCHEME_RE.test(urlScheme)) return false;
  if (patScheme !== "*" && !matchWildcardLinear(urlScheme, patScheme)) return false;

  const patRemainder = pat.slice(patSchemeEnd + 3);
  const urlRemainder = str.slice(urlSchemeEnd + 3);
  const patSuffixStart = patRemainder.search(/[/?#]/);
  const urlSuffixStart = urlRemainder.search(/[/?#]/);
  const patAuth = patSuffixStart < 0 ? patRemainder : patRemainder.slice(0, patSuffixStart);
  const patSuffix = patSuffixStart < 0 ? "" : patRemainder.slice(patSuffixStart);
  const urlAuth = urlSuffixStart < 0 ? urlRemainder : urlRemainder.slice(0, urlSuffixStart);
  const urlSuffix = urlSuffixStart < 0 ? "" : urlRemainder.slice(urlSuffixStart);

  const { host: patHost, port: patPort } = splitHostPort(patAuth.toLowerCase());
  const { host: urlHost, port: urlPort } = splitHostPort(urlAuth.toLowerCase());

  if (patHost.startsWith("*.")) {
    const sub = patHost.slice(2);
    if (!matchWildcardLinear(urlHost, sub) && !matchWildcardLinear(urlHost, `*.${sub}`)) {
      return false;
    }
  } else if (!matchWildcardLinear(urlHost, patHost)) {
    return false;
  }

  if (patPort) {
    const effPort = effectivePortFromParts(urlScheme, urlPort);
    if (!matchWildcardLinear(effPort, patPort)) return false;
  }

  if (patSuffix === "") return true;
  return matchWildcardLinear(urlSuffix, patSuffix);
}

function compileAuthority(authority: string): string {
  const bracketEnd = authority.indexOf("]");
  const hasPort =
    bracketEnd >= 0
      ? authority.slice(bracketEnd + 1).startsWith(":")
      : authority.includes(":");

  const compiled = authority.startsWith("*.")
    ? `(?:[^./:?#]+\\.)*${compileStars(authority.slice(2), "[^/:?#]*")}`
    : compileStars(authority, "[^/:?#]*");

  return hasPort ? compiled : `${compiled}(?::\\d+)?`;
}

const GLOB_CACHE = new Map<string, RegExp>();
const MAX_GLOB_CACHE = 2048;

export function globToRegExp(glob: unknown): RegExp {
  const key = String(glob || "");
  const cached = GLOB_CACHE.get(key);
  if (cached) return cached;
  let re;
  if (key === "<all_urls>" || key === "*" || key === "*://*/*") {
    re = /^(?:(?:https?|ftp):\/\/|file:\/\/\/).*$/i;
  } else {
    const schemeEnd = key.indexOf("://");
    if (schemeEnd < 0) {
      re = new RegExp(`^${compileStars(key, ".*")}$`, "i");
    } else {
      const scheme = key.slice(0, schemeEnd);
      const remainder = key.slice(schemeEnd + 3);
      const suffixStart = remainder.search(/[/?#]/);
      const authority = suffixStart < 0 ? remainder : remainder.slice(0, suffixStart);
      const suffix = suffixStart < 0 ? "" : remainder.slice(suffixStart);
      const compiledScheme =
        scheme === "*" ? "[a-z][a-z\\d+.-]*" : compileStars(scheme, "[a-z][a-z\\d+.-]*");
      const compiledSuffix = suffix === "" ? "(?:[/?#].*)?" : compileStars(suffix, ".*");
      re = new RegExp(
        `^${compiledScheme}:\\/\\/${compileAuthority(authority)}${compiledSuffix}$`,
        "i",
      );
    }
    const normalizedStars = key.replace(/\*{2,}/g, "*");
    const firstStar = normalizedStars.indexOf("*");
    if (firstStar >= 0 && normalizedStars.indexOf("*", firstStar + 1) >= 0) {
      re.test = (input) => matchUrlGlobLinear(String(input ?? ""), key);
    }
  }
  if (GLOB_CACHE.size >= MAX_GLOB_CACHE) GLOB_CACHE.clear();
  GLOB_CACHE.set(key, re);
  return re;
}

const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  "co.uk", "org.uk", "gov.uk", "ac.uk", "me.uk", "net.uk",
  "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn",
  "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp", "ed.jp",
  "com.tw", "org.tw", "gov.tw", "edu.tw", "idv.tw",
  "com.hk", "org.hk", "gov.hk", "edu.hk",
  "com.au", "net.au", "org.au", "gov.au", "edu.au",
  "co.kr", "or.kr", "go.kr", "ac.kr",
  "com.sg", "org.sg", "gov.sg", "edu.sg",
  "com.br", "org.br", "gov.br", "net.br",
  "co.in", "org.in", "gov.in", "ac.in", "net.in",
  "co.nz", "org.nz", "govt.nz",
  "com.mx", "com.tr", "com.my", "com.vn", "co.th", "co.id", "co.za",
]);

/**
 * Extract the registrable main domain (eTLD+1) for http(s) URLs, or directory scope for file:// URLs.
 */
export function getMainDomain(url: unknown): string {
  if (!url || typeof url !== "string") return "";
  try {
    const u = new URL(url);
    if (u.protocol === "file:") {
      const idx = u.pathname.lastIndexOf("/");
      return `file://${idx >= 0 ? u.pathname.slice(0, idx + 1) : "/"}`;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (!host) return "";
    if (host === "localhost" || /^[\d.]+$/.test(host) || host.includes(":")) return host;
    const parts = host.split(".").filter(Boolean);
    if (parts.length <= 2) return host;
    const lastTwo = parts.slice(-2).join(".");
    if (MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join(".");
    }
    return lastTwo;
  } catch {
    return "";
  }
}

export function isSameMainDomain(urlA: unknown, urlB: unknown): boolean {
  const a = getMainDomain(urlA);
  const b = getMainDomain(urlB);
  return Boolean(a && b && a === b);
}

export function matchUrlPattern(url: string | null | undefined, patterns?: readonly string[] | null): boolean {
  if (!url || !patterns?.length) return false;
  let parsedUrl = null;
  let host = "";
  let effPort = "";
  let href = "";
  try {
    parsedUrl = new URL(url);
    host = parsedUrl.hostname.toLowerCase().replace(/\.$/, "");
    effPort = effectivePortFromParts(parsedUrl.protocol, parsedUrl.port);
    href = parsedUrl.href;
  } catch {
    href = String(url);
  }
  const lowerHref = href.toLowerCase();

  return patterns.some((raw) => {
    const p = String(raw || "").trim();
    if (!p) return false;
    const lp = p.toLowerCase();
    if (lp === "*" || lp === "*://*/*" || lp === "<all_urls>") {
      return ALL_URLS_SCHEME_RE.test(lowerHref);
    }

    if (lp.includes("://")) {
      if (!lp.includes("*")) {
        try {
          const patUrl = new URL(lp);
          const curUrl = parsedUrl || new URL(lowerHref);
          if (patUrl.origin.toLowerCase() !== curUrl.origin.toLowerCase()) return false;
          if (patUrl.search && curUrl.search.toLowerCase() !== patUrl.search) return false;
          const curPath = curUrl.pathname.toLowerCase();
          if (patUrl.pathname === "/") {
            return lp.endsWith("/") && !patUrl.search ? curPath === "/" : true;
          }
          const patPath = patUrl.pathname.replace(/\/+$/, "");
          return curPath === patPath || curPath.startsWith(`${patPath}/`);
        } catch {}
      }
      return matchUrlGlobLinear(href, lp);
    }
    const cleanBare = lp.replace(/\/+$/, "");
    if (!cleanBare) return false;
    if (cleanBare.startsWith("*.")) {
      const slashIdx = cleanBare.indexOf("/");
      const rawAuth = slashIdx < 0 ? cleanBare.slice(2) : cleanBare.slice(2, slashIdx);
      const { host: base, port: patPort } = splitHostPort(rawAuth);
      const matchesHost = Boolean(
        host &&
          (base.includes("*")
            ? matchWildcardLinear(host, base) || matchWildcardLinear(host, `*.${base}`)
            : host === base || host.endsWith(`.${base}`)),
      );
      if (!matchesHost) return false;
      if (patPort && (!effPort || (patPort.includes("*") ? !matchWildcardLinear(effPort, patPort) : effPort !== patPort))) {
        return false;
      }
      if (slashIdx < 0) return true;
      const tail = cleanBare.slice(slashIdx);
      if (tail.includes("*")) return matchUrlGlobLinear(href, `*://${lp}`);
      try {
        const patUrl = new URL(`https://example.com${lp.slice(slashIdx)}`);
        const curUrl = parsedUrl || new URL(lowerHref);
        if (patUrl.search && curUrl.search.toLowerCase() !== patUrl.search) return false;
        const curPath = curUrl.pathname.toLowerCase();
        const patPath = patUrl.pathname.replace(/\/+$/, "");
        if (!patPath) return lp.endsWith("/") ? curPath === "/" : true;
        return curPath === patPath || curPath.startsWith(`${patPath}/`);
      } catch {
        return matchUrlGlobLinear(href, `*://${lp}`);
      }
    }
    if (cleanBare.includes("*")) {
      if (cleanBare.includes("/")) {
        return matchUrlGlobLinear(href, `*://${lp}`);
      }
      return matchWildcardLinear(lowerHref, cleanBare) || Boolean(host && matchWildcardLinear(host, cleanBare));
    }
    if (cleanBare.includes("/")) {
      try {
        const patUrl = new URL(`https://${lp}`);
        const curUrl = parsedUrl || new URL(lowerHref);
        const patHost = patUrl.hostname.toLowerCase();
        const curHost = curUrl.hostname.toLowerCase();
        if (curHost !== patHost && !curHost.endsWith(`.${patHost}`)) return false;
        const slashIdx = cleanBare.indexOf("/");
        const { port: patPort } = splitHostPort(cleanBare.slice(0, slashIdx));
        if (patPort && (!effPort || effPort !== patPort)) return false;
        if (patUrl.search && curUrl.search.toLowerCase() !== patUrl.search) return false;
        const curPath = curUrl.pathname.toLowerCase();
        const patPath = patUrl.pathname.replace(/\/+$/, "");
        if (!patPath) return lp.endsWith("/") ? curPath === "/" : true;
        return curPath === patPath || curPath.startsWith(`${patPath}/`);
      } catch {}
    }
    const { host: bareHost, port: barePort } = splitHostPort(cleanBare);
    if (host && bareHost && (host === bareHost || host.endsWith(`.${bareHost}`))) {
      if (!barePort || (effPort && effPort === barePort)) return true;
    }
    return cleanBare.includes(":") && !barePort && lowerHref.startsWith(cleanBare);
  });
}

function bestPatternMatchLength(url: string, patterns?: readonly string[] | null): number {
  if (!url || !Array.isArray(patterns) || !patterns.length) return -1;
  let best = -1;
  for (const raw of patterns) {
    const p = String(raw || "").trim();
    if (!p) continue;
    if (matchUrlPattern(url, [p]) && p.length > best) {
      best = p.length;
    }
  }
  return best;
}

export function resolveEffectiveTranslationArea(
  url: string,
  config: Partial<OpenTranslateConfig> | null = null,
  siteRule: SiteRule | null = null,
  runtimeOverride: TranslationArea | null = null,
): TranslationArea {
  if (runtimeOverride === "all" || runtimeOverride === "main") {
    return runtimeOverride;
  }
  const bestAll = bestPatternMatchLength(url, config?.wholePageDomains as string[] | undefined);
  const bestMain = bestPatternMatchLength(url, config?.mainAreaDomains as string[] | undefined);
  if (bestAll >= 0 || bestMain >= 0) {
    return bestMain >= bestAll ? "main" : "all";
  }
  if (siteRule?.translationArea === "all" || siteRule?.translationArea === "main") {
    return siteRule.translationArea;
  }
  return config?.translationArea === "main" ? "main" : "all";
}

export function computePatternSpecificity(rawPattern: unknown): number {
  const lp = String(rawPattern || "").trim().toLowerCase();
  if (!lp) return 0;
  if (lp === "*" || lp === "*://*/*" || lp === "<all_urls>") return 10;

  let rest = lp;
  const schemeIdx = rest.indexOf("://");
  if (schemeIdx >= 0) rest = rest.slice(schemeIdx + 3);
  const clean = rest.replace(/\/+$/, "");
  if (!clean) return 10;

  const slashIdx = clean.indexOf("/");
  const hostPart = slashIdx < 0 ? clean : clean.slice(0, slashIdx);
  const pathPart = slashIdx < 0 ? "" : clean.slice(slashIdx);
  const nonStarHostLen = hostPart.replace(/\*/g, "").length;

  let score = 0;
  if (hostPart === "*") {
    score = 20;
  } else if (hostPart.startsWith("*.")) {
    const base = hostPart.slice(2);
    score = base.includes("*") ? 100 + nonStarHostLen : 200 + nonStarHostLen;
  } else if (hostPart.includes("*")) {
    score = 100 + nonStarHostLen;
  } else {
    score = 300 + nonStarHostLen;
  }

  if (pathPart) {
    const nonStarPathLen = pathPart.replace(/\*/g, "").length;
    const exactPathBonus = pathPart.includes("*") ? 0 : 80;
    score += 200 + exactPathBonus + Math.min(200, nonStarPathLen * 2);
  }
  return score;
}

export function computeRuleMatchDetail(
  url: string,
  rule: SiteRule | null | undefined,
  doc: QueryDocLike | null = null,
): { matched: boolean; specificity: number; matchedBy: string } {
  if (!rule) return { matched: false, specificity: 0, matchedBy: "" };
  const hasMatches = Array.isArray(rule.matches) && rule.matches.length > 0;
  const hasSelectorMatches = Array.isArray(rule.selectorMatches) && rule.selectorMatches.length > 0;
  if (!hasMatches && !hasSelectorMatches) return { matched: false, specificity: 0, matchedBy: "" };

  let bestUrlScore = 0;
  let bestUrlPat = "";
  if (hasMatches) {
    for (const pat of rule.matches || []) {
      if (!matchUrlPattern(url, [pat])) continue;
      const sc = computePatternSpecificity(pat);
      if (sc >= bestUrlScore) {
        bestUrlScore = sc;
        bestUrlPat = String(pat);
      }
    }
    if (!bestUrlPat) return { matched: false, specificity: 0, matchedBy: "" };
  }
  if (rule.excludeMatches?.length && matchUrlPattern(url, rule.excludeMatches)) {
    return { matched: false, specificity: 0, matchedBy: "" };
  }

  let matchedSelector = "";
  if (hasSelectorMatches && rule.selectorMatches) {
    if (!doc || typeof doc.querySelector !== "function") {
      return { matched: false, specificity: 0, matchedBy: "" };
    }
    const qs = doc.querySelector.bind(doc);
    for (const sel of rule.selectorMatches) {
      try {
        if (qs(sel) !== null) {
          matchedSelector = sel;
          break;
        }
      } catch {}
    }
    if (!matchedSelector) return { matched: false, specificity: 0, matchedBy: "" };
  }

  let specificity = bestUrlScore;
  if (matchedSelector) {
    specificity = hasMatches
      ? bestUrlScore + 150 + Math.min(100, matchedSelector.length)
      : 400 + Math.min(100, matchedSelector.length);
  }
  const matchedBy = [bestUrlPat, matchedSelector ? `selector:${matchedSelector}` : ""].filter(Boolean).join(" + ");
  return { matched: true, specificity, matchedBy };
}

export function matchesRuleEntry(url: string, rule: SiteRule | null | undefined, doc: QueryDocLike | null = null): boolean {
  return computeRuleMatchDetail(url, rule, doc).matched;
}

interface MatchedLayerItem {
  rule: SiteRule;
  layer: SiteRuleLayer;
  specificity: number;
  matchedBy: string;
  origIdx: number;
}

function collectSortedLayerMatches(
  url: string,
  rules: readonly SiteRule[],
  layer: SiteRuleLayer,
  doc: QueryDocLike | null,
  reverseTieBreak: boolean,
): MatchedLayerItem[] {
  const items: MatchedLayerItem[] = [];
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    const detail = computeRuleMatchDetail(url, rule, doc);
    if (!detail.matched) continue;
    items.push({
      rule,
      layer,
      specificity: detail.specificity,
      matchedBy: detail.matchedBy,
      origIdx: i,
    });
  }
  items.sort((a, b) => {
    if (a.specificity !== b.specificity) return a.specificity - b.specificity;
    return reverseTieBreak ? b.origIdx - a.origIdx : a.origIdx - b.origIdx;
  });
  return items;
}

const TRACEABLE_SELECTOR_FIELDS = new Set([
  "selectors",
  "excludeSelectors",
  "stayOriginalSelectors",
  "atomicBlockSelectors",
  "skipIgnoreSelectors",
  "extraInlineSelectors",
  "extraBlockSelectors",
  "likePreSelectors",
  "mutationExcludeSelectors",
  "mouseHoverExcludeSelectors",
  "ignoreRichSelectors",
  "shadowRootSelectors",
]);

function buildRuleTrace(orderedItems: readonly MatchedLayerItem[]): SiteRuleTrace {
  const matchedRules: SiteRuleMatchTrace[] = [];
  const fieldContributions: Record<string, SiteRuleFieldContribution[]> = {};
  const selectorOwners: Record<string, Record<string, { ruleId: string; layer: SiteRuleLayer }>> = {};

  const recordContribution = (field: string, entry: SiteRuleFieldContribution): void => {
    if (!fieldContributions[field]) fieldContributions[field] = [];
    fieldContributions[field].push(entry);
  };

  for (const item of orderedItems) {
    const rule = item.rule;
    const ruleId = String(rule.id || `${item.layer}-rule`);
    const touchedFields: string[] = [];

    for (const [key, value] of Object.entries(rule)) {
      if (value === undefined || UNSAFE_RULE_KEYS.has(key) || key === "id" || key === "name" || key === "description" || key === "matches" || key === "excludeMatches" || key === "selectorMatches") {
        continue;
      }
      touchedFields.push(key);

      if (Object.prototype.hasOwnProperty.call(ADDITIONAL_FIELD_MAP, key)) {
        const target = ADDITIONAL_FIELD_MAP[key];
        recordContribution(target, {
          ruleId,
          layer: item.layer,
          op: "add",
          detail: Array.isArray(value) ? `+${value.length}` : "merge",
        });
        if (TRACEABLE_SELECTOR_FIELDS.has(target) && Array.isArray(value)) {
          if (!selectorOwners[target]) selectorOwners[target] = {};
          for (const sel of value) {
            if (typeof sel === "string" && sel.trim()) {
              selectorOwners[target][sel] = { ruleId, layer: item.layer };
            }
          }
        }
        continue;
      }

      if (Object.prototype.hasOwnProperty.call(REMOVE_FIELD_MAP, key)) {
        const target = REMOVE_FIELD_MAP[key];
        recordContribution(target, {
          ruleId,
          layer: item.layer,
          op: "remove",
          detail: Array.isArray(value) ? `-${value.length}` : "remove",
        });
        if (TRACEABLE_SELECTOR_FIELDS.has(target) && Array.isArray(value) && selectorOwners[target]) {
          for (const sel of value) {
            if (typeof sel === "string") delete selectorOwners[target][sel];
          }
        }
        continue;
      }

      if (TRACEABLE_SELECTOR_FIELDS.has(key) && Array.isArray(value)) {
        recordContribution(key, {
          ruleId,
          layer: item.layer,
          op: "set",
          detail: `${value.length} items`,
        });
        const nextOwners: Record<string, { ruleId: string; layer: SiteRuleLayer }> = {};
        if (item.layer !== "general" && selectorOwners[key]) {
          // General baseline selectors remain preserved by mergeSiteRules for excludeSelectors/etc.
          for (const [sel, owner] of Object.entries(selectorOwners[key])) {
            if (owner.layer === "general") nextOwners[sel] = owner;
          }
        }
        for (const sel of value) {
          if (typeof sel === "string" && sel.trim()) {
            nextOwners[sel] = { ruleId, layer: item.layer };
          }
        }
        selectorOwners[key] = nextOwners;
        continue;
      }

      recordContribution(key, {
        ruleId,
        layer: item.layer,
        op: typeof value === "object" && value !== null && !Array.isArray(value) ? "merge" : "set",
        detail: typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : undefined,
      });
    }

    matchedRules.push({
      id: ruleId,
      layer: item.layer,
      specificity: item.specificity,
      matchedBy: item.matchedBy,
      fields: touchedFields,
    });
  }

  return { matchedRules, fieldContributions, selectorOwners };
}

function collectOrderedRuleItems(
  url: string,
  generatedRules: readonly SiteRule[] = [],
  {
    customRules = [],
    remoteRules = [],
    doc = null,
    baseOverrides = {},
    includeGeneral = true,
  }: ResolveSiteRuleOptions = {},
): { ordered: MatchedLayerItem[]; hasSiteMatches: boolean } {
  const genList = Array.isArray(generatedRules) ? generatedRules : [];
  const portedList = genList.filter((r) => String(r.id || "").startsWith("ported-"));
  const officialList = genList.filter((r) => !String(r.id || "").startsWith("ported-"));

  const portedMatches = collectSortedLayerMatches(url, portedList, "builtin", doc, false);
  const officialMatches = collectSortedLayerMatches(url, officialList, "builtin", doc, true);
  const curatedMatches = collectSortedLayerMatches(url, CURATED_HAND_TUNED_RULES as readonly SiteRule[], "builtin", doc, false);
  const remoteMatches = collectSortedLayerMatches(url, Array.isArray(remoteRules) ? remoteRules : [], "remote", doc, false);
  const customMatches = collectSortedLayerMatches(url, Array.isArray(customRules) ? customRules : [], "custom", doc, false);

  const siteLayers: MatchedLayerItem[] = [
    ...portedMatches,
    ...officialMatches,
    ...curatedMatches,
    ...remoteMatches,
    ...customMatches,
  ];

  const ordered: MatchedLayerItem[] = [];
  if (includeGeneral) {
    ordered.push({
      rule: GENERAL_RULE,
      layer: "general",
      specificity: 0,
      matchedBy: "<all_urls>",
      origIdx: 0,
    });
  }
  if (baseOverrides && Object.keys(baseOverrides).length > 0) {
    ordered.push({
      rule: { id: "general-extracted", ...baseOverrides },
      layer: "general",
      specificity: 1,
      matchedBy: "<all_urls>",
      origIdx: 1,
    });
  }
  ordered.push(...siteLayers);

  return { ordered, hasSiteMatches: siteLayers.length > 0 };
}

/**
 * Resolve & merge rules using an explicitly supplied `generatedRules` slice (from SW bootstrap)
 * so content scripts never load the 230KB full corpus.
 */
export function resolveMergedSiteRuleWithGenerated(
  url: string,
  generatedRules: readonly SiteRule[] = [],
  opts: ResolveSiteRuleOptions = {},
): SiteRule | null {
  const includeGeneral = opts.includeGeneral !== false;
  const { ordered, hasSiteMatches } = collectOrderedRuleItems(url, generatedRules, opts);
  if (!includeGeneral && !hasSiteMatches) return null;
  return mergeSiteRules({}, ...ordered.map((item) => item.rule));
}

/**
 * Resolve merged rule together with full provenance trace (matched rule chain + field & selector owners).
 * Used by Rule Studio v2 and DOM diagnostics without adding overhead to the hot translation path.
 */
export function resolveMergedSiteRuleWithGeneratedAndTrace(
  url: string,
  generatedRules: readonly SiteRule[] = [],
  opts: ResolveSiteRuleOptions = {},
): MergedSiteRuleResult {
  const { ordered } = collectOrderedRuleItems(url, generatedRules, { ...opts, includeGeneral: true });
  const rule = mergeSiteRules({}, ...ordered.map((item) => item.rule));
  const trace = buildRuleTrace(ordered);
  return { rule, trace };
}

export function resolveMergedSiteRule(url: string, opts: ResolveSiteRuleOptions = {}): SiteRule {
  return resolveMergedSiteRuleWithGenerated(url, opts.generatedRules || [], opts) || GENERAL_RULE;
}

export function resolveMergedSiteRuleWithTrace(url: string, opts: ResolveSiteRuleOptions = {}): MergedSiteRuleResult {
  return resolveMergedSiteRuleWithGeneratedAndTrace(url, opts.generatedRules || [], opts);
}

export function findSiteRule(
  url: string,
  customRules: readonly SiteRule[] = [],
  remoteRules: readonly SiteRule[] = [],
  doc: QueryDocLike | null = null,
  generatedRules: readonly SiteRule[] = [],
): SiteRule | null {
  return resolveMergedSiteRuleWithGenerated(url, generatedRules, {
    customRules,
    remoteRules,
    doc,
    includeGeneral: false,
  });
}

const KNOWN_VALID_RULE_ARRAY_FIELDS = [
  "matches", "excludeMatches", "selectorMatches", "selectors", "additionalSelectors", "removeSelectors", "containerSelectors",
  "additionalMainFrameSelector",
  "excludeSelectors", "additionalExcludeSelectors", "removeExcludeSelectors",
  "excludeSelectorsRegexes", "additionalExcludeSelectorsRegexes",
  "stayOriginalSelectors", "additionalStayOriginalSelectors", "removeStayOriginalSelectors",
  "atomicBlockSelectors", "additionalAtomicBlockSelectors", "removeAtomicBlockSelectors",
  "extraInlineSelectors", "additionalExtraInlineSelectors", "additionalInlineSelectors",
  "extraBlockSelectors", "additionalExtraBlockSelectors", "removeExtraBlockSelectors",
  "ignoreRichSelectors", "additionalIgnoreRichSelectors",
  "likePreSelectors", "additionalLikePreSelectors",
  "shadowRootSelectors", "additionalShadowRootSelectors",
  "mutationExcludeSelectors", "additionalMutationExcludeSelectors",
  "mutationObserverLimitTargetSelectors",
  "mouseHoverExcludeSelectors", "additionalMouseHoverExcludeSelectors",
  "injectedCss", "additionalInjectedCss", "removeInjectedCss", "immediatelyInjectedCss",
  "excludeTags", "removeExcludeTags", "stayOriginalTags", "removeStayOriginalTags",
  "inlineTags", "allBlockTags", "excludeRegexps", "noTranslateRegexp",
  "waitForSelectors", "skipIgnoreSelectors", "mutationExcludeContainsSelectors",
  "additionalGlossaries", "glossaries",
];

const KNOWN_RULE_KEYS = new Set([
  ...KNOWN_VALID_RULE_ARRAY_FIELDS,
  "id", "name", "description", "service", "theme", "translationMode", "translationArea",
  "mainFrameSelector", "autoTranslate", "enableAutoTranslateByReferrer", "enableRichTranslate", "allowNotranslate",
  "isTranslateTitle", "isTransformPreTagNewLine", "advanceTransformPreTagNewLine", "forceFormatPre",
  "observeUrlChange", "urlChangeDelay", "domCheckTimeout", "mutationChangeDelay",
  "paragraphStableWindow", "paragraphStableWindowMs",
  "useIframePostMessage", "enableDeepFrameTranslatePage", "enableDeferredRender",
  "enableBatchPatternDetection", "detectParagraphLanguage", "sameLangCheck",
  "paragraphMinTextCount", "paragraphMinWordCount", "blockMinTextCount",
  "lineBreakMaxTextCount", "mainFrameMinTextCount", "waitForSelectorsTimeout",
  "targetWrapperTag", "wrapperPrefix", "wrapperSuffix",
  "globalStyles", "additionalGlobalStyles", "initialGlobalAttributes",
  "additionalInitialGlobalAttributes", "globalAttributes", "mixedMode",
  "searchEnhancement", "coreExcludeSelectors", "excludeSelectorRegexes",
  "noTranslateSelector", "blockSelectors", "inlineSelectors", "style",
]);

const SAFE_RULE_ATTR_ALLOWLIST = new Set([
  "style", "class", "translate", "dir", "lang", "hidden", "scrolling", "label",
  "role", "tabindex", "title", "align", "valign", "nowrap", "width", "height",
  "colspan", "rowspan", "spellcheck", "autocapitalize", "inputmode",
]);
const DANGEROUS_ATTR_VALUE_RE = /(?:javascript|vbscript)\s*:|data\s*:\s*text\/html|expression\s*\(|@import\b/i;

const RULE_CSS_DANGER_RE = /@import\b|\burl\s*\(|\bimage-set\s*\(|\bexpression\s*\(|\bbehavior\s*:/i;

function normalizeCssForSecurityCheck(raw: unknown): string {
  const stripped = String(raw || "")
    .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "")
    .replace(/\\(?:\r\n|[\r\n\f])/g, "");
  return stripped.replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?|\\([^\r\n\f])/g, (_m, hexCode, ch) => {
    if (hexCode) {
      const cp = Number.parseInt(hexCode, 16);
      if (cp > 0 && cp <= 0x10ffff) {
        try {
          return String.fromCodePoint(cp);
        } catch {
          return "";
        }
      }
      return "";
    }
    return ch || "";
  });
}

/**
 * Shared CSS exfiltration/injection guard for site-rule CSS (`injectedCss`, `immediatelyInjectedCss`, `globalStyles`).
 * Strips CSS comments and decodes CSS hex escapes before testing for `@import`, `url(`, `image-set(`, `expression(`, or `behavior:`.
 */
export function isDangerousRuleCss(raw: unknown): boolean {
  return RULE_CSS_DANGER_RE.test(normalizeCssForSecurityCheck(raw));
}

export function sanitizeRuleCssList(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? [input] : [];
  return list.filter((css): css is string => typeof css === "string" && Boolean(css.trim()) && !isDangerousRuleCss(css));
}

export function isSafeRuleAttribute(attrName: unknown, attrValue: unknown = ""): boolean {
  const name = String(attrName || "").trim().toLowerCase();
  if (!name || name.startsWith("on")) return false;
  const allowed =
    SAFE_RULE_ATTR_ALLOWLIST.has(name) ||
    /^(?:data|aria)-[a-z0-9_-]+$/.test(name);
  if (!allowed) return false;
  const val = String(attrValue ?? "");
  if (DANGEROUS_ATTR_VALUE_RE.test(val)) return false;
  if (name === "style" && isDangerousRuleCss(val)) return false;
  return true;
}

const OBJECT_OR_ARRAY_REGEX_FIELDS = new Set([
  "excludeSelectorsRegexes",
  "additionalExcludeSelectorsRegexes",
  "excludeSelectorRegexes",
]);

/**
 * Validate user / remote JSON rules (single rule object, array of rules, or JSON string).
 * Returns `{ ok, errors, warnings }` where `warnings` flags unknown/misspelled keys (e.g. `exludeSelectors`).
 */
export function validateSiteRules(input: unknown, { strict = false }: { strict?: boolean } = {}): ValidationResult {
  let parsed: unknown = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      return { ok: false, errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`], warnings: [] };
    }
  }
  const rules = Array.isArray(parsed) ? parsed : [parsed];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (rules.length === 0) {
    errors.push("Rule list cannot be empty.");
  }

  rules.forEach((rule, index) => {
    const prefix = Array.isArray(parsed) ? `rules[${index}]` : "rule";
    if (!isPlainObject(rule)) {
      errors.push(`${prefix}: expected JSON object.`);
      return;
    }
    const hasMatches = Array.isArray(rule.matches) && rule.matches.length > 0 && rule.matches.every((m) => typeof m === "string" && m.trim());
    const hasSelectorMatches = Array.isArray(rule.selectorMatches) && rule.selectorMatches.length > 0 && rule.selectorMatches.every((m) => typeof m === "string" && m.trim());
    if (!hasMatches && !hasSelectorMatches) {
      errors.push(`${prefix}.matches: must be a non-empty array of URL pattern strings (or selectorMatches).`);
    }
    for (const key of Object.keys(rule)) {
      if (UNSAFE_RULE_KEYS.has(key)) {
        errors.push(`${prefix}.${key}: disallowed prototype key.`);
        continue;
      }
      if (!KNOWN_RULE_KEYS.has(key)) {
        const msg = `${prefix}.${key}: unknown rule key (check spelling).`;
        warnings.push(msg);
        if (strict) errors.push(msg);
      }
    }
    for (const cssListField of ["injectedCss", "additionalInjectedCss", "immediatelyInjectedCss"]) {
      const cssList = rule[cssListField];
      if (Array.isArray(cssList)) {
        for (const item of cssList) {
          if (typeof item === "string" && isDangerousRuleCss(item)) {
            errors.push(`${prefix}.${cssListField}: contains disallowed CSS directive (@import/url/expression/behavior).`);
          }
        }
      }
    }
    for (const styleObjField of ["globalStyles", "additionalGlobalStyles"]) {
      const styleMap = rule[styleObjField];
      if (!isPlainObject(styleMap)) continue;
      for (const [sel, decl] of Object.entries(styleMap)) {
        if (UNSAFE_RULE_KEYS.has(sel)) {
          errors.push(`${prefix}.${styleObjField}["${sel}"]: disallowed prototype key.`);
          continue;
        }
        if (typeof decl !== "string") {
          errors.push(`${prefix}.${styleObjField}["${sel}"]: style declaration must be a string.`);
        } else if (isDangerousRuleCss(decl)) {
          errors.push(`${prefix}.${styleObjField}["${sel}"]: contains disallowed CSS directive.`);
        }
      }
    }
    for (const field of KNOWN_VALID_RULE_ARRAY_FIELDS) {
      if (rule[field] === undefined) continue;
      if (field === "glossaries" || field === "additionalGlossaries") {
        const validGloss =
          Array.isArray(rule[field]) &&
          rule[field].every(
            (v) =>
              (typeof v === "string" && v.trim()) ||
              (isPlainObject(v) && typeof v.source === "string" && typeof v.target === "string"),
          );
        if (!validGloss) {
          errors.push(`${prefix}.${field}: must be an array of { source, target } objects or strings.`);
        }
        continue;
      }
      if (OBJECT_OR_ARRAY_REGEX_FIELDS.has(field)) {
        if (Array.isArray(rule[field])) {
          if (rule[field].some((v) => typeof v !== "string")) {
            errors.push(`${prefix}.${field}: must be an array of strings or selector->regex[] map.`);
          }
        } else if (isPlainObject(rule[field])) {
          for (const [sel, pats] of Object.entries(rule[field])) {
            const list = Array.isArray(pats) ? pats : [pats];
            if (list.some((v) => typeof v !== "string")) {
              errors.push(`${prefix}.${field}["${sel}"]: must be a string or array of regex strings.`);
            }
          }
        } else {
          errors.push(`${prefix}.${field}: must be an array of strings or selector->regex[] map.`);
        }
        continue;
      }
      if (!Array.isArray(rule[field]) || rule[field].some((v) => typeof v !== "string")) {
        errors.push(`${prefix}.${field}: must be an array of strings.`);
      }
    }
    for (const regexField of ["excludeSelectorsRegexes", "additionalExcludeSelectorsRegexes", "excludeSelectorRegexes", "excludeRegexps", "noTranslateRegexp"]) {
      const val = rule[regexField];
      if (!val) continue;
      const patterns = Array.isArray(val)
        ? val
        : isPlainObject(val)
          ? Object.values(val).flat()
          : [];
      for (const pat of patterns) {
        if (typeof pat !== "string") continue;
        try {
          new RegExp(pat);
        } catch (err) {
          errors.push(`${prefix}.${regexField}: invalid RegExp "${pat}" (${err instanceof Error ? err.message : String(err)})`);
        }
      }
    }
    for (const objField of ["globalStyles", "additionalGlobalStyles", "initialGlobalAttributes", "additionalInitialGlobalAttributes", "globalAttributes", "mixedMode", "searchEnhancement"]) {
      if (rule[objField] !== undefined && !isPlainObject(rule[objField])) {
        errors.push(`${prefix}.${objField}: must be a plain object.`);
      }
    }
    for (const attrField of ["initialGlobalAttributes", "additionalInitialGlobalAttributes", "globalAttributes"]) {
      const attrFieldVal = rule[attrField];
      if (!isPlainObject(attrFieldVal)) continue;
      for (const [sel, attrMap] of Object.entries(attrFieldVal)) {
        if (UNSAFE_RULE_KEYS.has(sel)) {
          errors.push(`${prefix}.${attrField}["${sel}"]: disallowed prototype key.`);
          continue;
        }
        if (!isPlainObject(attrMap)) {
          errors.push(`${prefix}.${attrField}["${sel}"]: must be an object of attribute pairs.`);
          continue;
        }
        for (const [attrName, attrVal] of Object.entries(attrMap)) {
          if (UNSAFE_RULE_KEYS.has(attrName) || !isSafeRuleAttribute(attrName, attrVal)) {
            errors.push(`${prefix}.${attrField}["${sel}"].${attrName}: unsafe or disallowed DOM attribute.`);
          }
        }
      }
    }
    if (rule.translationMode !== undefined && rule.translationMode !== "dual" && rule.translationMode !== "translation") {
      errors.push(`${prefix}.translationMode: must be "dual" or "translation".`);
    }
    if (rule.translationArea !== undefined && rule.translationArea !== "all" && rule.translationArea !== "main") {
      errors.push(`${prefix}.translationArea: must be "all" or "main".`);
    }
    if (rule.paragraphStableWindow !== undefined && typeof rule.paragraphStableWindow !== "boolean") {
      errors.push(`${prefix}.paragraphStableWindow: must be a boolean.`);
    }
    for (const numField of [
      "paragraphMinTextCount",
      "paragraphMinWordCount",
      "blockMinTextCount",
      "lineBreakMaxTextCount",
      "mainFrameMinTextCount",
      "waitForSelectorsTimeout",
      "domCheckTimeout",
      "mutationChangeDelay",
      "urlChangeDelay",
      "paragraphStableWindowMs",
    ]) {
      const nv = rule[numField];
      if (nv === undefined) continue;
      if (typeof nv !== "number" || !Number.isInteger(nv) || nv < 0) {
        errors.push(`${prefix}.${numField}: must be a non-negative integer.`);
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}
