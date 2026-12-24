/**
 * Auto-generated non-video, non-ebook, non-PDF, non-manga builtin webpage translation rules.
 * Compiled from Immersive Translate 1.35.4_0 default_config.json (569 web rules)
 * plus 53 extra unique site rules. Total generated rules: 622.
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
    "span.bf-inline-run",
    "pre",
    "pre code",
    ".uacc-clickable"
  ],
  "atomicBlockSelectors": [
    "relin-hc",
    "x-p",
    "app-keyword-content"
  ],
  "injectedCss": [
    ".bf-translate-wrapper[dir='rtl'] {text-align: right;display:block!important;}",
    "[dir='rtl'] .bf-translate-wrapper:not([dir]) {text-align:left;direction:ltr;}",
    ".bf-translate-wrapper {word-break:break-word; user-select:text; font-feature-settings:normal;}",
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
  "paragraphMinTextCount": 2,
  "paragraphMinWordCount": 1,
  "blockMinTextCount": 100,
  "detectParagraphLanguage": true
});

export const GENERATED_SITE_RULES = Object.freeze([
  {
    "id": "spacebattles-library",
    "matches": [
      "https://forums.spacebattles.com/library/*"
    ],
    "additionalExtraBlockSelectors": [
      ".structItem-tagBlock > a.tagItem"
    ]
  },
  {
    "id": "windhawk",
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
    "id": "babelR-render",
    "selectorMatches": [
      ".babelR-offline-render"
    ],
    "excludeSelectors": [
      ".babelR-offline-reflow-container",
      ".babelR-offline-preserve-container"
    ]
  },
  {
    "id": "picscheme",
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
    "id": "simpread",
    "selectorMatches": [
      "div.simpread-read-root.simpread-read-root-show > sr-read"
    ],
    "mainFrameSelector": "div.simpread-read-root.simpread-read-root-show > sr-read"
  },
  {
    "id": "hangejp",
    "matches": [
      "arad.hange.jp",
      "arad.nexon.co.jp",
      "oapi.dingtalk.com",
      "login.dingtalk.com"
    ],
    "useIframePostMessage": false
  },
  {
    "id": "shopee",
    "matches": [
      "seller.shopee.*",
      "shopee.*"
    ],
    "additionalInjectedCss": [
      ".WBVL_7,.ellipsis-content {-webkit-line-clamp:unset!important;}"
    ],
    "isTransformPreTagNewLine": true,
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalLikePreSelectors": [
      "CODE"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ]
  },
  {
    "id": "shopee-webchat",
    "matches": [
      "seller.shopee.*/webchat/*"
    ],
    "additionalInjectedCss": [
      ".ReactVirtualized__Grid__innerScrollContainer:has(> div pre) { height: auto !important; max-height: none !important; overflow: visible !important; }",
      ".ReactVirtualized__Grid__innerScrollContainer:has(> div pre) > div { position: relative !important; top: auto !important; height: auto !important; }"
    ]
  },
  {
    "id": "fanbox",
    "matches": [
      "*.fanbox.cc"
    ],
    "isTransformPreTagNewLine": true,
    "additionalLikePreSelectors": [
      "[class^='Body__PostBodyText']"
    ],
    "additionalMutationExcludeSelectors": [
      "[class^='Body__PostBodyText']"
    ]
  },
  {
    "id": "fenoxo",
    "matches": [
      "www.fenoxo.com"
    ],
    "additionalLikePreSelectors": [
      ".mainText"
    ],
    "isTransformPreTagNewLine": true
  },
  {
    "id": "wikipedia",
    "matches": [
      "*.wikipedia.org"
    ],
    "paragraphMinWordCount": 2,
    "paragraphMinTextCount": 4,
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper { display: block !important; }",
      ".mwe-popups-extract {max-height:unset!important;height:unset!important;}",
      ".bf-translate-wrapper {content-visibility:auto;}"
    ],
    "excludeSelectors": [
      ".mw-editsection",
      ".mw-cite-backlink",
      "#p-lang-btn",
      "#right-navigation",
      "#p-associated-pages",
      ".vector-header"
    ],
    "additionalExcludeSelectors": [
      ".lazy-image-placeholder"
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
    "additionalGlobalStyles": {
      ".no-article-text-sister-projects li": "height:unset;"
    }
  },
  {
    "id": "twitter",
    "matches": [
      "twitter.com",
      "mobile.twitter.com",
      "tweetdeck.twitter.com",
      "pro.twitter.com",
      "platform.twitter.com/embed*",
      "x.com",
      "mobile.x.com",
      "tweetdeck.x.com",
      "pro.x.com",
      "platform.x.com/embed*"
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
      ".DocsMarkdown--link-external-icon"
    ],
    "removeStayOriginalSelectors": [
      "[data-testid='tweetText'] a",
      "[data-testid='UserDescription'] a",
      "[data-testid='HoverCard'] a",
      "[data-testid='UserCell'] a",
      "[data-testid='birdwatch-pivot'] a"
    ],
    "blockMinTextCount": 0,
    "blockMinWordCount": 0,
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
    "additionalLikePreSelectors": [
      "[data-testid=tweetText]",
      "[data-testid=tweetText] *",
      "[data-testid=longformRichTextComponent] .longform-unstyled span[data-text]"
    ],
    "isTransformPreTagNewLine": true,
    "advanceTransformPreTagNewLine": true,
    "advanceTransformPreTagMinTextCount": 1000,
    "advanceTransformPreTagMinLineCount": 10,
    "extraInlineSelectors": [
      "[data-testid=\"tweetText\"] div.r-xoduu5",
      "[data-testid=\"tweetText\"] span",
      "[data-testid=\"UserDescription\"] div",
      "[data-testid='HoverCard'] div[dir=auto] div",
      "[data-testid='HoverCard'] span[dir=auto] div"
    ],
    "ignoreZhCNandZhTW": true,
    "isTranslateTitle": false,
    "useIframePostMessage": false,
    "observeUrlChange": false,
    "paragraphMinTextCount": 2,
    "paragraphMinWordCount": 1
  },
  {
    "id": "zoom-asu",
    "matches": [
      "*.zoom.us/rec/*"
    ],
    "additionalExcludeSelectors": [
      ".player-share .video-js"
    ],
    "additionalMutationExcludeSelectors": [
      ".player-share .video-js *"
    ]
  },
  {
    "id": "zoom",
    "matches": [
      "*.zoom.us"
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
    "id": "team",
    "matches": [
      "teams.live.com",
      "teams.microsoft.com",
      "teams.cloud.microsoft"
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
    "id": "googleMeet",
    "matches": [
      "meet.google.com"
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
    "id": "openrouter",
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
    ],
    "globalStyles": {
      "button.text-primary-foreground": "height: 100%;white-space: normal;word-wrap: break-word;"
    }
  },
  {
    "id": "polymarket",
    "matches": [
      "polymarket.com"
    ],
    "additionalInjectedCss": [
      "div[data-index] p.decoration-2 {-webkit-line-clamp:unset;}",
      "div[data-index] .items-start.relative.gap-2.px-3.flex.w-full {height:unset; max-height:unset;}",
      "div[data-index] .absolute.w-full {overflow:scroll;}"
    ],
    "mixedMode": {
      "translationOnlySelectors": [
        "div[data-index] p.decoration-2",
        "button"
      ]
    },
    "additionalExcludeSelectors": [
      "number-flow-react",
      "button",
      "a.inline-flex"
    ]
  },
  {
    "id": "hoyolab",
    "matches": [
      "www.hoyolab.com"
    ],
    "removeExcludeTags": [
      "PRE"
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
    "id": "cbc-gem-text-track",
    "matches": [
      "gem.cbc.ca"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0
  },
  {
    "id": "chatter.hume.ai",
    "matches": [
      "chatter.hume.ai"
    ],
    "additionalExtraInlineSelectors": [
      "[class*=' flex-wrap'] > span"
    ]
  },
  {
    "id": "threads",
    "matches": [
      "www.threads.net",
      "www.threads.com"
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
    ],
    "globalStyles": {
      "span,.x569fbc": "max-height:unset;-webkit-line-clamp:unset;height:unset;white-space:unset;"
    }
  },
  {
    "id": "stackoverflow",
    "matches": [
      "stackoverflow.com",
      "*.stackexchange.com",
      "superuser.com",
      "askubuntu.com",
      "serverfault.com"
    ],
    "additionalExtraBlockSelectors": [
      "span.comment-copy"
    ],
    "globalStyles": {
      ".s-post-summary--content-excerpt": "-webkit-line-clamp:unset;"
    },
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
    ],
    "paragraphMinTextCount": 4,
    "paragraphMinWordCount": 2
  },
  {
    "id": "appleDeveloper",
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
    "id": "hackerNews",
    "matches": [
      "news.ycombinator.com"
    ],
    "excludeMatches": [
      "https://news.ycombinator.com/submit",
      "https://news.ycombinator.com/newsfaq.html",
      "https://news.ycombinator.com/newsguidelines.html",
      "https://news.ycombinator.com/security.html"
    ],
    "selectors": [
      ".titleline > a",
      ".comment > .commtext",
      ".toptext",
      "a.hn-item-title",
      ".hn-comment-text",
      ".hn-story-title"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper {content-visibility:auto;}"
    ],
    "excludeSelectors": [
      ".reply",
      ".comhead",
      ".subtext"
    ]
  },
  {
    "id": "quora",
    "matches": [
      "*.quora.com",
      "quora.com"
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
    ],
    "globalStyles": {
      ".qu-truncateLines--3": "-webkit-line-clamp: unset;"
    }
  },
  {
    "id": "oldReddit",
    "matches": [
      "old.reddit.com/*/.compact",
      "old.reddit.com/.compact",
      "www.reddit.com/*/.compact",
      "www.reddit.com/.compact"
    ],
    "selectors": [
      ".title > a",
      ".usertext-body"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "otherOldReddit",
    "matches": [
      "old.reddit.com"
    ],
    "selectors": [
      "p.title > a",
      "[role=main] .md-container",
      ".media-gallery .usertext",
      ".expando .usertext",
      ".res-expando-box .md"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "redditList",
    "matches": [
      "https://www.reddit.com/r/*/comments/*/*",
      "https://www.reddit.com/",
      "https://www.reddit.com/hot/",
      "https://www.reddit.com/new/",
      "https://www.reddit.com/top/"
    ],
    "excludeMatches": [
      "https://www.reddit.com/r/*/wiki/*"
    ],
    "observeUrlChange": true,
    "selectors": [
      "h1",
      ".PostHeader__post-title-line",
      "[data-click-id=body] h3",
      "[data-click-id=background] h3",
      "[data-testid=comment]",
      "[data-adclicklocation='title'] h3",
      "[data-adclicklocation=media]",
      "[data-testid='post-title-text']",
      ".PostContent",
      ".post-content",
      ".Comment__body",
      "faceplate-batch .md",
      "[slot=comment]",
      ".RichTextJSON-root",
      "[slot=title]",
      "[slot=text-body]",
      "p.title > a",
      "[role=main] .md-container",
      ".room-message-text",
      ".crosspost-title",
      "div.md[id^=t3_]",
      ".pt-md"
    ],
    "additionalExcludeSelectors": [
      "shreddit-comment-action-row",
      "faceplate-hovercard"
    ],
    "detectParagraphLanguage": true,
    "globalStyles": {
      "div.XPromoBottomBar": "display:none",
      "[class*='line-clamp']": "-webkit-line-clamp: unset",
      "a.pointer-events-none": "pointer-events: unset",
      "a.absolute.inset-0": "inset: unset !important;"
    }
  },
  {
    "id": "reddit",
    "matches": [
      "www.reddit.com"
    ],
    "excludeMatches": [
      "https://www.reddit.com/r/*/wiki/*",
      "https://www.reddit.com/settings/*",
      "https://www.reddit.com/message/sent/*"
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
    "paragraphMinWordCount": 2,
    "detectParagraphLanguage": true,
    "globalStyles": {
      "div.XPromoBottomBar": "display:none",
      "[class*='line-clamp']": "-webkit-line-clamp: unset"
    },
    "initialGlobalAttributes": {
      "a.inset-0": {
        "style": "inset: unset;"
      }
    }
  },
  {
    "id": "angel",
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
    "id": "reuters",
    "matches": [
      "www.reuters.com"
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
    "id": "npmjs",
    "matches": [
      "https://www.npmjs.com/package/*"
    ],
    "selectors": [
      "#tabpanel-readme > div:first-child"
    ]
  },
  {
    "id": "github",
    "matches": [
      "github.com"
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
    "useIframePostMessage": false,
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
    "additionalInjectedCss": [
      ".bpDald,.discussion-title {-webkit-line-clamp:unset!important;}",
      "li>div[class*='Box-sc'],div[class*='Box-sc']>button[class*='prc-Token-TokenBase'],li[class*='card-label-module']>button[class*='prc-Token-TokenBase'] {height:unset!important;}",
      "#memex-project-view-root [class*=table-row__StyledTableRow-sc],#memex-project-view-root [class*=base-cell-module__Box] {height:unset!important;}",
      "[class*='GridCard-module__description'] {-webkit-line-clamp: unset;}"
    ],
    "atomicBlockSelectors": [
      "[itemprop=description]"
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
    "enableRichTranslate": true,
    "additionalStayOriginalSelectors": [
      ".issue-link",
      ".markdown-body a[data-hovercard-type]"
    ],
    "detectParagraphLanguage": true,
    "globalStyles": {
      ".TimelineItem-body .Link--primary": "-webkit-line-clamp: unset;"
    },
    "isTransformPreTagNewLine": true
  },
  {
    "id": "github-blog",
    "matches": [
      "github.blog"
    ],
    "injectedCss": [
      "font {word-break: break-all !important;}"
    ],
    "allowNotranslate": true
  },
  {
    "id": "githubNotebook",
    "matches": [
      "notebooks.githubusercontent.com"
    ],
    "useIframePostMessage": false,
    "excludeSelectors": [
      "div.jp-CodeCell"
    ]
  },
  {
    "id": "rmit",
    "matches": [
      "www.rmit.edu.au"
    ],
    "injectedCss": [
      ".colfeature-content{height:unset!important;}"
    ]
  },
  {
    "id": "mfacebook",
    "matches": [
      "m.facebook.com"
    ],
    "selectors": [
      "div[dir=auto][style]",
      "div[dir=auto][class]",
      "span[lang]",
      "[data-pagelet=BizInboxMessengerMessageListContainer] span",
      "[data-pagelet=BizInboxContextCardDetail] span",
      "[data-type=container][data-mcomponent=MContainer][class='m displayed'] .native-text",
      "[data-mcomponent=ServerTextArea] .native-text"
    ],
    "additionalExcludeSelectors": [
      "[data-ad-comet-preview=message] [role=button]",
      "[role=button]"
    ],
    "injectedCss": [
      ".native-text.rslh {line-height:unset!important;}"
    ],
    "translationMode": "translation",
    "detectParagraphLanguage": true
  },
  {
    "id": "facebook",
    "matches": [
      "*.facebook.com"
    ],
    "excludeMatches": [
      "www.facebook.com/business/*",
      "business.facebook.com/*",
      "www.facebook.com/help*",
      "www.facebook.com/settings*",
      "www.facebook.com/ads/library/*",
      "developers.facebook.com/*",
      "www.facebook.com/v20.0/plugins/*",
      "www.facebook.com/support*",
      "www.facebook.com/terms*",
      "www.facebook.com/privacy*"
    ],
    "selectors": [
      "div[dir=auto][style]",
      "div[dir=auto][class]",
      "span[lang]",
      "[data-pagelet=BizInboxMessengerMessageListContainer] span",
      "[data-pagelet=BizInboxContextCardDetail] span",
      ".xod5an3",
      "[class='x1i10hfl xjbqb8w x1ejq31n xd10rxx x1sy0etr x17r0tee x972fbf xcfux6l x1qhh985 xm0m39n x9f619 x1ypdohk xt0psk2 xe8uvvx xdj266r x11i5rnm xat24cr x1mh8g0r xexx8yu x4uap5 x18d9i69 xkhd6sd x16tdsg8 x1hl2dhg xggy1nq x1a2a7pz x1sur9pj xkrqix3 xzsf02u x1pd3egz']",
      "#PNG_EXPORT",
      ".fb_content.clearfix",
      "[role='main']",
      "[role='region']",
      "[role='presentation']",
      "form#platformDialogForm"
    ],
    "additionalExcludeSelectors": [
      "[data-ad-comet-preview=message] [role=button]",
      "object[type='nested/pressable']",
      "[data-ad-rendering-role=profile_name]"
    ],
    "additionalInjectedCss": [
      "._4ik4._4ik5 {max-height:unset!important;}",
      ".native-text.rslh {line-height:unset!important;}"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "facebookV20VideoPlugin",
    "matches": [
      "www.facebook.com/v20.0/plugins/*"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "youtubeMobile",
    "matches": [
      "m.youtube.com"
    ],
    "selectors": [
      ".comment-text",
      "#content-text",
      ".media-item-headline",
      ".slim-video-information-title",
      ".yt-spec-button-view-model",
      ".yt-core-attributed-string > span",
      ".yt-core-attributed-string",
      ".shortsLockupViewModelHostMetadataTitle",
      ".YtmCommentRendererText",
      ".ytAttributedStringHost",
      ".title"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ],
    "additionalExcludeSelectors": [
      ".ytp-caption-window-container",
      "text",
      ".imt-caption-container",
      "ytd-live-chat-frame",
      ".ytm-badge-and-byline-item-byline"
    ],
    "additionalMutationExcludeSelectors": [
      ".imt-caption-container *"
    ],
    "wrapperPrefix": "",
    "wrapperSuffix": "",
    "observeUrlChange": true,
    "atomicBlockSelectors": [
      ".comment-text"
    ],
    "injectedCss": [
      ".bf-translate-wrapper img { width: 16px; height: 16px }",
      ".shortsLockupViewModelHostMetadataTitle,h4.compact-media-item-headline {max-height:unset !important;line-clamp:unset !important;overflow:unset !important;-webkit-line-clamp:unset !important;}",
      ".comment-text {max-height:unset;}",
      ".details,.subhead,.video-card-title,.media-item-headline {max-height:unset!important;-webkit-line-clamp:unset!important;}",
      "truncated-text-content {max-height: unset !important;}"
    ],
    "additionalExtraBlockSelectors": [
      ".caption-visual-line"
    ]
  },
  {
    "id": "twitch",
    "matches": [
      "www.twitch.tv"
    ],
    "additionalExcludeSelectors": [
      ".persistent-player",
      ".chat-line__username-container",
      ".chat-line__no-background span[aria-hidden=true]",
      "[data-a-target=animated-channel-viewers-count],.live-time"
    ]
  },
  {
    "id": "kick",
    "matches": [
      "kick.com",
      "www.kick.com"
    ],
    "injectedCss": [
      "html[data-bf-state=dual] #predictions-panel > div > .opacity-0, html[data-bf-state=translation] #predictions-panel > div > .opacity-0 { display: none !important; }"
    ]
  },
  {
    "id": "youtubeeducation",
    "matches": [
      "https://www.youtubeeducation.com/embed*"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "yotube-embed",
    "matches": [
      "https://www.youtube.com/embed*"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "youtube",
    "matches": [
      "www.youtube.com"
    ],
    "excludeMatches": [
      "https://www.youtube.com/t/terms_paidservice"
    ],
    "blockMinTextCount": 0,
    "blockMinWordCount": 0,
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "detectParagraphLanguage": true,
    "lineBreakMaxTextCount": 0,
    "additionalExcludeSelectors": [
      ".ytp-caption-window-container",
      "text",
      ".imt-caption-container",
      "ytd-button-renderer",
      ".ytp-sfn-content div :last-child",
      "yt-button-shape",
      "ytd-comments-header-renderer",
      "yt-content-metadata-view-model",
      "yt-description-preview-view-model button",
      ".yt-page-header-view-model__page-header-title"
    ],
    "removeExcludeSelectors": [
      "ytd-live-chat-frame"
    ],
    "injectedCss": [
      ".bf-translate-wrapper img { width: 16px; height: 16px }",
      ".metadata-snippet-container {max-height: unset !important;}",
      ".bf-translate-wrapper {text-align: left;}",
      ".bf-translate-wrapper[dir=rtl] {text-align: right;}",
      "#commentCanvas .cmt {display:flex;flex-direction: column;}",
      "#commentCanvas .cmt font br {display: none;}",
      "#video-title,h1.ytd-watch-metadata,.ytd-video-renderer,.yt-lockup-metadata-view-model-wiz__title {-webkit-line-clamp: unset !important;max-height: unset !important;}",
      "yt-formatted-string#video-title,.ShortsLockupViewModelHostOutsideMetadataTitle {-webkit-line-clamp: unset !important;max-height: unset !important;}",
      "ytd-expander.ytd-comment-renderer {--ytd-expander-max-lines: 1000;}",
      ".page-header-view-model-wiz__page-header-title--page-header-title-large {-webkit-line-clamp: unset !important;max-height: unset !important;}",
      "#title,#video-title,.yt-lockup-metadata-view-model__title,.ytLockupMetadataViewModelTitle,.shortsLockupViewModelHostOutsideMetadataTitle,h1.ytd-watch-metadata,.ytwFeedAdMetadataViewModelHostTextsStyleStandardHeadline {-webkit-line-clamp: unset !important;max-height: unset !important;}"
    ],
    "isTranslateTitle": false,
    "observeUrlChange": true,
    "selectors": [
      "yt-formatted-string[slot=content].ytd-comment-renderer",
      "yt-formatted-string.ytd-video-renderer",
      "yt-formatted-string#content-text",
      "h1",
      "yt-formatted-string#video-title",
      ".ytLockupMetadataViewModelTitle,.shortsLockupViewModelHostOutsideMetadataTitle",
      "yt-formatted-string.span",
      "span#video-title",
      "a#video-title",
      "yt-formatted-string.ytd-transcript-segment-renderer",
      "#description-inline-expander > yt-attributed-string > span",
      "yt-attributed-string > span",
      "yt-formatted-string > span",
      "ytd-notification-renderer .message",
      "#message",
      ".yt_to_text_transcript_text",
      "video-summary-content-view-model",
      ".yt-core-attributed-string",
      "#title",
      ".product-item-title",
      ".product-item-price",
      "#commentCanvas .cmt",
      ".ytwTranscriptSegmentViewModelHost",
      "ytd-shorts ytd-structured-description-content-renderer .ytVideoTitleHeaderViewModelTitle",
      "ytd-shorts ytd-expandable-video-description-body-renderer #plain-snippet-text"
    ],
    "additionalExtraBlockSelectors": [
      "yt-formatted-string.ytd-transcript-segment-renderer",
      ".caption-visual-line"
    ],
    "additionalLikePreSelectors": [
      "#description-inline-expander .yt-core-attributed-string span",
      "#content-text span"
    ],
    "isTransformPreTagNewLine": true,
    "additionalMutationExcludeSelectors": [
      ".imt-caption-container *"
    ],
    "urlChangeDelay": 2000,
    "wrapperPrefix": "<br/>",
    "wrapperSuffix": ""
  },
  {
    "id": "youtubekids",
    "matches": [
      "www.youtubekids.com"
    ],
    "blockMinTextCount": 0,
    "blockMinWordCount": 0,
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "detectParagraphLanguage": true,
    "lineBreakMaxTextCount": 0,
    "isTranslateTitle": false,
    "observeUrlChange": true,
    "globalStyles": {
      "#video-title": "-webkit-line-clamp: unset;max-height: unset;",
      "h1.ytd-watch-metadata": "-webkit-line-clamp: unset;max-height: unset;",
      "yt-formatted-string#video-title": "-webkit-line-clamp: unset;max-height: unset;",
      "ytd-expander.ytd-comment-renderer": "--ytd-expander-max-lines: 1000;",
      ".details.ytk-compact-video-renderer": "height: unset;",
      ".primary-text.ytk-compact-video-renderer": "-webkit-line-clamp: unset;max-height: unset;"
    }
  },
  {
    "id": "tvYoutube",
    "matches": [
      "tv.youtube.com"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "youtube-subtitle",
    "matches": [
      "www.youtube-nocookie.com",
      "music.youtube.com"
    ],
    "additionalExtraBlockSelectors": [
      ".caption-visual-line"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "additionalExcludeSelectors": [
      ".captions-text",
      ".ytp-caption-segment"
    ]
  },
  {
    "id": "instagramMessage",
    "matches": [
      "https://www.instagram.com/direct/*"
    ],
    "wrapperPrefix": "<br/>",
    "selectors": [
      "div[dir=auto].html-div"
    ]
  },
  {
    "id": "instagramPost",
    "matches": [
      "https://www.instagram.com/p/*",
      "https://www.instagram.com/reels/*"
    ],
    "blockMinTextCount": 1,
    "paragraphMinTextCount": 2,
    "excludeSelectors": [
      "hr+div span[dir=auto][style] > span"
    ],
    "removeExcludeSelectors": [
      "h1 br"
    ],
    "selectors": [
      "h1",
      "ul li h3+div span[dir=auto]",
      "hr+div span[dir=auto][style]",
      "div > div[dir=auto]",
      "div:not([class]) > div > div:nth-child(2)"
    ],
    "wrapperPrefix": "<br/>",
    "additionalInjectedCss": [
      "article ._aagw {position:unset !important;}"
    ],
    "immediatelyInjectedCss": [
      "article ._aagw {position:unset !important;}"
    ]
  },
  {
    "id": "otherInstagram",
    "matches": [
      "https://www.instagram.com/*"
    ],
    "excludeMatches": [
      "https://www.instagram.com/b/*"
    ],
    "blockMinWordCount": 1,
    "paragraphMinTextCount": 2,
    "selectors": [
      "h1",
      "article span[dir=auto] > span[dir=auto]",
      "._ab1y",
      "ul li h3+div span[dir=auto]",
      "hr+div span[dir=auto][style]",
      "span[dir=auto] > div > span",
      "div > h1[dir=auto]",
      ".x1fkh5qu.x1ddbhtg.x1dlrdel",
      "a[href*='explore/locations/']"
    ],
    "wrapperSuffix": "",
    "immediatelyInjectedCss": [
      "article ._aagw {position:unset !important;}"
    ]
  },
  {
    "id": "1paragraph",
    "matches": [
      "1paragraph.app"
    ],
    "selectors": [
      "#book"
    ]
  },
  {
    "id": "poeditor",
    "matches": [
      "https://poeditor.com/projects/*"
    ],
    "selectors": [
      ".comment-body",
      ".reference_language .source-string"
    ]
  },
  {
    "id": "substack",
    "matches": [
      "*.substack.com",
      "newsletter.rootsofprogress.org",
      "www.lennysnewsletter.com"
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
    "globalStyles": {
      ".reader2-clamp-lines": "max-height: unset; -webkit-line-clamp: unset;",
      "[class*='clamp-']": "max-height: unset; -webkit-line-clamp:unset;",
      ".blurb-text": "max-height: unset;",
      ".comment-body": "max-height: unset;",
      "[class*='_hideSelectio']": "overflow: scroll;"
    },
    "additionalExtraBlockSelectors": [
      ".reader2-post-title",
      ".tweet-link-top",
      ".tweet-link-bottom",
      ".expanded-link"
    ]
  },
  {
    "id": "seekingalpha",
    "matches": [
      "seekingalpha.com/article/*",
      "seekingalpha.com/news/*"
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
    "id": "hnAlgolia",
    "matches": [
      "hn.algolia.com"
    ],
    "selectors": [
      ".Story_title > a:first-child",
      ".Story_comment > span"
    ]
  },
  {
    "id": "readwise",
    "matches": [
      "read.readwise.io"
    ],
    "selectors": [
      "div[class^='_titleRow_']",
      "#document-text-content"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "inoreader",
    "matches": [
      "www.inoreader.com",
      "*.inoreader.com"
    ],
    "excludeMatches": [
      "https://www.inoreader.com/features*",
      "https://www.inoreader.com/blog*",
      "https://www.inoreader.com/discover*",
      "https://www.inoreader.com/contact*",
      "https://www.inoreader.com/pricing*",
      "https://www.inoreader.com/enterprise*"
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
    "observeUrlChange": false,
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
    "id": "aha",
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
    "id": "googleScholar",
    "matches": [
      "scholar.google.*/*",
      "scholar.google.com.*/*",
      "scholar.google.co.*/*"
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
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "googleMail",
    "matches": [
      "mail.google.com"
    ],
    "detectParagraphLanguage": true,
    "globalStyles": {
      "[role='listitem'] > div": "height:auto!important;white-space:unset!important;"
    }
  },
  {
    "id": "googleNews",
    "matches": [
      "news.google.com"
    ],
    "blockMinTextCount": 26,
    "blockMinWordCount": 5,
    "additionalInjectedCss": [
      ".oovtQ,.MCAGUe,.To2ZZb.DbQnIe {height: unset;}",
      "h4,.IBr9hb,.gPFEn{-webkit-line-clamp: unset!important;}",
      ".cp7Yvc > h2 {display: block;}"
    ],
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
    ]
  },
  {
    "id": "outlook",
    "matches": [
      "outlook.live.com"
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
    "id": "producthunt",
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
    ],
    "globalStyles": {
      "h5 + p": "height:unset;",
      ".noOfLines-1,.noOfLines-2,.noOfLines-3,.styles_noOfLines-2__k_Ta_,[data-test=\"post-name-481116\"]": "-webkit-line-clamp:unset;"
    },
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "codeforces",
    "matches": [
      "https://codeforces.com/*"
    ],
    "stayOriginalTags": [
      "[class^='MathJax']"
    ]
  },
  {
    "id": "discord",
    "matches": [
      "https://discord.com/channels/*"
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
    ],
    "enableRichTranslate": false,
    "detectParagraphLanguage": true,
    "wrapperPrefix": "<br />",
    "wrapperSuffix": "",
    "paragraphMinTextCount": 4,
    "paragraphMinWordCount": 2
  },
  {
    "id": "telegram",
    "matches": [
      "web.telegram.org/z/*",
      "web.telegram.org/a/*",
      "web.telegram.org/k/*",
      "web.telegram.org/k/"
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
    "additionalExtraBlockSelectors": [
      ".message.spoilers-container em",
      ".message.spoilers-container strong"
    ],
    "excludeSelectors": [
      ".time",
      ".peer-title",
      ".document.ext-rar,.bubble-name-forwarded",
      ".message.spoilers-container custom-emoji-element"
    ],
    "allowNotranslate": true,
    "detectParagraphLanguage": true
  },
  {
    "id": "githubGist",
    "matches": [
      "gist.github.com"
    ],
    "selectors": [
      ".markdown-body",
      ".readme"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "lobste",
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
    "id": "slack",
    "matches": [
      "*.slack.com"
    ],
    "selectors": [
      ".p-rich_text_block",
      ".p-message_pane__foreword",
      ".c-alert__message",
      "[data-qa=message_attachment_text]"
    ],
    "additionalStayOriginalSelectors": [
      "[data-qa=emoji]"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "artstationArtwork",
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
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "sydeny",
    "matches": [
      "sydney.instructuremedia.com"
    ],
    "domCheckTimeout": 1,
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0
  },
  {
    "id": "artstationLearning",
    "matches": [
      "www.artstation.com/learning/courses/*"
    ],
    "additionalSelectors": [
      "footer.learning-course-description.ng-star-inserted > span"
    ],
    "excludeSelectors": [
      ".learning-card-meta",
      ".vjs-text-track-display",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "artstationBlog",
    "matches": [
      "https://www.artstation.com/blogs",
      "https://www.artstation.com/blogs/*"
    ],
    "detectParagraphLanguage": true,
    "additionalSelectors": [
      ".comment-item-body"
    ],
    "atomicBlockSelectors": [
      ".author-headline",
      ".author-location"
    ],
    "excludeSelectors": [
      "blog-card-thumbnail",
      "blog-card-header",
      ".blog-card-author",
      ".blog-card-meta",
      ".blog-view-header",
      ".blog-grid-title",
      ".post-meta-header"
    ]
  },
  {
    "id": "figmaCommunity",
    "matches": [
      "www.figma.com/community/*"
    ],
    "excludeSelectors": [
      "div[class*='metadataRight']",
      "div[class*='commentMetaAndOptions']"
    ],
    "globalStyles": {
      "div[class*='mini_cardBottomRowSizing']": "height: 3em;"
    },
    "additionalSelectors": [
      "div[class*='mini_cardBottomRow_Metadata']"
    ],
    "stayOriginalSelectors": [
      "[data-tooltip='tooltip-user-info']"
    ]
  },
  {
    "id": "googleIndex",
    "matches": [
      "https://www.google.com/",
      "https://www.google.com.hk/"
    ],
    "excludeSelectors": [
      "#gb",
      "#SIvCob"
    ]
  },
  {
    "id": "googleSearch",
    "matches": [
      "www.google.*/search*"
    ],
    "blockMinTextCount": 32,
    "blockMinWordCount": 3,
    "wrapperSuffix": "",
    "detectParagraphLanguage": true,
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
      "div[role='heading'][id^='news_title_tsuid_'][data-imt-p='1'] {-webkit-line-clamp: unset!important;height: auto!important;overflow: visible!important;}",
      ".Pw4Ldf.RsCEN {height:unset!important;}",
      ".related-question-pair {overflow:auto!important;}"
    ],
    "isTranslateTitle": false
  },
  {
    "id": "lowendtalk",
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
    "id": "linkedinFeed",
    "matches": [
      "https://linkedin.com/feed/*"
    ],
    "selectors": [
      "h1",
      ".feed-shared-update-v2__description-wrapper"
    ]
  },
  {
    "id": "indiehackers",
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
    "allowNotranslate": true,
    "additionalInjectedCss": [
      ".meetups__meetup-name,.partnerships__title { -webkit-line-clamp: unset!important;max-height: unset!important; }"
    ]
  },
  {
    "id": "deepwiki",
    "matches": [
      "deepwiki.com"
    ],
    "additionalExcludeSelectors": [
      "[class*='flex items-center break-all rounded-l px-2 py-1.5 bg-[#e5e5e5] text-[#333333] dark:bg-[#252525] dark:text-[#e4e4e4] rounded-r']",
      "[class*='mb-1 mr-1 inline-flex items-stretch font-mono text-xs !no-underline transition-opacity hover:opacity-75']"
    ]
  },
  {
    "id": "libreddit",
    "matches": [
      "libreddit.de"
    ],
    "selectors": [
      "h2.post_title",
      ".comment_body > .md"
    ]
  },
  {
    "id": "notionSite",
    "matches": [
      "notion.site",
      "*.notion.site"
    ],
    "selectorMatches": [
      ".notion-html body",
      ".notion-app"
    ],
    "additionalLikePreSelectors": [
      "#main"
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true,
    "excludeSelectors": [
      ".notion-code-block"
    ],
    "injectedCss": [
      "[aria-label='Templates'] font br {display:none;}"
    ]
  },
  {
    "id": "newyorker",
    "matches": [
      "www.newyorker.com"
    ],
    "additionalSelectors": [
      "h1",
      "[data-testid=SummaryItemHed]"
    ],
    "excludeSelectors": [
      "[data-testid=PersistentTop]",
      "[data-testid=StackedNavigationHeader]"
    ],
    "urlChangeDelay": 2000
  },
  {
    "id": "typora",
    "matches": [
      "typora.io"
    ],
    "excludeSelectors": [
      ".tab-slider--nav"
    ]
  },
  {
    "id": "startme",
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
    "id": "scmp",
    "matches": [
      "www.scmp.com"
    ],
    "additionalSelectors": [
      ".info__subHeadline",
      ".section-content h2"
    ],
    "globalStyles": {
      ".topic__article-list": "height: unset;",
      ".adverisers__adveriser": "height: unset;",
      ".advertiser__content": "height: unset;",
      ".content-title__link": "display:unset;overflow:unset;-webkit-line-clamp:unset;",
      ".title__text": "max-height:unset; -webkit-line-clamp:unset;",
      ".news-list-item__news-title": "max-height:unset; -webkit-line-clamp:unset;",
      "a[class*='link'] > .link__headline": "max-height:unset; -webkit-line-clamp:unset;"
    }
  },
  {
    "id": "lesswrong",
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
    "id": "mastodon",
    "matches": [
      "mastodon.social",
      "mastodon.online",
      "kolektiva.social",
      "indieweb.social",
      "mastodon.world",
      "infosec.exchange"
    ],
    "excludeMatches": [
      "www.r-project.org"
    ],
    "selectorMatches": [
      "div#mastodon"
    ],
    "isTranslateTitle": false,
    "selectors": [
      "div.status__content__text",
      ".about__section__body",
      ".content",
      ".form-container",
      ".account__header__extra"
    ],
    "globalAttributes": {
      "[class='notranslate app-holder']": {
        "class": "app-holder"
      }
    }
  },
  {
    "id": "cnbc",
    "matches": [
      "www.cnbc.com"
    ],
    "urlChangeDelay": 1000,
    "globalStyles": {
      "[style*='-webkit-line-clamp']": "-webkit-line-clamp: unset!important;max-height: unset!important;"
    },
    "additionalInjectedCss": [
      ".Card-titleContainer > div:has(.bf-translate-wrapper) {-webkit-line-clamp: unset!important;max-height: unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "#GlobalNavigation",
      "#GlobalFooter",
      ".LiveBlogHeader-timestampAndShareBarContainer",
      ".LiveBlogHeader-liveUpdatesPill",
      ".QuoteInBody-inlineButton"
    ],
    "removeExtraBlockSelectors": [
      "button"
    ]
  },
  {
    "id": "dailyDev",
    "matches": [
      "app.daily.dev"
    ],
    "selectors": [
      "h1",
      ".typo-body",
      "article h3",
      "[class^=markdown_markdown]"
    ],
    "globalStyles": {
      ".line-clamp-3": "-webkit-line-clamp: unset"
    }
  },
  {
    "id": "pornhub",
    "matches": [
      "*.pornhub.com",
      "pornhub.com"
    ],
    "excludeMatches": [
      "*.pornhub.com/insights/*",
      "pornhub.com/insights/*"
    ],
    "additionalExtraBlockSelectors": [
      ".trendingNow",
      ".searchItem",
      ".tagcloud > a"
    ],
    "detectParagraphLanguage": true,
    "wrapperPrefix": "<br/>",
    "wrapperSuffix": "\n",
    "globalStyles": {
      "span.title": "height:unset; max-height:unset;",
      ".detailedInfo": "max-height:unset;",
      ".pcVideoListItem": "max-height:unset;",
      ".wrap": "height:unset;",
      ".entry-header": "height:unset;",
      ".entry-title > a": "height:unset;-webkit-line-clamp:unset;"
    }
  },
  {
    "id": "missav",
    "matches": [
      "https://missav.*/*"
    ],
    "globalStyles": {
      ".truncate": "white-space:unset;",
      ".overflow-y-hidden": "max-height:unset;overflow-y:unset;"
    },
    "additionalExcludeSelectors": [
      ".leading-normal",
      "[class='absolute bottom-1 right-1 rounded-lg px-2 py-1 text-xs text-nord5 bg-gray-800 bg-opacity-75']",
      "[class='absolute bottom-1 left-1 rounded-lg px-2 py-1 text-xs text-nord5 bg-blue-800 bg-opacity-75']"
    ]
  },
  {
    "id": "javbus",
    "matches": [
      "https://www.javbus.com/*"
    ],
    "globalStyles": {
      ".photo-info": "height:unset;"
    },
    "excludeSelectors": [
      ".item-tag",
      "date"
    ]
  },
  {
    "id": "spankbang",
    "matches": [
      "https://spankbang.com/*"
    ],
    "globalStyles": {
      ".video-item > a": "white-space:unset;"
    },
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
    "id": "javdb",
    "matches": [
      "https://javdb*.com/*"
    ],
    "globalStyles": {
      ".video-title": "white-space:unset;"
    },
    "excludeSelectors": [
      ".video-number",
      ".score",
      ".has-addons"
    ]
  },
  {
    "id": "jable",
    "matches": [
      "https://jable.tv/*"
    ],
    "globalStyles": {
      ".title": "white-space:unset;max-height:unset;",
      ".img-box > a": "position:relative;"
    }
  },
  {
    "id": "netflav.player",
    "matches": [
      "https://netflavns1.com",
      "https://embedrise.com"
    ],
    "mainFrameMinTextCount": 0
  },
  {
    "id": "netflav",
    "matches": [
      "https://netflav*.com/*"
    ],
    "globalStyles": {
      ".grid_title": "max-height:unset;"
    },
    "additionalExtraBlockSelectors": [
      ".genre_filter_item",
      "button"
    ]
  },
  {
    "id": "czechvideo",
    "matches": [
      "https://czechvideo.co/*"
    ],
    "globalStyles": {
      ".short-story": "height:unset;",
      ".short-title": "height:unset;"
    },
    "globalAttributes": {
      "header": {
        "translate": "unset;"
      }
    }
  },
  {
    "id": "weibo",
    "matches": [
      "weibo.com",
      "*.weibo.*"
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
    "id": "uxtension",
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
    "id": "j7tracker",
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
    "id": "medium",
    "matches": [
      "medium.com",
      "*.medium.com"
    ],
    "selectorMatches": [
      "meta[property='al:ios:url'][content^='medium://']"
    ],
    "urlChangeDelay": 20,
    "additionalExcludeSelectors": [
      "pre > span"
    ],
    "removeExcludeSelectors": [
      "i.fa",
      "i[class^=fa-]",
      ".navmenu-container",
      ".google-symbols"
    ],
    "selectors": [],
    "excludeSelectors": [
      "[aria-label='Post Preview Reading Time']",
      ".speechify-ignore",
      "article pre"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "globalStyles": {
      "h2,h3": "-webkit-line-clamp: unset;max-height:unset;",
      "article p": "-webkit-line-clamp: unset;max-height:unset;"
    },
    "injectedCss": [
      ".u-lineClamp4,.u-lineClamp3,.u-lineClamp2 {-webkit-line-clamp:unset!important;max-height:unset!important;}"
    ]
  },
  {
    "id": "nitter",
    "selectorMatches": [
      "meta[property='og:site_name'][content='Nitter']"
    ],
    "selectors": [
      ".tweet-content",
      ".quote-text"
    ]
  },
  {
    "id": "economist",
    "matches": [
      "www.economist.com"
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
    "id": "healthline",
    "matches": [
      "www.healthline.com"
    ],
    "excludeSelectors": [
      ".icon-hl-trusted-source-after"
    ]
  },
  {
    "id": "ebay",
    "matches": [
      "www.ebay.com"
    ],
    "excludeSelectors": [
      "headers",
      "[itemprop=offers]",
      ".dne-itemtile-original-price"
    ],
    "paragraphMinTextCount": 4,
    "paragraphMinWordCount": 2,
    "additionalInjectedCss": [
      ".iS4T .zgfQ .uHzw .Ep66 {-webkit-line-clamp: unset;max-height: unset;}",
      "[itemprop=name],.merch-item-title {-webkit-line-clamp: unset;max-height: unset;}"
    ]
  },
  {
    "id": "skinstore",
    "matches": [
      "www.skinstore.com"
    ],
    "excludeSelectors": [
      ".responsiveFlyoutMenu_levelOneLink"
    ],
    "paragraphMinTextCount": 4,
    "paragraphMinWordCount": 2
  },
  {
    "id": "primevideo",
    "matches": [
      "www.primevideo.com",
      "https://*.amazon.co.*/*video*",
      "https://*.amazon.com/*video*",
      "https://*.amazon.*/*video*"
    ],
    "additionalExcludeSelectors": [
      "#dv-web-player"
    ],
    "additionalMutationExcludeSelectors": [
      "#dv-web-player *"
    ]
  },
  {
    "id": "amazon",
    "matches": [
      "www.amazon.*"
    ],
    "paragraphMinTextCount": 1,
    "paragraphMinWordCount": 1,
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
    "id": "visualstudioMarketplace",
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
    ],
    "globalStyles": {
      ".item-details-control-root.ux-item-shortdesc": "height: unset; overflow: visible; max-height:unset;"
    }
  },
  {
    "id": "bloomberg",
    "matches": [
      "www.bloomberg.com"
    ],
    "excludeMatches": [
      "https://www.bloomberg.com/live/*"
    ],
    "urlChangeDelay": 2000,
    "domCheckTimeout": 1,
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "excludeSelectors": [
      ".ticker-bar",
      "[aria-label=Banner]",
      "aside",
      "[data-component=ticker-bar]",
      "footer.bb-global-footer",
      ".vjs-text-track-display"
    ],
    "removeExcludeSelectors": [
      "nav"
    ],
    "mixedMode": {
      "translationOnlySelectors": [
        "[data-component=carousel] article span"
      ]
    }
  },
  {
    "id": "baiduXueshu",
    "matches": [
      "xueshu.baidu.com"
    ],
    "globalStyles": {
      ".abstract_wr": "height: unset; overflow: visible; max-height:unset;"
    }
  },
  {
    "id": "sciencedirect",
    "matches": [
      "www.sciencedirect.com"
    ],
    "excludeMatches": [
      "www.sciencedirect.com/*/pdf/download/*"
    ],
    "urlChangeDelay": 2000,
    "stayOriginalSelectors": [
      "span.display figure",
      "span.formula",
      "span.math"
    ],
    "additionalExtraBlockSelectors": [
      "span.display",
      "span.captions",
      "span[id^=cap]"
    ],
    "additionalExcludeSelectors": [
      ".bibliography",
      ".author-group"
    ],
    "globalAttributes": {
      "#abspara0010 br": {
        "style": "display:none;"
      }
    },
    "additionalInjectedCss": [
      "h2 {font-size:unset;}",
      ".u-clamp-2-lines {-webkit-line-clamp:unset!important;}",
      ".bf-translate-wrapper {content-visibility:auto;}"
    ],
    "enableRichTranslate": true
  },
  {
    "id": "thehighestofthemountains",
    "matches": [
      "www.thehighestofthemountains.com"
    ],
    "additionalExtraBlockSelectors": [
      "div"
    ]
  },
  {
    "id": "extra-block-sites",
    "matches": [
      "coinmarketcap.com",
      "www.whoscored.com",
      "www.qidian.com",
      "docs.pytorch.org"
    ],
    "additionalExtraBlockSelectors": [
      "div[class='sc-3502f6cd-0 JxHqg']",
      ".stat-info .stat-label",
      ".type-list a",
      ".tutorial-filter"
    ]
  },
  {
    "id": "ieee",
    "matches": [
      "spectrum.ieee.org"
    ],
    "additionalExtraBlockSelectors": [
      "small"
    ]
  },
  {
    "id": "bank",
    "matches": [
      "xfb.nbcb.com.cn"
    ],
    "additionalExtraBlockSelectors": [
      ".ibm, .ibt",
      ".cell-box",
      "[role=tab]"
    ]
  },
  {
    "id": "notateslaapp",
    "matches": [
      "www.notateslaapp.com"
    ],
    "additionalExtraBlockSelectors": [
      ".nav > *"
    ]
  },
  {
    "id": "annasArchive",
    "matches": [
      "*.annas-archive.org",
      "annas-archive.org"
    ],
    "globalStyles": {
      "div[id^='link-index-']": "height: unset; max-height: unset;",
      "main div[class*='h-[125]']": "height:auto"
    },
    "additionalExtraBlockSelectors": [
      "a.custom-a"
    ]
  },
  {
    "id": "explainshell",
    "matches": [
      "explainshell.com"
    ],
    "selectors": [
      "[class='help-box']"
    ]
  },
  {
    "id": "apnews",
    "matches": [
      "apnews.com"
    ],
    "urlChangeDelay": 2000
  },
  {
    "id": "googlePlay",
    "matches": [
      "play.google.com"
    ],
    "excludeSelectors": [
      ".vlGucd",
      ".ubGTjb",
      ".page-nums"
    ],
    "globalStyles": {
      ".Epkrse": "-webkit-line-clamp:unset;",
      "div[data-g-id='description']": "-webkit-line-clamp:unset;max-height:unset;"
    }
  },
  {
    "id": "tumblr",
    "matches": [
      "www.tumblr.com"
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
    "id": "tinytask",
    "matches": [
      "https://www.tinytask.net"
    ],
    "globalStyles": {
      "table > tbody > tr > td > center > table > tbody > tr > td > ul > li": "height: 100%"
    }
  },
  {
    "id": "foxnews",
    "matches": [
      "www.foxnews.com"
    ],
    "shadowRootSelectors": [
      "[data-spot-im-module-default-area='conversation'] > div"
    ],
    "excludeTags": [
      "TEXT",
      "IMG",
      "SUB",
      "SUP",
      "CODE",
      "TT",
      "ASIDE"
    ],
    "excludeSelectors": [
      ".site-footer",
      ".components-MessageDetails-index__message-details-wrapper",
      "div[class^=SlideDown__container]",
      ".components-MessageActions-index__messageActionsWrapper",
      "span[data-openweb-allow-amp]",
      "div.spcv_typing-users"
    ]
  },
  {
    "id": "opennet",
    "matches": [
      "opennet.ru"
    ],
    "excludeTags": [
      "LABEL",
      "IMG",
      "SUB",
      "SUP",
      "CODE",
      "TT"
    ],
    "removeExcludeTags": [
      "LINK",
      "G",
      "MATH",
      "TTS-SENTENCE",
      "AIO-CODE"
    ]
  },
  {
    "id": "construct",
    "matches": [
      "www.construct.net"
    ],
    "excludeMatches": [
      "preview.construct.net",
      "editor.construct.net"
    ],
    "additionalSelectors": [
      "aside",
      "div.manualContent"
    ],
    "stayOriginalSelectors": [
      "a.usernameReference"
    ],
    "additionalInlineSelectors": [
      "a.forumLink"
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
    ],
    "globalStyles": {
      "td.location a#LocationLink": "padding-top: 4px;",
      "div.articleMain .tutCourseWrap": "align-items: flex-start;"
    }
  },
  {
    "id": "fandom",
    "matches": [
      "*.fandom.com"
    ],
    "urlChangeDelay": 800,
    "globalStyles": {
      "#mw-content-text > div > div:nth-child(1)": "height:100%;"
    },
    "additionalExcludeSelectors": [
      "header.fandom-community-header",
      "div.ph-registration-buttons"
    ],
    "additionalExtraBlockSelectors": [
      ".mp-nav a"
    ],
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper {display: unset!important;}"
    ],
    "isTransformPreTagNewLine": true
  },
  {
    "id": "huggingface",
    "matches": [
      "huggingface.co"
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
    "id": "statista",
    "matches": [
      "www.statista.com"
    ],
    "globalStyles": {
      ".itemContent__text": "height:unset;max-height:unset;",
      ".itemContent__subline": "height:unset;max-height:unset;"
    }
  },
  {
    "id": "epubReader",
    "matches": [
      "epub-reader.online"
    ],
    "globalStyles": {
      "span.slide-contents-item-label": "overflow:visible;max-height:unset;white-space:normal;"
    },
    "atomicBlockSelectors": [
      "div.slide-contents-item"
    ]
  },
  {
    "id": "auth0Openai",
    "matches": [
      "auth0.openai.com"
    ],
    "excludeSelectors": [
      "form",
      "header > h1"
    ]
  },
  {
    "id": "chatOpenai",
    "matches": [
      "chat.openai.com",
      "chatgpt.com"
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
    "removeExcludeTags": [
      "BUTTON"
    ],
    "isTranslateTitle": false,
    "wrapperPrefix": "",
    "globalStyles": {
      "[class*='line-clamp']": "max-height:unset;-webkit-line-clamp:unset;height:unset;white-space:unset;"
    },
    "enableRichTranslate": true
  },
  {
    "id": "deepseek",
    "matches": [
      "chat.deepseek.com"
    ],
    "allowNotranslate": true
  },
  {
    "id": "poe",
    "matches": [
      "https://poe.com/*"
    ],
    "excludeSelectors": [
      ".Markdown_markdownContainer__Tz3HQ *",
      ".MarkdownLink_linkifiedLink__KxC9G",
      "menu",
      "aside"
    ],
    "globalStyles": {
      "[class^='BotListItem_botDescription']": "-webkit-line-clamp: unset;"
    }
  },
  {
    "id": "janitorai",
    "matches": [
      "https://janitorai.com"
    ],
    "excludeSelectors": [
      "[data-testid=virtuoso-scroller] .css-104fsj *"
    ],
    "removeExcludeTags": [
      "PRE",
      "CODE"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ]
  },
  {
    "id": "glasp",
    "matches": [
      "glasp.co"
    ],
    "excludeSelectors": [
      ".home_overview_list_content_wrapper"
    ]
  },
  {
    "id": "nyassembly",
    "matches": [
      "nyassembly.gov"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "developerChrome",
    "matches": [
      "developer.chrome.com"
    ],
    "excludeSelectors": [
      "web-tabs",
      "ul.code-sections--summary"
    ]
  },
  {
    "id": "android",
    "matches": [
      "developer.android.google.cn",
      "developer.android.com"
    ],
    "observeUrlChange": true,
    "additionalSelectors": [
      "aside",
      "google-codelab-step"
    ]
  },
  {
    "id": "ft",
    "matches": [
      "www.ft.com"
    ],
    "excludeSelectors": [
      "footer",
      "[aria-labelledby=cookie-banner-aria-label]"
    ]
  },
  {
    "id": "microsoft",
    "matches": [
      "https://apps.microsoft.com/store/detail/*"
    ],
    "additionalSelectors": [
      "pre"
    ],
    "globalStyles": {
      ".line-clamp": "-webkit-line-clamp:unset;max-height:unset;"
    },
    "isTransformPreTagNewLine": true
  },
  {
    "id": "gitlab",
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
    "id": "tiktok",
    "matches": [
      "https://www.tiktok.com/*/video/*",
      "https://www.tiktok.com/*"
    ],
    "additionalExcludeSelectors": [
      "[class*='DivInfoPosition']",
      "[data-e2e*='-count']",
      "[data-e2e='nav-foryou']",
      "[data-e2e*='view-more']",
      "[data-e2e*='comment-reply']",
      "[data-e2e*='comment-username']",
      "[class*='DivCommentSubContentSplitWrapper']",
      "[class*='DivViewRepliesContainer']"
    ],
    "allowNotranslate": true,
    "additionalMutationExcludeSelectors": [
      "[class*='DivInfoPosition'] *"
    ]
  },
  {
    "id": "rfcEditor",
    "matches": [
      "www.rfc-editor.org",
      "docs.haproxy.org"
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
    ],
    "removeExcludeTags": [
      "LINK",
      "G",
      "PRE",
      "TTS-SENTENCE",
      "AIO-CODE"
    ]
  },
  {
    "id": "steamcommunity",
    "matches": [
      "steamcommunity.com"
    ],
    "additionalInjectedCss": [
      ".forum_topic,.rightbox_list_option,.appHubShortcut {height: unset;}",
      ".forum_topic_name {white-space:normal;line-height: 1.25rem; padding: 6px 20px 0 0;}",
      ".forum_topic_op {clear: left; padding: 0 0 6px 2rem;}"
    ],
    "excludeSelectors": [
      ".forum_paging",
      ".forum_topic_reply_count",
      ".forum_topic_lastpost",
      ".forum_topic_award_count",
      ".discussion_search_pagingcontrols",
      ".found_helpful,.vote_header,.date_posted,.early_access_review,.apphub_CardContentAuthorBlock"
    ],
    "additionalExtraBlockSelectors": [
      ".apphub_sectionTab"
    ]
  },
  {
    "id": "steampoweredApp",
    "matches": [
      "store.steampowered.com/app/*"
    ],
    "excludeSelectors": [
      "#global_actions",
      "#store_controls",
      "#foryou_tab",
      "[class*=persona]",
      "a.btn_medium",
      ".persona_name",
      ".hours.ellipsis",
      ".checkcol",
      ".postedDate",
      ".dev_row .summary",
      ".already_in_library",
      ".game_header_image_ctn .grid_content",
      ".ds_flag.ds_wishlist_flag",
      ".early_access_review.tooltip",
      ".communitylink_achievement_images",
      ".user_reviews_summary_row.summary",
      ".review_award_ctn",
      ".add_to_wishlist_area",
      ".next_in_queue_content",
      ".glance_tags.popular_tags",
      ".game_purchase_action",
      ".vote_button_ctn",
      "#VoteUpDownBtnCtn",
      "#footer",
      "#ViewAllReviewssummary",
      ".user_reviews",
      ".ReviewContentCtn .title",
      ".author_counts,.control_block,.vote_info"
    ],
    "atomicBlockSelectors": [
      ".game_area_sys_req_leftCol",
      ".game_area_sys_req_rightCol"
    ],
    "extraInlineSelectors": [
      ".pulldown"
    ],
    "additionalSelectors": [
      ".game_page_autocollapse_ctn iframe"
    ],
    "globalStyles": {
      ".game_description_snippet": "max-height:unset; overflow: scroll;",
      ".game_purchase_area_friends_want": "height: auto; padding-bottom: 6px;",
      ".div.early_access_banner": "height: 84px",
      ".franchise_notice > *": "height: 84px"
    },
    "detectParagraphLanguage": true
  },
  {
    "id": "steampowered",
    "matches": [
      "store.steampowered.com"
    ],
    "detectParagraphLanguage": true
  },
  {
    "id": "nature",
    "matches": [
      "https://www.nature.com/articles/*"
    ],
    "excludeMatches": [
      "https://www.nature.com/articles/*.pdf"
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
      "#article-info-section",
      ".pdf-content"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper {content-visibility:auto;}"
    ]
  },
  {
    "id": "webofscience",
    "matches": [
      "https://www.webofscience.com/*",
      "https://webofscience.clarivate.*/*",
      "www-webofscience-com-*.*",
      "webofscience-clarivate*.*",
      "*.ustc.edu.*/*wos*"
    ],
    "selectorMatches": [
      "app-wos.mat-typography"
    ],
    "globalStyles": {
      ".abstract": "height:auto !important;",
      ".show-more-lines": "height:unset !important;"
    },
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
    ],
    "observeUrlChange": true,
    "urlChangeDelay": 600,
    "mutationChangeDelay": 600
  },
  {
    "id": "science",
    "matches": [
      "www.science.org"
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
    "id": "appleinsider",
    "matches": [
      "appleinsider.com"
    ],
    "excludeSelectors": [
      "#topic-nav"
    ]
  },
  {
    "id": "jetbrains",
    "matches": [
      "https://*.jetbrains.com"
    ],
    "additionalExtraBlockSelectors": [
      "[data-test=prompt]"
    ],
    "additionalExcludeSelectors": [
      ".comment__info",
      ".symbol.monospace"
    ],
    "additionalGlobalStyles": {
      ".card p,.card h4": "-webkit-line-clamp:unset;"
    },
    "excludeSelectors": [
      ".toolbar__ee8",
      "[data-test=\"left-sidebar\"]"
    ]
  },
  {
    "id": "theverge",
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
    "id": "simp",
    "matches": [
      "https://beta.simp.red/trans*"
    ],
    "mainFrameSelector": ".simpread-read-root"
  },
  {
    "id": "lookintobitcoin",
    "matches": [
      "https://www.lookintobitcoin.com/charts/*"
    ],
    "excludeSelectors": [
      "svg"
    ]
  },
  {
    "id": "openaiAccount",
    "matches": [
      "https://platform.openai.com/account/api-keys*"
    ],
    "urlChangeDelay": 1500
  },
  {
    "id": "openaiDocs",
    "matches": [
      "https://platform.openai.com/docs*"
    ],
    "additionalExcludeSelectors": [
      ".pheader"
    ]
  },
  {
    "id": "pkgStd",
    "matches": [
      "https://pkg.go.dev/std"
    ],
    "selectors": [
      "td.UnitDirectories-desktopSynopsis"
    ]
  },
  {
    "id": "pkg",
    "matches": [
      "https://pkg.go.dev/*"
    ],
    "selectors": [
      "div.UnitDetails",
      "#_nav_group_README",
      "p.SearchSnippet-infoLabel",
      ".go-Container"
    ]
  },
  {
    "id": "explainpaper",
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
    "id": "wandb",
    "matches": [
      "wandb.ai"
    ],
    "additionalSelectors": [
      ".report-page-top"
    ],
    "additionalStayOriginalSelectors": [
      "span[data-slate-inline=true]"
    ]
  },
  {
    "id": "paulgraham",
    "matches": [
      "paulgraham.com"
    ],
    "additionalSelectors": [
      "font[face=verdana]"
    ],
    "additionalExtraBlockSelectors": [
      "font[face=verdana]"
    ],
    "enableRichTranslate": false
  },
  {
    "id": "zendesk",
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
    "id": "migadu",
    "matches": [
      "webmail.migadu.com"
    ],
    "selectors": [
      ".bodyText"
    ]
  },
  {
    "id": "thehackernews",
    "matches": [
      "thehackernews.com"
    ],
    "excludeSelectors": [
      "span#blog-pager-older-link",
      "span.h-datetime"
    ],
    "additionalSelectors": [
      ".pop-title"
    ]
  },
  {
    "id": "brown",
    "matches": [
      "cs.brown.edu"
    ],
    "excludeSelectors": [
      ".SCodeFlow"
    ]
  },
  {
    "id": "tass",
    "matches": [
      "tass.ru"
    ],
    "globalStyles": {
      "#__next": "font-size: 19px;line-height:28px;"
    }
  },
  {
    "id": "fiverr",
    "matches": [
      "https://www.fiverr.com/inbox/*"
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
    "id": "jira",
    "matches": [
      "jira.*.com/browse/*",
      "jira.*.com/projects/*"
    ],
    "selectors": [
      "[id=descriptionmodule]",
      "[id=summary-val]",
      "div.action-body",
      "td.stsummary"
    ]
  },
  {
    "id": "thehill",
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
    "id": "ubuntu",
    "matches": [
      "manpages.ubuntu.com"
    ],
    "selectors": [
      "pre"
    ]
  },
  {
    "id": "spiedigitallibrary",
    "matches": [
      "www.spiedigitallibrary.org"
    ],
    "excludeTags": [
      "IMG",
      "SUB",
      "SUP",
      "CODE",
      "TT",
      "ASIDE",
      "FOOTER"
    ],
    "removeExcludeTags": [
      "LINK"
    ]
  },
  {
    "id": "promptingguide",
    "matches": [
      "www.promptingguide.ai"
    ],
    "selectors": [
      "article",
      "li"
    ]
  },
  {
    "id": "ground",
    "matches": [
      "ground.news"
    ],
    "globalStyles": {
      ".line-clamp-3": "-webkit-line-clamp: unset !important;"
    }
  },
  {
    "id": "ietf",
    "matches": [
      "*.ietf.org/doc/html/*"
    ],
    "isTransformPreTagNewLine": true,
    "additionalExtraBlockSelectors": [
      "[href^='#page']"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "newsminimalist",
    "matches": [
      "https://www.newsminimalist.com/"
    ],
    "additionalExtraBlockSelectors": [
      ".inline-flex"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "yandexIndex",
    "matches": [
      "https://yandex.com/"
    ],
    "selectors": [
      ".tabs__item-text"
    ]
  },
  {
    "id": "yandexSearch",
    "matches": [
      "https://yandex.com/search/*"
    ],
    "excludeSelectors": [
      ".KeyValue-Row",
      ".EntityFeedbackFooter",
      ".Organic-Subtitle",
      ".SerpFooter-Content",
      ".serp-user",
      ".Pager"
    ],
    "globalStyles": {
      ".ExtendedText-Toggle": "white-space:normal;"
    }
  },
  {
    "id": "yandex",
    "matches": [
      "https://yandex.com/video/*"
    ],
    "selectors": [
      ".serp-item__title",
      ".serp-item__text",
      ".Keypoints-ItemTitle",
      ".bes-epmjnzm-idtktyj",
      ".OrganicTitle-LinkText",
      "h1.VideoTitle"
    ],
    "globalStyles": {
      ".serp-item__title": "-webkit-line-clamp: unset;max-height:unset;",
      ".serp-item__text": "-webkit-line-clamp: unset;max-height:unset;",
      ".OrganicTitle-LinkText": "-webkit-line-clamp: unset;max-height:unset;",
      "h1.VideoTitle": "-webkit-line-clamp: unset;max-height:unset;",
      ".link .serp-item__keypoints": "bottom:2px;",
      ".OrganicTitle": "max-height:unset;"
    }
  },
  {
    "id": "react",
    "matches": [
      "react.dev"
    ],
    "additionalInjectedCss": [
      "[class*='h-\\[40px\\]'] {height: unset !important;}"
    ]
  },
  {
    "id": "perplexity",
    "matches": [
      "https://www.perplexity.ai"
    ],
    "excludeMatches": [
      "https://www.perplexity.ai/hub/*",
      "https://www.perplexity.ai/*/hub/*",
      "https://www.perplexity.ai/onboarding",
      "https://www.perplexity.ai/enterprise*",
      "https://www.perplexity.ai/2024recap"
    ],
    "globalStyles": {
      "[class*=line-clamp]": "-webkit-line-clamp: unset !important;"
    },
    "additionalStayOriginalSelectors": [
      "a.citation",
      "[class='my-md pb-xs pt-sm']"
    ],
    "additionalExcludeSelectors": [
      "[data-framer-name='Desktop']"
    ]
  },
  {
    "id": "allmyfaves",
    "matches": [
      "https://allmyfaves.com/"
    ],
    "selectors": [
      "p"
    ],
    "paragraphMinTextCount": 2,
    "paragraphMinWordCount": 1
  },
  {
    "id": "kadaza",
    "matches": [
      "https://www.kadaza.com/"
    ],
    "selectors": [
      ".header span.title",
      ".custom-content-footer"
    ],
    "paragraphMinTextCount": 2,
    "paragraphMinWordCount": 1
  },
  {
    "id": "urlChangeDelay",
    "matches": [
      "https://babelnovel.com/books/*",
      "https://www.webnovel.com/book/*",
      "https://platform.openai.com/docs/*",
      "docs.oracle.com",
      "docs-cortex.paloaltonetworks.com",
      "forum.m5stack.com/topic/*",
      "community.m5stack.com/topic/*"
    ],
    "urlChangeDelay": 0
  },
  {
    "id": "genuine",
    "matches": [
      "blog.genuine.com"
    ],
    "excludeSelectors": [
      "div.enlighter"
    ]
  },
  {
    "id": "chinadaily",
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
    "id": "braynzarsoft",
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
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "lawhub",
    "matches": [
      "https://lawhub.lsac.org/question/*"
    ],
    "globalAttributes": {
      "#stimulus": {
        "translate": "off",
        "class": "stimulus"
      },
      "#stem": {
        "translate": "off",
        "class": "stem"
      }
    }
  },
  {
    "id": "yuque",
    "matches": [
      "https://www.yuque.com/*"
    ],
    "excludeSelectors": [
      ".lark-virtual-tree"
    ]
  },
  {
    "id": "bearblog",
    "matches": [
      "https://bearblog.dev/discover/*"
    ],
    "excludeTags": [
      "small"
    ]
  },
  {
    "id": "researchgate",
    "matches": [
      "www.researchgate.net"
    ],
    "excludeSelectors": [
      ".nova-legacy-v-publication-item__meta-data",
      ".nova-legacy-v-publication-item__person-list",
      ".js-authors-list"
    ]
  },
  {
    "id": "theatlantic",
    "matches": [
      "www.theatlantic.com",
      "https://mashable.com/*"
    ],
    "additionalExcludeSelectors": [
      "footer:last-of-type",
      "nav",
      "header div.subtitle-2.w-full"
    ],
    "initialGlobalAttributes": {
      "footer:last-of-type": {
        "translate": "no"
      },
      "nav:last-of-type": {
        "translate": "no"
      },
      "nav": {
        "translate": "no"
      }
    }
  },
  {
    "id": "dw",
    "matches": [
      "www.dw.com"
    ],
    "initialGlobalAttributes": {
      "footer:last-of-type": {
        "translate": "no"
      },
      "nav:last-of-type": {
        "translate": "no"
      },
      "nav": {
        "translate": "no"
      }
    },
    "excludeSelectors": [
      ".focus-menu-shown"
    ]
  },
  {
    "id": "sentry",
    "matches": [
      "docs.sentry.io"
    ],
    "initialGlobalAttributes": {
      "footer:last-of-type": {
        "translate": "no"
      },
      ".navbar": {
        "translate": "no"
      }
    },
    "additionalExtraInlineSelectors": [
      ".term-wrapper",
      "span.description"
    ]
  },
  {
    "id": "openai-blog",
    "matches": [
      "https://openai.com/blog/*"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ]
  },
  {
    "id": "urlComment",
    "selectorMatches": [
      "meta[name='generator'][content^='Discourse']"
    ],
    "additionalExcludeSelectors": [
      ".username",
      ".post-infos",
      ".topic-category",
      ".topic-timeline",
      ".topic-map",
      ".topic-list-header",
      ".number",
      ".activity"
    ],
    "urlChangeDelay": 0,
    "additionalExtraBlockSelectors": [
      "header ol li a"
    ],
    "additionalInjectedCss": [
      "header.d-header {height: 6em !important;}",
      ".topic-list .main-link .raw-topic-link > font {pointer-events:unset!important;}"
    ]
  },
  {
    "id": "feedly",
    "matches": [
      "feedly.com"
    ],
    "globalStyles": {
      ".TitleOnlyLayout,.SelectedEntryScroller > div": "height:unset !important;",
      ".EntrySummary--u4,.EntrySummary--u5": "-webkit-line-clamp: unset;max-height:unset;",
      ".EntryTitleLink": "-webkit-line-clamp: unset;",
      ".SelectedEntryScroller > div :nth-child(2) :last-child": "-webkit-line-clamp: unset !important;"
    },
    "excludeSelectors": [
      ".Leftnav"
    ]
  },
  {
    "id": "whatsapp",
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
    "additionalExcludeSelectors": [
      "[aria-hidden=true]"
    ],
    "additionalExtraInlineSelectors": [
      ".x1lliihq"
    ],
    "enableRichTranslate": false
  },
  {
    "id": "bing",
    "matches": [
      "https://*.bing.com/search*"
    ],
    "extraInlineSelectors": [
      "a",
      "i"
    ],
    "additionalExcludeSelectors": [
      ".tptxt"
    ],
    "globalStyles": {
      "[class*='lineclamp'],.b_title": "-webkit-line-clamp:unset;",
      ".b_gwaDl,.b_snipwithnsl": "height:unset !important;"
    }
  },
  {
    "id": "bingNews",
    "matches": [
      "https://*.bing.com/news/search*"
    ],
    "globalStyles": {
      ".newsitem .title": "max-height: none; -webkit-line-clamp: 10",
      ".newsitem .snippet": "max-height: none; -webkit-line-clamp: 10"
    }
  },
  {
    "id": "drizzle",
    "matches": [
      "orm.drizzle.team"
    ],
    "additionalExcludeSelectors": [
      "[class^='codetabs_tab']",
      ".npm__tab"
    ]
  },
  {
    "id": "yahoo",
    "matches": [
      "*.yahoo.*"
    ],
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
    "additionalLikePreSelectors": [
      ".highLightSearchTarget",
      ".body-wrapper",
      "body"
    ],
    "isTransformPreTagNewLine": true,
    "urlChangeDelay": 400,
    "detectParagraphLanguage": true
  },
  {
    "id": "wsj",
    "matches": [
      "www.wsj.com",
      "cn.wsj.com"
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
    "id": "businessinsider",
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
    "id": "goodreads",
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
    "id": "elektrotechnik",
    "matches": [
      "https://www.elektrotechnik.rwth-aachen.de/*"
    ],
    "globalAttributes": {
      "[class='notranslate']": {
        "class": ""
      }
    }
  },
  {
    "id": "nytimes",
    "matches": [
      "www.nytimes.com"
    ],
    "excludeSelectors": [
      "#in-story-masthead"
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
    "id": "bugsKde",
    "matches": [
      "bugs.kde.org"
    ],
    "removeExcludeTags": [
      "svg",
      "PRE"
    ],
    "additionalExcludeSelectors": [
      ".bz_first_comment_head",
      ".bz_comment_head",
      ".related_actions"
    ]
  },
  {
    "id": "plati",
    "matches": [
      "plati.market"
    ],
    "additionalInjectedCss": [
      ".card .custom-link{-webkit-line-clamp: unset !important;}"
    ]
  },
  {
    "id": "bmvrMarseille",
    "matches": [
      "www.bmvr.marseille.fr"
    ],
    "globalStyles": {
      "a > div": "display:block;",
      "[style*='358px;']": "width: 33.3333%; height: auto; padding: 0px; position: relative; margin: 0px;"
    },
    "globalAttributes": {
      "#app": {
        "class": ""
      }
    }
  },
  {
    "id": "piAi",
    "matches": [
      "pi.ai/talk"
    ],
    "globalStyles": {
      "[class*='text-brand-green']": "flex-direction:column;"
    }
  },
  {
    "id": "claudeAi",
    "matches": [
      "claude.ai"
    ],
    "excludeSelectors": [
      ".contents *",
      ".code-block__code"
    ],
    "additionalExcludeSelectors": [
      "[data-cds='Icon']"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "injectedCss": [
      "[data-testid='chat-menu-trigger'] br {display:none;}",
      "[data-test-render-count] {overflow: scroll;}"
    ]
  },
  {
    "id": "feishu",
    "matches": [
      "*.feishu.cn",
      "*.larkoffice.com",
      "*.larksuite.com"
    ],
    "allowNotranslate": true,
    "additionalExcludeSelectors": [
      ".catalogue__list"
    ]
  },
  {
    "id": "gitbook",
    "selectorMatches": [
      ".gitbook-root"
    ],
    "additionalExcludeSelectors": [
      "[spellcheck='false']"
    ],
    "allowNotranslate": true
  },
  {
    "id": "mitre",
    "matches": [
      "cwe.mitre.org"
    ],
    "globalStyles": {
      "span.list_entry": "height: unset;"
    }
  },
  {
    "id": "kaggle",
    "matches": [
      "www.kaggle.com"
    ],
    "excludeTags": [
      "i",
      "button"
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
    "id": "ieeexplore",
    "matches": [
      "ieeexplore.ieee.org"
    ],
    "excludeMatches": [
      "ieeexplore.ieee.org/*/getPDF.jsp*"
    ],
    "stayOriginalSelectors": [
      "a[ref-type]",
      ".inline-formula",
      ".display-formula"
    ]
  },
  {
    "id": "cnn",
    "matches": [
      "*.cnn.com"
    ],
    "additionalExcludeSelectors": [
      ".ad-slot-header__wrapper",
      "#pageFooter"
    ]
  },
  {
    "id": "githubBlog",
    "matches": [
      "github.blog"
    ],
    "globalStyles": {
      ".font-mktg": "word-break:normal;"
    }
  },
  {
    "id": "uni-trier",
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
    "id": "bilibili",
    "matches": [
      "www.bilibili.com"
    ],
    "additionalExcludeSelectors": [
      ".bpx-player-subtitle-panel-text",
      ".bili-video-card__info--author, .bili-video-card__info--date",
      "#pictures,#note,#info,#footer,#expander-footer,.playinfo,.upname,#bilibili-player"
    ],
    "additionalMouseHoverExcludeSelectors": [
      "#user-name",
      ".view-more"
    ]
  },
  {
    "id": "docs-swift",
    "matches": [
      "docs.swift.org"
    ],
    "selectors": [
      ".content",
      "#menu"
    ]
  },
  {
    "id": "forums.zotero",
    "matches": [
      "forums.zotero.org"
    ],
    "selectors": [
      ".page-sidebar",
      ".page-content"
    ]
  },
  {
    "id": "pubmed",
    "matches": [
      "pubmed.ncbi.nlm.nih.gov",
      "pubmed*.pubmed*",
      "*.ncbi.nlm.nih.gov"
    ],
    "excludeMatches": [
      "*.ncbi.nlm.nih.gov/*.pdf",
      "pubmed*.pubmed*/*.pdf"
    ],
    "urlChangeDelay": 0,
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
    "additionalExtraBlockSelectors": [
      ".mixed-citation"
    ],
    "globalAttributes": {
      "#Scholarscope_HighlightContent": {
        "class": ""
      },
      "#Scholarscope_HighlightOrigin": {
        "class": "Scholarscope_HighlightContents"
      }
    },
    "mutationExcludeContainsSelectors": [
      "#Scholarscope_HighlightContent highlight"
    ],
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
    ]
  },
  {
    "id": "chosun",
    "matches": [
      "www.chosun.com"
    ],
    "injectedCss": [
      "body {word-break: unset!important;}"
    ]
  },
  {
    "id": "yna",
    "matches": [
      "*.yna*"
    ],
    "injectedCss": [
      "font > br {display:none}"
    ],
    "globalStyles": {
      "a,strong": "max-height:unset;-webkit-line-clamp:unset;height:unset;white-space:unset;",
      "div,p,li,.item-box01,.news-con": "height:unset;max-height:unset;-webkit-line-clamp:unset;"
    },
    "allowNotranslate": true
  },
  {
    "id": "digitimes",
    "matches": [
      "www.digitimes.com"
    ],
    "globalStyles": {
      "a,.title,.abstract,.display-5,.top": "max-height:unset;-webkit-line-clamp:unset;height:unset;white-space:unset;"
    },
    "additionalExcludeSelectors": [
      ".main-nav-frame",
      ".sub-header-wrapper",
      ".footer",
      ".date"
    ],
    "allowNotranslate": true
  },
  {
    "id": "vdi-nachrichten",
    "matches": [
      "www.vdi-nachrichten.com"
    ],
    "additionalExcludeSelectors": [
      ".header-menu__item > a",
      ".linkbar__item",
      ".header__button-group"
    ]
  },
  {
    "id": "htdp",
    "matches": [
      "htdp.org"
    ],
    "excludeTags": [
      "blockquote"
    ],
    "stayOriginalSelectors": [
      ".RktIn"
    ]
  },
  {
    "id": "newsletterss",
    "matches": [
      "newsletterss.com"
    ],
    "initialGlobalAttributes": {
      "iframe": {
        "scrolling": "auto"
      }
    }
  },
  {
    "id": "docusaurus",
    "selectorMatches": [
      "#__docusaurus"
    ],
    "additionalExcludeSelectors": [
      ".DocSearch-Modal"
    ],
    "additionalExtraBlockSelectors": [
      ".hash-link"
    ]
  },
  {
    "id": "mercari",
    "matches": [
      "*.mercari.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "qqMail",
    "matches": [
      "*.mail.qq.com"
    ],
    "useIframePostMessage": false,
    "additionalExcludeSelectors": [
      ".xmail-cmp-account"
    ],
    "globalStyles": {
      ".mail-list-page-wide-item": "height:unset;"
    }
  },
  {
    "id": "pubs.rsc.org",
    "matches": [
      "pubs.rsc.org"
    ],
    "excludeMatches": [
      "https://pubs.rsc.org/*/articlepdf/*"
    ],
    "additionalStayOriginalSelectors": [
      "[class*='eqn']"
    ]
  },
  {
    "id": "indeed",
    "matches": [
      "*.indeed.com"
    ],
    "globalStyles": {
      "span,.css-19rjr9w.e1wnkr790": "max-height:unset;-webkit-line-clamp:unset;height:unset;white-space:unset;"
    },
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "brutalist",
    "matches": [
      "brutalist.report"
    ],
    "selectors": [
      "li > a:first-child",
      "aside",
      "nav > a",
      "h1 > a",
      "h3 > a",
      "h2 >a"
    ],
    "allowNotranslate": true
  },
  {
    "id": "maxroll",
    "matches": [
      "maxroll.gg"
    ],
    "extraInlineSelectors": [
      ".d4t-sprite-icon",
      ".d4t-icon"
    ],
    "additionalLikePreSelectors": [
      ".poe-content"
    ],
    "forceFormatPre": true,
    "isTransformPreTagNewLine": true,
    "injectedCss": [
      "font {font-family: sans-serif !important;}",
      ".d4t-sprite-icon {display: unset !important;}"
    ],
    "additionalExcludeSelectors": [
      "span[class^='text-opac'] + span[class^='text-']"
    ]
  },
  {
    "id": "gradioappdocs",
    "matches": [
      "www.gradio.app/docs/*"
    ],
    "selectors": [
      "div.obj"
    ],
    "excludeSelectors": [
      "div#examples"
    ]
  },
  {
    "id": "arca",
    "matches": [
      "arca.live"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "globalStyles": {
      ".vrow.column": "height:unset !important;",
      ".body .board-article .article-list .list-table .vrow.column .vcol": "width:unset !important;"
    },
    "additionalExcludeSelectors": [
      "span.user-info"
    ]
  },
  {
    "id": "inciteful",
    "matches": [
      "inciteful.xyz"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "app.element.io",
    "matches": [
      "app.element.io"
    ],
    "allowNotranslate": true,
    "additionalExcludeSelectors": [
      ".mx_DisambiguatedProfile",
      ".mx_ReplyChain_wrapper",
      ".mx_ThreadSummary_replies_amount"
    ]
  },
  {
    "id": "mkdocs-material",
    "selectorMatches": [
      ".md-container[data-md-component]"
    ],
    "excludeSelectors": [
      ".dstack-termy-has-copy"
    ],
    "selectors": [
      "article",
      ".md-sidebar__inner"
    ],
    "additionalInjectedCss": [
      ".md-sidebar__inner .bf-translate-wrapper {display: inline-flex;}"
    ]
  },
  {
    "id": "termynal",
    "selectorMatches": [
      "link[href*='termynal.css']"
    ],
    "additionalStayOriginalSelectors": [
      ".termy"
    ]
  },
  {
    "id": "hub.logseq",
    "matches": [
      "hub.logseq.com"
    ],
    "globalStyles": {
      "[class*=':h-[']": "height:unset;"
    }
  },
  {
    "id": "chat.zalo",
    "matches": [
      "chat.zalo.me"
    ],
    "allowNotranslate": true
  },
  {
    "id": "epam",
    "matches": [
      "*.epam.com"
    ],
    "globalStyles": {
      "[class*='ContentAnchorLinkList']": "word-break:unset;"
    },
    "additionalExcludeSelectors": [
      "#blog-page-sidebar-wrapper"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "discussions.apple",
    "matches": [
      "discussions.apple.com"
    ],
    "additionalExcludeSelectors": [
      ".page-number"
    ]
  },
  {
    "id": "www.sixthtone.com",
    "matches": [
      "www.sixthtone.com"
    ],
    "additionalExcludeSelectors": [
      "#footer",
      "[class^=index_time]",
      "[class^=index_anthorList]",
      "[class^=index_node]",
      "[class^=index_popupWrapper]"
    ]
  },
  {
    "id": "forum.unity",
    "matches": [
      "forum.unity.com"
    ],
    "additionalExcludeSelectors": [
      ".bbCodeCode"
    ]
  },
  {
    "id": "wattpad",
    "matches": [
      "www.wattpad.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "globalAttributes": {
      "header": {
        "translate": "unset;"
      }
    },
    "globalStyles": {
      ".story-info .item-description": "overflow: scroll;"
    }
  },
  {
    "id": "netflix",
    "matches": [
      "www.netflix.com"
    ],
    "additionalExcludeSelectors": [
      ".player-timedtext",
      ".source-cue"
    ],
    "additionalMutationExcludeSelectors": [
      ".player-timedtext *"
    ]
  },
  {
    "id": "udemy",
    "matches": [
      "*.udemy.com"
    ],
    "additionalExcludeSelectors": [
      "[data-purpose='captions-cue-text']",
      ".shaka-text-container"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-purpose='captions-cue-text'] *",
      ".shaka-text-container *"
    ]
  },
  {
    "id": "iview",
    "matches": [
      "iview.abc.net.au"
    ],
    "excludeSelectors": [
      ".jwplayer",
      ".shaka-text-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".jwplayer *",
      ".shaka-text-container *"
    ]
  },
  {
    "id": "marketsurge",
    "matches": [
      "marketsurge.investors.com"
    ],
    "excludeSelectors": [
      ".jwplayer"
    ],
    "additionalMutationExcludeSelectors": [
      ".jwplayer *"
    ]
  },
  {
    "id": "nmaart",
    "matches": [
      "www.nma.art"
    ],
    "excludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ]
  },
  {
    "id": "wiley",
    "matches": [
      "*.wiley.com"
    ],
    "excludeMatches": [
      "onlinelibrary.wiley.com/action/downloadSupplement*",
      "onlinelibrary.wiley.com/doi/pdf/*",
      "onlinelibrary.wiley.com/doi/am-pdf/*"
    ],
    "additionalExcludeSelectors": [
      ".loa-authors",
      ".MuiBox-root > .MuiTypography-root.MuiTypography-body2"
    ]
  },
  {
    "id": "patreon",
    "matches": [
      "www.patreon.com"
    ],
    "excludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ],
    "additionalLikePreSelectors": [
      "[elevation='subtle'] .sc-brSvTw > :first-child > :first-child",
      ".cm-gBCCZY",
      "[data-tag='comment-body']"
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true
  },
  {
    "id": "thaipbs",
    "matches": [
      "www.thaipbs.*",
      "players.brightcove.net"
    ],
    "excludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ]
  },
  {
    "id": "hstream",
    "matches": [
      "hstream.moe"
    ],
    "excludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ]
  },
  {
    "id": "zenva",
    "matches": [
      "academy.zenva.com"
    ],
    "excludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ]
  },
  {
    "id": "lowstresshandling",
    "matches": [
      "university.lowstresshandling.com"
    ],
    "excludeSelectors": [
      "div[data-vjs-player]"
    ],
    "additionalMutationExcludeSelectors": [
      "div[data-vjs-player] *"
    ]
  },
  {
    "id": "apple",
    "matches": [
      "developer.apple.com"
    ],
    "additionalExcludeSelectors": [
      ".developer-video-player",
      ".vue-recycle-scroller"
    ],
    "additionalMutationExcludeSelectors": [
      ".developer-video-player *"
    ]
  },
  {
    "id": "khanacademy",
    "matches": [
      "*.khanacademy.org"
    ],
    "additionalStayOriginalSelectors": [
      ".mathjax-wrapper"
    ]
  },
  {
    "id": "nebula",
    "matches": [
      "nebula.tv"
    ],
    "additionalExcludeSelectors": [
      "[data-subtitles-container='true']"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-subtitles-container='true'] *"
    ]
  },
  {
    "id": "zebrack-shueisha",
    "matches": [
      "zebrack-comic.shueisha.*",
      "mangamillion.shueisha.co.jp"
    ],
    "additionalExcludeSelectors": [
      ".eAvsta_root"
    ]
  },
  {
    "id": "scholar.cnki.net",
    "matches": [
      "scholar.cnki.net"
    ],
    "additionalInjectedCss": [
      ".result .searchItem {height: auto!important;}"
    ]
  },
  {
    "id": "ideastatica",
    "matches": [
      "www.ideastatica.com"
    ],
    "removeStayOriginalSelectors": [
      ".math-container"
    ]
  },
  {
    "id": "news.talos-web",
    "matches": [
      "news.talos-web.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "kemono",
    "matches": [
      "kemono.su",
      "kemono.cr",
      "pawchive.pw"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "datalab.naver",
    "matches": [
      "datalab.naver.com"
    ],
    "additionalInjectedCss": [
      ".tab_list_area .list_itm {height: unset !important;}",
      ".section.main_tab_opt .select {height: unset !important;}"
    ]
  },
  {
    "id": "championcross.jp",
    "matches": [
      "https://championcross.jp"
    ],
    "additionalInjectedCss": [
      "[class^='Original_section_title'] {overflow:hidden!important;}"
    ]
  },
  {
    "id": "shonenjumpplus",
    "matches": [
      "shonenjumpplus.com",
      "viewer.heros-web.com",
      "comic-days.com",
      "www.corocoro.jp",
      "tonarinoyj.jp",
      "rimacomiplus.jp",
      "kuragebunch.com",
      "comic-gardo.com",
      "ichicomi.com",
      "rookie.shonenjump.com"
    ],
    "selectorMatches": [
      "img.page-image.js-page-image"
    ],
    "additionalInjectedCss": [
      "[class^='Original_section_title'] {overflow:hidden!important;}"
    ]
  },
  {
    "id": "runoob",
    "matches": [
      "www.runoob.com"
    ],
    "additionalExcludeSelectors": [
      ".example_code"
    ]
  },
  {
    "id": "pixiv",
    "matches": [
      "www.pixiv.net"
    ],
    "injectedCss": [
      "[id*='expandable-paragraph'] {max-height:unset!important;}"
    ]
  },
  {
    "id": "nicovideo",
    "matches": [
      "seiga.nicovideo.*/watch/mg*"
    ],
    "additionalExcludeSelectors": [
      ".page"
    ],
    "additionalMutationExcludeSelectors": [
      ".stream_comment"
    ]
  },
  {
    "id": "h5_nicovideo",
    "matches": [
      "sp.*.nicovideo.*/watch/mg*"
    ],
    "additionalMutationExcludeSelectors": [
      ".stream_comment"
    ]
  },
  {
    "id": "writing.com",
    "matches": [
      "writing.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "page.kakao",
    "matches": [
      "page.kakao.com"
    ],
    "shadowRootSelectors": [
      "div[style^='visibility: visible'"
    ]
  },
  {
    "id": "frontendmasters",
    "matches": [
      "frontendmasters.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "udacity",
    "matches": [
      "*.udacity.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "skillshare",
    "matches": [
      "www.skillshare.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "tubitv",
    "matches": [
      "tubitv.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "iaabcfoundation",
    "matches": [
      "learning.iaabcfoundation.org"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=\"video-player\"]"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-testid=\"video-player\"] *"
    ]
  },
  {
    "id": "domestika",
    "matches": [
      "www.domestika.org"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "barrons",
    "matches": [
      "www.barrons.com"
    ],
    "additionalExtraInlineSelectors": [
      "article p span"
    ],
    "additionalInjectedCss": [
      "font.bf-translate-wrapper > br {display:none;}"
    ]
  },
  {
    "id": "scrimba",
    "matches": [
      "scrimba.com"
    ],
    "injectedCss": [
      "[class*='trunc'] {-webkit-line-clamp: unset !important;}",
      ".tile {overflow: scroll;}"
    ]
  },
  {
    "id": "hbomax",
    "matches": [
      "play.max.com",
      "play.hbomax.com",
      "www.hbomax.com"
    ],
    "additionalExcludeSelectors": [
      "[data-testid='playerContainer']",
      "[data-testid='CueBoxContainer']"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-testid='playerContainer'] *",
      "[data-testid='CueBoxContainer'] *"
    ]
  },
  {
    "id": "mindvalley",
    "matches": [
      "home.mindvalley.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "viki",
    "matches": [
      "www.viki.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "masterclass",
    "matches": [
      "www.masterclass.com",
      "learn.microsoft.com"
    ],
    "additionalExcludeSelectors": [
      ".mc-video--text-track"
    ],
    "additionalMutationExcludeSelectors": [
      ".mc-video--text-track *"
    ]
  },
  {
    "id": "slideslive",
    "matches": [
      "slideslive.com"
    ],
    "additionalExcludeSelectors": [
      ".slp__video"
    ],
    "additionalMutationExcludeSelectors": [
      ".slp__video *"
    ]
  },
  {
    "id": "viu",
    "matches": [
      "www.viu.com"
    ],
    "additionalExcludeSelectors": [
      ".bmpui-ui-viu-subtitle-overlay"
    ],
    "additionalMutationExcludeSelectors": [
      ".bmpui-ui-viu-subtitle-overlay *"
    ]
  },
  {
    "id": "linkin",
    "matches": [
      "*.linkedin.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ],
    "additionalInjectedCss": [
      ".linked-area *,.e2049567 {max-height: unset !important;-webkit-line-clamp:unset;}"
    ]
  },
  {
    "id": "kanopy",
    "matches": [
      "*.kanopy.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "iflix",
    "matches": [
      "www.iflix.com",
      "wetv.vip"
    ],
    "additionalExcludeSelectors": [
      ".text-track"
    ],
    "additionalMutationExcludeSelectors": [
      ".player-wrapper *"
    ]
  },
  {
    "id": "app.rapidlaunch.wtf",
    "matches": [
      "app.rapidlaunch.wtf"
    ],
    "additionalExcludeSelectors": [
      "div.border-b.border-gray-700\\/50.flex",
      "a.text-blue-400",
      ".flex.items-center.text-xs.text-gray-400",
      ".flex.items-center.gap-1\\.5.mb-1"
    ],
    "injectedCss": [
      ".max-h-24 { max-height: unset !important; }",
      ".line-clamp-2 {-webkit-line-clamp: unset !important;}"
    ]
  },
  {
    "id": "letsjelly",
    "matches": [
      "app.letsjelly.com"
    ],
    "selectors": [
      ".message-content",
      ".h1-subject-button",
      ".cil-subject",
      ".cil-body-wrapper",
      ".text-body"
    ]
  },
  {
    "id": "imdb",
    "matches": [
      "www.imdb.com",
      "m.imdb.com"
    ],
    "additionalExcludeSelectors": [
      ".jw-text-track-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-text-track-container *"
    ],
    "additionalInjectedCss": [
      "[class*=overflow] {max-height:unset!important;}"
    ]
  },
  {
    "id": "foxnews-video",
    "matches": [
      "https://static.foxnews.com/static/orion/html/video/iframe/vod.html*"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "additionalExcludeSelectors": [
      "#player"
    ],
    "additionalMutationExcludeSelectors": [
      "#player *"
    ]
  },
  {
    "id": "quark",
    "matches": [
      "pan.quark.*"
    ],
    "additionalExcludeSelectors": [
      ".video-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-container *"
    ]
  },
  {
    "id": "ocrtraining",
    "matches": [
      "ocrtraining.cit.nih.gov",
      "videocast.nih.gov"
    ],
    "additionalExcludeSelectors": [
      "#videocastPlayer"
    ],
    "additionalMutationExcludeSelectors": [
      "#videocastPlayer *"
    ]
  },
  {
    "id": "espn",
    "matches": [
      "*.espn.com"
    ],
    "mainFrameMinTextCount": 0,
    "additionalExcludeSelectors": [
      "#fittPageContainer"
    ],
    "additionalMutationExcludeSelectors": [
      "#fittPageContainer *"
    ]
  },
  {
    "id": "anthropic-course",
    "matches": [
      "anthropic.skilljar.com"
    ],
    "additionalExcludeSelectors": [
      ".section-container.tabs > section > .title"
    ],
    "additionalInjectedCss": [
      ".lesson-modular {height:unset;}",
      "#curriculum-list .lesson-modular {height:auto!important;}",
      "#curriculum-list .lesson-modular .lesson-row {height:auto!important;width:100%;}",
      "#curriculum-list .lesson-modular .title {position:static!important;height:auto!important;width:auto!important;white-space:normal!important;margin-left:44px;}"
    ]
  },
  {
    "id": "orchestraltools",
    "matches": [
      "www.orchestraltools.com"
    ],
    "injectedCss": [
      ".bf-translate-wrapper *, .bf-translate-wrapper {font-size: inherit !important;}"
    ]
  },
  {
    "id": "fmoviesz",
    "matches": [
      "fmovies24.to",
      "*.fmovies.co",
      "vidplay.online",
      "c8365730d4.nl",
      "kerapoxy.cc",
      "vid41c.site",
      "https://*/*sub.info=*fmovies24.to*",
      "https://*/*sub.info=*bflixhd.to*",
      "mcloud.vvid30c.site",
      "rabbitstream.net",
      "kerolaunochan.*",
      "megacloud.*",
      "netusa.xyz",
      "cdnstreame.net",
      "9animetv.to",
      "hianime.to",
      "videostr.net",
      "anthropic.skilljar.com",
      "streameeeeee.site"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "additionalExcludeSelectors": [
      ".jw-wrapper",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-wrapper *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "dailymotion",
    "matches": [
      "*.dailymotion.com"
    ],
    "additionalExcludeSelectors": [
      ".player"
    ],
    "additionalMutationExcludeSelectors": [
      ".player *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "crunchyroll",
    "matches": [
      "*.crunchyroll.com"
    ],
    "additionalExcludeSelectors": [
      "#vilos",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#vilos *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "osmosis",
    "matches": [
      "*.osmosis.org"
    ],
    "additionalExcludeSelectors": [
      "#video-player-container",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#video-player-container *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "pbs",
    "matches": [
      "*.pbs.org"
    ],
    "additionalExcludeSelectors": [
      ".wrapper",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".wrapper *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "internetfundamentals",
    "matches": [
      "internetfundamentals.com"
    ],
    "additionalExcludeSelectors": [
      "#vjs_video_3",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#vjs_video_3 *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "mgtv",
    "matches": [
      "w.mgtv.com"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "themotionmagic",
    "matches": [
      "player.hotmart.com"
    ],
    "selectorMatches": [
      "iframe[src*='player.hotmart.com']"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "movie-web",
    "matches": [
      "movie-web.app/media*",
      "movie-web-me.vercel.app/media*",
      "*.vidbinge.com",
      "vidsrc.xyz"
    ],
    "additionalExcludeSelectors": [
      "#root"
    ],
    "additionalMutationExcludeSelectors": [
      "#root *"
    ]
  },
  {
    "id": "deeplearning",
    "matches": [
      "learn.deeplearning.ai"
    ],
    "additionalExcludeSelectors": [
      "[data-layout=\"video\"]"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-layout=\"video\"] *"
    ]
  },
  {
    "id": "weverse",
    "matches": [
      "weverse.io"
    ],
    "additionalExcludeSelectors": [
      ".pzp-pc__video"
    ],
    "additionalMutationExcludeSelectors": [
      ".pzp-pc__video *"
    ]
  },
  {
    "id": "docubay",
    "matches": [
      "www.docubay.com"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "backrooms-wiki",
    "matches": [
      "backrooms-wiki.wikidot.com"
    ],
    "removeStayOriginalTags": [
      "TT"
    ]
  },
  {
    "id": "hubspotvideo",
    "matches": [
      "*.hubspotvideo.com"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "quantinsti",
    "matches": [
      "quantra.quantinsti.com"
    ],
    "additionalExcludeSelectors": [
      "#vjs_video_3"
    ],
    "additionalMutationExcludeSelectors": [
      "#vjs_video_3 *"
    ]
  },
  {
    "id": "paramountplus",
    "matches": [
      "*.paramountplus.com"
    ],
    "additionalExcludeSelectors": [
      ".aa-player-skin"
    ],
    "additionalMutationExcludeSelectors": [
      ".aa-player-skin *"
    ]
  },
  {
    "id": "pluto",
    "matches": [
      "pluto.tv"
    ],
    "additionalExcludeSelectors": [
      ".video-player-layout"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-player-layout *"
    ]
  },
  {
    "id": "ted",
    "matches": [
      "www.ted.com"
    ],
    "additionalExcludeSelectors": [
      "#video"
    ],
    "additionalMutationExcludeSelectors": [
      "#video *"
    ],
    "domCheckTimeout": 1
  },
  {
    "id": "devEpicGames",
    "matches": [
      "dev.epicgames.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-poster"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-poster *"
    ]
  },
  {
    "id": "hikaritv",
    "matches": [
      "boosterx.stream"
    ],
    "additionalExcludeSelectors": [
      ".jw-wrapper"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-wrapper *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "khflix",
    "matches": [
      "khflix.com",
      "watch.globaltv.com"
    ],
    "additionalExcludeSelectors": [
      "#video-playlist"
    ],
    "additionalMutationExcludeSelectors": [
      "#video-playlist *"
    ]
  },
  {
    "id": "donghuaworld",
    "matches": [
      "dwserver.donghuaworld.com"
    ],
    "additionalExcludeSelectors": [
      ".jw-media"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-media *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "lecturio",
    "matches": [
      "app.lecturio.com"
    ],
    "additionalExcludeSelectors": [
      "#vjs_video_3"
    ],
    "additionalMutationExcludeSelectors": [
      "#vjs_video_3 *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "ganjingworld",
    "matches": [
      "www.ganjingworld.com"
    ],
    "additionalExcludeSelectors": [
      ".vidPlayerWrap"
    ],
    "additionalMutationExcludeSelectors": [
      ".vidPlayerWrap *"
    ]
  },
  {
    "id": "fautv",
    "matches": [
      "www.fau.tv"
    ],
    "additionalExcludeSelectors": [
      ".jw-wrapper"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-wrapper *"
    ]
  },
  {
    "id": "vimeo",
    "matches": [
      "vimeo.com",
      "training.leveleffect.com"
    ],
    "additionalExcludeSelectors": [
      ".vp-captions"
    ],
    "additionalMutationExcludeSelectors": [
      ".vp-captions *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "player.vimeo",
    "matches": [
      "https://player.vimeo.com/video/*",
      "www.physeo.com"
    ],
    "selectorMatches": [
      "iframe[src*='player.vimeo.com']"
    ],
    "additionalExtraBlockSelectors": [
      "span.vp-captions-line",
      "span[class^=CaptionsRenderer_]"
    ],
    "additionalExcludeSelectors": [
      ".vp-captions-line"
    ],
    "additionalMutationExcludeSelectors": [
      ".vp-captions *",
      ".vp-captions-line *"
    ],
    "allowNotranslate": true,
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "laracasts.com",
    "matches": [
      "laracasts.com"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "tv.adobe",
    "matches": [
      "https://*.tv.adobe.com"
    ],
    "additionalExcludeSelectors": [
      ".mpc-player"
    ],
    "additionalMutationExcludeSelectors": [
      ".mpc-player *"
    ]
  },
  {
    "id": "threejs-journey",
    "matches": [
      "threejs-journey.com"
    ],
    "additionalExcludeSelectors": [
      ".video-area"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-area *"
    ]
  },
  {
    "id": "comsol",
    "matches": [
      "*.comsol.com"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "codewithchris",
    "matches": [
      "learn.codewithchris.com",
      "*.rachelsenglishacademy.com",
      "www.unrealsenseiacademy.com",
      "www.comsol.com/video/*",
      "www.comsol.com/blogs/*"
    ],
    "additionalExcludeSelectors": [
      ".w-captions",
      ".w-captions-line > div > span"
    ],
    "additionalMutationExcludeSelectors": [
      ".w-captions *"
    ]
  },
  {
    "id": "panopto",
    "matches": [
      "southampton.cloud.panopto.eu_no_subitle"
    ],
    "additionalExcludeSelectors": [
      ".primaryPlayer"
    ],
    "additionalMutationExcludeSelectors": [
      ".primaryPlayer *"
    ]
  },
  {
    "id": "edx",
    "matches": [
      "*.edx.org",
      "courses.mitxonline.mit.edu",
      "courses.learn.mit.edu",
      "learn.learn.nvidia.com"
    ],
    "additionalExcludeSelectors": [
      ".closed-captions",
      ".wrapper-video-bottom-section",
      ".secondary-controls"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "ardmediathek",
    "matches": [
      "www.ardmediathek.*"
    ],
    "additionalExcludeSelectors": [
      ".ardplayer-viewport-addon-overlays"
    ],
    "additionalMutationExcludeSelectors": [
      ".ardplayer-viewport-addon-overlays *"
    ]
  },
  {
    "id": "bbc-iplayer",
    "matches": [
      "https://www.bbc.*/iplayer*"
    ],
    "additionalExcludeSelectors": [
      ".player"
    ],
    "additionalMutationExcludeSelectors": [
      ".player *"
    ]
  },
  {
    "id": "bbc-emp",
    "matches": [
      "https://emp.bbc.*/emp/*"
    ],
    "additionalExcludeSelectors": [
      ".p_accessibleHitArea"
    ],
    "additionalMutationExcludeSelectors": [
      ".p_accessibleHitArea *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "bbc",
    "matches": [
      "*.bbc.*"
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
    "id": "zdf.de",
    "matches": [
      "www.zdf.de"
    ],
    "additionalExcludeSelectors": [
      ".zdfplayer-video-container",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".zdfplayer-video-container *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "disneyplus",
    "matches": [
      "www.disneyplus.com"
    ],
    "additionalExcludeSelectors": [
      ".dss-hls-subtitle-overlay"
    ],
    "additionalMutationExcludeSelectors": [
      ".dss-hls-subtitle-overlay *"
    ]
  },
  {
    "id": "hulu",
    "matches": [
      "https://*.hulu.com",
      "https://*.hulu.*"
    ],
    "additionalExcludeSelectors": [
      ".PlayerMetadata__subTitle",
      ".CaptionBox"
    ]
  },
  {
    "id": "youku.tv",
    "matches": [
      "www.youku.tv"
    ],
    "additionalExcludeSelectors": [
      "#subtitle"
    ],
    "additionalMutationExcludeSelectors": [
      "#subtitle *"
    ]
  },
  {
    "id": "starz",
    "matches": [
      "www.starz.com"
    ],
    "additionalExcludeSelectors": [
      "starz-player"
    ],
    "additionalMutationExcludeSelectors": [
      "starz-player *"
    ]
  },
  {
    "id": "rtve",
    "matches": [
      "www.rtve.*"
    ],
    "additionalInjectedCss": [
      ".errorHead * {font-size: 3.2rem!important;}"
    ]
  },
  {
    "id": "www.iq.com",
    "matches": [
      "www.iq.com"
    ],
    "additionalExcludeSelectors": [
      ".iqp-subtitle"
    ],
    "additionalMutationExcludeSelectors": [
      ".iqp-subtitle *"
    ]
  },
  {
    "id": "cbsnews",
    "matches": [
      "www.cbsnews.com"
    ],
    "additionalExcludeSelectors": [
      ".avia-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".avia-container *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "gaia",
    "matches": [
      "www.gaia.com"
    ],
    "additionalExcludeSelectors": [
      "video-js"
    ],
    "additionalMutationExcludeSelectors": [
      "video-js *"
    ]
  },
  {
    "id": "medbridge",
    "matches": [
      "www.medbridge.com"
    ],
    "additionalExcludeSelectors": [
      "#player-video"
    ],
    "additionalMutationExcludeSelectors": [
      "#player-video *"
    ]
  },
  {
    "id": "urplay",
    "matches": [
      "urplay.se"
    ],
    "additionalExcludeSelectors": [
      ".jw-media"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-media *"
    ]
  },
  {
    "id": "medici",
    "matches": [
      "www.medici.tv"
    ],
    "additionalExcludeSelectors": [
      "#player-movie-page"
    ],
    "additionalMutationExcludeSelectors": [
      "#player-movie-page *"
    ]
  },
  {
    "id": "asu",
    "matches": [
      "api.playposit.com"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "additionalExcludeSelectors": [
      "#overlay-container"
    ],
    "additionalMutationExcludeSelectors": [
      "#overlay-container *"
    ]
  },
  {
    "id": "gagaoolala-verticals",
    "matches": [
      "https://www.gagaoolala.com/*/verticals/watch/*"
    ],
    "additionalExcludeSelectors": [
      "#mvHero"
    ],
    "additionalMutationExcludeSelectors": [
      "#mvHero *"
    ]
  },
  {
    "id": "gagaoolala",
    "matches": [
      "www.gagaoolala.com"
    ],
    "additionalExcludeSelectors": [
      "#gl-id-video-container"
    ],
    "additionalMutationExcludeSelectors": [
      "#gl-id-video-container *"
    ]
  },
  {
    "id": "curiositystream",
    "matches": [
      "curiositystream.com"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=\"video-player\"]"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-testid=\"video-player\"] *"
    ]
  },
  {
    "id": "shangpaAcademy",
    "matches": [
      "shangpa-academy.mn.co"
    ],
    "additionalExcludeSelectors": [
      ".mighty-video-player-container"
    ],
    "additionalMutationExcludeSelectors": [
      ".mighty-video-player-container *"
    ]
  },
  {
    "id": "codewithandrea",
    "matches": [
      "customer-*.cloudflarestream.com"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "ucdavis",
    "matches": [
      "aggievideo.canvas.ucdavis.edu"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=\"video-player\"]"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-testid=\"video-player\"] *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "f1tv",
    "matches": [
      "f1tv.formula1.com"
    ],
    "additionalExcludeSelectors": [
      "#main-embeddedPlayer"
    ],
    "additionalMutationExcludeSelectors": [
      "#main-embeddedPlayer *"
    ]
  },
  {
    "id": "wwwformula1",
    "matches": [
      "www.formula1.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "datacamp",
    "matches": [
      "projector.datacamp.com"
    ],
    "additionalExcludeSelectors": [
      ".video"
    ],
    "additionalMutationExcludeSelectors": [
      ".video *"
    ]
  },
  {
    "id": "imigresen-online",
    "matches": [
      "imigresen-online.imi.gov.my"
    ],
    "additionalExcludeSelectors": [
      "#clock"
    ],
    "allowNotranslate": true,
    "removeExcludeSelectors": [
      "[default-translate]"
    ]
  },
  {
    "id": "orvehogar",
    "matches": [
      "www.orvehogar.com"
    ],
    "injectedCss": [
      "h3.vtex-product-summary-2-x-productNameContainer{height: unset!important;}"
    ]
  },
  {
    "id": "coindesk",
    "matches": [
      "www.coindesk.com"
    ],
    "additionalExcludeSelectors": [
      "[data-subtitles-container='true']"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-subtitles-container='true'] *"
    ]
  },
  {
    "id": "dr",
    "matches": [
      "*.dr.dk"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display > div",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display > div *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "nrk",
    "matches": [
      "tv.nrk.no"
    ],
    "additionalExcludeSelectors": [
      "tv-player[data-testid=\"tv-player\"]",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "tv-player[data-testid=\"tv-player\"] *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "mediadelivery",
    "matches": [
      "iframe.mediadelivery.net"
    ],
    "additionalExcludeSelectors": [
      ".plyr__captions",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".plyr__captions *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "tver",
    "matches": [
      "tver.jp"
    ],
    "additionalExcludeSelectors": [
      "div[class*=\"player_container\"]",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "div[class*=\"player_container\"] *",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "aljazeera",
    "matches": [
      "www.aljazeera.com"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "arte",
    "matches": [
      "www.arte.tv"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "updraft",
    "matches": [
      "updraft.cyfrin.io"
    ],
    "additionalExcludeSelectors": [
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "allowNotranslate": true,
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "learningSap",
    "matches": [
      "learning.sap.com"
    ],
    "additionalExcludeSelectors": [
      ".playkit-subtitles",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".playkit-subtitles",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "feynmanlectures",
    "matches": [
      "www.feynmanlectures.caltech.edu"
    ],
    "additionalExcludeSelectors": [
      ".videoview",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".videoview",
      "#immersive-translate-caption-window *"
    ]
  },
  {
    "id": "archiveToday",
    "matches": [
      "archive.today",
      "archive.ph",
      "archive.is",
      "archive.md"
    ],
    "additionalExcludeSelectors": [
      "#HEADER"
    ]
  },
  {
    "id": "arxiv-vanity.com",
    "matches": [
      "www.arxiv-vanity.com"
    ],
    "additionalExcludeSelectors": [
      ".arxiv-vanity-wrapper"
    ]
  },
  {
    "id": "fibery",
    "matches": [
      "the.fibery.io"
    ],
    "allowNotranslate": true,
    "additionalStayOriginalSelectors": [
      ".entity-node-view-container"
    ]
  },
  {
    "id": "bardGoogle",
    "matches": [
      "bard.google.com"
    ],
    "excludeSelectors": [
      "mat-sidenav",
      "div.capabilities-disclaimer",
      "#cdk-overlay-6",
      "message-actions button",
      ".mdc-button__label .ng-star-inserted",
      ".mdc-list-item__primary-text"
    ],
    "isTranslateTitle": false,
    "excludeTags": [
      "mat-tooltip-component"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "chatGoogle",
    "matches": [
      "chat.google.com"
    ],
    "selectors": [
      "[jsname=bgckF]"
    ]
  },
  {
    "id": "gemini.google",
    "matches": [
      "gemini.google.com"
    ],
    "additionalInjectedCss": [
      "[data-test-id=conversation] {height: unset!important;}"
    ]
  },
  {
    "id": "otherGoogle",
    "matches": [
      "*.google.com",
      "dart.dev",
      "*.google",
      "*.googleapis.com"
    ],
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
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true
  },
  {
    "id": "etymonline",
    "matches": [
      "www.etymonline.com"
    ],
    "globalAttributes": {
      ".crossreference.notranslate": {
        "class": "crossreference"
      },
      ".foreign.notranslate": {
        "class": "foreign"
      }
    }
  },
  {
    "id": "arxiv",
    "matches": [
      "https://browse.arxiv.org",
      "https://arxiv.org/html/*"
    ],
    "additionalExcludeSelectors": [
      ".desktop_header",
      "[class*='ltx_lst_language_']",
      "div.package-alerts",
      ".ltx_toclist",
      ".ltx_authors",
      ".ltx_bibliography"
    ],
    "enableRichTranslate": true
  },
  {
    "id": "ar5iv",
    "matches": [
      "ar5iv.labs.arxiv.org"
    ],
    "additionalExcludeSelectors": [
      ".ltx_bibliography",
      ".ltx_tag.ltx_tag_item",
      ".ltx_listing.ltx_lstlisting.ltx_listing",
      ".ltx_eqn_table"
    ],
    "additionalStayOriginalSelectors": [
      ".ltx_note"
    ],
    "additionalExtraBlockSelectors": [
      ".ltx_p"
    ],
    "enableRichTranslate": true
  },
  {
    "id": "jstor",
    "matches": [
      "www.jstor.org"
    ],
    "excludeMatches": [
      "www.jstor.org/stable/pdf*"
    ],
    "additionalExcludeSelectors": [
      ".audio-duration",
      "[data-qa='card-item-count']"
    ],
    "globalStyles": {
      ".card__heading": "-webkit-line-clamp:unset;",
      "search-results-vue-pharos-image-card,search-ui-pharos-image-card": "display:flex;",
      "search-results-vue-pharos-link": "display:inline;"
    }
  },
  {
    "id": "tandfonline",
    "matches": [
      "*.tandfonline.com"
    ],
    "additionalExtraInlineSelectors": [
      "span.off-screen"
    ]
  },
  {
    "id": "boringreport",
    "matches": [
      "www.boringreport.org"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ]
  },
  {
    "id": "bsky.app",
    "matches": [
      "https://bsky.app"
    ],
    "additionalExcludeSelectors": [
      "[data-testid^=homeScreenFeedTabs]",
      "[data-testid^=repostCount]",
      "[data-testid^=likeCount]",
      "[data-testid^=quoteCount]",
      "[data-testid^=replyBtn]",
      "[aria-label='View profile']"
    ],
    "additionalLikePreSelectors": [
      "[data-testid*=postThread] [data-word-wrap]",
      "[data-testid*=feedItem] [data-word-wrap]"
    ],
    "additionalExtraInlineSelectors": [
      "a[role=link][href^='/hashtag/']",
      "[data-testid*=postThread] a[role=link]",
      "[data-feed-context] button",
      "[data-feed-context] a[role=link]"
    ],
    "additionalIgnoreRichSelectors": [
      "[data-testid*=postThread] a[role=link][href^='/hashtag/']",
      "[data-testid*=feedItem] a[role=link][href^='/hashtag/']"
    ],
    "additionalInjectedCss": [
      ".r-xoduu5 {display:inline!important;}",
      "[style*='-webkit-line-clamp'] {-webkit-line-clamp:unset!important;}"
    ],
    "removeExtraBlockSelectors": [
      "button"
    ],
    "isTransformPreTagNewLine": true,
    "advanceTransformPreTagNewLine": true,
    "isTranslateTitle": false
  },
  {
    "id": "jmir",
    "matches": [
      "*.jmir.org"
    ],
    "additionalExtraInlineSelectors": [
      ".tooltiptext"
    ],
    "additionalStayOriginalSelectors": [
      ".article-content .footers"
    ]
  },
  {
    "id": "smzdm",
    "matches": [
      "www.smzdm.com"
    ],
    "additionalExcludeSelectors": [
      ".z-highlight",
      ".feed-block-info",
      ".z-feed-foot",
      ".feed-block-descripe",
      "#J_column_tab_box",
      ".crumbs"
    ],
    "globalStyles": {
      ".feed-block-title": "height:unset"
    }
  },
  {
    "id": "xiaohongshu.com",
    "matches": [
      "www.xiaohongshu.com"
    ],
    "blockMinTextCount": 6,
    "blockMinWordCount": 1,
    "additionalExcludeSelectors": [
      ".author-wrapper",
      ".info",
      ".side-bar",
      ".interactions",
      ".show-more",
      ".bottom-container",
      ".total",
      ".reds-sticky"
    ],
    "globalStyles": {
      "a.title": "-webkit-line-clamp:3"
    }
  },
  {
    "id": "learnopengl",
    "matches": [
      "learnopengl.com"
    ],
    "globalStyles": {
      "function": "position:relative;z-index:1000;"
    }
  },
  {
    "id": "eightfold",
    "matches": [
      "*.eightfold.ai"
    ],
    "injectedCss": [
      ".flexbox{width:100%}"
    ]
  },
  {
    "id": "chub.ai",
    "matches": [
      "chub.ai"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ]
  },
  {
    "id": "soundcloud",
    "matches": [
      "soundcloud.com"
    ],
    "injectedCss": [
      ".compactTrackListItem {height: unset !important;}"
    ],
    "additionalExcludeSelectors": [
      ".searchTitle__textContent",
      ".searchOptions__container",
      ".compactTrackListItem__additional",
      ".soundTitle__tagContainer",
      ".searchResultGroupHeading",
      ".sc-ministats-group",
      ".compactTrackList__moreLink",
      ".sound__soundActions"
    ]
  },
  {
    "id": "section.blog.naver.com",
    "matches": [
      "section.blog.naver.com"
    ],
    "globalStyles": {
      ".text,.title_post,.text_post,p,strong,div": "-webkit-line-clamp:unset;max-height:unset;height:unset;"
    },
    "additionalExtraBlockSelectors": [
      ".item",
      ".heading a",
      ".info_find a"
    ],
    "additionalExcludeSelectors": [
      ".comments",
      ".time"
    ]
  },
  {
    "id": "gradio-app",
    "selectorMatches": [
      "gradio-app"
    ],
    "removeExcludeTags": [
      "BUTTON"
    ],
    "additionalExcludeSelectors": [
      "[data-testid=\"block-label\"]",
      ".prose h1 + p",
      "#model_selector_md > div > div > span > h3",
      "table",
      ".tabs .md.svelte-8tpqd2.prose > p:nth-child(1)",
      ".tabs h4"
    ]
  },
  {
    "id": "hadoop.apache.org",
    "matches": [
      "hadoop.apache.org"
    ],
    "additionalExcludeSelectors": [
      ".xleft",
      ".xright",
      "#navcolumn"
    ]
  },
  {
    "id": "docs.unity3d",
    "matches": [
      "docs.unity3d.com"
    ],
    "stayOriginalSelectors": [
      ".tooltip"
    ],
    "mainFrameSelector": ".tooltip > .tooltiptext, body",
    "additionalInjectedCss": [
      ".bf-translate-inner .tooltiptext {display: none;}",
      ".bf-translate-inner .tooltip {cursor:pointer;border-bottom:unset;}"
    ]
  },
  {
    "id": "docs.unity.cn",
    "matches": [
      "docs.unity.cn"
    ],
    "stayOriginalSelectors": [
      ".tooltip"
    ]
  },
  {
    "id": "pubs.acs.org",
    "matches": [
      "pubs.acs.org"
    ],
    "excludeMatches": [
      "pubs.acs.org/doi/pdf*"
    ],
    "mainFrameSelector": ".article_abstract, .article_header-title, [property=\"articleBody\"]",
    "additionalExcludeSelectors": [
      ".articleHeaderDropzone2",
      "header"
    ],
    "removeStayOriginalTags": [
      "SUB",
      "SUP"
    ]
  },
  {
    "id": "typeset.io",
    "matches": [
      "typeset.io"
    ],
    "removeStayOriginalSelectors": [
      "span.notranslate"
    ],
    "allowNotranslate": true
  },
  {
    "id": "transformer-circuits.pub",
    "matches": [
      "transformer-circuits.pub"
    ],
    "additionalStayOriginalSelectors": [
      "d-cite"
    ]
  },
  {
    "id": "liquipedia",
    "matches": [
      "liquipedia.net"
    ],
    "additionalExcludeSelectors": [
      ".carousel-item"
    ]
  },
  {
    "id": "archiveofourown",
    "matches": [
      "archiveofourown.org",
      "ao3-cn.top"
    ],
    "additionalExcludeSelectors": [
      ".meta,.navigation,.byline,.pagination,.datetime,.stats",
      "#add_comment",
      "#footer",
      ".summary > h3",
      ".notes > h3"
    ],
    "allowNotranslate": true,
    "removeStayOriginalTags": [
      "SUB"
    ],
    "additionalInjectedCss": [
      "sub {line-height: unset !important;}"
    ]
  },
  {
    "id": "bitwarden.com",
    "matches": [
      "bitwarden.com"
    ],
    "additionalExcludeSelectors": [
      ".status-widget__state"
    ]
  },
  {
    "id": "www.ey.com",
    "matches": [
      "www.ey.com"
    ],
    "additionalInjectedCss": [
      ".up-rich-text__container {height: unset!important;}"
    ]
  },
  {
    "id": "yodayo.chat",
    "matches": [
      "https://yodayo.com/*/chat/*"
    ],
    "additionalExtraBlockSelectors": [
      ".inline-flex span"
    ]
  },
  {
    "id": "ipinfo",
    "matches": [
      "ipinfo.io"
    ],
    "additionalInjectedCss": [
      ".text-bali-hai-primary:last-child {display:none!important;}"
    ]
  },
  {
    "id": "help.maxon.net",
    "matches": [
      "help.maxon.net"
    ],
    "additionalExcludeSelectors": [
      "#contentBody"
    ]
  },
  {
    "id": "character.ai",
    "matches": [
      "character.ai"
    ],
    "additionalExtraInlineSelectors": [
      ".auto-content",
      ".auto-content *",
      "#chat-messages > .group:first-child .prose *",
      "#chat-messages > .group:not(:first-child) .font-display *"
    ],
    "additionalAtomicBlockSelectors": [
      ".auto-content",
      ".auto-content *",
      "#chat-messages > .group:first-child .prose *",
      "#chat-messages > .group:not(:first-child) .font-display *"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper br {display:none;}",
      "[data-bf-state=dual] .prose p {margin:0;}"
    ],
    "additionalGlobalStyles": {
      ".swiper,.rah-static,[class*=max-h],.line-clamp-1": "overflow:scroll;-webkit-line-clamp:unset;"
    },
    "removeExcludeTags": [
      "PRE"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ],
    "noTranslateRegexp": [
      "c\\.ai"
    ]
  },
  {
    "id": "queenslibrary.org",
    "matches": [
      "queenslibrary.org"
    ],
    "injectedCss": [
      "font.notranslate { all: unset!important;}"
    ],
    "excludeSelectors": [],
    "additionalExcludeSelectors": [
      "#Web-QBPL-Menu"
    ]
  },
  {
    "id": "ac.nowcoder",
    "matches": [
      "ac.nowcoder.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalExcludeSelectors": [
      ".answer-module",
      ".question-intr",
      ".language-list",
      ".question-oi"
    ]
  },
  {
    "id": "trankynam",
    "matches": [
      "www.trankynam.com"
    ],
    "initialGlobalAttributes": {
      "header": {}
    }
  },
  {
    "id": "chromium",
    "matches": [
      "*.chromium.org"
    ],
    "additionalExcludeSelectors": [
      "ancestors-breadcrumbs",
      "depth-finder[role='tree']",
      "repository-detail",
      "issue-metadata-sidebar",
      "nav",
      ".bv2-event-user",
      ".b-description-heading",
      "b-attachment-viewer",
      "i"
    ],
    "additionalInjectedCss": [
      "font svg {display:none;}"
    ]
  },
  {
    "id": "noRichTranslate",
    "matches": [
      "www.omim.org",
      "*.nisanyanadlar.com",
      "www.360doc.cn"
    ],
    "enableRichTranslate": false
  },
  {
    "id": "ffmpeg",
    "matches": [
      "ffmpeg.org"
    ],
    "additionalExcludeSelectors": [
      ".memproto",
      ".memtitle"
    ]
  },
  {
    "id": "podcasts",
    "matches": [
      "podcasts.apple.com"
    ],
    "additionalInjectedCss": [
      ".multiline-clamp { display: flex!important;flex-direction: column; }",
      ".headings__title,.powerswoosh__title,[data-testid=truncate-text] {-webkit-line-clamp:unset!important;}",
      ".show-artwork {height:fit-content!important;}",
      ".powerswoosh__lockup-details-container,.powerswoosh__chin,[data-testid=amp-review__text] {max-height:unset!important;height:unset!important;}",
      ".episode-hero__overlay {overflow:auto!important;}",
      "ul .multiline-clamp {display:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      ".detailed-play-button-wrapper"
    ]
  },
  {
    "id": "duolingo",
    "matches": [
      "www.duolingo.com"
    ],
    "additionalLikePreSelectors": [
      "._3gSoe._35mGI"
    ],
    "isTransformPreTagNewLine": true,
    "enableRichTranslate": false
  },
  {
    "id": "sp-codeSites",
    "matches": [
      "docs.wxwidgets.org"
    ],
    "additionalExcludeSelectors": [
      ".doxygen-awesome-fragment-wrapper"
    ],
    "additionalInjectedCss": [
      ".textblock p > font{display:flex;}"
    ]
  },
  {
    "id": "wayfair",
    "matches": [
      "www.wayfair.com"
    ],
    "additionalInjectedCss": [
      "[data-enzyme-id=\"Collapse-Collapsible\"] {height:unset!important;}"
    ]
  },
  {
    "id": "sphinx-rtd-theme",
    "selectorMatches": [
      ".wy-nav-side"
    ],
    "excludeSelectors": [
      "header[default-translate]",
      "footer[default-translate]",
      "dt"
    ],
    "additionalStayOriginalSelectors": [
      ".math.notranslate"
    ]
  },
  {
    "id": "followis",
    "matches": [
      "https://app.follow.is/feeds/*"
    ],
    "isTranslateTitle": false,
    "additionalExcludeSelectors": [
      ".bg-native",
      "main > div > div.h-full:first-child span"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp'] {-webkit-line-clamp:unset;}"
    ]
  },
  {
    "id": "svelte",
    "matches": [
      "svelte.dev/docs/*",
      "learn.svelte.dev"
    ],
    "selectors": [
      ".text"
    ]
  },
  {
    "id": "gitpod",
    "matches": [
      "www.gitpod.io/docs/*"
    ],
    "selectors": [
      ".content-docs"
    ]
  },
  {
    "id": "service-now",
    "matches": [
      "*.service-now.com"
    ],
    "selectors": [
      "article",
      ".email-content",
      "section"
    ]
  },
  {
    "id": "realpython",
    "matches": [
      "realpython.com"
    ],
    "selectors": [
      "h1",
      "h2",
      ".my-0",
      ".my-1",
      ".article-body",
      "table-of-contents",
      "#disqus_recommendations"
    ]
  },
  {
    "id": "casino",
    "matches": [
      "www.casino.org"
    ],
    "additionalExcludeSelectors": [
      ".material-symbols-outlined"
    ]
  },
  {
    "id": "wisdom",
    "matches": [
      "wisdom.nec.com"
    ],
    "additionalInjectedCss": [
      "a > font {width: max-content;}"
    ]
  },
  {
    "id": "img-ob-src",
    "matches": [
      "imhentai.xxx",
      "www.webtoons.com",
      "m.webtoons.com",
      "about.webtoon.com"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper {font-size: initial;}"
    ]
  },
  {
    "id": "www.acrobiosystems.com",
    "matches": [
      "www.acrobiosystems.com"
    ],
    "additionalInjectedCss": [
      ".productDetialDetail .productLink {overflow: hidden;}",
      ".productDetialDetail .productLink .box a {display: flex; justify-content: center; white-space: nowrap;}"
    ]
  },
  {
    "id": "www.metacritic.com",
    "matches": [
      "www.metacritic.com"
    ],
    "additionalInjectedCss": [
      ".c-finderProductCard_info .c-finderProductCard_meta {display: block;}"
    ]
  },
  {
    "id": "motrix.app",
    "matches": [
      "motrix.app"
    ],
    "additionalExcludeSelectors": [
      ".download-section__right .el-tabs__nav"
    ]
  },
  {
    "id": "xgo",
    "matches": [
      "www.xgo.ing"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp']{-webkit-line-clamp:unset !important;}"
    ]
  },
  {
    "id": "nebula.starbreeze",
    "matches": [
      "https://nebula.starbreeze.com/support"
    ],
    "additionalInjectedCss": [
      "main section>div {overflow-y:scroll !important;}",
      "main section>div::-webkit-scrollbar {display: none;width: 0px;background: transparent;}"
    ]
  },
  {
    "id": "app.schildi.chat",
    "matches": [
      "app.schildi.chat"
    ],
    "allowNotranslate": true,
    "additionalExcludeSelectors": [
      ".mx_DisambiguatedProfile",
      ".mx_MessageTimestamp",
      ".mx_EventTile_avatar"
    ]
  },
  {
    "id": "balthild",
    "matches": [
      "balthild.github.io"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper [aria-hidden=true] {display:none;}"
    ]
  },
  {
    "id": "csust",
    "matches": [
      "tsgvpn2.csust.edu.cn"
    ],
    "additionalInjectedCss": [
      "h2 {font-size:unset;}"
    ]
  },
  {
    "id": "translation-font-size-unset",
    "matches": [
      "m.yxlady.com",
      "web3.fireverseai.com"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper, .bf-translate-block-wrapper, .bf-translate-inner { font-size: unset; }"
    ]
  },
  {
    "id": "curseforge",
    "matches": [
      "www.curseforge.com"
    ],
    "globalStyles": {
      ".project-card": "height:unset;grid-template-rows: auto auto auto auto;",
      ".project-card .description": "height:unset;-webkit-line-clamp:unset;",
      "ul.details-list": "height:unset;",
      ".project-card .categories": "height:unset;"
    }
  },
  {
    "id": "ml4vis",
    "matches": [
      "ml4vis.github.io"
    ],
    "additionalGlobalStyles": {
      ".jss42": "height:unset;",
      ".jss44": "max-height:unset;"
    },
    "additionalExcludeSelectors": [
      ".jss45"
    ]
  },
  {
    "id": "www.dgl.ai",
    "matches": [
      "www.dgl.ai"
    ],
    "additionalExcludeSelectors": [
      "header"
    ]
  },
  {
    "id": "monmouthcoffee",
    "matches": [
      "www.monmouthcoffee.*"
    ],
    "additionalExcludeSelectors": [
      "#basket"
    ]
  },
  {
    "id": "sakura",
    "matches": [
      "www.sakura.fm"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper, .bf-translate-block-wrapper, .bf-translate-inner span { opacity: 1 !important; }"
    ]
  },
  {
    "id": "mocharymethod.com",
    "matches": [
      "beta.mocharymethod.com"
    ],
    "removeExcludeSelectors": [
      "h4 br"
    ]
  },
  {
    "id": "bb-rich",
    "selectorMatches": [
      "bb-rich-text-editor",
      ".bb-editor-root",
      ".ql-editor"
    ],
    "additionalLikePreSelectors": [
      "bb-rich-text-editor",
      ".bb-editor-wrapper",
      ".bb-editor-root",
      "#content-tab-panel-content"
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true
  },
  {
    "id": "jddonline.com",
    "matches": [
      "jddonline.com"
    ],
    "additionalInjectedCss": [
      ".article-body {column-count:unset;-webkit-column-count:unset;-moz-column-count:unset;}"
    ]
  },
  {
    "id": "novel-site",
    "matches": [
      "www.piaotia.com",
      "www.zhenhunxiaoshuo.com",
      "www.hetushu.com"
    ],
    "additionalInjectedCss": [
      ".centent ul { display: flex; }",
      ".centent ul li { height: unset !important; float: none !important; }",
      "article.excerpt { white-space: normal !important; overflow: visible !important; }",
      "#dir dd { white-space: normal !important; overflow: visible !important; }"
    ]
  },
  {
    "id": "xianqihaotianmi",
    "matches": [
      "www.xianqihaotianmi.org"
    ],
    "additionalInjectedCss": [
      ".list-charts { display: flex; flex-wrap: wrap; }",
      ".list-charts li { white-space: normal !important; overflow: visible !important; }"
    ]
  },
  {
    "id": "sobqg",
    "matches": [
      "www.sobqg.com/book/*"
    ],
    "additionalInjectedCss": [
      "#volumes { display: flex; flex-wrap: wrap; }",
      "a.ell { white-space: normal !important; overflow: visible !important; }",
      "#hot .g_book > a > h3 { white-space: normal; overflow: visible; max-height: none; -webkit-line-clamp: none; }",
      "#hot .g_book { height: 330px; }"
    ],
    "additionalExcludeSelectors": [
      "#hot .g_book > span"
    ]
  },
  {
    "id": "luminousfox",
    "matches": [
      "www.luminousfox.com/book/*"
    ],
    "additionalInjectedCss": [
      "#detail_chapter .box_content ul li { height: unset !important; overflow: visible !important; }"
    ]
  },
  {
    "id": "doupocangqiong",
    "matches": [
      "www.doupocangqiong.org"
    ],
    "additionalInjectedCss": [
      "#play_0 ul { display: grid; grid-template-columns: repeat(3, 1fr); }",
      "#play_0 ul li { height: unset !important; }"
    ]
  },
  {
    "id": "proko",
    "matches": [
      "www.proko.com"
    ],
    "additionalExcludeSelectors": [
      ".proko-preview-statistic-wrap",
      ".lesson-instructors-wrap",
      ".proko-comments-item-title",
      ".proko-comments-item-vote-wrap",
      ".course-card__details .border-outline075",
      ".category-subscribe"
    ],
    "additionalLikePreSelectors": [
      "[prokoexpansiontextblock]"
    ],
    "isTransformPreTagNewLine": true,
    "additionalInjectedCss": [
      ".lesson-video-banner-skip,.lesson-title,.lesson-content,.course-card__details {height:unset!important;overflow:scroll;}",
      "[class*='clamp'],.course-card__description{-webkit-line-clamp:unset!important;overflow:unset;}",
      "proko-button{z-index:1;}",
      ".truncate {white-space:unset;}"
    ]
  },
  {
    "id": "vodtw",
    "matches": [
      "www.vodtw.com/book/*"
    ],
    "additionalInjectedCss": [
      "dl { display: flex; flex-wrap: wrap; }",
      "dl dd { white-space: normal !important; overflow: visible !important; }",
      "#info p { height: unset !important; }"
    ],
    "atomicBlockSelectors": [
      "dl dd a"
    ]
  },
  {
    "id": "jwxs",
    "matches": [
      "www.jwxs.org/book/*"
    ],
    "additionalInjectedCss": [
      "#list dd { height: 5rem !important; line-height: unset !important; }",
      ".readbtn .chapterlist { margin: unset !important; }"
    ]
  },
  {
    "id": "ceros",
    "matches": [
      "view.ceros.com"
    ],
    "additionalInjectedCss": [
      ".page-object.group > .page-object.text > p { height: 100% !important; overflow: auto !important; }"
    ]
  },
  {
    "id": "readthedocs",
    "matches": [
      "*.readthedocs.*"
    ],
    "allowNotranslate": true
  },
  {
    "id": "surveymyopinion.researchnow",
    "matches": [
      "surveymyopinion.researchnow.com"
    ],
    "globalAttributes": {
      "option": {
        "label": ""
      }
    }
  },
  {
    "id": "xfiction.org",
    "matches": [
      "*.xfiction.org"
    ],
    "additionalMainFrameSelector": [
      "tw-story"
    ]
  },
  {
    "id": "new.rayyan.ai",
    "matches": [
      "new.rayyan.ai"
    ],
    "allowNotranslate": true
  },
  {
    "id": "aliexpress",
    "matches": [
      "*.aliexpress.*"
    ],
    "additionalInjectedCss": [
      "[class*='multi--title'],.G7dOC {-webkit-line-clamp:unset;}"
    ],
    "additionalExcludeSelectors": [
      "[class*='multi--price']"
    ],
    "allowNotranslate": true
  },
  {
    "id": "journals.aps",
    "matches": [
      "journals.aps.*"
    ],
    "enableRichTranslate": false,
    "additionalExtraInlineSelectors": [
      "[class*='article'] button"
    ],
    "additionalStayOriginalSelectors": [
      "button"
    ]
  },
  {
    "id": "mobalytics",
    "matches": [
      "mobalytics.gg"
    ],
    "additionalExtraInlineSelectors": [
      "p.xlpi6m9.x5qbwci.xw7yly9 span span"
    ],
    "additionalLikePreSelectors": [
      ".x1n2onr6.xb3r6kr.x5yr21d .x5yr21d"
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true
  },
  {
    "id": "JeffyReader",
    "selectorMatches": [
      "br-span"
    ],
    "additionalAtomicBlockSelectors": [
      "br-span"
    ]
  },
  {
    "id": "batchUnlimitHeight",
    "matches": [
      "https://www.inven.co.kr/*",
      "*.grandefratello.mediaset.*"
    ],
    "additionalInjectedCss": [
      "li {height:unset!important;}",
      ".big_box,article .text,article .title {height:unset!important;}"
    ]
  },
  {
    "id": "codeium",
    "matches": [
      "codeium.com"
    ],
    "additionalExcludeSelectors": [
      "nav a[class*=C]"
    ]
  },
  {
    "id": "book-douban",
    "matches": [
      "book.douban.com"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalExcludeSelectors": [
      "a.author-name",
      "p.user > a",
      "div#collector > div > div[style^='padding-left'] > a",
      "div#info a"
    ]
  },
  {
    "id": "taobao",
    "matches": [
      "*.taobao.com"
    ],
    "additionalExcludeSelectors": [
      ".text-price",
      ".ww_conversation_list",
      ".good-entershop",
      ".site-nav-bd-l"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "graphcore",
    "matches": [
      "www.graphcore.ai"
    ],
    "additionalExcludeSelectors": [
      ".morph"
    ]
  },
  {
    "id": "next_westlaw",
    "matches": [
      "*.next.westlaw.com"
    ],
    "additionalStayOriginalSelectors": [
      ".docLinkWrapper"
    ]
  },
  {
    "id": "digitaltrends",
    "matches": [
      "www.digitaltrends.com"
    ],
    "additionalExtraBlockSelectors": [
      ".b-mem-post__title"
    ],
    "additionalInjectedCss": [
      ".b-mem__inner .b-mem-post:first-child h3{-webkit-line-clamp: 2;}",
      ".b-mem__inner .b-mem-post:first-child .b-mem-post__excerpt{display:inline;}"
    ]
  },
  {
    "id": "jscires",
    "matches": [
      "jscires.org"
    ],
    "additionalExtraBlockSelectors": [
      ".jatsauthtab_title"
    ],
    "additionalExcludeSelectors": [
      ".jatsa_contrib_info"
    ]
  },
  {
    "id": "vaseven",
    "matches": [
      "www.vaseven.com"
    ],
    "additionalExcludeSelectors": [
      ".et_pb_main_blurb_image"
    ]
  },
  {
    "id": "alphaxiv",
    "matches": [
      "www.alphaxiv.org"
    ],
    "additionalLikePreSelectors": [
      "[data-sentry-component=Response]",
      "[data-sentry-component=HTMLRenderer]"
    ],
    "additionalInjectedCss": [
      "[class*=line-clamp] {-webkit-line-clamp:unset;}"
    ],
    "isTransformPreTagNewLine": true,
    "forceFormatPre": true
  },
  {
    "id": "nexusmods",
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
    "id": "sp.nexusmods",
    "selectorMatches": [
      ".next-container section [data-lexical-editor]"
    ],
    "additionalLikePreSelectors": [
      ".next-container section"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp'] {-webkit-line-clamp:unset!important;}"
    ],
    "forceFormatPre": true,
    "isTransformPreTagNewLine": true
  },
  {
    "id": "ollama",
    "matches": [
      "ollama.com"
    ],
    "additionalExcludeSelectors": [
      "#file-explorer",
      "span[x-test-search-response-title]",
      "a[x-test-model-name]",
      "span[x-test-size]",
      "span[x-test-capability]"
    ]
  },
  {
    "id": "ya.ru",
    "matches": [
      "ya.ru"
    ],
    "immediatelyInjectedCss": [
      ".MMImage-Origin {display:none;}",
      ".MMImageContainer,.MMImageContainer > img {pointer-events:unset!important;}"
    ]
  },
  {
    "id": "swaycloud",
    "matches": [
      "sway.cloud.microsoft"
    ],
    "additionalInjectedCss": [
      ".text_wrapper ul li {max-height:unset!important;}",
      ".container {overflow:scroll;}"
    ]
  },
  {
    "id": "teacherspayteachers",
    "matches": [
      "www.teacherspayteachers.com/browse/*"
    ],
    "additionalInjectedCss": [
      ".ProductRowCard-module__cardTitleLink--YPqiC { display:unset !important; }"
    ]
  },
  {
    "id": "claudeartifacts",
    "matches": [
      "claudeartifacts.com"
    ],
    "excludeSelectors": [
      "h1"
    ],
    "additionalExcludeSelectors": [
      "h3 + span.rounded-full",
      "[class='p-6 pt-0 flex justify-between items-center']",
      "[class='text-xs text-gray-500']"
    ],
    "globalStyles": {
      ".line-clamp-3": "-webkit-line-clamp: unset"
    }
  },
  {
    "id": "1password",
    "matches": [
      "*.1password.com"
    ],
    "additionalExcludeSelectors": [
      ".secret-key"
    ]
  },
  {
    "id": "descript",
    "matches": [
      "www.descript.com"
    ],
    "additionalExcludeSelectors": [
      "h1.home-hero"
    ],
    "additionalInjectedCss": [
      ".bf-translate-wrapper, .bf-translate-wrapper *{color:unset!important;}"
    ]
  },
  {
    "id": "law.mit.edu",
    "matches": [
      "law.mit.edu"
    ],
    "additionalInjectedCss": [
      "@media screen and (min-width: 768px) { .pub-header-theme-light {top:-80% !important;} }"
    ],
    "allowNotranslate": true
  },
  {
    "id": "nextjs",
    "matches": [
      "nextjs.org"
    ],
    "additionalInjectedCss": [
      "[data-bf-state=dual] .styled-scrollbar ul li ul li ul li ul li a {white-space:nowrap!important;}",
      "[data-bf-state=dual] .styled-scrollbar ul li font.bf-translate-wrapper {text-align: right;width: 100%;}"
    ]
  },
  {
    "id": "noon",
    "matches": [
      "www.noon.com"
    ],
    "additionalInjectedCss": [
      "[class*='ProductDetailsSection'] {-webkit-line-clamp:unset!important;}",
      "[class*='title'] {-webkit-line-clamp:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "[class*='priceContainer']",
      "[class*='ProductImageFooter']",
      "[class*='Nudges_nudges']"
    ]
  },
  {
    "id": "klibs",
    "matches": [
      "klibs.io"
    ],
    "additionalInjectedCss": [
      "[class*='styles_card'] {height:unset!important; -webkit-line-clamp:unset!important; max-height:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      "[class*='styles_footerWrapper']",
      "[class*='styles_searchFilterContainerWrapper']",
      "[class*='styles_headingWrapper']",
      "[class*='styles_navigation']",
      "[class*='styles_rightSideColumnWrapper']",
      ".breadcrumb"
    ]
  },
  {
    "id": "androidpolice",
    "matches": [
      "www.androidpolice.com"
    ],
    "additionalExcludeSelectors": [
      ".author",
      ".w-total-info",
      ".images-header-menu-list",
      ".w-display-card-details",
      ".w-display-card-extra"
    ],
    "additionalInjectedCss": [
      ".display-card-title,.display-card-title * {height:unset!important;-webkit-line-clamp:unset!important;}"
    ]
  },
  {
    "id": "turboscribe",
    "matches": [
      "turboscribe.ai"
    ],
    "allowNotranslate": true
  },
  {
    "id": "doc2x",
    "matches": [
      "doc2x.com",
      "doc2x.noedgeai.com"
    ],
    "additionalExcludeSelectors": [
      "#md-scroll-top-dom"
    ]
  },
  {
    "id": "mathsisfun",
    "matches": [
      "www.mathsisfun.com"
    ],
    "additionalStayOriginalSelectors": [
      ".center.large"
    ]
  },
  {
    "id": "trade",
    "matches": [
      "axiom.trade"
    ],
    "additionalExtraInlineSelectors": [
      "[class^=tweet-body_root]"
    ],
    "additionalAtomicBlockSelectors": [
      "[class^=tweet-body_root] *"
    ]
  },
  {
    "id": "pytorch",
    "matches": [
      "pytorch.org"
    ],
    "additionalExcludeSelectors": [
      ".hello-bar",
      "[data-cta='join']",
      ".with-down-arrow"
    ]
  },
  {
    "id": "1688",
    "matches": [
      "www.1688.com"
    ],
    "additionalInjectedCss": [
      "[class^='defaultSubNav'],[class^='loginButton'] {height:unset!important;}",
      "[data-tracker='category'] > font {white-space:nowrap!important;}"
    ]
  },
  {
    "id": "seller-tiktok",
    "matches": [
      "seller.tiktok.com",
      "seller-my.tiktok.com",
      "affiliate.tiktok*.com",
      "seller.*.tiktokglobalshop.com",
      "seller.tiktokshopglobalselling.com"
    ],
    "allowNotranslate": true,
    "additionalExcludeSelectors": [
      ".chatd-message-userName"
    ],
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalInjectedCss": [
      "[data-tid=m4b_overflow_text_multiply] {height:unset!important;-webkit-line-clamp:unset!important;}",
      "[class^=replyText],[class^=productItemInfo],[class^=reviewText] {height:unset!important;-webkit-line-clamp:unset!important;}"
    ]
  },
  {
    "id": "ccfddl",
    "matches": [
      "ccfddl.com"
    ],
    "additionalExcludeSelectors": [
      "div.conf-timer > span[style^='color: black']"
    ]
  },
  {
    "id": "pinboard",
    "matches": [
      "pinboard.in"
    ],
    "additionalInjectedCss": [
      "div.blurb_box,div.homepage_quad,div.signup_button {height: unset !important;}",
      "h1.magazine_title {line-height: 1.2 !important;}"
    ]
  },
  {
    "id": "flutterDev",
    "matches": [
      "docs.flutter.dev",
      "docs.flutter.cn"
    ],
    "additionalExcludeSelectors": [
      "span.expander.material-symbols",
      "span.material-symbols"
    ]
  },
  {
    "id": "dtmstation",
    "matches": [
      "www.dtmstation.com"
    ],
    "additionalInjectedCss": [
      ".entry-card-title,.entry-card-snippet { -webkit-line-clamp: unset!important; max-height: unset!important;}"
    ],
    "additionalExtraBlockSelectors": [
      ".entry-card-title,.entry-card-snippet"
    ]
  },
  {
    "id": "disableAutoHeight",
    "matches": [
      "app.intercom.com"
    ],
    "mixedMode": {
      "enable": false
    }
  },
  {
    "id": "ru-sites",
    "matches": [
      "www.wildberries.ru",
      "www.ozon.ru"
    ],
    "additionalInjectedCss": [
      ".product-page,.comment-card,.comment-card__message {block-size:unset!important;}",
      "[class^=supplierName],[class^=supplierName] * {white-space:unset;}",
      "[class*=categoryLinkNav] {width:min-content;}",
      ".bq03_5_3-a6,.bq03_5_3-a5,.a2p5_6_9-a0 {-webkit-line-clamp:unset!important;height:unset!important;}"
    ],
    "additionalExcludeSelectors": [
      ".product-card__tip--sale",
      "[data-widget='webStickyProducts']",
      ".price,[class^=priceWrap]",
      ".j-big-media-placements-block",
      "[class^='priceBlock'],[class^='product-card__rating'],[class^=productLinePrice],[class^=sizesList]",
      ".c35_3_16-a0,.pdp_jb1,.b5_6_3-a3,.tsHeadline600Large,.tsHeadline500Medium"
    ]
  },
  {
    "id": "wistia-hook",
    "matches": [
      "agencysupremacy.io",
      "dynamous.ai",
      "dynamous.wistia.com",
      "academy.klaviyo.com"
    ],
    "additionalExcludeSelectors": [
      "div[data-handle='captions']"
    ],
    "additionalMutationExcludeSelectors": [
      "div[data-handle='captions'] *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "graphpad",
    "matches": [
      "www.graphpad.com"
    ],
    "additionalExcludeSelectors": [
      "div[data-handle='captions']",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "div[data-handle='captions'] *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "wistia",
    "matches": [
      "ahrefs.com",
      "*.wistia.net",
      "*.thinkific.com",
      "courses.kevinpowell.co",
      "learn.ni.com",
      "cgcookie.com",
      "academy.yoast.com",
      "courses.mavenanalytics.io",
      "apclassroom.collegeboard.org",
      "learn.getdbt.com"
    ],
    "selectorMatches": [
      ".wistia_embed"
    ],
    "additionalExcludeSelectors": [
      "div[data-handle='captions']",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      "div[data-handle='captions'] *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "barotem",
    "matches": [
      "www.barotem.com"
    ],
    "additionalInjectedCss": [
      ".product_name {-webkit-line-clamp: unset!important;}",
      ".lists_goods_content > div {height: unset!important; min-height: 76px}",
      ".bf-translate-inner {font-family: sans-serif !important;}"
    ]
  },
  {
    "id": "msn",
    "matches": [
      "www.msn.com"
    ],
    "additionalInjectedCss": [
      ".root {overflow-y: scroll!important;}",
      ".heading {-webkit-line-clamp: unset!important;}",
      ".content .text {overflow-y: scroll !important;}"
    ],
    "additionalExcludeSelectors": [
      ".attribution",
      ".super-nav-container",
      "#follow-button",
      ".media-info-container",
      ".ad-label",
      ".provider-name",
      ".weather-container",
      ".money-info-content",
      "casual-games-card",
      ".match-data",
      ".me-stripe-container"
    ]
  },
  {
    "id": "edclub.com",
    "matches": [
      "www.edclub.com"
    ],
    "additionalExcludeSelectors": [
      ".vjs-text-track-display"
    ],
    "additionalMutationExcludeSelectors": [
      ".vjs-text-track-display *"
    ]
  },
  {
    "id": "mediaspace",
    "matches": [
      "mediaspace.illinois.edu"
    ],
    "additionalExcludeSelectors": [
      ".playkit-overlay-action "
    ],
    "additionalMutationExcludeSelectors": [
      ".playkit-overlay-action  *"
    ]
  },
  {
    "id": "nbcnews",
    "matches": [
      "www.nbcnews.com"
    ],
    "additionalExcludeSelectors": [
      ".jw-wrapper.jw-reset"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-wrapper.jw-reset *"
    ]
  },
  {
    "id": "skool",
    "matches": [
      "www.skool.com"
    ],
    "additionalExcludeSelectors": [
      "[class^=styled__ShowMore]",
      "[class^=styled__UserNameText]",
      "[class^=styled__GroupNameWrapper]",
      "[class^=styled__ButtonWrapper]",
      "[class^=styled__LeaderboardsPreviewTitle]",
      "[class^=styled__ExpandRepliesWrapper]",
      "[class^=styled__GroupFeedLinkLabel]",
      "[class^=styled__HeaderLinks]",
      "[class^=styled__RecentActivityLabel]",
      "[class^=styled__PostedDate]",
      "[class^=styled__MemberInfo]",
      "[class^=styled__UserRoleTag]",
      "[class^=styled__DateAndLabelWrapper]",
      "[class^=styled__PinnedOverlay]",
      "[class^=styled__CommentsCount]",
      "[class^=styled__LastMessageTime]",
      "[class^=styled__LikeLabel]",
      "[class^=styled__TypographyWrapper]",
      "[class^=styled__MemberPercentage]",
      "[class^=styled__LevelBlockTitle]"
    ],
    "allowNotranslate": true,
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalInjectedCss": [
      ".erGJuk {max-height:unset!important;}"
    ]
  },
  {
    "id": "futuretools",
    "matches": [
      "www.futuretools.io"
    ],
    "globalStyles": {
      ".collection-item-6": "height: unset !important;"
    }
  },
  {
    "id": "ficbook.net",
    "matches": [
      "ficbook.net"
    ],
    "isTransformPreTagNewLine": true,
    "additionalLikePreSelectors": [
      "#content"
    ]
  },
  {
    "id": "xiaosaas",
    "matches": [
      "*.xiaosaas.com"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ],
    "additionalExcludeSelectors": [
      "p.marginRight10",
      "p.marginLeft10"
    ]
  },
  {
    "id": "migflash",
    "matches": [
      "migflash.com"
    ],
    "removeExcludeSelectors": [
      "h1 br"
    ]
  },
  {
    "id": "jfrog",
    "matches": [
      "jfrog.com"
    ],
    "additionalStayOriginalSelectors": [
      ".readercontent-topic-codeblockcontainer"
    ]
  },
  {
    "id": "freecodecamp",
    "matches": [
      "www.freecodecamp.org"
    ],
    "additionalExcludeSelectors": [
      ".monaco-mouse-cursor-text",
      ".challenge-preview"
    ],
    "allowNotranslate": true,
    "removeExcludeSelectors": [
      "[role=code]"
    ]
  },
  {
    "id": "solidity-by-example",
    "matches": [
      "solidity-by-example.org"
    ],
    "removeStayOriginalSelectors": [
      ".code"
    ]
  },
  {
    "id": "kemono.cr",
    "matches": [
      "kemono.cr"
    ],
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "gta5-mods",
    "matches": [
      "www.gta5-mods.com"
    ],
    "additionalExcludeSelectors": [
      "#main-nav"
    ]
  },
  {
    "id": "cooperativa",
    "matches": [
      "cooperativa.cl"
    ],
    "additionalInjectedCss": [
      "font.notranslate {display:unset!important}"
    ]
  },
  {
    "id": "spicychat.ai",
    "matches": [
      "spicychat.ai"
    ],
    "isTranslateTitle": false
  },
  {
    "id": "sdk-cooperate",
    "matches": [
      "pandaily.com"
    ],
    "additionalExtraInlineSelectors": [
      "h3"
    ],
    "additionalExcludeSelectors": [
      "[data-discover]",
      "header"
    ]
  },
  {
    "id": "read.amazon",
    "matches": [
      "read.amazon.com",
      "read.amazon.co.jp"
    ],
    "additionalExtraInlineSelectors": [
      "span.kg-a11y-rel[role=text]"
    ],
    "additionalAtomicBlockSelectors": [
      "span.kg-a11y-rel[role=text]"
    ],
    "enableRichTranslate": false,
    "additionalInjectedCss": [
      "font { color:#333!important; white-space: pre-wrap;}",
      "p > font { position:absolute;left:0;right:0; }",
      ".kg-a11y-rel { background:white!important; }"
    ]
  },
  {
    "id": "mckinsey",
    "matches": [
      "www.mckinsey.com"
    ],
    "additionalLikePreSelectors": [
      "#interactive-bespoke-tech-trends-2025"
    ],
    "forceFormatPre": true,
    "isTransformPreTagNewLine": true
  },
  {
    "id": "dcinside",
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
  },
  {
    "id": "f95zone",
    "matches": [
      "f95zone.to"
    ],
    "additionalExcludeSelectors": [
      ".pageNavWrapper",
      ".message-userExtras",
      ".message-name"
    ]
  },
  {
    "id": "tanstack",
    "matches": [
      "tanstack.com"
    ],
    "additionalMutationExcludeSelectors": [
      "[data-button-portal].absolute",
      "[data-button-portal].absolute *"
    ]
  },
  {
    "id": "marquee-gs",
    "matches": [
      "marquee.gs.com"
    ],
    "additionalExcludeSelectors": [
      "[class*='article-header-sub-header']",
      "[role=img]"
    ]
  },
  {
    "id": "toneking",
    "matches": [
      "www.toneking.com"
    ],
    "additionalInjectedCss": [
      "ul li {text-wrap:unset!important;}"
    ]
  },
  {
    "id": "folo",
    "matches": [
      "app.folo.is"
    ],
    "additionalExcludeSelectors": [
      "[role=button]"
    ]
  },
  {
    "id": "fontFmaily",
    "matches": [
      "skyvipservices.com",
      "book.novelpia.com"
    ],
    "additionalInjectedCss": [
      "font {display:block !important;}",
      "#book-box font {font-family:unset!important;}"
    ]
  },
  {
    "id": "arena",
    "matches": [
      "lmarena.ai"
    ],
    "additionalExcludeSelectors": [
      "table"
    ]
  },
  {
    "id": "murlok",
    "matches": [
      "murlok.io"
    ],
    "additionalInjectedCss": [
      ".vi-media-object {display:flex;}"
    ]
  },
  {
    "id": "remove_em",
    "matches": [
      "git-scm.com",
      "models.com"
    ],
    "additionalStayOriginalSelectors": [
      "em"
    ]
  },
  {
    "id": "vercel",
    "matches": [
      "vercel.com"
    ],
    "additionalExcludeSelectors": [
      "[class^=fade-in-words]"
    ]
  },
  {
    "id": "moltbook",
    "matches": [
      "www.moltbook.com"
    ],
    "additionalExcludeSelectors": [
      "[class='flex items-center gap-1 sm:gap-2 text-[10px] sm:text-xs text-[#7c7c7c] mb-1.5 sm:mb-2 flex-wrap']",
      "[class='flex items-center gap-2 sm:gap-4 text-[10px] sm:text-xs text-[#7c7c7c]']",
      "[class='flex items-center gap-2 p-2 rounded-lg transition-all duration-200 group animate-fadeIn bg-gradient-to-r from-[#ffd700]/10 to-transparent hover:from-[#ffd700]/20']",
      "[class='flex flex-col items-center gap-0.5 sm:gap-1 text-center min-w-[32px] sm:min-w-[40px]']",
      "[class='bg-white border border-[#e0e0e0] rounded-lg overflow-hidden'] .p-2",
      "[class='text-xs text-[#818384] mb-2']",
      "[class='w-12 bg-[#161617] rounded-l-lg flex flex-col items-center py-3 text-sm']",
      "[class='bg-[#1a1a1b] px-4 py-3 flex items-center justify-between sticky top-[52px] z-40 rounded-t-lg border border-[#333] shadow-md']",
      "[class='flex items-center gap-3 text-xs text-[#818384]']",
      "a[class='text-[#d7dadc] font-medium hover:underline']"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp']{-webkit-line-clamp:unset !important;}"
    ]
  },
  {
    "id": "textSites",
    "matches": [
      "www.jjwxc.net"
    ],
    "mutationExcludeSelectors": [
      "#note_danmu_wrapper,#note_danmu_wrapper *"
    ]
  },
  {
    "id": "dramawave-chartdrama",
    "matches": [
      "dramawave.chartdrama.com"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "common-text-track",
    "matches": [
      "www.typing.com",
      "*.video-stream-hosting.de",
      "*.thieme.de",
      "videos.sproutvideo.com",
      "www.ixl.com",
      "play.gumlet.io"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1,
    "allowNotranslate": true
  },
  {
    "id": "common-vtt-jw",
    "matches": [
      "*.rottentomatoes.com",
      "megaplay.buzz",
      "www.brighttalk.com"
    ],
    "additionalExcludeSelectors": [
      ".jw-wrapper"
    ],
    "additionalMutationExcludeSelectors": [
      ".jw-wrapper *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "av-tib-eu",
    "matches": [
      "av.tib.eu"
    ],
    "additionalExcludeSelectors": [
      ".video-js",
      "#immersive-translate-caption-window"
    ],
    "additionalMutationExcludeSelectors": [
      ".video-js *",
      "#immersive-translate-caption-window *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "kaltura",
    "matches": [
      "kaf.keats.kcl.ac.uk"
    ],
    "additionalExcludeSelectors": [
      ".playkit-subtitles, .playkit-subtitles *"
    ],
    "additionalMutationExcludeSelectors": [
      ".playkit-subtitles, .playkit-subtitles *"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "common-ebutt",
    "matches": [
      "www.tagesschau.de"
    ],
    "mainFrameMinTextCount": 0,
    "mainFrameMinWordCount": 0,
    "domCheckTimeout": 1
  },
  {
    "id": "mixed-mode-translation-only",
    "matches": [
      "www.cortellis.com"
    ],
    "mixedMode": {
      "translationOnlySelectors": [
        ".tab-nav__link--title"
      ]
    }
  },
  {
    "id": "autoHeight",
    "matches": [
      "*.sooplive.*",
      "zen-browser.app",
      "message.alibaba.com",
      "erp.91miaoshou.com",
      "jddonline.com",
      "cis.vemic.com",
      "scripod.com",
      "drjoedispenza.com",
      "www.x-mol.com",
      "webvpn.bnu.*",
      "www.connectedpapers.com",
      "isappscience.org",
      "www.dtmstation.com",
      "kalshi.com",
      "engoo.com",
      "puchipurabu.com",
      "www.wildberries.ru",
      "m.163.com",
      "discord.com/discovery*",
      "zhenghedata.com",
      "yoeshop.ssweet.*",
      "sinocism.com",
      "*.z-lib.*",
      "duckduckgo.com",
      "www.postype.com",
      "rebang.today",
      "appsumo.com",
      "*.xiapibuy.*",
      "www.modelhub.com",
      "www.xvideos.com",
      "www.tripadvisor.com",
      "www.afreecatv.com",
      "getpocket.com",
      "https://you.com/search",
      "*.fiverr.com",
      "https://feeder.co/*",
      "time.com",
      "www.cnet.com",
      "www.nikkei.com",
      "dolmods.net",
      "detail.1688.com",
      "herdr.dev",
      "sysu.bohrium.com",
      "impeccable.style"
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
    ],
    "allowNotranslate": true
  },
  {
    "id": "other-chatapps",
    "matches": [
      "app.salesmartly.com"
    ],
    "additionalSelectors": [
      ".chat__inbox_item_text_ordinary",
      ".ivu-tooltip [title]",
      ".text-message__text"
    ],
    "additionalInjectedCss": [
      "._ss_2FLBr4_u {height:unset!important;}"
    ]
  },
  {
    "id": "luogu",
    "matches": [
      "www.luogu.com.cn"
    ],
    "additionalExcludeSelectors": [
      ".problem-block-actions"
    ]
  },
  {
    "id": "atcoder",
    "matches": [
      "atcoder.jp"
    ],
    "additionalExcludeSelectors": [
      ".navbar-right > li > a:has(.glyphicon-cog)"
    ],
    "additionalStayOriginalSelectors": [
      "#task-statement var"
    ]
  },
  {
    "id": "qt-docs",
    "matches": [
      "doc.qt.io"
    ],
    "additionalStayOriginalSelectors": [
      "article p i[translate=no]"
    ]
  },
  {
    "id": "dynamic-repets",
    "matches": [
      "khovar.tj"
    ],
    "additionalExcludeSelectors": [
      ".slide_container [style*='position: absolute']"
    ]
  },
  {
    "id": "windhawk-2",
    "matches": [
      "windhawk.net"
    ],
    "mutationExcludeContainsSelectors": [
      "[data-testid=\"mod-card-title\"] > .ant-typography > span:empty"
    ]
  },
  {
    "id": "floatSites",
    "matches": [
      "docs.stripe.com"
    ],
    "additionalInjectedCss": [
      ".bf-translate-block-wrapper {display: inline !important;}"
    ]
  },
  {
    "id": "preSiteColumn",
    "matches": [
      "man7.org"
    ],
    "isTransformPreTagNewLine": true,
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "formatPreSites",
    "matches": [
      "macro.com",
      "silverbullet.md",
      "m.munpia.com",
      "followin.io",
      "jobs.gem.com"
    ],
    "additionalLikePreSelectors": [
      "[data-block-type=md] [style^=scrollbar-gutter]",
      "#sb-main",
      ".content article",
      "#article-content .whitespace-pre-wrap",
      "[class^='jobPostingContent-'] [class^='typography-']"
    ],
    "forceFormatPre": true,
    "isTransformPreTagNewLine": true,
    "allowNotranslate": true
  },
  {
    "id": "txt",
    "matches": [
      "*://*/*.txt",
      "file://*/*.txt"
    ],
    "selectorMatches": [
      "body > pre",
      ".transcripts > pre"
    ],
    "additionalMutationExcludeSelectors": [
      "body"
    ],
    "additionalExcludeSelectors": [
      ".api-code",
      "pre.highlight.def"
    ],
    "isTransformPreTagNewLine": true,
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "overflow-sites",
    "matches": [
      "www.highfrequencyelectronics.com",
      "www.uzh.ch",
      "www-mail.icloud-sandbox.com",
      "*.cpaaustralia.com.*",
      "www.8du8.net/*",
      "ieltscat.xdf.*",
      "moddota.com",
      "www.nogizaka46.com"
    ],
    "additionalInjectedCss": [
      "#main-content {overflow:unset;}",
      ".TextImage--inner {overflow:auto !important;}",
      "body{overflow-y:scroll!important;}",
      "li.expanded > div{ overflow:scroll; }",
      ".book_list ul li { height: unset !important; overflow: visible !important; }",
      "#tabs-content-wrap {overflow:scroll;}",
      ".ReactVirtualized__Grid__innerScrollContainer {overflow:scroll!important;}",
      ".b--wrap {overflow:scroll!important;}"
    ]
  },
  {
    "id": "mailSites",
    "matches": [
      "mail.126.com"
    ],
    "additionalInjectedCss": [
      ".mail-list-frome {display:none;}"
    ],
    "additionalExcludeSelectors": [
      ".mail-list-time",
      ".mail-list-frome"
    ]
  },
  {
    "id": "preSites",
    "matches": [
      "mail.163.com",
      "mail.jabber.org",
      "mailarchive.ietf.org",
      "antirez.com",
      "patchwork.kernel.org",
      "lists.apache.org",
      "manned.org",
      "bugs.webkit.org",
      "bugzilla.mozilla.org",
      "scriptbin.works",
      "bugs.gentoo.org",
      "lwn.net/Articles/*",
      "docs.haproxy.org",
      "*.freebsd.org",
      "www.oreilly.com/openbook/opensources/book/*",
      "gamefaqs.gamespot.com",
      "bugs.java.com/bugdatabase/view_bug.do",
      "rachelsenglish.com",
      "privatter.net",
      "www.asuswrt-merlin.net",
      "tic80.com",
      "www.impo.*",
      "sotf-mods.com",
      "www.bls.gov",
      "www.sreality.cz",
      "alar.95chat.cloud",
      "novel.prcm.jp",
      "im.jinritemai.com",
      "lftp.yar.ru",
      "*.mercadolibre.com",
      "corpus-texmex.irisa.*",
      "www.imageen.com",
      "seller-id.tokopedia.com",
      "tortoisegit.org",
      "man.uex.se",
      "www.dove.com",
      "phrack.org",
      "m.munpia.com",
      "archive.cardbox.moe",
      "https://mods.factorio.com/mod/*/changelog"
    ],
    "selectorMatches": [
      "pre.changelog"
    ],
    "isTransformPreTagNewLine": true,
    "removeExcludeTags": [
      "PRE"
    ]
  },
  {
    "id": "preCodeSites",
    "matches": [
      "taylor.town",
      "www.flatpanelshd.com",
      "www.rarlab.com",
      "bugs.mysql.com",
      "crushon.ai"
    ],
    "isTransformPreTagNewLine": true,
    "removeExcludeTags": [
      "PRE"
    ],
    "additionalLikePreSelectors": [
      "CODE"
    ],
    "removeStayOriginalTags": [
      "CODE"
    ]
  },
  {
    "id": "otherMathSites",
    "selectorMatches": [
      "math",
      "mjx-container",
      "[class*='MathJax']",
      "[class*='math-']"
    ],
    "enableRichTranslate": false,
    "additionalExcludeSelectors": [
      ".dcg-mathitem"
    ],
    "allowNotranslate": true
  },
  {
    "id": "deepFrameTranslate",
    "matches": [
      "anarchothaumaturgist.itch.io",
      "darkpetal16.itch.io",
      "registry.khronos.org",
      "achieve.macmillanlearning.com",
      "mail.shanghai.*",
      "help.autodesk.com",
      "*.vitalsource.com",
      "*.sumtotal.host",
      "academy.notion.com",
      "www.unigui.com"
    ],
    "enableDeepFrameTranslatePage": true
  },
  {
    "id": "fix-header",
    "matches": [
      "societyforpsychotherapy.org",
      "cbtm.manifestlao.com",
      "notefolio.net",
      "finance.sina.*",
      "andymatuschak.org"
    ],
    "selectorMatches": [
      "article header",
      "header h1",
      "header h2",
      "header h3",
      "header p",
      "header nav"
    ],
    "additionalInjectedCss": [
      "[class*='line-clamp-'] {-webkit-line-clamp: unset!important; max-height: unset!important;}",
      ".top-bar {overflow:hidden;}",
      ".PageContainer * {height:unset!important;}"
    ],
    "allowNotranslate": true,
    "additionalExcludeSelectors": [
      ".site-header",
      ".main-navbar"
    ],
    "additionalExtraBlockSelectors": [
      ".btn"
    ]
  },
  {
    "id": "NoTranslate",
    "matches": [
      "prepful.ai",
      "playit.gg",
      "*.tiktok.com",
      "altis.world",
      "*.newthingsunderthesun.com",
      "*.gumroad.com",
      "edstem.org",
      "actions.tldrnewsletter.com",
      "community.linkingyourthinking.com",
      "winaero.com",
      "community.afforai.com",
      "www.perplexity.ai",
      "hdsr.mitpress.mit.edu",
      "rent.men",
      "*.rwth-aachen.*",
      "www.backcountry.com",
      "intranet.alxswe.com",
      "www.steepandcheap.com",
      "whoer.is",
      "community.seniorswc.com",
      "www.skool.com",
      "sfget.jp",
      "talentcentral.eu.shl.com",
      "www.crd.york.ac.*",
      "www.campo.fau.de",
      "s.hoothin.com",
      "feedback.featurebase.app",
      "typefully.com",
      "*.affine.*",
      "*.shopify.com",
      "*.marscode.com",
      "nexus.evenant.com",
      "portal.achieve3000.net",
      "triumph-cubic.com",
      "ieeeforms.wufoo.com",
      "www.midjourney.com",
      "fifakitcreator.com",
      "app.voxy.com",
      "www.zome.*",
      "electrical-engineering-portal.com",
      "www.surveymonkey.com",
      "www.rawpixel.com",
      "mail.cstnet.cn",
      "mail.nudt.edu.cn",
      "lkml.org",
      "mail.qq.com",
      "kalimat.anghami.com",
      "changewindows.org",
      "scispace.com",
      "ww2.mathworks.cn",
      "paragon-eu.amazon.com",
      "academy.openai.com",
      "www.cambodia.drivexam.com"
    ],
    "excludeMatches": [
      "eproofing.springer.com/*/journals/*"
    ],
    "selectorMatches": [
      "html[translate=no]",
      "body[translate=no]",
      "body[class=notranslate]",
      "body[class^='notranslate']",
      "#app[translate=no]",
      "#root[translate=no]",
      "#editor-core-root [translate=no]",
      ".notranslate.chrome",
      ".main-content [translate=no]",
      "body.notranslate.rtb-desktop",
      ".survey-body .notranslate",
      ".ProseMirror[translate=no]",
      "#mainWrapper[translate=no]",
      "body.notranslate"
    ],
    "allowNotranslate": true,
    "removeExcludeTags": [
      "PRE"
    ],
    "isTransformPreTagNewLine": true
  },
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
    "id": "ported-anthropic-docs",
    "category": "developer",
    "matches": [
      "*://docs.anthropic.com/*"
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
    "id": "ported-douban",
    "category": "social",
    "matches": [
      "*://www.douban.com/*",
      "*://*.douban.com/*"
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
    "id": "ported-techcrunch",
    "category": "news",
    "matches": [
      "*://techcrunch.com/*"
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
    "id": "ported-springer",
    "category": "academic",
    "matches": [
      "*://link.springer.com/*",
      "*://*.springer.com/*"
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
    "id": "ported-wiley",
    "category": "academic",
    "matches": [
      "*://onlinelibrary.wiley.com/*"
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
    "id": "ported-epic-games",
    "category": "commerce",
    "matches": [
      "*://store.epicgames.com/*",
      "*://www.epicgames.com/*"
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
    "id": "ported-phind",
    "category": "ai-productivity",
    "matches": [
      "*://www.phind.com/*",
      "*://phind.com/*"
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
    "id": "englio",
    "matches": [
      "https://englio.ai/article/*"
    ],
    "mainFrameSelector": "article, main, p[data-article-start]"
  },
  {
    "id": "sellercentral-amazon-message",
    "matches": [
      "https://sellercentral.amazon.*/messaging/inbox*"
    ],
    "mainFrameSelector": "#case-messages"
  },
  {
    "id": "linkedin-learning",
    "matches": [
      "www.linkedin.com/learning/*"
    ],
    "additionalInjectedCss": [
      ".linked-area *,.e2049567 {max-height: unset !important;-webkit-line-clamp:unset;}"
    ]
  },
  {
    "id": "longPage",
    "matches": [
      "neuralnetworksanddeeplearning.com",
      "www.alphapolis.co.jp",
      "sive.rs"
    ],
    "enableDeferredRender": true
  },
  {
    "id": "justia",
    "matches": [
      "supreme.justia.com"
    ],
    "enableDeferredRender": true
  },
  {
    "id": "rubyonrails",
    "matches": [
      "api.rubyonrails.org"
    ],
    "additionalExcludeSelectors": [
      ".tree .content > h1"
    ]
  },
  {
    "id": "radix-ui",
    "matches": [
      "www.radix-ui.com"
    ],
    "additionalExcludeSelectors": [
      ".rt-ScrollAreaViewport"
    ]
  },
  {
    "id": "alphasquare",
    "matches": [
      "alphasquare.co.kr"
    ],
    "additionalExcludeSelectors": [
      "header:not(#main-header)",
      "#main-header > :not(.main-search)"
    ]
  },
  {
    "id": "fix-nav2header",
    "matches": [
      "www.acea.auto",
      "news.cgtn.com"
    ],
    "additionalExcludeSelectors": [
      "aside",
      "[class*='Sidebar']",
      "#sidenav",
      "nav",
      "header",
      "[class^='header-v3']"
    ]
  },
  {
    "id": "strict-fix-nav2header",
    "matches": [
      "www.talkclassical.com"
    ],
    "additionalExcludeSelectors": [
      "aside",
      "#sidenav",
      "nav",
      "header"
    ]
  },
  {
    "id": "htmlLangFirst",
    "selectorMatches": [
      "html[lang=he-IL]",
      "html[lang=nl-NL]",
      "html[lang=ar-SA]",
      "html[lang=fa-IR]",
      "html[lang=fi]",
      "html[lang=fi-FI]"
    ],
    "pageLangDetectWeight": {
      "html": 2,
      "body": 1,
      "tab": 1
    }
  }
]);
