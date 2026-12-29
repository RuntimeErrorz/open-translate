import { describe, it } from "node:test";
import assert from "node:assert/strict";

function createChromeMock() {
  const storageData = {};
  const sessionData = {};
  const msgListeners = [];
  const connectListeners = [];
  const storageListeners = [];
  const tabRemovedListeners = [];
  const tabUpdatedListeners = [];
  const dnrCalls = [];
  const badgeCalls = [];

  const chrome = {
    runtime: {
      id: "ext-test-id",
      getURL: (p = "") => `chrome-extension://ext-test-id/${String(p).replace(/^\/+/, "")}`,
      onMessage: { addListener: (fn) => msgListeners.push(fn) },
      onConnect: { addListener: (fn) => connectListeners.push(fn) },
      onInstalled: { addListener: () => {} },
      onStartup: { addListener: () => {} },
      lastError: null,
    },
    storage: {
      local: {
        get: async (key) => {
          if (typeof key === "string") return { [key]: storageData[key] };
          return { ...storageData };
        },
        set: async (obj) => {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) {
            changes[k] = { oldValue: storageData[k], newValue: v };
            storageData[k] = structuredClone(v);
          }
          for (const fn of storageListeners) fn(changes, "local");
        },
        remove: async (key) => {
          delete storageData[key];
        },
      },
      session: {
        get: async (key) => ({ [key]: sessionData[key] }),
        set: async (obj) => Object.assign(sessionData, obj),
      },
      onChanged: { addListener: (fn) => storageListeners.push(fn) },
    },
    declarativeNetRequest: {
      updateSessionRules: async (opts) => {
        dnrCalls.push(opts);
      },
    },
    tabs: {
      query: async () => [{ id: 1, url: "https://example.com/" }],
      get: async (id) => ({ id, windowId: 1, url: "https://example.com/" }),
      sendMessage: async () => true,
      captureVisibleTab: async () => "data:image/jpeg;base64,AA==",
      onRemoved: { addListener: (fn) => tabRemovedListeners.push(fn) },
      onReplaced: { addListener: () => {} },
      onUpdated: { addListener: (fn) => tabUpdatedListeners.push(fn) },
    },
    action: {
      setBadgeText: async (opts) => badgeCalls.push({ kind: "text", ...opts }),
      setBadgeBackgroundColor: async (opts) => badgeCalls.push({ kind: "color", ...opts }),
    },
    alarms: {
      create: () => {},
      clear: async () => true,
      get: async () => null,
      onAlarm: { addListener: () => {} },
    },
    contextMenus: {
      removeAll: (cb) => cb?.(),
      create: (_o, cb) => cb?.(),
      onClicked: { addListener: () => {} },
    },
    commands: {
      onCommand: { addListener: () => {} },
    },
    sidePanel: {
      open: async () => {},
    },
    windows: {
      getCurrent: async () => ({ id: 1 }),
    },
  };

  const invokeRpc = (method, data, sender) =>
    new Promise((resolve) => {
      for (const fn of msgListeners) {
        const handled = fn({ namespace: "bilingualFlow", method, data }, sender, resolve);
        if (handled) return;
      }
      resolve({ ok: false, error: "Unhandled" });
    });

  const openPort = (name, sender) => {
    const msgCbs = [];
    const discCbs = [];
    const received = [];
    let disconnected = false;
    const port = {
      name,
      sender,
      onMessage: { addListener: (cb) => msgCbs.push(cb) },
      onDisconnect: { addListener: (cb) => discCbs.push(cb) },
      postMessage: (m) => {
        if (disconnected) throw new Error("Port closed");
        received.push(m);
      },
      disconnect: () => {
        if (disconnected) return;
        disconnected = true;
        for (const cb of discCbs) cb();
      },
      _sendFromClient: (m) => {
        for (const cb of msgCbs) cb(m);
      },
      _received: received,
    };
    for (const fn of connectListeners) fn(port);
    return port;
  };

  return { chrome, storageData, dnrCalls, badgeCalls, invokeRpc, openPort, tabRemovedListeners, tabUpdatedListeners };
}

describe("background/service-worker.ts", async () => {
  const mock = createChromeMock();
  globalThis.chrome = mock.chrome;

  // Import service-worker after installing chrome mock
  await import("../../background/service-worker.ts");

  const privilegedSender = {
    id: "ext-test-id",
    url: "chrome-extension://ext-test-id/popup/popup.html",
  };
  const optionsTabSender = {
    id: "ext-test-id",
    tab: { id: 99, windowId: 1, url: "chrome-extension://ext-test-id/options/options.html" },
    frameId: 0,
    url: "chrome-extension://ext-test-id/options/options.html",
  };
  const embeddedExtIframeSender = {
    id: "ext-test-id",
    tab: { id: 42, windowId: 1, url: "https://evil.example/page" },
    frameId: 7,
    url: "chrome-extension://ext-test-id/options/options.html",
  };
  const contentSender = {
    id: "ext-test-id",
    tab: { id: 42, windowId: 1, url: "https://example.com/article" },
    frameId: 0,
    url: "https://example.com/article",
  };
  const subFrameSender = {
    id: "ext-test-id",
    tab: { id: 42, windowId: 1, url: "https://example.com/article" },
    frameId: 3,
    url: "https://embed.example.com/widget",
  };

  it("registers extension-scoped DNR session rules with initiatorDomains", () => {
    assert.ok(mock.dnrCalls.length >= 1, "syncScopedDnrRules must run on startup");
    const last = mock.dnrCalls[mock.dnrCalls.length - 1];
    assert.equal(last.addRules.length, 3);
    for (const r of last.addRules) {
      assert.deepEqual(r.condition.initiatorDomains, ["ext-test-id"]);
    }
  });

  it("sanitizes provider secrets for content senders while keeping them for privileged pages", async () => {
    const saveRes = await mock.invokeRpc(
      "saveConfig",
      {
        providers: {
          openai: { apiKey: "sk-super-secret-123" },
          "custom-http": { headersJson: '{"Authorization":"Bearer xyz"}' },
        },
      },
      privilegedSender,
    );
    assert.equal(saveRes.ok, true);

    const privCfg = await mock.invokeRpc("getConfig", {}, privilegedSender);
    assert.equal(privCfg.ok, true);
    assert.equal(privCfg.value.providers.openai.apiKey, "sk-super-secret-123");

    const contentCfg = await mock.invokeRpc("getConfig", {}, contentSender);
    assert.equal(contentCfg.ok, true);
    assert.equal(contentCfg.value.providers.openai.apiKey, "");
    assert.equal(contentCfg.value.providers["custom-http"].headersJson, "{}");
  });

  it("restricts content script saveConfig to UI-only keys and blocks privileged RPCs", async () => {
    const res = await mock.invokeRpc(
      "saveConfig",
      {
        translationMode: "translation",
        providers: { openai: { apiKey: "hijacked", apiUrl: "https://evil.test/" } },
        customGlobalCss: "body { display:none }",
      },
      contentSender,
    );
    assert.equal(res.ok, true);
    assert.equal(res.value.translationMode, "translation");
    assert.equal(res.value.customGlobalCss, "");

    const privCfg = await mock.invokeRpc("getConfig", {}, privilegedSender);
    assert.equal(privCfg.value.providers.openai.apiKey, "sk-super-secret-123");

    for (const method of ["exportConfig", "resetConfig", "clearCache", "testService", "getPermitSnapshot"]) {
      const denied = await mock.invokeRpc(method, {}, contentSender);
      assert.equal(denied.ok, false, `Content sender must be denied ${method}`);
      assert.match(denied.error, /Permission denied/);
    }

    const capSub = await mock.invokeRpc("captureVisibleTab", {}, subFrameSender);
    assert.equal(capSub.ok, false);
    assert.match(capSub.error, /top frame/i);

    // Content script / iframe must NOT be allowed to open privileged fetchStream port
    let fetchDisconnected = false;
    const fakePort = mock.openPort("fetchStream", contentSender);
    fakePort.onDisconnect.addListener(() => { fetchDisconnected = true; });
    assert.equal(
      (() => {
        try { fakePort.postMessage({ type: "ping" }); return false; } catch { return true; }
      })(),
      true,
      "Content sender fetchStream port must be disconnected immediately",
    );
    void fetchDisconnected;

    // Sender without matching extension id must be rejected
    const foreignRes = await mock.invokeRpc("getConfig", {}, { url: "https://evil.test/" });
    assert.equal(foreignRes.ok, false);
  });

  it("allows top-level options_page tab senders (sender.tab on extension origin) while rejecting embedded subframes", async () => {
    const saveToggleRes = await mock.invokeRpc(
      "saveConfig",
      {
        showFloatingBall: false,
        enableHoverTranslate: false,
        selectionTriggerMode: "off",
        selectionMode: "off",
        enableScreenshotArea: false,
        enableInputTranslation: false,
      },
      optionsTabSender,
    );
    assert.equal(saveToggleRes.ok, true);
    assert.equal(saveToggleRes.value.showFloatingBall, false);
    assert.equal(saveToggleRes.value.enableHoverTranslate, false);
    assert.equal(saveToggleRes.value.selectionTriggerMode, "off");
    assert.equal(saveToggleRes.value.enableScreenshotArea, false);
    assert.equal(saveToggleRes.value.enableInputTranslation, false);

    // Options tab must also receive unsanitized secrets and access privileged admin RPCs
    const optCfg = await mock.invokeRpc("getConfig", {}, optionsTabSender);
    assert.equal(optCfg.ok, true);
    assert.equal(optCfg.value.providers.openai.apiKey, "sk-super-secret-123");
    assert.equal(optCfg.value.showFloatingBall, false);

    const rulesSummary = await mock.invokeRpc("getBuiltinRulesSummary", {}, optionsTabSender);
    assert.equal(rulesSummary.ok, true);
    assert.ok(rulesSummary.value.total >= 580);

    // Hypothetical extension-origin iframe embedded inside a web tab must still be rejected
    const embeddedDenied = await mock.invokeRpc("getBuiltinRulesSummary", {}, embeddedExtIframeSender);
    assert.equal(embeddedDenied.ok, false);
    assert.match(embeddedDenied.error, /Permission denied/);

    // Restore defaults for downstream tests
    await mock.invokeRpc(
      "saveConfig",
      {
        showFloatingBall: true,
        enableHoverTranslate: true,
        selectionTriggerMode: "icon-click",
        selectionMode: "icon",
        enableScreenshotArea: true,
        enableInputTranslation: true,
      },
      optionsTabSender,
    );
  });

  it("supports preserveLocalSecrets on importEncryptedConfig and clears edit overrides on clearCache", async () => {
    mock.storageData.bilingualFlowEditOverrides = { k1: { value: "edited", at: Date.now() } };
    const cleared = await mock.invokeRpc("clearCache", {}, privilegedSender);
    assert.equal(cleared.ok, true);
    assert.equal(mock.storageData.bilingualFlowEditOverrides, undefined);

    const exported = await mock.invokeRpc("exportConfig", { includeSecrets: false }, privilegedSender);
    assert.equal(exported.ok, true);
    assert.equal(exported.value.providers.openai.apiKey, "");

    const imported = await mock.invokeRpc(
      "importEncryptedConfig",
      { config: { ...exported.value, theme: "paper" }, preserveLocalSecrets: true },
      privilegedSender,
    );
    assert.equal(imported.ok, true);
    assert.equal(imported.value.theme, "paper");
    assert.equal(imported.value.providers.openai.apiKey, "sk-super-secret-123");
  });

  it("handles translateBatch & translateStream port with mock provider cleanly", async () => {
    const batch = await mock.invokeRpc(
      "translateBatch",
      {
        texts: ["Hello world"],
        providerId: "mock",
        to: "zh-CN",
        pageUrl: "https://example.com/post",
        skipCache: true,
      },
      contentSender,
    );
    assert.equal(batch.ok, true);
    assert.equal(batch.value.providerId, "mock");
    assert.equal(batch.value.translations.length, 1);

    const port = mock.openPort("translateStream", contentSender);
    port._sendFromClient({
      type: "start",
      requestId: "req-1",
      data: { texts: ["Streaming test"], providerId: "mock", to: "zh-CN", skipCache: true },
    });
    await new Promise((r) => setTimeout(r, 40));
    const doneMsg = port._received.find((m) => m.type === "done" && m.requestId === "req-1");
    assert.ok(doneMsg, "translateStream port must emit done message");
    assert.equal(doneMsg.value.translations.length, 1);
    port.disconnect();
  });

  it("enforces security boundaries and upsert/remove semantics on upsertCustomSiteRule", async () => {
    // Reject iframe callers
    const subRes = await mock.invokeRpc(
      "upsertCustomSiteRule",
      { field: "additionalExcludeSelectors", selector: ".ads", pageUrl: "https://evil.test/" },
      subFrameSender,
    );
    assert.equal(subRes.ok, false);
    assert.match(subRes.error, /top frame/i);

    // Reject disallowed dangerous fields (e.g. injectedCss / globalAttributes)
    const badField = await mock.invokeRpc(
      "upsertCustomSiteRule",
      { field: "injectedCss", selector: "body{display:none}", pageUrl: "https://example.com/" },
      contentSender,
    );
    assert.equal(badField.ok, false);
    assert.match(badField.error, /Disallowed site rule field/);

    // Lock matches strictly to sender.tab.url hostname (ignoring spoofed pageUrl)
    const addRes = await mock.invokeRpc(
      "upsertCustomSiteRule",
      {
        field: "additionalExcludeSelectors",
        selector: ".promo-banner",
        pageUrl: "https://spoofed.attacker.test/",
      },
      contentSender,
    );
    assert.equal(addRes.ok, true);
    assert.equal(addRes.value.host, "example.com");
    assert.deepEqual(addRes.value.rule.matches, ["example.com"]);
    assert.deepEqual(addRes.value.rule.additionalExcludeSelectors, [".promo-banner"]);

    // Deduplicates repeated additions
    const dupRes = await mock.invokeRpc(
      "upsertCustomSiteRule",
      { field: "additionalExcludeSelectors", selector: ".promo-banner" },
      contentSender,
    );
    assert.equal(dupRes.ok, true);
    assert.deepEqual(dupRes.value.rule.additionalExcludeSelectors, [".promo-banner"]);

    // Undo removes selector and cleans up empty picker rule
    const undoRes = await mock.invokeRpc(
      "upsertCustomSiteRule",
      { field: "additionalExcludeSelectors", selector: ".promo-banner", remove: true },
      contentSender,
    );
    assert.equal(undoRes.ok, true);
    assert.equal(undoRes.value.rule, null);
  });
});
