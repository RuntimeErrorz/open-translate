/**
 * BilingualFlow — Bilingual Search Enhancement (Google / Bing / DuckDuckGo)
 * Translates target-language queries into English and renders an isolated Shadow DOM bar
 * linking directly to expanded English results.
 */

import { detectLang, isSameLang, normalizeLang } from "../shared/lang.js";

function matchesHostname(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function matchesGoogleHostname(hostname) {
  const m = hostname.match(/(?:^|\.)google\.([a-z.]+)$/i);
  if (!m) return false;
  const parts = m[1]?.split(".") ?? [];
  return parts.length === 1 || (parts.length === 2 && parts[1]?.length === 2);
}

export function getSearchPage(urlObj) {
  const url = typeof urlObj === "string" ? new URL(urlObj) : urlObj;
  const hostname = url.hostname.toLowerCase();
  const query = url.searchParams.get("q")?.trim() ?? "";
  if (!query) return null;

  if (matchesGoogleHostname(hostname) && url.pathname === "/search") {
    return { engine: "google", query };
  }
  if (matchesHostname(hostname, "bing.com") && url.pathname === "/search") {
    return { engine: "bing", query };
  }
  if (
    matchesHostname(hostname, "duckduckgo.com") &&
    (url.pathname === "/" || url.pathname === "/html" || url.pathname === "/html/")
  ) {
    return { engine: "duckduckgo", query };
  }
  return null;
}

export function englishSearchUrl(page, currentUrlObj, translatedQuery) {
  const currentUrl = typeof currentUrlObj === "string" ? new URL(currentUrlObj) : currentUrlObj;
  const url = new URL(currentUrl.href);
  url.searchParams.set("q", translatedQuery);
  if (page.engine === "google") {
    url.searchParams.set("hl", "en");
    url.searchParams.delete("start");
  } else if (page.engine === "bing") {
    url.searchParams.set("setlang", "en");
    url.searchParams.delete("first");
  } else {
    url.searchParams.set("kl", "us-en");
    url.searchParams.delete("s");
    url.searchParams.delete("dc");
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

const MOUNT_SELECTORS = {
  google: "#search, #rso",
  bing: "#b_content, #b_results",
  duckduckgo: '[data-testid="mainline"], #links, .results',
};

export class SearchEnhancement {
  constructor(rpcCall, getConfig) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.host = null;
    this.gen = 0;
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

  async triggerCurrentSearch() {
    await this._run(true);
  }

  _removeBar() {
    this.gen += 1;
    document.querySelector('[data-bf-search="1"]')?.remove();
    this.host = null;
  }

  async _run(forceEvenIfEn) {
    const cfg = this.getConfig();
    let pageUrl;
    try {
      pageUrl = new URL(location.href);
    } catch {
      return;
    }
    const page = getSearchPage(pageUrl);
    if (!page) return;
    const targetLang = cfg?.targetLanguage || "zh-CN";
    if (!forceEvenIfEn && !isTargetLanguageQuery(page.query, targetLang)) return;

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

      const anchor = document.querySelector(MOUNT_SELECTORS[page.engine]) || document.body;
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
          @media (prefers-color-scheme: dark) {
            .bar { background: rgba(49, 46, 129, 0.35); color: #e2e8f0; border-color: rgba(129, 140, 248, 0.35); }
            a { color: #a5b4fc !important; }
          }
          .tag { font-weight: 600; color: #4f46e5; font-size: 12px; }
          a { color: #3730a3; font-weight: 600; text-decoration: none; }
          a:hover { text-decoration: underline; }
        </style>
        <div class="bar">
          <span class="tag">双语扩展搜索</span>
          <span>英文检索：</span>
          <a id="enLink" href="${targetHref.replaceAll('"', "&quot;")}" rel="noopener noreferrer"></a>
        </div>
      `;
      shadow.getElementById("enLink").textContent = enQuery;
      anchor.prepend(host);
      this.host = host;
    } catch {
      // silent failure on network error
    }
  }
}
