import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  BUILTIN_SITE_RULES,
  matchUrlPattern,
  resolveMergedSiteRule,
  validateSiteRules,
} from "../../shared/site-rules.ts";
import { collectActiveGlossaryEntries } from "../../shared/ai-experts.ts";
import { computeTranslationVariant } from "../../background/providers.ts";
import { mergeConfig } from "../../shared/constants.ts";
import { debugLog } from "../../shared/debug.ts";
import { detectHostColorScheme, StyleManager } from "../../content/style-manager.ts";
import {
  buildEditOverrideKey,
  clearAllEditOverrides,
  loadEditOverride,
  loadEditOverrideSync,
  preloadEditOverrides,
  saveEditOverride,
} from "../../content/edit-store.ts";
import {
  collectTranslatableElements,
  collectTranslatableElementsAsync,
  diagnoseElement,
  expandBrSegmentsIfNeeded,
  generateRuleSelector,
} from "../../content/dom-walker.ts";
import { applyInPlaceTextReplacement } from "../../content/inplace-mapper.ts";
import { clearClampTargets } from "../../content/layout-unlocker.ts";
import { RULE_PICKER_HOST_ID, RulePicker } from "../../content/rule-picker.ts";

describe("SiteRule runtime closure, StyleManager, edit-store, and engine guards", () => {
  it("cleaned builtin rule corpus passes strict validation with 0 errors, 0 warnings, and 0 excluded domains", () => {
    const res = validateSiteRules(BUILTIN_SITE_RULES, { strict: true });
    assert.equal(res.ok, true, `Validation errors: ${res.errors.join("; ")}`);
    assert.equal(res.warnings.length, 0, `Validation warnings: ${res.warnings.join("; ")}`);
    const ids = new Set(BUILTIN_SITE_RULES.map((r) => r.id));
    for (const banned of ["youtube-subtitle", "epubReader", "crunchyroll", "disneyplus", "hulu", "wistia"]) {
      assert.equal(ids.has(banned), false, `Excluded rule ${banned} must not exist`);
    }
    // Curated youtube-web must not clobber generated youtube selectors (Shorts + comments + curated)
    const ytMerged = resolveMergedSiteRule("https://www.youtube.com/watch?v=abc123");
    assert.ok(
      ytMerged.selectors.includes("ytd-shorts ytd-structured-description-content-renderer .ytVideoTitleHeaderViewModelTitle"),
      "youtube merged rule must preserve generated Shorts selectors",
    );
    assert.ok(
      ytMerged.selectors.includes("ytd-comment-view-model #content-text"),
      "youtube merged rule must preserve curated comment selectors",
    );
  });

  it("siteRule.glossaries merges into collectActiveGlossaryEntries & computeTranslationVariant", () => {
    const cfg = mergeConfig({ activeProvider: "openai" });
    const ruleGloss = [{ source: "Hydration", target: "水合" }, "Island=孤岛"];
    const entries = collectActiveGlossaryEntries(cfg, "https://docs.example.com", matchUrlPattern, ruleGloss);
    assert.ok(entries.some((e) => e.source === "Hydration" && e.target === "水合"));
    assert.ok(entries.some((e) => e.source === "Island" && e.target === "孤岛"));

    const vWithout = computeTranslationVariant(cfg, "https://docs.example.com", null, "openai", []);
    const vWith = computeTranslationVariant(cfg, "https://docs.example.com", null, "openai", ruleGloss);
    assert.notEqual(vWithout, vWith, "Cache variant must incorporate siteRule.glossaries");
  });

  it("detectHostColorScheme distinguishes light-only pages from dark pages independently of OS", () => {
    const prevGcs = globalThis.getComputedStyle;
    try {
      globalThis.getComputedStyle = (el) => el._style || { backgroundColor: "rgba(0, 0, 0, 0)", color: "rgb(0, 0, 0)" };
      const lightDoc = { body: { _style: { backgroundColor: "rgb(255, 255, 255)", color: "rgb(17, 17, 17)" } }, documentElement: {} };
      const darkDoc = { body: { _style: { backgroundColor: "rgb(18, 20, 24)", color: "rgb(235, 235, 240)" } }, documentElement: {} };
      const transparentLightText = { body: { _style: { backgroundColor: "rgba(0, 0, 0, 0)", color: "rgb(240, 240, 240)" } }, documentElement: {} };

      assert.equal(detectHostColorScheme(lightDoc), "light");
      assert.equal(detectHostColorScheme(darkDoc), "dark");
      assert.equal(detectHostColorScheme(transparentLightText), "dark");
    } finally {
      globalThis.getComputedStyle = prevGcs;
    }
  });

  it("StyleManager injects immediatelyInjectedCss + injectedCss + customGlobalCss into document AND ShadowRoots", () => {
    const headChildren = [];
    const srChildren = [];
    const mkEl = (tag) => ({
      tagName: tag.toUpperCase(),
      id: "",
      textContent: "",
      removed: false,
      remove() {
        this.removed = true;
      },
    });
    const prevDoc = globalThis.document;
    try {
      globalThis.document = {
        head: { appendChild: (n) => headChildren.push(n) },
        documentElement: { removeAttribute() {}, style: { removeProperty() {} } },
        createElement: mkEl,
        getElementById: () => null,
      };
      const fakeSr = {
        appendChild: (n) => srChildren.push(n),
        querySelector: (sel) => srChildren.find((c) => !c.removed && sel === `#${c.id}`) || null,
      };
      const sm = new StyleManager();
      sm.injectSiteAndCustomCss(
        { immediatelyInjectedCss: [".imm { color: red; }"], injectedCss: [".site { gap: 4px; }"] },
        { customGlobalCss: ".custom { opacity: 0.9; }" },
        [fakeSr],
      );
      assert.ok(headChildren.some((c) => c.id === "bf-site-rule-css" && c.textContent.includes(".imm") && c.textContent.includes(".site")));
      assert.ok(headChildren.some((c) => c.id === "bf-custom-global-css" && c.textContent.includes(".custom")));
      assert.ok(srChildren.some((c) => c.id === "bf-site-rule-css" && c.textContent.includes(".imm") && c.textContent.includes(".custom")));

      sm.restoreAll([fakeSr]);
      assert.ok(headChildren.every((c) => c.removed));
      assert.ok(srChildren.every((c) => c.removed));
    } finally {
      globalThis.document = prevDoc;
    }
  });

  it("edit-store persists route+query+lang scoped overrides without touching host localStorage", async () => {
    await clearAllEditOverrides();
    await preloadEditOverrides();
    const k1 = buildEditOverrideKey("Hello", "zh-CN", "https://a.test/p?page=1#sec");
    const k2 = buildEditOverrideKey("Hello", "zh-CN", "https://a.test/p?page=2#sec");
    assert.notEqual(k1, k2, "Query params must isolate edit overrides");

    await saveEditOverride("Hello", "zh-CN", "你好（润色）", "https://a.test/p?page=1");
    assert.equal(loadEditOverrideSync("Hello", "zh-CN", "https://a.test/p?page=1"), "你好（润色）");
    assert.equal(await loadEditOverride("Hello", "zh-CN", "https://a.test/p?page=2"), null);
    await clearAllEditOverrides();
  });

  it("detectParagraphLanguage:false allows translating paragraphs already matching target script", () => {
    const mkP = (txt) => ({
      nodeType: 1,
      tagName: "P",
      textContent: txt,
      innerText: txt,
      children: [],
      childNodes: [{ nodeType: 3, nodeValue: txt }],
      attributes: new Map(),
      hasAttribute() { return false; },
      getAttribute() { return null; },
      matches() { return false; },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      classList: { contains: () => false },
    });
    const p = mkP("这是一段需要简繁转换的中文句子。");
    const root = {
      nodeType: 1,
      tagName: "DIV",
      textContent: p.textContent,
      children: [p],
      childNodes: [p],
      hasAttribute() { return false; },
      getAttribute() { return null; },
      matches() { return false; },
      closest() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      classList: { contains: () => false },
    };
    p.parentElement = root;

    const skippedByDefault = collectTranslatableElements(root, null, "zh-CN", { translationArea: "all" });
    assert.equal(skippedByDefault.length, 0);

    const allowedByRule = collectTranslatableElements(
      root,
      { detectParagraphLanguage: false },
      "zh-CN",
      { translationArea: "all" },
    );
    assert.equal(allowedByRule.length, 1);
  });

  it("concurrent collectTranslatableElementsAsync runs keep style caches isolated across yields", async () => {
    const prevGcs = globalThis.getComputedStyle;
    try {
      let calls = 0;
      globalThis.getComputedStyle = () => {
        calls += 1;
        return { display: "block", visibility: "visible", opacity: "1" };
      };
      const mkTree = (prefix) => {
        const children = Array.from({ length: 12 }, (_, i) => ({
          nodeType: 1,
          tagName: "P",
          textContent: `${prefix} English paragraph number ${i} for async walking.`,
          innerText: `${prefix} English paragraph number ${i} for async walking.`,
          children: [],
          childNodes: [{ nodeType: 3, nodeValue: `${prefix} English paragraph number ${i} for async walking.` }],
          hasAttribute() { return false; },
          getAttribute() { return null; },
          matches() { return false; },
          closest() { return null; },
          querySelector() { return null; },
          querySelectorAll() { return []; },
          classList: { contains: () => false },
        }));
        const root = {
          nodeType: 1,
          tagName: "DIV",
          textContent: children.map((c) => c.textContent).join(" "),
          children,
          childNodes: children,
          hasAttribute() { return false; },
          getAttribute() { return null; },
          matches() { return false; },
          closest() { return null; },
          querySelector() { return null; },
          querySelectorAll() { return []; },
          classList: { contains: () => false },
        };
        children.forEach((c) => { c.parentElement = root; });
        return root;
      };
      const [a, b] = await Promise.all([
        collectTranslatableElementsAsync(mkTree("Alpha"), null, "zh-CN", { sliceBudgetMs: 0 }),
        collectTranslatableElementsAsync(mkTree("Beta"), null, "zh-CN", { sliceBudgetMs: 0 }),
      ]);
      assert.equal(a.length, 12);
      assert.equal(b.length, 12);
      assert.ok(calls > 0);
    } finally {
      globalThis.getComputedStyle = prevGcs;
    }
  });

  it("applyBrSegments preserves original <br> nodes & attributes in-place", () => {
    const brNode = { nodeType: 1, tagName: "BR", className: "keep-me", parentNode: null };
    const t1 = { nodeType: 3, nodeValue: "First long line of text separated by break", parentNode: null };
    const t2 = { nodeType: 3, nodeValue: "Second long line of text separated by break", parentNode: null };
    const el = {
      nodeType: 1,
      tagName: "P",
      childNodes: [t1, brNode, t2],
      get textContent() { return `${t1.nodeValue}${t2.nodeValue}`; },
      querySelectorAll: (sel) => (sel === "br" ? [brNode] : []),
      insertBefore(newNode, ref) {
        const idx = this.childNodes.indexOf(ref);
        if (idx >= 0) this.childNodes.splice(idx, 0, newNode);
        else this.childNodes.push(newNode);
        newNode.parentNode = this;
      },
      ownerDocument: {
        createElement(tag) {
          return {
            nodeType: 1,
            tagName: tag.toUpperCase(),
            className: "",
            childNodes: [],
            appendChild(n) {
              if (n.parentNode?.childNodes) {
                const i = n.parentNode.childNodes.indexOf(n);
                if (i >= 0) n.parentNode.childNodes.splice(i, 1);
              }
              n.parentNode = this;
              this.childNodes.push(n);
            },
          };
        },
      },
    };
    t1.parentNode = el;
    brNode.parentNode = el;
    t2.parentNode = el;

    assert.equal(expandBrSegmentsIfNeeded(el, 10), true);
    assert.ok(el.childNodes.includes(brNode), "Original <br> element identity must be preserved");
    assert.equal(brNode.className, "keep-me");
  });

  it("inplace-mapper avoids stamping @mention links and adds dir='rtl' on RTL fallback wrappers", () => {
    const attrs = new Map();
    const tNode = { nodeType: 3, nodeValue: "@alice" };
    const aEl = {
      nodeType: 1,
      tagName: "A",
      isConnected: true,
      childNodes: [tNode],
      hasAttribute: (k) => attrs.has(k),
      getAttribute: (k) => (k === "href" ? "/alice" : attrs.get(k) ?? null),
      setAttribute: (k, v) => attrs.set(k, v),
      removeAttribute: (k) => attrs.delete(k),
      classList: { contains: () => false },
    };
    tNode.parentElement = aEl;
    const backup = applyInPlaceTextReplacement(aEl, "爱丽丝", [], "zh-CN", null, { precollectedSourceNodes: [tNode] });
    assert.equal(tNode.nodeValue, "@alice");
    assert.equal(backup.addedTranslationOnlyAttr, false);
    assert.equal(attrs.has("lang"), false, "Skipped @mention must not be stamped with lang");
    assert.equal(attrs.has("data-bf-translation-only"), false);

    // debugLog is safe when debug is disabled
    assert.doesNotThrow(() => debugLog({ debug: false }, "test", "quiet"));
  });

  it("diagnoseElement & generateRuleSelector accurately classify elements and export RulePicker cleanly", () => {
    const mkNode = ({ tag = "P", text = "Sample English prose paragraph.", attrs = {}, classes = [], matchesSet = [] }) => {
      const attrMap = new Map(Object.entries(attrs));
      const classSet = new Set(classes);
      const node = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        className: classes.join(" "),
        textContent: text,
        innerText: text,
        children: [],
        childNodes: text ? [{ nodeType: 3, nodeValue: text }] : [],
        hasAttribute: (k) => attrMap.has(k),
        getAttribute: (k) => attrMap.get(k) ?? null,
        classList: { contains: (c) => classSet.has(c) },
        matches: (sel) => matchesSet.includes(sel),
        closest: (sel) => (matchesSet.includes(sel) ? node : null),
        querySelector: () => null,
        querySelectorAll: () => [],
      };
      return node;
    };

    const elTestId = mkNode({ attrs: { "data-testid": "article-body" } });
    assert.equal(generateRuleSelector(elTestId), '[data-testid="article-body"]');

    const elHashClass = mkNode({ tag: "DIV", classes: ["css-1a2b3c", "card-summary"] });
    assert.equal(generateRuleSelector(elHashClass), "div.card-summary");

    const eligibleDiag = diagnoseElement(elTestId, { id: "demo-rule" }, { targetLanguage: "zh-CN" });
    assert.equal(eligibleDiag.eligible, true);
    assert.equal(eligibleDiag.status, "eligible");
    assert.equal(eligibleDiag.siteRuleId, "demo-rule");

    const excludedEl = mkNode({ classes: ["promo-card"], matchesSet: [".promo-card"] });
    const excludedDiag = diagnoseElement(
      excludedEl,
      { id: "demo-rule", excludeSelectors: [".promo-card"] },
      { targetLanguage: "zh-CN" },
    );
    assert.equal(excludedDiag.eligible, false);
    assert.equal(excludedDiag.status, "excluded_by_rule");
    assert.equal(excludedDiag.matchedSelector, ".promo-card");

    const stayEl = mkNode({ classes: ["brand-name"], matchesSet: [".brand-name"] });
    const stayDiag = diagnoseElement(
      stayEl,
      { id: "demo-rule", stayOriginalSelectors: [".brand-name"] },
      { targetLanguage: "zh-CN" },
    );
    assert.equal(stayDiag.eligible, false);
    assert.equal(stayDiag.status, "stay_original");

    const pickerHost = mkNode({ tag: "DIV", attrs: { id: RULE_PICKER_HOST_ID } });
    pickerHost.id = RULE_PICKER_HOST_ID;
    assert.equal(diagnoseElement(pickerHost).status, "extension_ui");
    assert.equal(typeof RulePicker, "function");
    assert.equal(typeof clearClampTargets, "function");
  });

  it("twitter-x scopes embedded quote un-clamping to non-loading wrappers and StyleManager is idempotent", () => {
    const xRule = resolveMergedSiteRule("https://x.com/user/status/12345");
    assert.equal(
      xRule?.globalStyles?.["[data-slot='embedded-tweet-frame'] .line-clamp-5"],
      undefined,
      "twitter-x must not apply unconditional pre-translation globalStyles to .line-clamp-5",
    );
    const injected = Array.isArray(xRule?.injectedCss) ? xRule.injectedCss.join("\n") : "";
    assert.ok(
      injected.includes("[data-slot='embedded-tweet-frame'] .line-clamp-5:has(.bf-translate-wrapper:not(.bf-loading-wrapper))"),
      "twitter-x must scope .line-clamp-5 un-clamping to rendered non-loading wrappers",
    );

    const prevDoc = globalThis.document;
    try {
      let headAdds = 0;
      let headRemoves = 0;
      const headChildren = [];
      const head = {
        appendChild(node) {
          headAdds += 1;
          node.isConnected = true;
          headChildren.push(node);
          return node;
        },
      };
      globalThis.document = {
        head,
        documentElement: head,
        createElement(tag) {
          return {
            tagName: tag.toUpperCase(),
            id: "",
            textContent: "",
            isConnected: false,
            remove() {
              headRemoves += 1;
              this.isConnected = false;
              const idx = headChildren.indexOf(this);
              if (idx >= 0) headChildren.splice(idx, 1);
            },
          };
        },
      };

      const sm = new StyleManager();
      sm.injectSiteAndCustomCss(xRule, { customGlobalCss: ".demo { color: red; }" });
      const firstSiteEl = sm.siteCssEl;
      const firstCustomEl = sm.customGlobalCssEl;
      assert.equal(headAdds, 2);
      assert.equal(headRemoves, 0);

      // Re-calling with identical CSS must be a no-op (no remove/re-insert cascade churn)
      sm.injectSiteAndCustomCss(xRule, { customGlobalCss: ".demo { color: red; }" });
      assert.equal(headAdds, 2, "Idempotent injectSiteAndCustomCss must not re-append <style>");
      assert.equal(headRemoves, 0, "Idempotent injectSiteAndCustomCss must not remove unchanged <style>");
      assert.strictEqual(sm.siteCssEl, firstSiteEl);
      assert.strictEqual(sm.customGlobalCssEl, firstCustomEl);

      // Updating CSS updates textContent in-place without remove/re-append
      sm.injectSiteAndCustomCss(xRule, { customGlobalCss: ".demo { color: blue; }" });
      assert.equal(headAdds, 2);
      assert.equal(headRemoves, 0);
      assert.equal(sm.customGlobalCssEl.textContent, ".demo { color: blue; }");
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
