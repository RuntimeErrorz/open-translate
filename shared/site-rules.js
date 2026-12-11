/**
 * Unified Site Rules Engine (260+ Built-in Rules + 1.35.4_0 General Defaults)
 * Supports `matches`, `excludeMatches`, `selectorMatches`, `additional*` merge semantics,
 * `likePreSelectors`, `excludeSelectorsRegexes`, `mutationExcludeSelectors`, and remote/user layers.
 */

import { EXTRACTED_GENERAL_DEFAULTS, GENERATED_SITE_RULES } from "./builtin-rules-generated.js";

const ADDITIONAL_FIELD_MAP = Object.freeze({
  additionalExcludeSelectors: "excludeSelectors",
  additionalStayOriginalSelectors: "stayOriginalSelectors",
  additionalAtomicBlockSelectors: "atomicBlockSelectors",
  additionalExtraInlineSelectors: "extraInlineSelectors",
  additionalExtraBlockSelectors: "extraBlockSelectors",
  additionalInlineSelectors: "extraInlineSelectors",
  additionalShadowRootSelectors: "shadowRootSelectors",
  additionalMutationExcludeSelectors: "mutationExcludeSelectors",
  additionalInjectedCss: "injectedCss",
  additionalGlobalStyles: "globalStyles",
  additionalInitialGlobalAttributes: "initialGlobalAttributes",
  additionalGlossaries: "glossaries",
  additionalSelectors: "selectors",
});

const DEFAULT_EXCLUDE_TAGS = [
  "TITLE", "LINK", "SCRIPT", "STYLE", "TEXTAREA", "SVG", "G", "NOSCRIPT",
  "BASE", "PRE", "KBD", "WBR", "RT", "RP", "META", "MATH", "CODE", "SAMP",
];

const DEFAULT_STAY_ORIGINAL_TAGS = [
  "CODE", "TT", "IMG", "SUP", "SUB", "SAMP",
  "math", "semantics", "mrow", "mo", "mfrac", "msup", "mi", "mn", "msqrt", "d-math",
];

export const CURATED_HAND_TUNED_RULES = [
  {
    id: "github",
    matches: ["github.com", "gist.github.com"],
    mainFrameSelector: "main, .repository-content",
    excludeSelectors: [
      "pre", "code", ".blob-code", ".react-code-text", ".CodeMirror",
      ".commit-tease-sha", ".js-navigation-open[data-pjax]", ".author", ".user-mention",
      "[data-testid='breadcrumbs']", ".file-info",
    ],
    stayOriginalSelectors: [".user-mention", ".commit-link", "relative-time"],
    globalStyles: {
      ".TimelineItem-body .Link--primary": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "gitlab",
    matches: ["gitlab.com", "*.gitlab.io"],
    mainFrameSelector: "main, #content-body",
    excludeSelectors: ["pre", "code", ".code", ".file-holder", ".commit-sha-group"],
  },
  {
    id: "reddit",
    matches: ["reddit.com", "*.reddit.com"],
    mainFrameSelector: "main, shreddit-app, .ListingLayout-outerContainer",
    additionalSelectors: [
      "[data-testid='post-title-text']",
      "h1[id^='post-title']",
      "[slot='title']",
      "[slot='text-body']",
      "[slot='comment']",
      "[data-testid='comment']",
      "shreddit-post p",
      "faceplate-batch .md",
      ".RichTextJSON-root",
      ".usertext-body",
      ".title > a",
    ],
    additionalExcludeSelectors: [
      "[slot='authorName']",
      "faceplate-timeago",
      "faceplate-screen-reader-content",
      ".sr-only",
      "pre",
      "code",
    ],
    additionalStayOriginalSelectors: ["[slot='authorName']", "a[href^='/u/']", "a[href^='/user/']"],
    globalStyles: {
      "[class*='line-clamp']": "-webkit-line-clamp: unset;",
      "a.pointer-events-none": "pointer-events: unset;",
      "a.absolute.inset-0": "inset: unset !important;",
    },
    initialGlobalAttributes: {
      "a.inset-0": { style: "inset: unset;" },
    },
    observeUrlChange: true,
    urlChangeDelay: 600,
  },
  {
    id: "twitter-x",
    matches: ["x.com", "twitter.com", "mobile.twitter.com"],
    mainFrameSelector: "main[role='main']",
    additionalSelectors: [
      "[data-testid='tweetText']",
      "[data-testid='UserDescription']",
      "[data-testid='card.wrapper'] span",
      "[data-testid='tweet-text-show-more-link']",
    ],
    additionalExcludeSelectors: ["[data-testid='User-Name']", "time"],
    additionalStayOriginalSelectors: ["[data-testid='User-Name']", "a[href^='/']"],
    likePreSelectors: [
      "[data-testid='tweetText']",
      "[data-testid='tweetText'] *",
      "[data-testid='longformRichTextComponent'] .longform-unstyled span[data-text]",
    ],
    isTransformPreTagNewLine: true,
    advanceTransformPreTagNewLine: true,
  },
  {
    id: "youtube-web",
    matches: ["youtube.com", "*.youtube.com"],
    mainFrameSelector: "#content, #primary, ytd-watch-flexy, ytd-browse",
    selectors: [
      "h1.ytd-watch-metadata",
      "#title h1 yt-formatted-string",
      "#video-title",
      ".ytLockupMetadataViewModelTitle",
      ".yt-lockup-metadata-view-model__title",
      ".slim-video-information-title",
      "#description-inline-expander yt-attributed-string",
      "#attributed-snippet-text",
      "ytd-comment-view-model #content-text",
      "ytd-backstage-post-renderer #content-text",
      "ytd-expander #content-text",
      "#channel-tagline",
    ],
    additionalExcludeSelectors: [
      "ytd-player",
      "#movie_player",
      ".ytp-caption-window-container",
      ".ytp-caption-segment",
      "ytd-transcript-segment-renderer",
      "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-searchable-transcript']",
      "#author-text",
      "ytd-channel-name",
      "#metadata-line span",
      "pre",
      "code",
    ],
    additionalStayOriginalSelectors: ["#author-text", "ytd-channel-name"],
    likePreSelectors: [
      "#description-inline-expander .yt-core-attributed-string span",
      "#description-inline-expander yt-attributed-string",
      "#content-text span",
      "#content-text",
    ],
    isTransformPreTagNewLine: true,
    additionalInjectedCss: [
      "#video-title, h1.ytd-watch-metadata, .yt-lockup-metadata-view-model__title, .ytLockupMetadataViewModelTitle, .metadata-snippet-container { -webkit-line-clamp: unset !important; max-height: unset !important; }",
      "ytd-expander.ytd-comment-renderer { --ytd-expander-max-lines: 1000; }",
    ],
    globalStyles: {
      "#video-title": "-webkit-line-clamp: unset; max-height: unset;",
      "h1.ytd-watch-metadata": "-webkit-line-clamp: unset; max-height: unset;",
      "yt-formatted-string#video-title": "-webkit-line-clamp: unset; max-height: unset;",
      "ytd-expander.ytd-comment-renderer": "--ytd-expander-max-lines: 1000;",
    },
    observeUrlChange: true,
    urlChangeDelay: 1200,
  },
  {
    id: "wikipedia",
    matches: ["*.wikipedia.org", "*.wiktionary.org", "*.wikibooks.org"],
    mainFrameSelector: "#content, #bodyContent",
    excludeSelectors: [
      ".mw-editsection", ".mw-cite-backlink", "#p-lang-btn", "#right-navigation",
      "#p-associated-pages", ".vector-header", ".lazy-image-placeholder",
      ".interlanguage-link", ".mw-interlanguage-selector", ".vector-dropdown-content",
      "math", "code", "pre",
    ],
    stayOriginalSelectors: [".chemf", ".mwe-math-element", "[role='math']", ".nowrap", ".reference"],
  },
  {
    id: "liquipedia",
    matches: ["liquipedia.net", "*.liquipedia.net"],
    mainFrameSelector: "#bodyContent, .mw-body",
    excludeSelectors: [".carousel-item", ".mw-editsection", "code", "pre"],
    stayOriginalSelectors: [".flag"],
  },
  {
    id: "arxiv",
    matches: ["arxiv.org", "ar5iv.labs.arxiv.org"],
    mainFrameSelector: "#abs, article, main",
    excludeSelectors: ["math", ".ltx_Math", ".ltx_equation", ".ltx_equationgroup", ".MathJax", "mjx-container", "pre", "code"],
  },
  {
    id: "hackernews",
    matches: ["news.ycombinator.com"],
    mainFrameSelector: "#hnmain",
    selectors: [".titleline > a", ".commtext", ".toptext"],
    excludeSelectors: [".sitebit", ".hnuser", ".age", ".score", "code", "pre"],
  },
  {
    id: "stackoverflow",
    matches: ["stackoverflow.com", "*.stackexchange.com", "superuser.com", "serverfault.com", "askubuntu.com"],
    mainFrameSelector: "#mainbar",
    excludeSelectors: ["pre", "code", ".post-tag", ".user-details", ".relativetime"],
    globalStyles: {
      ".s-post-summary--content-excerpt": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "mdn",
    matches: ["developer.mozilla.org"],
    mainFrameSelector: "main#content",
    excludeSelectors: ["pre", "code", ".code-example", ".bc-table"],
  },
  {
    id: "medium",
    matches: ["medium.com", "*.medium.com", "towardsdatascience.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["pre", "code"],
  },
  {
    id: "substack",
    matches: ["*.substack.com", "substack.com"],
    mainFrameSelector: "article, .post, main",
    excludeSelectors: ["pre", "code"],
    globalStyles: {
      ".reader2-clamp-lines": "max-height: unset; -webkit-line-clamp: unset;",
      "[class*='clamp-']": "max-height: unset; -webkit-line-clamp: unset;",
    },
  },
  {
    id: "devto",
    matches: ["dev.to"],
    mainFrameSelector: "article, #main-content",
    excludeSelectors: ["pre", "code", ".crayons-tag"],
  },
  {
    id: "lobsters",
    matches: ["lobste.rs"],
    mainFrameSelector: "#inside",
    excludeSelectors: [".domain", ".byline", ".tag", "code", "pre"],
  },
  {
    id: "huggingface",
    matches: ["huggingface.co"],
    mainFrameSelector: "main",
    excludeSelectors: ["pre", "code", ".font-mono"],
  },
  {
    id: "npm-pypi",
    matches: ["www.npmjs.com", "npmjs.com", "pypi.org"],
    mainFrameSelector: "main, #readme, .project-description",
    excludeSelectors: ["pre", "code", ".package-name"],
  },
  {
    id: "notion",
    matches: ["www.notion.so", "notion.so", "*.notion.site"],
    mainFrameSelector: ".notion-page-content, main",
    excludeSelectors: [".notion-code-block", "code", "pre"],
  },
  {
    id: "discord",
    matches: ["discord.com"],
    mainFrameSelector: "main, [class*='chatContent']",
    selectors: ["[id^='message-content-']"],
    excludeSelectors: ["pre", "code", "[class*='username']"],
    likePreSelectors: ["[id^='message-content-']"],
    isTransformPreTagNewLine: true,
  },
  {
    id: "slack",
    matches: ["app.slack.com"],
    mainFrameSelector: ".c-virtual_list__scroll_container",
    selectors: [".p-rich_text_section"],
    excludeSelectors: ["pre", "code", ".c-mrkdwn__code"],
  },
  {
    id: "telegram",
    matches: ["web.telegram.org"],
    mainFrameSelector: ".messages-container, .MessageList",
    selectors: [".text-content", ".translatable-message"],
    excludeSelectors: ["pre", "code", ".message-time"],
  },
  {
    id: "gmail",
    matches: ["mail.google.com"],
    mainFrameSelector: "div[role='main']",
    excludeSelectors: ["pre", "code", ".gD", ".g3"],
    globalStyles: {
      "[role='listitem'] > div": "height: auto !important; white-space: unset !important;",
    },
  },
  {
    id: "bbc",
    matches: ["www.bbc.com", "www.bbc.co.uk"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time"],
  },
  {
    id: "nytimes",
    matches: ["www.nytimes.com", "nytimes.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time"],
  },
  {
    id: "reuters",
    matches: ["www.reuters.com", "reuters.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time"],
  },
  {
    id: "guardian",
    matches: ["www.theguardian.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time"],
  },
  {
    id: "verge-techcrunch",
    matches: ["www.theverge.com", "techcrunch.com", "arstechnica.com", "www.wired.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time", "pre", "code"],
  },
  {
    id: "bloomberg-wsj",
    matches: ["www.bloomberg.com", "www.wsj.com", "www.ft.com", "www.economist.com"],
    mainFrameSelector: "article, main",
    excludeSelectors: ["time"],
  },
  {
    id: "quora",
    matches: ["www.quora.com", "*.quora.com"],
    mainFrameSelector: "main, .q-box",
    excludeSelectors: ["pre", "code"],
    globalStyles: {
      ".qu-truncateLines--3": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "producthunt",
    matches: ["www.producthunt.com"],
    mainFrameSelector: "main",
    excludeSelectors: ["code", "pre"],
    globalStyles: {
      "h5 + p": "height: unset;",
      ".noOfLines-1, .noOfLines-2, .noOfLines-3": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "docs-frameworks",
    matches: ["*.readthedocs.io", "*.gitbook.io", "docs.python.org", "doc.rust-lang.org", "go.dev"],
    mainFrameSelector: "main, article, .document, .markdown-section",
    excludeSelectors: ["pre", "code", ".highlight", ".headerlink"],
  },
  {
    id: "linear-jira-confluence",
    matches: ["linear.app", "*.atlassian.net"],
    mainFrameSelector: "main, #main-content, [data-testid='issue.views.issue-base.foundation.summary.heading']",
    excludeSelectors: ["pre", "code", ".code-block"],
  },
];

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
      "nav",
      "[role='navigation']",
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
      "#bf-translate-overlay",
      "#bf-translate-selection",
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
  EXTRACTED_GENERAL_DEFAULTS,
);

export const BUILTIN_SITE_RULES = [
  ...CURATED_HAND_TUNED_RULES,
  ...GENERATED_SITE_RULES,
];

function escapeRegExp(value) {
  return value.replace(/[\\^$+?.()|[\]{}]/g, "\\$&");
}

function compileStars(value, replacement) {
  return value.split("*").map(escapeRegExp).join(replacement);
}

function compileAuthority(authority) {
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

/**
 * Compile a URL glob (`<all_urls>`, `*://*.example.com/*`, or bare host/path pattern) into RegExp.
 */
export function globToRegExp(glob) {
  if (glob === "<all_urls>" || glob === "*" || glob === "*://*/*") {
    return /^(?:(?:https?|ftp):\/\/|file:\/\/\/).*$/i;
  }
  const schemeEnd = glob.indexOf("://");
  if (schemeEnd < 0) {
    return new RegExp(`^${compileStars(glob, ".*")}$`, "i");
  }
  const scheme = glob.slice(0, schemeEnd);
  const remainder = glob.slice(schemeEnd + 3);
  const suffixStart = remainder.search(/[/?#]/);
  const authority = suffixStart < 0 ? remainder : remainder.slice(0, suffixStart);
  const suffix = suffixStart < 0 ? "" : remainder.slice(suffixStart);
  const compiledScheme =
    scheme === "*" ? "[a-z][a-z\\d+.-]*" : compileStars(scheme, "[a-z][a-z\\d+.-]*");

  return new RegExp(
    `^${compiledScheme}:\\/\\/${compileAuthority(authority)}${compileStars(suffix, ".*")}$`,
    "i",
  );
}

export function matchUrlPattern(url, patterns) {
  if (!url || !patterns?.length) return false;
  let host = "";
  let href = "";
  try {
    const u = new URL(url);
    host = u.hostname.toLowerCase();
    href = u.href;
  } catch {
    href = String(url);
  }
  const lowerHref = href.toLowerCase();

  return patterns.some((raw) => {
    const p = String(raw || "").trim();
    if (!p) return false;
    const lp = p.toLowerCase();
    if (lp === "*" || lp === "*://*/*" || lp === "<all_urls>") return true;

    if (lp.includes("://")) {
      if (!lp.includes("*")) {
        try {
          const patUrl = new URL(lp);
          const curUrl = new URL(lowerHref);
          if (patUrl.origin !== curUrl.origin) return false;
          const patPath = patUrl.pathname.replace(/\/+$/, "");
          if (!patPath) return true;
          return curUrl.pathname.startsWith(patPath);
        } catch {}
      }
      return globToRegExp(lp).test(href);
    }
    const cleanBare = lp.replace(/\/+$/, "");
    if (!cleanBare) return false;
    if (cleanBare.startsWith("*.")) {
      const base = cleanBare.slice(2).split("/")[0];
      const matchesHost = host === base || host.endsWith(`.${base}`);
      if (!cleanBare.includes("/")) return matchesHost;
      return globToRegExp(`*://${cleanBare}`).test(href);
    }
    if (cleanBare.includes("*")) {
      const escaped = cleanBare.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      return new RegExp(`^${escaped}$`, "i").test(lowerHref) || (host && new RegExp(`^${escaped}$`, "i").test(host));
    }
    if (host && (host === cleanBare || host.endsWith(`.${cleanBare}`))) return true;
    return lowerHref.startsWith(cleanBare);
  });
}

function isPlainObject(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Merge rule layers from lowest to highest priority.
 * `additional*` array fields append & deduplicate onto their target array;
 * plain arrays replace; plain objects shallow-merge.
 */
export function mergeSiteRules(base, ...overrides) {
  const result = {};
  for (const rule of [base, ...overrides]) {
    if (!rule || typeof rule !== "object") continue;

    for (const [key, value] of Object.entries(rule)) {
      if (value === undefined || key in ADDITIONAL_FIELD_MAP) continue;
      const existing = result[key];
      if (isPlainObject(existing) && isPlainObject(value)) {
        result[key] = { ...existing, ...value };
      } else if (Array.isArray(value)) {
        result[key] = [...value];
      } else if (isPlainObject(value)) {
        result[key] = { ...value };
      } else {
        result[key] = value;
      }
    }

    for (const [key, value] of Object.entries(rule)) {
      const target = ADDITIONAL_FIELD_MAP[key];
      if (!target) continue;
      if (isPlainObject(value)) {
        result[target] = { ...(isPlainObject(result[target]) ? result[target] : {}), ...value };
        continue;
      }
      if (!Array.isArray(value)) continue;
      const existing = Array.isArray(result[target]) ? result[target] : [];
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
  }
  return result;
}

function matchesRuleEntry(url, rule, doc = null) {
  if (!rule || !rule.matches?.length) return false;
  if (!matchUrlPattern(url, rule.matches)) return false;
  if (rule.excludeMatches?.length && matchUrlPattern(url, rule.excludeMatches)) return false;

  if (Array.isArray(rule.selectorMatches) && rule.selectorMatches.length > 0) {
    if (!doc || typeof doc.querySelector !== "function") return false;
    return rule.selectorMatches.some((sel) => {
      try {
        return doc.querySelector(sel) !== null;
      } catch {
        return false;
      }
    });
  }
  return true;
}

/**
 * Resolve & merge all matching rules for a URL + DOM document:
 * GENERAL_RULE -> baseOverrides -> GENERATED_SITE_RULES -> CURATED_HAND_TUNED_RULES -> remoteRules -> customRules.
 */
export function resolveMergedSiteRule(
  url,
  { customRules = [], remoteRules = [], doc = null, baseOverrides = {}, includeGeneral = true } = {},
) {
  const generatedMatches = GENERATED_SITE_RULES.filter((r) => matchesRuleEntry(url, r, doc));
  const curatedMatches = CURATED_HAND_TUNED_RULES.filter((r) => matchesRuleEntry(url, r, doc));
  const remoteMatches = (Array.isArray(remoteRules) ? remoteRules : []).filter((r) => matchesRuleEntry(url, r, doc));
  const customMatches = (Array.isArray(customRules) ? customRules : []).filter((r) => matchesRuleEntry(url, r, doc));

  const layers = [
    ...generatedMatches,
    ...curatedMatches,
    ...remoteMatches,
    ...customMatches,
  ];
  if (!includeGeneral && layers.length === 0) return null;

  return mergeSiteRules(
    includeGeneral ? GENERAL_RULE : {},
    baseOverrides && Object.keys(baseOverrides).length ? baseOverrides : {},
    ...layers,
  );
}

/**
 * Backwards-compatible site rule lookup returning the merged rule for matching site rules,
 * or `null` if only the generic fallback applies.
 */
export function findSiteRule(url, customRules = [], remoteRules = [], doc = null) {
  return resolveMergedSiteRule(url, { customRules, remoteRules, doc, includeGeneral: false });
}

const KNOWN_VALID_RULE_ARRAY_FIELDS = [
  "matches", "excludeMatches", "selectorMatches", "selectors", "containerSelectors",
  "excludeSelectors", "additionalExcludeSelectors", "excludeSelectorsRegexes",
  "stayOriginalSelectors", "additionalStayOriginalSelectors",
  "atomicBlockSelectors", "additionalAtomicBlockSelectors",
  "extraInlineSelectors", "additionalExtraInlineSelectors",
  "extraBlockSelectors", "additionalExtraBlockSelectors",
  "likePreSelectors", "shadowRootSelectors", "additionalShadowRootSelectors",
  "mutationExcludeSelectors", "additionalMutationExcludeSelectors",
  "injectedCss", "additionalInjectedCss", "excludeTags", "stayOriginalTags",
  "inlineTags", "allBlockTags", "excludeRegexps", "noTranslateRegexp",
];

/**
 * Validate user / remote JSON rules (single rule object, array of rules, or JSON string).
 */
export function validateSiteRules(input) {
  let parsed = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      return { ok: false, errors: [`Invalid JSON: ${err.message}`] };
    }
  }
  const rules = Array.isArray(parsed) ? parsed : [parsed];
  const errors = [];

  if (rules.length === 0) {
    errors.push("Rule list cannot be empty.");
  }

  rules.forEach((rule, index) => {
    const prefix = Array.isArray(parsed) ? `rules[${index}]` : "rule";
    if (!isPlainObject(rule)) {
      errors.push(`${prefix}: expected JSON object.`);
      return;
    }
    if (!Array.isArray(rule.matches) || rule.matches.length === 0 || rule.matches.some((m) => typeof m !== "string" || !m.trim())) {
      errors.push(`${prefix}.matches: must be a non-empty array of URL pattern strings.`);
    }
    for (const field of KNOWN_VALID_RULE_ARRAY_FIELDS) {
      if (rule[field] === undefined) continue;
      if (!Array.isArray(rule[field]) || rule[field].some((v) => typeof v !== "string")) {
        errors.push(`${prefix}.${field}: must be an array of strings.`);
      }
    }
    for (const regexField of ["excludeSelectorsRegexes", "excludeRegexps", "noTranslateRegexp"]) {
      if (!Array.isArray(rule[regexField])) continue;
      for (const pat of rule[regexField]) {
        try {
          new RegExp(pat);
        } catch (err) {
          errors.push(`${prefix}.${regexField}: invalid RegExp "${pat}" (${err.message})`);
        }
      }
    }
    for (const objField of ["globalStyles", "additionalGlobalStyles", "initialGlobalAttributes", "additionalInitialGlobalAttributes"]) {
      if (rule[objField] !== undefined && !isPlainObject(rule[objField])) {
        errors.push(`${prefix}.${objField}: must be a plain object.`);
      }
    }
    if (rule.translationMode !== undefined && rule.translationMode !== "dual" && rule.translationMode !== "translation") {
      errors.push(`${prefix}.translationMode: must be "dual" or "translation".`);
    }
    for (const numField of ["paragraphMinTextCount", "blockMinTextCount", "lineBreakMaxTextCount", "mainFrameMinTextCount"]) {
      if (rule[numField] === undefined) continue;
      if (!Number.isInteger(rule[numField]) || rule[numField] < 0) {
        errors.push(`${prefix}.${numField}: must be a non-negative integer.`);
      }
    }
  });

  return { ok: errors.length === 0, errors };
}
