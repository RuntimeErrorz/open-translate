import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";

const ROOT = path.resolve(import.meta.dirname, "..");

// 1. Verify manifest.json (and built dist/manifest.json when present)
console.log("1. Checking manifest.json and referenced files...");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
assert.equal(manifest.manifest_version, 3);

const checkManifestAssets = (baseDir, mf, { allowTsSource = false } = {}) => {
  const paths = [
    ...Object.values(mf.icons || {}),
    mf.action?.default_popup,
    mf.background?.service_worker,
    mf.side_panel?.default_path,
    mf.options_page,
    ...(mf.declarative_net_request?.rule_resources || []).map((r) => r.path),
    ...(mf.content_scripts || []).flatMap((cs) => cs.js || []),
    ...(mf.web_accessible_resources || []).flatMap((w) => w.resources || []),
  ].filter(Boolean);

  for (const rel of paths) {
    const full = path.join(baseDir, rel);
    const tsAlt = allowTsSource && rel.endsWith(".js") ? full.replace(/\.js$/, ".ts") : null;
    assert.ok(
      fs.existsSync(full) || (tsAlt && fs.existsSync(tsAlt)),
      `Missing manifest asset in ${path.basename(baseDir)}: ${rel}`,
    );
    assert.ok(!rel.toLowerCase().includes("subtitle"), `Unexpected subtitle asset: ${rel}`);
    assert.ok(!rel.toLowerCase().includes("epub"), `Unexpected epub asset: ${rel}`);
    assert.ok(!rel.toLowerCase().includes("pdf"), `Unexpected pdf asset: ${rel}`);
    assert.ok(!rel.toLowerCase().includes("image-translator"), `Unexpected manga/image asset: ${rel}`);
  }
  return paths;
};

const declaredPaths = checkManifestAssets(ROOT, manifest, { allowTsSource: true });
const distManifestPath = path.join(ROOT, "dist", "manifest.json");
if (fs.existsSync(distManifestPath)) {
  const distMf = JSON.parse(fs.readFileSync(distManifestPath, "utf8"));
  const distPaths = checkManifestAssets(path.join(ROOT, "dist"), distMf, { allowTsSource: false });
  assert.ok(
    (distMf.web_accessible_resources?.[0]?.resources || []).length <= 4,
    "Bundled dist/manifest.json should minimize exposed web_accessible_resources",
  );
  assert.ok(distPaths.length >= 10);
}
assert.equal(fs.existsSync(path.join(ROOT, "epub")), false, "epub directory should be removed");
assert.equal(fs.existsSync(path.join(ROOT, "pdf")), false, "pdf directory should be removed");
assert.equal(fs.existsSync(path.join(ROOT, "content/image-translator.js")), false, "image-translator.js should be removed");
assert.equal(fs.existsSync(path.join(ROOT, "content/image-translator.ts")), false, "image-translator.ts should be removed");
console.log(`   OK (${declaredPaths.length} manifest paths verified, 0 subtitle/epub/pdf/manga references)`);

// 2. Syntax check every source JS/TS file with node --check
console.log("2. Running syntax checks on all source .js/.ts files...");
const SKIP_DIRS = new Set(["tests", "node_modules", "dist", ".git", ".agents", "_metadata"]);
function walkSourceModules(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkSourceModules(p));
    else if (ent.name.endsWith(".js") || ent.name.endsWith(".ts")) out.push(p);
  }
  return out;
}
const sourceFiles = walkSourceModules(ROOT);
let checkedTsCount = 0;
for (const file of sourceFiles) {
  if (file.endsWith(".js")) {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } else if (file.endsWith(".ts") && !file.endsWith(".d.ts")) {
    const src = fs.readFileSync(file, "utf8");
    stripTypeScriptTypes(src, { mode: "strip" });
    checkedTsCount += 1;
  }
}
const tsCount = sourceFiles.filter((f) => f.endsWith(".ts")).length;
console.log(`   OK (${sourceFiles.length - tsCount} JS + ${checkedTsCount}/${tsCount} TS source files syntax-checked)`);

// 3. Test shared/constants.js
console.log("3. Testing shared/constants.js...");
const { matchUrlPattern, findSiteRule, mergeConfig } = await import("../shared/constants.ts");
assert.equal(matchUrlPattern("https://en.wikipedia.org/wiki/AI", ["*.wikipedia.org"]), true);
assert.equal(matchUrlPattern("https://example.com", ["*.wikipedia.org"]), false);
assert.equal(findSiteRule("https://github.com/org/repo")?.id, "github");
const merged = mergeConfig({ activeProvider: "deepseek", providers: { deepseek: { apiKey: "sk-test" } } });
assert.equal(merged.activeProvider, "deepseek");
assert.equal(merged.providers.deepseek.apiKey, "sk-test");
assert.equal(merged.providers.deepseek.model, "deepseek-chat");
assert.ok(merged.providers.openai.apiUrl);
console.log("   OK");

// 4. Test shared/pii-guard.ts
console.log("4. Testing shared/pii-guard.ts...");
const { maskPiiText, restorePiiText } = await import("../shared/pii-guard.ts");
const sample = "Contact alice@example.com with key sk-abcdef1234567890xyz from 192.168.1.42 or call 415-555-0199.";
const { maskedText, tokens } = maskPiiText(sample);
assert.equal(tokens.length, 4);
assert.ok(!maskedText.includes("alice@example.com"));
assert.ok(!maskedText.includes("sk-abcdef1234567890xyz"));
assert.ok(!maskedText.includes("192.168.1.42"));
assert.ok(!maskedText.includes("415-555-0199"));
const translatedMock = maskedText.replace("Contact", "联系").replace("with key", "使用密钥");
const restored = restorePiiText(translatedMock, tokens);
assert.ok(restored.includes("alice@example.com"));
assert.ok(restored.includes("sk-abcdef1234567890xyz"));
assert.ok(restored.includes("192.168.1.42"));
assert.ok(restored.includes("415-555-0199"));
console.log("   OK");

// 5. Test background/crypto.js (PBKDF2 + AES-256-GCM)
console.log("5. Testing background/crypto.js...");
const { encryptConfigSecrets, decryptConfigSecrets } = await import("../background/crypto.ts");
const cfgToEncrypt = mergeConfig({ providers: { openai: { apiKey: "sk-secret-9999" } } });
const encrypted = await encryptConfigSecrets(cfgToEncrypt, "my-strong-pass");
assert.ok(encrypted.providers.openai.apiKey.startsWith("bf_aes_"));
assert.notEqual(encrypted.providers.openai.apiKey, "sk-secret-9999");
const decrypted = await decryptConfigSecrets(encrypted, "my-strong-pass");
assert.equal(decrypted.providers.openai.apiKey, "sk-secret-9999");
await assert.rejects(() => decryptConfigSecrets(encrypted, "wrong-pass"));
console.log("   OK");

// 6. Test background/permit-gate.js
console.log("6. Testing background/permit-gate.js...");
const { PermitGate } = await import("../background/permit-gate.ts");
const gate = new PermitGate();
const o1 = await gate.acquire("openai", { limit: 1, tabId: 42 });
let secondResolved = false;
const p2 = gate.acquire("openai", { limit: 1, tabId: 99 }).then((id) => {
  secondResolved = true;
  return id;
});
await new Promise((r) => setTimeout(r, 20));
assert.equal(secondResolved, false);
assert.equal(gate.snapshot()[0].waiting, 1);
gate.releaseTab(42); // Should free o1 and wake p2!
const o2 = await p2;
assert.equal(secondResolved, true);
gate.release("openai", o2);
assert.equal(gate.snapshot()[0].inFlight, 0);
console.log("   OK");

// 7. Test background/providers.js prompt & batch splitting
console.log("7. Testing background/providers.js...");
const { buildLlmPrompts, splitBatchResult } = await import("../background/providers.ts");
const pBuilt = buildLlmPrompts(["Hello LLM", "Second line"], {}, {
  to: "zh-CN",
  glossary: [{ source: "LLM", target: "大语言模型" }],
});
assert.equal(pBuilt.isBatch, true);
assert.ok(pBuilt.systemPrompt.includes("大语言模型"));
assert.ok(pBuilt.userPrompt.includes("%%%"));
assert.deepEqual(splitBatchResult("你好大语言模型\n%%%\n第二行", 2), ["你好大语言模型", "第二行"]);
assert.equal(splitBatchResult("Missing separator", 2), null);
console.log("   OK");

// 8. Test content/main.js matchesShortcut
console.log("8. Testing content/main.js matchesShortcut...");
const { matchesShortcut } = await import("../content/main.ts");
assert.equal(matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, code: "KeyQ", key: "q" }, "Alt+Q"), true);
assert.equal(matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, code: "KeyA", key: "a" }, "Alt+Q"), false);
assert.equal(matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: true, metaKey: false, code: "KeyT", key: "T" }, "Alt+Shift+T"), true);
console.log("   OK");

// 9. Test same-language skip, Liquipedia flex/icon descent, Token-level structural in-place replacement, Shadow DOM & 30+ site rules
console.log("9. Testing Token-level in-place mapper, Shadow DOM, and 30+ site rules...");
const {
  isAlreadyTargetLanguage,
  shouldDescendIntoChildren,
  collectTranslatableElements,
  renderTranslatedIntoFragment,
  serializeInlineHtml,
} = await import("../content/dom-walker.ts");
const { applyInPlaceTextReplacement, revertInPlaceTextReplacement, pairTextNodesStructurally } = await import("../content/inplace-mapper.ts");
const { BUILTIN_SITE_RULES } = await import("../shared/site-rules.ts");

assert.ok(BUILTIN_SITE_RULES.length >= 30, `Expected >= 30 built-in site rules, got ${BUILTIN_SITE_RULES.length}`);
assert.equal(findSiteRule("https://liquipedia.net/fighters/Main_Page")?.id, "liquipedia");
assert.equal(
  findSiteRule("https://liquipedia.net/fighters/Main_Page", [{ id: "custom-lp", matches: ["liquipedia.net"] }])?.id,
  "custom-lp"
);

assert.equal(isAlreadyTargetLanguage("这是一段中文内容，目标语言为中文时应自动跳过", "zh-CN"), true);
assert.equal(isAlreadyTargetLanguage("This is an English paragraph to translate.", "zh-CN"), false);
assert.equal(isAlreadyTargetLanguage("これは日本語のテキストです", "zh-CN"), false);
assert.equal(isAlreadyTargetLanguage("これは日本語のテキストです", "ja"), true);
assert.equal(isAlreadyTargetLanguage("한국어 문장입니다", "ko"), true);
assert.equal(isAlreadyTargetLanguage("This is a complete English sentence with common words.", "en"), true);

// Minimal DOM mock with appendChild / createElement / createDocumentFragment / shadowRoot
function mkText(value, parent = null) {
  return {
    nodeType: 3,
    nodeValue: value,
    get textContent() { return this.nodeValue; },
    isConnected: true,
    parentElement: parent,
    get parentNode() { return this.parentElement; },
    remove() {
      if (this.parentElement) {
        this.parentElement.childNodes = this.parentElement.childNodes.filter((n) => n !== this);
        this.parentElement = null;
      }
      this.isConnected = false;
    },
  };
}
function mkEl(tag, children = [], attrs = {}, connected = true) {
  const attrMap = new Map(Object.entries(attrs));
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    childNodes: [],
    shadowRoot: null,
    style: {},
    ownerDocument: null,
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); },
    get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(""); },
    set textContent(v) { this.childNodes = v ? [mkText(String(v), this)] : []; },
    get title() { return attrMap.get("title") || ""; },
    set title(v) { attrMap.set("title", String(v)); },
    set className(v) { attrMap.set("class", String(v)); },
    get className() { return attrMap.get("class") || ""; },
    parentElement: null,
    get parentNode() { return this.parentElement; },
    isConnected: connected,
    isContentEditable: false,
    classList: {
      contains: (cls) => String(attrMap.get("class") || "").split(/\s+/).includes(cls),
    },
    closest: (sel) => {
      let cur = el;
      while (cur) {
        if (cur.matches?.(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    matches: (sel) => {
      for (const part of String(sel).split(",").map((s) => s.trim())) {
        if (!part) continue;
        if (part.startsWith(".") && el.classList.contains(part.slice(1))) return true;
        if (part.startsWith("[") && part.endsWith("]")) {
          const inner = part.slice(1, -1).split("=")[0].trim();
          if (inner && attrMap.has(inner)) return true;
        }
        if (part.toUpperCase() === el.tagName) return true;
      }
      return false;
    },
    contains: (target) => {
      let cur = target;
      while (cur) {
        if (cur === el) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const out = [];
      const walkAll = (n) => {
        for (const c of n.children || []) {
          if (c.matches?.(sel)) out.push(c);
          walkAll(c);
        }
      };
      walkAll(el);
      return out;
    },
    hasAttribute: (k) => attrMap.has(k),
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
    setAttribute: (k, v) => attrMap.set(k, String(v)),
    removeAttribute: (k) => attrMap.delete(k),
    remove() {
      if (this.parentElement) {
        this.parentElement.childNodes = this.parentElement.childNodes.filter((n) => n !== this);
        this.parentElement = null;
      }
      this.isConnected = false;
    },
    cloneNode(deep = false) {
      const clonedChildren = deep
        ? this.childNodes.map((c) => (c.nodeType === 3 ? mkText(c.nodeValue) : c.cloneNode(true)))
        : [];
      return mkEl(this.tagName, clonedChildren, Object.fromEntries(attrMap.entries()), false);
    },
    insertBefore(newNode, refNode) {
      const nodes = newNode.nodeType === 11 ? [...newNode.childNodes] : [newNode];
      const idx = refNode ? this.childNodes.indexOf(refNode) : this.childNodes.length;
      const insertAt = idx >= 0 ? idx : this.childNodes.length;
      nodes.forEach((n, offset) => {
        n.parentElement = this;
        n.isConnected = this.isConnected;
        this.childNodes.splice(insertAt + offset, 0, n);
      });
      return newNode;
    },
    replaceChild(newNode, oldNode) {
      const idx = this.childNodes.indexOf(oldNode);
      if (idx < 0) return oldNode;
      const nodes = newNode.nodeType === 11 ? [...newNode.childNodes] : [newNode];
      nodes.forEach((n) => {
        n.parentElement = this;
        n.isConnected = this.isConnected;
      });
      this.childNodes.splice(idx, 1, ...nodes);
      oldNode.parentElement = null;
      return oldNode;
    },
    appendChild(child) {
      if (child.nodeType === 11) {
        for (const c of [...child.childNodes]) this.appendChild(c);
        return child;
      }
      child.parentElement = this;
      if (this.isConnected) child.isConnected = true;
      this.childNodes.push(child);
      return child;
    },
  };
  el.ownerDocument = mockDoc;
  for (const c of children) el.appendChild(c);
  return el;
}
const mockDoc = {
  createElement: (tag) => mkEl(tag, [], {}, false),
  createTextNode: (t) => mkText(t),
  createDocumentFragment: () => ({
    nodeType: 11,
    childNodes: [],
    appendChild(c) { this.childNodes.push(c); return c; },
  }),
};

// A) Liquipedia row: <li><img/><a class="name">CPT 2026 WW: US Midwest</a><span class="date">Dec 6</span></li>
const imgIcon = mkEl("img", [], { src: "cpt.png" });
const titleText = mkText("CPT 2026 WW: US Midwest");
const titleLink = mkEl("a", [titleText], { href: "/cpt" });
const dateText = mkText("Dec 6");
const dateSpan = mkEl("span", [dateText], { class: "date" });
const rowLi = mkEl("li", [imgIcon, titleLink, dateSpan]);

assert.equal(shouldDescendIntoChildren(rowLi), true);
assert.deepEqual(collectTranslatableElements(rowLi, null, "zh-CN"), [titleLink, dateSpan]);

const bTitle = applyInPlaceTextReplacement(titleLink, "CPT 2026 WW: 美国中西部", [], "zh-CN", mockDoc);
const bDate = applyInPlaceTextReplacement(dateSpan, "12月6日", [], "zh-CN", mockDoc);
assert.equal(titleText.nodeValue, "CPT 2026 WW: 美国中西部");
assert.equal(dateText.nodeValue, "12月6日");
assert.equal(titleLink.getAttribute("lang"), "zh-CN");
assert.equal(titleLink.getAttribute("data-bf-translation-only"), "1");
assert.equal(rowLi.children[0], imgIcon);

revertInPlaceTextReplacement(titleLink, bTitle);
revertInPlaceTextReplacement(dateSpan, bDate);
assert.equal(titleText.nodeValue, "CPT 2026 WW: US Midwest");
assert.equal(dateText.nodeValue, "Dec 6");
assert.equal(titleLink.getAttribute("lang"), null);
assert.equal(titleLink.getAttribute("data-bf-translation-only"), null);

// B) Token-level structural in-place replacement on rich inline paragraph:
//    <p>Read <a href="/docs">the API docs</a> and <strong>try</strong> it now.</p>
const pT0 = mkText("Read ");
const aT = mkText("the API docs");
const aEl = mkEl("a", [aT], { href: "/docs" });
const pT1 = mkText(" and ");
const strongT = mkText("try");
const strongEl = mkEl("strong", [strongT]);
const pT2 = mkText(" it now.");
const richP = mkEl("p", [pT0, aEl, pT1, strongEl, pT2]);

const tagMap = [
  { tag: "a", attrs: { href: "/docs" }, originalEl: aEl },
  { tag: "strong", attrs: {}, originalEl: strongEl },
];
const richBackup = applyInPlaceTextReplacement(
  richP,
  '阅读 <span id="0">API 文档</span> 并 <span id="1">尝试</span> 立即使用。',
  tagMap,
  "zh-CN",
  mockDoc
);
assert.equal(richBackup.mode, "structural-inplace");
assert.equal(pT0.nodeValue, "阅读 ");
assert.equal(aT.nodeValue, "API 文档");
assert.equal(pT1.nodeValue, " 并 ");
assert.equal(strongT.nodeValue, "尝试");
assert.equal(pT2.nodeValue, " 立即使用。");
// Revert restores every single original TextNode losslessly!
revertInPlaceTextReplacement(richP, richBackup);
assert.equal(aT.nodeValue, "the API docs");
assert.equal(strongT.nodeValue, "try");

// E) Regression test: container with hidden <ul>/<li> children (Wikipedia language menu) MUST NOT be swallowed!
const hiddenLi1 = mkEl("li", [mkEl("a", [mkText("Español")])]);
const hiddenLi2 = mkEl("li", [mkEl("a", [mkText("Türkçe")])]);
const hiddenUl = mkEl("ul", [hiddenLi1, hiddenLi2]);
hiddenUl.hidden = true;
const langDropdown = mkEl("div", [hiddenUl]);
assert.equal(shouldDescendIntoChildren(langDropdown), true);
assert.deepEqual(collectTranslatableElements(langDropdown, null, "zh-CN"), []);

// F) Regression test: malformed/stray placeholder tags MUST NEVER leak onto DOM!
const strayFrag = renderTranslatedIntoFragment(
  '<t97>西班牙语</t9 7><span id="0">链接</span><t100>尾巴</t101>',
  [{ tag: "a", attrs: { href: "/es" } }],
  mockDoc
);
const strayText = strayFrag.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join("");
assert.equal(strayText, "西班牙语链接尾巴");
assert.ok(!strayText.includes("<t"));
assert.ok(!strayText.includes("</t"));

// G) Verify high-speed Google batch config (aligned with 1.35.4 maxTextLength=1800, maxTextGroupLength=50)
const defaultCfg = mergeConfig(null);
assert.equal(defaultCfg.providers["google-free"].batchSize, 50);
assert.equal(defaultCfg.providers["google-free"].maxCharsPerBatch, 1800);
assert.equal(defaultCfg.providers["google-free"].minIntervalMs, 0);

// H) Regression test: Wikipedia Vector TOC hidden `.vector-toc-numb` MUST NOT swallow translation!
const tocNumText = mkText("1");
const tocNumSpan = mkEl("span", [tocNumText], { class: "vector-toc-numb" });
tocNumSpan.hidden = true;
const tocTitleText = mkText("Background");
const tocTitleSpan = mkEl("span", [tocTitleText]);
const tocDiv = mkEl("div", [tocNumSpan, tocTitleSpan], { class: "vector-toc-text" });
const tocBackup = applyInPlaceTextReplacement(tocDiv, "背景", [], "zh-CN", mockDoc);
assert.equal(tocNumText.nodeValue, "1", "Hidden TOC number must stay untouched");
assert.equal(tocTitleText.nodeValue, "背景", "Visible TOC label must receive translation");
revertInPlaceTextReplacement(tocDiv, tocBackup);
assert.equal(tocTitleText.nodeValue, "Background");

// I) Regression test: Wikipedia nested inline HTML + stayOriginal `.reference` -> valid nested <span id="N"> (ZERO nested <a>!)
const wpT0 = mkText("The ");
const wpBoldT = mkText("Nobel Prize in Physics");
const wpBold = mkEl("b", [wpBoldT]);
const wpT1 = mkText(" (");
const wpSwT = mkText("Swedish");
const wpSwA = mkEl("a", [wpSwT], { href: "/wiki/Swedish" });
const wpSwWrap = mkEl("span", [wpSwA], { class: "lang" });
const wpT2 = mkText(") is an annual award");
const wpRefT = mkText("[1]");
const wpRef = mkEl("sup", [wpRefT], { class: "reference" });
const wpP = mkEl("p", [wpT0, wpBold, wpT1, wpSwWrap, wpT2, wpRef]);
const wpRule = findSiteRule("https://en.wikipedia.org/wiki/Nobel_Prize_in_Physics");
const wpFilter = { excludeSelectors: wpRule.excludeSelectors, stayOriginalSelectors: wpRule.stayOriginalSelectors };
const wpSer = serializeInlineHtml(wpP, wpFilter);
assert.ok(!wpSer.serializedText.includes("<a "), "Must NEVER emit <a i=...> placeholders");
assert.ok(wpSer.serializedText.includes('<span id="0">Nobel Prize in Physics</span>'));
assert.ok(wpSer.serializedText.includes('translate="no"'), "stayOriginal .reference must emit atomic placeholder");
const wpTranslated =
  '该 <span id="0">诺贝尔物理学奖</span>（<span id="2"><span id="1">瑞典语</span></span>）是一项年度奖项<span id="3" translate="no"></span>';
const wpBackup = applyInPlaceTextReplacement(wpP, wpTranslated, wpSer.tagMap, "zh-CN", mockDoc, wpFilter);
assert.equal(wpBackup.mode, "structural-inplace");
assert.equal(wpBoldT.nodeValue, "诺贝尔物理学奖");
assert.equal(wpSwT.nodeValue, "瑞典语");
assert.equal(wpRefT.nodeValue, "[1]", "Citation [1] must remain untouched");
revertInPlaceTextReplacement(wpP, wpBackup);
assert.equal(wpBoldT.nodeValue, "Nobel Prize in Physics");
assert.equal(wpSwT.nodeValue, "Swedish");

// J) Regression test: Literal < and & characters escaped for format=html and unescaped when plain
const mathInlineP = mkEl("p", [mkText("A & B where x < y in "), mkEl("b", [mkText("Physics")])]);
const mathSer = serializeInlineHtml(mathInlineP);
assert.ok(mathSer.serializedText.includes("A &amp; B where x &lt; y"), "Must HTML-escape & and < when rich tags exist");
const mathPlainP = mkEl("p", [mkText("A & B where x < y")]);
assert.equal(serializeInlineHtml(mathPlainP).serializedText, "A & B where x < y");

// K) Regression test: Liquipedia `.flag` + `<a>Punk</a>` table cell keeps flag intact
const flagImg = mkEl("img", [], { src: "us.png" });
const flagSpan = mkEl("span", [flagImg], { class: "flag" });
const playerText = mkText("Punk");
const playerLink = mkEl("a", [playerText], { href: "/fighters/Punk" });
const lpCell = mkEl("td", [flagSpan, mkText(" "), playerLink]);
const lpRule = findSiteRule("https://liquipedia.net/fighters/Main_Page");
assert.equal(shouldDescendIntoChildren(lpCell), true);
const lpTargets = collectTranslatableElements(lpCell, lpRule, "zh-CN");
assert.deepEqual(lpTargets, [playerLink]);
applyInPlaceTextReplacement(playerLink, "朋克", [], "zh-CN", mockDoc, {
  excludeSelectors: lpRule.excludeSelectors,
  stayOriginalSelectors: lpRule.stayOriginalSelectors,
});
assert.equal(playerText.nodeValue, "朋克");
assert.equal(lpCell.children[0], flagSpan);

// C) Length-Order Inversion Guard detects swapped unequal-length slots
const invSrc = [mkText("A very long introductory clause with over thirty characters here"), mkText("Hi")];
const invTgt = [mkText("短"), mkText("一段非常长非常长非常长非常长非常长的中文翻译句子在这里")];
const invRes = pairTextNodesStructurally(invSrc, invTgt, richP, richP);
assert.equal(invRes.ok, false);
assert.equal(invRes.reason, "length-order-inversion");

// D) Open Shadow DOM traversal (e.g. Reddit shreddit-comment)
const shadowP = mkEl("p", [mkText("Hello from inside an open shadow root!")]);
const hostComp = mkEl("shreddit-comment");
hostComp.shadowRoot = { children: [shadowP] };
let seenShadow = false;
const shadowFound = collectTranslatableElements(hostComp, null, "zh-CN", {
  onShadowRoot: () => { seenShadow = true; },
});
assert.equal(seenShadow, true);
assert.deepEqual(shadowFound, [shadowP]);
console.log("   OK");

// 10. Test Scene Routing, Bing Free, AI Experts smart matching, Multi-Glossary CSV, and Input Box slash commands
console.log("10. Testing Scene Routing, AI Experts, Multi-Glossary CSV, and Input Box commands...");
assert.equal(defaultCfg.providers["bing-free"].type, "bing-free");
const { resolveSceneProviderId } = await import("../shared/constants.ts");
assert.equal(resolveSceneProviderId(defaultCfg, "selection"), "google-free");
assert.equal(
  resolveSceneProviderId(mergeConfig({ sceneServices: { selection: "bing-free" } }), "selection"),
  "bing-free"
);

const {
  resolveActiveExpert,
  collectActiveGlossaryEntries,
  parseGlossaryCsv,
  serializeGlossaryCsv,
} = await import("../shared/ai-experts.ts");
const { parseInputCommand } = await import("../content/input-translator.ts");

assert.equal(resolveActiveExpert(defaultCfg, "https://arxiv.org/abs/2401.00001", matchUrlPattern).id, "academic");
assert.equal(resolveActiveExpert(defaultCfg, "https://github.com/org/repo", matchUrlPattern).id, "programmer");
assert.equal(resolveActiveExpert(defaultCfg, "https://liquipedia.net/fighters/Main_Page", matchUrlPattern).id, "gaming");

const parsedCsv = parseGlossaryCsv('source,target\n"LLM","大语言模型"\nPrompt,提示词');
assert.equal(parsedCsv.length, 2);
assert.equal(parsedCsv[0].target, "大语言模型");
assert.ok(serializeGlossaryCsv(parsedCsv).includes('"LLM","大语言模型"'));

const glossCfg = mergeConfig({
  builtinGlossaryEnabled: { "builtin-esports": true },
  glossaries: [{ id: "g1", name: "Custom", enabled: true, matches: [], entries: [{ source: "BilingualFlow", target: "双语流" }] }],
});
const lpTerms = collectActiveGlossaryEntries(glossCfg, "https://liquipedia.net/fighters/Main_Page", matchUrlPattern);
assert.ok(lpTerms.some((t) => t.source === "Transfers" && t.target === "转会动态"));
assert.ok(lpTerms.some((t) => t.source === "BilingualFlow" && t.target === "双语流"));

assert.deepEqual(parseInputCommand("/ja 你好世界", defaultCfg), { targetLang: "ja", cleanText: "你好世界" });
assert.deepEqual(parseInputCommand("/法语 早上好", defaultCfg), { targetLang: "fr", cleanText: "早上好" });
assert.deepEqual(parseInputCommand("你好世界", defaultCfg), { targetLang: "en", cleanText: "你好世界" });
assert.deepEqual(parseInputCommand("This is a complete English sentence for the team.", defaultCfg), {
  targetLang: "zh-CN",
  cleanText: "This is a complete English sentence for the team.",
});
assert.deepEqual(parseInputCommand("// 你好世界", defaultCfg), {
  targetLang: "en",
  cleanText: "你好世界",
});
console.log("   OK");

// 11. Test shared/lang.js & shared/i18n.js
console.log("11. Testing shared/lang.js & shared/i18n.js...");
const { detectLang, normalizeLang, isSameLang } = await import("../shared/lang.ts");
const { t, setUiLocaleOverride } = await import("../shared/i18n.ts");
assert.equal(normalizeLang("zh_HK"), "zh-TW");
assert.equal(normalizeLang("pt-BR"), "pt");
assert.equal(detectLang("The quick brown fox jumps over the lazy dog."), "en");
assert.equal(detectLang("Ceci est une phrase dans le navigateur pour la traduction."), "fr");
assert.equal(detectLang("Tiếng Việt là ngôn ngữ chính thức của Việt Nam."), "vi");
assert.equal(detectLang("ภาษาไทยเป็นภาษาราชการของประเทศไทย"), "th");
assert.equal(isSameLang("zh-CN", "zh-TW", []), true);
assert.equal(isSameLang("zh-CN", "zh-TW", [{ from: "zh-CN", to: "zh-TW" }]), false);
setUiLocaleOverride("en");
assert.equal(t("popup.translate"), "Translate Page");
setUiLocaleOverride("ja");
assert.equal(t("popup.translate"), "ページを翻訳");
setUiLocaleOverride("auto");
console.log("   OK");

// 12. Test 260+ Builtin Rules, additional* merging, selectorMatches & validateSiteRules
console.log("12. Testing 260+ Builtin Rules, additional* merge, selectorMatches, validator...");
const { resolveMergedSiteRule, validateSiteRules } = await import("../shared/site-rules.ts");
assert.ok(BUILTIN_SITE_RULES.length >= 200, `Expected >=200 ported rules, got ${BUILTIN_SITE_RULES.length}`);
const mergedSelRule = resolveMergedSiteRule("https://example.org/post", {
  doc: { querySelector: (sel) => (sel === ".vuepress-app" ? {} : null) },
  customRules: [
    {
      id: "vuepress-ext",
      matches: ["*://example.org/*"],
      selectorMatches: [".vuepress-app"],
      additionalExcludeSelectors: [".vp-sidebar"],
    },
  ],
});
assert.ok(mergedSelRule.excludeSelectors.includes(".vp-sidebar"));
assert.ok(mergedSelRule.excludeSelectors.includes(".notranslate"));
assert.equal(validateSiteRules({ matches: ["*://example.com/*"], additionalExcludeSelectors: [".nav"] }).ok, true);
assert.equal(validateSiteRules({ matches: [], excludeRegexps: ["[unclosed"] }).ok, false);
console.log(`   OK (${BUILTIN_SITE_RULES.length} builtin rules verified)`);

// 13. Test MT Providers Suite, Bing HTML v3 parsing, Fallbacks, Refusals & Cache Variant
console.log("13. Testing MT Suite, Bing Edge HTML v3, Failover, Refusals & Cache Variant...");
const { md5, renderBodyTemplate, readJsonPath, supportsLanguagePair, translateWithMtProvider } =
  await import("../background/mt-providers.ts");
const { translateTextsWithMeta, computeTranslationVariant } = await import("../background/providers.ts");
assert.equal(md5("abc"), "900150983cd24fb0d6963f7d28e17f72");
assert.equal(renderBodyTemplate('{"q":{{text}},"to":{{to}}}', { text: 'a "b"', to: "ja" }), '{"q":"a \\"b\\"","to":"ja"}');
assert.equal(readJsonPath({ nested: [{ text: "hola" }] }, "$.nested[0].text"), "hola");
assert.equal(supportsLanguagePair("caiyun", "en", "zh-CN"), true);
assert.equal(supportsLanguagePair("caiyun", "fr", "zh-CN"), false);
assert.deepEqual(
  await translateWithMtProvider("mock", { type: "mock" }, ["Hello"], { to: "zh-CN" }),
  ["[zh-CN] Hello"]
);
// Test fallback failover & refusal filter with temporary mock fallback
const failoverCfg = mergeConfig({
  providers: {
    badPrimary: {
      name: "Bad",
      type: "custom-http",
      url: "http://127.0.0.1:1/unreachable",
      fallbackService: "mock",
    },
  },
});
const fbOut = await translateTextsWithMeta(["Fallback check"], failoverCfg, { providerId: "badPrimary", to: "ja" });
assert.equal(fbOut.providerId, "mock");
assert.deepEqual(fbOut.translations, ["[ja] Fallback check"]);
assert.ok(computeTranslationVariant(defaultCfg, "https://arxiv.org/abs/1", { theme: "ML" }, "openai").includes("exp:academic"));
assert.ok(!computeTranslationVariant(defaultCfg, "https://arxiv.org/abs/1", { theme: "ML" }, "google-free").includes("exp:academic"));
console.log("   OK");

// 14. Test ChatGPT OAuth helpers, Effort clamping, Codex SSE & Remote Rules
console.log("14. Testing ChatGPT OAuth helpers & Remote Rule validation...");
const { decodeJwtClaims, decodeChatgptAccount, clampEffort, parseCodexSseEvent, importCodexCliAuth } =
  await import("../background/chatgpt-oauth.ts");
const { parseRemoteRulePayload } = await import("../background/remote-rules.ts");
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const fakeJwt = `${b64u({ alg: "none" })}.${b64u({
  email: "dev@example.com",
  exp: Math.floor(Date.now() / 1000) + 3600,
  "https://api.openai.com/auth": { chatgpt_account_id: "acct-42", chatgpt_plan_type: "plus" },
})}.sig`;
assert.equal(decodeJwtClaims(fakeJwt).email, "dev@example.com");
assert.equal(decodeChatgptAccount(fakeJwt).accountId, "acct-42");
assert.equal(clampEffort("max", "gpt-5.4-mini"), "xhigh");
assert.equal(clampEffort("max", "gpt-5.6-sol"), "max");
assert.equal(parseCodexSseEvent('{"type":"response.output_text.delta","delta":"你好"}'), "你好");
await assert.rejects(() => importCodexCliAuth("{bad"), /invalid JSON/i);
assert.equal(parseRemoteRulePayload({ rules: [{ matches: ["*://good.dev/*"] }, { matches: [] }] }).length, 1);
console.log("   OK");

// 15. Test Readability scoring, <br> splitting, pre-like lines, repetitive widget guard, Term Highlight & Search Enhancement
console.log("15. Testing Readability, <br> split, pre-like, Term Highlights & Search Enhancement...");
const {
  mainContentScore,
  splitPreLikeText,
  joinPreLikeTranslation,
  shouldSkipRepetitiveWidget,
  expandBrSegmentsIfNeeded,
  collectTranslatableElementsAsync,
} = await import("../content/dom-walker.ts");
const { applyTermHighlightsToElement } = await import("../content/translator.ts");
const { isSingleLookupWord } = await import("../content/selection-translator.ts");
const { getSearchPage, englishSearchUrl, isTargetLanguageQuery } = await import("../content/search-enhancement.ts");

const articleNode = mkEl("article", [
  mkEl("p", [mkText("This article explains software engineering principles across distributed consensus systems in detail.")]),
  mkEl("p", [mkText("Second rich prose paragraph with substantial length and minimal external anchor clutter for testing.")]),
]);
assert.ok(mainContentScore(articleNode) > 30);

const preLines = splitPreLikeText("  # Hello\n\n    world\n");
assert.equal(joinPreLikeTranslation(preLines, ["# 你好", "世界"]), "  # 你好\n\n    世界\n");

const repParent = mkEl("ul", Array.from({ length: 26 }, (_, i) => mkEl("li", [mkText(`Tag${i}`)])));
assert.equal(shouldSkipRepetitiveWidget(repParent.children[0]), true);

const brNode = mkEl("p", [
  mkText("First visual line sentence exceeding limit"),
  mkEl("br"),
  mkText("Second visual line sentence also exceeding limit"),
]);
assert.equal(expandBrSegmentsIfNeeded(brNode, 20), true);
assert.equal(brNode.children.filter((c) => c.classList?.contains("bf-br-segment")).length, 2);

const asyncCollected = await collectTranslatableElementsAsync(articleNode, null, "zh-CN");
assert.equal(asyncCollected.length, 2);

// Lossless AI Refined Term Highlighting + undo() round-trip
const hlText = mkText("Transformer uses Self-Attention mechanism.");
const hlP = mkEl("p", [hlText]);
const hlRes = applyTermHighlightsToElement(hlP, { "Self-Attention": "Self-Attention", Transformer: "Transformer" });
assert.ok(hlRes.count >= 1);
assert.ok(hlP.children.some((c) => c.classList?.contains("bf-term-highlight")));
hlRes.undo();
assert.equal(hlP.childNodes[0], hlText);
assert.equal(hlP.children.length, 0);

assert.equal(isSingleLookupWord("ephemeral"), true);
assert.equal(isSingleLookupWord("two words"), false);

const gPage = getSearchPage(new URL("https://www.google.com/search?q=%E5%88%86%E5%B8%83%E5%BC%8F%E4%B8%80%E8%87%B4%E6%80%A7"));
assert.equal(gPage?.engine, "google");
assert.equal(isTargetLanguageQuery("分布式一致性", "zh-CN"), true);
assert.equal(
  englishSearchUrl(gPage, new URL("https://www.google.com/search?q=x&start=10"), "distributed consensus"),
  "https://www.google.com/search?q=distributed+consensus&hl=en"
);
console.log("   OK");

console.log("16. Testing auto-translate whitelist & overlapping selector boundary guards...");
// Auto-translate whitelist must override <html lang="zh-CN"> UI localization (e.g. X / YouTube / Reddit)
const { shouldAutoTranslatePage } = await import("../content/main.ts");
const autoCfg = mergeConfig({
  targetLanguage: "zh-CN",
  autoTranslateDomains: ["x.com", "youtube.com/", "https://www.reddit.com"],
  userBlockUrls: ["bank.x.com"],
});
const zhDocMock = { documentElement: { lang: "zh-CN" }, body: { textContent: "主页 探索 通知" }, querySelector: () => null };
assert.equal(shouldAutoTranslatePage("https://x.com/home", autoCfg, zhDocMock), true);
assert.equal(shouldAutoTranslatePage("https://m.youtube.com/watch?v=abc", autoCfg, zhDocMock), true);
assert.equal(shouldAutoTranslatePage("https://www.reddit.com/r/MachineLearning/", autoCfg, zhDocMock), true);
assert.equal(shouldAutoTranslatePage("https://bank.x.com/login", autoCfg, zhDocMock), false);
assert.equal(shouldAutoTranslatePage("https://github.com/org/repo", autoCfg, zhDocMock), false);
assert.ok(findSiteRule("https://www.youtube.com/watch?v=1")?.selectors?.length > 0);
assert.ok(findSiteRule("https://x.com/home")?.selectors?.includes("[data-testid='tweetText']"));
assert.ok(findSiteRule("https://sh.reddit.com/r/LocalLLaMA/")?.selectors?.includes("[slot='text-body']"));

// Overlapping selectors & ancestor WALKED_ATTR boundary guard (YouTube double-spinner prevention)
const ytRule = resolveMergedSiteRule("https://www.youtube.com/watch?v=abc");
assert.equal(ytRule.observeUrlChange, true);
assert.ok(ytRule.selectors.includes("h1.ytd-watch-metadata"));
assert.ok(ytRule.excludeSelectors.includes(".ytp-caption-segment"));
assert.ok(ytRule.injectedCss.some((css) => css.includes("h1.ytd-watch-metadata")));
assert.ok(ytRule.injectedCss.some((css) => css.includes(".bf-translate-wrapper")));

const redditRule = findSiteRule("https://www.reddit.com/r/programming/comments/1/test/");
assert.equal(redditRule.observeUrlChange, true);
assert.ok(redditRule.excludeSelectors.includes("faceplate-screen-reader-content"));

const childSpan = mkEl("span", [mkText("Late hydrated comment body inside nested selector.")], { class: "yt-core-attributed-string" });
const commentParent = mkEl("div", [childSpan], { class: "content-text" });
const commentRoot = mkEl("div", [commentParent]);
const overlapRule = { selectors: [".yt-core-attributed-string", ".content-text"] };
const pickedOverlap = await collectTranslatableElementsAsync(commentRoot, overlapRule, "zh-CN");
assert.equal(pickedOverlap.length, 1);

commentParent.setAttribute("data-bf-walked", "1");
const nestedWalkedPicked = await collectTranslatableElementsAsync(childSpan, overlapRule, "zh-CN");
assert.equal(nestedWalkedPicked.length, 0);
console.log("   OK");

console.log("17. Testing globalStyles, likePreSelectors, scheduler, & InputBox toggle...");
// Global styles / initialGlobalAttributes / likePreSelectors / idle scheduler / InputBox master toggle
const { isPreLikeElement, yieldToHostScheduler } = await import("../content/dom-walker.ts");
const { InputBoxTranslator } = await import("../content/input-translator.ts");
assert.equal(typeof yieldToHostScheduler, "function");
await yieldToHostScheduler("background", 50);

assert.equal(ytRule.isTransformPreTagNewLine, true);
assert.ok(ytRule.likePreSelectors.includes("#content-text span"));
assert.equal(ytRule.globalStyles["ytd-expander.ytd-comment-renderer"], "--ytd-expander-max-lines: 1000;");
assert.equal(redditRule.initialGlobalAttributes["a.inset-0"].style, "inset: unset;");
assert.ok(redditRule.globalStyles["[class*='line-clamp']"].includes("unset"));

const ytMergedWithExtra = resolveMergedSiteRule("https://www.reddit.com/r/dev/", {
  customRules: [{ matches: ["reddit.com"], additionalGlobalStyles: { ".custom-box": "max-height: none;" } }],
});
assert.equal(ytMergedWithExtra.globalStyles[".custom-box"], "max-height: none;");
assert.equal(ytMergedWithExtra.initialGlobalAttributes["a.inset-0"].style, "inset: unset;");

const plainMultiComment = mkEl("span", [mkText("First line\nSecond line")]);
const linkedMultiComment = mkEl("span", [mkText("00:15 "), mkEl("a", [mkText("Intro")], { href: "/t" }), mkText("\nPart 2")]);
assert.equal(isPreLikeElement(plainMultiComment, { likePreSelectors: ["span"] }), true);
assert.equal(isPreLikeElement(linkedMultiComment, { likePreSelectors: ["span"] }), false);

const legacyDisabledInputCfg = mergeConfig({ enableTripleSpaceInput: false });
assert.equal(legacyDisabledInputCfg.enableInputTranslation, false);
const prevLoc = globalThis.location;
globalThis.location = { href: "https://github.com/org/repo" };
const inputTester = new InputBoxTranslator(() => {}, () => legacyDisabledInputCfg);
assert.equal(inputTester.isEnabled(legacyDisabledInputCfg), false);
assert.equal(inputTester.isEnabled(mergeConfig({ enableInputTranslation: true })), true);
globalThis.location = prevLoc;
console.log("   OK");

console.log("18. Multi-paragraph HTML newline preservation & X/Twitter rich tweet structure...");
{
  const { encodeHtmlNewlines, decodeHtmlNewlines } = await import("../background/mt-providers.ts");
  const { shouldPreserveElementNewlines, serializeInlineHtml } = await import("../content/dom-walker.ts");
  const { applyInPlaceTextReplacement, revertInPlaceTextReplacement } = await import("../content/inplace-mapper.ts");
  const { translateTexts } = await import("../background/providers.ts");
  const { resolveMergedSiteRule } = await import("../shared/site-rules.ts");

  assert.equal(encodeHtmlNewlines("A\n\nB\r\nC"), "A<br><br>B<br>C");
  assert.equal(
    decodeHtmlNewlines('<span id="0">@Steve</span>第一段。<br><br>第二段。<br />第三段。 &lt;br&gt;'),
    '<span id="0">@Steve</span>第一段。\n\n第二段。\n第三段。 &lt;br&gt;',
  );

  const prevGetComputedStyle = globalThis.getComputedStyle;
  try {
    globalThis.getComputedStyle = (el) => ({ whiteSpace: el?._ws || "normal" });
    const preWrapEl = {
      nodeType: 1,
      tagName: "DIV",
      _ws: "pre-wrap",
      matches: () => false,
      closest: () => null,
      querySelector: () => null,
    };
    assert.equal(shouldPreserveElementNewlines(preWrapEl, null), true);

    const brEl = {
      nodeType: 1,
      tagName: "P",
      _ws: "normal",
      matches: () => false,
      closest: () => null,
      querySelector: (sel) => (sel === "br" ? { tagName: "BR" } : null),
    };
    assert.equal(
      shouldPreserveElementNewlines(brEl, null),
      false,
      "Normal-whitespace elements containing <br> must NOT be treated as pre-whitespace",
    );

    const xRule = resolveMergedSiteRule("https://x.com/RoyPixelAI/status/2131284524415750473");
    assert.equal(xRule.isTransformPreTagNewLine, true);
    assert.equal(xRule.advanceTransformPreTagNewLine, true);
    const tweetMock = {
      nodeType: 1,
      tagName: "DIV",
      _ws: "normal",
      matches: (sel) => sel === "[data-testid='tweetText']" || sel === "[data-testid='tweetText'] *",
      closest: () => null,
      querySelector: () => null,
    };
    assert.equal(shouldPreserveElementNewlines(tweetMock, xRule), true);
  } finally {
    globalThis.getComputedStyle = prevGetComputedStyle;
  }

  // Mock DOM nodes for X-style tweetText with @mention + div.r-xoduu5 + \n\n paragraphs
  const mkText = (v) => ({ nodeType: 3, nodeValue: v, textContent: v });
  const mkEl = (tag, extra = {}) => ({
    nodeType: 1,
    tagName: tag,
    attrs: {},
    hasAttribute: () => false,
    getAttribute(k) { return this.attrs?.[k] ?? null; },
    matches: () => false,
    cloneNode: () => ({ nodeType: 1, tagName: tag, cloneNode: () => ({}) }),
    childNodes: [],
    ...extra,
  });
  const linkA = mkEl("A", {
    attrs: { href: "https://x.com/SteveCortes" },
    childNodes: [mkText("@SteveCortes")],
  });
  const extraDivLink = mkEl("A", {
    attrs: { href: "https://x.com/zerohedge" },
    childNodes: [mkText("@zerohedge")],
  });
  const extraDiv = mkEl("DIV", {
    attrs: { class: "r-xoduu5" },
    matches: (sel) => String(sel).includes("r-xoduu5"),
    childNodes: [extraDivLink],
  });
  const outerSpan = mkEl("SPAN", {
    childNodes: [
      linkA,
      mkText(" "),
      extraDiv,
      mkText(" He is close to Macron.\n\nTogether in June.\n\nDario is waiting."),
    ],
  });
  const tweetRoot = mkEl("DIV", {
    childNodes: [outerSpan],
  });
  const { serializedText, tagMap } = serializeInlineHtml(tweetRoot, {
    preserveNewlines: true,
    extraInlineSelectors: ['[data-testid="tweetText"] div.r-xoduu5'],
  });
  assert.equal(tagMap.length, 2);
  assert.ok(serializedText.includes('<span id="0">@SteveCortes</span>'));
  assert.ok(serializedText.includes('<span id="1">'));
  assert.ok(serializedText.includes("Macron.\n\nTogether in June.\n\nDario is waiting."));

  // Verify Google format=html pipeline encodes \n as <br> on request and restores \n\n on response
  const prevFetch = globalThis.fetch;
  let capturedBody = "";
  try {
    globalThis.fetch = async (url, init) => {
      capturedBody = String(init?.body || "");
      const params = new URLSearchParams(capturedBody);
      assert.equal(new URL(url).searchParams.get("format"), "html");
      const q = params.get("q") || "";
      assert.ok(q.includes("<br><br>"), `Expected <br><br> sent to Google HTML API, got: ${q}`);
      return {
        ok: true,
        status: 200,
        json: async () => ['<span id="0">@SteveCortes</span>他与马克龙关系密切。<br><br>六月一起。<br><br>达里奥在等。 &lt;br&gt;'],
      };
    };
    const out = await translateTexts(
      ['<span id="0">@SteveCortes</span> He is close.\n\nTogether in June.\n\nDario waits.'],
      mergeConfig({ enablePiiMasking: false }),
      { providerId: "google-free", from: "en", to: "zh-CN" },
    );
    assert.equal(
      out[0],
      '<span id="0">@SteveCortes</span>他与马克龙关系密切。\n\n六月一起。\n\n达里奥在等。 <br>',
    );
  } finally {
    globalThis.fetch = prevFetch;
  }

  // Verify fallbackWrapper in inplace-mapper adds bf-preserve-whitespace when translation has \n
  const fakeDoc = {
    createElement(tag) {
      const classes = new Set();
      const el = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        isConnected: true,
        style: {},
        attrs: {},
        children: [],
        childNodes: [],
        className: "",
        parentElement: null,
        classList: {
          add: (...c) => c.forEach((x) => classes.add(x)),
          contains: (c) => classes.has(c),
        },
        setAttribute(k, v) { this.attrs[k] = v; },
        getAttribute(k) { return this.attrs[k] ?? null; },
        hasAttribute(k) { return k in this.attrs; },
        removeAttribute(k) { delete this.attrs[k]; },
        matches: () => false,
        appendChild(ch) {
          if (ch.nodeType === 11) {
            for (const c of ch.children) this.appendChild(c);
            return ch;
          }
          ch.parentElement = this;
          this.children.push(ch);
          this.childNodes.push(ch);
          return ch;
        },
        remove() {},
      };
      return el;
    },
    createDocumentFragment() {
      return {
        nodeType: 11,
        children: [],
        appendChild(c) { this.children.push(c); return c; },
      };
    },
    createTextNode(t) { return { nodeType: 3, isConnected: true, nodeValue: t, textContent: t, parentElement: null }; },
  };
  const fakeEl = fakeDoc.createElement("DIV");
  const origA = fakeDoc.createElement("A");
  origA.attrs.href = "https://x.com/SteveCortes";
  const t1 = fakeDoc.createTextNode("@SteveCortes");
  const t2 = fakeDoc.createTextNode(" First.\n\nSecond.");
  origA.appendChild(t1);
  fakeEl.appendChild(origA);
  fakeEl.appendChild(t2);
  const backup = applyInPlaceTextReplacement(
    fakeEl,
    '查看 <span id="0">@SteveCortes</span> 说的：\n\n第二段。\n\n第三段。',
    [{ tag: "a", attrs: { href: "https://x.com/SteveCortes" }, originalEl: origA }],
    "zh-CN",
    fakeDoc,
  );
  assert.equal(backup.mode, "fallback-inline");
  const innerNode = backup.fallbackWrapper?.children?.[0];
  assert.ok(innerNode?.classList?.contains("bf-preserve-whitespace"));
  revertInPlaceTextReplacement(fakeEl, backup);
  assert.equal(t2.nodeValue, " First.\n\nSecond.");
  console.log("   OK");
}

console.log("19. Universal computed-display inline DIVs & mixed block/inline-run splitting...");
{
  const {
    INLINE_RUN_CLASS,
    isInlineLayoutDiv,
    serializeInlineHtml,
    shouldDescendIntoChildren,
    splitMixedBlockInlineRuns,
    unwrapInlineRuns,
  } = await import("../content/dom-walker.ts");

  const mkNode = (tag, extra = {}) => {
    const classes = new Set();
    const attrs = {};
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      style: {},
      _ws: extra._ws || "normal",
      _display: extra._display || (tag.toUpperCase() === "SPAN" || tag.toUpperCase() === "A" || tag.toUpperCase() === "CODE" ? "inline" : "block"),
      children: [],
      childNodes: [],
      parentElement: null,
      parentNode: null,
      ownerDocument: null,
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        contains: (c) => classes.has(c),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
      },
      set className(v) {
        classes.clear();
        String(v || "").split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      get className() {
        return Array.from(classes).join(" ");
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return k in attrs ? attrs[k] : (extra.attrs?.[k] ?? null); },
      hasAttribute(k) { return k in attrs; },
      removeAttribute(k) { delete attrs[k]; },
      matches: () => false,
      closest: () => null,
      querySelectorAll(sel) {
        if (sel === `.${INLINE_RUN_CLASS}`) {
          const found = [];
          const scan = (n) => {
            for (const c of n.children || []) {
              if (c.classList?.contains(INLINE_RUN_CLASS)) found.push(c);
              scan(c);
            }
          };
          scan(this);
          return found;
        }
        return [];
      },
      appendChild(ch) {
        if (ch.parentNode && ch.parentNode !== this) {
          ch.parentNode.childNodes = ch.parentNode.childNodes.filter((x) => x !== ch);
          if (ch.nodeType === 1) ch.parentNode.children = ch.parentNode.children.filter((x) => x !== ch);
        }
        ch.parentElement = this;
        ch.parentNode = this;
        this.childNodes.push(ch);
        if (ch.nodeType === 1) this.children.push(ch);
        return ch;
      },
      insertBefore(newNode, refNode) {
        if (newNode.parentNode) {
          newNode.parentNode.childNodes = newNode.parentNode.childNodes.filter((x) => x !== newNode);
          if (newNode.nodeType === 1) newNode.parentNode.children = newNode.parentNode.children.filter((x) => x !== newNode);
        }
        newNode.parentElement = this;
        newNode.parentNode = this;
        const idx = this.childNodes.indexOf(refNode);
        if (idx >= 0) this.childNodes.splice(idx, 0, newNode);
        else this.childNodes.push(newNode);
        if (newNode.nodeType === 1) {
          const eIdx = this.children.indexOf(refNode);
          if (eIdx >= 0) this.children.splice(eIdx, 0, newNode);
          else this.children.push(newNode);
        }
        return newNode;
      },
      remove() {
        if (!this.parentNode) return;
        this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this);
        this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
        this.parentNode = null;
        this.parentElement = null;
      },
      get firstChild() { return this.childNodes[0] || null; },
      normalize() {},
      cloneNode() { return { nodeType: 1, tagName: this.tagName, cloneNode: () => ({}) }; },
      get textContent() { return this.childNodes.map((c) => c.nodeType === 3 ? c.nodeValue : c.textContent).join(""); },
      ...extra,
    };
    return node;
  };
  const mkTxt = (v) => ({ nodeType: 3, isConnected: true, nodeValue: v, textContent: v, parentElement: null, parentNode: null });
  const mockDoc = {
    createElement: (tag) => mkNode(tag, { ownerDocument: mockDoc, _display: tag.toUpperCase() === "SPAN" ? "inline" : "block" }),
  };

  const prevCS = globalThis.getComputedStyle;
  try {
    globalThis.getComputedStyle = (el) => ({
      display: el?._display || "block",
      whiteSpace: el?._ws || "normal",
      float: "none",
      position: "static",
      visibility: "visible",
      opacity: "1",
    });

    // 1. Inline-block DIV inside prose with zero site rule is treated as inline!
    const tweetNoRule = mkNode("DIV", { _ws: "pre-wrap", ownerDocument: mockDoc });
    const sp1 = mkNode("SPAN", { ownerDocument: mockDoc });
    const a1 = mkNode("A", { attrs: { href: "/alice" }, ownerDocument: mockDoc });
    a1.appendChild(mkTxt("@Alice"));
    sp1.appendChild(a1);
    const inlineDiv = mkNode("DIV", { _display: "inline-block", ownerDocument: mockDoc });
    const a2 = mkNode("A", { attrs: { href: "/bob" }, ownerDocument: mockDoc });
    a2.appendChild(mkTxt("@Bob"));
    inlineDiv.appendChild(a2);
    const sp2 = mkNode("SPAN", { ownerDocument: mockDoc });
    sp2.appendChild(mkTxt(" First sentence.\n\nSecond paragraph."));
    tweetNoRule.appendChild(sp1);
    tweetNoRule.appendChild(inlineDiv);
    tweetNoRule.appendChild(sp2);

    assert.equal(isInlineLayoutDiv(inlineDiv, tweetNoRule), true);
    assert.equal(shouldDescendIntoChildren(tweetNoRule, []), false);
    const ser = serializeInlineHtml(tweetNoRule, { preserveNewlines: true });
    assert.equal(ser.tagMap.length, 2);
    assert.ok(ser.serializedText.includes('<span id="0">@Alice</span>'));
    assert.ok(ser.serializedText.includes('<span id="1">@Bob</span>'));
    assert.ok(ser.serializedText.includes("First sentence.\n\nSecond paragraph."));

    // 2. Inline-block toolbar buttons WITHOUT prose context still descend independently!
    const toolbar = mkNode("DIV", { ownerDocument: mockDoc });
    const btn1 = mkNode("DIV", { _display: "inline-block", ownerDocument: mockDoc });
    btn1.appendChild(mkTxt("Save"));
    const btn2 = mkNode("DIV", { _display: "inline-block", ownerDocument: mockDoc });
    btn2.appendChild(mkTxt("Cancel"));
    toolbar.appendChild(btn1);
    toolbar.appendChild(btn2);
    assert.equal(isInlineLayoutDiv(btn1, toolbar), false);
    assert.equal(shouldDescendIntoChildren(toolbar, []), true);

    // 3. Mixed block + bare text + inline <code>/<a> wraps runs cleanly and unwraps on restore
    const li = mkNode("LI", { ownerDocument: mockDoc });
    const codeEl = mkNode("CODE", { ownerDocument: mockDoc });
    codeEl.appendChild(mkTxt("flag"));
    const ulChild = mkNode("UL", { ownerDocument: mockDoc });
    const subLi = mkNode("LI", { ownerDocument: mockDoc });
    subLi.appendChild(mkTxt("Nested bullet"));
    ulChild.appendChild(subLi);
    li.appendChild(mkTxt("Parent list text with "));
    li.appendChild(codeEl);
    li.appendChild(mkTxt(" continues"));
    li.appendChild(ulChild);
    li.appendChild(mkTxt(" and trailing conclusion."));

    assert.equal(shouldDescendIntoChildren(li, []), true);
    assert.equal(splitMixedBlockInlineRuns(li, { minTextCount: 2 }), true);
    const runs = li.children.filter((c) => c.classList.contains(INLINE_RUN_CLASS));
    assert.equal(runs.length, 2);
    assert.equal(runs[0].textContent, "Parent list text with flag continues");
    assert.equal(runs[1].textContent, " and trailing conclusion.");

    unwrapInlineRuns(li);
    assert.equal(li.children.filter((c) => c.classList.contains(INLINE_RUN_CLASS)).length, 0);
    assert.equal(li.textContent, "Parent list text with flag continuesNested bullet and trailing conclusion.");
  } finally {
    globalThis.getComputedStyle = prevCS;
  }
  console.log("   OK");
}

console.log("20. 650+ 1.35.4_0 web rule parity, universal hover resolver, & incremental LLM SSE streaming...");
{
  const { BUILTIN_SITE_RULES, resolveMergedSiteRule, validateSiteRules } = await import("../shared/site-rules.ts");
  const {
    isExcludedElement,
    isTranslatableText,
    resolveHoverTranslatableElement,
    serializeInlineHtml,
  } = await import("../content/dom-walker.ts");
  const {
    buildLlmPrompts,
    createIncrementalBatchParser,
    splitBatchResult,
    translateTextsWithMeta,
  } = await import("../background/providers.ts");
  const { mergeConfig } = await import("../shared/constants.ts");

  // 1. Validate cleaned builtin web rules corpus (580+ active non-empty, non-video/subtitle/PDF rules)
  assert.ok(BUILTIN_SITE_RULES.length >= 580, `Expected 580+ clean builtin rules, got ${BUILTIN_SITE_RULES.length}`);
  for (const r of BUILTIN_SITE_RULES) {
    const keys = Object.keys(r || {}).filter((k) => k !== "id" && k !== "matches" && k !== "excludeMatches" && k !== "selectorMatches");
    assert.ok(keys.length > 0, `Rule "${r?.id}" should not be an empty no-op shell`);
  }
  const corpusValidation = validateSiteRules(BUILTIN_SITE_RULES);
  assert.equal(corpusValidation.ok, true, `Corpus errors: ${corpusValidation.errors.join("; ")}`);

  const simpreadRule = resolveMergedSiteRule("https://example.org/post/1", {
    doc: { querySelector: (sel) => (String(sel).includes("simpread") ? {} : null) },
  });
  assert.equal(simpreadRule.id, "simpread");

  const shopeeRule = resolveMergedSiteRule("https://shopee.tw/item/1");
  assert.equal(shopeeRule.excludeTags.includes("PRE"), false);

  const mastodonRule = resolveMergedSiteRule("https://mastodon.social/@dev", {
    doc: { querySelector: (sel) => (sel === "div#mastodon" ? {} : null) },
  });
  assert.ok(mastodonRule.globalAttributes?.["[class='notranslate app-holder']"]);

  const githubRule = resolveMergedSiteRule("https://github.com/org/repo");
  assert.ok(githubRule.excludeSelectors.length >= 40);

  // 2. ignoreRichSelectors & noTranslateRegexp & allowNotranslate
  assert.equal(isTranslatableText("•••", 2, [/•••/]), false);
  const fakePre = {
    nodeType: 1,
    tagName: "DIV",
    isContentEditable: false,
    classList: { contains: (c) => c === "notranslate" },
    getAttribute: () => null,
    closest: () => null,
    matches: () => false,
  };
  assert.equal(isExcludedElement(fakePre, [], [], { allowNotranslate: false }), true);
  assert.equal(isExcludedElement(fakePre, [], [], { allowNotranslate: true }), false);

  const hashA = {
    nodeType: 1,
    tagName: "A",
    attrs: { href: "/hashtag/ai" },
    hasAttribute: () => false,
    getAttribute(k) { return this.attrs[k] ?? null; },
    matches: (sel) => String(sel).includes("hashtag"),
    closest: () => null,
    childNodes: [{ nodeType: 3, nodeValue: "#AI" }],
  };
  const igWrap = {
    nodeType: 1,
    tagName: "DIV",
    hasAttribute: () => false,
    getAttribute: () => null,
    matches: () => false,
    childNodes: [{ nodeType: 3, nodeValue: "Discussion about " }, hashA],
  };
  const igSer = serializeInlineHtml(igWrap, { ignoreRichSelectors: ["a[href^='/hashtag/']"] });
  assert.equal(igSer.tagMap.length, 0);
  assert.equal(igSer.serializedText, "Discussion about #AI");

  // 3. Universal resolveHoverTranslatableElement (custom DIV + Shadow DOM + mouseHoverExcludeSelectors)
  const mkDom = (tag, extra = {}) => ({
    nodeType: 1,
    tagName: tag.toUpperCase(),
    isConnected: true,
    children: [],
    childNodes: [],
    parentElement: null,
    attrs: extra.attrs || {},
    classList: { contains: (c) => (extra.classes || []).includes(c) },
    hasAttribute: (k) => k in (extra.attrs || {}),
    getAttribute: (k) => extra.attrs?.[k] ?? null,
    matches: (sel) => {
      if (extra.id && sel === `#${extra.id}`) return true;
      if (extra.matchesFn) return extra.matchesFn(sel);
      return false;
    },
    closest: extra.closestFn || function (sel) {
      let c = this;
      while (c) {
        if (c.matches?.(sel)) return c;
        c = c.parentElement;
      }
      return null;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getRootNode() { return extra.rootNode || null; },
    get textContent() { return this.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join(""); },
    appendChild(n) {
      n.parentElement = this;
      this.childNodes.push(n);
      if (n.nodeType === 1) this.children.push(n);
      return n;
    },
  });
  const mkT = (v) => ({ nodeType: 3, nodeValue: v, textContent: v });
  const prevHoverCS = globalThis.getComputedStyle;
  try {
    globalThis.getComputedStyle = (el) => ({
      display: el.tagName === "SPAN" ? "inline" : "block",
      whiteSpace: "normal",
      float: "none",
      position: "static",
      visibility: "visible",
      opacity: "1",
    });
    const bodyBox = mkDom("BODY");
    const feedCard = mkDom("DIV", { id: "cardFeed" });
    const tweetDiv = mkDom("DIV", { id: "tweetCard" });
    const innerSpan = mkDom("SPAN");
    innerSpan.appendChild(mkT("Custom div paragraph translatable via hover!"));
    const excludedBadge = mkDom("SPAN", { matchesFn: (s) => s === "#user-name" });
    excludedBadge.appendChild(mkT("Author Name"));
    tweetDiv.appendChild(innerSpan);
    feedCard.appendChild(tweetDiv);
    feedCard.appendChild(excludedBadge);
    bodyBox.appendChild(feedCard);

    assert.equal(resolveHoverTranslatableElement(innerSpan, null), tweetDiv);
    assert.equal(
      resolveHoverTranslatableElement(excludedBadge, { mouseHoverExcludeSelectors: ["#user-name"] }),
      null,
    );
  } finally {
    globalThis.getComputedStyle = prevHoverCS;
  }

  // 4. IncrementalBatchParser + buildLlmPrompts markers + OpenAI/Claude/Gemini SSE streaming + partial recovery
  const streamedEvents = [];
  const parser = createIncrementalBatchParser(2, {
    mode: "markers",
    onItem: (idx, txt) => streamedEvents.push([idx, txt]),
  });
  parser.push("[[p0]]\n第一段完整内容\n");
  assert.deepEqual(streamedEvents, []);
  parser.push("[[p0]]\n第一段完整内容\n[[p1]]\n第二");
  assert.deepEqual(streamedEvents, [[0, "第一段完整内容"]]);
  parser.finalize("[[p0]]\n第一段完整内容\n[[p1]]\n第二段结束\n[[end]]");
  assert.deepEqual(streamedEvents, [
    [0, "第一段完整内容"],
    [1, "第二段结束"],
  ]);
  assert.deepEqual(splitBatchResult("[[p0]]\nA\n[[p1]]\nB\n[[end]]", 2), ["A", "B"]);
  assert.ok(buildLlmPrompts(["A", "B"], {}, { to: "zh-CN", useBatchMarkers: true }).userPrompt.includes("[[p0]]"));

  const mkSseStream = (chunks) =>
    new ReadableStream({
      start(controller) {
        const enc = new TextEncoder();
        for (const c of chunks) controller.enqueue(enc.encode(c));
        controller.close();
      },
    });

  const prevLlmFetch = globalThis.fetch;
  try {
    // OpenAI SSE partial emission + missing slot single fallback recovery
    let openaiCalls = 0;
    const partialOpenai = [];
    globalThis.fetch = async () => {
      openaiCalls += 1;
      if (openaiCalls === 1) {
        return new Response(
          mkSseStream([
            'data: {"choices":[{"delta":{"content":"[[p0]]\\n首段已流式到达\\n[[p1]]\\n"}}]}\n\n',
            "data: [DONE]\n\n",
          ]),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        );
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "补全的第二段" } }] }) };
    };
    const oaiCfg = mergeConfig({
      providers: {
        openai: { apiKey: "test-key", apiUrl: "https://api.example.com/v1/chat/completions", stream: true },
      },
    });
    // Wait: when slot 1 was started as empty `[[p1]]\n` without content, finalize sees slot 1 missing and recovers ONLY slot 1!
    const oaiRes = await translateTextsWithMeta(["First paragraph", "Second paragraph"], oaiCfg, {
      providerId: "openai",
      to: "zh-CN",
      onItem: (idx, text) => partialOpenai.push({ idx, text }),
    });
    assert.equal(openaiCalls, 2);
    assert.deepEqual(oaiRes.translations, ["首段已流式到达", "补全的第二段"]);
    assert.equal(partialOpenai[0].idx, 0);
    assert.equal(partialOpenai[0].text, "首段已流式到达");

    // Claude SSE streaming
    const partialClaude = [];
    globalThis.fetch = async () =>
      new Response(
        mkSseStream([
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"[[p0]]\\n克劳德首段\\n[[p1]]\\n"}}\n\n',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"克劳德次段\\n[[end]]"}}\n\n',
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      );
    const claudeCfg = mergeConfig({ providers: { claude: { apiKey: "test-key", stream: true } } });
    const claudeRes = await translateTextsWithMeta(["First", "Second"], claudeCfg, {
      providerId: "claude",
      to: "zh-CN",
      onItem: (idx, text) => partialClaude.push({ idx, text }),
    });
    assert.deepEqual(claudeRes.translations, ["克劳德首段", "克劳德次段"]);
    assert.equal(partialClaude.length, 2);

    // Gemini SSE streaming
    const partialGemini = [];
    globalThis.fetch = async () =>
      new Response(
        mkSseStream([
          'data: {"candidates":[{"content":{"parts":[{"text":"[[p0]]\\n双子首段\\n[[p1]]\\n"}]}}]}\n\n',
          'data: {"candidates":[{"content":{"parts":[{"text":"双子次段\\n[[end]]"}]}}]}\n\n',
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      );
    const gemCfg = mergeConfig({ providers: { gemini: { apiKey: "test-key", stream: true } } });
    const gemRes = await translateTextsWithMeta(["First", "Second"], gemCfg, {
      providerId: "gemini",
      to: "zh-CN",
      onItem: (idx, text) => partialGemini.push({ idx, text }),
    });
    assert.deepEqual(gemRes.translations, ["双子首段", "双子次段"]);
    assert.equal(partialGemini.length, 2);
  } finally {
    globalThis.fetch = prevLlmFetch;
  }
  console.log("   OK");
}

// 21. Whole-page vs main-area semantics, rule precedence, exact root URL matching, Shadow DOM & zero-rect Web Components
console.log("21. Whole-page vs main-area area semantics, rule precedence, & Reddit search/sidebar parity...");
{
  const { resolveMergedSiteRule, matchUrlPattern } = await import("../shared/site-rules.ts");
  const { collectTranslatableElements, collectTranslatableElementsAsync, isExcludedElement } = await import(
    "../content/dom-walker.ts"
  );

  // A) Exact root URL matching ("https://www.reddit.com/" matches "/" only; "https://www.reddit.com" matches whole origin)
  assert.equal(matchUrlPattern("https://www.reddit.com/", ["https://www.reddit.com/"]), true);
  assert.equal(matchUrlPattern("https://www.reddit.com/search/?q=tokens", ["https://www.reddit.com/"]), false);
  assert.equal(matchUrlPattern("https://www.reddit.com/search/?q=tokens", ["https://www.reddit.com"]), true);

  // B) Official 1.35.4_0 rules must NOT be wiped out by legacy ported-* rules
  const redditSearchRule = resolveMergedSiteRule("https://www.reddit.com/search/?q=most+token+usage+amount&tl=en");
  assert.ok(redditSearchRule.selectors.length >= 35, `Expected >=35 reddit selectors, got ${redditSearchRule.selectors.length}`);
  assert.ok(redditSearchRule.selectors.includes("#search-results-tab-slot"));
  assert.ok(redditSearchRule.selectors.includes("[data-testid='search-post-with-content-preview']"));
  assert.ok(redditSearchRule.selectors.includes("[data-testid='post-title-text']"));
  assert.equal(redditSearchRule.excludeSelectors.includes(".text-neutral-content-weak"), false);
  assert.equal(redditSearchRule.coreExcludeSelectors.includes(".text-neutral-content-weak"), false);
  assert.ok(redditSearchRule.coreExcludeSelectors.includes("faceplate-timeago"));

  const googleSearchRule = resolveMergedSiteRule("https://www.google.com/search?q=open+translate");
  assert.ok(
    googleSearchRule.excludeSelectors.length >= 30,
    `Expected googleSearch excludeSelectors preserved (>=30), got ${googleSearchRule.excludeSelectors.length}`,
  );
  assert.ok(
    googleSearchRule.coreExcludeSelectors.length < googleSearchRule.excludeSelectors.length,
    "coreExcludeSelectors should exclude site chrome selectors in whole-page mode",
  );

  // C) Explicit selectors override soft excludeSelectors (matching official 1.35.4_0 iE)
  const softExcludedNode = {
    nodeType: 1,
    tagName: "A",
    getAttribute: () => null,
    classList: { contains: (c) => c === "text-neutral-content-weak" },
    matches: (sel) => sel === ".text-neutral-content-weak" || sel === "a.text-neutral-content-weak",
    closest: (sel) => (sel === ".text-neutral-content-weak" ? softExcludedNode : null),
  };
  assert.equal(isExcludedElement(softExcludedNode, [".text-neutral-content-weak"], []), true);
  assert.equal(
    isExcludedElement(softExcludedNode, [".text-neutral-content-weak"], [], {
      includeSelectors: ["a.text-neutral-content-weak"],
    }),
    false,
  );

  // D) Whole-page ("all") vs Main-area ("main") on Reddit Homepage (left nav + main feed + right aside w/ Shadow DOM)
  const mkNode = (tag, { attrs = {}, text = "", children = [], shadowChildren = null, rect = null, style = null } = {}) => {
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      attributes: { ...attrs },
      children: [],
      childNodes: [],
      parentElement: null,
      parentNode: null,
      ownerDocument: mockDoc,
      get className() {
        return this.attributes.class || "";
      },
      classList: {
        contains: (c) => (node.attributes.class || "").split(/\s+/).includes(c),
        add: (c) => {
          const set = new Set((node.attributes.class || "").split(/\s+/).filter(Boolean));
          set.add(c);
          node.attributes.class = Array.from(set).join(" ");
        },
      },
      getAttribute: (k) => (k in node.attributes ? node.attributes[k] : null),
      setAttribute: (k, v) => {
        node.attributes[k] = String(v);
      },
      hasAttribute: (k) => k in node.attributes,
      removeAttribute: (k) => {
        delete node.attributes[k];
      },
      get textContent() {
        if (this.childNodes.length) {
          return this.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join("");
        }
        return text;
      },
      get innerText() {
        return this.textContent;
      },
      getBoundingClientRect: () => rect || { width: 200, height: 24, top: 0, left: 0, bottom: 24, right: 200 },
      _style: style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" },
      matches(sel) {
        return sel.split(",").some((part) => {
          const s = part.trim();
          if (s.toUpperCase() === node.tagName) return true;
          if (s.startsWith(".") && node.classList.contains(s.slice(1))) return true;
          const attrMatch = s.match(/^\[([^=\]]+)=(?:'([^']*)'|"([^"]*)"|([^\]]+))\]$/);
          if (attrMatch) {
            const val = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4];
            return node.getAttribute(attrMatch[1]) === val;
          }
          return false;
        });
      },
      closest(sel) {
        let cur = node;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walkQ = (cur) => {
          for (const ch of cur.children || []) {
            if (sel === "*" || ch.matches?.(sel)) out.push(ch);
            walkQ(ch);
          }
        };
        walkQ(node);
        return out;
      },
      querySelector(sel) {
        return node.querySelectorAll(sel)[0] || null;
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === node) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      appendChild(child) {
        child.parentElement = node;
        child.parentNode = node;
        node.childNodes.push(child);
        if (child.nodeType === 1) node.children.push(child);
        return child;
      },
      insertBefore(newChild, refChild) {
        newChild.parentElement = node;
        newChild.parentNode = node;
        const idx = node.childNodes.indexOf(refChild);
        if (idx >= 0) node.childNodes.splice(idx, 0, newChild);
        else node.childNodes.push(newChild);
        if (newChild.nodeType === 1) node.children.push(newChild);
        return newChild;
      },
    };
    if (text) node.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: node, parentNode: node });
    for (const c of children) node.appendChild(c);
    if (shadowChildren) {
      node.shadowRoot = {
        host: node,
        children: shadowChildren,
        querySelectorAll(sel) {
          const out = [];
          const walkS = (list) => {
            for (const ch of list || []) {
              if (sel === "*" || ch.matches?.(sel)) out.push(ch);
              walkS(ch.children);
            }
          };
          walkS(shadowChildren);
          return out;
        },
      };
      for (const sc of shadowChildren) sc.getRootNode = () => node.shadowRoot;
    }
    return node;
  };

  const prevCS21 = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => el?._style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" };
  try {
    const homeNavLink = mkNode("a", { text: "Home" });
    const gamesTitle = mkNode("span", { text: "The Daily Solitaire" });
    const leftNav = mkNode("nav", { children: [homeNavLink, gamesTitle] });

    const feedTitle = mkNode("a", { attrs: { slot: "title" }, text: "Why are there no medium-sized islands in the Pacific?" });
    const timeAgo = mkNode("faceplate-timeago", { text: "7 days ago" });
    const mainFeed = mkNode("main", { children: [feedTitle, timeAgo] });

    const recentHeading = mkNode("h2", { text: "RECENT POSTS" });
    const shadowRecentTitle = mkNode("a", { text: "Anthropic Is Up to Model 7 Internally" });
    const recentWidget = mkNode("recent-posts", { shadowChildren: [shadowRecentTitle] });
    const rightAside = mkNode("aside", { children: [recentHeading, recentWidget] });

    const homePage = mkNode("div", { children: [leftNav, mainFeed, rightAside] });
    const redditHomeRule = resolveMergedSiteRule("https://www.reddit.com/");

    const allFound = await collectTranslatableElementsAsync(homePage, redditHomeRule, "zh-CN", {
      translationArea: "all",
    });
    assert.ok(allFound.includes(homeNavLink), "Whole-page mode must translate short left-sidebar nav item 'Home'");
    assert.ok(allFound.includes(gamesTitle), "Whole-page mode must translate left-sidebar games item");
    assert.ok(allFound.includes(feedTitle), "Whole-page mode must translate center feed post title");
    assert.ok(allFound.includes(recentHeading), "Whole-page mode must translate right-sidebar heading");
    assert.ok(allFound.includes(shadowRecentTitle), "Whole-page mode must translate right-sidebar open Shadow DOM recent post");
    assert.equal(allFound.includes(timeAgo), false, "Whole-page mode must still exclude safety faceplate-timeago");

    const mainFound = await collectTranslatableElementsAsync(homePage, redditHomeRule, "zh-CN", {
      translationArea: "main",
    });
    assert.ok(mainFound.includes(feedTitle), "Main-area mode must translate center feed post title");
    assert.equal(mainFound.includes(homeNavLink), false, "Main-area mode must skip left-sidebar nav");
    assert.equal(mainFound.includes(recentHeading), false, "Main-area mode must skip right-sidebar aside");

    // E) Reddit Search Page: BOTH post title AND post abstract translated in BOTH "all" and "main" modes
    const searchTitle = mkNode("a", {
      attrs: { "data-testid": "post-title-text" },
      text: "How many tokens did the firm actually use?",
    });
    const searchAbstract = mkNode("div", {
      attrs: { class: "text-neutral-content-weak" },
      text: "They claim that, between Jan 1 and Sep 1 this year, the firm used a total of 328 billion tokens.",
    });
    const searchCounter = mkNode("div", {
      attrs: { "data-testid": "search-counter-row" },
      text: "29 votes · 37 comments",
    });
    const searchPreviewUnit = mkNode("div", {
      attrs: { "data-testid": "search-post-with-content-preview" },
      children: [searchTitle, searchAbstract, searchCounter],
    });
    const searchRoot = mkNode("main", { children: [searchPreviewUnit] });

    const searchAll = await collectTranslatableElementsAsync(searchRoot, redditSearchRule, "zh-CN", {
      translationArea: "all",
    });
    assert.ok(searchAll.includes(searchTitle), "Reddit search whole-page mode must collect post title");
    assert.ok(searchAll.includes(searchAbstract), "Reddit search whole-page mode must collect post abstract");
    assert.equal(searchAll.includes(searchCounter), false, "Reddit search must exclude search-counter-row");

    const searchMain = await collectTranslatableElementsAsync(searchRoot, redditSearchRule, "zh-CN", {
      translationArea: "main",
    });
    assert.ok(searchMain.includes(searchTitle), "Reddit search main-area mode must collect post title");
    assert.ok(searchMain.includes(searchAbstract), "Reddit search main-area mode must collect post abstract");
    assert.equal(searchMain.includes(searchCounter), false, "Reddit search main-area mode must exclude search-counter-row");

    // F) Zero-rect inline Web Component wrapping a visible child must still be descended into, while overflow:hidden 0x0 is skipped
    const innerVisibleP = mkNode("p", { text: "Visible child inside zero-rect custom wrapper." });
    const zeroRectWrapper = mkNode("search-telemetry-tracker", {
      children: [innerVisibleP],
      rect: { width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0 },
      style: { display: "inline", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" },
    });
    const hiddenClipP = mkNode("p", { text: "Screen reader hidden text inside clipped box." });
    const clippedZeroBox = mkNode("div", {
      children: [hiddenClipP],
      rect: { width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0 },
      style: { display: "block", visibility: "visible", opacity: "1", overflow: "hidden", overflowY: "hidden" },
    });
    const containerCheck = mkNode("section", { children: [zeroRectWrapper, clippedZeroBox] });
    const zeroRectFound = collectTranslatableElements(containerCheck, null, "zh-CN", { translationArea: "all" });
    assert.ok(zeroRectFound.includes(innerVisibleP), "Must descend through 0x0 overflow:visible custom element wrapper");
    assert.equal(zeroRectFound.includes(hiddenClipP), false, "Must skip 0x0 overflow:hidden container");

    // G) Multilingual paragraphMinWordCount: skips 1-word UI noise in main mode, keeps CJK/Kana & whole-page nav items
    const { countEffectiveWords, isTranslatableText, waitForRuleSelectors } = await import("../content/dom-walker.ts");
    assert.equal(countEffectiveWords("Share"), 1);
    assert.equal(countEffectiveWords("Partager"), 1);
    assert.equal(countEffectiveWords("Поделиться"), 1);
    assert.equal(countEffectiveWords("Hello world"), 2);
    assert.equal(countEffectiveWords("更新"), 2);
    assert.equal(countEffectiveWords("最新ニュース"), 6);
    assert.equal(isTranslatableText("Share", 2, [], 2), false);
    assert.equal(isTranslatableText("Partager", 2, [], 2), false);
    assert.equal(isTranslatableText("Share", 2, [], 1), true);
    assert.equal(isTranslatableText("最新ニュース", 2, [], 2), true);
    assert.equal(isTranslatableText("#OpenSource", 2, [], 1), false);
    assert.equal(isTranslatableText("dev@example.com", 2, [], 1), false);

    const shareBtn = mkNode("button", { text: "Share" });
    const multiWordP = mkNode("p", { text: "How many tokens did the firm use?" });
    const cardWrap = mkNode("div", {
      attrs: { "data-testid": "search-post-with-content-preview" },
      children: [shareBtn, multiWordP],
    });
    const wordRule = {
      selectors: ["[data-testid='search-post-with-content-preview']"],
      paragraphMinTextCount: 2,
      paragraphMinWordCount: 2,
    };
    const mainWordFound = await collectTranslatableElementsAsync(cardWrap, wordRule, "zh-CN", {
      translationArea: "main",
    });
    assert.equal(mainWordFound.includes(shareBtn), false, "Main mode must filter 1-word button when paragraphMinWordCount=2");
    assert.ok(mainWordFound.includes(multiWordP), "Main mode must keep multi-word sentence");
    const allWordFound = await collectTranslatableElementsAsync(cardWrap, wordRule, "zh-CN", {
      translationArea: "all",
    });
    assert.ok(allWordFound.includes(shareBtn), "Whole-page mode must relax paragraphMinWordCount to 1 for UI labels");

    // H) Event-driven waitForRuleSelectors fast-path + Shadow DOM piercing + cancel
    const fastWait = await waitForRuleSelectors(["[data-testid='search-post-with-content-preview']"], {
      root: cardWrap,
      timeoutMs: 200,
    });
    assert.equal(fastWait.matched, true);
    assert.equal(fastWait.timedOut, false);
    const shadowWaitTarget = mkNode("span", { attrs: { "data-testid": "hydrated-shadow" }, text: "Ready" });
    const shadowWaitHost = mkNode("x-hydrated", { shadowChildren: [shadowWaitTarget] });
    const shadowWaitRes = await waitForRuleSelectors(["[data-testid='hydrated-shadow']"], {
      root: shadowWaitHost,
      timeoutMs: 200,
    });
    assert.equal(shadowWaitRes.matched, true, "waitForRuleSelectors must pierce open Shadow DOM");

    // I) Every html[data-bf-theme="..."] rule in content/styles.css must have a matching :host-context(...) Shadow DOM twin
    const stylesCss = fs.readFileSync(path.join(ROOT, "content", "styles.css"), "utf8");
    const htmlThemes = [...new Set([...stylesCss.matchAll(/html\[data-bf-theme="([^"]+)"\]/g)].map((m) => m[1]))];
    assert.ok(htmlThemes.length >= 24, `Expected >=24 themes in styles.css, got ${htmlThemes.length}`);
    for (const themeId of htmlThemes) {
      assert.ok(
        stylesCss.includes(`:host-context(html[data-bf-theme="${themeId}"])`),
        `Shadow DOM :host-context rule missing for theme "${themeId}"`,
      );
    }

    // J) Per-domain wholePageDomains ("all") & mainAreaDomains ("main") resolution + specificity + Options UI wiring
    const { resolveEffectiveTranslationArea, validateSiteRules } = await import("../shared/site-rules.ts");
    const areaCfg = mergeConfig({
      translationArea: "main",
      wholePageDomains: ["reddit.com", "*.example.org"],
      mainAreaDomains: ["https://www.reddit.com/r/*/comments/*", "github.com"],
    });
    assert.equal(resolveEffectiveTranslationArea("https://www.reddit.com/", areaCfg), "all");
    assert.equal(resolveEffectiveTranslationArea("https://www.reddit.com/search/?q=tokens", areaCfg), "all");
    assert.equal(
      resolveEffectiveTranslationArea("https://www.reddit.com/r/LocalLLaMA/comments/123/post/", areaCfg),
      "main",
      "More specific mainAreaDomains URL pattern must override broader wholePageDomains host pattern",
    );
    assert.equal(resolveEffectiveTranslationArea("https://github.com/org/repo", areaCfg), "main");
    assert.equal(resolveEffectiveTranslationArea("https://docs.example.org/guide", areaCfg), "all");
    assert.equal(resolveEffectiveTranslationArea("https://unmatched.dev/", areaCfg), "main");
    assert.equal(resolveEffectiveTranslationArea("https://unmatched.dev/", areaCfg, { translationArea: "all" }), "all");
    assert.equal(resolveEffectiveTranslationArea("https://www.reddit.com/", areaCfg, null, "main"), "main");
    assert.equal(validateSiteRules({ matches: ["example.com"], translationArea: "main" }).ok, true);
    assert.equal(validateSiteRules({ matches: ["example.com"], translationArea: "invalid" }).ok, false);

    const optionsHtml = fs.readFileSync(path.join(ROOT, "options", "options.html"), "utf8");
    assert.ok(/<span class="nav-label"[^>]*>站点规则<\/span>/.test(optionsHtml));
    assert.equal(optionsHtml.includes("站点规则 (650+)"), false);
    assert.ok(optionsHtml.includes('id="wholePageDomains"'));
    assert.ok(optionsHtml.includes('id="mainAreaDomains"'));
  } finally {
    globalThis.getComputedStyle = prevCS21;
  }
  console.log("   OK");
}

// 22. Twitch live chat in main/all modes, emote-mixed atomic chat body, WAI-ARIA role="log", & non-starving MO
console.log("22. Twitch chat main-area/all-area, emote atomicity, ARIA role=log, & non-starving MO...");
{
  const { resolveMergedSiteRule } = await import("../shared/site-rules.ts");
  const {
    collectTranslatableElements,
    collectTranslatableElementsAsync,
    resolveTranslationRoots,
    serializeInlineHtml,
    shouldSkipRepetitiveWidget,
  } = await import("../content/dom-walker.ts");

  const twitchRule = resolveMergedSiteRule("https://www.twitch.tv/whatiskami");
  assert.equal(twitchRule.id, "twitch");
  assert.ok(twitchRule.mainFrameSelector?.includes(".chat-room"), "Twitch rule must include .chat-room in mainFrameSelector");
  assert.ok(twitchRule.excludeSelectors.includes(".persistent-player"), "Twitch rule must keep .persistent-player exclude");
  assert.ok(twitchRule.excludeSelectors.includes(".chat-line__username-container"), "Twitch rule must keep username exclude");
  assert.ok(twitchRule.atomicBlockSelectors.includes("[data-a-target='chat-line-message-body']"), "Twitch chat body must be atomic");
  assert.ok(twitchRule.stayOriginalSelectors.includes(".chat-line__message--emote-button"), "Twitch emotes must stay original");
  assert.equal(resolveMergedSiteRule("https://m.twitch.tv/whatiskami").id, "twitch");

  const mkChatEl = (tag, { attrs = {}, text = "", children = [], rect = null, style = null } = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      childNodes: [],
      children: [],
      parentElement: null,
      parentNode: null,
      isConnected: true,
      style: {},
      _style: style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" },
      _rect: rect || { width: 320, height: 40, top: 0, left: 0, bottom: 40, right: 320 },
      get id() { return attrMap.get("id") || ""; },
      get className() { return attrMap.get("class") || ""; },
      classList: {
        contains: (c) => String(attrMap.get("class") || "").split(/\s+/).includes(c),
        add: (c) => attrMap.set("class", `${attrMap.get("class") || ""} ${c}`.trim()),
      },
      get textContent() {
        return el.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join("");
      },
      get innerText() { return el.textContent; },
      hasAttribute: (k) => attrMap.has(k),
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      removeAttribute: (k) => attrMap.delete(k),
      getBoundingClientRect: () => el._rect,
      matches(sel) {
        for (const rawPart of String(sel).split(",").map((s) => s.trim()).filter(Boolean)) {
          const tokens = rawPart.split(/\s+/);
          const matchSingle = (node, tok) => {
            if (!node || node.nodeType !== 1) return false;
            const tagM = tok.match(/^([a-zA-Z0-9_-]+)/);
            if (tagM && node.tagName !== tagM[1].toUpperCase()) return false;
            for (const m of tok.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
              if (!node.classList.contains(m[1])) return false;
            }
            for (const m of tok.matchAll(/#([a-zA-Z0-9_-]+)/g)) {
              if (node.id !== m[1]) return false;
            }
            for (const m of tok.matchAll(/\[([^\]=]+)(?:=['"]?([^'"\]]+)['"]?)?\]/g)) {
              if (m[2] !== undefined) {
                if (node.getAttribute(m[1]) !== m[2]) return false;
              } else if (!node.hasAttribute(m[1])) {
                return false;
              }
            }
            return true;
          };
          if (!matchSingle(el, tokens[tokens.length - 1])) continue;
          if (tokens.length === 1) return true;
          let cur = el.parentElement;
          let idx = tokens.length - 2;
          while (cur && idx >= 0) {
            if (matchSingle(cur, tokens[idx])) idx -= 1;
            cur = cur.parentElement;
          }
          if (idx < 0) return true;
        }
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children || []) {
            if (ch.matches?.(sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      appendChild(child) {
        child.parentElement = el;
        child.parentNode = el;
        el.childNodes.push(child);
        if (child.nodeType === 1) el.children.push(child);
        return child;
      },
    };
    if (text) el.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: el, parentNode: el, isConnected: true });
    for (const ch of children) el.appendChild(ch);
    return el;
  };

  const prevCS22 = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => el?._style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" };
  try {
    // Build Twitch page DOM: <main> (player + stream title) + <div role="complementary"><aside id="live-page-chat"><div class="stream-chat"><section class="chat-room">
    const playerOverlay = mkChatEl("div", { attrs: { class: "persistent-player" }, text: "Live player status text" });
    const streamTitle = mkChatEl("h2", { text: "Watching pro tournament matches and discussing meta changes today with everyone in stream live commentary and post-game breakdown" });
    const mainCol = mkChatEl("main", { attrs: { class: "twilight-main" }, children: [playerOverlay, streamTitle], rect: { width: 900, height: 700 } });

    const userSpan = mkChatEl("div", { attrs: { class: "chat-line__username-container" }, text: "y247a" });
    const colonSpan = mkChatEl("span", { attrs: { "aria-hidden": "true" }, text: ": ", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const frag1 = mkChatEl("span", { attrs: { class: "text-fragment", "data-a-target": "chat-message-text" }, text: "that play was insane ", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const emoteImg = mkChatEl("img", { attrs: { class: "chat-line__message--emote", alt: "KEKW" }, style: { display: "inline-block", visibility: "visible", opacity: "1" } });
    const emoteWrap = mkChatEl("div", { attrs: { class: "chat-line__message--emote-button" }, children: [emoteImg], style: { display: "inline-block", visibility: "visible", opacity: "1" } });
    const frag2 = mkChatEl("span", { attrs: { class: "text-fragment", "data-a-target": "chat-message-text" }, text: " cant believe he survived", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const mentionSpan = mkChatEl("span", { attrs: { class: "mention-fragment", "data-a-target": "chat-message-mention" }, text: "@whatiskami", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const msgBody = mkChatEl("span", {
      attrs: { "data-a-target": "chat-line-message-body" },
      children: [mentionSpan, frag1, emoteWrap, frag2],
      style: { display: "inline", visibility: "visible", opacity: "1" },
    });
    const noBg = mkChatEl("div", { attrs: { class: "chat-line__no-background" }, children: [userSpan, colonSpan, msgBody] });
    const chatLine = mkChatEl("div", { attrs: { class: "chat-line__message", "data-a-target": "chat-line-message" }, children: [noBg] });
    const logList = mkChatEl("div", { attrs: { role: "log", class: "chat-scrollable-area__message-container" }, children: [chatLine], rect: { width: 340, height: 420 } });
    const chatRoom = mkChatEl("section", { attrs: { class: "chat-room" }, children: [logList], rect: { width: 340, height: 450 } });
    const streamChat = mkChatEl("div", { attrs: { class: "stream-chat" }, children: [chatRoom], rect: { width: 340, height: 490 } });
    const chatAside = mkChatEl("aside", { attrs: { id: "live-page-chat" }, children: [streamChat], rect: { width: 0, height: 490 } });
    const rightCol = mkChatEl("div", { attrs: { class: "right-column", role: "complementary" }, children: [chatAside], rect: { width: 0, height: 490 } });
    const leftNav = mkChatEl("nav", { children: [mkChatEl("a", { text: "Browse Channels" })] });
    const twitchBody = mkChatEl("body", { children: [leftNav, mainCol, rightCol] });
    const twitchDoc = { body: twitchBody, querySelectorAll: (sel) => twitchBody.querySelectorAll(sel) };

    // A) Main-area mode on Twitch must include BOTH <main> and .stream-chat (deduped against nested .chat-room), excluding <nav>
    const mainRoots = resolveTranslationRoots(twitchDoc, twitchRule, "main");
    assert.ok(mainRoots.includes(mainCol), "Twitch main roots must include <main>");
    assert.ok(mainRoots.includes(streamChat), "Twitch main roots must include .stream-chat");
    assert.equal(mainRoots.includes(chatRoom), false, "Nested .chat-room inside .stream-chat must be deduplicated");

    const mainCollected = [];
    for (const r of mainRoots) {
      mainCollected.push(...(await collectTranslatableElementsAsync(r, twitchRule, "zh-CN", { translationArea: "main" })));
    }
    assert.ok(mainCollected.includes(msgBody), "Twitch main-area mode must collect chat-line-message-body as a single atomic unit");
    assert.equal(mainCollected.includes(frag1), false, "Emote-mixed chat body must NOT split into fragments");
    assert.equal(mainCollected.includes(userSpan), false, "Username container must be excluded");
    assert.equal(mainCollected.includes(playerOverlay), false, "Video player must be excluded");

    // B) Serialization + in-place translation-only mapping of emote-mixed + @mention chat body
    //    must preserve exact left-to-right order around stayOriginal mention & emote (never swap halves)
    const ser = serializeInlineHtml(msgBody, {
      excludeSelectors: twitchRule.excludeSelectors,
      stayOriginalSelectors: twitchRule.stayOriginalSelectors,
    });
    assert.ok(ser.serializedText.includes('translate="no"'), "@mention must serialize as stayOriginal placeholder");
    assert.ok(ser.serializedText.includes("that play was insane"), "Text before emote must be serialized");
    assert.ok(ser.serializedText.includes("cant believe he survived"), "Text after emote must be serialized");

    const mockMiniDoc = {
      createElement: (tag) => mkChatEl(tag),
      createTextNode: (t) => ({ nodeType: 3, nodeValue: String(t), parentElement: null, parentNode: null }),
      createDocumentFragment: () => ({
        nodeType: 11,
        childNodes: [],
        children: [],
        appendChild(c) { this.childNodes.push(c); if (c.nodeType === 1) this.children.push(c); return c; },
      }),
    };
    const origAppend = msgBody.appendChild;
    const patchFragAppend = (el) => {
      const base = el.appendChild;
      el.appendChild = (ch) => {
        if (ch?.nodeType === 11) {
          for (const sub of [...ch.childNodes]) el.appendChild(sub);
          return ch;
        }
        return base.call(el, ch);
      };
      return el;
    };
    const prevCreate = mockMiniDoc.createElement;
    mockMiniDoc.createElement = (tag) => patchFragAppend(prevCreate(tag));
    const translatedHtml = '<span id="0" translate="no"></span><span id="1">那波操作太疯狂了 </span><span id="2"> 不敢相信他活了下来</span>';
    const inPlaceBackup = applyInPlaceTextReplacement(msgBody, translatedHtml, ser.tagMap, "zh-CN", mockMiniDoc, {
      excludeSelectors: twitchRule.excludeSelectors,
      stayOriginalSelectors: twitchRule.stayOriginalSelectors,
    });
    assert.equal(inPlaceBackup.mode, "structural-inplace");
    assert.equal(mentionSpan.textContent, "@whatiskami", "@mention must stay untouched");
    assert.equal(frag1.textContent.trim(), "那波操作太疯狂了", "First fragment before emote must receive first translation half");
    assert.equal(frag2.textContent.trim(), "不敢相信他活了下来", "Second fragment after emote must receive second translation half");
    revertInPlaceTextReplacement(msgBody, inPlaceBackup);
    assert.equal(frag1.textContent, "that play was insane ");
    assert.equal(frag2.textContent, " cant believe he survived");
    msgBody.appendChild = origAppend;

    // C) Generic WAI-ARIA role="log" fallback without any site rule (works for any ARIA chat app in main mode)
    const genericRoots = resolveTranslationRoots(twitchDoc, null, "main");
    assert.ok(genericRoots.includes(mainCol), "Generic main roots include <main>");
    assert.ok(genericRoots.includes(logList), "Generic main roots include visible WAI-ARIA role='log' chat pane");

    // D) shouldSkipRepetitiveWidget must NOT skip short chat messages inside role="log" even with 30+ short siblings
    const shortMsgChildren = Array.from({ length: 30 }, (_, idx) =>
      mkChatEl("div", { text: `gg nice ${idx}` }),
    );
    const busyLog = mkChatEl("div", { attrs: { role: "log" }, children: shortMsgChildren });
    assert.equal(shouldSkipRepetitiveWidget(shortMsgChildren[0]), false, "Short chat lines in role='log' must not be skipped as repetitive widgets");
    const nonLogList = mkChatEl("div", { children: Array.from({ length: 30 }, (_, idx) => mkChatEl("span", { text: `tag${idx}` })) });
    assert.equal(shouldSkipRepetitiveWidget(nonLogList.children[0]), true, "Non-log 30-item short badge cloud should still be skipped");
  } finally {
    globalThis.getComputedStyle = prevCS22;
  }
  console.log("   OK");
}

// 23. Visible aria-hidden="true" duplicate-link wrappers (WSJ flexcard abstracts & WCAG card links)
console.log("23. Testing visible aria-hidden='true' card-link abstracts (WSJ) & CSS visual-hiding guards...");
{
  const { resolveMergedSiteRule } = await import("../shared/site-rules.ts");
  const {
    collectTranslatableElementsAsync,
    resolveTranslationRoots,
  } = await import("../content/dom-walker.ts");
  const wsjRule = resolveMergedSiteRule("https://www.wsj.com/");
  const mkWsjEl = (tag, { attrs = {}, text = "", children = [], style = null, rect = { width: 358, height: 34 } } = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: attrs.id || "",
      className: attrs.class || "",
      hidden: Boolean(attrs.hidden),
      isConnected: true,
      parentElement: null,
      parentNode: null,
      children: [],
      childNodes: [],
      _style: style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" },
      getBoundingClientRect: () => rect,
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      hasAttribute: (k) => attrMap.has(k),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      removeAttribute: (k) => attrMap.delete(k),
      classList: {
        contains: (c) => String(attrMap.get("class") || "").split(/\s+/).includes(c),
        add: () => {},
        remove: () => {},
      },
      get textContent() {
        return el.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join("");
      },
      matches(sel) {
        return sel.split(",").map((s) => s.trim()).filter(Boolean).some((s) => {
          if (s.toLowerCase() === el.tagName.toLowerCase()) return true;
          const attrEq = s.match(/^\[([a-z0-9-]+)=['"]?([^'"\]]+)['"]?\]$/i);
          if (attrEq) return el.getAttribute(attrEq[1]) === attrEq[2];
          if (s.startsWith(".")) return el.classList.contains(s.slice(1));
          return false;
        });
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (cur.matches(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (ch.matches(sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      appendChild(child) {
        child.parentElement = el;
        child.parentNode = el;
        el.childNodes.push(child);
        if (child.nodeType === 1) el.children.push(child);
        return child;
      },
    };
    if (text) el.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: el, parentNode: el, isConnected: true });
    for (const ch of children) el.appendChild(ch);
    return el;
  };

  const prevCS23 = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => el?._style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible" };
  try {
    const headlineSpan = mkWsjEl("span", { text: "How a Botched Strike on a U.K. Air Base Signals a New Phase in Iran's Covert War", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const headlineLink = mkWsjEl("a", { attrs: { class: "CardLink" }, children: [headlineSpan], style: { display: "inline", visibility: "visible", opacity: "1" } });
    const headlineH3 = mkWsjEl("h3", { children: [headlineLink], rect: { width: 358, height: 64 } });

    const abstractP = mkWsjEl("p", {
      attrs: { "data-testid": "flexcard-text", class: "css-l79pis" },
      text: "The U.S. is on high alert as Tehran broadens its targets in its campaign against the West.",
      style: { display: "block", visibility: "visible", opacity: "1", overflow: "visible" },
      rect: { width: 358, height: 34 },
    });
    const abstractSpan = mkWsjEl("span", {
      attrs: { class: "css-17x5lw" },
      children: [abstractP],
      style: { display: "flex", visibility: "visible", opacity: "1", overflow: "visible" },
      rect: { width: 358, height: 34 },
    });
    const abstractLink = mkWsjEl("a", {
      attrs: { class: "e1sf124z12 css-1q30lhz-CardLink", "data-fclink": "", "aria-hidden": "true" },
      children: [abstractSpan],
      style: { display: "flex", visibility: "visible", opacity: "1", overflow: "visible" },
      rect: { width: 358, height: 34 },
    });
    const abstractWrap = mkWsjEl("div", { attrs: { class: "css-1f38a5e" }, children: [abstractLink], rect: { width: 358, height: 34 } });

    // Visually hidden elements must still be skipped even without aria-hidden
    const srOnly = mkWsjEl("span", {
      text: "Screen reader only hidden label",
      style: { display: "block", visibility: "visible", opacity: "1", clipPath: "inset(50%)", overflow: "hidden" },
      rect: { width: 1, height: 1 },
    });
    const cvHidden = mkWsjEl("p", {
      text: "Content visibility hidden paragraph",
      style: { display: "block", visibility: "visible", opacity: "1", contentVisibility: "hidden" },
      rect: { width: 300, height: 20 },
    });
    const ariaAndDisplayNone = mkWsjEl("div", {
      attrs: { "aria-hidden": "true" },
      children: [mkWsjEl("p", { text: "Hidden modal copy that must not translate" })],
      style: { display: "none", visibility: "visible", opacity: "1" },
      rect: { width: 0, height: 0 },
    });

    const styledStack = mkWsjEl("div", {
      attrs: { class: "e1sf124z9 css-xgdeql-StyledStack" },
      children: [headlineH3, abstractWrap, srOnly, cvHidden, ariaAndDisplayNone],
      style: { display: "flex", visibility: "visible", opacity: "1" },
      rect: { width: 358, height: 186 },
    });
    const contentsWrap = mkWsjEl("div", {
      children: [styledStack],
      style: { display: "contents", visibility: "visible", opacity: "1" },
      rect: { width: 0, height: 0 },
    });
    const mainEl = mkWsjEl("main", { children: [contentsWrap], rect: { width: 1200, height: 900 } });
    const headerEl = mkWsjEl("header", { children: [mkWsjEl("a", { text: "The Wall Street Journal" })] });
    const wsjBody = mkWsjEl("body", { children: [headerEl, mainEl], rect: { width: 1200, height: 1200 } });
    const wsjDoc = { body: wsjBody, querySelectorAll: (sel) => wsjBody.querySelectorAll(sel) };

    const mainRoots = resolveTranslationRoots(wsjDoc, wsjRule, "main");
    assert.deepEqual(mainRoots, [mainEl], "WSJ main-area root resolves to <main>");

    const collectedMain = await collectTranslatableElementsAsync(mainEl, wsjRule, "zh-CN", { translationArea: "main" });
    assert.ok(collectedMain.includes(headlineH3), "WSJ headline must be collected in main mode");
    assert.ok(collectedMain.includes(abstractP), "WSJ abstract inside visible a[aria-hidden='true'] must be collected in main mode");
    assert.equal(collectedMain.includes(srOnly), false, "clip-path: inset(50%) sr-only label must remain excluded");
    assert.equal(collectedMain.includes(cvHidden), false, "content-visibility: hidden paragraph must remain excluded");
    assert.equal(collectedMain.some((n) => n.textContent.includes("Hidden modal copy")), false, "display: none aria-hidden container must remain excluded");

    const collectedAll = await collectTranslatableElementsAsync(wsjBody, wsjRule, "zh-CN", { translationArea: "all" });
    assert.ok(collectedAll.includes(abstractP), "WSJ abstract inside visible a[aria-hidden='true'] must also be collected in whole-page mode");

    // Verify in-place replacement works cleanly on the WSJ abstract <p> and reverts cleanly
    const backup = applyInPlaceTextReplacement(
      abstractP,
      "随着德黑兰扩大针对西方的袭击目标，美国处于高度戒备状态。",
      [],
      "zh-CN",
      null,
      { excludeSelectors: wsjRule.excludeSelectors },
    );
    assert.equal(abstractP.textContent, "随着德黑兰扩大针对西方的袭击目标，美国处于高度戒备状态。");
    revertInPlaceTextReplacement(abstractP, backup);
    assert.equal(abstractP.textContent, "The U.S. is on high alert as Tehran broadens its targets in its campaign against the West.");

    // Verify site-specific [aria-hidden=true] exclude rules (e.g. WhatsApp) still exclude aria-hidden elements
    const waRule = resolveMergedSiteRule("https://web.whatsapp.com/");
    const waHidden = mkWsjEl("span", { attrs: { "aria-hidden": "true" }, text: "Decorative WhatsApp icon text", style: { display: "inline", visibility: "visible", opacity: "1" } });
    const waBox = mkWsjEl("div", { attrs: { class: "copyable-text" }, children: [waHidden] });
    const waCollected = await collectTranslatableElementsAsync(waBox, waRule, "zh-CN", { translationArea: "main" });
    assert.equal(waCollected.includes(waHidden), false, "Site rules explicitly excluding [aria-hidden=true] (WhatsApp) must still be respected");
  } finally {
    globalThis.getComputedStyle = prevCS23;
  }
  console.log("   OK");
}

// 24. CSS Display Level 3 block-flow, native checkVisibility + display:contents exemption, ancestor opacity:0, & PermitGate priority/abort
console.log("24. Testing Display Level 3 block-flow, ancestor visibility, & PermitGate priority/abort...");
{
  const { isBlockFlowDisplay, isElementVisible, collectTranslatableElementsAsync } = await import("../content/dom-walker.ts");
  const { PermitGate } = await import("../background/permit-gate.ts");

  // A) Non-inline exclusion display check (surpasses 1.35.4_0 BGe + CSS Display Level 3)
  for (const blk of ["block", "flex", "grid", "flow-root", "-webkit-box", "table", "table-caption", "table-header-group", "table-row-group", "table-footer-group", "list-item", "block flex", "block grid"]) {
    assert.equal(isBlockFlowDisplay(blk), true, `${blk} must be recognized as block-flow`);
  }
  for (const inl of ["", "none", "inline", "inline-block", "inline-flex", "inline-grid", "inline-table", "contents", "ruby", "ruby-base", "ruby-text", "math", "inline-math", "inline flex", "inline grid"]) {
    assert.equal(isBlockFlowDisplay(inl), false, `${inl || "(empty)"} must NOT be recognized as block-flow`);
  }

  // B) Ancestor opacity:0 / content-visibility:hidden guard + native checkVisibility with display:contents exemption
  const prevCS24 = globalThis.getComputedStyle;
  const mkVisEl = (tag, { attrs = {}, text = "", children = [], style = {}, rect = { width: 200, height: 24 }, checkVisibility = null } = {}) => {
    const attrMap = new Map(Object.entries(attrs));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: attrs.id || "",
      className: attrs.class || "",
      hidden: Boolean(attrs.hidden),
      isConnected: true,
      parentElement: null,
      parentNode: null,
      children: [],
      childNodes: [],
      _style: { display: "block", visibility: "visible", opacity: "1", overflow: "visible", ...style },
      getBoundingClientRect: () => rect,
      ...(checkVisibility ? { checkVisibility } : {}),
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      hasAttribute: (k) => attrMap.has(k),
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      removeAttribute: (k) => attrMap.delete(k),
      classList: { contains: (c) => String(attrMap.get("class") || "").split(/\s+/).includes(c) },
      get textContent() { return el.childNodes.map((n) => (n.nodeType === 3 ? n.nodeValue : n.textContent)).join(""); },
      matches(sel) {
        return sel.split(",").map((s) => s.trim()).filter(Boolean).some((s) => {
          if (s.startsWith(".")) return el.classList.contains(s.slice(1));
          return s.toLowerCase() === el.tagName.toLowerCase();
        });
      },
      closest(sel) {
        let cur = el;
        while (cur) { if (cur.matches(sel)) return cur; cur = cur.parentElement; }
        return null;
      },
      contains(other) {
        let cur = other;
        while (cur) { if (cur === el) return true; cur = cur.parentElement; }
        return false;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => { for (const ch of n.children || []) { if (ch.matches(sel)) out.push(ch); walk(ch); } };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      appendChild(child) {
        child.parentElement = el;
        child.parentNode = el;
        el.childNodes.push(child);
        if (child.nodeType === 1) el.children.push(child);
        return child;
      },
    };
    if (text) el.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: el, parentNode: el, isConnected: true });
    for (const ch of children) el.appendChild(ch);
    return el;
  };

  globalThis.getComputedStyle = (el) => el?._style || { display: "block", visibility: "visible", opacity: "1", overflow: "visible" };
  try {
    // Selector-targeted child under opacity:0 ancestor must be filtered even though child's own opacity is "1" & rect is non-zero
    const childUnderOpacity0 = mkVisEl("p", { attrs: { class: "target-p" }, text: "Invisible under faded parent overlay" });
    const fadedParent = mkVisEl("div", { children: [childUnderOpacity0], style: { opacity: "0" } });
    const visibleChild = mkVisEl("p", { attrs: { class: "target-p" }, text: "Visible paragraph inside display contents wrapper" });
    // Real Chromium returns false for checkVisibility() on display:contents — must STILL be visible!
    const contentsParent = mkVisEl("div", {
      children: [visibleChild],
      style: { display: "contents" },
      rect: { width: 0, height: 0 },
      checkVisibility: () => false,
    });
    const root24 = mkVisEl("main", { children: [fadedParent, contentsParent] });

    assert.equal(isElementVisible(contentsParent), true, "display: contents wrapper must NOT be rejected even if checkVisibility() returns false");
    assert.equal(isElementVisible(childUnderOpacity0, { checkAncestors: true }), false, "Child under opacity:0 ancestor must be detected as invisible");

    const selectorRule = { selectors: [".target-p"], excludeSelectors: [], stayOriginalSelectors: [] };
    const found = await collectTranslatableElementsAsync(root24, selectorRule, "zh-CN", { translationArea: "main" });
    assert.equal(found.includes(childUnderOpacity0), false, "Selector jump must skip descendants under opacity:0 ancestors");
    assert.equal(found.includes(visibleChild), true, "Selector jump must keep visible descendants inside display:contents");

    // Native checkVisibility() returning false on a regular display:block child hides it immediately
    const nativeHidden = mkVisEl("p", {
      text: "Hidden by native checkVisibility",
      checkVisibility: () => false,
    });
    assert.equal(isElementVisible(nativeHidden), false, "Native checkVisibility() === false must hide non-contents elements");
  } finally {
    globalThis.getComputedStyle = prevCS24;
  }

  // C) PermitGate: high priority preemption + instant AbortSignal cancellation (queue & rate-limit pacing)
  {
    const gate = new PermitGate();
    const order = [];
    const first = await gate.acquire("svc", { limit: 1, minIntervalMs: 0 });

    const pNormal = gate.acquire("svc", { limit: 1, priority: "normal" }).then((o) => { order.push("normal"); return o; });
    const ac = new AbortController();
    const pAborted = gate.acquire("svc", { limit: 1, priority: "normal", signal: ac.signal });
    const pHigh = gate.acquire("svc", { limit: 1, priority: "high" }).then((o) => { order.push("high"); return o; });

    // Abort queued entry immediately
    ac.abort(new Error("user cancelled"));
    await assert.rejects(pAborted, /user cancelled/);
    assert.equal(gate.snapshot()[0].waiting, 2, "Aborted waiter must be immediately removed from queue");

    // Releasing slot must grant high-priority waiter BEFORE normal waiter
    gate.release("svc", first);
    const highOwner = await pHigh;
    assert.deepEqual(order, ["high"], "High-priority interactive request must preempt queued normal batch");
    gate.release("svc", highOwner);
    const normalOwner = await pNormal;
    assert.deepEqual(order, ["high", "normal"]);
    gate.release("svc", normalOwner);

    // Abort during minIntervalMs wait must release acquired slot cleanly (no slot leak)
    const paced1 = await gate.acquire("paced", { limit: 1, minIntervalMs: 120 });
    gate.release("paced", paced1);
    const ac2 = new AbortController();
    const paced2Promise = gate.acquire("paced", { limit: 1, minIntervalMs: 120, signal: ac2.signal });
    setTimeout(() => ac2.abort(new Error("aborted during pacing")), 15);
    await assert.rejects(paced2Promise, /aborted during pacing/);
    const snap = gate.snapshot().find((b) => b.key === "paced");
    assert.equal(snap.inFlight, 0, "Slot must be released cleanly when aborted during minIntervalMs wait");
    assert.equal(snap.waiting, 0);
  }
  console.log("   OK");
}

console.log("25. Testing <br> boundary splitting, whitespace-normal preservation, & multi-line <br> in-place mapping...");
{
  const {
    INLINE_RUN_CLASS,
    collectTranslatableElements,
    serializeInlineHtml,
    shouldDescendIntoChildren,
    shouldPreserveElementNewlines,
    splitMixedBlockInlineRuns,
    unwrapInlineRuns,
  } = await import("../content/dom-walker.ts");
  const { applyInPlaceTextReplacement, revertInPlaceTextReplacement } = await import("../content/inplace-mapper.ts");

  const mkNode25 = (tag, opts = {}) => {
    const classes = new Set((opts.className || "").split(/\s+/).filter(Boolean));
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      attrs: { ...(opts.attrs || {}) },
      style: {},
      _style: {
        display: opts.display || (["SPAN", "A", "STRONG", "EM", "BR", "IMG"].includes(tag.toUpperCase()) ? "inline" : "block"),
        whiteSpace: opts.whiteSpace || "normal",
        visibility: "visible",
        opacity: "1",
        overflow: "visible",
      },
      childNodes: [],
      children: [],
      parentNode: null,
      parentElement: null,
      ownerDocument: null,
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
      },
      get className() { return Array.from(classes).join(" "); },
      set className(v) { classes.clear(); String(v || "").split(/\s+/).filter(Boolean).forEach((x) => classes.add(x)); },
      get textContent() { return this.childNodes.map((c) => c.nodeType === 3 ? c.nodeValue : c.textContent).join(""); },
      get firstChild() { return this.childNodes[0] || null; },
      hasAttribute(k) { return k in this.attrs; },
      getAttribute(k) { return this.attrs[k] ?? null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      matches() { return false; },
      closest() { return null; },
      getBoundingClientRect() {
        // Simulate real Chromium: <br> often reports 0x0 rect!
        return this.tagName === "BR" ? { width: 0, height: 0 } : { width: 400, height: 40 };
      },
      appendChild(ch) {
        if (ch.parentNode) {
          const prev = ch.parentNode;
          prev.childNodes = prev.childNodes.filter((n) => n !== ch);
          prev.children = prev.children.filter((n) => n !== ch);
        }
        ch.parentNode = this;
        ch.parentElement = this;
        this.childNodes.push(ch);
        if (ch.nodeType === 1) this.children.push(ch);
        return ch;
      },
      insertBefore(ch, ref) {
        if (ch.parentNode) {
          const prev = ch.parentNode;
          prev.childNodes = prev.childNodes.filter((n) => n !== ch);
          prev.children = prev.children.filter((n) => n !== ch);
        }
        ch.parentNode = this;
        ch.parentElement = this;
        const idx = this.childNodes.indexOf(ref);
        if (idx >= 0) this.childNodes.splice(idx, 0, ch);
        else this.childNodes.push(ch);
        this.children = this.childNodes.filter((n) => n.nodeType === 1);
        return ch;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this);
          this.parentNode.children = this.parentNode.children.filter((n) => n !== this);
          this.parentNode = null;
          this.parentElement = null;
        }
      },
      normalize() {},
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const matchSel = (n) => {
          if (sel === "br") return n.tagName === "BR";
          if (sel.includes(`.${INLINE_RUN_CLASS}`) && n.classList.contains(INLINE_RUN_CLASS)) return true;
          if (sel.includes(".bf-br-segment") && n.classList.contains("bf-br-segment")) return true;
          return false;
        };
        const dfs = (cur) => {
          for (const c of cur.children) {
            if (matchSel(c)) out.push(c);
            dfs(c);
          }
        };
        dfs(this);
        return out;
      },
    };
    return el;
  };
  const mkTxt25 = (v) => ({ nodeType: 3, isConnected: true, nodeValue: v, textContent: v, parentNode: null, parentElement: null });
  const mockDoc25 = {
    createElement(tag) {
      const n = mkNode25(tag);
      n.ownerDocument = mockDoc25;
      return n;
    },
  };
  const attachDoc = (node) => {
    node.ownerDocument = mockDoc25;
    for (const c of node.children || []) attachDoc(c);
    return node;
  };

  const prevCS25 = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => el?._style || { display: "block", whiteSpace: "normal", visibility: "visible", opacity: "1", overflow: "visible" };
  try {
    // A) Mixed block container (media block + \n<br>\n<br>\n + paragraph + \n<br>\n<br>\n + card block)
    //    must isolate <br> and surrounding HTML indentation OUTSIDE .bf-inline-run!
    const postBody = mkNode25("div");
    const mediaBox = mkNode25("div");
    mediaBox.appendChild(mkNode25("img"));
    const cardBox = mkNode25("div");
    const cardLink = mkNode25("a");
    cardLink.appendChild(mkTxt25("Example attachment title"));
    cardBox.appendChild(cardLink);

    postBody.appendChild(mediaBox);
    postBody.appendChild(mkTxt25("\n\t\t"));
    postBody.appendChild(mkNode25("br"));
    postBody.appendChild(mkTxt25("\n"));
    postBody.appendChild(mkNode25("br"));
    postBody.appendChild(mkTxt25("\n\t\tThis forum post paragraph sits cleanly between double line breaks without extra vertical gaps.\n\t\t"));
    postBody.appendChild(mkNode25("br"));
    postBody.appendChild(mkTxt25("\n"));
    postBody.appendChild(mkNode25("br"));
    postBody.appendChild(mkTxt25("\n\t\t"));
    postBody.appendChild(cardBox);
    attachDoc(postBody);

    assert.equal(shouldDescendIntoChildren(postBody, []), true);
    assert.equal(splitMixedBlockInlineRuns(postBody, { minTextCount: 2 }), true);
    const runsA = postBody.children.filter((c) => c.classList.contains(INLINE_RUN_CLASS));
    assert.equal(runsA.length, 1, "Only the text paragraph should be wrapped as an inline run");
    assert.equal(runsA[0].querySelector("br"), null, "Leading/trailing <br> tags must stay OUTSIDE .bf-inline-run");
    assert.equal(
      postBody.children.filter((c) => c.tagName === "BR").length,
      4,
      "All 4 original <br> tags must remain direct children of the post container",
    );
    assert.equal(
      shouldPreserveElementNewlines(runsA[0], null),
      false,
      "Inline run inside white-space:normal container must NOT trigger pre-wrap preservation",
    );

    // Unwrapping restores original DOM cleanly
    unwrapInlineRuns(postBody);
    assert.equal(postBody.children.filter((c) => c.classList.contains(INLINE_RUN_CLASS)).length, 0);

    // B) Container with NO block children — only inline media + <br><br> + multiple text paragraphs
    const brOnlyPost = mkNode25("div");
    const imgLink = mkNode25("a");
    imgLink.appendChild(mkNode25("img"));
    brOnlyPost.appendChild(imgLink);
    brOnlyPost.appendChild(mkNode25("br"));
    brOnlyPost.appendChild(mkTxt25("\n"));
    brOnlyPost.appendChild(mkNode25("br"));
    brOnlyPost.appendChild(mkTxt25("\nFirst paragraph after inline image."));
    brOnlyPost.appendChild(mkNode25("br"));
    brOnlyPost.appendChild(mkTxt25("\n"));
    brOnlyPost.appendChild(mkNode25("br"));
    brOnlyPost.appendChild(mkTxt25("\nSecond paragraph after double line break."));
    attachDoc(brOnlyPost);

    const collectedB = collectTranslatableElements(brOnlyPost, null, "zh-CN");
    assert.equal(collectedB.length, 2, "Must split <br>-separated paragraphs even when no block child exists");
    assert.equal(collectedB[0].querySelector("br"), null);
    assert.equal(collectedB[1].querySelector("br"), null);
    assert.ok(collectedB[0].textContent.includes("First paragraph"));
    assert.ok(collectedB[1].textContent.includes("Second paragraph"));

    // C) Unsplit atomic block with <br>: serializeInlineHtml preserves <br> breaks while collapsing HTML indentation,
    //    and applyInPlaceTextReplacement distributes lines across existing text nodes without pre-wrap
    const atomicCard = mkNode25("div");
    const tLine1 = mkTxt25("\n  First atomic line.");
    const tLine2 = mkTxt25("\n  Second atomic line.\n");
    atomicCard.appendChild(tLine1);
    atomicCard.appendChild(mkNode25("br"));
    atomicCard.appendChild(tLine2);
    attachDoc(atomicCard);

    const atomicSer = serializeInlineHtml(atomicCard, { preserveNewlines: false });
    assert.equal(atomicSer.serializedText, "First atomic line.\nSecond atomic line.");
    const atomicBackup = applyInPlaceTextReplacement(atomicCard, "第一行。\n第二行。", [], "zh-CN", mockDoc25);
    assert.equal(tLine1.nodeValue.trim(), "第一行。");
    assert.equal(tLine2.nodeValue.trim(), "第二行。");
    revertInPlaceTextReplacement(atomicCard, atomicBackup);
    assert.equal(tLine1.nodeValue, "\n  First atomic line.");
    assert.equal(tLine2.nodeValue, "\n  Second atomic line.\n");
  } finally {
    globalThis.getComputedStyle = prevCS25;
  }
  console.log("   OK");
}

console.log("26. Testing <font> inline runs, relaxed structural pairing, fallback ghost-element hiding, & flex-row dual protection...");
{
  const { INLINE_RUN_CLASS, splitMixedBlockInlineRuns } = await import("../content/dom-walker.ts");
  const { applyInPlaceTextReplacement, revertInPlaceTextReplacement } = await import("../content/inplace-mapper.ts");
  const { PageTranslator } = await import("../content/translator.ts");

  const mkEl26 = (tag, opts = {}) => {
    const classes = new Set();
    const attrs = { ...(opts.attrs || {}) };
    return {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      isConnected: true,
      style: { ...(opts.style || {}) },
      attrs,
      childNodes: [],
      children: [],
      parentNode: null,
      parentElement: null,
      ownerDocument: null,
      _cs: opts.cs || { display: "block", flexDirection: "row", visibility: "visible", opacity: "1", overflow: "visible" },
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c),
      },
      get className() { return Array.from(classes).join(" "); },
      set className(v) { classes.clear(); String(v || "").split(/\s+/).filter(Boolean).forEach((x) => classes.add(x)); },
      get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join(""); },
      hasAttribute(k) { return k in attrs; },
      getAttribute(k) { return attrs[k] ?? null; },
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      matches() { return false; },
      closest() { return null; },
      querySelector(sel) {
        if (sel.includes("img")) return this.children.find((c) => c.tagName === "IMG") || null;
        return null;
      },
      getBoundingClientRect() { return { width: 300, height: 30 }; },
      appendChild(ch) {
        if (ch.nodeType === 11) {
          for (const c of ch.children) this.appendChild(c);
          return ch;
        }
        if (ch.parentNode) {
          ch.parentNode.childNodes = ch.parentNode.childNodes.filter((n) => n !== ch);
          ch.parentNode.children = ch.parentNode.children.filter((n) => n !== ch);
        }
        ch.parentNode = this;
        ch.parentElement = this;
        this.childNodes.push(ch);
        if (ch.nodeType === 1) this.children.push(ch);
        return ch;
      },
      insertBefore(ch, ref) {
        if (ch.parentNode) {
          ch.parentNode.childNodes = ch.parentNode.childNodes.filter((n) => n !== ch);
          ch.parentNode.children = ch.parentNode.children.filter((n) => n !== ch);
        }
        ch.parentNode = this;
        ch.parentElement = this;
        const idx = this.childNodes.indexOf(ref);
        if (idx >= 0) this.childNodes.splice(idx, 0, ch);
        else this.childNodes.push(ch);
        this.children = this.childNodes.filter((n) => n.nodeType === 1);
        return ch;
      },
      remove() {},
    };
  };
  const mkTxt26 = (v) => ({ nodeType: 3, isConnected: true, nodeValue: v, textContent: v, parentNode: null, parentElement: null });
  const doc26 = {
    createElement(tag) {
      const n = mkEl26(tag);
      n.ownerDocument = doc26;
      return n;
    },
    createDocumentFragment() {
      return { nodeType: 11, children: [], appendChild(c) { this.children.push(c); return c; } };
    },
    createTextNode(t) { return mkTxt26(t); },
  };

  const prevCS26 = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (el) => el?._cs || { display: "block", flexDirection: "row", visibility: "visible", opacity: "1", overflow: "visible" };
  try {
    // 1. splitMixedBlockInlineRuns creates <font class="bf-inline-run">, never <span>
    const box = mkEl26("div");
    box.ownerDocument = doc26;
    const childDiv = mkEl26("div");
    box.appendChild(childDiv);
    box.appendChild(mkTxt26("Standalone prose next to block child."));
    assert.equal(splitMixedBlockInlineRuns(box, { minTextCount: 2 }), true);
    const run = box.children.find((c) => c.classList.contains(INLINE_RUN_CLASS));
    assert.equal(run?.tagName, "FONT", "Synthetic inline run must use <font> to avoid matching host `> span` CSS");

    // 2. Relaxed structural pairing when EN->ZH drops trailing root text node (source=3, target=2)
    const pRelax = mkEl26("p");
    const tPre = mkTxt26("Check out ");
    const aLive = mkEl26("a", { attrs: { href: "#guide" }, cs: { display: "inline", visibility: "visible", opacity: "1" } });
    const tLink = mkTxt26("the official guide");
    aLive.appendChild(tLink);
    const tTrail = mkTxt26(" for details.");
    pRelax.appendChild(tPre);
    pRelax.appendChild(aLive);
    pRelax.appendChild(tTrail);

    const relaxBackup = applyInPlaceTextReplacement(
      pRelax,
      '详情请查看<span id="0">官方指南</span>',
      [{ tag: "a", attrs: { href: "#guide" }, originalEl: aLive }],
      "zh-CN",
      doc26,
    );
    assert.equal(relaxBackup.mode, "structural-inplace", "Must stay in zero-destruction structural-inplace mode");
    assert.equal(tLink.nodeValue, "官方指南");
    assert.equal(tTrail.nodeValue, "");
    revertInPlaceTextReplacement(pRelax, relaxBackup);
    assert.equal(pRelax.textContent, "Check out the official guide for details.");

    // 3. fallback-inline hides emptied non-media styled inline tag (zero ghost pill) & preserves media-bearing tag
    const pFb = mkEl26("p");
    const aPill = mkEl26("a", { attrs: { href: "#api" }, style: { display: "inline-block" }, cs: { display: "inline-block", visibility: "visible", opacity: "1" } });
    aPill.appendChild(mkTxt26("API Docs"));
    const aWithImg = mkEl26("a", { attrs: { href: "#img" }, style: { display: "inline-block" }, cs: { display: "inline-block", visibility: "visible", opacity: "1" } });
    aWithImg.appendChild(mkEl26("img", { cs: { display: "inline", visibility: "visible", opacity: "1" } }));
    aWithImg.appendChild(mkTxt26("Icon"));
    pFb.appendChild(aPill);
    pFb.appendChild(mkTxt26(" and "));
    pFb.appendChild(aWithImg);
    const fbBackup = applyInPlaceTextReplacement(
      pFb,
      '前导词 <span id="0">接口文档</span> 与 <span id="1">图标</span> 尾词',
      [
        { tag: "a", attrs: { href: "#api" }, originalEl: aPill },
        { tag: "a", attrs: { href: "#img" }, originalEl: aWithImg },
      ],
      "zh-CN",
      doc26,
    );
    assert.equal(fbBackup.mode, "fallback-inline");
    assert.equal(aPill.style.display, "none", "Emptied styled inline pill must be hidden in fallback-inline");
    assert.equal(aWithImg.style.display, "inline-block", "Media-bearing inline element must NOT be hidden");
    revertInPlaceTextReplacement(pFb, fbBackup);
    assert.equal(aPill.style.display, "inline-block", "Restore must recover original inline display");

    // 4. _isBlockForDual returns false for horizontal flex/inline-flex/grid, true for flex-direction: column
    const pt = new PageTranslator(async () => ({}));
    const flexRow = mkEl26("div", { cs: { display: "flex", flexDirection: "row" } });
    const flexCol = mkEl26("div", { cs: { display: "flex", flexDirection: "column" } });
    const inlineFlex = mkEl26("div", { cs: { display: "inline-flex", flexDirection: "row" } });
    const gridBox = mkEl26("div", { cs: { display: "grid" } });
    const longText = "Long enough sentence to exceed blockMinTextCount threshold cleanly.";
    assert.equal(pt._isBlockForDual(flexRow, longText), false);
    assert.equal(pt._isBlockForDual(inlineFlex, longText), false);
    assert.equal(pt._isBlockForDual(gridBox, longText), false);
    assert.equal(pt._isBlockForDual(flexCol, longText), true);
  } finally {
    globalThis.getComputedStyle = prevCS26;
  }
  console.log("   OK");
}

// 27. Flex-blockified inline phrasing children & 3-phase deferred inline-run walk
console.log("27. Testing flex-blockified inline phrasing protection & deferred 3-phase DOM walk...");
{
  const { collectTranslatableElements, shouldDescendIntoChildren } = await import("../content/dom-walker.ts");
  const prevCS27 = globalThis.getComputedStyle;
  try {
    const styleMap = new WeakMap();
    const mkEl27 = (tag, cs = { display: "block", visibility: "visible", opacity: "1" }) => {
      const el = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        id: "",
        className: "",
        childNodes: [],
        children: [],
        parentElement: null,
        parentNode: null,
        isConnected: true,
        style: {},
        attrs: {},
        classList: { contains: (c) => el.className.split(/\s+/).includes(c) },
        getAttribute(k) { return this.attrs[k] ?? null; },
        hasAttribute(k) { return k in this.attrs; },
        setAttribute(k, v) { this.attrs[k] = String(v); },
        removeAttribute(k) { delete this.attrs[k]; },
        matches() { return false; },
        closest() { return null; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        contains(n) {
          let cur = n;
          while (cur) { if (cur === this) return true; cur = cur.parentElement || cur.parentNode; }
          return false;
        },
        getBoundingClientRect() { return { width: 120, height: 24, top: 0, bottom: 24 }; },
        get textContent() { return this.childNodes.map((n) => n.nodeType === 3 ? n.nodeValue : n.textContent).join(""); },
        appendChild(n) {
          if (n.parentNode) {
            n.parentNode.childNodes = n.parentNode.childNodes.filter((c) => c !== n);
            n.parentNode.children = n.parentNode.children.filter((c) => c !== n);
          }
          n.parentNode = this;
          n.parentElement = this;
          this.childNodes.push(n);
          if (n.nodeType === 1) this.children.push(n);
          return n;
        },
        insertBefore(n, ref) {
          const idx = this.childNodes.indexOf(ref);
          if (idx < 0) return this.appendChild(n);
          n.parentNode = this;
          n.parentElement = this;
          this.childNodes.splice(idx, 0, n);
          if (n.nodeType === 1) {
            const refElIdx = this.children.indexOf(ref);
            if (refElIdx >= 0) this.children.splice(refElIdx, 0, n);
            else this.children.push(n);
          }
          return n;
        },
      };
      el.ownerDocument = {
        createElement(t) { return mkEl27(t, { display: "inline", visibility: "visible", opacity: "1" }); },
      };
      styleMap.set(el, cs);
      return el;
    };
    const mkTxt27 = (val) => ({ nodeType: 3, nodeValue: val, parentNode: null, parentElement: null });
    globalThis.getComputedStyle = (el) => styleMap.get(el) || { display: "block", visibility: "visible", opacity: "1" };

    // Nested inline-flex <time> blockified to display:flex; row with blockified <span> | </span>
    const timeEl = mkEl27("time", { display: "flex", flexDirection: "row", visibility: "visible", opacity: "1" });
    timeEl.appendChild(mkTxt27("Dec 17"));
    const sepSpan = mkEl27("span", { display: "block", visibility: "visible", opacity: "1" });
    sepSpan.appendChild(mkTxt27(" | "));
    timeEl.appendChild(sepSpan);
    timeEl.appendChild(mkTxt27("20:58:02 PST"));
    assert.equal(shouldDescendIntoChildren(timeEl), false, "Horizontal flex <time> with direct text + inline <span> must stay atomic");

    // flex-direction: column MUST still descend into stacked <span> children
    const colBox = mkEl27("div", { display: "flex", flexDirection: "column", visibility: "visible", opacity: "1" });
    colBox.appendChild(mkTxt27("Header"));
    const stackedSpan = mkEl27("span", { display: "block", visibility: "visible", opacity: "1" });
    stackedSpan.appendChild(mkTxt27("Subline"));
    colBox.appendChild(stackedSpan);
    assert.equal(shouldDescendIntoChildren(colBox), true, "Vertical flex-col must still split stacked children");

    // Deferred 3-phase walk: read-only phase completes before any insertBefore runs, preserving DOM order
    const root27 = mkEl27("main", { display: "block", visibility: "visible", opacity: "1" });
    const mixed = mkEl27("div", { display: "block", visibility: "visible", opacity: "1" });
    mixed.appendChild(mkTxt27("Lead inline prose "));
    const nestedP = mkEl27("p", { display: "block", visibility: "visible", opacity: "1" });
    nestedP.appendChild(mkTxt27("Nested paragraph inside mixed block."));
    mixed.appendChild(nestedP);
    mixed.appendChild(mkTxt27(" Trailing inline prose."));
    const tailP = mkEl27("p", { display: "block", visibility: "visible", opacity: "1" });
    tailP.appendChild(mkTxt27("Final sibling paragraph."));
    root27.appendChild(mixed);
    root27.appendChild(tailP);

    const events = [];
    const origInsert = mixed.insertBefore.bind(mixed);
    mixed.insertBefore = (n, ref) => { events.push("write"); return origInsert(n, ref); };
    const origRect = tailP.getBoundingClientRect.bind(tailP);
    tailP.getBoundingClientRect = () => { events.push("read-tail"); return origRect(); };

    const collected = collectTranslatableElements(root27, null, "zh-CN", { translationArea: "main" });
    const firstWrite = events.indexOf("write");
    const lastTailRead = events.indexOf("read-tail");
    assert.ok(firstWrite > lastTailRead && lastTailRead >= 0, "Mixed inline-run DOM writes must happen after read-only walk completes");
    assert.equal(collected.length, 4, "Should collect lead run, nested <p>, trailing run, and tail <p>");
    const texts = collected.map((el) => el.textContent.trim());
    assert.ok(texts.includes("Lead inline prose"));
    assert.ok(texts.includes("Nested paragraph inside mixed block."));
    assert.ok(texts.includes("Trailing inline prose."));
    assert.ok(texts.includes("Final sibling paragraph."));
    assert.equal(texts[3], "Final sibling paragraph.");
  } finally {
    globalThis.getComputedStyle = prevCS27;
  }
  console.log("   OK");
}

// 28. Per-walk WeakMap style cache, unclipped layout-read guard, & batched _applyRecordsBatch
console.log("28. Testing per-walk style cache, unclipped layout-read guard, & batched _applyRecordsBatch...");
{
  const { withStyleCache, isElementVisible } = await import("../content/dom-walker.ts");
  const { PageTranslator } = await import("../content/translator.ts");
  const prevCS28 = globalThis.getComputedStyle;
  try {
    let csCalls = 0;
    const node = {
      nodeType: 1,
      tagName: "P",
      id: "",
      className: "",
      hidden: false,
      isConnected: true,
      parentElement: null,
      children: [],
      childNodes: [],
      attrs: {},
      classList: { contains: () => false },
      hasAttribute: () => false,
      getAttribute: (k) => node.attrs[k] ?? null,
      setAttribute: (k, v) => { node.attrs[k] = String(v); },
      removeAttribute: (k) => { delete node.attrs[k]; },
      getBoundingClientRect: () => ({ width: 200, height: 24 }),
    };
    globalThis.getComputedStyle = () => {
      csCalls += 1;
      return { display: "block", visibility: "visible", opacity: "1", overflow: "visible", overflowY: "visible", whiteSpace: "normal", webkitLineClamp: "none" };
    };

    // Inside withStyleCache, repeated checks hit WeakMap cache with zero host expando properties
    withStyleCache(() => {
      isElementVisible(node);
      isElementVisible(node);
      isElementVisible(node);
    });
    assert.equal(csCalls, 1, "withStyleCache should invoke getComputedStyle only once per element");
    assert.equal("immersiveTranslateComputedStyle" in node, false, "Must not pollute host DOM nodes with expando properties");

    // Outside withStyleCache, cache is cleared and fresh style is queried
    isElementVisible(node);
    assert.equal(csCalls, 2, "Style cache must be released after withStyleCache exits");

    // _measureAncestorsBefore skips scrollHeight/clientHeight layout reads on unclipped ancestors
    let layoutReads = 0;
    const unclipped = {
      ...node,
      get clientHeight() { layoutReads += 1; return 24; },
      get scrollHeight() { layoutReads += 1; return 24; },
      get clientWidth() { layoutReads += 1; return 200; },
      get scrollWidth() { layoutReads += 1; return 200; },
    };
    const pt28 = new PageTranslator(async () => ({}));
    const mUnclipped = pt28._measureAncestorsBefore(unclipped, new WeakMap());
    assert.equal(mUnclipped.size, 0, "Unclipped ancestor should not allocate metrics entry");
    assert.equal(layoutReads, 0, "Unclipped ancestor must trigger 0 layout reads");

    // _applyRecordsBatch separates Phase B reads from Phase C writes across all records
    const order = [];
    const origMeasure = pt28._measureAncestorsBefore.bind(pt28);
    pt28._measureAncestorsBefore = (el, sc) => {
      order.push(`read:${el.id}`);
      return origMeasure(el, sc);
    };
    const prevDoc28 = globalThis.document;
    try {
      const mkDomNode = (id) => {
        const el = {
          nodeType: 1,
          tagName: "P",
          id,
          className: "",
          isConnected: true,
          hidden: false,
          parentElement: null,
          childNodes: [],
          children: [],
          style: {},
          attrs: {},
          classList: { contains: () => false, add: () => {}, remove: () => {} },
          hasAttribute: (k) => k in el.attrs,
          getAttribute: (k) => el.attrs[k] ?? null,
          setAttribute: (k, v) => { el.attrs[k] = String(v); },
          removeAttribute: (k) => { delete el.attrs[k]; },
          appendChild: (c) => { order.push(`write:${id}`); el.childNodes.push(c); return c; },
          insertBefore: (c) => { order.push(`write:${id}`); el.childNodes.unshift(c); return c; },
          addEventListener: () => {},
        };
        return el;
      };
      globalThis.document = {
        createElement: (t) => ({
          tagName: t.toUpperCase(),
          className: "",
          style: {},
          attrs: {},
          childNodes: [],
          setAttribute(k, v) { this.attrs[k] = String(v); },
          appendChild(c) { this.childNodes.push(c); return c; },
          addEventListener() {},
        }),
        createTextNode: (v) => ({ nodeType: 3, nodeValue: v }),
      };
      pt28.config = { translationPosition: "after", enableEditTranslation: false };
      const r1 = { el: mkDomNode("r1"), text: "One", translated: "一", tagMap: [], targetLang: "zh-CN", isBlock: true, wrapper: null };
      const r2 = { el: mkDomNode("r2"), text: "Two", translated: "二", tagMap: [], targetLang: "zh-CN", isBlock: true, wrapper: null };
      pt28._applyRecordsBatch([{ rec: r1, mode: "dual" }, { rec: r2, mode: "dual" }]);
      assert.deepEqual(order, ["read:r1", "read:r2", "write:r1", "write:r2"], "All reads must finish before any write in _applyRecordsBatch");
    } finally {
      globalThis.document = prevDoc28;
    }
  } finally {
    globalThis.getComputedStyle = prevCS28;
  }
  console.log("   OK");
}

// 29. Structural batchPattern, skipIgnoreSelectors, contentVisibilityAuto, & 1.36.5_0 web rules
console.log("29. Testing batchPattern, skipIgnoreSelectors, contentVisibilityAuto, & synced 1.36.5_0 web rules...");
{
  const { detectBatchPatternIndices, isExcludedElement, isElementVisible } = await import("../content/dom-walker.ts");
  const { findSiteRule, validateSiteRules } = await import("../shared/site-rules.ts");

  // 1. batchPattern skips repetitive metric/price/code slots while protecting <p> prose & role="log"
  const mkNode = (tag, text, parent = null, role = null) => ({
    nodeType: 1,
    tagName: tag.toUpperCase(),
    parentElement: parent,
    getAttribute: (k) => (k === "role" ? role : null),
    closest: (sel) => {
      if (role && sel.includes(role)) return true;
      return parent?.closest?.(sel) || null;
    },
    textContent: text,
  });
  const grid = mkNode("div", "");
  const cardItems = ["$12.00", "$24.50", "$99.00", "$149.00", "42%", "200ms"].map((t) => mkNode("span", t, grid));
  const articleEl = mkNode("article", "");
  const proseItems = [
    mkNode("p", "This is a full English sentence that must never be skipped.", articleEl),
    mkNode("p", "Another complete paragraph with clear punctuation and context.", articleEl),
    mkNode("p", "Third paragraph confirming prose protection across articles.", articleEl),
    mkNode("p", "Fourth paragraph ensuring batchPattern never filters body copy.", articleEl),
  ];
  const logParent = mkNode("div", "", null, "log");
  const logItems = ["OK", "v1.0", "123ms", "DONE", "200", "ACK"].map((t) => mkNode("div", t, logParent));
  const all = [...cardItems, ...proseItems, ...logItems];
  const skipped = detectBatchPatternIndices(all);
  assert.equal(skipped.size, 6, `Expected 6 repetitive metric slots skipped, got ${skipped.size}`);
  for (let i = 0; i < 6; i++) assert.equal(skipped.has(i), true, `Metric index ${i} should be skipped`);
  for (let i = 6; i < all.length; i++) assert.equal(skipped.has(i), false, `Protected index ${i} must not be skipped`);

  // 2. skipIgnoreSelectors rescues element from notranslate / excludeSelectors
  const rescuedEl = {
    nodeType: 1,
    tagName: "DIV",
    isContentEditable: false,
    classList: { contains: (c) => c === "notranslate" },
    getAttribute: (k) => (k === "translate" ? "no" : null),
    closest: () => null,
    matches: (sel) => sel === ".keep-translating" || sel === ".notranslate",
  };
  assert.equal(isExcludedElement(rescuedEl, [".notranslate"], []), true);
  assert.equal(
    isExcludedElement(rescuedEl, [".notranslate"], [], { skipIgnoreSelectors: [".keep-translating"] }),
    false,
    "skipIgnoreSelectors must rescue explicitly matched element",
  );

  // 3. contentVisibilityAuto forwarded to native checkVisibility
  let capturedCvOpts = null;
  const cvEl = {
    nodeType: 1,
    tagName: "SECTION",
    hidden: false,
    hasAttribute: () => false,
    checkVisibility: (opts) => {
      capturedCvOpts = opts;
      return true;
    },
    getBoundingClientRect: () => ({ width: 300, height: 100 }),
  };
  assert.equal(isElementVisible(cvEl, { contentVisibilityAuto: true }), true);
  assert.equal(capturedCvOpts?.contentVisibilityAuto, true);

  // 4. Synced 1.36.5_0 pure-web rules resolve & validate cleanly
  assert.equal(findSiteRule("https://englio.ai/article/demo")?.id, "englio");
  assert.equal(findSiteRule("https://sive.rs/book")?.enableDeferredRender, true);
  assert.equal(findSiteRule("https://supreme.justia.com/cases/")?.enableDeferredRender, true);
  assert.equal(findSiteRule("https://api.rubyonrails.org/classes/String.html")?.id, "rubyonrails");
  assert.equal(
    validateSiteRules({ matches: ["example.com"], skipIgnoreSelectors: [".ok"], mutationExcludeContainsSelectors: [".spinner"] }).ok,
    true,
  );
  console.log("   OK");
}

// 30. Audit regression suite: all-secret encryption, XSS static guards, Chinese pair skip,
//     full glossary/model variant hash, BOM/mixed CSV, fuzzy PII restore, custom-http security, Space/Plus shortcuts
console.log("30. Testing audit security, crypto, CSV, PII, variant, Chinese pair, & UI contract fixes...");
{
  const { encryptConfigSecrets, decryptConfigSecrets, hasEncryptedSecrets } = await import("../background/crypto.ts");
  const { translateWithMtProvider } = await import("../background/mt-providers.ts");
  const { computeTranslationVariant } = await import("../background/providers.ts");
  const { mergeConfig } = await import("../shared/constants.ts");
  const { parseGlossaryCsv } = await import("../shared/ai-experts.ts");
  const { restorePiiText } = await import("../shared/pii-guard.ts");
  const { t } = await import("../shared/i18n.ts");
  const { isAlreadyTargetLanguage } = await import("../content/dom-walker.ts");
  const { matchesShortcut } = await import("../content/main.ts");

  // 1. All provider secrets encrypted & decrypted (not just apiKey)
  const secretCfg = mergeConfig({
    providers: {
      openai: { apiKey: "sk-test-123" },
      volcengine: { accessKeyId: "ak", secretKey: "volc-sec" },
      aliyun: { accessKeyId: "ak", accessKeySecret: "ali-sec" },
      papago: { clientId: "cid", clientSecret: "papago-sec" },
      caiyun: { token: "caiyun-tok" },
      "custom-http": { url: "https://example.com/t", headersJson: '{"Authorization":"Bearer xyz"}' },
    },
  });
  const encAll = await encryptConfigSecrets(secretCfg, "audit-pass-2026");
  assert.equal(hasEncryptedSecrets(encAll), true);
  assert.ok(encAll.providers.volcengine.secretKey.startsWith("bf_aes_"));
  assert.ok(encAll.providers.aliyun.accessKeySecret.startsWith("bf_aes_"));
  assert.ok(encAll.providers.papago.clientSecret.startsWith("bf_aes_"));
  assert.ok(encAll.providers.caiyun.token.startsWith("bf_aes_"));
  assert.ok(encAll.providers["custom-http"].headersJson.startsWith("bf_aes_"));
  const decAll = await decryptConfigSecrets(encAll, "audit-pass-2026");
  assert.equal(decAll.providers.volcengine.secretKey, "volc-sec");
  assert.equal(decAll.providers.aliyun.accessKeySecret, "ali-sec");
  assert.equal(decAll.providers.papago.clientSecret, "papago-sec");
  assert.equal(decAll.providers.caiyun.token, "caiyun-tok");
  assert.equal(decAll.providers["custom-http"].headersJson, '{"Authorization":"Bearer xyz"}');
  assert.equal(hasEncryptedSecrets(decAll), false);

  // 2. mergeConfig prototype pollution protection
  const polluted = JSON.parse('{"__proto__":{"polluted":true},"targetLanguage":"ja"}');
  const mergedSafe = mergeConfig(polluted);
  assert.equal(({}).polluted, undefined);
  assert.equal(mergedSafe.targetLanguage, "ja");

  // 3. parseGlossaryCsv handles UTF-8 BOM + mixed quoted/unquoted commas
  const csvWithBom = '\uFEFFsource,target\r\n"Hello, world",你好世界\r\nAPI,"接口, 端点"\r\n"A ""B""","甲 ""乙"""';
  const parsedBom = parseGlossaryCsv(csvWithBom);
  assert.equal(parsedBom.length, 3);
  assert.deepEqual(parsedBom[0], { source: "Hello, world", target: "你好世界" });
  assert.deepEqual(parsedBom[1], { source: "API", target: "接口, 端点" });
  assert.deepEqual(parsedBom[2], { source: 'A "B"', target: '甲 "乙"' });

  // 4. restorePiiText tolerates spacing, case, and full-width brackets
  const restoredFuzzy = restorePiiText(
    "请联系 【【 pii_email_0 】】 或 [[ PII_KEY_1 ]]",
    [
      { placeholder: "[[PII_EMAIL_0]]", original: "a@b.com" },
      { placeholder: "[[PII_KEY_1]]", original: "sk-1234567890abcdef" },
    ],
  );
  assert.equal(restoredFuzzy, "请联系 a@b.com 或 sk-1234567890abcdef");

  // 5. isAlreadyTargetLanguage does not skip Chinese when directional zh-CN -> zh-TW pair is configured
  assert.equal(
    isAlreadyTargetLanguage("这是一段简体中文段落，需要转换为繁体中文", "zh-TW", []),
    true,
  );
  assert.equal(
    isAlreadyTargetLanguage("这是一段简体中文段落，需要转换为繁体中文", "zh-TW", [{ from: "zh-CN", to: "zh-TW" }]),
    false,
  );

  // 6. computeTranslationVariant hashes full glossary beyond 120 chars & differentiates LLM models
  const longGlossaryA = Array.from({ length: 15 }, (_, i) => ({ source: `TermNumber_${i}`, target: `术语编号_${i}` }));
  const longGlossaryB = longGlossaryA.map((item, i) => (i === 14 ? { ...item, target: "术语修改_14" } : item));
  const cfgA = mergeConfig({ activeProvider: "openai", glossary: longGlossaryA });
  const cfgB = mergeConfig({ activeProvider: "openai", glossary: longGlossaryB });
  assert.notEqual(
    computeTranslationVariant(cfgA, "https://example.com", null, "openai"),
    computeTranslationVariant(cfgB, "https://example.com", null, "openai"),
  );
  const cfgModel2 = mergeConfig({ activeProvider: "openai", providers: { openai: { model: "gpt-4o" } } });
  assert.notEqual(
    computeTranslationVariant(mergeConfig({ activeProvider: "openai" }), "https://example.com", null, "openai"),
    computeTranslationVariant(cfgModel2, "https://example.com", null, "openai"),
  );

  // 7. custom-http rejects non-http(s) URLs
  await assert.rejects(
    () => translateWithMtProvider("custom-http", { type: "custom-http", url: "file:///etc/passwd" }, ["hi"]),
    /http or https/i,
  );

  // 8. matchesShortcut supports Space & Plus
  assert.equal(matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, code: "Space", key: " " }, "Alt+Space"), true);
  assert.equal(matchesShortcut({ altKey: false, ctrlKey: true, shiftKey: false, metaKey: false, code: "NumpadAdd", key: "+" }, "Ctrl+Plus"), true);

  // 9. i18n side.loadFailed exists in all locales & options.js contains zero unsafe innerHTML templates
  for (const loc of ["zh-CN", "zh-TW", "en", "ja"]) {
    assert.notEqual(t("side.loadFailed", {}, loc), "side.loadFailed");
  }
  const optionsSrc = fs.readFileSync(path.join(ROOT, "options/options.ts"), "utf8");
  assert.equal(/\.innerHTML\s*=\s*`/.test(optionsSrc), false, "options.js must not interpolate template literals into innerHTML");
  assert.equal(/out\.innerHTML\s*=/.test(optionsSrc), false, "options.js must not assign remote test results to innerHTML");
  const dnrRules = JSON.parse(fs.readFileSync(path.join(ROOT, "rules/local_llm_cors.json"), "utf8"));
  for (const rule of dnrRules.filter((r) => r.id === 1 || r.id === 2)) {
    assert.ok(Array.isArray(rule.condition.requestDomains), "DNR local LLM CORS rule must restrict requestDomains");
    assert.ok(rule.condition.requestDomains.includes("127.0.0.1"));
  }
  console.log("   OK");
}

// 31. Architectural & Reference Parity Upgrades:
//     SW rule offloading, match_origin_as_fallback, declarative search, strict validator warnings,
//     pooled cache Map fallback, AIMD 429 PermitGate, default LLM refusals + sameTextFallback,
//     unified glossary migration, vertical writing-mode & element-scoped styles, modular Options UI
console.log("31. Testing SW rule offloading, AIMD PermitGate, cache fallback, refusals/sameTextFallback, & modular Options...");
{
  const { getGeneratedRulesForUrl, getBuiltinRulesSummary, resolveMergedSiteRule } = await import("../shared/site-rules.ts");
  const { resolveMergedSiteRuleWithGenerated, validateSiteRules } = await import("../shared/site-rules-core.ts");
  const { PermitGate } = await import("../background/permit-gate.ts");
  const { queryParagraphCacheBatch, setParagraphCacheBatch, getCacheStats, clearAllCache } = await import("../background/cache.ts");
  const { DEFAULT_REFUSAL_PATTERNS, translateTextsWithMeta } = await import("../background/providers.ts");
  const { buildUnifiedGlossaries, QUICK_GLOSSARY_ID } = await import("../shared/ai-experts.ts");
  const { getSearchPage, englishSearchUrl } = await import("../content/search-enhancement.ts");
  const { mergeConfig } = await import("../shared/constants.ts");

  // 1. manifest match_origin_as_fallback & content-side 230KB corpus elimination
  const mf = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(mf.content_scripts[0].match_origin_as_fallback, true);
  assert.equal(mf.web_accessible_resources[0].resources.includes("shared/builtin-rules-generated.js"), false);
  const constantsSrc = fs.readFileSync(path.join(ROOT, "shared/constants.ts"), "utf8");
  assert.equal(constantsSrc.includes("builtin-rules-generated"), false);
  assert.equal(constantsSrc.includes('from "./site-rules.ts"'), false);

  // 2. SW-offloaded generated rule slice matches full corpus identically
  const fullSummary = getBuiltinRulesSummary();
  assert.ok(fullSummary.total >= 580, `Expected 580+ clean total rules, got ${fullSummary.total}`);
  const ghSlice = getGeneratedRulesForUrl("https://github.com/org/repo");
  assert.ok(ghSlice.length < 80, `SW rule slice must stay tiny (<80), got ${ghSlice.length}`);
  const mergedFromSlice = resolveMergedSiteRuleWithGenerated("https://github.com/org/repo", ghSlice);
  const mergedFromFull = resolveMergedSiteRule("https://github.com/org/repo");
  assert.deepEqual(mergedFromSlice.selectors, mergedFromFull.selectors);
  assert.deepEqual(mergedFromSlice.excludeSelectors, mergedFromFull.excludeSelectors);

  // 3. validateSiteRules flags misspelled/unknown keys as warnings (and errors in strict mode)
  const typoCheck = validateSiteRules({ matches: ["example.com"], exludeSelectors: [".nav"] });
  assert.equal(typoCheck.ok, true);
  assert.ok(typoCheck.warnings.some((w) => w.includes("exludeSelectors")));
  const strictCheck = validateSiteRules({ matches: ["example.com"], exludeSelectors: [".nav"] }, { strict: true });
  assert.equal(strictCheck.ok, false);

  // 4. Declarative search enhancement supports Google/Bing/DDG + custom rule, zero hardcoded domains in search-enhancement.js
  const searchSrc = fs.readFileSync(path.join(ROOT, "content/search-enhancement.ts"), "utf8");
  assert.equal(/bing\.com|duckduckgo\.com|google\\\./i.test(searchSrc), false, "search-enhancement.js must not hardcode search domains");
  assert.equal(getSearchPage("https://www.bing.com/search?q=%E4%BD%A0%E5%A5%BD")?.engine, "bing");
  assert.equal(getSearchPage("https://duckduckgo.com/?q=%E4%BD%A0%E5%A5%BD")?.engine, "duckduckgo");
  const customSearch = getSearchPage("https://search.example.org/find?kw=test", {
    customRules: [{
      matches: ["search.example.org"],
      searchEnhancement: { engine: "custom-se", paths: ["/find"], queryParam: "kw", setParams: { lang: "en" }, deleteParams: ["p"] },
    }],
  });
  assert.equal(customSearch?.engine, "custom-se");
  assert.equal(
    englishSearchUrl(customSearch, "https://search.example.org/find?kw=test&p=2", "hello"),
    "https://search.example.org/find?kw=hello&lang=en",
  );

  // 5. Cache in-memory fallback when indexedDB is unavailable
  await clearAllCache();
  await setParagraphCacheBatch({
    service: "mock",
    from: "en",
    to: "zh-CN",
    variant: "v1",
    entries: [{ text: "Hello cache", translatedText: "你好缓存" }],
  });
  const [cacheHit] = await queryParagraphCacheBatch({
    service: "mock",
    from: "en",
    to: "zh-CN",
    variant: "v1",
    texts: ["Hello cache"],
  });
  assert.equal(cacheHit?.translatedText, "你好缓存");
  assert.ok((await getCacheStats()).entries >= 1);
  await clearAllCache();
  assert.equal((await getCacheStats()).entries, 0);

  // 6. AIMD 429 PermitGate halves concurrency & recovers on 3 successes
  const aimdGate = new PermitGate();
  const o1 = await aimdGate.acquire("svc-aimd", { limit: 4 });
  aimdGate.release("svc-aimd", o1);
  aimdGate.reportRateLimit("svc-aimd", 500);
  let snap = aimdGate.snapshot().find((b) => b.key === "svc-aimd");
  assert.equal(snap.effectiveLimit, 2);
  assert.ok(snap.cooldownMs > 0);
  aimdGate.reportSuccess("svc-aimd");
  aimdGate.reportSuccess("svc-aimd");
  aimdGate.reportSuccess("svc-aimd");
  snap = aimdGate.snapshot().find((b) => b.key === "svc-aimd");
  assert.equal(snap.effectiveLimit, 3);

  // 7. Default LLM refusal detection + sameTextFallback partial recovery
  assert.ok(DEFAULT_REFUSAL_PATTERNS.length >= 4);
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({
      ok: true,
      headers: { get: () => "application/json" },
      json: async () => ({ choices: [{ message: { content: "I'm sorry, I cannot translate this content." } }] }),
    });
    const refusalCfg = mergeConfig({
      providers: {
        openai: { apiKey: "sk-test", fallbackService: "mock", stream: false },
      },
    });
    const refusedRes = await translateTextsWithMeta(["Hello world"], refusalCfg, { providerId: "openai", to: "zh-CN" });
    assert.equal(refusedRes.providerId, "mock", "Default refusal pattern must trigger fallbackService");

    // sameTextFallback: item 0 translated, item 1 echoed verbatim -> only item 1 recovered via mock fallback
    globalThis.fetch = async () => ({
      ok: true,
      headers: { get: () => "application/json" },
      json: async () => ({
        choices: [{
          message: {
            content: "第一段正常译文。\n%%%\nThis second English sentence was echoed verbatim without translation.",
          },
        }],
      }),
    });
    const echoRes = await translateTextsWithMeta(
      ["First paragraph.", "This second English sentence was echoed verbatim without translation."],
      refusalCfg,
      { providerId: "openai", to: "zh-CN" },
    );
    assert.equal(echoRes.translations[0], "第一段正常译文。");
    assert.ok(echoRes.translations[1].startsWith("[zh-CN]"), "Echoed paragraph must be recovered by fallbackService");
  } finally {
    globalThis.fetch = origFetch;
  }

  // 8. Unified glossary migration
  const unified = buildUnifiedGlossaries({
    glossary: [{ source: "LLM", target: "大语言模型" }, { source: "RAG", target: "检索增强" }],
    glossaries: [{ id: QUICK_GLOSSARY_ID, name: "快捷术语库", enabled: true, matches: [], entries: [{ source: "LLM", target: "大语言模型" }] }],
  });
  assert.equal(unified.migrated, true);
  assert.equal(unified.glossaries[0].entries.length, 2);

  // 9. Element-scoped styles, vertical writing-mode, DNR MT rules, and modular options XSS guard
  const cssText = fs.readFileSync(path.join(ROOT, "content/styles.css"), "utf8");
  assert.ok(cssText.includes(".bf-vertical-block-wrapper"), "styles.css must include vertical writing-mode support");
  assert.ok(cssText.includes('.bf-translate-wrapper[data-bf-theme="background"]'), "styles.css must include element-scoped background theme");
  const dnrAll = JSON.parse(fs.readFileSync(path.join(ROOT, "rules/local_llm_cors.json"), "utf8"));
  assert.ok(dnrAll.some((r) => r.condition.urlFilter.includes("transmart.qq.com")));
  for (const modName of ["options/options.ts", "options/providers-ui.ts", "options/experts-ui.ts", "options/backup-ui.ts"]) {
    const src = fs.readFileSync(path.join(ROOT, modName), "utf8");
    assert.equal(/\.innerHTML\s*=/.test(src), false, `${modName} must not use innerHTML`);
  }
  console.log("   OK");
}

// 32. Same-Site Navigation Continuity (MPA Page 1 -> Page 2, Referrer-less, Opener Tab, Reload, Session Hydration) & Main-Area Gallery Guard
console.log("32. Testing same-site navigation continuity & main-area gallery fallback...");
{
  const { getMainDomain, isSameMainDomain } = await import("../shared/site-rules-core.ts");
  const { NavigationContinuityStore } = await import("../background/navigation-state.ts");
  const { mainContentScore, resolveTranslationRoots } = await import("../content/dom-walker.ts");

  assert.equal(getMainDomain("https://docs.example.com/page/1"), "example.com");
  assert.equal(getMainDomain("https://shop.bbc.co.uk/news/1"), "bbc.co.uk");
  assert.equal(getMainDomain("https://sub.site.com.cn/a"), "site.com.cn");
  assert.equal(isSameMainDomain("https://www.example.com/list?p=1", "https://m.example.com/list?p=2"), true);
  assert.equal(isSameMainDomain("https://a.example.com/1", "https://b.other.com/2"), false);
  assert.equal(isSameMainDomain("file:///D:/docs/page1.html", "file:///D:/docs/page2.html"), true);
  assert.equal(isSameMainDomain("file:///D:/docs/page1.html", "file:///D:/other/page2.html"), false);

  let fakeNow = 1_700_000_000_000;
  const sessionMem = {};
  const fakeSession = {
    get: async (k) => ({ [k]: sessionMem[k] }),
    set: async (obj) => { Object.assign(sessionMem, structuredClone(obj)); },
  };
  const baseCfg = mergeConfig({ autoTranslateSameSite: true });
  const store = new NavigationContinuityStore({ sessionStorage: fakeSession, nowFn: () => fakeNow });

  // 1) Page 1 translated -> same-tab Page 2 continues even with empty referrer (Referrer-Policy: no-referrer)
  store.recordTopFrameState(10, { active: true, url: "https://site.example.com/list?page=1", mode: "translation", area: "all", mask: true });
  store.onTabLoading(10);
  // Simulate a 302 redirect firing onTabLoading a second time before Page 2 runs
  store.onTabLoading(10);
  const contP2 = store.resolveContinuation({
    tabId: 10,
    pageUrl: "https://site.example.com/list?page=2",
    referrer: "",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(contP2?.active, true);
  assert.equal(contP2?.reason, "same-tab");
  assert.equal(contP2?.mode, "translation");
  assert.equal(contP2?.mask, true);

  // 2) Session hydration survives MV3 Service Worker cold restart between Page 2 and Page 3
  store.recordTopFrameState(10, { active: true, url: "https://site.example.com/list?page=2", mode: "dual", area: "all", mask: false });
  store.onTabLoading(10);
  const coldStore = new NavigationContinuityStore({ sessionStorage: fakeSession, nowFn: () => fakeNow + 5000 });
  await coldStore.ensureHydrated();
  const contP3 = coldStore.resolveContinuation({
    tabId: 10,
    pageUrl: "https://site.example.com/list?page=3",
    referrer: "",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(contP3?.active, true);
  assert.equal(contP3?.reason, "same-tab");

  // 3) Explicit reload resets to original (does NOT continue)
  coldStore.recordTopFrameState(10, { active: true, url: "https://site.example.com/list?page=3", mode: "dual" });
  coldStore.onTabLoading(10);
  const reloadRes = coldStore.resolveContinuation({
    tabId: 10,
    pageUrl: "https://site.example.com/list?page=3",
    referrer: "https://site.example.com/list?page=3",
    navigationType: "reload",
    config: baseCfg,
  });
  assert.equal(reloadRes, null);

  // 4) Cross-domain navigation does NOT continue and clears pending state
  coldStore.recordTopFrameState(10, { active: true, url: "https://site.example.com/list?page=3", mode: "dual" });
  coldStore.onTabLoading(10);
  const crossRes = coldStore.resolveContinuation({
    tabId: 10,
    pageUrl: "https://unrelated.org/home",
    referrer: "https://site.example.com/list?page=3",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(crossRes, null);

  // 5) New tab (target="_blank" + rel="noopener noreferrer") continues via openerTabId
  coldStore.recordTopFrameState(20, { active: true, url: "https://news.example.co.uk/index", mode: "dual", area: "main" });
  const openerRes = coldStore.resolveContinuation({
    tabId: 21,
    openerTabId: 20,
    pageUrl: "https://www.example.co.uk/article/42",
    referrer: "",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(openerRes?.active, true);
  assert.equal(openerRes?.reason, "opener-tab");
  assert.equal(openerRes?.area, "main");

  // 6) Referrer continuation works with strict-origin root referrer too
  const refRes = coldStore.resolveContinuation({
    tabId: 22,
    openerTabId: null,
    pageUrl: "https://news.example.co.uk/page/2",
    referrer: "https://news.example.co.uk/",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(refRes?.active, true);
  assert.equal(refRes?.reason, "referrer");

  // 7) User explicitly turns OFF translation -> next page does NOT continue
  coldStore.recordTopFrameState(20, { active: false, url: "https://news.example.co.uk/index" });
  coldStore.onTabLoading(20);
  const afterOff = coldStore.resolveContinuation({
    tabId: 20,
    pageUrl: "https://news.example.co.uk/page/2",
    referrer: "https://news.example.co.uk/index",
    navigationType: "navigate",
    config: baseCfg,
  });
  assert.equal(afterOff, null);

  // 8) autoTranslateSameSite: false or siteRule.enableAutoTranslateByReferrer: false disables continuation
  coldStore.recordTopFrameState(30, { active: true, url: "https://docs.test.dev/1" });
  coldStore.onTabLoading(30);
  assert.equal(
    coldStore.resolveContinuation({
      tabId: 30,
      pageUrl: "https://docs.test.dev/2",
      config: mergeConfig({ autoTranslateSameSite: false }),
    }),
    null,
  );

  // 9) tempTranslateDomainMinutes window works and expires cleanly
  const tempCfg = mergeConfig({ autoTranslateSameSite: false, tempTranslateDomainMinutes: 15 });
  coldStore.recordTopFrameState(40, { active: true, url: "https://temp.dev/p1" }, { tempTranslateDomainMinutes: 15 });
  const withinTemp = coldStore.resolveContinuation({
    tabId: 41,
    pageUrl: "https://temp.dev/p2",
    config: tempCfg,
  });
  assert.equal(withinTemp?.reason, "temp-domain");
  fakeNow += 20 * 60 * 1000;
  const expiredTemp = coldStore.resolveContinuation({
    tabId: 42,
    pageUrl: "https://temp.dev/p3",
    config: tempCfg,
  });
  assert.equal(expiredTemp, null);

  // 10) mainContentScore rejects a <div> nested inside an <a> banner link
  const bannerDiv = {
    nodeType: 1,
    tagName: "DIV",
    textContent: "Introducing Nova.storage €19.20/year for 1 TB storage • S3 API • FTP • rclone",
    matches: () => false,
    closest: (sel) => (sel === "a" ? { tagName: "A" } : null),
    cloneNode: function () { return { textContent: this.textContent, querySelectorAll: () => [] }; },
  };
  assert.equal(mainContentScore(bannerDiv), 0, "DIV nested inside an <a> banner must score 0");
  console.log("   OK");
}

// 33. Excluded Ancestor Precedence (X.com Quoted Username & Action Bar in Main Mode) + Bidi/Compact Count Filter
console.log("33. Testing excluded ancestor precedence (x.com main-area) & bidi/compact count filtering...");
{
  const { isExcludedElement, isTranslatableText, isAlreadyTargetLanguage } = await import("../content/dom-walker.ts");
  const { resolveMergedSiteRule } = await import("../shared/site-rules.ts");

  // 1) Bidi-wrapped numbers, pure currency/punctuation, & single-CJK-char counts ("1.7万", "5天")
  assert.equal(isTranslatableText("\u20662347\u2069"), false);
  assert.equal(isTranslatableText("2347\u200E"), false);
  assert.equal(isTranslatableText("$19.99"), false);
  assert.equal(isTranslatableText("￥199.00"), false);
  assert.equal(isTranslatableText("10m"), true);
  assert.equal(isTranslatableText("€19.20/year for 1 TB storage"), true);
  assert.equal(isAlreadyTargetLanguage("1.7万", "zh-CN"), true);
  assert.equal(isAlreadyTargetLanguage("5天", "zh-CN"), true);
  assert.equal(isAlreadyTargetLanguage("1.7万", "en"), false);

  // 2) Strict ancestor matching excludeSelectors must NOT be rescued by broad descendant includeSelectors
  const excludedAnc = {
    nodeType: 1,
    tagName: "DIV",
    matches: (sel) => sel === "[class='css-175oi2r r-1wbh5a2 r-dnmrzs']",
  };
  const quotedNameSpan = {
    nodeType: 1,
    tagName: "SPAN",
    matches: (sel) => sel === "[data-testid='tweet'] .css-175oi2r span",
    closest: (sel) => (sel === "[class='css-175oi2r r-1wbh5a2 r-dnmrzs']" ? excludedAnc : null),
  };
  assert.equal(
    isExcludedElement(quotedNameSpan, ["[class='css-175oi2r r-1wbh5a2 r-dnmrzs']"], [], {
      includeSelectors: ["[data-testid='tweet'] .css-175oi2r span"],
    }),
    true,
    "Quoted username <span> inside excluded ancestor must stay excluded even in main-area selector mode",
  );

  // 3) Merged x.com rule must drop overly broad tweet-span selectors and include semantic action bar & structural quoted-author excludes
  const xRule = resolveMergedSiteRule("https://x.com/home");
  assert.equal(xRule.selectors.includes("[data-testid='tweet'] .css-175oi2r span"), false);
  assert.equal(xRule.selectors.includes("span[class='css-1jxf684 r-bcqeeo r-1ttztb7 r-qvutc0 r-poiln3 r-n6v787 r-1cwl3u0']"), false);
  assert.ok(xRule.selectors.includes("[data-testid='tweetText']"));
  assert.ok(xRule.selectors.includes("[data-testid='cardPoll']"));
  assert.ok(xRule.excludeSelectors.includes("[data-testid='like']"));
  assert.ok(xRule.excludeSelectors.includes("[data-testid='app-text-transition-container']"));
  assert.ok(xRule.excludeSelectors.includes("[data-testid='Tweet-User-Avatar'] + div"));
  assert.ok(xRule.excludeSelectors.some((s) => s.includes("UserAvatar-Container-") && s.includes(":has(time)")));
  assert.ok(xRule.selectors.includes("article div[dir='auto'].whitespace-pre-wrap.letterforms-chirp"));
  assert.ok(xRule.coreExcludeSelectors.includes(".x-middot-group"));
  assert.ok(xRule.coreExcludeSelectors.includes("[data-anchor-to-hovered-child]"));
  assert.ok(xRule.coreExcludeSelectors.includes("[data-engagement-action]"));
  assert.ok(xRule.coreExcludeSelectors.includes(".x-animated-count-visual"));
  assert.ok(xRule.coreExcludeSelectors.includes("[id$='-counts']"));
  assert.ok(xRule.excludeSelectors.includes("article[data-testid='tweet'] [role='group']"));
  console.log("   OK");
}

// 34. Deep Audit Security, Engine, Concurrency & Contract Fixes
console.log("34. Testing deep audit security, PermitGate, site-rules, lang/PII/CSV, DOM & provider fixes...");
{
  const { GENERAL_RULE, isSafeRuleAttribute, matchUrlPattern, validateSiteRules } = await import("../shared/site-rules.ts");
  const { isSameLang, normalizeLang, detectLang } = await import("../shared/lang.ts");
  const { maskPiiText, restorePiiText } = await import("../shared/pii-guard.ts");
  const { parseGlossaryCsv, serializeGlossaryCsv, collectActiveGlossaryEntries } = await import("../shared/ai-experts.ts");
  const { mergeConfig } = await import("../shared/constants.ts");
  const { t } = await import("../shared/i18n.ts");
  const { PermitGate } = await import("../background/permit-gate.ts");
  const { supportsLanguagePair, buildAzureOpenAiUrl, renderBodyTemplate } = await import("../background/mt-providers.ts");
  const { decryptSecret, encryptConfigSecrets, hasEncryptedSecrets } = await import("../background/crypto.ts");
  const { testTranslationService, translateTextsWithMeta } = await import("../background/providers.ts");
  const { renderTranslatedIntoFragment, decodeHtmlEntitiesText, isExcludedElement } = await import("../content/dom-walker.ts");

  // 1) DNR static ruleset disabled & dead rules removed; SW registers extension-scoped session DNR rules
  const mf = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(mf.declarative_net_request.rule_resources[0].enabled, false, "Static unscoped DNR ruleset must be disabled");
  assert.equal(mf.web_accessible_resources[0].resources.includes("shared/ai-experts.js"), false);
  const dnrList = JSON.parse(fs.readFileSync(path.join(ROOT, "rules/local_llm_cors.json"), "utf8"));
  assert.equal(dnrList.length, 3, "Dead Volcengine CRX / DeepL JSONRPC DNR rules must be removed");
  const swSrc = [
    "background/service-worker.ts",
    "background/sw-dnr.ts",
    "background/sw-config.ts",
    "background/sw-rpc.ts",
  ]
    .map((p) => fs.readFileSync(path.join(ROOT, p), "utf8"))
    .join("\n");
  assert.ok(swSrc.includes("initiatorDomains: [extId]"), "SW must scope dynamic/session DNR rules to extension ID");
  assert.ok(swSrc.includes("sanitizeConfigForContent"), "SW must strip secrets before sending config to content scripts");
  assert.ok(swSrc.includes("assertPrivilegedSender"), "SW must gate privileged admin RPCs");
  assert.equal(fs.existsSync(path.join(ROOT, "shared/ui-tokens.css")), false, "Dead ui-tokens.css must be removed");

  // 2) Universal XSS blocked in validateSiteRules & isSafeRuleAttribute
  assert.equal(isSafeRuleAttribute("onclick", "alert(1)"), false);
  assert.equal(isSafeRuleAttribute("href", "javascript:alert(1)"), false);
  assert.equal(isSafeRuleAttribute("style", "background:url(https://evil.com/leak)"), false);
  assert.equal(isSafeRuleAttribute("style", "inset: unset;"), true);
  assert.equal(isSafeRuleAttribute("data-custom", "1"), true);
  assert.equal(validateSiteRules({ matches: ["example.com"], globalAttributes: { body: { onmousemove: "x()" } } }).ok, false);
  assert.equal(validateSiteRules({ matches: ["example.com"], excludeSelectorsRegexes: { ".item": ["^foo"] } }).ok, true);

  // 3) GENERAL_RULE preserves Open Translate's own mutationExcludeSelectors
  assert.ok(GENERAL_RULE.mutationExcludeSelectors.includes("[data-bf-translated]"));
  assert.ok(GENERAL_RULE.mutationExcludeSelectors.includes(".bf-translate-wrapper"));
  assert.ok(GENERAL_RULE.mutationExcludeSelectors.includes("#bilingual-flow-shadow-host"));
  assert.ok(GENERAL_RULE.mutationExcludeSelectors.includes("span.highlighter--highlighted"));

  // 4) matchUrlPattern & globToRegExp fixes
  assert.equal(matchUrlPattern("https://www.jetbrains.com/", ["https://*.jetbrains.com"]), true);
  assert.equal(matchUrlPattern("https://www.google.com/search?q=hello", ["*.google.com/search"]), true);
  assert.equal(matchUrlPattern("https://example.com/foo?other=2", ["https://example.com/foo?bar=1"]), false);
  assert.equal(matchUrlPattern("https://example.com/foo?bar=1", ["https://example.com/foo?bar=1"]), true);

  // 5) lang.js & i18n.js fixes
  assert.equal(isSameLang("uk", "pl"), false, "Two unknown languages normalizing to auto must not be equal");
  assert.equal(normalizeLang("zh-cmn-Hant"), "zh-TW");
  assert.equal(detectLang("Phở bò Hà Nội rất ngon và phổ biến"), "vi");
  assert.equal(t("search.bilingualButton", {}, "zh-TW"), "雙語擴展搜尋");

  // 6) PII guard false-positive & placeholder-collision fixes
  const verMask = maskPiiText("Upgrade Node 18.19.0.1 and Version 1.2.3.4 today.");
  assert.equal(verMask.tokens.length, 0, "Software version numbers must not be masked as IPv4");
  const tsMask = maskPiiText("Order 1234567890 at timestamp 1700000000123");
  assert.equal(tsMask.tokens.length, 0, "Plain numeric order IDs/timestamps must not be masked as phones");
  const colMask = maskPiiText("Literal [[PII_EMAIL_0]] and real user@example.com");
  assert.notEqual(colMask.tokens[0].placeholder, "[[PII_EMAIL_0]]", "Must avoid colliding with literal placeholder");
  assert.equal(restorePiiText(colMask.maskedText, colMask.tokens), "Literal [[PII_EMAIL_0]] and real user@example.com");
  const fuzzyRestored = restorePiiText("联系 [PII EMAIL 1] 获取帮助", [{ placeholder: "[[PII_EMAIL_1]]", original: "a@b.com" }]);
  assert.equal(fuzzyRestored, "联系 a@b.com 获取帮助");

  // 7) CSV RFC4180 multiline / 3-col / formula injection & site-scoped glossary guard
  const parsedCsv = parseGlossaryCsv('"Multi\nLine","多\n行"\nLLM,大语言模型,AI note\nSource,来源');
  assert.equal(parsedCsv.length, 3);
  assert.equal(parsedCsv[0].source, "Multi\nLine");
  assert.equal(parsedCsv[1].target, "大语言模型");
  assert.equal(parsedCsv[2].source, "Source");
  const exportedCsv = serializeGlossaryCsv([{ source: "=CMD()", target: "+1+1" }]);
  assert.ok(exportedCsv.includes("\"'=CMD()\",\"'+1+1\""), "CSV export must neutralize spreadsheet formula injection");
  const emptyUrlGloss = collectActiveGlossaryEntries(
    { builtinGlossaryEnabled: { "builtin-esports": true }, glossaries: [], glossary: [] },
    "",
    matchUrlPattern,
  );
  assert.equal(emptyUrlGloss.length, 0, "Site-scoped glossaries must not leak when pageUrl is empty");

  // 8) mergeConfig deep sanitization & selectionMode sync
  const merged = mergeConfig({ selectionMode: "icon", selectionTriggerMode: "direct", userBlockUrls: null });
  assert.equal(merged.selectionMode, "direct");
  assert.deepEqual(merged.userBlockUrls, []);

  // 9) PermitGate.reportRateLimit preserves configured limit & minIntervalMs
  const pg = new PermitGate();
  const ow = await pg.acquire("fast-svc", { limit: 20, minIntervalMs: 150 });
  pg.release("fast-svc", ow);
  pg.reportRateLimit("fast-svc", 200);
  const pgSnap = pg.snapshot().find((b) => b.key === "fast-svc");
  assert.equal(pgSnap.limit, 20, "reportRateLimit must not clobber configured limit to 4");
  assert.equal(pgSnap.effectiveLimit, 10, "reportRateLimit must halve from 20 -> 10");

  // 10) MT aliases, Azure OpenAI empty URL, body template in string literal, crypto UX
  assert.equal(supportsLanguagePair("bing-free", "en", "zh-CN"), true);
  assert.equal(supportsLanguagePair("azure-translator", "en", "zh-CN"), true);
  assert.equal(buildAzureOpenAiUrl("", "gpt-4o"), "");
  assert.equal(
    JSON.parse(renderBodyTemplate('{"prompt":"Translate to {{to}}: {{text}}"}', { to: "zh-CN", text: 'Hi "Bob"' })).prompt,
    'Translate to zh-CN: Hi "Bob"',
  );
  const defEncrypted = await encryptConfigSecrets(mergeConfig(null), "pw123");
  assert.equal(hasEncryptedSecrets(defEncrypted), false, "Default ollama/lmstudio placeholders must not trigger PBKDF2");
  await assert.rejects(() => decryptSecret("bf_aes_0123456789abcdef" + Buffer.alloc(60, 1).toString("base64"), "wrong"), /解密失败/);

  // 11) testTranslationService disables fallbackService & custom provider systemPrompt reaches LLM
  const savedFetch = globalThis.fetch;
  try {
    let seenSysPrompt = "";
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init?.body || "{}");
      seenSysPrompt = body?.messages?.[0]?.content || "";
      return {
        ok: true,
        headers: { get: () => "application/json" },
        json: async () => ({ choices: [{ message: { content: "定制译文" } }] }),
      };
    };
    const customSysCfg = mergeConfig({
      activeExpertId: "smart",
      providers: {
        openai: { apiKey: "sk-test", systemPrompt: "CUSTOM_SYSTEM_RULE {{to}}", stream: false },
      },
    });
    await translateTextsWithMeta(["Hello"], customSysCfg, { providerId: "openai", to: "zh-CN" });
    assert.ok(seenSysPrompt.includes("CUSTOM_SYSTEM_RULE"), "Custom provider systemPrompt must be used under default general expert");

    globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => "boom", headers: { get: () => null } });
    const testRes = await testTranslationService("openai", mergeConfig({
      providers: { openai: { apiKey: "sk-test", fallbackService: "mock", stream: false } },
    }));
    assert.equal(testRes.ok, false, "testTranslationService must not mask broken primary provider via fallbackService");
  } finally {
    globalThis.fetch = savedFetch;
  }

  // 12) Self-closing <span id="0" translate="no"/>, HTML entity decoding, lowercase <svg> exclusion
  const miniDoc = {
    createDocumentFragment: () => ({ children: [], appendChild(n) { this.children.push(n); } }),
    createTextNode: (t) => ({ nodeType: 3, nodeValue: t }),
    createElement: (tag) => ({ nodeType: 1, tagName: tag.toUpperCase(), attrs: {}, children: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(n) { this.children.push(n); } }),
  };
  const stayClone = { nodeType: 1, tagName: "CODE", nodeValue: "x", removeAttribute() {}, cloneNode() { return { nodeType: 1, tagName: "CODE", text: "foo()", removeAttribute() {} }; } };
  const frag = renderTranslatedIntoFragment(
    'AT&amp;T &lt;1&gt; <span id="0" translate="no"/> trailing text',
    [{ stayOriginal: true, originalEl: stayClone }],
    miniDoc,
  );
  assert.equal(frag.children.length, 3, "Self-closing stayOriginal tag must not swallow trailing text");
  assert.equal(frag.children[0].nodeValue, "AT&T <1> ");
  assert.equal(frag.children[2].nodeValue, " trailing text");
  assert.equal(decodeHtmlEntitiesText("a &lt; b &amp; c &#39;d&#39;"), "a < b & c 'd'");
  assert.equal(
    isExcludedElement({ nodeType: 1, tagName: "svg", namespaceURI: "http://www.w3.org/2000/svg" }),
    true,
    "Lowercase <svg> elements must be excluded",
  );
  console.log("   OK");
}

// 35. Modular zero-dependency node:test suites (tests/unit/*.test.mjs)
console.log("35. Running modular node:test suites under tests/unit/...");
{
  const unitDir = path.join(ROOT, "tests", "unit");
  const unitFiles = fs
    .readdirSync(unitDir)
    .filter((f) => f.endsWith(".test.mjs"))
    .sort()
    .map((f) => path.join(unitDir, f));
  assert.ok(unitFiles.length >= 5, `Expected at least 5 modular unit suites, found ${unitFiles.length}`);
  const run = spawnSync(process.execPath, ["--test", ...unitFiles], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (run.status !== 0) {
    console.error(run.stdout || "");
    console.error(run.stderr || "");
    throw new Error(`node:test modular suites failed with exit code ${run.status}`);
  }
  console.log(`   OK (${unitFiles.length} node:test suites passed)`);
}

console.log("\nALL TESTS PASSED!");
