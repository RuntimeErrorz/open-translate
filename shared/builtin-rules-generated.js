/**
 * Auto-generated non-video, non-ebook, non-PDF, non-manga builtin site rules.
 * Ported from Immersive Translate 1.35.4_0 & Open Immersive Translate curated sites.
 * Generated rule count: 231
 */

export const EXTRACTED_GENERAL_DEFAULTS = Object.freeze({
  "excludeRegexps": [
    "(&lt;\\\\/?[a-zA-Z0-9]+(?:[^&gt;]*?)&gt;)",
    "(^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})",
    "(<canvas>)"
  ],
  "mutationExcludeSelectors": [
    "span.highlighter--highlighted",
    "span.highlighter-ext",
    "mark",
    "msreadoutspan",
    "rw-highlight",
    "web-highlight",
    "font.bf-translate-wrapper *",
    "pre",
    "pre code",
    ".uacc-clickable",
    "#immersiveTranslateImgLoading *"
  ],
  "atomicBlockSelectors": [
    "relin-hc",
    "x-p",
    "app-keyword-content"
  ],
  "injectedCss": [
    ".bf-translate-wrapper[dir='rtl'] {text-align: right;display:block!important;}",
    "[dir='rtl'] .bf-translate-wrapper:not([dir]) {text-align:left;direction:ltr;}",
    "[data-bf-translation-dir=rtl] [data-bf-translation-only] {text-align:right;}",
    ".bf-translate-wrapper {word-break:break-word; user-select:text; font-feature-settings:normal;}",
    "[data-bf-state=dual] .bf-translate-block-wrapper-theme-dividingLine::before {display:block;}",
    "[data-bf-position=before] .bf-translate-block-wrapper {display:block!important;}",
    "[data-bf-clamp-unlocked] {scrollbar-width: none;-ms-overflow-style: none;}",
    "[data-bf-clamp-unlocked]::-webkit-scrollbar {display: none;}",
    "table [data-bf-split-divider] {display: none !important;}"
  ],
  "noTranslateRegexp": [
    "^\\d+.+ago$",
    "^\\d+\\s+MIN\\s+READ$",
    "^[\\u200B\\u200C\\u200D\\u2060\\uFEFF]+$",
    "^[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]$",
    "^[a-zA-Z]{1}$",
    "^[•↓ · ]$",
    "<img id=0>",
    "<canvas id=0>",
    "•••"
  ],
  "targetWrapperTag": "font",
  "isTranslateTitle": true,
  "wrapperPrefix": "smart",
  "wrapperSuffix": "smart",
  "isTransformPreTagNewLine": false,
  "likePreSelectors": [
    "pre"
  ],
  "additionalStayOriginalSelectors": [
    "span.katex",
    ".math-block",
    ".MathJax_Preview",
    ".MathJax_Display",
    ".math-container",
    ".MathJax",
    ".MathJax_SVG",
    "math-renderer",
    "[aria-labelledby^=\"MathJax-SVG\"]",
    ".mwe-math-element",
    "em[translate=no]",
    "code[translate=no]",
    "a[translate=no]",
    "b[translate=no]",
    "span.math.inline",
    "span.math.display",
    ".ltx_Math",
    ".mathjax-block",
    ".MathJax_CHTML",
    "kbd",
    "span.pretex-inline",
    "span.math-inline",
    ".reference-citations",
    ".code",
    "[data-test='json-editor']",
    ".jp-CodeMirrorEditor",
    "cds-code-snippet",
    ".interactive-markdown__code",
    "span.variable[translate=no]",
    "#ace-editor",
    "table.processedcode"
  ],
  "paragraphMinTextCount": 2,
  "blockMinTextCount": 24,
  "lineBreakMaxTextCount": 0,
  "excludeSelectors": [
    "[default-translate]"
  ],
  "additionalExcludeSelectors": [
    "[contenteditable=\"true\"]",
    ".uacc-clickable",
    "#monica-content-root",
    "#bf-translate-popup",
    "#bf-translate-float-ball",
    ".social-share",
    ".post__footer",
    ".share-nav",
    ".o-share",
    "[data-toolbar=share]",
    "rp",
    "rt",
    ".prism-code",
    ".enlighter-code",
    ".rc-CodeBlock",
    "[role=code]",
    "#omni-extension",
    ".omni-item",
    "div[data-paste-markdown-skip]",
    "table.highlight",
    "div[class^=codeBlockContent]",
    "div[class^=codeBlockLines]",
    "div[class^=token-line]",
    "#liuchan-window > .liuchan-container > *",
    ".material-icons",
    "material-icon",
    "i.fa",
    "i[class^=fa-]",
    ".imt-notranslate",
    ".notranslate",
    "[translate=no]",
    ".navmenu-container",
    ".google-symbols",
    "span[class^=material-symbols-]",
    "h1 br",
    "h2 br",
    "h3 br",
    "h4 br",
    ".easyscholar-ranking",
    "time",
    ".countdown",
    ".visuallyhidden",
    ".sider-search-inner.gpt-light",
    "#stageTime",
    ".example-header",
    "times",
    "[value=ka]"
  ],
  "excludeTags": [
    "TITLE",
    "LINK",
    "SCRIPT",
    "STYLE",
    "TEXTAREA",
    "SVG",
    "G",
    "NOSCRIPT",
    "BASE",
    "PRE",
    "KBD",
    "WBR",
    "RT",
    "RP",
    "META",
    "MATH",
    "TTS-SENTENCE",
    "AIO-CODE",
    "RELIN-TARGET",
    "DATETIME"
  ],
  "stayOriginalTags": [
    "CODE",
    "TT",
    "IMG",
    "SUP",
    "SUB",
    "SAMP",
    "math",
    "semantics",
    "mrow",
    "mo",
    "mfrac",
    "msup",
    "mi",
    "mn",
    "msqrt",
    "d-math"
  ],
  "inlineTags": [
    "A",
    "ABBR",
    "FONT",
    "ACRONYM",
    "B",
    "INS",
    "DEL",
    "RUBY",
    "RP",
    "RB",
    "BDO",
    "MARK",
    "BIG",
    "RT",
    "NOBR",
    "CITE",
    "DFN",
    "EM",
    "I",
    "LABEL",
    "Q",
    "S",
    "SMALL",
    "SPAN",
    "STRONG",
    "SUB",
    "SUP",
    "U",
    "KBD",
    "TT",
    "VAR",
    "IMG",
    "CODE",
    "SCRIPT",
    "STYLE",
    "LINK",
    "TIME",
    "META",
    "WBR",
    "RELIN-HC",
    "RELIN-HIGHLIGHT",
    "RELIN-ORIGIN",
    "RELIN-TARGET",
    "XQDD_HIGHLIGHT_NEW_WORD",
    "RW-HIGHLIGHT",
    "HYPOTHESIS-HIGHLIGHT"
  ],
  "extraInlineSelectors": [
    "p a span",
    "article a span",
    "p > span a span",
    "a[data-testid=\"Link\"] span"
  ],
  "extraBlockSelectors": [
    "turbo-frame",
    "readme-toc",
    "#hs_cos_wrapper_post_body",
    "option",
    "ul > li",
    "label",
    "button",
    "[class*='menu-button']",
    "br",
    ".xt-google-domain-link-metrics"
  ],
  "allBlockTags": [
    "BODY",
    "HGROUP",
    "CONTENT",
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "DETAILS",
    "BLOCKQUOTE",
    "SELECT",
    "OPTION",
    "CANVAS",
    "DD",
    "DL",
    "DT",
    "FIELDSET",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "HEADER",
    "FORM",
    "HR",
    "MAIN",
    "SUMMARY",
    "NAV",
    "NOSCRIPT",
    "PRE",
    "SECTION",
    "TABLE",
    "TFOOT",
    "UL",
    "VIDEO",
    "P",
    "DIV",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "LI",
    "OL",
    "BR",
    "PICTURE",
    "TBODY",
    "TR",
    "TD",
    "TH",
    "SOURCE",
    "C-WIZ",
    "BUTTON",
    "TURBO-FRAME",
    "README-TOC"
  ]
});

export const GENERATED_SITE_RULES = Object.freeze([
  {
    "id": "ported-google",
    "category": "search",
    "matches": [
      "*://*.google.*/*"
    ],
    "excludeSelectors": [
      "#gb",
      "#SIvCob"
    ],
    "isTransformPreTagNewLine": true,
    "additionalInjectedCss": [
      ".scSearchSearch_results_listSearchresultslistsnippet { -webkit-line-clamp:unset;}"
    ],
    "additionalExtraInlineSelectors": [
      "ms-cmark-node > strong > ms-cmark-node",
      "p ms-cmark-node",
      "span > button"
    ],
    "additionalAtomicBlockSelectors": [
      "p ms-cmark-node"
    ],
    "additionalExcludeSelectors": [
      ".o_35",
      "[style*='Google Symbols']",
      "md-icon-button",
      ".material-symbols-outlined",
      ".cfc-result-card-table",
      ".material-symbols",
      ".gemini-large-text__overlay",
      "code",
      "view-line",
      "#modelSelector",
      ".leaderboard-content",
      "#selected-count",
      "#selected-cat",
      ".GmuOkf,.d8aLif,.JYW4cc"
    ]
  },
  {
    "id": "ported-bing",
    "category": "search",
    "matches": [
      "*://*.bing.com/*"
    ],
    "extraInlineSelectors": [
      "a",
      "i"
    ],
    "additionalExcludeSelectors": [
      ".tptxt"
    ]
  },
  {
    "id": "ported-duckduckgo",
    "category": "search",
    "matches": [
      "*://duckduckgo.com/*",
      "*://*.duckduckgo.com/*"
    ]
  },
  {
    "id": "ported-google-scholar",
    "category": "search",
    "matches": [
      "*://scholar.google.*/*"
    ],
    "wrapperPrefix": "\n",
    "selectors": [
      "h3 a[data-clk]",
      "div.gs_rs",
      "td a.gsc_a_at",
      "td div.gs_gray:last-of-type",
      "div.gsc_oci_value",
      "#gs_opinion",
      ".gs_rt",
      ".gsh_csp",
      ".gs_fma_wpr",
      "#gs_as_hp_main"
    ],
    "extraInlineSelectors": [
      "br"
    ],
    "atomicBlockSelectors": [
      "h3 a[data-clk]"
    ]
  },
  {
    "id": "ported-brave-search",
    "category": "search",
    "matches": [
      "*://search.brave.com/*"
    ]
  },
  {
    "id": "ported-you-search",
    "category": "search",
    "matches": [
      "*://you.com/search*"
    ],
    "excludeMatches": [
      "https://followin.io/*"
    ],
    "selectorMatches": [
      "#plugin-product-comment",
      ".plugin-product-comment-collections",
      "[class*='line-clamp-']"
    ],
    "additionalInjectedCss": [
      ".side_list a,.title a,.tit,.item-title {-webkit-line-clamp:unset!important;height:unset!important;}",
      "details {height:unset!important;}",
      ".product-title {height:unset!important;-webkit-line-clamp:unset!important;}",
      ".plugin-product-comment-content {height:unset!important;-webkit-line-clamp:unset!important;}",
      "div.jdd-product-info-box {height:unset!important;}",
      "span.hotData-text { -webkit-line-clamp: unset !important; line-clamp: unset !important;}",
      "div.line-clamp-4 { -webkit-line-clamp: unset; max-height: unset;}",
      "[class*='titleTypography'] {-webkit-line-clamp: unset !important;}",
      ".div-text-line-three { -webkit-line-clamp: unset; max-height: unset;}",
      ".data-title { -webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".paper-title,.search-result-abstract.folded,.list-group-item-mod h5 { -webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".kb-advanced-heading-link,.limited-text { -webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".entry-card-title,.entry-card-snippet { -webkit-line-clamp: unset!important; max-height: unset!important;}",
      "span.line-clamp-2 { -webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".css-1yo0yr8 {-webkit-line-clamp: unset!important; max-height: unset!important;}",
      "[class*='line-clamp-'],[class*='line-clamp-'] font {white-space:unset!important;-webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".product-card__brand-wrap {white-space:unset;}",
      ".card-recommend-oneImg article h4 {max-height:unset;-webkit-line-clamp:unset;}",
      ".description__4cb8a {max-height:unset;-webkit-line-clamp:unset;}",
      ".link-container {height:unset!important;-webkit-line-clamp:unset!important;}",
      ".plugin-desc {max-height:unset;-webkit-line-clamp:unset;}",
      "[style*='max-height'] {max-height:unset!important;}",
      "[data-hero-proof] .hero-proof-stage,[data-hero-proof] .hero-proof-panel:not([hidden]){height:auto!important;display:grid!important;}[data-hero-proof] .hero-proof-panel,[data-hero-proof] .hero-proof-layer,[data-hero-proof] .hero-proof-canvas{position:relative!important;grid-area:1/1!important;}[data-hero-proof] .hero-proof-canvas>article{height:auto!important;min-height:var(--proof-card-h);}[data-hero-proof] .proof-polish footer{flex-wrap:wrap!important;}",
      ".why-pm-lines > li > .bf-translate-wrapper {grid-column:2;}"
    ],
    "additionalExcludeSelectors": [
      "[class*='paper-author'],[class*='paper-info']"
    ]
  },
  {
    "id": "ported-kagi",
    "category": "search",
    "matches": [
      "*://kagi.com/*"
    ]
  },
  {
    "id": "ported-baidu",
    "category": "search",
    "matches": [
      "*://www.baidu.com/*"
    ]
  },
  {
    "id": "ported-github",
    "category": "developer",
    "matches": [
      "*://github.com/*",
      "*://*.github.com/*"
    ],
    "excludeMatches": [
      "https://github.com/*/*/settings",
      "https://github.com/*/*/settings/*",
      "https://github.com/settings/*",
      "https://github.com/sponsors/*",
      "https://github.com/readme/*",
      "https://github.com/readme/",
      "https://github.com/features/*",
      "https://github.com/codespaces",
      "https://github.com/customer-stories/*",
      "https://github.com/signup",
      "https://github.com/login",
      "https://github.com/marketplace",
      "https://github.com/github-copilot*",
      "https://github.com/collections*",
      "https://github.com/resources/events*",
      "https://github.com/pricing*"
    ],
    "mutationExcludeSelectors": [
      ".react-blob-sticky-header *"
    ],
    "selectors": [
      "h1",
      "[aria-label=Issues] .markdown-title",
      "[aria-labelledby=discussions-list] .markdown-title",
      "h3 .markdown-title",
      ".markdown-body",
      ".Layout-sidebar p",
      "div > span.search-match",
      "li.repo-list-item p",
      "#responsive-meta-container p",
      "article p",
      "feed-container article ul li a span",
      "feed-container article .FormControl-caption",
      "div.repo-description p",
      "[itemprop=description]",
      ".integrations-auth-wrapper",
      ".new-feed-onboarding-notice",
      "article section[aria-label='card content'] > div > div > div  > div:nth-child(2)",
      ".js-notice h2, .js-notice p",
      ".TimelineItem-body a span, .TimelineItem-body a div, .TimelineItem-body form span, .TimelineItem-body form div",
      "[role=\"navigation\"] p",
      "[data-testid=\"commit-row-item\"] h4",
      ".font-mktg",
      ".search-title,.search-match",
      ".pinned-item-desc",
      "#repo-content-turbo-frame .markdown-title",
      "[app-name='blackbird-search'] [data-hpc='true']",
      ".topic-box > a > p:nth-of-type(2)",
      "main a[href^='/topics/'] > p",
      "[data-testid=\"listitem-title-link\"]",
      "#repo-content-turbo-frame p",
      "#repo-content-turbo-frame h4",
      "[aria-label=\"card content\"] .flex-column > div:nth-child(2)",
      "[class*=TitleHeader]",
      ".bpDald",
      ".discussion-title",
      ".copilotPreview__footer",
      ".heading-element",
      ".js-feed-item-component h3 a[data-hovercard-type=pull_request]",
      "[aria-labelledby=outline-id] nav",
      "[data-testid='issue-pr-title-link']",
      "[data-testid='issue-listitem-title-link']",
      "div.user-profile-bio",
      "div.news > div.js-notice",
      "#memex-project-view-root a [class^='prc-Text-Text']",
      "[class^=OverviewContent] [class*=DirectoryRichtextContent]",
      "[id^=pullrequestreview]",
      "[class^='ChatMessage']",
      "a[data-hovercard-type='issue']",
      "[class*=prc-FormControl] > [class*=prc-Text], [class*=prc-FormControl] [class*=prc-FormControl-LabelContainer] [class*=prc-Text]",
      "[data-testid='beginners-playlist-section']",
      "[data-testid='getting-started-checklist-section']",
      "[data-testid='docs-section']",
      "[data-testid='recommendations-section']",
      ".Layout-main react-partial pre",
      ".feed-item-content section[data-view-component] [class='flex-1 d-flex flex-column'] div:nth-child(2)",
      "#org-new-form",
      ".trial-info-large",
      ".dfd-trial__container-form",
      "dialog-helper",
      ".blankslate-heading",
      "main .blankslate.blankslate-narrow > h3",
      "main .blankslate.blankslate-narrow > p",
      ".activity-overview-box",
      "#spaces-list",
      "[class*='ContentView-module__serviceDescription']",
      ".BannerDescription",
      "copilot-user-settings",
      "h2:has(~ copilot-user-settings)",
      "div:has(~ copilot-user-settings)",
      "[class='f4 color-fg-muted col-md-6 mx-auto']",
      "[class='col-lg-9 position-relative pr-lg-5 mb-6 mr-lg-5']",
      "[class*='IssueIndexPage-module__middlePaneGrid'] div[class='p-4 text-center rounded-2 border color-border-muted']",
      "[class*='ModelsPlaygroundRoute-module__playgroundContainer']",
      "article [class='f6 color-fg-muted mt-1']"
    ],
    "atomicBlockSelectors": [
      "[itemprop=description]"
    ],
    "extraInlineSelectors": [
      "g-emoji",
      "a.anchor"
    ],
    "stayOriginalTags": [
      "CODE",
      "TT",
      "G-EMOJI",
      "IMG",
      "SUP",
      "SUB"
    ],
    "enableRichTranslate": false,
    "isTransformPreTagNewLine": true,
    "additionalInjectedCss": [
      ".bpDald,.discussion-title {-webkit-line-clamp:unset!important;}",
      "li>div[class*='Box-sc'],div[class*='Box-sc']>button[class*='prc-Token-TokenBase'],li[class*='card-label-module']>button[class*='prc-Token-TokenBase'] {height:unset!important;}",
      "#memex-project-view-root [class*=table-row__StyledTableRow-sc],#memex-project-view-root [class*=base-cell-module__Box] {height:unset!important;}",
      "[class*='GridCard-module__description'] {-webkit-line-clamp: unset;}"
    ],
    "additionalExcludeSelectors": [
      "[data-test-selector='commit-tease-commit-message']",
      "[data-test-selector='create-branch.developmentForm']",
      "div.Box-header.position-relative",
      "div.blob-wrapper-embedded",
      "div.Box.Box--condensed.my-2",
      "div.jp-CodeCell",
      "[aria-label=\"Account\"] .markdown-title",
      ".js-repos-container .markdown-title",
      "a.anchor",
      "div.file-navigation + div.Box",
      "[data-testid^='breadcrumbs']",
      "[data-ga-click*=Star]",
      ".markdown-body h3",
      "div.vcard-names-container",
      "div.js-disable-context-menu",
      ".BorderGrid-cell a[role='link']",
      ".BorderGrid-cell .topic-tag-link",
      "table[class*='Table-module__Box']",
      ".author,.assignee",
      ".blob-code",
      ".timeline-comment-header",
      ".review-thread-reply",
      ".codeRepository",
      "[title='Label: Private']",
      "[aria-label*='language']:not(li:has([data-testid='issue-listitem-title-link']))",
      ".js-suggested-changes-blob.diff-view",
      "h1[data-component=PH_Title] span[class*='issueNumberText']",
      "[data-testid=list-row-repo-name-and-number]"
    ],
    "additionalExtraBlockSelectors": [
      "bdi"
    ],
    "additionalStayOriginalSelectors": [
      ".issue-link",
      ".markdown-body a[data-hovercard-type]"
    ]
  },
  {
    "id": "ported-github-blog",
    "category": "developer",
    "matches": [
      "*://github.blog/*"
    ],
    "injectedCss": [
      "font {word-break: break-all !important;}"
    ]
  },
  {
    "id": "ported-stackoverflow",
    "category": "developer",
    "matches": [
      "*://stackoverflow.com/*",
      "*://*.stackoverflow.com/*"
    ],
    "paragraphMinTextCount": 4,
    "additionalExtraBlockSelectors": [
      "span.comment-copy"
    ],
    "additionalExcludeSelectors": [
      ".votecell",
      "header",
      "#footer",
      "#question-header + div",
      "div.postcell div.mb0",
      "div[id^=comments-link-]",
      "#answers-header",
      ".new-post-login",
      ".form-submit",
      "a[href='/questions/ask']",
      "#left-sidebar",
      "a.comment-user",
      "span.comment-date",
      "div.s-prose.js-post-body + div",
      ".bottom-notice",
      "div[data-campaign-name=stk]",
      ".s-post-summary--stats",
      ".s-post-summary--meta"
    ]
  },
  {
    "id": "ported-stackexchange",
    "category": "developer",
    "matches": [
      "*://*.stackexchange.com/*",
      "*://superuser.com/*",
      "*://askubuntu.com/*",
      "*://serverfault.com/*"
    ],
    "paragraphMinTextCount": 4,
    "additionalExtraBlockSelectors": [
      "span.comment-copy"
    ],
    "additionalExcludeSelectors": [
      ".votecell",
      "header",
      "#footer",
      "#question-header + div",
      "div.postcell div.mb0",
      "div[id^=comments-link-]",
      "#answers-header",
      ".new-post-login",
      ".form-submit",
      "a[href='/questions/ask']",
      "#left-sidebar",
      "a.comment-user",
      "span.comment-date",
      "div.s-prose.js-post-body + div",
      ".bottom-notice",
      "div[data-campaign-name=stk]",
      ".s-post-summary--stats",
      ".s-post-summary--meta"
    ]
  },
  {
    "id": "ported-hacker-news",
    "category": "developer",
    "matches": [
      "*://news.ycombinator.com/*"
    ]
  },
  {
    "id": "ported-mdn",
    "category": "developer",
    "matches": [
      "*://developer.mozilla.org/*"
    ]
  },
  {
    "id": "ported-python-docs",
    "category": "developer",
    "matches": [
      "*://docs.python.org/*"
    ]
  },
  {
    "id": "ported-npm",
    "category": "developer",
    "matches": [
      "*://www.npmjs.com/*",
      "*://npmjs.com/*"
    ]
  },
  {
    "id": "ported-pypi",
    "category": "developer",
    "matches": [
      "*://pypi.org/*"
    ]
  },
  {
    "id": "ported-huggingface",
    "category": "developer",
    "matches": [
      "*://huggingface.co/*"
    ],
    "additionalInjectedCss": [
      ".line-clamp-2,h2 {-webkit-line-clamp:unset;max-height:unset;}"
    ],
    "additionalExcludeSelectors": [
      "thead",
      "ul.text-base",
      "div.absolute.truncate",
      "nav",
      "ul[class*='dark:border-gray-800']",
      "div[class*='from-gray-100-to-white']"
    ]
  },
  {
    "id": "ported-openai-docs",
    "category": "developer",
    "matches": [
      "*://platform.openai.com/docs*"
    ]
  },
  {
    "id": "ported-anthropic-docs",
    "category": "developer",
    "matches": [
      "*://docs.anthropic.com/*"
    ]
  },
  {
    "id": "ported-android-developers",
    "category": "developer",
    "matches": [
      "*://developer.android.com/*",
      "*://developer.android.google.cn/*"
    ]
  },
  {
    "id": "ported-microsoft-learn",
    "category": "developer",
    "matches": [
      "*://learn.microsoft.com/*"
    ],
    "additionalExcludeSelectors": [
      ".mc-video--text-track"
    ],
    "additionalMutationExcludeSelectors": [
      ".mc-video--text-track *"
    ]
  },
  {
    "id": "ported-epic-developers",
    "category": "developer",
    "matches": [
      "*://dev.epicgames.com/*"
    ],
    "additionalExcludeSelectors": [
      ".vjs-poster"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-poster *"
    ]
  },
  {
    "id": "ported-freecodecamp",
    "category": "developer",
    "matches": [
      "*://www.freecodecamp.org/*"
    ],
    "additionalExcludeSelectors": [
      ".monaco-mouse-cursor-text",
      ".challenge-preview"
    ]
  },
  {
    "id": "ported-git-scm",
    "category": "developer",
    "matches": [
      "*://git-scm.com/*"
    ],
    "additionalStayOriginalSelectors": [
      "em"
    ]
  },
  {
    "id": "ported-vercel",
    "category": "developer",
    "matches": [
      "*://vercel.com/*",
      "*://*.vercel.com/*"
    ],
    "additionalExcludeSelectors": [
      "[class^=fade-in-words]"
    ]
  },
  {
    "id": "ported-tanstack",
    "category": "developer",
    "matches": [
      "*://tanstack.com/*",
      "*://*.tanstack.com/*"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-button-portal].absolute",
      "[data-button-portal].absolute *"
    ]
  },
  {
    "id": "ported-radix-ui",
    "category": "developer",
    "matches": [
      "*://www.radix-ui.com/*"
    ]
  },
  {
    "id": "ported-stripe-docs",
    "category": "developer",
    "matches": [
      "*://docs.stripe.com/*"
    ],
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper {display: inline !important;}"
    ]
  },
  {
    "id": "ported-cloudflare-docs",
    "category": "developer",
    "matches": [
      "*://developers.cloudflare.com/*"
    ]
  },
  {
    "id": "ported-aws-docs",
    "category": "developer",
    "matches": [
      "*://docs.aws.amazon.com/*"
    ]
  },
  {
    "id": "ported-azure-docs",
    "category": "developer",
    "matches": [
      "*://learn.microsoft.com/azure/*"
    ]
  },
  {
    "id": "ported-kubernetes-docs",
    "category": "developer",
    "matches": [
      "*://kubernetes.io/docs/*"
    ]
  },
  {
    "id": "ported-docker-docs",
    "category": "developer",
    "matches": [
      "*://docs.docker.com/*"
    ]
  },
  {
    "id": "ported-rust-docs",
    "category": "developer",
    "matches": [
      "*://doc.rust-lang.org/*"
    ]
  },
  {
    "id": "ported-go-docs",
    "category": "developer",
    "matches": [
      "*://go.dev/doc*",
      "*://pkg.go.dev/*"
    ]
  },
  {
    "id": "ported-react-docs",
    "category": "developer",
    "matches": [
      "*://react.dev/*"
    ]
  },
  {
    "id": "ported-vue-docs",
    "category": "developer",
    "matches": [
      "*://vuejs.org/*",
      "*://*.vuejs.org/*"
    ]
  },
  {
    "id": "ported-svelte-docs",
    "category": "developer",
    "matches": [
      "*://svelte.dev/*"
    ]
  },
  {
    "id": "ported-nextjs-docs",
    "category": "developer",
    "matches": [
      "*://nextjs.org/docs*",
      "*://nextjs.org/learn*"
    ]
  },
  {
    "id": "ported-vite-docs",
    "category": "developer",
    "matches": [
      "*://vite.dev/*",
      "*://vitejs.dev/*"
    ]
  },
  {
    "id": "ported-node-docs",
    "category": "developer",
    "matches": [
      "*://nodejs.org/docs*",
      "*://nodejs.org/api/*"
    ]
  },
  {
    "id": "ported-twitter",
    "category": "social",
    "matches": [
      "*://twitter.com/*",
      "*://*.twitter.com/*",
      "*://x.com/*",
      "*://*.x.com/*"
    ],
    "excludeMatches": [
      "twitter.com/i/premium_sign_up",
      "twitter.com/settings/subscription",
      "twitter.com/jobs/*",
      "x.com/i/premium_sign_up",
      "x.com/settings/subscription",
      "x.com/settings/account",
      "x.com/jobs/*",
      "x.com/*/tos*",
      "x.com/*/privacy*",
      "x.com/account/access*",
      "x.com/i/account_analytics*",
      "x.com/i/chat*",
      "x.com/settings*"
    ],
    "enableRichTranslate": true,
    "additionalStayOriginalSelectors": [
      "[data-testid=\"tweetText\"] a",
      "[data-testid='UserDescription'] a",
      "[data-testid='HoverCard'] a",
      "[data-testid='UserCell'] a",
      "[data-testid='birdwatch-pivot'] a",
      ".DocsMarkdown--link-external-icon"
    ],
    "blockMinTextCount": 0,
    "selectors": [
      "[data-testid='tweetText']",
      "[data-testid='tweet'] [class='css-175oi2r r-13awgt0 r-eqz5dr r-iphfwy r-3o4zer r-ttdzmv']",
      "[data-testid='tweet'] .css-175oi2r span",
      "[data-testid='card.layoutSmall.detail'] > div:nth-child(2)",
      "[data-testid='developerBuiltCardContainer'] > div:nth-child(2)",
      "[data-testid='card.layoutLarge.detail'] > div:nth-child(2)",
      "[data-testid='cellInnerDiv'] div[data-testid='UserCell'] > div> div:nth-child(2)",
      "[data-testid='UserDescription']",
      "[data-testid='HoverCard'] div[dir=auto]",
      "[data-testid='HoverCard'] span[dir=auto]",
      "[data-testid='HoverCard'] [role='dialog'] div[dir=ltr]",
      "[data-testid='birdwatch-pivot'] div[dir=ltr]",
      "[data-testid='twitterArticleReadView']",
      "[data-testid='UserCell'] [class='css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3']",
      "[data-testid='inlinePrompt']",
      "[data-testid=primaryColumn] [class='css-175oi2r r-kzbkwu r-3pj75a'] > div > span[class='css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3']",
      "[style*='-webkit-line-clamp']",
      ".tweet-text",
      ".js-quoted-tweet-text",
      "[aria-label='Grok']",
      "[role=dialog]",
      "[class='css-175oi2r r-1awozwy r-13awgt0 r-1rnoaur r-13qz1uu']",
      "[class='css-175oi2r r-kemksi r-1kqtdi0 r-1q9bdsx r-1phboty r-rs99b7 r-1udh08x r-13qz1uu']",
      "[class='css-175oi2r r-uef6q5 r-dnmrzs r-97e31f r-13qz1uu r-13awgt0 r-dgnwoc r-1me0s30 r-t3sqpr r-1dqxon3']",
      "[class='css-901oao css-16my406 r-poiln3 r-bcqeeo r-qvutc0']",
      "[class='css-g5y9jx r-16y2uox r-1wbh5a2 r-1habvwh'] .css-g5y9jx [data-testid=primaryColumn] [aria-label*='Grok'] [class='css-g5y9jx r-1awozwy r-16lk18l r-13qz1uu'] [class='css-146c3p1 r-bcqeeo r-1ttztb7 r-qvutc0 r-37j5jr r-rjixqe r-16dba41 r-imh66m']",
      "[class='css-g5y9jx r-16y2uox r-1wbh5a2 r-1habvwh'] .css-g5y9jx [data-testid=primaryColumn] [aria-label*='Grok'] [class='css-146c3p1 r-bcqeeo r-1ttztb7 r-qvutc0 r-37j5jr r-16dba41 r-imh66m r-1kt6imw r-dnmrzs']",
      "span[class='css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3 r-n6v787 r-1cwl3u0']",
      ".font-chirp.text-body.font-normal",
      "article h1,article .x-article-body",
      "[data-navigation-stop] > article > div > div > div[dir='auto'].text-lead.text-primary.whitespace-pre-wrap",
      "[data-navigation-stop] > article > div > div > div > div[dir='auto'].text-body.text-primary.whitespace-pre-wrap"
    ],
    "isTransformPreTagNewLine": false,
    "extraInlineSelectors": [
      "[data-testid=\"tweetText\"] div.r-xoduu5",
      "[data-testid=\"tweetText\"] span",
      "[data-testid=\"UserDescription\"] div",
      "[data-testid='HoverCard'] div[dir=auto] div",
      "[data-testid='HoverCard'] span[dir=auto] div"
    ],
    "isTranslateTitle": false,
    "paragraphMinTextCount": 2,
    "additionalExcludeSelectors": [
      "[aria-describedby][role=button]",
      "header",
      "[data-testid='radioGroupplayback_rate'] div",
      "[data-testid='userFollowIndicator']",
      "[class='css-901oao r-14j79pv r-37j5jr r-n6v787 r-16dba41 r-1cwl3u0 r-bcqeeo r-qvutc0']",
      "[class='css-175oi2r r-1wbh5a2 r-dnmrzs']",
      "[aria-label=Grok] button",
      "[aria-label=Grok] [style*='rgb(89, 93, 98)']",
      "[aria-label=Grok] .r-uho16t",
      "[data-testid=User-Name],[data-testid=UserProfileHeader_Items]",
      "[data-testid=socialContext]",
      "[data-testid=tweet-text-show-more-link]",
      "[aria-label=Grok] [class='css-175oi2r r-1habvwh r-vqp9x9 r-1q9bdsx r-1loqt21 r-9njtsq r-1wtj0ep r-nsbfu8 r-xbdcod r-13c7hvr'] > div:last-child",
      "[role='tab']",
      "[data-testid=hoverCardParent] [role=menuitem]",
      "[data-testid=sidebarColumn]",
      "h2[role=heading]",
      "[class='css-175oi2r r-1awozwy r-18u37iz r-1wtj0ep r-6gpygo'],[class='css-175oi2r r-1d09ksm r-18u37iz r-1wbh5a2 r-1471scf'],[class='css-175oi2r r-1kbdv8c r-18u37iz r-1wtj0ep r-1ye8kvj r-1s2bzr4']",
      ".imt-caption-container *",
      "[data-testid=videoComponent]"
    ],
    "additionalExtraBlockSelectors": [
      "[data-testid=\"tweetText\"] div.r-6koalj"
    ],
    "additionalInjectedCss": [
      "[data-testid='card.layoutLarge.detail'] > div:nth-child(2) {-webkit-line-clamp: unset!important;}",
      "[data-testid='card.layoutSmall.detail'] > div:nth-child(2) {-webkit-line-clamp: unset!important;}",
      "[data-testid='tweetText'],[style*='-webkit-line-clamp'] {-webkit-line-clamp: unset!important;}",
      "[role=dialog] [style*='webkit-line-clamp'] {-webkit-line-clamp: unset!important;}",
      ".r-h9hxbl{width:unset;}",
      "[aria-label=Grok] [data-testid=ScrollSnap-SwipeableList] [role=presentation] > div > div { max-height: unset !important; }",
      ".css-9pa8cd.imt-img {top: 50%!important;left: 50%!important;transform: translate(-50%, -50%)!important;position:absolute!important;height:unset!important;object-fit: cover !important;}"
    ],
    "likePreSelectors": [
      "[data-testid=tweetText]",
      "[data-testid=tweetText] *",
      "[data-testid=longformRichTextComponent] .longform-unstyled span[data-text]"
    ]
  },
  {
    "id": "ported-reddit",
    "category": "social",
    "matches": [
      "*://reddit.com/*",
      "*://*.reddit.com/*"
    ],
    "excludeMatches": [
      "https://www.reddit.com/r/*/wiki/*"
    ],
    "selectors": [
      ".title > a",
      ".usertext-body"
    ],
    "additionalExcludeSelectors": [
      "shreddit-comment-action-row",
      "faceplate-hovercard"
    ]
  },
  {
    "id": "ported-quora",
    "category": "social",
    "matches": [
      "*://quora.com/*",
      "*://*.quora.com/*"
    ],
    "excludeSelectors": [
      ".dom_annotate_multifeed_bundle_AskQuestionPromptBundle",
      ".dom_annotate_feed_switcher",
      "[class='q-box qu-py--small qu-color--gray_light']",
      "[class='q-box spacing_log_answer_header']",
      "[class='q-box qu-flex--auto']",
      "[class='q-text qu-dynamicFontSize--small qu-mt--small qu-color--gray_light qu-passColorToLinks']",
      ".AnswerFooter___StyledFlex-sc-2xbo88-0",
      "[class='q-box qu-mb--small']",
      "button.q-click-wrapper",
      "[class='q-text qu-dynamicFontSize--tiny qu-pb--tiny qu-mt--small qu-color--gray_light qu-passColorToLinks']",
      "[class='q-text qu-dynamicFontSize--tiny qu-mt--small qu-color--gray_light qu-passColorToLinks']",
      ".qt_read_more",
      "[class='q-flex qu-alignItems--flex-start']",
      "[class='q-box qu-pl--tiny']"
    ],
    "additionalExcludeSelectors": [
      ".qu-zIndex--action_bar"
    ]
  },
  {
    "id": "ported-discord",
    "category": "social",
    "matches": [
      "*://discord.com/*",
      "*://*.discord.com/*"
    ],
    "isTranslateTitle": false,
    "selectors": [
      "li[id^=chat-messages] div[id^=message-content]",
      "div[class^=headerText]",
      "section[aria-label='Search Results'] div[id^=message-content]",
      "div[class^=messagesPopout]",
      "[class^='embedTitle']",
      "[class^='embedDescription']",
      "[class^='promptContent']",
      "li[class^='container'] > div[class^='header']"
    ],
    "enableRichTranslate": false,
    "wrapperPrefix": "<br />",
    "wrapperSuffix": "",
    "paragraphMinTextCount": 4,
    "additionalExcludeSelectors": [
      "[class*='username']",
      "[class*='repliedMessage']"
    ],
    "additionalExtraBlockSelectors": [
      "[class^='embedFieldValue']",
      "li[class^='card'] div[class^='message']",
      "[data-list-item-id^='forum-channel-list'] div[class^='headerText']"
    ],
    "additionalInjectedCss": [
      "main div[class^=headerText],main div[class^=message],main div[class^=text] {max-height: unset;}",
      "h3[data-text-variant='heading-lg/semibold'] {-webkit-line-clamp: unset;line-height: unset;}",
      "[class*='guildDetails'] > [class*='description'] {-webkit-line-clamp: unset;}"
    ]
  },
  {
    "id": "ported-slack",
    "category": "social",
    "matches": [
      "*://app.slack.com/*",
      "*://*.slack.com/*"
    ],
    "selectors": [
      ".p-rich_text_block",
      ".p-message_pane__foreword",
      ".c-alert__message",
      "[data-qa=message_attachment_text]"
    ],
    "additionalStayOriginalSelectors": [
      "[data-qa=emoji]"
    ]
  },
  {
    "id": "ported-telegram-web",
    "category": "social",
    "matches": [
      "*://web.telegram.org/*"
    ],
    "isTranslateTitle": false,
    "selectors": [
      ".text-content",
      ".message",
      ".reply-markup-button-text",
      ".bot-commands-list-element-description",
      "[class*='tabs-tab page-password active']",
      "#auth-qr-form",
      ".document-message"
    ],
    "excludeSelectors": [
      ".time",
      ".peer-title",
      ".document.ext-rar,.bubble-name-forwarded",
      ".message.spoilers-container custom-emoji-element"
    ],
    "additionalExtraBlockSelectors": [
      ".message.spoilers-container em",
      ".message.spoilers-container strong"
    ]
  },
  {
    "id": "ported-linkedin",
    "category": "social",
    "matches": [
      "*://www.linkedin.com/*",
      "*://linkedin.com/*"
    ]
  },
  {
    "id": "ported-facebook",
    "category": "social",
    "matches": [
      "*://www.facebook.com/*",
      "*://facebook.com/*"
    ]
  },
  {
    "id": "ported-instagram",
    "category": "social",
    "matches": [
      "*://www.instagram.com/*",
      "*://instagram.com/*"
    ],
    "blockMinTextCount": 1,
    "paragraphMinTextCount": 2,
    "excludeSelectors": [
      "hr+div span[dir=auto][style] > span"
    ],
    "selectors": [
      "div[dir=auto].html-div"
    ],
    "wrapperPrefix": "<br/>",
    "immediatelyInjectedCss": [
      "article ._aagw {position:unset !important;}"
    ],
    "additionalInjectedCss": [
      "article ._aagw {position:unset !important;}"
    ]
  },
  {
    "id": "ported-threads",
    "category": "social",
    "matches": [
      "*://www.threads.net/*",
      "*://www.threads.com/*"
    ],
    "stayOriginalSelectors": [
      ".x1rg5ohu",
      ".xat24cr.xdj266r a"
    ],
    "additionalExcludeSelectors": [
      ".x6s0dn4.x40hh3e.xrvj5dj.xxfwaov",
      ".xpvyfi4.x1xdureb.x1agbcgv,.xqcrz7y.x1xdureb.x1agbcgv",
      ".xpvyfi4.x1npkx4u.x1ms6mhf",
      ".x6s0dn4.x78zum5.xl56j7k.xezivpi",
      ".x6s0dn4.xfex06f.x78zum5.xl56j7k",
      ".x78zum5.xdt5ytf.x1iyjqo2.xl56j7k.x1r0jzty"
    ]
  },
  {
    "id": "ported-mastodon",
    "category": "social",
    "matches": [
      "*://mastodon.social/*",
      "*://mastodon.online/*",
      "*://mastodon.world/*"
    ],
    "excludeMatches": [
      "www.r-project.org"
    ],
    "isTranslateTitle": false,
    "selectorMatches": [
      "div#mastodon"
    ],
    "selectors": [
      "div.status__content__text",
      ".about__section__body",
      ".content",
      ".form-container",
      ".account__header__extra"
    ]
  },
  {
    "id": "ported-bluesky",
    "category": "social",
    "matches": [
      "*://bsky.app/*"
    ]
  },
  {
    "id": "ported-v2ex",
    "category": "social",
    "matches": [
      "*://www.v2ex.com/*",
      "*://v2ex.com/*"
    ]
  },
  {
    "id": "ported-zhihu",
    "category": "social",
    "matches": [
      "*://www.zhihu.com/*",
      "*://zhihu.com/*"
    ]
  },
  {
    "id": "ported-juejin",
    "category": "social",
    "matches": [
      "*://juejin.cn/*"
    ]
  },
  {
    "id": "ported-csdn",
    "category": "social",
    "matches": [
      "*://blog.csdn.net/*",
      "*://www.csdn.net/*"
    ]
  },
  {
    "id": "ported-weibo",
    "category": "social",
    "matches": [
      "*://weibo.com/*",
      "*://*.weibo.com/*"
    ],
    "excludeMatches": [
      "passport.weibo.com/sso/signin*",
      "kefu.weibo.com"
    ],
    "selectors": [
      "div[class^='detail_wbtext']",
      ".weibo-text",
      ".m-feed",
      ".wbpro-feed-content",
      ".wbpro-list .text"
    ],
    "additionalStayOriginalSelectors": [
      ".expand"
    ]
  },
  {
    "id": "ported-xiaohongshu",
    "category": "social",
    "matches": [
      "*://www.xiaohongshu.com/*"
    ],
    "blockMinTextCount": 6,
    "additionalExcludeSelectors": [
      ".author-wrapper",
      ".info",
      ".side-bar",
      ".interactions",
      ".show-more",
      ".bottom-container",
      ".total",
      ".reds-sticky"
    ]
  },
  {
    "id": "ported-douban",
    "category": "social",
    "matches": [
      "*://www.douban.com/*",
      "*://*.douban.com/*"
    ]
  },
  {
    "id": "ported-tumblr",
    "category": "social",
    "matches": [
      "*://www.tumblr.com/*",
      "*://*.tumblr.com/*"
    ],
    "selectors": [
      "article h1",
      "article > header + div",
      "[data-testid=notes-root] p",
      "div.k31gt",
      "p",
      "article ul",
      "article h2",
      "article h3",
      "article h4",
      "article h5",
      "article h6",
      "article blockquote",
      "article ol"
    ],
    "excludeSelectors": [
      "div.fAAi8",
      "div.wvu3V"
    ]
  },
  {
    "id": "ported-medium",
    "category": "news",
    "matches": [
      "*://medium.com/*",
      "*://*.medium.com/*"
    ],
    "selectorMatches": [
      "meta[property='al:ios:url'][content^='medium://']"
    ],
    "selectors": [
      "h1,h2,h3",
      "article section",
      "[aria-hidden='false'] pre",
      "article p",
      ".postMetaInline",
      "a .u-fontSize24",
      "pre .ha",
      "pre > div > div > div",
      "div > p > span",
      "section p,section span",
      "a div span",
      ".ppapp-form-info,.request-form"
    ],
    "excludeSelectors": [
      "[aria-label='Post Preview Reading Time']",
      ".speechify-ignore",
      "article pre"
    ],
    "injectedCss": [
      ".u-lineClamp4,.u-lineClamp3,.u-lineClamp2 {-webkit-line-clamp:unset!important;max-height:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "pre > span"
    ]
  },
  {
    "id": "ported-substack",
    "category": "news",
    "matches": [
      "*://*.substack.com/*"
    ],
    "selectorMatches": [
      "link[href^='https://substackcdn.com/bundle/'][rel=preload]"
    ],
    "excludeSelectors": [
      ".publication-footer",
      ".subscribe-footer",
      ".main-menu",
      ".navbar-title-link",
      "[data-testid='navbar']",
      ".navbar-title",
      ".captioned-button-wrap",
      ".subscription-widget-wrap",
      ".tweet-header",
      ".tweet-link-bottom",
      ".expanded-link",
      ".meta-subheader",
      ".comment-meta",
      ".comment-actions"
    ],
    "additionalExtraBlockSelectors": [
      ".reader2-post-title",
      ".tweet-link-top",
      ".tweet-link-bottom",
      ".expanded-link"
    ]
  },
  {
    "id": "ported-nytimes",
    "category": "news",
    "matches": [
      "*://www.nytimes.com/*",
      "*://nytimes.com/*"
    ],
    "excludeSelectors": [
      "#app > div > div > header",
      "#app > div > div > div > div > header",
      "#in-story-masthead",
      "[data-testid=masthead-container]"
    ],
    "injectedCss": [
      "a::after {position:relative!important;}",
      "footer {line-height: unset!important;;}"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=user-header]",
      "[data-testid^='recommend-button']",
      "[data-testid=copy-link]",
      ".css-mydst6 > a"
    ]
  },
  {
    "id": "ported-bbc",
    "category": "news",
    "matches": [
      "*://*.bbc.com/*",
      "*://*.bbc.co.uk/*"
    ],
    "additionalExcludeSelectors": [
      "section.module--languages",
      ".drop-capped",
      ".smp-toucan-player",
      "smp-subtitles",
      "#subtitle_subtitle2"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-testid='media-player-container-landscape'] *"
    ]
  },
  {
    "id": "ported-guardian",
    "category": "news",
    "matches": [
      "*://www.theguardian.com/*",
      "*://theguardian.com/*"
    ]
  },
  {
    "id": "ported-reuters",
    "category": "news",
    "matches": [
      "*://www.reuters.com/*",
      "*://reuters.com/*"
    ],
    "excludeSelectors": [
      "[promotext]",
      "[data-testid=Leaderboard]",
      "[data-testid=HomeTickerV2]",
      "[data-testid=SiteFooter]",
      "[class^=refinitiv-promo-bar__container]",
      "[data-testid=ResponsiveAdSlot]"
    ]
  },
  {
    "id": "ported-bloomberg",
    "category": "news",
    "matches": [
      "*://www.bloomberg.com/*",
      "*://bloomberg.com/*"
    ],
    "excludeMatches": [
      "https://www.bloomberg.com/live/*"
    ],
    "excludeSelectors": [
      ".ticker-bar",
      "[aria-label=Banner]",
      "aside",
      "[data-component=ticker-bar]",
      "footer.bb-global-footer",
      ".vjs-text-track-display"
    ]
  },
  {
    "id": "ported-economist",
    "category": "news",
    "matches": [
      "*://www.economist.com/*",
      "*://economist.com/*"
    ],
    "extraInlineSelectors": [
      "span[data-caps='initial']"
    ],
    "excludeSelectors": [
      "footer.ds-footer",
      ".vjs-text-track-display"
    ],
    "injectedCss": [
      "a::before {position:relative!important;}",
      "[class^=button] span font {white-space:pre-wrap;}"
    ]
  },
  {
    "id": "ported-techcrunch",
    "category": "news",
    "matches": [
      "*://techcrunch.com/*"
    ]
  },
  {
    "id": "ported-the-verge",
    "category": "news",
    "matches": [
      "*://www.theverge.com/*",
      "*://theverge.com/*"
    ]
  },
  {
    "id": "ported-wired",
    "category": "news",
    "matches": [
      "*://www.wired.com/*",
      "*://wired.com/*"
    ]
  },
  {
    "id": "ported-ars-technica",
    "category": "news",
    "matches": [
      "*://arstechnica.com/*"
    ]
  },
  {
    "id": "ported-ap-news",
    "category": "news",
    "matches": [
      "*://apnews.com/*"
    ]
  },
  {
    "id": "ported-the-atlantic",
    "category": "news",
    "matches": [
      "*://www.theatlantic.com/*"
    ],
    "additionalExcludeSelectors": [
      "footer:last-of-type",
      "nav",
      "header div.subtitle-2.w-full"
    ]
  },
  {
    "id": "ported-wsj",
    "category": "news",
    "matches": [
      "*://www.wsj.com/*",
      "*://cn.wsj.com/*"
    ],
    "excludeSelectors": [
      "header",
      "footer",
      "nav",
      "[aria-label='Markets summary']"
    ],
    "additionalExtraBlockSelectors": [
      ".series-nav__link-thumbnail"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper br {display:none;}",
      ".spcv_list-item .bf-translate-block-wrapper {display:inline-block;margin-top:8px;}"
    ]
  },
  {
    "id": "ported-washington-post",
    "category": "news",
    "matches": [
      "*://www.washingtonpost.com/*"
    ]
  },
  {
    "id": "ported-forbes",
    "category": "news",
    "matches": [
      "*://www.forbes.com/*"
    ]
  },
  {
    "id": "ported-time",
    "category": "news",
    "matches": [
      "*://time.com/*"
    ]
  },
  {
    "id": "ported-cnet",
    "category": "news",
    "matches": [
      "*://www.cnet.com/*"
    ]
  },
  {
    "id": "ported-nikkei",
    "category": "news",
    "matches": [
      "*://www.nikkei.com/*"
    ]
  },
  {
    "id": "ported-coindesk",
    "category": "news",
    "matches": [
      "*://www.coindesk.com/*"
    ],
    "additionalExcludeSelectors": [
      "[data-subtitles-container='true']"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-subtitles-container='true'] *"
    ]
  },
  {
    "id": "ported-seeking-alpha",
    "category": "news",
    "matches": [
      "*://seekingalpha.com/*"
    ],
    "selectors": [
      "[data-test-id=card-container]",
      "[data-test-id=comments-section]"
    ],
    "excludeSelectors": [
      "[data-test-id=post-page-meta]",
      "header > div:first-child"
    ]
  },
  {
    "id": "ported-wikipedia",
    "category": "academic",
    "matches": [
      "*://*.wikipedia.org/*"
    ],
    "paragraphMinTextCount": 4,
    "excludeSelectors": [
      ".mw-editsection",
      ".mw-cite-backlink",
      "#p-lang-btn",
      "#right-navigation",
      "#p-associated-pages",
      ".vector-header"
    ],
    "stayOriginalSelectors": [
      ".chemf",
      ".mwe-math-element",
      "[role=math]",
      ".nowrap"
    ],
    "extraInlineSelectors": [
      ".chemf",
      ".mwe-math-element",
      "[role=math]",
      ".nowrap"
    ],
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper { display: block !important; }",
      ".mwe-popups-extract {max-height:unset!important;height:unset!important;}",
      ".bf-translate-wrapper {content-visibility:auto;}"
    ],
    "additionalExcludeSelectors": [
      ".lazy-image-placeholder"
    ]
  },
  {
    "id": "ported-arxiv",
    "category": "academic",
    "matches": [
      "*://arxiv.org/*",
      "*://*.arxiv.org/*"
    ],
    "enableRichTranslate": false,
    "additionalExcludeSelectors": [
      ".desktop_header",
      "[class*='ltx_lst_language_']",
      "div.package-alerts",
      ".ltx_toclist",
      ".ltx_authors",
      ".ltx_bibliography"
    ]
  },
  {
    "id": "ported-nature",
    "category": "academic",
    "matches": [
      "*://www.nature.com/*",
      "*://nature.com/*"
    ],
    "excludeSelectors": [
      ".c-header",
      ".c-recommendations-header",
      ".c-recommendations-list-container",
      ".c-article-references__links",
      ".c-article-identifiers",
      ".c-article-author-list",
      ".c-article-metrics-bar__wrapper",
      ".c-article__pill-button",
      "#author-information-content",
      "#article-info-section"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper {content-visibility:auto;}"
    ]
  },
  {
    "id": "ported-science",
    "category": "academic",
    "matches": [
      "*://www.science.org/*",
      "*://science.org/*"
    ],
    "additionalStayOriginalSelectors": [
      ".open-in-viewer"
    ],
    "additionalExcludeSelectors": [
      ".core-self-citation",
      ".contributors"
    ]
  },
  {
    "id": "ported-pubmed",
    "category": "academic",
    "matches": [
      "*://pubmed.ncbi.nlm.nih.gov/*",
      "*://*.ncbi.nlm.nih.gov/*"
    ],
    "excludeSelectors": [
      ".docsum-journal-citation",
      ".citation-part",
      ".docsum-authors",
      ".top-wrapper",
      ".article-source",
      ".citation-doi",
      ".identifiers",
      ".cite",
      ".share",
      ".arrow-link",
      ".multiple-results-actions",
      ".sort-dropdown .option-label",
      ".display-options .button-label",
      ".actions-buttons.sidebar",
      ".title-copy"
    ],
    "enableRichTranslate": true,
    "mutationExcludeSelectors": [
      "#Scholarscope_HighlightContent",
      "#Scholarscope_HighlightContent span"
    ],
    "injectedCss": [
      "#Scholarscope_HighlightOrigin > p font,#Scholarscope_HighlightContent > p font {display: inline!important;}",
      "#Scholarscope_HighlightOrigin > p font br,#Scholarscope_HighlightContent > p font br {display: none!important;}",
      ".title-translate {display:block;}",
      ".bf-translate-inner br{display:none;}",
      ".bf-translate-wrapper {content-visibility:auto;}"
    ],
    "additionalExtraBlockSelectors": [
      ".mixed-citation"
    ]
  },
  {
    "id": "ported-science-direct",
    "category": "academic",
    "matches": [
      "*://www.sciencedirect.com/*",
      "*://sciencedirect.com/*"
    ]
  },
  {
    "id": "ported-springer",
    "category": "academic",
    "matches": [
      "*://link.springer.com/*",
      "*://*.springer.com/*"
    ]
  },
  {
    "id": "ported-ieee",
    "category": "academic",
    "matches": [
      "*://ieeexplore.ieee.org/*"
    ],
    "additionalExtraBlockSelectors": [
      "small"
    ]
  },
  {
    "id": "ported-acm",
    "category": "academic",
    "matches": [
      "*://dl.acm.org/*"
    ]
  },
  {
    "id": "ported-semantic-scholar",
    "category": "academic",
    "matches": [
      "*://www.semanticscholar.org/*",
      "*://semanticscholar.org/*"
    ]
  },
  {
    "id": "ported-web-of-science",
    "category": "academic",
    "matches": [
      "*://www.webofscience.com/*",
      "*://webofscience.clarivate.com/*"
    ],
    "selectorMatches": [
      "app-wos.mat-typography"
    ],
    "additionalExcludeSelectors": [
      "app-custom-breadcrumbs",
      ".summary-left-panel",
      ".authors",
      "app-full-record-keywords mark",
      "mat-sidenav",
      "[name=pubdate]",
      "[data-ta^=Summary-]",
      "app-summary-authors",
      ".search-text",
      ".mat-drawer-inner-container",
      "[class*='sidenav-panel']"
    ],
    "additionalExtraBlockSelectors": [
      "app-summary-authors + div",
      "app-full-record-keywords span span",
      "[data-ta=summary-record-title-link]",
      "[cdxanalyticscategory=wos-recordCard_ExpandAbstract]"
    ]
  },
  {
    "id": "ported-jmir",
    "category": "academic",
    "matches": [
      "*://*.jmir.org/*"
    ],
    "additionalStayOriginalSelectors": [
      ".article-content .footers"
    ]
  },
  {
    "id": "ported-wiley",
    "category": "academic",
    "matches": [
      "*://onlinelibrary.wiley.com/*"
    ]
  },
  {
    "id": "ported-researchgate",
    "category": "academic",
    "matches": [
      "*://www.researchgate.net/*"
    ],
    "excludeSelectors": [
      ".nova-legacy-v-publication-item__meta-data",
      ".nova-legacy-v-publication-item__person-list",
      ".js-authors-list"
    ]
  },
  {
    "id": "ported-academia",
    "category": "academic",
    "matches": [
      "*://www.academia.edu/*"
    ]
  },
  {
    "id": "ported-connected-papers",
    "category": "academic",
    "matches": [
      "*://www.connectedpapers.com/*"
    ]
  },
  {
    "id": "ported-x-mol",
    "category": "academic",
    "matches": [
      "*://www.x-mol.com/*"
    ]
  },
  {
    "id": "ported-rfc-editor",
    "category": "academic",
    "matches": [
      "*://www.rfc-editor.org/*"
    ],
    "isTransformPreTagNewLine": true,
    "excludeTags": [
      "IMG",
      "SUB",
      "SUP",
      "CODE",
      "TT",
      "ASIDE",
      "FOOTER"
    ]
  },
  {
    "id": "ported-amazon",
    "category": "commerce",
    "matches": [
      "*://www.amazon.com/*",
      "*://*.amazon.com/*",
      "*://*.amazon.co.uk/*",
      "*://*.amazon.co.jp/*"
    ],
    "paragraphMinTextCount": 4,
    "additionalExtraBlockSelectors": [
      ".a-size-small.a-link-normal.page-banner-link.a-nowrap"
    ],
    "additionalInjectedCss": [
      ".a-carousel-viewport {height:unset;}",
      "[class*='clamp'] {max-height: unset!important;-webkit-line-clamp: unset!important;}",
      "[data-rows] {max-height: unset!important;-webkit-line-clamp: unset!important;}",
      "[data-a-expander-name='review_text_read_more'] { max-height: unset;}",
      ".compact.primaryText.primaryTextOnly {max-height: unset;-webkit-line-clamp: unset;}",
      ".format {-webkit-line-clamp: unset;}",
      ".dcl-truncate,[class*='textButton'],span[data-a-max-rows] {max-height:unset!important;-webkit-line-clamp: unset!important;}",
      ".a-reactive-container-transition,.a-cardui-uninitialized {height:unset!important;max-height:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "#navFooter",
      ".s-price-instructions-style",
      "[class*='-star ']",
      "[data-hook='acr-average-stars-rating-text']",
      ".a-color-price,.a-price",
      "[data-testid='price-section']",
      "[data-component='dui-badge']",
      "#glow-ingress-block,#nav-link-accountList,#nav-orders,#nav-cart",
      ".a-profile-content,[data-hook=product-variation-attributes],[data-hook=helpfulVoteWidget],[data-hook=reportAbuseButton],[data-hook=helpful-vote-statement]"
    ]
  },
  {
    "id": "ported-ebay",
    "category": "commerce",
    "matches": [
      "*://www.ebay.com/*",
      "*://*.ebay.com/*"
    ],
    "excludeSelectors": [
      "headers",
      "[itemprop=offers]",
      ".dne-itemtile-original-price"
    ],
    "paragraphMinTextCount": 4,
    "additionalInjectedCss": [
      ".iS4T .zgfQ .uHzw .Ep66 {-webkit-line-clamp: unset;max-height: unset;}",
      "[itemprop=name],.merch-item-title {-webkit-line-clamp: unset;max-height: unset;}"
    ]
  },
  {
    "id": "ported-aliexpress",
    "category": "commerce",
    "matches": [
      "*://www.aliexpress.com/*",
      "*://*.aliexpress.com/*"
    ],
    "additionalInjectedCss": [
      "[class*='multi--title'],.G7dOC {-webkit-line-clamp:unset;}"
    ],
    "additionalExcludeSelectors": [
      "[class*='multi--price']"
    ]
  },
  {
    "id": "ported-shopee",
    "category": "commerce",
    "matches": [
      "*://shopee.*/*",
      "*://*.shopee.*/*"
    ],
    "isTransformPreTagNewLine": true,
    "additionalInjectedCss": [
      ".WBVL_7,.ellipsis-content {-webkit-line-clamp:unset!important;}"
    ],
    "likePreSelectors": [
      "CODE"
    ]
  },
  {
    "id": "ported-steam",
    "category": "commerce",
    "matches": [
      "*://store.steampowered.com/*",
      "*://steamcommunity.com/*"
    ]
  },
  {
    "id": "ported-epic-games",
    "category": "commerce",
    "matches": [
      "*://store.epicgames.com/*",
      "*://www.epicgames.com/*"
    ]
  },
  {
    "id": "ported-fiverr",
    "category": "commerce",
    "matches": [
      "*://www.fiverr.com/*",
      "*://*.fiverr.com/*"
    ],
    "selectors": [
      ".message-body",
      "article[data-testid=index-container]"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=basic-message-header]",
      "[data-testid=message-header-timestamp]",
      "time",
      ".user-name",
      ".user-info",
      ".header"
    ]
  },
  {
    "id": "ported-tripadvisor",
    "category": "commerce",
    "matches": [
      "*://www.tripadvisor.com/*",
      "*://*.tripadvisor.com/*"
    ]
  },
  {
    "id": "ported-gmail",
    "category": "ai-productivity",
    "matches": [
      "*://mail.google.com/*"
    ]
  },
  {
    "id": "ported-outlook",
    "category": "ai-productivity",
    "matches": [
      "*://outlook.live.com/*",
      "*://outlook.office.com/*"
    ],
    "excludeSelectors": [
      ".jHAG3.XG5Jd",
      ".OZZZK",
      ".lDdSm",
      ".ZfoST.VlT6S.azUpZ",
      ".GssDD,.xpAva,.oHwUF,.D1eg_",
      "[id=CenterRegion]",
      "[id=RibbonRoot]",
      "[role=toolbar]",
      ".qQbyL,.bkYAr,.gpJ9q,.threeColumnCirclePersonaDivWidth",
      "[class='_rWRU Ejrkd qq2gS D8iyG']"
    ]
  },
  {
    "id": "ported-notion",
    "category": "ai-productivity",
    "matches": [
      "*://www.notion.so/*",
      "*://*.notion.site/*"
    ],
    "selectorMatches": [
      ".notion-html body",
      ".notion-app"
    ],
    "isTransformPreTagNewLine": true,
    "excludeSelectors": [
      ".notion-code-block"
    ],
    "injectedCss": [
      "[aria-label='Templates'] font br {display:none;}"
    ],
    "likePreSelectors": [
      "#main"
    ]
  },
  {
    "id": "ported-figma",
    "category": "ai-productivity",
    "matches": [
      "*://www.figma.com/*",
      "*://help.figma.com/*"
    ]
  },
  {
    "id": "ported-chatgpt",
    "category": "ai-productivity",
    "matches": [
      "*://chatgpt.com/*",
      "*://chat.openai.com/*"
    ],
    "excludeSelectors": [
      "div.absolute.bottom-0.left-0.w-full",
      "h1",
      "div#headlessui-portal-root",
      "nav",
      "ul[aria-multiselectable]",
      ".markdown *",
      "div[class='flex flex-col items-start']",
      "div[class='flex items-center justify-center gap-1 border-b border-black/10 bg-gray-50 p-3 text-gray-500 dark:border-gray-900/50 dark:bg-gray-700 dark:text-gray-300']"
    ],
    "isTranslateTitle": false,
    "wrapperPrefix": "",
    "enableRichTranslate": false
  },
  {
    "id": "ported-claude",
    "category": "ai-productivity",
    "matches": [
      "*://claude.ai/*"
    ]
  },
  {
    "id": "ported-gemini",
    "category": "ai-productivity",
    "matches": [
      "*://gemini.google.com/*"
    ]
  },
  {
    "id": "ported-perplexity",
    "category": "ai-productivity",
    "matches": [
      "*://www.perplexity.ai/*",
      "*://perplexity.ai/*"
    ],
    "excludeMatches": [
      "https://www.perplexity.ai/hub/*",
      "https://www.perplexity.ai/*/hub/*",
      "https://www.perplexity.ai/onboarding",
      "https://www.perplexity.ai/enterprise*",
      "https://www.perplexity.ai/2024recap"
    ],
    "additionalStayOriginalSelectors": [
      "a.citation",
      "[class='my-md pb-xs pt-sm']"
    ],
    "additionalExcludeSelectors": [
      "[data-framer-name='Desktop']"
    ]
  },
  {
    "id": "ported-phind",
    "category": "ai-productivity",
    "matches": [
      "*://www.phind.com/*",
      "*://phind.com/*"
    ]
  },
  {
    "id": "ported-poe",
    "category": "ai-productivity",
    "matches": [
      "*://poe.com/*"
    ],
    "excludeSelectors": [
      ".Markdown_markdownContainer__Tz3HQ *",
      ".MarkdownLink_linkifiedLink__KxC9G",
      "menu",
      "aside"
    ]
  },
  {
    "id": "ported-microsoft-teams",
    "category": "ai-productivity",
    "matches": [
      "*://teams.microsoft.com/*",
      "*://teams.live.com/*"
    ],
    "additionalExcludeSelectors": [
      ".ui-box .ui-box[class='ui-box']",
      "[data-tid='author']",
      ".fui-ChatMessageCompact__author"
    ],
    "additionalMutationExcludeSelectors": [
      ".ui-box .ui-box[class='ui-box'] *"
    ],
    "additionalExtraInlineSelectors": [
      "[data-tid='closed-caption-text']"
    ],
    "additionalStayOriginalSelectors": [
      "span[title][style='min-width: 20px; height: 20px;']"
    ]
  },
  {
    "id": "ported-google-meet",
    "category": "ai-productivity",
    "matches": [
      "*://meet.google.com/*"
    ],
    "additionalExcludeSelectors": [
      ".iOzk7[jsname='dsyhDe']",
      ".ygicle.VbkSUe"
    ],
    "additionalMutationExcludeSelectors": [
      ".iOzk7[jsname='dsyhDe'] *"
    ],
    "additionalExtraInlineSelectors": [
      ".ygicle.VbkSUe"
    ]
  },
  {
    "id": "ported-zoom",
    "category": "ai-productivity",
    "matches": [
      "*://*.zoom.us/*"
    ],
    "additionalExcludeSelectors": [
      ".live-transcription-subtitle__box"
    ],
    "additionalMutationExcludeSelectors": [
      ".live-transcription-subtitle__box *"
    ],
    "additionalExtraInlineSelectors": [
      ".live-transcription-subtitle__item"
    ]
  },
  {
    "id": "ported-feishu-lark",
    "category": "ai-productivity",
    "matches": [
      "*://*.feishu.cn/*",
      "*://*.larksuite.com/*",
      "*://*.larkoffice.com/*"
    ],
    "additionalExcludeSelectors": [
      ".catalogue__list"
    ]
  },
  {
    "id": "ported-jira",
    "category": "ai-productivity",
    "matches": [
      "*://*.atlassian.net/*",
      "*://jira.*.com/*"
    ],
    "selectors": [
      "[id=descriptionmodule]",
      "[id=summary-val]",
      "div.action-body",
      "td.stsummary"
    ]
  },
  {
    "id": "ported-confluence",
    "category": "ai-productivity",
    "matches": [
      "*://*.atlassian.net/wiki/*"
    ]
  },
  {
    "id": "ported-element",
    "category": "ai-productivity",
    "matches": [
      "*://app.element.io/*"
    ],
    "additionalExcludeSelectors": [
      ".mx_DisambiguatedProfile",
      ".mx_ReplyChain_wrapper",
      ".mx_ThreadSummary_replies_amount"
    ]
  },
  {
    "id": "ported-inoreader",
    "category": "ai-productivity",
    "matches": [
      "*://www.inoreader.com/*",
      "*://*.inoreader.com/*"
    ],
    "selectors": [
      ".article_header_title",
      ".article_title_link",
      ".article_content",
      ".article_magazine_title_link",
      ".blog-post-page",
      "#welcome_center",
      ".gad_overview_articles_wrapper",
      ".library_article_text h4",
      ".header_name",
      ".blog-content"
    ],
    "excludeMatches": [
      "https://www.inoreader.com/features*",
      "https://www.inoreader.com/blog*",
      "https://www.inoreader.com/discover*",
      "https://www.inoreader.com/contact*",
      "https://www.inoreader.com/pricing*",
      "https://www.inoreader.com/enterprise*"
    ],
    "additionalInjectedCss": [
      ".article_title_link,.library_article_text h4,.gadget_overview_article_title,.article_magazine_title_link,.reader_pane_view_style_2 .column_view_title {-webkit-line-clamp: unset!important;max-height: unset!important;}",
      ".article_tile_content_wraper,div.article_tile {overflow:auto}",
      ".article_header_title {white-space:normal;max-height: unset!important;}",
      ".article_header_title span {display:flex !important;flex-direction: column;}",
      ".ar.article_no_thumbnail,[data-type=article] {height:unset!important;}",
      ".view_style_2 #reader_pane .ar .article_header_text .column_view_info {position:relative!important;}"
    ]
  },
  {
    "id": "ported-windhawk",
    "matches": [
      "windhawk.net/mods"
    ],
    "additionalAtomicBlockSelectors": [
      "[data-testid=\"mod-card-title\"]",
      "[data-testid=\"mod-card-title\"] > span"
    ],
    "additionalInjectedCss": [
      "[data-testid=\"mod-card-title\"] + .bf-translate-wrapper > br { display: none !important; }"
    ]
  },
  {
    "id": "ported-picscheme",
    "matches": [
      "picscheme.org",
      "www.picscheme.org"
    ],
    "additionalExcludeSelectors": [
      "header nav",
      "#mobile_menu"
    ]
  },
  {
    "id": "ported-shopee-webchat",
    "matches": [
      "seller.shopee.*/webchat/*"
    ],
    "additionalInjectedCss": [
      ".ReactVirtualized__Grid__innerScrollContainer:has(> div pre) { height: auto !important; max-height: none !important; overflow: visible !important; }",
      ".ReactVirtualized__Grid__innerScrollContainer:has(> div pre) > div { position: relative !important; top: auto !important; height: auto !important; }"
    ]
  },
  {
    "id": "ported-openrouter",
    "matches": [
      "openrouter.ai"
    ],
    "additionalExcludeSelectors": [
      ".line-clamp-1.text-lg",
      ".text-muted-foreground.text-sm.col-span-4.text-right",
      "div[title='Tokens this week']",
      ".text-green-600.font-medium",
      ".text-xl.text-slate-11",
      "button[role='tab']",
      "[data-badge-type=http-method]",
      "div[role='region'] > div > ul"
    ]
  },
  {
    "id": "ported-polymarket",
    "matches": [
      "polymarket.com"
    ],
    "additionalInjectedCss": [
      "div[data-index] p.decoration-2 {-webkit-line-clamp:unset;}",
      "div[data-index] .items-start.relative.gap-2.px-3.flex.w-full {height:unset; max-height:unset;}",
      "div[data-index] .absolute.w-full {overflow:scroll;}"
    ],
    "additionalExcludeSelectors": [
      "number-flow-react",
      "button",
      "a.inline-flex"
    ]
  },
  {
    "id": "ported-hoyolab",
    "matches": [
      "www.hoyolab.com"
    ],
    "excludeSelectors": [
      ".reply-card__nickname",
      ".mhy-user-card__name",
      ".mhy-account-title__name"
    ],
    "additionalExtraBlockSelectors": [
      ".reply-card__content__detail p:first-child",
      ".reply-card-inner-reply__content > p:first-child"
    ]
  },
  {
    "id": "ported-appleDeveloper",
    "matches": [
      "developer.apple.com/documentation/*"
    ],
    "selectors": [
      ".container",
      "h3.title",
      "div.content"
    ],
    "additionalExcludeSelectors": [
      ".vue-recycle-scroller"
    ]
  },
  {
    "id": "ported-otherOldReddit",
    "matches": [
      "old.reddit.com"
    ],
    "selectors": [
      "p.title > a",
      "[role=main] .md-container",
      ".media-gallery .usertext",
      ".expando .usertext",
      ".res-expando-box .md"
    ]
  },
  {
    "id": "ported-reddit",
    "matches": [
      "www.reddit.com"
    ],
    "selectors": [
      "#search-results-tab-slot",
      "h1",
      ".PostHeader__post-title-line",
      "[data-click-id=body] h3",
      "[data-click-id=background] h3",
      "[data-testid=comment]",
      "[data-adclicklocation='title'] h3",
      "[data-testid='post-title-text']",
      "[data-testid=search-subreddit-desc-text]",
      "[slot=comment]",
      "[data-adclicklocation=media]",
      ".PostContent",
      ".post-content",
      ".Comment__body",
      "faceplate-batch .md",
      "[slot=text-body]",
      "p.title > a",
      "[role=main] .md-container",
      "#-post-rtjson-content",
      ".RichTextJSON-root",
      "[slot='title']",
      ".room-message-text",
      "[source=re_reddit] div > a.text-neutral-content-weak",
      "#response-container",
      "#streaming-response",
      "[noun='recommendation']",
      "#subgrid-container h1, #subgrid-container h2",
      ".i18n-subreddit-description",
      "#response-container_streaming",
      "search-telemetry-tracker > a.text-neutral-content-strong",
      "span[data-testid='guides-title']",
      ".rendererd-rtjson > p",
      "community-recommendation p"
    ],
    "excludeSelectors": [
      ".text-neutral-content-weak"
    ],
    "paragraphMinTextCount": 5,
    "excludeMatches": [
      "https://www.reddit.com/r/*/wiki/*",
      "https://www.reddit.com/settings/*",
      "https://www.reddit.com/message/sent/*"
    ]
  },
  {
    "id": "ported-angel",
    "matches": [
      "www.angel.com"
    ],
    "additionalExcludeSelectors": [
      ".bmpui-subtitle-position-vtt *"
    ],
    "additionalMutationExcludeSelectors": [
      ".bmpui-subtitle-position-vtt *"
    ]
  },
  {
    "id": "ported-rmit",
    "matches": [
      "www.rmit.edu.au"
    ],
    "injectedCss": [
      ".colfeature-content{height:unset!important;}"
    ]
  },
  {
    "id": "ported-kick",
    "matches": [
      "kick.com",
      "www.kick.com"
    ],
    "injectedCss": [
      "html[data-bf-state=dual] #predictions-panel > div > .opacity-0, html[data-bf-state=translation] #predictions-panel > div > .opacity-0 { display: none !important; }"
    ]
  },
  {
    "id": "ported-1paragraph",
    "matches": [
      "1paragraph.app"
    ],
    "selectors": [
      "#book"
    ]
  },
  {
    "id": "ported-poeditor",
    "matches": [
      "https://poeditor.com/projects/*"
    ],
    "selectors": [
      ".comment-body",
      ".reference_language .source-string"
    ]
  },
  {
    "id": "ported-hnAlgolia",
    "matches": [
      "hn.algolia.com"
    ],
    "selectors": [
      ".Story_title > a:first-child",
      ".Story_comment > span"
    ]
  },
  {
    "id": "ported-readwise",
    "matches": [
      "read.readwise.io"
    ],
    "selectors": [
      "div[class^='_titleRow_']",
      "#document-text-content"
    ]
  },
  {
    "id": "ported-aha",
    "matches": [
      "*.ideas.aha.io"
    ],
    "excludeSelectors": [
      ".comment-header",
      ".vote-status",
      ".idea-meta",
      ".filters-title",
      ".ideas-showing-count",
      ".my-ideas-filters-wrapper",
      ".statuses-filters-wrapper",
      ".categories-filters-wrapper",
      "[class^='attachment']",
      "span[class^='attachment-name']"
    ]
  },
  {
    "id": "ported-googleNews",
    "matches": [
      "news.google.com"
    ],
    "blockMinTextCount": 26,
    "excludeSelectors": [
      ".EyERq",
      ".AOl7G.eejsDc",
      "[aria-label='Home']",
      "[aria-label='For you']",
      "[aria-label='Following']",
      "[aria-label='World']",
      "[aria-label='Local']",
      ".gb_Fc",
      ".wBQf7b",
      ".yPI8Rb",
      ".jKHa4e",
      ".u43Gd",
      ".Zgjpyb",
      "[role='button']",
      "[jsname='rymPhb']",
      ".cbz1ld",
      ".VfPpkd-P5QLlc",
      ".XvhY1d",
      "time",
      ".bInasb"
    ],
    "additionalInjectedCss": [
      ".oovtQ,.MCAGUe,.To2ZZb.DbQnIe {height: unset;}",
      "h4,.IBr9hb,.gPFEn{-webkit-line-clamp: unset!important;}",
      ".cp7Yvc > h2 {display: block;}"
    ]
  },
  {
    "id": "ported-producthunt",
    "matches": [
      "www.producthunt.com"
    ],
    "excludeMatches": [
      "https://www.producthunt.com/stories/*"
    ],
    "additionalExcludeSelectors": [
      ".styles_extraInfo__Xs_5Y",
      "[data-test=\"show-more-shoutouts-button\"]",
      ".styles_buttons__kKy_S",
      ".styles_count___6_8F"
    ]
  },
  {
    "id": "ported-githubGist",
    "matches": [
      "gist.github.com"
    ],
    "selectors": [
      ".markdown-body",
      ".readme"
    ]
  },
  {
    "id": "ported-lobste",
    "matches": [
      "lobste.rs"
    ],
    "excludeMatches": [
      "https://lobste.rs/about",
      "https://lobste.rs/chat"
    ],
    "selectors": [
      ".u-repost-of",
      ".comment_text",
      ".story_text"
    ]
  },
  {
    "id": "ported-artstationArtwork",
    "matches": [
      "www.artstation.com/artwork/*"
    ],
    "excludeSelectors": [
      ".project-description a"
    ],
    "selectors": [
      ".project-description",
      "div.project-comment-text",
      ".asset-caption"
    ]
  },
  {
    "id": "ported-googleSearch",
    "matches": [
      "www.google.*/search*"
    ],
    "blockMinTextCount": 32,
    "wrapperSuffix": "",
    "excludeSelectors": [
      "a h3 + div",
      "div#sfooter",
      ".b5ZQcf",
      ".CEMjEf",
      ".MgUUmf.NUnG9d",
      "#result-stats",
      "[role=navigation]",
      "div.sCuL3",
      "div.eFM0qc.BCF2pd",
      "div.WZ8Tjf",
      "div.adDDi",
      "#headerSection",
      "#rateChatDiv",
      ".title-D5Lgyj",
      "[data-attrid='VisualDigestVideoResult']",
      ".search-enhance-WDIEkP h4",
      ".SPZz6b h2",
      ".CtCigf",
      ".VLkRKc",
      ".EbH0bb",
      ".Wr0c6d",
      ".jleFbf",
      "#searchform",
      ".yg51vc",
      ".CbAZb",
      ".B6fmyf.byrV5b.Mg1HEd",
      "[class='SPa6uf Hqu6dd OSrXXb']",
      "[class='ZtihLe YrbPuc']",
      "[class='kb0PBd A9Y9g'] .TXwUJf,[class='kb0PBd cvP2Ce'] .TXwUJf",
      "[class='wep10b vDF3Oc jIrdcd'],[class='gqF9jc YrbPuc']",
      "span[data-ts]"
    ],
    "isTranslateTitle": false,
    "additionalExtraBlockSelectors": [
      ".MUFPAc",
      "[role=heading]"
    ],
    "additionalExcludeSelectors": [
      "[jscontroller='UsftYd']"
    ],
    "additionalInjectedCss": [
      ".V82bz,.uAKcGb,.F0FGWb,.Hdw6tb,.M1Sizc,.XVPTd,.Yt787.JGD2rd,.ITZIwc {-webkit-line-clamp: unset!important;max-height: unset!important;}",
      ".pe7FNb {-webkit-line-clamp: unset!important;}",
      ".promotion-3PDMAb {display: none!important;}",
      "div[data-content-feature='1'] > div {-webkit-line-clamp: unset!important;max-height: unset!important;}",
      "div[style='-webkit-line-clamp:*'] {-webkit-line-clamp: unset!important;max-height: unset!important;}",
      "div[role='heading'][id^='news_title_tsuid_'][data-bf-p='1'] {-webkit-line-clamp: unset!important;height: auto!important;overflow: visible!important;}",
      ".Pw4Ldf.RsCEN {height:unset!important;}",
      ".related-question-pair {overflow:auto!important;}"
    ]
  },
  {
    "id": "ported-lowendtalk",
    "matches": [
      "lowendtalk.com"
    ],
    "selectors": [
      "[role=heading]",
      "h1",
      ".userContent",
      ".DismissMessage",
      ".PanelColumn",
      ".Meta-Discussion"
    ],
    "excludeSelectors": [
      ".ClearFix .Count"
    ]
  },
  {
    "id": "ported-indiehackers",
    "matches": [
      "www.indiehackers.com"
    ],
    "additionalExcludeSelectors": [
      ".portal-entry__date",
      ".portal-entry__byline",
      ".firestore-post__header-metadata",
      ".story__counts",
      ".story__time-ago",
      ".story__byline",
      ".partnerships__age",
      ".job__pay",
      ".author-bio__name-link",
      ".comment__footer"
    ],
    "additionalInjectedCss": [
      ".meetups__meetup-name,.partnerships__title { -webkit-line-clamp: unset!important;max-height: unset!important; }"
    ]
  },
  {
    "id": "ported-deepwiki",
    "matches": [
      "deepwiki.com"
    ],
    "additionalExcludeSelectors": [
      "[class*='flex items-center break-all rounded-l px-2 py-1.5 bg-[#e5e5e5] text-[#333333] dark:bg-[#252525] dark:text-[#e4e4e4] rounded-r']",
      "[class*='mb-1 mr-1 inline-flex items-stretch font-mono text-xs !no-underline transition-opacity hover:opacity-75']"
    ]
  },
  {
    "id": "ported-libreddit",
    "matches": [
      "libreddit.de"
    ],
    "selectors": [
      "h2.post_title",
      ".comment_body > .md"
    ]
  },
  {
    "id": "ported-newyorker",
    "matches": [
      "www.newyorker.com"
    ],
    "excludeSelectors": [
      "[data-testid=PersistentTop]",
      "[data-testid=StackedNavigationHeader]"
    ]
  },
  {
    "id": "ported-typora",
    "matches": [
      "typora.io"
    ],
    "excludeSelectors": [
      ".tab-slider--nav"
    ]
  },
  {
    "id": "ported-startme",
    "matches": [
      "start.me"
    ],
    "selectors": [
      ".rss-article__title",
      ".rss-articles-list__article-link",
      ".rss-showcase__title",
      ".rss-showcase__text"
    ]
  },
  {
    "id": "ported-lesswrong",
    "matches": [
      "www.lesswrong.com"
    ],
    "additionalExcludeSelectors": [
      ".PostsPagePostHeader-authorAndSecondaryInfo",
      ".Answer-answerHeader",
      "time",
      ".CommentsItemMeta-root",
      ".CommentsListMeta-root",
      ".CommentsTableOfContents-tocPostedAt",
      ".CommentsTableOfContents-commentAuthor",
      ".CommentBottom-bottom"
    ],
    "additionalExtraBlockSelectors": [
      "span.commentOnSelection"
    ]
  },
  {
    "id": "ported-cnbc",
    "matches": [
      "www.cnbc.com"
    ],
    "additionalInjectedCss": [
      ".Card-titleContainer > div:has(.bf-translate-wrapper) {-webkit-line-clamp: unset!important;max-height: unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "#GlobalNavigation",
      "#GlobalFooter",
      ".LiveBlogHeader-timestampAndShareBarContainer",
      ".LiveBlogHeader-liveUpdatesPill",
      ".QuoteInBody-inlineButton"
    ]
  },
  {
    "id": "ported-dailyDev",
    "matches": [
      "app.daily.dev"
    ],
    "selectors": [
      "h1",
      ".typo-body",
      "article h3",
      "[class^=markdown_markdown]"
    ]
  },
  {
    "id": "ported-missav",
    "matches": [
      "https://missav.*/*"
    ],
    "additionalExcludeSelectors": [
      ".leading-normal",
      "[class='absolute bottom-1 right-1 rounded-lg px-2 py-1 text-xs text-nord5 bg-gray-800 bg-opacity-75']",
      "[class='absolute bottom-1 left-1 rounded-lg px-2 py-1 text-xs text-nord5 bg-blue-800 bg-opacity-75']"
    ]
  },
  {
    "id": "ported-javbus",
    "matches": [
      "https://www.javbus.com/*"
    ],
    "excludeSelectors": [
      ".item-tag",
      "date"
    ]
  },
  {
    "id": "ported-spankbang",
    "matches": [
      "https://spankbang.com/*"
    ],
    "excludeSelectors": [
      ".stats",
      ".thumb"
    ],
    "additionalExtraBlockSelectors": [
      ".searches > a",
      ".tag > a",
      ".extra > a",
      ".positions > li"
    ]
  },
  {
    "id": "ported-javdb",
    "matches": [
      "https://javdb*.com/*"
    ],
    "excludeSelectors": [
      ".video-number",
      ".score",
      ".has-addons"
    ]
  },
  {
    "id": "ported-uxtension",
    "matches": [
      "www.uxento.io"
    ],
    "excludeSelectors": [
      "article div[class='flex justify-between items-center px-3']",
      "article div[class='flex items-center gap-2 mb-2']",
      "article div[class='flex justify-between items-center pr-4']",
      "article div[class='px-3 pb-3 pt-1 grid grid-cols-2 gap-4']",
      "article div[class='flex flex-wrap gap-1 mt-1']",
      "article div[class='flex items-center gap-3 pr-12']"
    ],
    "selectors": [
      "[class='px-4 pb-4 text-sm leading-relaxed break-words text-white overflow-hidden']",
      "[class='text-xs leading-relaxed break-words text-[#AAAAB9] mb-2 overflow-hidden']",
      "[class='px-4 pb-4 text-sm leading-relaxed break-words text-white']",
      "[class='text-xs leading-relaxed break-words text-[#AAAAB9] mb-2']",
      "[class='flex min-h-screen flex-col overflow-hidden supports-[overflow:clip]:overflow-clip'] section",
      "h2",
      "article",
      "article h2",
      "article p"
    ]
  },
  {
    "id": "ported-j7tracker",
    "matches": [
      "j7tracker.io"
    ],
    "additionalExcludeSelectors": [
      ".tweet-author",
      ".ai-suggestions-panel",
      ".following-update-content",
      "[class*='-header']",
      "button",
      ".pause-indicator"
    ]
  },
  {
    "id": "ported-healthline",
    "matches": [
      "www.healthline.com"
    ],
    "excludeSelectors": [
      ".icon-hl-trusted-source-after"
    ]
  },
  {
    "id": "ported-skinstore",
    "matches": [
      "www.skinstore.com"
    ],
    "excludeSelectors": [
      ".responsiveFlyoutMenu_levelOneLink"
    ],
    "paragraphMinTextCount": 4
  },
  {
    "id": "ported-visualstudioMarketplace",
    "matches": [
      "marketplace.visualstudio.com"
    ],
    "additionalExcludeSelectors": [
      ".core-info-second-row",
      ".core-info-third-row",
      ".meta-data-list",
      ".item-title",
      ".breadcrumb",
      ".itemDetails-right",
      ".ux-user-name",
      ".ux-updated-date",
      ".ux-item-second-row-wrapper",
      ".stats-and-offer",
      ".header-container"
    ],
    "atomicBlockSelectors": [
      ".core-info-cell > div.name"
    ]
  },
  {
    "id": "ported-sciencedirect",
    "matches": [
      "www.sciencedirect.com"
    ],
    "stayOriginalSelectors": [
      "span.display figure",
      "span.formula",
      "span.math"
    ],
    "enableRichTranslate": true,
    "additionalExtraBlockSelectors": [
      "span.display",
      "span.captions",
      "span[id^=cap]"
    ],
    "additionalExcludeSelectors": [
      ".bibliography",
      ".author-group"
    ],
    "additionalInjectedCss": [
      "h2 {font-size:unset;}",
      ".u-clamp-2-lines {-webkit-line-clamp:unset!important;}",
      ".bf-translate-wrapper {content-visibility:auto;}"
    ]
  },
  {
    "id": "ported-explainshell",
    "matches": [
      "explainshell.com"
    ],
    "selectors": [
      "[class='help-box']"
    ]
  },
  {
    "id": "ported-googlePlay",
    "matches": [
      "play.google.com"
    ],
    "excludeSelectors": [
      ".vlGucd",
      ".ubGTjb",
      ".page-nums"
    ]
  },
  {
    "id": "ported-foxnews",
    "matches": [
      "www.foxnews.com"
    ],
    "shadowRootSelectors": [
      "[data-spot-im-module-default-area='conversation'] > div"
    ],
    "excludeSelectors": [
      ".site-footer",
      ".components-MessageDetails-index__message-details-wrapper",
      "div[class^=SlideDown__container]",
      ".components-MessageActions-index__messageActionsWrapper",
      "span[data-openweb-allow-amp]",
      "div.spcv_typing-users"
    ],
    "excludeTags": [
      "TEXT",
      "IMG",
      "SUB",
      "SUP",
      "CODE",
      "TT",
      "ASIDE"
    ]
  },
  {
    "id": "ported-construct",
    "matches": [
      "www.construct.net"
    ],
    "excludeMatches": [
      "preview.construct.net",
      "editor.construct.net"
    ],
    "stayOriginalSelectors": [
      "a.usernameReference"
    ],
    "additionalExcludeSelectors": [
      "div.topNav",
      "div.usernameLink",
      "ul.authorDetails",
      "ul.tagViewer",
      "ul.breadCrumbNav",
      "ul.subForumForums",
      "ul.postTools",
      "li.comment ul.controls",
      "div.forumTopNavWrap",
      "div.downloadWrap",
      "div.articleLeftMenu",
      "div.usernameTextWrap",
      "div.favouriteWrap",
      "div.bannerWrapper",
      "div.viewAddonRightMenu",
      "div.extendedMenu.addonsSubMenu",
      "#BottomLinks.bottomLinks",
      "div#LeftSide.leftSide",
      "div#BottomWrap.bottomWrap",
      "div.courseListWrap div.overview",
      "div.conversationControls",
      "div.contentWrapper h1",
      "td.location a#LocationLink",
      "#TopLevelComments .topBar",
      "#TopLevelComments .controls",
      ".tagViewWrap",
      ".changeCount",
      ".otherStats",
      ".FilterMenu",
      ".mobileTopicStats",
      ".forumControlsWrapper",
      ".forumsBottomNavWrap",
      ".breadCrumbNav",
      ".favouriteWrap",
      ".usernameLink",
      ".followWrapper",
      ".blogPostStats",
      ".manualContent dl dt"
    ]
  },
  {
    "id": "ported-fandom",
    "matches": [
      "*.fandom.com"
    ],
    "additionalExcludeSelectors": [
      "header.fandom-community-header",
      "div.ph-registration-buttons"
    ],
    "isTransformPreTagNewLine": true,
    "additionalExtraBlockSelectors": [
      ".mp-nav a"
    ],
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper {display: unset!important;}"
    ]
  },
  {
    "id": "ported-auth0Openai",
    "matches": [
      "auth0.openai.com"
    ],
    "excludeSelectors": [
      "form",
      "header > h1"
    ]
  },
  {
    "id": "ported-janitorai",
    "matches": [
      "https://janitorai.com"
    ],
    "excludeSelectors": [
      "[data-testid=virtuoso-scroller] .css-104fsj *"
    ]
  },
  {
    "id": "ported-glasp",
    "matches": [
      "glasp.co"
    ],
    "excludeSelectors": [
      ".home_overview_list_content_wrapper"
    ]
  },
  {
    "id": "ported-developerChrome",
    "matches": [
      "developer.chrome.com"
    ],
    "excludeSelectors": [
      "web-tabs",
      "ul.code-sections--summary"
    ]
  },
  {
    "id": "ported-ft",
    "matches": [
      "www.ft.com"
    ],
    "excludeSelectors": [
      "header",
      "[aria-labelledby=cookie-banner-aria-label]",
      "footer",
      "[aria-label='Primary navigation']"
    ]
  },
  {
    "id": "ported-gitlab",
    "matches": [
      "gitlab.com"
    ],
    "excludeSelectors": [
      ".tree-content-holder",
      "nav",
      ".home-panel-metadata",
      "div[data-testid=project_topic_list]",
      ".commit"
    ]
  },
  {
    "id": "ported-appleinsider",
    "matches": [
      "appleinsider.com"
    ],
    "excludeSelectors": [
      "#topic-nav"
    ]
  },
  {
    "id": "ported-jetbrains",
    "matches": [
      "https://*.jetbrains.com"
    ],
    "excludeSelectors": [
      ".toolbar__ee8",
      "[data-test=\"left-sidebar\"]"
    ],
    "additionalExtraBlockSelectors": [
      "[data-test=prompt]"
    ],
    "additionalExcludeSelectors": [
      ".comment__info",
      ".symbol.monospace"
    ]
  },
  {
    "id": "ported-theverge",
    "matches": [
      "www.theverge.com"
    ],
    "shadowRootSelectors": [
      "div#coral_thread > div"
    ],
    "additionalExcludeSelectors": [
      ".k8dtcj0",
      "._2xqpwjf._2xqpwj0"
    ],
    "additionalExtraBlockSelectors": [
      "[role='article'] p"
    ]
  },
  {
    "id": "ported-simp",
    "matches": [
      "https://beta.simp.red/trans*"
    ],
    "mainFrameSelector": ".simpread-read-root"
  },
  {
    "id": "ported-lookintobitcoin",
    "matches": [
      "https://www.lookintobitcoin.com/charts/*"
    ],
    "excludeSelectors": [
      "svg"
    ]
  },
  {
    "id": "ported-explainpaper",
    "matches": [
      "https://www.explainpaper.com/reader*"
    ],
    "isTranslateTitle": false,
    "selectors": [
      ".leading-relaxed",
      ".chat-messages p",
      ".text-sm"
    ]
  },
  {
    "id": "ported-wandb",
    "matches": [
      "wandb.ai"
    ],
    "additionalStayOriginalSelectors": [
      "span[data-slate-inline=true]"
    ]
  },
  {
    "id": "ported-zendesk",
    "matches": [
      "https://*.zendesk.com/agent/*"
    ],
    "selectors": [
      "[data-test-id*=subject]",
      "[data-test-id*=content] > span",
      ".zd-comment",
      ".title"
    ]
  },
  {
    "id": "ported-migadu",
    "matches": [
      "webmail.migadu.com"
    ],
    "selectors": [
      ".bodyText"
    ]
  },
  {
    "id": "ported-thehackernews",
    "matches": [
      "thehackernews.com"
    ],
    "excludeSelectors": [
      "span#blog-pager-older-link",
      "span.h-datetime"
    ]
  },
  {
    "id": "ported-brown",
    "matches": [
      "cs.brown.edu"
    ],
    "excludeSelectors": [
      ".SCodeFlow"
    ]
  },
  {
    "id": "ported-thehill",
    "matches": [
      "thehill.com"
    ],
    "injectedCss": [
      ".most-popular-item { max-height: unset !important; }",
      ".most-popular-item__link { -webkit-line-clamp: unset !important; }"
    ],
    "excludeSelectors": [
      "div.featured-cards__byline",
      "div.list-item__meta",
      ".tags__item",
      "div.extended-scroll__header",
      ".submitted-by",
      ".site-header--has-alert-banner",
      ".homepage__container__opinion__item__byline",
      ".homepage__container__header",
      ".archive__item__meta"
    ]
  },
  {
    "id": "ported-ubuntu",
    "matches": [
      "manpages.ubuntu.com"
    ],
    "selectors": [
      "pre"
    ]
  },
  {
    "id": "ported-promptingguide",
    "matches": [
      "www.promptingguide.ai"
    ],
    "selectors": [
      "article",
      "li"
    ]
  },
  {
    "id": "ported-yandexIndex",
    "matches": [
      "https://yandex.com/"
    ],
    "selectors": [
      ".tabs__item-text"
    ]
  },
  {
    "id": "ported-react",
    "matches": [
      "react.dev"
    ],
    "additionalInjectedCss": [
      "[class*='h-\\[40px\\]'] {height: unset !important;}"
    ]
  },
  {
    "id": "ported-allmyfaves",
    "matches": [
      "https://allmyfaves.com/"
    ],
    "selectors": [
      "p"
    ],
    "paragraphMinTextCount": 2
  },
  {
    "id": "ported-kadaza",
    "matches": [
      "https://www.kadaza.com/"
    ],
    "selectors": [
      ".header span.title",
      ".custom-content-footer"
    ],
    "paragraphMinTextCount": 2
  },
  {
    "id": "ported-genuine",
    "matches": [
      "blog.genuine.com"
    ],
    "excludeSelectors": [
      "div.enlighter"
    ]
  },
  {
    "id": "ported-chinadaily",
    "matches": [
      "www.chinadaily.com.cn"
    ],
    "injectedCss": [
      "a { height: unset !important; }",
      "li { height: unset !important; }",
      "div { height: unset !important; }",
      ".bf-translate-inner {color:black;}"
    ],
    "excludeSelectors": [
      ".topNav",
      ".topNav2_art > span",
      ".topNav_art2 > .dropdown",
      ".dibu-three",
      ".topBar",
      "#div_currpage"
    ]
  },
  {
    "id": "ported-braynzarsoft",
    "matches": [
      "www.braynzarsoft.net"
    ],
    "additionalExcludeSelectors": [
      "#content-header",
      ".sidebar-section",
      ".rating-box",
      ".tutorial-stat",
      "#bookmark-btn",
      ".question-footer",
      ".adsbygoogle",
      ".footer",
      ".type",
      ".views",
      ".questioninputcode"
    ],
    "additionalInjectedCss": [
      ".tutorial-desc {overflow: scroll !important;}",
      ".question-title {display:inline-flex !important;}"
    ]
  },
  {
    "id": "ported-yuque",
    "matches": [
      "https://www.yuque.com/*"
    ],
    "excludeSelectors": [
      ".lark-virtual-tree"
    ]
  },
  {
    "id": "ported-dw",
    "matches": [
      "www.dw.com"
    ],
    "excludeSelectors": [
      ".focus-menu-shown"
    ]
  },
  {
    "id": "ported-feedly",
    "matches": [
      "feedly.com"
    ],
    "excludeSelectors": [
      ".Leftnav"
    ]
  },
  {
    "id": "ported-whatsapp",
    "matches": [
      "web.whatsapp.com"
    ],
    "selectors": [
      "._akbu",
      "[role=list]",
      ".copyable-text",
      ".quoted-mention"
    ],
    "wrapperPrefix": "\n",
    "wrapperSuffix": "<br/>",
    "enableRichTranslate": false,
    "additionalExcludeSelectors": [
      "[aria-hidden=true]"
    ],
    "additionalExtraInlineSelectors": [
      ".x1lliihq"
    ]
  },
  {
    "id": "ported-drizzle",
    "matches": [
      "orm.drizzle.team"
    ],
    "additionalExcludeSelectors": [
      "[class^='codetabs_tab']",
      ".npm__tab"
    ]
  },
  {
    "id": "ported-yahoo",
    "matches": [
      "*.yahoo.*"
    ],
    "isTransformPreTagNewLine": true,
    "additionalExcludeSelectors": [
      "._ys_jiqava",
      "#Col2-5-Rmp-Proxy",
      ".readmore",
      ".ticker-item-wrapper",
      ".ticker-list",
      ".footer"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp'],h3.clamp {-webkit-line-clamp:unset!important;}",
      "#atomic .Mt\\(20px\\) {margin-top: 100px;}",
      "[class*='LineClamp'] {-webkit-line-clamp:unset;max-height:unset;}",
      "a[class*='js-content-viewer']> div[class*='Td\\(n\\)'] {overflow: scroll;}",
      "[class*='_ys_24482e'] {-webkit-line-clamp:unset;}",
      "#Aside > :first-child {overflow:scroll;}"
    ],
    "additionalExtraBlockSelectors": [
      ".SIPGg",
      ".sc-kzMCTH.pSZXj"
    ],
    "likePreSelectors": [
      ".highLightSearchTarget",
      ".body-wrapper",
      "body"
    ]
  },
  {
    "id": "ported-businessinsider",
    "matches": [
      "www.businessinsider.com"
    ],
    "excludeSelectors": [
      "header",
      "nav",
      "section.live-updates-module "
    ]
  },
  {
    "id": "ported-goodreads",
    "matches": [
      "www.goodreads.com"
    ],
    "excludeSelectors": [
      ".badgeYear",
      ".gr-mediaBox__desc",
      ".bookVotedRow",
      ".minirating",
      "div[itemprop='aggregateRating']",
      ".wtrButtonContainer",
      ".RatingsHistogram__labelTitle",
      ".FollowButton",
      ".siteHeader__topLevelLink",
      "#books > thead",
      "td[class*='rating']",
      "td[class*='shelves']",
      "td[class*='date_read']",
      "td[class*='date_added']",
      "td[class*='actions']"
    ]
  },
  {
    "id": "ported-bugsKde",
    "matches": [
      "bugs.kde.org"
    ],
    "additionalExcludeSelectors": [
      ".bz_first_comment_head",
      ".bz_comment_head",
      ".related_actions"
    ]
  },
  {
    "id": "ported-plati",
    "matches": [
      "plati.market"
    ],
    "additionalInjectedCss": [
      ".card .custom-link{-webkit-line-clamp: unset !important;}"
    ]
  },
  {
    "id": "ported-kaggle",
    "excludeTags": [
      "i",
      "button"
    ],
    "matches": [
      "www.kaggle.com"
    ],
    "additionalExcludeSelectors": [
      ".sc-kHItYk.kCjSZT",
      ".sc-hagvSa.guBIfV",
      ".sc-jhZTHU.btgPPn",
      "#editor-sidebar-scroll-container"
    ],
    "additionalInjectedCss": [
      ".km-listitem--large {height:unset !important;}",
      ".km-listitem--large .jWyUHl {height:unset !important;}",
      "[role=listitem] {overflow:scroll;}",
      "[role=listitem] div {-webkit-line-clamp:unset;}",
      "[class*='km-listitem--medium'] {height:unset !important;}",
      ".MuiListItem-root a > div :nth-child(2) {height:unset !important;}"
    ]
  },
  {
    "id": "ported-cnn",
    "matches": [
      "*.cnn.com"
    ],
    "additionalExcludeSelectors": [
      ".ad-slot-header__wrapper",
      "#pageFooter"
    ]
  },
  {
    "id": "ported-uni-trier",
    "matches": [
      "dblp.uni-trier.de"
    ],
    "selectors": [
      "h1",
      "h2",
      ".title",
      ".external",
      "dd p"
    ],
    "excludeSelectors": [
      ".side-column"
    ]
  },
  {
    "id": "ported-docs-swift",
    "matches": [
      "docs.swift.org"
    ],
    "selectors": [
      ".content",
      "#menu"
    ]
  },
  {
    "id": "ported-forums-zotero",
    "matches": [
      "forums.zotero.org"
    ],
    "selectors": [
      ".page-sidebar",
      ".page-content"
    ]
  },
  {
    "id": "ported-chosun",
    "matches": [
      "www.chosun.com"
    ],
    "injectedCss": [
      "body {word-break: unset!important;}"
    ]
  },
  {
    "id": "ported-yna",
    "matches": [
      "*.yna*"
    ],
    "injectedCss": [
      "font > br {display:none}"
    ]
  },
  {
    "id": "ported-wiley",
    "matches": [
      "*.wiley.com"
    ],
    "excludeMatches": [
      "onlinelibrary.wiley.com/action/downloadSupplement*"
    ],
    "additionalExcludeSelectors": [
      ".loa-authors",
      ".MuiBox-root > .MuiTypography-root.MuiTypography-body2"
    ]
  },
  {
    "id": "ported-pixiv",
    "matches": [
      "www.pixiv.net"
    ],
    "injectedCss": [
      "[id*='expandable-paragraph'] {max-height:unset!important;}"
    ]
  },
  {
    "id": "ported-jstor",
    "matches": [
      "www.jstor.org"
    ],
    "additionalExcludeSelectors": [
      ".audio-duration",
      "[data-qa='card-item-count']"
    ]
  },
  {
    "id": "ported-tandfonline",
    "matches": [
      "*.tandfonline.com"
    ],
    "additionalExtraInlineSelectors": [
      "span.off-screen"
    ]
  },
  {
    "id": "ported-liquipedia",
    "matches": [
      "liquipedia.net"
    ],
    "additionalExcludeSelectors": [
      ".carousel-item"
    ]
  },
  {
    "id": "ported-svelte",
    "matches": [
      "svelte.dev/docs/*",
      "learn.svelte.dev"
    ],
    "selectors": [
      ".text"
    ]
  },
  {
    "id": "ported-curseforge",
    "matches": [
      "www.curseforge.com"
    ]
  },
  {
    "id": "ported-readthedocs",
    "matches": [
      "*.readthedocs.*"
    ]
  },
  {
    "id": "ported-nexusmods",
    "matches": [
      "www.nexusmods.com"
    ],
    "excludeMatches": [
      "https://www.nexusmods.com/games/*"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp-'] {-webkit-line-clamp: unset!important; max-height: unset!important;}"
    ]
  },
  {
    "id": "ported-nextjs",
    "matches": [
      "nextjs.org"
    ],
    "additionalInjectedCss": [
      "[data-bf-state=dual] .styled-scrollbar ul li ul li ul li ul li a {white-space:nowrap!important;}",
      "[data-bf-state=dual] .styled-scrollbar ul li font.bf-translate-wrapper {text-align: right;width: 100%;}"
    ]
  },
  {
    "id": "ported-dcinside",
    "matches": [
      "*.dcinside.com"
    ],
    "additionalExcludeSelectors": [
      ".num",
      ".time"
    ],
    "additionalInjectedCss": [
      ".time_best .typet_list li a {font-size:unset !important;}",
      "font {background:unset!important;padding:unset!important;}"
    ]
  }
]);
