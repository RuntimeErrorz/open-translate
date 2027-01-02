/**
 * Modular Regression Tests — Deep Code Audit Fixes (Critical/High/Medium).
 * Covers ReDoS protection, SSRF redirect blocking, Promise-identity deadlock fixes,
 * site-rule wildcard/prototype-pollution hardening, lang/CSV/PII/LLM edge cases,
 * and content engine DOM/term-highlight/in-place mapping correctness.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { maskPiiText, restorePiiText } from "../../shared/pii-guard.ts";
import { detectLang } from "../../shared/lang.ts";
import { t, setUiLocaleOverride } from "../../shared/i18n.ts";
import { mergeConfig, resolveSceneProviderId } from "../../shared/constants.ts";
import {
  matchUrlPattern,
  mergeSiteRules,
  validateSiteRules,
} from "../../shared/site-rules-core.ts";
import {
  parseGlossaryCsv,
  maskMtGlossaryBatch,
  restoreMtGlossaryText,
} from "../../shared/ai-experts.ts";
import {
  readJsonPath,
  renderBodyTemplate,
  getBingEdgeToken,
} from "../../background/mt-simple-adapters.ts";
import {
  isAllowedRemoteUrl,
  refreshRemoteRulesNow,
} from "../../background/remote-rules.ts";
import { scrubErrorMessage } from "../../background/sw-config.ts";
import {
  hasUsableLlmCredentials,
  stripEnclosingCodeFence,
  splitBatchResult,
} from "../../background/llm-client.ts";
import { detectLanguageOnDevice } from "../../background/browser-translator.ts";
import { computeTranslationVariant } from "../../background/providers.ts";
import { decodeHtmlEntitiesText } from "../../content/inline-serializer.ts";
import { applyTermHighlightsToElement } from "../../content/term-highlighter.ts";
import { buildEditOverrideKey } from "../../content/edit-store.ts";
import { findMatchingSelectorRegexDetail } from "../../content/dom-rules-filter.ts";

// ---------------------------------------------------------------------------
// 1. PII Guard: ReDoS linear-time performance, retina assets, IPV4 boundaries, fullwidth restore
// ---------------------------------------------------------------------------
test("pii-guard: EMAIL regex resists polynomial ReDoS on 30KB adversarial dot input", () => {
  const adversarial = "1.".repeat(15000) + "x";
  const t0 = performance.now();
  const res = maskPiiText(adversarial);
  const elapsed = performance.now() - t0;
  assert.equal(res.tokens.length, 0);
  assert.ok(elapsed < 100, `Expected linear-time (<100ms), took ${elapsed.toFixed(1)}ms`);
});

test("pii-guard: ignores retina image filenames, preserves IPv4 boundaries, restores fullwidth brackets", () => {
  const retina = maskPiiText("Load hero@2x.png and icon@3x.webp from v1.2.3.4.5");
  assert.equal(retina.tokens.length, 0, "Retina asset filenames & 5-octet version must not be masked");

  const emailRes = maskPiiText("Email alice@example.com about https://site.test/?email=bob@example.org");
  assert.equal(emailRes.tokens.length, 2);
  const restored = restorePiiText(
    emailRes.maskedText.replace("[[", "（").replace("]]", "）").replace("-", "—"),
    emailRes.tokens,
  );
  assert.ok(restored.includes("alice@example.com"));
  assert.ok(restored.includes("bob@example.org"));
});

// ---------------------------------------------------------------------------
// 2. Site rules: *.domain.* wildcards, prototype pollution guard, validator checks
// ---------------------------------------------------------------------------
test("site-rules-core: *.domain.* wildcard matches multi-TLD hosts and strips trailing dot", () => {
  assert.equal(matchUrlPattern("https://www.bbc.co.uk/news", ["*.bbc.*"]), true);
  assert.equal(matchUrlPattern("https://bbc.com/world", ["*.bbc.*"]), true);
  assert.equal(matchUrlPattern("https://news.yahoo.co.jp/articles/1", ["*.yahoo.*"]), true);
  assert.equal(matchUrlPattern("https://evilbbc.com/", ["*.bbc.*"]), false);
  assert.equal(matchUrlPattern("https://github.com./repo", ["github.com"]), true);
});

test("site-rules-core: mergeSiteRules and validateSiteRules block prototype pollution & dangerous CSS", () => {
  const malicious = JSON.parse('{"matches":["example.com"],"__proto__":{"polluted":true},"globalStyles":{"body":"color:red"}}');
  const merged = mergeSiteRules(malicious);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.hasOwn(merged, "__proto__"), false);

  const vProto = validateSiteRules([malicious]);
  assert.equal(vProto.ok, false);

  const vBool = validateSiteRules([{ matches: ["example.com"], paragraphStableWindow: false }]);
  assert.equal(vBool.ok, true, "paragraphStableWindow boolean should be accepted");

  const vCss = validateSiteRules([{ matches: ["example.com"], globalStyles: { body: "background:url(javascript:alert(1))" } }]);
  assert.equal(vCss.ok, false, "Dangerous CSS in globalStyles must be rejected");
});

// ---------------------------------------------------------------------------
// 3. Language detection, i18n prototype safety, CSV/TSV & glossary boundaries
// ---------------------------------------------------------------------------
test("lang.ts: distinguishes Traditional vs Simplified Chinese and Romance vs Vietnamese", () => {
  assert.equal(detectLang("這是繁體中文網站的翻譯測試與說明文字"), "zh-TW");
  assert.equal(detectLang("这是简体中文网站的翻译测试与说明文字"), "zh-CN");
  assert.equal(detectLang("Économie européenne et coopération internationale à Paris"), "fr");
  assert.equal(detectLang("Tiếng Việt có nhiều thanh điệu đặc trưng của người Việt"), "vi");
});

test("i18n.ts & constants.ts: resist prototype keys and null/corrupt mergeConfig fields", () => {
  setUiLocaleOverride("toString");
  assert.equal(t("toString"), "toString");
  setUiLocaleOverride("zh-CN");

  const cfg = mergeConfig({
    enabled: null,
    translationMode: "bogus",
    translationArea: "bogus",
    providers: { openai: { type: null, apiKey: "sk-1" } },
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.translationMode, "dual");
  assert.equal(cfg.translationArea, "all");
  assert.equal(cfg.providers.openai.type, "openai-compatible");
  assert.equal(resolveSceneProviderId(cfg, "toString"), cfg.activeProvider);
});

test("ai-experts.ts: TSV with commas in values parses cleanly and MT glossary uses word boundaries", () => {
  const rows = parseGlossaryCsv("source\ttarget\nTransformer\t变换器，注意力模型\n");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, "Transformer");
  assert.equal(rows[0].target, "变换器，注意力模型");

  const { maskedTexts, tokenLists } = maskMtGlossaryBatch(
    ["Use art in startup", "C++ is fast"],
    [
      { source: "art", target: "艺术" },
      { source: "C++", target: "C加加" },
    ],
  );
  assert.ok(!maskedTexts[0].includes("st[[TERM_"), "art must not match inside startup");
  assert.ok(maskedTexts[0].includes("[[TERM_0]]"), "standalone art should be masked");
  assert.ok(maskedTexts[1].includes("[[TERM_0]]"), "non-word trailing edge C++ should still match");
  assert.equal(restoreMtGlossaryText("使用［［TERM_0］］", tokenLists[0]), "使用艺术");
});

// ---------------------------------------------------------------------------
// 4. Background: MT adapters, Bing token retry, Remote Rules redirect SSRF, LLM helpers
// ---------------------------------------------------------------------------
test("mt-simple-adapters: readJsonPath blocks prototype keys & renderBodyTemplate handles quotes/backslashes", () => {
  assert.equal(readJsonPath({ a: 1 }, "$.constructor"), undefined);
  assert.equal(readJsonPath({ a: 1 }, "$.__proto__"), undefined);
  assert.equal(readJsonPath({ "foo.bar": "ok" }, '$["foo.bar"]'), "ok");

  const body = renderBodyTemplate('{"q":"{{text}}"}', { text: 'a\\b"c' });
  assert.deepEqual(JSON.parse(body), { q: 'a\\b"c' });
});

test("mt-simple-adapters: getBingEdgeToken does not deadlock after a failed fetch", async () => {
  const origFetch = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls += 1;
      return new Response("unavailable", { status: 400 });
    };
    await assert.rejects(() => getBingEdgeToken(null, true));

    const validJwt = `eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.${Buffer.from(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 }),
    ).toString("base64url")}.sig`;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response(validJwt, { status: 200 });
    };
    const tok = await getBingEdgeToken(null, true);
    assert.equal(tok, validJwt);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("remote-rules: blocks HTTPS->HTTP / loopback redirect SSRF and expands IPv6 private blocklist", async () => {
  assert.equal(isAllowedRemoteUrl("https://[::ffff:127.0.0.1]/rules.json"), false);
  assert.equal(isAllowedRemoteUrl("https://100.64.0.1/rules.json"), false);
  assert.equal(isAllowedRemoteUrl("https://rules.example.com/list.json"), true);

  const redirectFetch = async () => ({
    ok: false,
    status: 302,
    headers: new Headers({ location: "http://127.0.0.1/secret" }),
    text: async () => "",
  });
  const res = await refreshRemoteRulesNow(
    { remoteRules: { enabled: true, url: "https://rules.example.com/list.json" } },
    redirectFetch,
  );
  assert.ok(res.error.includes("SSRF"), `Expected SSRF rejection, got: ${res.error}`);
});

test("sw-config, llm-client, browser-translator & providers fixes", async () => {
  const scrubbed = scrubErrorMessage("Failed key=AIzaSyA123456789012345678901234567890 https://u:pass@api.test/?token=abc12345");
  assert.ok(!scrubbed.includes("AIzaSy"));
  assert.ok(!scrubbed.includes("pass@"));
  assert.ok(!scrubbed.includes("abc12345"));

  assert.equal(
    hasUsableLlmCredentials("chatgpt-oauth", { type: "chatgpt-oauth", model: "gpt-5.4" }, { hasChatgptOauthTokens: false }),
    false,
  );
  assert.equal(
    hasUsableLlmCredentials("chatgpt-oauth", { type: "chatgpt-oauth", model: "gpt-5.4" }, { hasChatgptOauthTokens: true }),
    true,
  );
  assert.equal(hasUsableLlmCredentials("azure-openai", { type: "azure-openai", apiKey: "k", deployment: "d" }), false);

  assert.equal(stripEnclosingCodeFence("```markdown\r\nhello\r\n```"), "hello");
  assert.deepEqual(splitBatchResult("[[P0]]\r\n你好\r\n[[p1]]\r\n世界\r\n[[END]]", 2), ["你好", "世界"]);

  // Japanese mixed Kanji + Kana must resolve to "ja", not "zh"
  assert.equal(await detectLanguageOnDevice("日本語の翻訳テストです"), "ja");

  // computeTranslationVariant differentiates custom-http templates
  const cfgA = mergeConfig({
    activeProvider: "custom-http",
    providers: { "custom-http": { url: "https://a.test/t", requestBodyTemplate: '{"q":"{{text}}"}' } },
  });
  const cfgB = mergeConfig({
    activeProvider: "custom-http",
    providers: { "custom-http": { url: "https://b.test/t", requestBodyTemplate: '{"q":"{{text}}"}' } },
  });
  assert.notEqual(
    computeTranslationVariant(cfgA, "https://example.com"),
    computeTranslationVariant(cfgB, "https://example.com"),
  );
});

// ---------------------------------------------------------------------------
// 5. Content helpers: single-pass entity decode, term boundaries, URL secret stripping, regexSpec
// ---------------------------------------------------------------------------
test("inline-serializer: decodeHtmlEntitiesText does not double-decode &#x26;lt;", () => {
  assert.equal(decodeHtmlEntitiesText("&#x26;lt;script&gt;"), "&lt;script>");
  assert.equal(decodeHtmlEntitiesText("&amp;quot;"), "&quot;");
});

test("term-highlighter: ASCII target term uses word boundaries and undo cleans cleanly", () => {
  const mkNode = (type, valueOrTag) => {
    const node = {
      nodeType: type,
      nodeValue: type === 3 ? valueOrTag : null,
      tagName: type === 1 ? valueOrTag.toUpperCase() : undefined,
      className: "",
      childNodes: [],
      parentNode: null,
      isConnected: true,
      attrs: new Map(),
      classList: {
        contains(c) {
          return String(node.className || "").split(/\s+/).includes(c);
        },
      },
      getAttribute(k) {
        return node.attrs.get(k) ?? null;
      },
      setAttribute(k, v) {
        node.attrs.set(k, String(v));
      },
      appendChild(child) {
        child.parentNode = node;
        node.childNodes.push(child);
        return child;
      },
      insertBefore(newNode, refNode) {
        const items = newNode.nodeType === 11 ? [...newNode.childNodes] : [newNode];
        if (newNode.nodeType === 11) newNode.childNodes.length = 0;
        let idx = node.childNodes.indexOf(refNode);
        for (const item of items) {
          item.parentNode = node;
          item.isConnected = true;
          if (idx >= 0) {
            node.childNodes.splice(idx, 0, item);
            idx += 1;
          } else {
            node.childNodes.push(item);
          }
        }
        return newNode;
      },
      replaceChild(newNode, oldNode) {
        node.insertBefore(newNode, oldNode);
        oldNode.remove();
        return oldNode;
      },
      remove() {
        if (!node.parentNode) return;
        const i = node.parentNode.childNodes.indexOf(node);
        if (i >= 0) node.parentNode.childNodes.splice(i, 1);
        node.parentNode = null;
        node.isConnected = false;
      },
    };
    return node;
  };
  const doc = {
    createTextNode: (v) => mkNode(3, v),
    createElement: (tag) => mkNode(1, tag),
    createDocumentFragment: () => mkNode(11, ""),
  };
  const root = mkNode(1, "div");
  root.ownerDocument = doc;
  root.appendChild(mkNode(3, "startup uses art daily"));
  const res = applyTermHighlightsToElement(root, { kunst: "art" });
  assert.equal(res.count, 1);
  assert.equal(root.childNodes[0].nodeValue, "startup uses ");
  assert.equal(root.childNodes[1].className, "bf-term-highlight");
  assert.equal(root.childNodes[1].textContent, "art");
  res.undo();
  assert.equal(root.childNodes.length, 1);
  assert.equal(root.childNodes[0].nodeValue, "startup uses art daily");
});

test("edit-store & dom-rules-filter: strip sensitive query params and support string regexSpec", () => {
  const k1 = buildEditOverrideKey("hello", "zh-CN", "https://app.test/doc?id=42&access_token=secret1");
  const k2 = buildEditOverrideKey("hello", "zh-CN", "https://app.test/doc?id=42&access_token=secret2");
  assert.equal(k1, k2);
  assert.ok(!k1.includes("secret1"));

  const fakeEl = {
    nodeType: 1,
    tagName: "DIV",
    textContent: "Sponsored post",
    matches: (sel) => sel === ".card",
    closest: () => null,
  };
  assert.equal(
    findMatchingSelectorRegexDetail(fakeEl, { ".card": "^Sponsored" }),
    ".card ~ ^Sponsored",
  );
});
