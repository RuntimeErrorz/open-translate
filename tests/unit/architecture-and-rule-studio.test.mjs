import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  computePatternSpecificity,
  mergeSiteRules,
  resolveMergedSiteRuleWithTrace,
} from "../../shared/site-rules.ts";
import { diagnoseElement, simulateRuleDiff } from "../../content/dom-inspector.ts";
import { RecordStore } from "../../content/record-store.ts";
import { matchesShortcut, shortcutAllowedInInput } from "../../content/shortcut-router.ts";
import { InputBoxTranslator } from "../../content/input-translator.ts";
import { RULE_PICKER_HOST_ID, RulePickerOverlay } from "../../content/rule-picker-overlay.ts";
import { RulePicker } from "../../content/rule-picker.ts";
import {
  getEditOverridesData,
  setEditOverrideData,
  clearEditOverridesData,
  importCustomSiteRuleForSiteData,
} from "../../background/sw-config.ts";
import { registerRpcRouter } from "../../background/sw-rpc.ts";
import { NavigationContinuityStore } from "../../background/navigation-state.ts";
import { CONFIG_STORAGE_KEY, DEFAULT_CONFIG } from "../../shared/constants.ts";

function createDomHarness() {
  const allNodes = [];
  const makeNode = (tag, { className = "", attrs = {} } = {}, children = []) => {
    const attrMap = new Map(Object.entries(attrs));
    const classSet = new Set(className ? className.trim().split(/\s+/).filter(Boolean) : []);
    const node = {
      nodeType: 1,
      tagName: String(tag || "DIV").toUpperCase(),
      get className() { return Array.from(classSet).join(" "); },
      set className(v) {
        classSet.clear();
        for (const c of String(v || "").trim().split(/\s+/).filter(Boolean)) classSet.add(c);
      },
      isConnected: false,
      parentElement: null,
      parentNode: null,
      childNodes: [],
      children: [],
      value: "",
      selectionStart: 0,
      selectionEnd: 0,
      ownerDocument: null,
      get textContent() {
        return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join("");
      },
      get innerText() {
        return this.textContent;
      },
      hasAttribute: (k) => attrMap.has(k),
      getAttribute: (k) => attrMap.get(k) ?? null,
      setAttribute: (k, v) => attrMap.set(k, String(v)),
      removeAttribute: (k) => attrMap.delete(k),
      classList: {
        add: (...cs) => cs.forEach((c) => classSet.add(c)),
        remove: (...cs) => cs.forEach((c) => classSet.delete(c)),
        contains: (c) => classSet.has(c),
      },
      matches(sel) {
        return String(sel || "")
          .split(",")
          .map((s) => s.trim())
          .some((part) => {
            if (!part) return false;
            if (part.startsWith(".")) return classSet.has(part.slice(1));
            if (part.startsWith("#")) return attrMap.get("id") === part.slice(1);
            return part.toUpperCase() === this.tagName;
          });
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur.matches?.(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      appendChild(child) {
        child.parentNode = this;
        if (child.nodeType === 1) {
          child.parentElement = this;
          child.isConnected = this.isConnected;
          this.children.push(child);
        }
        this.childNodes.push(child);
        return child;
      },
      remove() {
        if (this.parentNode) {
          this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this);
          this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
          this.parentNode = null;
          this.parentElement = null;
        }
        this.isConnected = false;
      },
      dispatchEvent() { return true; },
      focus() {},
      querySelectorAll(sel) {
        if (sel === "*") return this.children.slice();
        return this.children.filter((c) => c.matches(sel));
      },
      getRootNode() { return doc; },
    };
    for (const c of children) node.appendChild(c);
    return node;
  };
  const body = makeNode("BODY");
  body.isConnected = true;
  const origAppend = body.appendChild.bind(body);
  body.appendChild = (child) => {
    const res = origAppend(child);
    if (child.nodeType === 1) {
      child.isConnected = true;
      allNodes.push(child);
    }
    return res;
  };
  const doc = {
    body,
    querySelectorAll(sel) {
      if (sel === "*") return allNodes.filter((n) => n.isConnected);
      return allNodes.filter((n) => n.isConnected && n.matches(sel));
    },
  };
  body.ownerDocument = doc;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevEvent = globalThis.Event;
  const prevLoc = globalThis.location;
  globalThis.document = doc;
  globalThis.location = { href: "https://example.com/page", hostname: "example.com", protocol: "https:" };
  globalThis.window = { innerWidth: 1280, innerHeight: 800, getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }) };
  if (typeof globalThis.Event === "undefined") {
    globalThis.Event = class Event { constructor(type) { this.type = type; } };
  }
  return {
    doc,
    makeEl: (_d, tag, opts, kids) => {
      const el = makeNode(tag, opts, kids);
      el.ownerDocument = doc;
      return el;
    },
    makeText: (_d, text) => ({ nodeType: 3, nodeValue: String(text) }),
    restore() {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
      if (prevEvent === undefined) delete globalThis.Event;
      else globalThis.Event = prevEvent;
      if (prevLoc === undefined) delete globalThis.location;
      else globalThis.location = prevLoc;
    },
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "../..");

function createMockChromeStorage(initial = {}) {
  const store = { ...initial };
  const tabMessages = [];
  const messageListeners = [];
  const prevChrome = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        async get(keys) {
          if (typeof keys === "string") return { [keys]: store[keys] };
          if (Array.isArray(keys)) {
            const out = {};
            for (const k of keys) out[k] = store[k];
            return out;
          }
          return { ...store };
        },
        async set(obj) {
          Object.assign(store, obj);
        },
        async remove(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) delete store[k];
        },
      },
    },
    tabs: {
      async query() {
        return [{ id: 101, url: "https://example.com/article" }];
      },
      async sendMessage(tabId, msg, opts) {
        tabMessages.push({ tabId, msg, opts });
        return { ok: true };
      },
    },
    runtime: {
      id: "test-ext-id",
      getURL(p = "") {
        return `chrome-extension://test-ext-id/${String(p).replace(/^\/+/, "")}`;
      },
      onMessage: {
        addListener(fn) {
          messageListeners.push(fn);
        },
      },
    },
  };
  const sendRpc = (method, data, sender) =>
    new Promise((resolve, reject) => {
      const listener = messageListeners[messageListeners.length - 1];
      listener({ namespace: "bilingualFlow", method, data }, sender, (resp) => {
        if (!resp?.ok) reject(new Error(resp?.error || "RPC failed"));
        else resolve(resp.value);
      });
    });
  return {
    store,
    tabMessages,
    sendRpc,
    restore() {
      if (prevChrome === undefined) delete globalThis.chrome;
      else globalThis.chrome = prevChrome;
    },
  };
}

describe("High-risk architecture upgrades & Rule Studio v2", () => {
  it("P0 #1 & #2: TRUSTED_CONTEXTS isolation, sanitized config push, SW edit-store RPC, and SW guard registry", async () => {
    const swSrc = fs.readFileSync(path.join(WORKSPACE, "background/service-worker.ts"), "utf8");
    assert.match(swSrc, /setAccessLevel\?\.\(\{\s*accessLevel:\s*"TRUSTED_CONTEXTS"\s*\}\)/);
    assert.match(swSrc, /clearGuardTab/);

    const guardSrc = fs.readFileSync(path.join(WORKSPACE, "content/guard.ts"), "utf8");
    assert.doesNotMatch(guardSrc, /new\s+BroadcastChannel/);
    assert.doesNotMatch(guardSrc, /dataset\.bfGuardInstance\s*=/);
    assert.match(guardSrc, /registerGuardInstance/);
    assert.match(guardSrc, /retireGuardInstance/);

    const mock = createMockChromeStorage({
      [CONFIG_STORAGE_KEY]: {
        ...DEFAULT_CONFIG,
        userBlockUrls: ["blocked.example.com"],
      },
    });
    try {
      registerRpcRouter(new NavigationContinuityStore());
      // SW-mediated guard registry retires prior instance on same (tabId, frameId)
      const reg1 = await mock.sendRpc(
        "registerGuardInstance",
        { instanceId: "inst-1", href: "https://allowed.example.com/page" },
        { id: "test-ext-id", tab: { id: 7, url: "https://allowed.example.com/page" }, frameId: 0 },
      );
      assert.equal(reg1.ok, true);
      assert.equal(reg1.blocked, false);
      assert.equal(mock.tabMessages.length, 0);

      const reg2 = await mock.sendRpc(
        "registerGuardInstance",
        { instanceId: "inst-2", href: "https://allowed.example.com/page" },
        { id: "test-ext-id", tab: { id: 7, url: "https://allowed.example.com/page" }, frameId: 0 },
      );
      assert.equal(reg2.ok, true);
      assert.equal(mock.tabMessages.length, 1);
      assert.equal(mock.tabMessages[0].msg.action, "retireGuardInstance");
      assert.equal(mock.tabMessages[0].msg.activeInstanceId, "inst-2");
      assert.deepEqual(mock.tabMessages[0].opts, { frameId: 0 });

      const regBlocked = await mock.sendRpc(
        "registerGuardInstance",
        { instanceId: "inst-3", href: "https://blocked.example.com/secret" },
        { id: "test-ext-id", tab: { id: 8, url: "https://blocked.example.com/secret" }, frameId: 0 },
      );
      assert.equal(regBlocked.blocked, true);

      const overlaySrc = fs.readFileSync(path.join(WORKSPACE, "content/ui-overlay.ts"), "utf8");
      assert.doesNotMatch(overlaySrc, /chrome\??\.storage\??\.local/);

      // SW-serialized edit-store RPCs + tab sync broadcasts
      await setEditOverrideData("hash-a", "自定义译文 A");
      await setEditOverrideData("hash-b", "自定义译文 B");
      const all = await getEditOverridesData();
      assert.equal(all["hash-a"].value, "自定义译文 A");
      assert.equal(all["hash-b"].value, "自定义译文 B");
      await setEditOverrideData("hash-a", null);
      const afterDel = await getEditOverridesData();
      assert.equal(afterDel["hash-a"], undefined);
      assert.equal(afterDel["hash-b"].value, "自定义译文 B");
      await clearEditOverridesData();
      assert.deepEqual(await getEditOverridesData(), {});
      await new Promise((r) => setTimeout(r, 0));
      assert.ok(mock.tabMessages.some((m) => m.msg.action === "editOverridesUpdated" && m.msg.cleared === true));
    } finally {
      mock.restore();
    }
  });

  it("P2 #5: deterministic specificity ordering prevents generic wildcard rules from overriding specific site/path rules", () => {
    assert.ok(computePatternSpecificity("reddit.com/search/*") > computePatternSpecificity("reddit.com"));
    assert.ok(computePatternSpecificity("reddit.com") > computePatternSpecificity("*.reddit.com"));
    assert.ok(computePatternSpecificity("*.reddit.com") > computePatternSpecificity("*"));

    const customRules = [
      {
        id: "exact-path",
        matches: ["docs.example.com/guide/*"],
        excludeSelectors: [".path-skip"],
      },
      {
        id: "generic-wildcard",
        matches: ["*"],
        excludeSelectors: [".global-skip"],
      },
    ];
    const { rule, trace } = resolveMergedSiteRuleWithTrace("https://docs.example.com/guide/intro", {
      generatedRules: [],
      customRules,
      remoteRules: [],
    });

    // Even though generic-wildcard appeared AFTER exact-path in array order, exact-path has higher specificity
    const customTraces = trace.matchedRules.filter((m) => m.layer === "custom");
    assert.equal(customTraces.length, 2);
    assert.equal(customTraces[0].id, "generic-wildcard");
    assert.equal(customTraces[1].id, "exact-path");
    assert.ok(customTraces[1].specificity > customTraces[0].specificity);
    // Higher-specificity exact-path wins replace-style excludeSelectors (generic-wildcard's .global-skip is overwritten)
    assert.equal(rule.excludeSelectors.includes(".path-skip"), true);
    assert.equal(rule.excludeSelectors.includes(".global-skip"), false);
    assert.equal(trace.selectorOwners.excludeSelectors[".path-skip"].ruleId, "exact-path");
    assert.equal(trace.selectorOwners.excludeSelectors[".path-skip"].layer, "custom");
  });

  it("P1 #3: RecordStore single teardown choke point cleans attributes, wrappers, observers, and disconnected nodes", () => {
    const { doc, makeEl, makeText, restore } = createDomHarness();
    try {
      const store = new RecordStore();
      const el = makeEl(doc, "p", { attrs: { "data-bf-translated": "1", "data-bf-walked": "1" } }, [
        makeText(doc, "Hello world"),
      ]);
      const wrapper = makeEl(doc, "span", { className: "bf-translate-wrapper" }, [makeText(doc, "你好世界")]);
      el.appendChild(wrapper);
      doc.body.appendChild(el);

      let highlightUndone = false;
      const unobserved = [];
      const rec = {
        el,
        wrapper,
        undoHighlights: () => { highlightUndone = true; },
        preFormattedAdded: true,
        inPlaceBackup: null,
        clampTargets: [],
      };
      el.classList.add("bf-preformatted");
      store.records.add(rec);
      store.recordByEl.set(el, rec);
      store.trackedElements.add(el);

      const ctx = {
        markPluginMutation: () => {},
        io: { unobserve: (n) => unobserved.push(["io", n]) },
        deferredIo: { unobserve: (n) => unobserved.push(["deferredIo", n]) },
        resizeObserver: { unobserve: (n) => unobserved.push(["ro", n]) },
        observedResizeTargets: new WeakMap(),
        pendingResizeRecs: new Set([rec]),
        elementCache: new WeakMap([[el, { hash: "h" }]]),
      };

      store.teardownRecord(rec, ctx, { removeFromTracking: true });
      assert.equal(highlightUndone, true);
      assert.equal(el.classList.contains("bf-preformatted"), false);
      assert.equal(el.hasAttribute("data-bf-translated"), false);
      assert.equal(rec.wrapper, null);
      assert.equal(store.records.size, 0);
      assert.equal(store.recordByEl.size, 0);
      assert.equal(store.trackedElements.size, 0);
      assert.equal(ctx.pendingResizeRecs.size, 0);
      assert.equal(ctx.elementCache.has(el), false);
      assert.ok(unobserved.length >= 3);

      // Disconnected node pruning
      const ghost = makeEl(doc, "p", {}, [makeText(doc, "Detached")]);
      const ghostRec = { el: ghost, wrapper: null, clampTargets: [] };
      store.records.add(ghostRec);
      store.recordByEl.set(ghost, ghostRec);
      store.trackedElements.add(ghost);
      const nextQueue = store.pruneDisconnected(ctx, [ghostRec], true);
      assert.equal(nextQueue.length, 0);
      assert.equal(store.records.size, 0);
      assert.equal(store.trackedElements.size, 0);
    } finally {
      restore();
    }
  });

  it("P1 #3: shortcut-router accurately matches combos and gates input focus", () => {
    assert.equal(
      matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, key: "q", code: "KeyQ" }, "Alt+Q"),
      true,
    );
    assert.equal(
      matchesShortcut({ altKey: true, ctrlKey: false, shiftKey: true, metaKey: false, key: "Q", code: "KeyQ" }, "Alt+Shift+Q"),
      true,
    );
    assert.equal(shortcutAllowedInInput("Ctrl+Alt+U"), true);
    assert.equal(shortcutAllowedInInput("Alt+U"), false);
    assert.equal(shortcutAllowedInInput("Shift+A"), false);
  });

  it("P2 #6: InputBoxTranslator supports partial selection replacement and Ctrl/Cmd+Z undo snapshot", async () => {
    const { doc, makeEl, restore } = createDomHarness();
    try {
      const input = makeEl(doc, "textarea");
      input.value = "Hello world today";
      input.selectionStart = 6;
      input.selectionEnd = 11;
      input.setSelectionRange = (s, e) => {
        input.selectionStart = s;
        input.selectionEnd = e;
      };
      doc.body.appendChild(input);

      const tool = new InputBoxTranslator(
        async () => ({ translations: ["世界"] }),
        () => ({ enabled: true, enableInputTranslation: true, inputTargetLanguage: "zh-CN", inputConfirmLength: 0 }),
      );
      tool._writeValue(input, "世界", { start: 6, end: 11 });
      assert.equal(input.value, "Hello 世界 today");
      assert.equal(input.selectionStart, 8);
      assert.equal(input.selectionEnd, 8);

      // Full translateActiveInput records undo snapshot and restores cleanly
      input.value = "Good morning";
      input.selectionStart = 0;
      input.selectionEnd = 0;
      await tool.translateActiveInput(input);
      assert.equal(input.value, "世界");
      assert.ok(tool._lastUndo);
      assert.equal(tool._lastUndo.prevValue, "Good morning");
      assert.equal(tool._lastUndo.appliedValue, "世界");
    } finally {
      restore();
    }
  });

  it("Future #4 (Rule Studio v2): diagnoseElement reports exact rule provenance, simulateRuleDiff computes dry-run impact, and SW import pins hostname & strips CSS", async () => {
    const { doc, makeEl, makeText, restore } = createDomHarness();
    try {
      const p1 = makeEl(doc, "p", { className: "keep-me" }, [
        makeText(doc, "This is a normal English paragraph ready for bilingual translation."),
      ]);
      const p2 = makeEl(doc, "p", { className: "promo-banner" }, [
        makeText(doc, "Promotional English banner that should be excluded by custom site rule."),
      ]);
      doc.body.appendChild(p1);
      doc.body.appendChild(p2);

      const { rule, trace } = resolveMergedSiteRuleWithTrace("https://news.example.com/post/1", {
        generatedRules: [],
        remoteRules: [],
        customRules: [
          {
            id: "picker-news.example.com",
            matches: ["news.example.com"],
            additionalExcludeSelectors: [".promo-banner"],
          },
        ],
      });

      const diag2 = diagnoseElement(p2, rule, { targetLanguage: "zh-CN" }, { translationArea: "all", root: doc, trace });
      assert.equal(diag2.eligible, false);
      assert.equal(diag2.status, "excluded_by_rule");
      assert.equal(diag2.matchedSelector, ".promo-banner");
      assert.deepEqual(diag2.matchedRuleSource, {
        ruleId: "picker-news.example.com",
        layer: "custom",
        field: "excludeSelectors",
      });
      assert.ok(diag2.activeRuleChain.some((m) => m.id === "picker-news.example.com" && m.layer === "custom"));

      // Dry-run diff: adding `.keep-me` to additionalExcludeSelectors should mark p1 as newlyExcluded
      const candidateExclude = mergeSiteRules(rule, { additionalExcludeSelectors: [".keep-me"] });
      const diffExclude = simulateRuleDiff(doc, rule, candidateExclude, { targetLanguage: "zh-CN" }, { translationArea: "all" });
      assert.equal(diffExclude.newlyExcluded.includes(p1), true);
      assert.equal(diffExclude.newlyTranslated.length, 0);

      // Dry-run diff: rescuing `.promo-banner` with skipIgnoreSelectors marks p2 as newlyTranslated
      const candidateRescue = mergeSiteRules(rule, { skipIgnoreSelectors: [".promo-banner"] });
      const diffRescue = simulateRuleDiff(doc, rule, candidateRescue, { targetLanguage: "zh-CN" }, { translationArea: "all" });
      assert.equal(diffRescue.newlyTranslated.includes(p2), true);

      // Verify RulePickerOverlay split exports cleanly alongside RulePicker
      assert.equal(RULE_PICKER_HOST_ID, "bf-rule-picker-host");
      assert.equal(typeof RulePickerOverlay, "function");
      assert.equal(typeof RulePicker, "function");

      // SW importCustomSiteRuleForSiteData: pins content sender to sender tab host & strips dangerous CSS fields
      const mock = createMockChromeStorage({
        [CONFIG_STORAGE_KEY]: { ...DEFAULT_CONFIG, customSiteRules: [] },
      });
      try {
        const res = await importCustomSiteRuleForSiteData(
          {
            id: "shared-rule",
            matches: ["*"],
            additionalExcludeSelectors: [".ads"],
            globalStyles: { body: "display:none" },
            injectedCss: "body { opacity: 0 }",
          },
          "https://evil.example.com/spoof",
          { id: "test-ext-id", tab: { id: 101, url: "https://news.example.com/article" }, frameId: 0 },
          true,
        );
        assert.equal(res.ok, true);
        assert.deepEqual(res.rule.matches, ["news.example.com"]);
        assert.deepEqual(res.rule.additionalExcludeSelectors, [".ads"]);
        assert.equal("globalStyles" in res.rule, false);
        assert.equal("injectedCss" in res.rule, false);

        // Invalid selector rule is rejected
        await assert.rejects(
          () =>
            importCustomSiteRuleForSiteData(
              { matches: ["news.example.com"], excludeSelectors: "not-an-array" },
              "https://news.example.com/article",
              { id: "test-ext-id", tab: { id: 101, url: "https://news.example.com/article" }, frameId: 0 },
              true,
            ),
          /must be an array/i,
        );
      } finally {
        mock.restore();
      }
    } finally {
      restore();
    }
  });

  it("P2 #7: Options uses section-scoped saveSections incremental patches instead of unconditional 70-field clobber", () => {
    const optSrc = fs.readFileSync(path.join(WORKSPACE, "options/options.ts"), "utf8");
    assert.match(optSrc, /function resolveSectionIdForControl/);
    assert.match(optSrc, /function saveSections\(/);
    assert.match(optSrc, /pendingDirtySections/);
    assert.match(optSrc, /scheduleAutoSave\(true,\s*"",\s*sectionId\)/);
  });
});
