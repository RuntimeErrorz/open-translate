/**
 * Core Lightweight Site Rules Engine (zero 230KB generated corpus dependency).
 * Imported by Content Scripts, Popup, and SidePanel; the 630+ generated rules stay in the
 * Service Worker (`shared/site-rules.js`) and are delivered per-URL via `getFrameBootstrap`.
 */

const ADDITIONAL_FIELD_MAP = Object.freeze({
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
});

const REMOVE_FIELD_MAP = Object.freeze({
  removeSelectors: "selectors",
  removeExcludeSelectors: "excludeSelectors",
  removeStayOriginalSelectors: "stayOriginalSelectors",
  removeAtomicBlockSelectors: "atomicBlockSelectors",
  removeExtraBlockSelectors: "extraBlockSelectors",
  removeExcludeTags: "excludeTags",
  removeStayOriginalTags: "stayOriginalTags",
  removeInjectedCss: "injectedCss",
});

const DEFAULT_EXCLUDE_TAGS = [
  "TITLE", "LINK", "SCRIPT", "STYLE", "TEXTAREA", "SVG", "G", "NOSCRIPT",
  "BASE", "PRE", "KBD", "WBR", "RT", "RP", "META", "MATH", "CODE", "SAMP",
];

const DEFAULT_STAY_ORIGINAL_TAGS = [
  "CODE", "TT", "IMG", "SUP", "SUB", "SAMP",
  "math", "semantics", "mrow", "mo", "mfrac", "msup", "mi", "mn", "msqrt", "d-math",
];

export const GENERAL_DEFAULTS_OVERLAY = Object.freeze({
  excludeRegexps: [
    "(&lt;\\\\/?[a-zA-Z0-9]+(?:[^&gt;]*?)&gt;)",
    "(^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})",
    "(<canvas>)",
  ],
  additionalMutationExcludeSelectors: [
    "span.highlighter--highlighted",
    "span.highlighter-ext",
    "mark",
    "msreadoutspan",
    "rw-highlight",
    "web-highlight",
    "font.bf-translate-wrapper *",
    "span.bf-inline-run",
    "#bf-rule-picker-host",
    "pre",
    "pre code",
    ".uacc-clickable",
  ],
  atomicBlockSelectors: ["relin-hc", "x-p", "app-keyword-content"],
  injectedCss: [
    ".bf-translate-wrapper[dir='rtl'] {text-align: right;display:block!important;}",
    "[dir='rtl'] .bf-translate-wrapper:not([dir]) {text-align:left;direction:ltr;}",
    ".bf-translate-wrapper {word-break:break-word; user-select:text; font-feature-settings:normal;}",
    "[data-bf-clamp-unlocked] {scrollbar-width: none;-ms-overflow-style: none;}",
    "[data-bf-clamp-unlocked]::-webkit-scrollbar {display: none;}",
    "table [data-bf-split-divider] {display: none !important;}",
  ],
  noTranslateRegexp: [
    "^\\d+.+ago$",
    "^\\d+\\s+MIN\\s+READ$",
    "^[\\u200B\\u200C\\u200D\\u2060\\uFEFF]+$",
    "^[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]$",
    "^[a-zA-Z]{1}$",
    "^[•↓ · ]$",
    "•••",
  ],
  targetWrapperTag: "font",
  isTranslateTitle: true,
  enableAutoTranslateByReferrer: true,
  wrapperPrefix: "smart",
  wrapperSuffix: "smart",
  isTransformPreTagNewLine: false,
  likePreSelectors: ["pre"],
  paragraphMinTextCount: 2,
  paragraphMinWordCount: 1,
  blockMinTextCount: 100,
  detectParagraphLanguage: true,
});

export const CURATED_HAND_TUNED_RULES = [
  {
    id: "google-search-bilingual",
    matches: [
      "google.com/search", "*.google.com/search",
      "google.co.jp/search", "*.google.co.jp/search",
      "google.co.uk/search", "*.google.co.uk/search",
      "google.com.hk/search", "*.google.com.hk/search",
      "google.com.tw/search", "*.google.com.tw/search",
      "google.de/search", "*.google.de/search",
      "google.fr/search", "*.google.fr/search",
      "google.ca/search", "*.google.ca/search",
      "google.com.au/search", "*.google.com.au/search",
      "google.com.sg/search", "*.google.com.sg/search",
      "google.co.kr/search", "*.google.co.kr/search",
    ],
    searchEnhancement: {
      engine: "google",
      paths: ["/search"],
      queryParam: "q",
      mountSelector: "#search, #rso",
      setParams: { hl: "en" },
      deleteParams: ["start"],
    },
  },
  {
    id: "bing-search-bilingual",
    matches: ["bing.com/search", "*.bing.com/search"],
    searchEnhancement: {
      engine: "bing",
      paths: ["/search"],
      queryParam: "q",
      mountSelector: "#b_content, #b_results",
      setParams: { setlang: "en" },
      deleteParams: ["first"],
    },
  },
  {
    id: "duckduckgo-search-bilingual",
    matches: ["duckduckgo.com", "*.duckduckgo.com"],
    searchEnhancement: {
      engine: "duckduckgo",
      paths: ["/", "/html", "/html/"],
      queryParam: "q",
      mountSelector: '[data-testid="mainline"], #links, .results',
      setParams: { kl: "us-en" },
      deleteParams: ["s", "dc"],
    },
  },
  {
    id: "github",
    matches: ["github.com", "gist.github.com"],
    mainFrameSelector: "main, .repository-content",
    additionalExcludeSelectors: [
      "pre", "code", ".blob-code", ".react-code-text", ".CodeMirror",
      ".commit-tease-sha", ".js-navigation-open[data-pjax]", ".author", ".user-mention",
      "[data-testid='breadcrumbs']", ".file-info",
    ],
    additionalStayOriginalSelectors: [".user-mention", ".commit-link", "relative-time"],
    additionalGlobalStyles: {
      ".TimelineItem-body .Link--primary": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "gitlab",
    matches: ["gitlab.com", "*.gitlab.io"],
    mainFrameSelector: "main, #content-body",
    additionalExcludeSelectors: ["pre", "code", ".code", ".file-holder", ".commit-sha-group"],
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
      "[data-testid='search-post-with-content-preview']",
      "[data-testid='search-post-unit']",
      "[data-testid='sdui-post-unit']",
      "[data-testid='post-content-preview']",
      "[data-testid='search-post-content']",
      "[data-testid='search-snippet']",
      "[data-testid='search-comment-unit']",
      "[data-testid='search-comment-content']",
      "[id*='-post-rtjson-content']",
      ".rendered-rtjson",
      "search-telemetry-tracker p",
      "shreddit-post [slot='text-body']",
      "shreddit-post p",
      "faceplate-batch .md",
      ".RichTextJSON-root",
      ".usertext-body",
      ".title > a",
    ],
    removeExcludeSelectors: [".text-neutral-content-weak"],
    additionalExcludeSelectors: [
      "[slot='authorName']",
      "faceplate-timeago",
      "time",
      "faceplate-screen-reader-content",
      ".sr-only",
      "shreddit-comment-action-row",
      "faceplate-hovercard",
      "[data-testid='search-counter-row']",
      "shreddit-post-overflow-menu",
      "pre",
      "code",
    ],
    additionalStayOriginalSelectors: [
      "[slot='authorName']",
      "[data-testid='subreddit-name']",
      "a[href^='/u/']",
      "a[href^='/user/']",
    ],
    paragraphMinTextCount: 2,
    waitForSelectors: [
      "shreddit-post, [data-testid='post-title-text'], [data-testid='search-post-with-content-preview'], [data-testid='post_author_link'], .thing",
    ],
    waitForSelectorsTimeout: 1500,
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
    mainFrameSelector: "main[role='main'], main",
    additionalSelectors: [
      "[data-testid='tweetText']",
      "[data-testid='cardPoll']",
      "[data-testid='UserDescription']",
      "[data-testid='card.wrapper'] span",
      "[data-testid='tweet-text-show-more-link']",
      "article div[dir='auto'].whitespace-pre-wrap.letterforms-chirp",
      "[data-navigation-stop] > article > article > div > div > div > div[dir='auto'].text-body.text-primary.whitespace-pre-wrap",
      "[data-slot='embedded-tweet-frame'] article div[dir='auto'].text-body.text-primary.whitespace-pre-wrap",
    ],
    removeSelectors: [
      "[data-testid='tweet'] .css-175oi2r span",
      "span[class='css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3 r-n6v787 r-1cwl3u0']",
    ],
    additionalExcludeSelectors: [
      "[data-testid='User-Name']",
      "[data-testid='Tweet-User-Avatar'] + div",
      "[data-testid='tweet'] [role='link'] .r-1wbh5a2.r-dnmrzs",
      "[data-testid='tweet'] div:has([data-testid='Tweet-User-Avatar']):has(time):not(:has([data-testid='tweetText'], [data-testid='tweetPhoto'], [data-testid='videoPlayer'], [data-testid='card.wrapper']))",
      "[data-testid='tweet'] div:has([data-testid^='UserAvatar-Container-']):has(time):not(:has([data-testid='tweetText'], [data-testid='tweetPhoto'], [data-testid='videoPlayer'], [data-testid='card.wrapper']))",
      "[data-testid='tweet'] div:has([data-testid^='UserAvatar-Container-']):not(:has([data-testid='tweetText'], [data-testid='tweetPhoto'], [data-testid='videoPlayer'], [data-testid='card.wrapper'], [role='link']))",
      "[data-testid='tweet'] div:has(img[src*='profile_images']):has(time):not(:has([data-testid='tweetText'], [data-testid='tweetPhoto'], [data-testid='videoPlayer'], [data-testid='card.wrapper']))",
      "article[data-testid='tweet'] [role='group']",
      "[data-testid='reply']",
      "[data-testid='retweet']",
      "[data-testid='unretweet']",
      "[data-testid='like']",
      "[data-testid='unlike']",
      "[data-testid='bookmark']",
      "[data-testid='removeBookmark']",
      "[data-testid='app-text-transition-container']",
      "[id$='-author']",
      "[id$='-social']",
      "[id$='-counts']",
      ".x-middot-group",
      "[data-anchor-to-hovered-child]",
      "[data-slot='embedded-tweet-frame'] .truncate",
      "[data-engagement-action]",
      "button.x-engagement-button",
      ".x-animated-count-visual",
      "article [role='group']",
      "time",
    ],
    additionalStayOriginalSelectors: ["[data-testid='User-Name']", ".x-middot-group", "a[href^='/']"],
    likePreSelectors: [
      "[data-testid='tweetText']",
      "[data-testid='tweetText'] *",
      "[data-testid='longformRichTextComponent'] .longform-unstyled span[data-text]",
      "article div[dir='auto'].whitespace-pre-wrap.letterforms-chirp",
    ],
    additionalInjectedCss: [
      "[data-slot='embedded-tweet-frame'] .line-clamp-5:has(.bf-translate-wrapper:not(.bf-loading-wrapper)) { -webkit-line-clamp: unset !important; line-clamp: unset !important; }",
    ],
    isTransformPreTagNewLine: true,
    advanceTransformPreTagNewLine: true,
  },
  {
    id: "youtube-web",
    matches: ["youtube.com", "*.youtube.com"],
    mainFrameSelector: "#content, #primary, ytd-watch-flexy, ytd-browse",
    additionalSelectors: [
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
    additionalLikePreSelectors: [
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
    id: "twitch",
    matches: ["twitch.tv", "*.twitch.tv"],
    mainFrameSelector:
      "main, .stream-chat, .chat-room, .video-chat, .video-chat__message-list-wrapper, [data-a-target='chat-room-content'], .seventv-chat-list",
    additionalExcludeSelectors: [
      ".persistent-player",
      ".chat-line__username-container",
      ".chat-line__no-background span[aria-hidden=true]",
      "[data-a-target=animated-channel-viewers-count]",
      ".live-time",
      ".chat-author__display-name",
      ".video-chat__message-author",
      ".chat-line__timestamp",
      ".chat-line__icons",
      ".seventv-chat-user",
    ],
    additionalStayOriginalSelectors: [
      "[data-a-target='chat-message-mention']",
      ".mention-fragment",
      ".chat-line__message--emote-button",
      ".chat-line__message--emote",
      ".seventv-emote",
    ],
    additionalAtomicBlockSelectors: [
      "[data-a-target='chat-line-message-body']",
      ".seventv-chat-message-body",
    ],
    observeUrlChange: true,
    urlChangeDelay: 1200,
  },
  {
    id: "wikipedia",
    matches: ["*.wikipedia.org", "*.wiktionary.org", "*.wikibooks.org"],
    mainFrameSelector: "#content, #bodyContent",
    additionalExcludeSelectors: [
      ".mw-editsection", ".mw-cite-backlink", "#p-lang-btn", "#right-navigation",
      "#p-associated-pages", ".vector-header", ".lazy-image-placeholder",
      ".interlanguage-link", ".mw-interlanguage-selector", ".vector-dropdown-content",
      "math", "code", "pre",
    ],
    additionalStayOriginalSelectors: [".chemf", ".mwe-math-element", "[role='math']", ".nowrap", ".reference"],
  },
  {
    id: "liquipedia",
    matches: ["liquipedia.net", "*.liquipedia.net"],
    mainFrameSelector: "#bodyContent, .mw-body",
    additionalExcludeSelectors: [".carousel-item", ".mw-editsection", "code", "pre"],
    additionalStayOriginalSelectors: [".flag"],
  },
  {
    id: "arxiv",
    matches: ["arxiv.org", "ar5iv.labs.arxiv.org"],
    mainFrameSelector: "#abs, article, main",
    additionalExcludeSelectors: ["math", ".ltx_Math", ".ltx_equation", ".ltx_equationgroup", ".MathJax", "mjx-container", "pre", "code"],
  },
  {
    id: "hackernews",
    matches: ["news.ycombinator.com"],
    mainFrameSelector: "#hnmain",
    additionalSelectors: [".titleline > a", ".commtext", ".toptext"],
    additionalExcludeSelectors: [".sitebit", ".hnuser", ".age", ".score", "code", "pre"],
  },
  {
    id: "stackoverflow",
    matches: ["stackoverflow.com", "*.stackexchange.com", "superuser.com", "serverfault.com", "askubuntu.com"],
    mainFrameSelector: "#mainbar",
    additionalExcludeSelectors: ["pre", "code", ".post-tag", ".user-details", ".relativetime"],
    additionalGlobalStyles: {
      ".s-post-summary--content-excerpt": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "mdn",
    matches: ["developer.mozilla.org"],
    mainFrameSelector: "main#content",
    additionalExcludeSelectors: ["pre", "code", ".code-example", ".bc-table"],
  },
  {
    id: "medium",
    matches: ["medium.com", "*.medium.com", "towardsdatascience.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["pre", "code"],
  },
  {
    id: "substack",
    matches: ["*.substack.com", "substack.com"],
    mainFrameSelector: "article, .post, main",
    additionalExcludeSelectors: ["pre", "code"],
    additionalGlobalStyles: {
      ".reader2-clamp-lines": "max-height: unset; -webkit-line-clamp: unset;",
      "[class*='clamp-']": "max-height: unset; -webkit-line-clamp: unset;",
    },
  },
  {
    id: "devto",
    matches: ["dev.to"],
    mainFrameSelector: "article, #main-content",
    additionalExcludeSelectors: ["pre", "code", ".crayons-tag"],
  },
  {
    id: "lobsters",
    matches: ["lobste.rs"],
    mainFrameSelector: "#inside",
    additionalExcludeSelectors: [".domain", ".byline", ".tag", "code", "pre"],
  },
  {
    id: "huggingface",
    matches: ["huggingface.co"],
    mainFrameSelector: "main",
    additionalExcludeSelectors: ["pre", "code", ".font-mono"],
  },
  {
    id: "npm-pypi",
    matches: ["www.npmjs.com", "npmjs.com", "pypi.org"],
    mainFrameSelector: "main, #readme, .project-description",
    additionalExcludeSelectors: ["pre", "code", ".package-name"],
  },
  {
    id: "notion",
    matches: ["www.notion.so", "notion.so", "*.notion.site"],
    mainFrameSelector: ".notion-page-content, main",
    additionalExcludeSelectors: [".notion-code-block", "code", "pre"],
  },
  {
    id: "discord",
    matches: ["discord.com"],
    mainFrameSelector: "main, [class*='chatContent']",
    additionalSelectors: ["[id^='message-content-']"],
    additionalExcludeSelectors: ["pre", "code", "[class*='username']"],
    additionalLikePreSelectors: ["[id^='message-content-']"],
    isTransformPreTagNewLine: true,
  },
  {
    id: "slack",
    matches: ["app.slack.com"],
    mainFrameSelector: ".c-virtual_list__scroll_container",
    additionalSelectors: [".p-rich_text_section"],
    additionalExcludeSelectors: ["pre", "code", ".c-mrkdwn__code"],
  },
  {
    id: "telegram",
    matches: ["web.telegram.org"],
    mainFrameSelector: ".messages-container, .MessageList",
    additionalSelectors: [".text-content", ".translatable-message"],
    additionalExcludeSelectors: ["pre", "code", ".message-time"],
  },
  {
    id: "gmail",
    matches: ["mail.google.com"],
    mainFrameSelector: "div[role='main']",
    additionalExcludeSelectors: ["pre", "code", ".gD", ".g3"],
    additionalGlobalStyles: {
      "[role='listitem'] > div": "height: auto !important; white-space: unset !important;",
    },
  },
  {
    id: "bbc",
    matches: ["www.bbc.com", "www.bbc.co.uk"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time"],
  },
  {
    id: "nytimes",
    matches: ["www.nytimes.com", "nytimes.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time"],
  },
  {
    id: "reuters",
    matches: ["www.reuters.com", "reuters.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time"],
  },
  {
    id: "guardian",
    matches: ["www.theguardian.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time"],
  },
  {
    id: "verge-techcrunch",
    matches: ["www.theverge.com", "techcrunch.com", "arstechnica.com", "www.wired.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time", "pre", "code"],
  },
  {
    id: "bloomberg-wsj",
    matches: ["www.bloomberg.com", "www.wsj.com", "www.ft.com", "www.economist.com"],
    mainFrameSelector: "article, main",
    additionalExcludeSelectors: ["time"],
  },
  {
    id: "quora",
    matches: ["www.quora.com", "*.quora.com"],
    mainFrameSelector: "main, .q-box",
    additionalExcludeSelectors: ["pre", "code"],
    additionalGlobalStyles: {
      ".qu-truncateLines--3": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "producthunt",
    matches: ["www.producthunt.com"],
    mainFrameSelector: "main",
    additionalExcludeSelectors: ["code", "pre"],
    additionalGlobalStyles: {
      "h5 + p": "height: unset;",
      ".noOfLines-1, .noOfLines-2, .noOfLines-3": "-webkit-line-clamp: unset;",
    },
  },
  {
    id: "docs-frameworks",
    matches: ["*.readthedocs.io", "*.gitbook.io", "docs.python.org", "doc.rust-lang.org", "go.dev"],
    mainFrameSelector: "main, article, .document, .markdown-section",
    additionalExcludeSelectors: ["pre", "code", ".highlight", ".headerlink"],
  },
  {
    id: "linear-jira-confluence",
    matches: ["linear.app", "*.atlassian.net"],
    mainFrameSelector: "main, #main-content, [data-testid='issue.views.issue-base.foundation.summary.heading']",
    additionalExcludeSelectors: ["pre", "code", ".code-block"],
  },
];

function isPlainObject(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function mergeSiteRules(base, ...overrides) {
  const result = {};
  const coreExcludeSet = new Set();
  let coreExcludeList = [];
  const addCoreExclude = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const sig = typeof item === "string" ? item : JSON.stringify(item);
      if (!coreExcludeSet.has(sig)) {
        coreExcludeSet.add(sig);
        coreExcludeList.push(item);
      }
    }
  };
  const removeCoreExclude = (items) => {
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

    if (rule.id === "general" && Array.isArray(rule.excludeSelectors)) {
      addCoreExclude(rule.excludeSelectors);
    }
    if (Array.isArray(rule.coreExcludeSelectors)) {
      addCoreExclude(rule.coreExcludeSelectors);
    }

    for (const [key, value] of Object.entries(rule)) {
      if (
        value === undefined ||
        key === "coreExcludeSelectors" ||
        key in ADDITIONAL_FIELD_MAP ||
        key in REMOVE_FIELD_MAP ||
        key === "additionalMainFrameSelector"
      ) {
        continue;
      }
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

    if (Array.isArray(rule.additionalMainFrameSelector) && rule.additionalMainFrameSelector.length) {
      const addStr = rule.additionalMainFrameSelector.join(", ");
      result.mainFrameSelector = result.mainFrameSelector ? `${result.mainFrameSelector}, ${addStr}` : addStr;
    }

    for (const [key, value] of Object.entries(rule)) {
      const target = ADDITIONAL_FIELD_MAP[key];
      if (!target) continue;
      if (isPlainObject(value)) {
        result[target] = { ...(isPlainObject(result[target]) ? result[target] : {}), ...value };
        continue;
      }
      if (!Array.isArray(value)) continue;
      if (key === "additionalExcludeSelectors") {
        addCoreExclude(value);
      }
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

    for (const [key, value] of Object.entries(rule)) {
      const target = REMOVE_FIELD_MAP[key];
      if (!target || !Array.isArray(value)) continue;
      if (key === "removeExcludeSelectors") {
        removeCoreExclude(value);
      }
      if (!Array.isArray(result[target])) continue;
      const removeSet = new Set(value.map((item) => (typeof item === "string" ? item : JSON.stringify(item))));
      result[target] = result[target].filter((item) => {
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

function escapeRegExp(value) {
  return value.replace(/[\\^$+?.()|[\]{}]/g, "\\$&");
}

function compileStars(value, replacement) {
  // Collapse consecutive wildcards (e.g. "***") to prevent ReDoS catastrophic backtracking
  const normalized = String(value || "").replace(/\*{2,}/g, "*");
  return normalized.split("*").map(escapeRegExp).join(replacement);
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

const GLOB_CACHE = new Map();
const MAX_GLOB_CACHE = 2048;

export function globToRegExp(glob) {
  const key = String(glob || "");
  if (GLOB_CACHE.has(key)) return GLOB_CACHE.get(key);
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
export function getMainDomain(url) {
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

export function isSameMainDomain(urlA, urlB) {
  const a = getMainDomain(urlA);
  const b = getMainDomain(urlB);
  return Boolean(a && b && a === b);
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
          if (patUrl.search && curUrl.search !== patUrl.search) return false;
          if (patUrl.pathname === "/") {
            return lp.endsWith("/") && !patUrl.search ? curUrl.pathname === "/" : true;
          }
          const patPath = patUrl.pathname.replace(/\/+$/, "");
          return curUrl.pathname === patPath || curUrl.pathname.startsWith(`${patPath}/`);
        } catch {}
      }
      return globToRegExp(lp).test(href);
    }
    const cleanBare = lp.replace(/\/+$/, "");
    if (!cleanBare) return false;
    if (cleanBare.startsWith("*.")) {
      const slashIdx = cleanBare.indexOf("/");
      const base = (slashIdx < 0 ? cleanBare.slice(2) : cleanBare.slice(2, slashIdx)).split(":")[0];
      const matchesHost = host === base || host.endsWith(`.${base}`);
      if (slashIdx < 0) return matchesHost;
      if (!matchesHost) return false;
      const tail = cleanBare.slice(slashIdx);
      if (tail.includes("*")) return globToRegExp(`*://${lp}`).test(href);
      try {
        const patUrl = new URL(`https://example.com${lp.slice(slashIdx)}`);
        const curUrl = new URL(lowerHref);
        if (patUrl.search && curUrl.search !== patUrl.search) return false;
        const patPath = patUrl.pathname.replace(/\/+$/, "");
        if (!patPath) return lp.endsWith("/") ? curUrl.pathname === "/" : true;
        return curUrl.pathname === patPath || curUrl.pathname.startsWith(`${patPath}/`);
      } catch {
        return globToRegExp(`*://${lp}`).test(href);
      }
    }
    if (cleanBare.includes("*")) {
      if (cleanBare.includes("/")) {
        return globToRegExp(`*://${lp}`).test(href);
      }
      const normalized = cleanBare.replace(/\*{2,}/g, "*");
      const re = globToRegExp(normalized);
      return re.test(lowerHref) || (host && re.test(host));
    }
    if (cleanBare.includes("/")) {
      try {
        const patUrl = new URL(`https://${lp}`);
        const curUrl = new URL(lowerHref);
        const patHost = patUrl.hostname.toLowerCase();
        if (curUrl.hostname !== patHost && !curUrl.hostname.endsWith(`.${patHost}`)) return false;
        if (patUrl.search && curUrl.search !== patUrl.search) return false;
        const patPath = patUrl.pathname.replace(/\/+$/, "");
        if (!patPath) return lp.endsWith("/") ? curUrl.pathname === "/" : true;
        return curUrl.pathname === patPath || curUrl.pathname.startsWith(`${patPath}/`);
      } catch {}
    }
    if (host && (host === cleanBare || host.endsWith(`.${cleanBare}`))) return true;
    return cleanBare.includes(":") && lowerHref.startsWith(cleanBare);
  });
}

function bestPatternMatchLength(url, patterns) {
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

export function resolveEffectiveTranslationArea(url, config = null, siteRule = null, runtimeOverride = null) {
  if (runtimeOverride === "all" || runtimeOverride === "main") {
    return runtimeOverride;
  }
  const bestAll = bestPatternMatchLength(url, config?.wholePageDomains);
  const bestMain = bestPatternMatchLength(url, config?.mainAreaDomains);
  if (bestAll >= 0 || bestMain >= 0) {
    return bestMain >= bestAll ? "main" : "all";
  }
  if (siteRule?.translationArea === "all" || siteRule?.translationArea === "main") {
    return siteRule.translationArea;
  }
  return config?.translationArea === "main" ? "main" : "all";
}

export function matchesRuleEntry(url, rule, doc = null) {
  if (!rule) return false;
  const hasMatches = Array.isArray(rule.matches) && rule.matches.length > 0;
  const hasSelectorMatches = Array.isArray(rule.selectorMatches) && rule.selectorMatches.length > 0;
  if (!hasMatches && !hasSelectorMatches) return false;
  if (hasMatches && !matchUrlPattern(url, rule.matches)) return false;
  if (rule.excludeMatches?.length && matchUrlPattern(url, rule.excludeMatches)) return false;

  if (hasSelectorMatches) {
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
 * Resolve & merge rules using an explicitly supplied `generatedRules` slice (from SW bootstrap)
 * so content scripts never load the 230KB full corpus.
 */
export function resolveMergedSiteRuleWithGenerated(
  url,
  generatedRules = [],
  { customRules = [], remoteRules = [], doc = null, baseOverrides = {}, includeGeneral = true } = {},
) {
  const genList = Array.isArray(generatedRules) ? generatedRules : [];
  const generatedMatches = genList.filter((r) => matchesRuleEntry(url, r, doc));
  const portedGenerated = generatedMatches.filter((r) => String(r.id || "").startsWith("ported-"));
  const officialGenerated = generatedMatches
    .filter((r) => !String(r.id || "").startsWith("ported-"))
    .reverse();
  const curatedMatches = CURATED_HAND_TUNED_RULES.filter((r) => matchesRuleEntry(url, r, doc));
  const remoteMatches = (Array.isArray(remoteRules) ? remoteRules : []).filter((r) => matchesRuleEntry(url, r, doc));
  const customMatches = (Array.isArray(customRules) ? customRules : []).filter((r) => matchesRuleEntry(url, r, doc));

  const layers = [
    ...portedGenerated,
    ...officialGenerated,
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

export function resolveMergedSiteRule(url, opts = {}) {
  return resolveMergedSiteRuleWithGenerated(url, opts.generatedRules || [], opts);
}

export function findSiteRule(url, customRules = [], remoteRules = [], doc = null, generatedRules = []) {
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

/**
 * Shared security gate for `globalAttributes` / `initialGlobalAttributes` in site rules.
 * Blocks event handlers (`on*`), URL-bearing sinks (`href`, `src`, `srcdoc`, etc.),
 * and CSS/JS injection payloads so remote or third-party rules cannot trigger UXSS.
 */
export function isSafeRuleAttribute(attrName, attrValue = "") {
  const name = String(attrName || "").trim().toLowerCase();
  if (!name || name.startsWith("on")) return false;
  const allowed =
    SAFE_RULE_ATTR_ALLOWLIST.has(name) ||
    /^(?:data|aria)-[a-z0-9_-]+$/.test(name);
  if (!allowed) return false;
  const val = String(attrValue ?? "");
  if (DANGEROUS_ATTR_VALUE_RE.test(val)) return false;
  if (name === "style" && /\burl\s*\(\s*['"]?\s*(?:https?:|\/\/)/i.test(val)) return false;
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
export function validateSiteRules(input, { strict = false } = {}) {
  let parsed = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      return { ok: false, errors: [`Invalid JSON: ${err.message}`], warnings: [] };
    }
  }
  const rules = Array.isArray(parsed) ? parsed : [parsed];
  const errors = [];
  const warnings = [];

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
      if (!KNOWN_RULE_KEYS.has(key)) {
        const msg = `${prefix}.${key}: unknown rule key (check spelling).`;
        warnings.push(msg);
        if (strict) errors.push(msg);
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
          errors.push(`${prefix}.${regexField}: invalid RegExp "${pat}" (${err.message})`);
        }
      }
    }
    for (const objField of ["globalStyles", "additionalGlobalStyles", "initialGlobalAttributes", "additionalInitialGlobalAttributes", "globalAttributes", "mixedMode", "searchEnhancement"]) {
      if (rule[objField] !== undefined && !isPlainObject(rule[objField])) {
        errors.push(`${prefix}.${objField}: must be a plain object.`);
      }
    }
    for (const attrField of ["initialGlobalAttributes", "additionalInitialGlobalAttributes", "globalAttributes"]) {
      if (!isPlainObject(rule[attrField])) continue;
      for (const [sel, attrMap] of Object.entries(rule[attrField])) {
        if (!isPlainObject(attrMap)) {
          errors.push(`${prefix}.${attrField}["${sel}"]: must be an object of attribute pairs.`);
          continue;
        }
        for (const [attrName, attrVal] of Object.entries(attrMap)) {
          if (!isSafeRuleAttribute(attrName, attrVal)) {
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
      "paragraphStableWindow",
      "paragraphStableWindowMs",
    ]) {
      if (rule[numField] === undefined) continue;
      if (!Number.isInteger(rule[numField]) || rule[numField] < 0) {
        errors.push(`${prefix}.${numField}: must be a non-negative integer.`);
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}
