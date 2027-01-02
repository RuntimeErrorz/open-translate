import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseInputCommand, InputBoxTranslator } from "../../content/input-translator.ts";
import { isSingleLookupWord, SelectionTranslator } from "../../content/selection-translator.ts";
import { UiOverlay } from "../../content/ui-overlay.ts";
import { ScreenshotAreaTranslator } from "../../content/screenshot-area.ts";
import { getSearchPage, englishSearchUrl, isTargetLanguageQuery, SearchEnhancement } from "../../content/search-enhancement.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "../..");

describe("content interaction modules & lifecycle", () => {
  it("parseInputCommand supports // prefix, /alias commands, and auto en->zh reverse", () => {
    const cfg = { inputTargetLanguage: "en", inputStartingKey: "//", inputStartingTriggerKey: "/", enableEnToZhInputTargetLang: true };
    assert.deepEqual(parseInputCommand("// 你好世界", cfg), { targetLang: "en", cleanText: "你好世界" });
    assert.deepEqual(parseInputCommand("/ja Hello world", cfg), { targetLang: "ja", cleanText: "Hello world" });
    assert.deepEqual(parseInputCommand("/fr Good morning", cfg), { targetLang: "fr", cleanText: "Good morning" });
    assert.deepEqual(
      parseInputCommand("This is a complete English sentence for the user", cfg),
      { targetLang: "zh-CN", cleanText: "This is a complete English sentence for the user" },
    );
  });

  it("isSingleLookupWord matches English single words and rejects multi-word/non-ASCII", () => {
    assert.equal(isSingleLookupWord("ephemeral"), true);
    assert.equal(isSingleLookupWord("state-of-the-art"), true);
    assert.equal(isSingleLookupWord("two words"), false);
    assert.equal(isSingleLookupWord("中文"), false);
  });

  it("SearchEnhancement resolves declarative search engines and builds expanded URLs", () => {
    const g = getSearchPage("https://www.google.com/search?q=%E6%B7%B1%E5%BA%A6%E5%AD%A6%E4%B9%A0&hl=zh-CN");
    assert.equal(g?.engine, "google");
    assert.equal(g?.query, "深度学习");
    const enHref = englishSearchUrl(g, "https://www.google.com/search?q=%E6%B7%B1%E5%BA%A6%E5%AD%A6%E4%B9%A0&hl=zh-CN", "deep learning");
    const parsed = new URL(enHref);
    assert.equal(parsed.searchParams.get("q"), "deep learning");
    assert.equal(parsed.searchParams.get("hl"), "en");
    assert.equal(isTargetLanguageQuery("深度学习", "zh-CN"), true);
    assert.equal(isTargetLanguageQuery("deep learning", "zh-CN"), false);

    const s = new SearchEnhancement(async () => ({}), () => ({}));
    assert.equal(typeof s.destroy, "function");
  });

  it("UiOverlay, SelectionTranslator, InputBoxTranslator, and ScreenshotAreaTranslator expose clean destroy()", () => {
    const ui = new UiOverlay({});
    assert.equal(typeof ui.destroy, "function");
    ui.destroy();

    const sel = new SelectionTranslator(async () => ({}), () => ({}));
    assert.equal(typeof sel.destroy, "function");
    sel.destroy();

    const inp = new InputBoxTranslator(async () => ({}), () => ({}));
    assert.equal(typeof inp.destroy, "function");
    inp.destroy();

    const shot = new ScreenshotAreaTranslator(async () => ({}), () => ({}));
    assert.equal(typeof shot.destroy, "function");
    shot.destroy();
  });

  it("content/guard.js wires teardownFn retirement, Shadow DOM frame lookup, SW registry, and about: iframe support", () => {
    const src = fs.readFileSync(path.join(WORKSPACE, "content/guard.ts"), "utf8");
    assert.match(src, /let teardownFn = null/);
    assert.match(src, /teardownFn\?\.\(\)/);
    assert.match(src, /findFrameByWindow/);
    assert.match(src, /el\.shadowRoot/);
    assert.match(src, /location\.protocol === "about:"/);
    assert.match(src, /registerGuardInstance/);
    assert.match(src, /retireGuardInstance/);
    assert.doesNotMatch(src, /new BroadcastChannel/);
  });

  it("content/main.js returns AbortController-backed destroy() and supports setTranslationArea & SW configUpdated", () => {
    const src = fs.readFileSync(path.join(WORKSPACE, "content/main.ts"), "utf8");
    assert.match(src, /new AbortController\(\)/);
    assert.match(src, /return function destroy\(\)/);
    assert.match(src, /case "setTranslationArea":/);
    assert.match(src, /case "configUpdated":/);
    assert.match(src, /detachEditStoreListener/);
    assert.match(src, /chrome\.runtime\?\.onMessage\?\.removeListener/);
  });
});
