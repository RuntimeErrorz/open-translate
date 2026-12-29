import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { translateWithChromeAI } from "../../background/browser-translator.js";
import { rpc, sendTabMessage } from "../../shared/rpc.js";

describe("background/browser-translator.js & shared/rpc.js", () => {
  it("translateWithChromeAI translates per-item with LanguageDetector and honors abort signal", async () => {
    const prevTranslator = globalThis.Translator;
    const prevDetector = globalThis.LanguageDetector;
    let createdPairs = [];

    try {
      globalThis.LanguageDetector = {
        availability: async () => "available",
        create: async () => ({
          detect: async (txt) => [{ detectedLanguage: /こんにちは/.test(txt) ? "ja" : "en", confidence: 0.99 }],
          destroy: () => {},
        }),
      };
      globalThis.Translator = {
        availability: async () => "available",
        create: async ({ sourceLanguage, targetLanguage }) => {
          createdPairs.push(`${sourceLanguage}->${targetLanguage}`);
          return {
            translate: async (t) => `[${sourceLanguage}->${targetLanguage}] ${t}`,
            destroy: () => {},
          };
        },
      };

      const out = await translateWithChromeAI(["Hello", "こんにちは"], { from: "auto", to: "zh-CN" });
      assert.deepEqual(out, ["[en->zh] Hello", "[ja->zh] こんにちは"]);
      assert.ok(createdPairs.includes("en->zh"));
      assert.ok(createdPairs.includes("ja->zh"));

      const ac = new AbortController();
      ac.abort(new Error("cancelled"));
      await assert.rejects(
        () => translateWithChromeAI(["Hello"], { from: "en", to: "zh-CN", signal: ac.signal }),
        /cancelled|Abort/,
      );
    } finally {
      globalThis.Translator = prevTranslator;
      globalThis.LanguageDetector = prevDetector;
    }
  });

  it("shared/rpc.js wraps runtime/tab errors cleanly and enforces timeouts", async () => {
    const prevChrome = globalThis.chrome;
    try {
      globalThis.chrome = {
        runtime: {
          id: "test-ext-id",
          lastError: null,
          sendMessage: (msg, cb) => {
            if (msg.method === "okEcho") {
              setTimeout(() => cb({ ok: true, value: msg.data }), 5);
            } else if (msg.method === "failEcho") {
              setTimeout(() => cb({ ok: false, error: "Boom" }), 5);
            }
          },
        },
        tabs: {
          sendMessage: (_tabId, msg, optsOrCb, maybeCb) => {
            const cb = typeof optsOrCb === "function" ? optsOrCb : maybeCb;
            setTimeout(() => cb?.({ ok: true, value: { action: msg.action } }), 5);
          },
        },
      };

      const ok = await rpc("okEcho", { x: 1 }, { timeoutMs: 2000 });
      assert.deepEqual(ok, { x: 1 });
      await assert.rejects(() => rpc("failEcho", {}, { timeoutMs: 2000 }), /Boom/);
      await assert.rejects(() => rpc("hangForever", {}, { timeoutMs: 40 }), /超时|timeout/i);

      const tabOk = await sendTabMessage(7, "getPageStatus");
      assert.equal(tabOk.ok, true);
      assert.equal(tabOk.value.action, "getPageStatus");

      const tabMissing = await sendTabMessage(null, "getPageStatus");
      assert.equal(tabMissing.ok, false);
    } finally {
      globalThis.chrome = prevChrome;
    }
  });
});
