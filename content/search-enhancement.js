/**
 * BilingualFlow — Declarative Bilingual Search Enhancement
 * Driven strictly by `searchEnhancement` fields in `shared/site-rules-core.js` (zero hardcoded domains).
 * Translates target-language queries into English and renders an isolated Shadow DOM bar
 * linking directly to expanded English results; supports SPA URL transitions.
 */

import { detectLang, isSameLang, normalizeLang } from "../shared/lang.js";
import { resolveMergedSiteRule } from "../shared/site-rules-core.js";

function matchesRulePaths(pathname, paths) {
  if (!Array.isArray(paths) || !paths.length) return true;
  const norm = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
  const cur = norm(String(pathname || "/"));
  return paths.some((p) => norm(String(p || "")) === cur);
}

/**
 * Resolve declarative search engine metadata for a URL using site rules (curated + remote + custom).
 */
export function getSearchPage(urlObj, { customRules = [], remoteRules = [], generatedRules = [] } = {}) {
  let url;
  try {
    url = typeof urlObj === "string" ? new URL(urlObj) : urlObj;
  } catch {
    return null;
  }
  const rule = resolveMergedSiteRule(url.href, {
    customRules,
    remoteRules,
    generatedRules,
    includeGeneral: false,
  });
  const cfg = rule?.searchEnhancement;
  if (!cfg || !cfg.engine) return null;
  if (!matchesRulePaths(url.pathname, cfg.paths)) return null;
  const queryParam = cfg.queryParam || "q";
  const query = url.searchParams.get(queryParam)?.trim() ?? "";
  if (!query) return null;
  return {
    engine: cfg.engine,
    query,
    queryParam,
    mountSelector: cfg.mountSelector || "",
    setParams: cfg.setParams || {},
    deleteParams: Array.isArray(cfg.deleteParams) ? cfg.deleteParams : [],
  };
}

export function englishSearchUrl(page, currentUrlObj, translatedQuery) {
  const currentUrl = typeof currentUrlObj === "string" ? new URL(currentUrlObj) : currentUrlObj;
  const url = new URL(currentUrl.href);
  url.searchParams.set(page.queryParam || "q", translatedQuery);
  for (const [k, v] of Object.entries(page.setParams || {})) {
    url.searchParams.set(k, String(v));
  }
  for (const k of page.deleteParams || []) {
    url.searchParams.delete(k);
  }
  return url.href;
}

export function isTargetLanguageQuery(query, targetLanguage = "zh-CN") {
  const lang = normalizeLang(targetLanguage);
  if (lang === "auto" || lang === "en") return false;
  const detected = detectLang(query);
  if (detected !== "auto") return isSameLang(detected, lang);
  if (lang === "zh-CN" || lang === "zh-TW") return /\p{Script=Han}/u.test(query);
  if (lang === "ja") return /\p{Script=Hiragana}|\p{Script=Katakana}/u.test(query);
  if (lang === "ko") return /\p{Script=Hangul}/u.test(query);
  if (lang === "ru") return /\p{Script=Cyrillic}/u.test(query);
  if (lang === "ar") return /\p{Script=Arabic}/u.test(query);
  if (lang === "th") return /\p{Script=Thai}/u.test(query);
  return false;
}

export class SearchEnhancement {
  constructor(rpcCall, getConfig, getRuleSources = null) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.getRuleSources = getRuleSources || (() => ({}));
    this.host = null;
    this.gen = 0;
    this.lastKey = "";
  }

  mount() {
    if (window !== window.top) return;
    this.syncConfig();
  }

  syncConfig() {
    const cfg = this.getConfig();
    if (!cfg?.enableSearchEnhancement) {
      this._removeBar();
      return;
    }
    this._run(false);
  }

  onUrlChange() {
    if (window !== window.top) return;
    this.syncConfig();
  }

  async triggerCurrentSearch() {
    if (window !== window.top) return;
    await this._run(true);
  }

  _removeBar() {
    this.gen += 1;
    this.lastKey = "";
    document.querySelector('[data-bf-search="1"]')?.remove();
    this.host = null;
  }

  destroy() {
    this._removeBar();
  }

  async _run(forceEvenIfEn) {
    const cfg = this.getConfig();
    let pageUrl;
    try {
      pageUrl = new URL(location.href);
    } catch {
      return;
    }
    const sources = this.getRuleSources() || {};
    const page = getSearchPage(pageUrl, {
      customRules: cfg?.customSiteRules || [],
      remoteRules: sources.remoteRules || [],
      generatedRules: sources.generatedRules || [],
    });
    if (!page) {
      this._removeBar();
      return;
    }
    const targetLang = cfg?.targetLanguage || "zh-CN";
    if (!forceEvenIfEn && !isTargetLanguageQuery(page.query, targetLang)) {
      this._removeBar();
      return;
    }

    const nextKey = `${pageUrl.origin}${pageUrl.pathname}|${page.query}|${targetLang}|${Boolean(forceEvenIfEn)}`;
    if (!forceEvenIfEn && this.host?.isConnected && this.lastKey === nextKey) {
      return;
    }

    const myGen = ++this.gen;
    try {
      const res = await this.rpcCall("translateBatch", {
        texts: [page.query],
        scene: "selection",
        from: "auto",
        to: "en",
        pageUrl: location.href,
      });
      if (myGen !== this.gen) return;
      const enQuery = String(res?.translations?.[0] || "").trim();
      if (!enQuery || enQuery.toLowerCase() === page.query.toLowerCase()) return;

      let anchor = null;
      if (page.mountSelector) {
        try {
          anchor = document.querySelector(page.mountSelector);
        } catch {
          anchor = null;
        }
      }
      anchor = anchor || document.body;
      if (!anchor) return;
      document.querySelector('[data-bf-search="1"]')?.remove();

      const host = document.createElement("div");
      host.setAttribute("data-bf-search", "1");
      host.setAttribute("translate", "no");
      const shadow = host.attachShadow({ mode: "open" });

      const targetHref = englishSearchUrl(page, pageUrl, enQuery);
      shadow.innerHTML = `
        <style>
          :host { display: block; margin: 8px 0 14px; color-scheme: light dark; }
          .bar {
            display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap;
            padding: 8px 14px; border-radius: 10px;
            border: 1px solid rgba(99, 102, 241, 0.25);
            background: rgba(238, 242, 255, 0.65); color: #1e293b;
            font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          }
          .tag { font-weight: 600; color: #4f46e5; font-size: 12px; }
          a { color: #3730a3; font-weight: 600; text-decoration: none; }
          a:hover { text-decoration: underline; }
          @media (prefers-color-scheme: dark) {
            .bar { background: rgba(49, 46, 129, 0.35); color: #e2e8f0; border-color: rgba(129, 140, 248, 0.35); }
            .tag { color: #c7d2fe; }
            a { color: #a5b4fc; }
          }
        </style>
        <div class="bar">
          <span class="tag">双语扩展搜索</span>
          <span>英文检索：</span>
          <a id="enLink" rel="noopener noreferrer"></a>
        </div>
      `;
      const enLink = shadow.getElementById("enLink");
      enLink.href = targetHref;
      enLink.textContent = enQuery;
      anchor.prepend(host);
      this.host = host;
      this.lastKey = nextKey;
    } catch {
      // silent failure on network error
    }
  }
}
