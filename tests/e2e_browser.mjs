/**
 * Real Chromium (Chrome/Edge Headless) CDP Layout & Runtime E2E Regression Suite
 * Zero npm dependencies (uses Node 22+ native fetch/WebSocket + local Chromium binary).
 *
 * Verifies real CSS layout, bounding rects, Shadow DOM, SPA in-place DOM reuse,
 * flex containers, styled inline pills, pre-wrap newlines, and lossless restore().
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "..");
const EXT_DIR = fs.existsSync(path.join(WORKSPACE, "dist", "manifest.json"))
  ? path.join(WORKSPACE, "dist")
  : WORKSPACE;

function findBrowserExecutable() {
  const candidates = [
    process.env.OPEN_TRANSLATE_BROWSER_BIN,
    process.env.CHROME_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const FIXTURE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Open Translate Real-Browser Layout Regression Fixture</title>
  <link rel="stylesheet" href="/content/styles.css" />
  <style>
    body { margin: 0; padding: 24px; background: #1e1e1e; color: #ddd; font: 15px/1.5 system-ui, sans-serif; }
    section { margin-bottom: 24px; }
    .post-body { width: 760px; background: #262626; padding: 16px; }
    .media-box { display: inline-block; width: 220px; height: 120px; background: #445; }
    .link-card { display: block; width: 420px; height: 48px; background: #1c2c34; padding: 8px; }
    /* Author CSS selector trap: any synthetic <span> direct child gets giant margins + red color! */
    .css-trap > span { display: block; margin: 40px 0; color: rgb(255, 0, 0); font-size: 28px; }
    .pill-link { display: inline-block; padding: 2px 10px; border: 1px solid #58a6ff; border-radius: 12px; background: #1f3347; color: #9ecbff; text-decoration: none; }
    .flex-row-item { display: flex; flex-direction: row; align-items: center; gap: 8px; width: 640px; padding: 8px; background: #2a2a2a; }
    .flex-col-item { display: flex; flex-direction: column; width: 640px; padding: 8px; background: #2a2a2a; }
    .pre-wrap-post { width: 760px; background: #262626; padding: 16px; white-space: pre-wrap; }
    .clamped-excerpt {
      width: 320px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
  </style>
</head>
<body>
  <!-- 1. Mixed block + raw HTML indentation + <br><br> + text + <br><br> + card -->
  <section>
    <div class="post-body" id="arch1-wrap">
      <div class="media-box" id="arch1-img"></div>
      <br>
      <br>
      Hello, my friend. Every line break in a rich forum post should keep its original vertical spacing without injecting extra blank lines above or below the translated paragraph.
      <br>
      <br>
      <div class="link-card" id="arch1-card">
        <a href="https://example.com/clip.mp4">Example attachment preview title.mp4</a>
      </div>
    </div>
  </section>

  <!-- 2. Inline media + <br><br> + multi-paragraph (no block children) -->
  <section>
    <div class="post-body" id="arch2-wrap">
      <a href="https://example.com/img"><img width="160" height="80" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='80'><rect width='160' height='80' fill='%23446'/></svg>" /></a><br>
      <br>
      First paragraph after an inline linked image with double line breaks.<br>
      <br>
      Second paragraph with <strong>bold text</strong> and trailing breaks.<br>
      <br>
    </div>
  </section>

  <!-- 3. Author CSS > span selector trap -->
  <section>
    <div class="post-body css-trap" id="arch3-trap">
      <div class="link-card">Block header card</div>
      Bare prose next to a block element inside a container whose stylesheet styles direct span children aggressively.
    </div>
  </section>

  <!-- 4A. Relaxed structural in-place pairing (EN->ZH drops trailing root clause, keeps live <a> + click listener) -->
  <section>
    <p id="arch4a-p">Check out <a id="arch4a-link" class="pill-link" href="#docs">the official guide</a> for details.</p>
  </section>

  <!-- 4B. Severe reordering fallback-inline (styled original pill must hide so 0 ghost pill boxes remain) -->
  <section>
    <p id="arch4b-p"><a id="arch4b-link" class="pill-link" style="letter-spacing: 1px" href="#api">API Reference</a> explains everything.</p>
  </section>

  <!-- 5. Horizontal flex-row vs vertical flex-col in dual mode (text > 100 chars so blockMinTextCount is exceeded) -->
  <section>
    <div class="flex-row-item" id="arch5-row">Horizontal flex banner text describing current system status across distributed clusters and regional availability zones in real time.</div>
    <div class="flex-col-item" id="arch5-col">Vertical flex column text describing current system status across distributed clusters and regional availability zones in real time.</div>
  </section>

  <!-- 6. white-space: pre-wrap multi-paragraph -->
  <section>
    <div class="pre-wrap-post" id="arch6-pre">First pre-wrap paragraph.

Second pre-wrap paragraph after a blank line.</div>
  </section>

  <!-- 7. SPA in-place DOM reuse target -->
  <section>
    <p id="arch7-spa">Initial SPA route paragraph content waiting to be replaced in place.</p>
  </section>

  <!-- 8. Open Shadow DOM host -->
  <section>
    <div id="arch8-host"></div>
  </section>

  <!-- 9. Clamped card excerpt -->
  <section>
    <p class="clamped-excerpt" id="arch9-clamp">
      This is a deliberately long clamped summary card excerpt that overflows two visual lines in narrow columns and should unlock cleanly when translated in dual mode.
    </p>
  </section>

  <script>
    window.__arch4aClicks = 0;
    document.getElementById("arch4a-link").addEventListener("click", (ev) => {
      ev.preventDefault();
      window.__arch4aClicks += 1;
    });

    const host = document.getElementById("arch8-host");
    const sr = host.attachShadow({ mode: "open" });
    const p = document.createElement("p");
    p.id = "shadow-p";
    p.textContent = "Shadow DOM paragraph content that must translate and restore cleanly.";
    sr.appendChild(p);
  </script>
</body>
</html>`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const browserBin = findBrowserExecutable();
if (!browserBin) {
  console.error("No local Chrome/Edge binary found. Set CHROME_PATH to run real-browser E2E tests.");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/" || urlPath === "/fixture.html") {
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(FIXTURE_HTML);
    return;
  }
  if (urlPath === "/stress.html") {
    const hasRules = Array.from({ length: 180 }, (_, i) =>
      `.s-card:has([data-s-tag="${i}"]) .s-meta { color: #9ecbff; }`
    ).join("\n");
    const stressCards = Array.from({ length: 180 }, (_, i) =>
      `<figure class="s-card"><figcaption class="s-meta"><span class="inline-flex"><time class="inline-flex" datetime="2026-12-17">Dec 17<span aria-hidden="true" class="sep"> | </span>20:58:${String(i % 60).padStart(2, "0")} PST</time></span></figcaption>` +
      `<blockquote data-s-tag="${i}"><p>Stress paragraph number ${i} verifying deferred DOM walking and batched translation rendering under complex CSS selectors.</p><p>Follow-up detail paragraph ${i} inside a figure caption container with many sibling cards.</p></blockquote></figure>`
    ).join("\n");
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stress Fixture</title><link rel="stylesheet" href="/content/styles.css"><style>
      .inline-flex { display: inline-flex; align-items: center; }
      .s-card { margin: 8px 0; padding: 8px; }
      .s-meta { display: flex; gap: 8px; }
      ${hasRules}
    </style></head><body><main id="main">${stressCards}</main></body></html>`);
    return;
  }
  if (urlPath === "/modern.html") {
    const offscreenBlocks = Array.from({ length: 24 }, (_, i) =>
      `<section style="content-visibility: auto; contain-intrinsic-size: 0 220px; margin: 24px 0;"><p id="cv-p-${i}">Offscreen content-visibility auto paragraph number ${i} verifying deferredRender lazy DOM mounting and full translation coverage.</p></section>`
    ).join("\n");
    const metricBadges = ["v1.2.0", "v2.4.1", "200ms", "14.2k", "AAPL", "NVDA"]
      .map((v) => `<span class="metric">${v}</span>`).join("");
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Modern Engine Fixture</title>
      <style>
        body { margin: 0; padding: 16px; font: 15px/1.5 system-ui, sans-serif; }
        .metrics { display: flex; gap: 12px; }
        .metric { padding: 4px 8px; border: 1px solid #ccc; }
      </style></head><body>
      <main id="main">
        <article><p id="top-prose">Opening article paragraph rendered with adoptedStyleSheets shared across document and open Shadow DOM.</p></article>
        <div class="metrics">${metricBadges}</div>
        <div id="modern-shadow-host"></div>
        <div style="height: 1800px;"></div>
        ${offscreenBlocks}
      </main>
      <script>
        const h = document.getElementById("modern-shadow-host");
        const sr = h.attachShadow({ mode: "open" });
        const sp = document.createElement("p");
        sp.id = "modern-shadow-p";
        sp.textContent = "Shadow DOM paragraph sharing the exact same adopted CSSStyleSheet instance.";
        sr.appendChild(sp);
      </script></body></html>`);
    return;
  }
  if (urlPath === "/gallery.html") {
    const cards = Array.from({ length: 12 }, (_, i) => {
      const longTitle =
        i % 2 === 0
          ? `Episode ${i + 1} - A very long video gallery item title that already wraps beyond the fixed card height.mp4`
          : `Episode ${i + 1} - Short gallery item clip title.mp4`;
      return `<a class="file" id="card-${i}" href="#item=${i}"><div class="icon_container"> </div>${longTitle}</a>`;
    }).join("\n");
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gallery & Pagination Fixture</title>
      <style>
        *, *::before, *::after { box-sizing: border-box; }
        body { margin: 0; font: 17px/1.2em system-ui, sans-serif; }
        .gallery { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; width: 640px; }
        .file { width: 200px; height: 200px; overflow: hidden; display: inline-block; word-break: break-all; text-align: center; background: #eee; color: #222; text-decoration: none; }
        .icon_container { height: 148px; margin: 3px; background: #555; }
        .banner { display: flex; padding: 8px; background: #111; color: #fff; text-decoration: none; }
        .progress_bar_outer { position: relative; height: 18px; overflow: hidden; width: 400px; background: #ddd; }
        .progress_bar_inner { position: absolute; height: 100%; width: 8px; white-space: nowrap; overflow: hidden; }
        .tab-panel.is-hidden { display: none; }
      </style></head><body>
      <div class="gallery" id="gallery">${cards}</div>
      <a class="banner" href="https://example.com/ad">
        <div><b>Introducing Nova.storage</b> €19.20/year for 1 TB storage • S3 API • FTP • rclone</div>
      </a>
      <div class="progress_bar_outer">
        <div class="progress_bar_inner">Download limit used: 77.3 MB of 6.00 GB</div>
      </div>
      <div id="tab-page-1" class="tab-panel"><p id="tab-p1">First tab page paragraph visible on initial render.</p></div>
      <div id="tab-page-2" class="tab-panel is-hidden"><p id="tab-p2">Second tab page paragraph hidden by CSS class until user clicks next page.</p></div>
      <div id="reuse-host"><p id="reuse-p">Reusable pagination slot page 1 content.</p></div>
      <div id="x-sim-root" style="display:none;margin-top:12px;">
        <div id="_r_5l_" role="article" tabindex="0" data-navigation-stop="">
          <article class="flex flex-col gap-1" role="none">
            <div class="flex gap-2">
              <div class="flex min-w-0 flex-1 flex-col gap-3">
                <div class="x-middot-group">
                  <div id="base-ui-_r_5n_" data-anchor-to-hovered-child="">
                    <div id="_r_5k_-author">
                      <span><a href="/terahashmining1"><div dir="auto">Ryan Matthew</div></a></span>
                      <span><a href="/terahashmining1"><span dir="ltr">@terahashmining1</span></a></span>
                    </div>
                  </div>
                </div>
                <div class="max-w-full text-body font-normal text-primary whitespace-pre-wrap letterforms-chirp wrap-anywhere" dir="auto" lang="en">
                  <span id="_r_5k_-text"><span>Top-level 2026 X tweet body text that must be translated.</span></span>
                </div>
                <div data-slot="embedded-tweet-frame" id="_r_7e_" role="link" tabindex="0" data-navigation-stop="" class="embedded-tweet">
                  <article>
                    <div class="flex flex-col gap-1 p-3">
                      <div class="x-middot-group">
                        <div id="base-ui-_r_7g_" data-anchor-to-hovered-child="">
                          <div>
                            <span><div id="quoted-author-1" class="block truncate" dir="auto">Jean-Luc Mélenchon</div></span>
                            <span><span id="quoted-author-2" dir="ltr">@JLMelenchon</span></span>
                          </div>
                        </div>
                      </div>
                      <div class="max-w-full text-body font-normal text-primary line-clamp-5 whitespace-pre-wrap letterforms-chirp wrap-anywhere" dir="auto" lang="en">
                        <span id="quoted-body">Quoted 2026 X tweet body text that must be translated cleanly.</span>
                      </div>
                    </div>
                  </article>
                </div>
                <div role="group" id="_r_5k_-counts">
                  <div data-engagement-action="like">
                    <button class="group x-engagement-button" type="button">
                      <span class="x-engagement-pill"><span class="x-animated-count-visual" id="like-count-wan" dir="ltr">1.7万</span></span>
                    </button>
                  </div>
                  <div data-engagement-action="retweet">
                    <button class="group x-engagement-button" type="button">
                      <span class="x-engagement-pill"><span class="x-animated-count-visual" id="rt-count-k" dir="ltr">1.2K</span></span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
      </body></html>`);
    return;
  }
  let safePath = path.resolve(WORKSPACE, "." + urlPath);
  if (!fs.existsSync(safePath) && urlPath.endsWith(".js")) {
    const tsAlt = safePath.replace(/\.js$/, ".ts");
    if (tsAlt.startsWith(WORKSPACE) && fs.existsSync(tsAlt)) safePath = tsAlt;
  }
  if (!safePath.startsWith(WORKSPACE) || !fs.existsSync(safePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(safePath);
  if (ext === ".ts") {
    const src = fs.readFileSync(safePath, "utf8");
    const { code } = esbuild.transformSync(src, { loader: "ts", format: "esm", target: "chrome120", sourcefile: safePath });
    res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
    res.end(code);
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(safePath).pipe(res);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ot-e2e-suite-"));

const chromeProc = spawn(
  browserBin,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    `--load-extension=${EXT_DIR}`,
    `http://127.0.0.1:${port}/fixture.html`,
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);

let ws = null;
try {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome DevTools startup timeout: " + buf)), 15000);
    chromeProc.stderr.on("data", (chunk) => {
      buf += chunk.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chromeProc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (${code}): ${buf}`));
    });
  });

  const dbgPort = new URL(wsUrl).port;
  await new Promise((r) => setTimeout(r, 1200));
  const targets = await fetch(`http://127.0.0.1:${dbgPort}/json/list`).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === "page" && t.url.includes("fixture.html"));
  const swTargets = targets.filter((t) => t.type === "service_worker");
  assert.ok(pageTarget, "Fixture page target must exist");
  const swTarget = swTargets.find((t) => t.url.includes("service-worker.js"));
  const isSwLoaded = Boolean(swTarget);
  if (isSwLoaded) {
    // Also verify the live unpacked MV3 service worker responds to CDP Runtime.evaluate cleanly
    let swInfo = null;
    if (swTarget.webSocketDebuggerUrl) {
      const swWs = new WebSocket(swTarget.webSocketDebuggerUrl);
      try {
        await new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error("SW WS timeout")), 5000);
          swWs.onopen = () => { clearTimeout(t); res(); };
          swWs.onerror = (e) => { clearTimeout(t); rej(e); };
        });
        swInfo = await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error("SW eval timeout")), 5000);
          swWs.onmessage = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id === 1) {
              clearTimeout(t);
              resolve(m.result?.result?.value || null);
            }
          };
          swWs.send(
            JSON.stringify({
              id: 1,
              method: "Runtime.evaluate",
              params: {
                expression: "({ mv: chrome?.runtime?.getManifest?.()?.manifest_version, hasOnMsg: typeof chrome?.runtime?.onMessage?.addListener === 'function', id: Boolean(chrome?.runtime?.id) })",
                returnByValue: true,
              },
            }),
          );
        });
      } finally {
        try { swWs.close(); } catch {}
      }
    }
    assert.equal(swInfo?.mv, 3, `Live unpacked SW must report MV3 (${JSON.stringify(swInfo)})`);
    assert.equal(swInfo?.hasOnMsg, true, "Live unpacked SW must have runtime.onMessage active");
    console.log("  [OK] 0. Unpacked extension MV3 service worker loaded and verified live via CDP");

    // 0b. Real Chrome tab test for options/options.html sidebar switches (verifies sender.tab privilege & live ball toggle)
    const extId = new URL(swTarget.url).hostname;
    const optionsUrl = `chrome-extension://${extId}/options/options.html`;
    const newTabResp = await fetch(`http://127.0.0.1:${dbgPort}/json/new?${encodeURIComponent(optionsUrl)}`, { method: "PUT" })
      .catch(() => null);
    let optTarget = newTabResp && newTabResp.ok ? await newTabResp.json() : null;
    if (!optTarget?.webSocketDebuggerUrl) {
      const getResp = await fetch(`http://127.0.0.1:${dbgPort}/json/new?${encodeURIComponent(optionsUrl)}`).catch(() => null);
      if (getResp && getResp.ok) optTarget = await getResp.json();
    }
    assert.ok(optTarget?.webSocketDebuggerUrl, "Options page tab target must open via CDP");
    const optWs = new WebSocket(optTarget.webSocketDebuggerUrl);
    try {
      await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error("Options WS timeout")), 5000);
        optWs.onopen = () => { clearTimeout(t); res(); };
        optWs.onerror = (e) => { clearTimeout(t); rej(e); };
      });
      let optMsgId = 0;
      const optEval = (expression) =>
        new Promise((resolve, reject) => {
          const id = ++optMsgId;
          const timer = setTimeout(() => reject(new Error("Options eval timeout")), 8000);
          const onMsg = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id === id) {
              clearTimeout(timer);
              optWs.removeEventListener("message", onMsg);
              if (m.error) reject(new Error(JSON.stringify(m.error)));
              else resolve(m.result);
            }
          };
          optWs.addEventListener("message", onMsg);
          optWs.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
        });

      // Wait for the new tab to finish navigating from about:blank to chrome-extension://.../options/options.html
      const navDeadline = Date.now() + 5000;
      while (Date.now() < navDeadline) {
        try {
          const check = await optEval(`({ href: location.href, ready: document.readyState, hasCb: Boolean(document.getElementById("showFloatingBall")) })`);
          const v = check?.result?.value;
          if (v?.href === optionsUrl && v?.ready === "complete" && v?.hasCb) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 120));
      }

      const toggleRes = await optEval(`
        (async () => {
          const deadline = Date.now() + 5000;
          while (Date.now() < deadline) {
            const el = document.getElementById("showFloatingBall");
            const summary = document.getElementById("builtinRulesSummary")?.textContent || "";
            if (el && el.checked && summary.includes("已内置")) break;
            await new Promise((r) => setTimeout(r, 80));
          }
          const ids = ["showFloatingBall", "enableHoverTranslate", "enableSelectionTranslate", "enableScreenshotArea", "enableInputTranslation"];
          const before = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)?.checked]));
          for (const id of ids) {
            const cb = document.getElementById(id);
            cb.click();
          }
          await new Promise((r) => setTimeout(r, 350));
          const stored = (await chrome.storage.local.get("bilingualFlowConfig"))?.bilingualFlowConfig || {};
          const saveMsg = document.getElementById("saveMsg")?.textContent || "";
          return {
            before,
            saveMsg,
            stored: {
              showFloatingBall: stored.showFloatingBall,
              enableHoverTranslate: stored.enableHoverTranslate,
              selectionTriggerMode: stored.selectionTriggerMode,
              enableScreenshotArea: stored.enableScreenshotArea,
              enableInputTranslation: stored.enableInputTranslation,
            },
          };
        })()
      `);
      assert.equal(toggleRes.exceptionDetails, undefined, `Options toggle eval failed: ${JSON.stringify(toggleRes.exceptionDetails)}`);
      const tv = toggleRes.result.value;
      assert.equal(tv.before.showFloatingBall, true, "showFloatingBall should start enabled");
      assert.equal(tv.stored.showFloatingBall, false, "showFloatingBall must persist as false from options tab");
      assert.equal(tv.stored.enableHoverTranslate, false, "enableHoverTranslate must persist as false from options tab");
      assert.equal(tv.stored.selectionTriggerMode, "off", "selectionTriggerMode must persist as off from options tab");
      assert.equal(tv.stored.enableScreenshotArea, false, "enableScreenshotArea must persist as false from options tab");
      assert.equal(tv.stored.enableInputTranslation, false, "enableInputTranslation must persist as false from options tab");

      // Also verify the live fixture tab hid its floating ball via chrome.storage.onChanged
      const fixtureWs = new WebSocket(pageTarget.webSocketDebuggerUrl);
      try {
        await new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error("Fixture check WS timeout")), 5000);
          fixtureWs.onopen = () => { clearTimeout(t); res(); };
          fixtureWs.onerror = (e) => { clearTimeout(t); rej(e); };
        });
        const ballDisplay = await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error("Fixture ball eval timeout")), 5000);
          fixtureWs.onmessage = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id === 1) { clearTimeout(t); resolve(m.result?.result?.value); }
          };
          fixtureWs.send(JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: {
              expression: `(async () => {
                const deadline = Date.now() + 2500;
                while (Date.now() < deadline) {
                  const host = document.getElementById("bilingual-flow-shadow-host");
                  const wrap = host?.shadowRoot?.getElementById("ballWrap");
                  if (wrap && getComputedStyle(wrap).display === "none") return "none";
                  await new Promise((r) => setTimeout(r, 80));
                }
                const host = document.getElementById("bilingual-flow-shadow-host");
                const wrap = host?.shadowRoot?.getElementById("ballWrap");
                return wrap ? getComputedStyle(wrap).display : "no-host";
              })()`,
              awaitPromise: true,
              returnByValue: true,
            },
          }));
        });
        assert.ok(ballDisplay === "none" || ballDisplay === "no-host", `Floating ball must hide immediately when toggled off in Options, got display=${ballDisplay}`);
      } finally {
        try { fixtureWs.close(); } catch {}
      }

      // Restore switches back ON and close options tab
      await optEval(`
        (async () => {
          for (const id of ["showFloatingBall", "enableHoverTranslate", "enableSelectionTranslate", "enableScreenshotArea", "enableInputTranslation"]) {
            const cb = document.getElementById(id);
            if (cb && !cb.checked) cb.click();
          }
          await new Promise((r) => setTimeout(r, 250));
          return (await chrome.storage.local.get("bilingualFlowConfig"))?.bilingualFlowConfig?.showFloatingBall;
        })()
      `);
      console.log("  [OK] 0b. Options tab sidebar switches (floating ball / hover / selection / OCR / input) persist & sync live");
    } finally {
      try { optWs.close(); } catch {}
      await fetch(`http://127.0.0.1:${dbgPort}/json/close/${optTarget.id}`).catch(() => {});
    }
  } else if (process.env.OPEN_TRANSLATE_REQUIRE_EXT === "1" || /msedge|chromium/i.test(path.basename(browserBin))) {
    throw new Error(`Expected unpacked extension service worker to load in ${browserBin}, but none was found`);
  } else {
    console.log("  [INFO] 0. Branded Chrome restricted --load-extension; continuing real-Chromium layout verification");
  }

  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let seq = 1;
  const pending = new Map();
  const eventWaiters = new Map();
  const rejectAllPending = (reason) => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(new Error(reason));
    }
    pending.clear();
    for (const list of eventWaiters.values()) {
      for (const { reject, timer } of list) {
        clearTimeout(timer);
        reject(new Error(reason));
      }
    }
    eventWaiters.clear();
  };
  ws.onclose = () => rejectAllPending("CDP WebSocket closed unexpectedly");
  ws.onerror = () => rejectAllPending("CDP WebSocket error");
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      clearTimeout(timer);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && eventWaiters.has(msg.method)) {
      const list = eventWaiters.get(msg.method);
      eventWaiters.delete(msg.method);
      for (const { resolve, timer } of list) {
        clearTimeout(timer);
        resolve(msg.params || {});
      }
    }
  };
  const cdp = (method, params = {}, timeoutMs = 20000) =>
    new Promise((resolve, reject) => {
      const id = seq++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const waitForCdpEvent = (method, timeoutMs = 10000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = eventWaiters.get(method) || [];
        eventWaiters.set(method, list.filter((w) => w.timer !== timer));
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      const list = eventWaiters.get(method) || [];
      list.push({ resolve, reject, timer });
      eventWaiters.set(method, list);
    });

  await cdp("Runtime.enable");
  await cdp("Page.enable");

  const evalScript = `(async () => {
    window.chrome = window.chrome || {};
    window.chrome.runtime = window.chrome.runtime || {};
    const origGetURL = window.chrome.runtime.getURL;
    window.chrome.runtime.getURL = (p) => '/' + p.replace(/^\\/+/, '');

    const { PageTranslator } = await import('/content/translator.js');
    const { mergeConfig } = await import('/shared/constants.js');

    const waitFor = async (pred, timeoutMs = 3000) => {
      const end = performance.now() + timeoutMs;
      while (performance.now() < end) {
        if (pred()) return true;
        await new Promise((r) => setTimeout(r, 25));
      }
      return pred();
    };

    const measureArch1 = () => {
      const wrap = document.getElementById('arch1-wrap');
      const img = document.getElementById('arch1-img');
      const card = document.getElementById('arch1-card');
      const tw = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
      let textNode = null;
      while (tw.nextNode()) {
        const n = tw.currentNode;
        if (card.contains(n)) continue;
        if ((n.nodeValue || '').trim().length > 10) { textNode = n; break; }
      }
      const range = document.createRange();
      range.selectNodeContents(textNode);
      const tRect = range.getBoundingClientRect();
      const run = wrap.querySelector('.bf-inline-run');
      return {
        wrapperHeight: Math.round(wrap.getBoundingClientRect().height),
        gapTop: Math.round(tRect.top - img.getBoundingClientRect().bottom),
        gapBottom: Math.round(card.getBoundingClientRect().top - tRect.bottom),
        runTag: run ? run.tagName : null,
        runWhiteSpace: run ? getComputedStyle(run).whiteSpace : null,
        runHasBr: run ? Boolean(run.querySelector('br')) : null,
      };
    };

    const measureArch3 = () => {
      const trap = document.getElementById('arch3-trap');
      const run = trap.querySelector('.bf-inline-run');
      const cs = run ? getComputedStyle(run) : null;
      return {
        height: Math.round(trap.getBoundingClientRect().height),
        runTag: run ? run.tagName : null,
        runColor: cs ? cs.color : null,
        runMarginTop: cs ? cs.marginTop : null,
        runDisplay: cs ? cs.display : null,
      };
    };

    const before = {
      arch1: measureArch1(),
      arch2Height: Math.round(document.getElementById('arch2-wrap').getBoundingClientRect().height),
      arch3: measureArch3(),
      arch6Height: Math.round(document.getElementById('arch6-pre').getBoundingClientRect().height),
    };

    const mockRpc = async (action, payload) => {
      if (action === 'translateBatch') {
        return {
          providerId: 'mock',
          translations: payload.texts.map((t) => {
            if (t.includes('Hello, my friend')) {
              return '你好，我的朋友。富文本论坛帖子中的每个换行都应保持原有的垂直间距，不要在译文上下多出多余空行。';
            }
            if (t.includes('Example attachment preview')) return '示例附件预览标题.mp4';
            if (t.includes('First paragraph after')) return '内联图片后的第一段文字。';
            if (t.includes('Second paragraph with')) return '带有 <span id="0">粗体文字</span> 和结尾换行的第二段。';
            if (t.includes('Bare prose next to')) return '紧邻块级元素的裸文本段落，不应命中宿主的直接 span 子元素样式。';
            // 4A: Drops trailing root clause ("for details.") so sourceNodes(3) > targetNodes(2)!
            if (t.includes('the official guide')) return '详情请查看<span id="0">官方指南</span>';
            // 4B: Triggers fallback-inline because targetNodes(3) > sourceNodes(2)!
            if (t.includes('API Reference')) return '关于 <span id="0">接口参考</span> 的完整说明在这里。';
            if (t.includes('Horizontal flex banner')) return '横向弹性容器横幅文本。';
            if (t.includes('Vertical flex column')) return '纵向弹性列文本。';
            if (t.includes('First pre-wrap paragraph')) return '第一段预留换行文本。\\n\\n空行后的第二段预留换行文本。';
            if (t.includes('Initial SPA route')) return '初始 SPA 路由段落内容。';
            if (t.includes('Updated SPA route')) return '更新后的 SPA 路由新内容。';
            if (t.includes('Shadow DOM paragraph')) return 'Shadow DOM 段落译文内容。';
            if (t.includes('deliberately long clamped')) return '这是一段故意写得很长的折叠摘要卡片文本，在窄列中会超出两行，在双语模式下应自动解除行数截断以便完整阅读译文内容。';
            return '译文：' + t;
          }),
        };
      }
      return {};
    };

    const translator = new PageTranslator(mockRpc);
    const cfg = mergeConfig({
      translationMode: 'translation',
      translationArea: 'all',
      targetLanguage: 'zh-CN',
      translateToPageEndImmediately: true,
      enablePreLineTranslation: true,
    });

    await translator.start(cfg, { immediateToEnd: true });
    await waitFor(() =>
      translator.inFlightBatches === 0 &&
      translator.pendingQueue.length === 0 &&
      document.getElementById('arch4a-link')?.textContent === '官方指南' &&
      document.getElementById('arch8-host')?.shadowRoot?.getElementById('shadow-p')?.textContent === 'Shadow DOM 段落译文内容。'
    );

    // Trigger click on 4A's live link to verify original DOM element & JS click listener survived!
    document.getElementById('arch4a-link').click();

    const arch4aLink = document.getElementById('arch4a-link');
    const arch4bOrigLink = document.getElementById('arch4b-link');
    const arch4bP = document.getElementById('arch4b-p');
    const arch4bClonedLink = arch4bP.querySelector('.bf-translation-only-fallback a');
    const shadowP = document.getElementById('arch8-host').shadowRoot.getElementById('shadow-p');

    const trans = {
      arch1: measureArch1(),
      arch2: {
        height: Math.round(document.getElementById('arch2-wrap').getBoundingClientRect().height),
        runCount: document.getElementById('arch2-wrap').querySelectorAll('.bf-inline-run').length,
      },
      arch3: measureArch3(),
      arch4a: {
        text: document.getElementById('arch4a-p').textContent,
        linkText: arch4aLink.textContent,
        clicks: window.__arch4aClicks,
        hasFallback: Boolean(document.getElementById('arch4a-p').querySelector('.bf-translation-only-fallback')),
      },
      arch4b: {
        origDisplay: getComputedStyle(arch4bOrigLink).display,
        origWidth: Math.round(arch4bOrigLink.getBoundingClientRect().width),
        clonedText: arch4bClonedLink ? arch4bClonedLink.textContent : null,
        clonedStyle: arch4bClonedLink ? arch4bClonedLink.getAttribute('style') : null,
      },
      arch6: {
        height: Math.round(document.getElementById('arch6-pre').getBoundingClientRect().height),
        text: document.getElementById('arch6-pre').textContent,
      },
      arch7Initial: document.getElementById('arch7-spa').textContent,
      arch8ShadowText: shadowP.textContent,
    };

    // Archetype 7: Simulate SPA reusing the SAME <p> element in place with fresh English text!
    document.getElementById('arch7-spa').textContent = 'Updated SPA route paragraph content replaced in place by framework.';
    await waitFor(() => document.getElementById('arch7-spa')?.textContent === '更新后的 SPA 路由新内容。', 3000);
    const arch7AfterSpaReuse = document.getElementById('arch7-spa').textContent;

    // Switch to Dual Mode to verify Archetype 5 (flex-row vs flex-col) & Archetype 9 (clamp unlock)
    translator.setMode('dual');
    await waitFor(() => document.getElementById('arch9-clamp')?.getAttribute('data-bf-clamp-unlocked') === '1', 2000);
    const arch5Row = document.getElementById('arch5-row');
    const arch5Col = document.getElementById('arch5-col');
    const arch9 = document.getElementById('arch9-clamp');
    const dual = {
      rowHasBlockWrapper: Boolean(arch5Row.querySelector('.bf-translate-block-wrapper')),
      rowHasInlineWrapper: Boolean(arch5Row.querySelector('.bf-translate-inline-wrapper')),
      colHasBlockWrapper: Boolean(arch5Col.querySelector('.bf-translate-block-wrapper')),
      clampUnlockedAttr: arch9.getAttribute('data-bf-clamp-unlocked'),
      clampScrollVsClient: { scrollH: arch9.scrollHeight, clientH: arch9.clientHeight },
    };

    // Restore and verify 100% lossless recovery
    translator.restore();
    await waitFor(() => document.getElementById('arch4a-p')?.textContent === 'Check out the official guide for details.', 1500);
    const restored = {
      arch1: measureArch1(),
      arch2Height: Math.round(document.getElementById('arch2-wrap').getBoundingClientRect().height),
      arch3: measureArch3(),
      arch4aText: document.getElementById('arch4a-p').textContent,
      arch4bOrigDisplay: getComputedStyle(document.getElementById('arch4b-link')).display,
      arch6Height: Math.round(document.getElementById('arch6-pre').getBoundingClientRect().height),
      arch8ShadowText: shadowP.textContent,
      arch9ClampAttr: arch9.getAttribute('data-bf-clamp-unlocked'),
    };

    if (origGetURL) window.chrome.runtime.getURL = origGetURL;
    return { before, trans, arch7AfterSpaReuse, dual, restored };
  })()`;

  const { result, exceptionDetails } = await cdp("Runtime.evaluate", {
    expression: evalScript,
    awaitPromise: true,
    returnByValue: true,
  });

  if (exceptionDetails) {
    throw new Error("Browser evaluation failed: " + JSON.stringify(exceptionDetails, null, 2));
  }

  const d = result.value;

  // 1. Forum <br><br> mixed layout: 0px gap delta & <font> tag
  assert.equal(d.trans.arch1.gapTop, d.before.arch1.gapTop, "Arch1 top gap must have 0px delta");
  assert.equal(d.trans.arch1.gapBottom, d.before.arch1.gapBottom, "Arch1 bottom gap must have 0px delta");
  assert.equal(d.trans.arch1.runWhiteSpace, "normal", "Arch1 must keep white-space: normal");
  assert.equal(d.trans.arch1.runHasBr, false, "Arch1 run must not swallow <br>");
  assert.equal(d.trans.arch1.runTag, "FONT", "Synthetic inline run must use <font>, never <span>");
  assert.equal(d.restored.arch1.wrapperHeight, d.before.arch1.wrapperHeight, "Arch1 restore must match original height");
  console.log("  [OK] 1. Mixed <br><br> post layout (0px gap delta & lossless restore)");

  // 2. Inline media + <br><br> multi-paragraph
  assert.equal(d.trans.arch2.runCount, 2, "Arch2 must split into 2 <br>-separated runs");
  assert.equal(d.restored.arch2Height, d.before.arch2Height, "Arch2 restore height must match original");
  console.log("  [OK] 2. Inline media + <br><br> multi-paragraph split");

  // 3. Author CSS > span selector trap
  assert.equal(d.trans.arch3.runTag, "FONT");
  assert.notEqual(d.trans.arch3.runColor, "rgb(255, 0, 0)", "Inline run must NOT match author `> span` CSS");
  assert.equal(d.trans.arch3.runMarginTop, "0px", "Inline run must NOT inherit `> span` 40px margin");
  assert.equal(d.trans.arch3.runDisplay, "inline");
  console.log("  [OK] 3. Immune to author `parent > span` CSS selector traps");

  // 4A. Relaxed structural in-place pairing preserves original <a> and click listener
  assert.equal(d.trans.arch4a.hasFallback, false, "Arch4A must use zero-destruction structural-inplace, not fallback");
  assert.equal(d.trans.arch4a.linkText, "官方指南");
  assert.equal(d.trans.arch4a.clicks, 1, "Original <a> click event listener must remain intact");
  assert.equal(d.restored.arch4aText, "Check out the official guide for details.");
  console.log("  [OK] 4A. Relaxed structural pairing preserves live <a> & JS click listeners");

  // 4B. Fallback-inline hides emptied styled pill (0 ghost boxes) & preserves inline style
  assert.equal(d.trans.arch4b.origDisplay, "none", "Emptied styled original pill must be hidden in fallback-inline");
  assert.equal(d.trans.arch4b.origWidth, 0, "Hidden original pill must occupy 0px (no ghost box)");
  assert.equal(d.trans.arch4b.clonedText, "接口参考");
  assert.ok(String(d.trans.arch4b.clonedStyle || "").includes("letter-spacing"), "Cloned inline tag must keep style attr");
  assert.equal(d.restored.arch4bOrigDisplay, "inline-block", "Restore must unhide original pill");
  console.log("  [OK] 4B. Fallback-inline eliminates ghost styled inline boxes & restores cleanly");

  // 5. Flex-row vs flex-col dual mode
  assert.equal(d.dual.rowHasBlockWrapper, false, "Horizontal flex-row must NOT inject block wrapper / <br>");
  assert.equal(d.dual.rowHasInlineWrapper, true, "Horizontal flex-row must render inline wrapper");
  assert.equal(d.dual.colHasBlockWrapper, true, "Vertical flex-col should still render block wrapper");
  console.log("  [OK] 5. Horizontal flex-row inline protection vs flex-col block stacking");

  // 6. pre-wrap multi-paragraph preservation
  assert.ok(d.trans.arch6.text.includes("\n\n"), "pre-wrap must preserve \\n\\n");
  assert.equal(d.trans.arch6.height, d.before.arch6Height, "pre-wrap height must be preserved");
  assert.equal(d.restored.arch6Height, d.before.arch6Height);
  console.log("  [OK] 6. white-space: pre-wrap multi-paragraph height & newline fidelity");

  // 7. SPA in-place DOM reuse automatic re-translation
  assert.equal(d.trans.arch7Initial, "初始 SPA 路由段落内容。");
  assert.equal(d.arch7AfterSpaReuse, "更新后的 SPA 路由新内容。", "SPA in-place text update must trigger automatic re-translation");
  console.log("  [OK] 7. SPA in-place DOM reuse automatic re-translation (no stale translation)");

  // 8. Open Shadow DOM translation & cleanup
  assert.equal(d.trans.arch8ShadowText, "Shadow DOM 段落译文内容。");
  assert.equal(d.restored.arch8ShadowText, "Shadow DOM paragraph content that must translate and restore cleanly.");
  console.log("  [OK] 8. Open Shadow DOM translation & lossless restore");

  // 9. line-clamp unlock & restore
  assert.equal(d.dual.clampUnlockedAttr, "1");
  assert.ok(d.dual.clampScrollVsClient.scrollH <= d.dual.clampScrollVsClient.clientH + 2, "Unlocked card must not clip");
  assert.equal(d.restored.arch9ClampAttr, null);
  console.log("  [OK] 9. line-clamp unlock in dual mode & clean restore");

  // 10. Real-Chromium Stress Gate: 180 Tailwind-style :has() rules + 180 nested inline-flex <time> cards + immediateToEnd
  const loadStress = waitForCdpEvent("Page.loadEventFired");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/stress.html` });
  await loadStress;
  const stressEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        window.chrome = { runtime: { getURL: (p) => '/' + p.replace(/^\\/+/, '') } };
        const walker = await import('/content/dom-walker.js');
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const { mergeConfig } = await import('/shared/constants.js');
        const main = document.querySelector('main');

        const tWalk = performance.now();
        const els = walker.collectTranslatableElements(main, null, 'zh-CN', { translationArea: 'main' });
        const walkMs = Math.round(performance.now() - tWalk);
        const timeFontRuns = document.querySelectorAll('time font.bf-inline-run').length;

        let rpcBatches = 0;
        let rpcItems = 0;
        const pt = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            rpcBatches += 1;
            rpcItems += data.texts.length;
            return { providerId: 'mock', translations: data.texts.map((t) => '【译】' + t) };
          }
          return true;
        });
        const cfg = mergeConfig({
          translationMode: 'dual',
          translationArea: 'main',
          targetLanguage: 'zh-CN',
          activeProvider: 'mock',
          batchSize: 12,
          immediateConcurrency: 4,
          enableRichInlineTags: true,
        });

        const tImm = performance.now();
        await pt.start(cfg, { immediateToEnd: true });
        const deadline = performance.now() + 5000;
        while ((pt.inFlightBatches > 0 || pt.pendingQueue.length > 0 || pt.flushTimer !== null) && performance.now() < deadline) {
          await new Promise((r) => setTimeout(r, 25));
        }
        const immMs = Math.round(performance.now() - tImm);
        const stats = pt.getStats();
        const extra = { recordsSize: pt.records.size, rpcBatches, rpcItems, pending: pt.pendingQueue.length, inFlight: pt.inFlightBatches };

        const tMode = performance.now();
        pt.setMode('translation');
        const modeMs = Math.round(performance.now() - tMode);

        const tRestore = performance.now();
        pt.restore();
        const restoreMs = Math.round(performance.now() - tRestore);
        const leftovers = document.querySelectorAll('.bf-translate-wrapper, [data-bf-walked], [data-bf-queued], [data-bf-translated], font.bf-inline-run').length;

        return { walkCount: els.length, walkMs, timeFontRuns, immMs, translatedCount: stats.translatedCount, modeMs, restoreMs, leftovers, extra };
      })()
    `,
  });
  if (stressEval.exceptionDetails) {
    throw new Error("Stress evaluation failed: " + JSON.stringify(stressEval.exceptionDetails, null, 2));
  }
  const st = stressEval.result.value;
  assert.equal(st.timeFontRuns, 0, "Nested inline-flex <time> must not be split into <font> runs");
  assert.ok(st.walkMs < 1500, `Stress DOM walk too slow: ${st.walkMs}ms (limit 1500ms)`);
  assert.ok(st.translatedCount >= 500, `Expected >= 500 translated nodes in stress fixture, got ${st.translatedCount} (walkCount=${st.walkCount}, immMs=${st.immMs}, stats=${JSON.stringify(st)})`);
  assert.ok(st.immMs < 3500, `Stress immediateToEnd too slow: ${st.immMs}ms (limit 3500ms)`);
  assert.ok(st.modeMs < 2000, `Stress setMode('translation') too slow: ${st.modeMs}ms (limit 2000ms)`);
  assert.ok(st.restoreMs < 1500, `Stress restore() too slow: ${st.restoreMs}ms (limit 1500ms)`);
  assert.equal(st.leftovers, 0, "Stress restore() must leave 0 extension artifacts");
  console.log(`  [OK] 10. Stress gate (180 :has() + 180 nested inline-flex <time>, ${st.translatedCount} nodes): walk=${st.walkMs}ms, imm=${st.immMs}ms, mode=${st.modeMs}ms, restore=${st.restoreMs}ms`);

  // 11. Modern Engine Parity+ Gate: shared adoptedStyleSheets (doc + Shadow DOM), batchPattern filter, & deferredRender
  const loadModern = waitForCdpEvent("Page.loadEventFired");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/modern.html` });
  await loadModern;
  const modernEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        window.chrome = { runtime: { getURL: (p) => '/' + p.replace(/^\\/+/, '') } };
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const { mergeConfig } = await import('/shared/constants.js');
        const pt = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            return { providerId: 'mock', translations: data.texts.map((t) => '【译】' + t) };
          }
          return true;
        });
        const cfg = mergeConfig({
          translationMode: 'dual',
          translationArea: 'main',
          targetLanguage: 'zh-CN',
          activeProvider: 'mock',
          enableDeferredRender: true,
          enableRichInlineTags: true,
        });
        await pt.start(cfg, { immediateToEnd: true });
        const deadline = performance.now() + 4000;
        while ((pt.inFlightBatches > 0 || pt.pendingQueue.length > 0 || pt.flushTimer !== null) && performance.now() < deadline) {
          await new Promise((r) => setTimeout(r, 25));
        }
        await new Promise((r) => setTimeout(r, 120));

        const shadowRoot = document.getElementById('modern-shadow-host').shadowRoot;
        const docSheets = Array.from(document.adoptedStyleSheets || []);
        const srSheets = Array.from(shadowRoot.adoptedStyleSheets || []);
        const sharedSameInstance = Boolean(
          docSheets.length > 0 && srSheets.length > 0 && docSheets.some((s) => srSheets.includes(s))
        );
        const linkCount = document.querySelectorAll('#bf-translate-styles').length + shadowRoot.querySelectorAll('#bf-translate-styles').length;
        const statsBeforeScroll = pt.getStats();
        const metricTranslated = Array.from(document.querySelectorAll('.metric')).filter((m) => m.querySelector('.bf-translate-wrapper')).length;
        const topProseTranslated = Boolean(document.getElementById('top-prose').querySelector('.bf-translate-wrapper'));
        const shadowTranslated = Boolean(shadowRoot.getElementById('modern-shadow-p').querySelector('.bf-translate-wrapper'));

        // Scroll to bottom to verify deferredRender mounts offscreen translations lazily
        const offscreenEl = document.getElementById('cv-p-20');
        offscreenEl.scrollIntoView();
        const scrollDeadline = performance.now() + 2500;
        while (!offscreenEl.querySelector('.bf-translate-wrapper') && performance.now() < scrollDeadline) {
          await new Promise((r) => setTimeout(r, 25));
        }
        const offscreenMountedAfterScroll = Boolean(offscreenEl.querySelector('.bf-translate-wrapper'));
        const statsAfterScroll = pt.getStats();

        pt.restore();
        const leftovers = document.querySelectorAll('.bf-translate-wrapper, [data-bf-walked], [data-bf-translated]').length;
        const sheetsAfterRestore = (document.adoptedStyleSheets || []).length + (shadowRoot.adoptedStyleSheets || []).length;
        return {
          styleInjectionMode: statsBeforeScroll.styleInjectionMode,
          sharedSameInstance,
          docSheetsLen: docSheets.length,
          srSheetsLen: srSheets.length,
          linkCount,
          skippedByPattern: statsBeforeScroll.skippedByPattern,
          metricTranslated,
          topProseTranslated,
          shadowTranslated,
          deferredBefore: statsBeforeScroll.deferredPending,
          deferredAfter: statsAfterScroll.deferredPending,
          offscreenMountedAfterScroll,
          leftovers,
          sheetsAfterRestore,
        };
      })()
    `,
  });
  if (modernEval.exceptionDetails) {
    throw new Error("Modern gate failed: " + JSON.stringify(modernEval.exceptionDetails, null, 2));
  }
  const md = modernEval.result.value;
  assert.equal(md.styleInjectionMode, "adopted", "Should use adoptedStyleSheets in Chromium");
  assert.equal(md.sharedSameInstance, true, `Document and Shadow DOM must share the exact same CSSStyleSheet instance (${JSON.stringify(md)})`);
  assert.equal(md.linkCount, 0, "Should inject 0 <link> style tags when adoptedStyleSheets is active");
  assert.equal(md.sheetsAfterRestore, 0, "restore() must cleanly detach adoptedStyleSheets from document and ShadowRoots");
  assert.ok(md.skippedByPattern >= 6, `batchPattern must skip >= 6 metric badges, got ${md.skippedByPattern}`);
  assert.equal(md.metricTranslated, 0, "Repetitive metric badges must remain untranslated");
  assert.equal(md.topProseTranslated, true, "Article prose must translate");
  assert.equal(md.shadowTranslated, true, "Shadow DOM paragraph must translate");
  assert.ok(md.deferredBefore > 0, `deferredRender should defer offscreen nodes before scroll, got ${md.deferredBefore}`);
  assert.equal(md.offscreenMountedAfterScroll, true, "deferredRender must mount offscreen translation upon scrolling into view");
  assert.ok(md.deferredAfter < md.deferredBefore, "deferredPending count must decrease after scrolling");
  assert.equal(md.leftovers, 0);
  console.log(`  [OK] 11. Modern gate: adoptedStyleSheets (shared=1 sheet, 0 <link>), batchPattern (skipped=${md.skippedByPattern}), deferredRender (${md.deferredBefore}->${md.deferredAfter})`);

  // 12. Real-browser Gallery Card Height Unlock (non-self-canceling ResizeObserver), Main-Area Gallery Fallback,
  //     CSS Class-Toggled Page 2 Reveal, 6-Page SPA DOM Reuse, and document.body Replacement
  const loadGallery = waitForCdpEvent("Page.loadEventFired");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/gallery.html` });
  await loadGallery;
  const galleryEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        globalThis.chrome = {
          runtime: {
            getURL: (p) => location.origin + '/' + p,
          },
        };
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const { resolveTranslationRoots } = await import(location.origin + '/content/dom-walker.js');
        const { mergeConfig, GENERAL_RULE } = await import(location.origin + '/shared/constants.js');

        const mainRoots = resolveTranslationRoots(document, GENERAL_RULE, 'main');
        const pt = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            return { providerId: 'mock', translations: data.texts.map((t) => '【译】' + t) };
          }
          return true;
        });
        const cfg = mergeConfig({
          translationMode: 'dual',
          translationArea: 'main',
          targetLanguage: 'zh-CN',
          activeProvider: 'mock',
          enableRichInlineTags: true,
        });
        const waitFor = async (pred, timeoutMs = 3000) => {
          const end = performance.now() + timeoutMs;
          while (performance.now() < end) {
            if (pred()) return true;
            await new Promise((r) => setTimeout(r, 25));
          }
          return pred();
        };
        await pt.start(cfg, { immediateToEnd: true });
        await waitFor(() => [0, 1, 2, 3].every((i) => document.getElementById('card-' + i)?.hasAttribute('data-bf-height-unlocked')));
        // Allow one rAF + ResizeObserver settle tick
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        // 12a. Check both pre-overflowed (card-0) and non-overflowed (card-1) fixed-height cards stayed unlocked after rAF + ResizeObserver
        const cardChecks = [0, 1, 2, 3].map((i) => {
          const card = document.getElementById('card-' + i);
          const wrap = card.querySelector('.bf-translate-wrapper');
          const cRect = card.getBoundingClientRect();
          const wRect = wrap ? wrap.getBoundingClientRect() : null;
          return {
            id: card.id,
            unlocked: card.hasAttribute('data-bf-height-unlocked'),
            height: Math.round(cRect.height),
            wrapperVisible: Boolean(wRect && wRect.height > 0 && wRect.bottom <= cRect.bottom + 2),
          };
        });
        const tinyBarUnlocked = document.querySelector('.progress_bar_inner').hasAttribute('data-bf-nowrap-unlocked');

        // 12b. CSS class-toggled Page 2 panel reveal
        const tab2Before = Boolean(document.getElementById('tab-p2').querySelector('.bf-translate-wrapper'));
        document.getElementById('tab-page-2').classList.remove('is-hidden');
        await waitFor(() => Boolean(document.getElementById('tab-p2')?.querySelector('.bf-translate-wrapper')));
        const tab2After = Boolean(document.getElementById('tab-p2').querySelector('.bf-translate-wrapper'));

        // 12c. 6 consecutive SPA in-place DOM reuses on the exact same <p> element (must NOT stall at page 4)
        const reuseP = document.getElementById('reuse-p');
        let reuseTranslatedPages = 0;
        for (let page = 2; page <= 6; page++) {
          reuseP.firstChild.nodeValue = 'Reusable pagination slot page ' + page + ' fresh content.';
          await waitFor(() => Boolean(reuseP.querySelector('.bf-translate-wrapper')?.textContent?.includes('page ' + page)), 2000);
          const w = reuseP.querySelector('.bf-translate-wrapper');
          if (w && w.textContent.includes('page ' + page)) reuseTranslatedPages += 1;
        }

        // 12e. Live 2026 X.com Tailwind+Base UI DOM (zero data-testid!) check in BOTH main & all modes
        pt.restore();
        document.getElementById('x-sim-root').style.display = 'block';
        const xCalls = [];
        const { CURATED_HAND_TUNED_RULES } = await import(location.origin + '/shared/constants.js');
        const prodXRule = CURATED_HAND_TUNED_RULES.find((r) => r.id === 'twitter-x');
        const xRule = {
          ...prodXRule,
          id: 'twitter-x-live-sim',
          matches: ['*'],
          mainFrameSelector: '#x-sim-root',
          selectors: prodXRule.additionalSelectors,
        };
        const xPt = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            xCalls.push(...data.texts);
            return { providerId: 'mock', translations: data.texts.map((t) => '【译】' + t) };
          }
          return true;
        });
        await xPt.start(
          mergeConfig({
            translationMode: 'dual',
            translationArea: 'main',
            targetLanguage: 'zh-CN',
            activeProvider: 'mock',
            customSiteRules: [xRule],
          }),
          { immediateToEnd: true },
        );
        await waitFor(() => Boolean(document.getElementById('quoted-body')?.closest('[data-bf-translated]')?.querySelector('.bf-translate-wrapper')));
        const xRes = {
          quotedAuthor1Translated: Boolean(document.getElementById('quoted-author-1')?.closest('[data-bf-walked], [data-bf-translated]') || document.getElementById('quoted-author-1')?.querySelector('.bf-translate-wrapper')),
          quotedAuthor2Translated: Boolean(document.getElementById('quoted-author-2')?.closest('[data-bf-walked], [data-bf-translated]') || document.getElementById('quoted-author-2')?.querySelector('.bf-translate-wrapper')),
          likeWalked: Boolean(document.getElementById('like-count-wan')?.closest('[data-bf-walked], [data-bf-translated]')),
          rtWalked: Boolean(document.getElementById('rt-count-k')?.closest('[data-bf-walked], [data-bf-translated]')),
          quotedBodyTranslated: Boolean(document.getElementById('quoted-body')?.closest('[data-bf-translated]')?.querySelector('.bf-translate-wrapper')),
          xCalls,
        };
        xPt.restore();
        const xPtAll = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            xCalls.push(...data.texts);
            return { providerId: 'mock', translations: data.texts.map((t) => '【译】' + t) };
          }
          return true;
        });
        await xPtAll.start(
          mergeConfig({
            translationMode: 'translation',
            translationArea: 'all',
            targetLanguage: 'zh-CN',
            activeProvider: 'mock',
            customSiteRules: [xRule],
          }),
          { immediateToEnd: true },
        );
        await waitFor(() => xPtAll.inFlightBatches === 0 && xPtAll.pendingQueue.length === 0);
        const xAllAuthorTranslated = Boolean(
          document.getElementById('quoted-author-1')?.closest('[data-bf-walked], [data-bf-translated]') ||
            document.getElementById('quoted-author-1')?.textContent.includes('【译】'),
        );
        const xAllLikeWalked = Boolean(
          document.getElementById('like-count-wan')?.closest('[data-bf-walked], [data-bf-translated]') ||
            document.getElementById('rt-count-k')?.closest('[data-bf-walked], [data-bf-translated]'),
        );
        xPtAll.restore();
        xRes.xAllAuthorTranslated = xAllAuthorTranslated;
        xRes.xAllLikeWalked = xAllLikeWalked;

        // 12d. Full document.body replacement (Turbo / HTMX / PJAX)
        await pt.start(cfg, { immediateToEnd: true });
        await waitFor(() => pt.active);
        const newBody = document.createElement('body');
        const np = document.createElement('p');
        np.id = 'swapped-body-p';
        np.textContent = 'Brand new document body paragraph injected by Turbo navigation.';
        newBody.appendChild(np);
        document.documentElement.replaceChild(newBody, document.body);
        await waitFor(() => Boolean(document.getElementById('swapped-body-p')?.querySelector('.bf-translate-wrapper')));
        const swappedBodyTranslated = Boolean(document.getElementById('swapped-body-p')?.querySelector('.bf-translate-wrapper'));

        pt.restore();
        const leftovers = document.querySelectorAll('.bf-translate-wrapper, [data-bf-height-unlocked]').length;
        return {
          mainRootTag: mainRoots[0]?.tagName,
          cardChecks,
          tinyBarUnlocked,
          tab2Before,
          tab2After,
          reuseTranslatedPages,
          swappedBodyTranslated,
          xRes,
          leftovers,
        };
      })()
    `,
  });
  if (galleryEval.exceptionDetails) {
    throw new Error("Gallery/pagination E2E failed: " + JSON.stringify(galleryEval.exceptionDetails, null, 2));
  }
  const gd = galleryEval.result.value;
  assert.equal(gd.mainRootTag, "BODY", "main-area Readability fallback must not pick ad banner inside <a> over gallery");
  for (const c of gd.cardChecks) {
    assert.equal(c.unlocked, true, `${c.id} must retain data-bf-height-unlocked after ResizeObserver (${JSON.stringify(c)})`);
    assert.equal(c.wrapperVisible, true, `${c.id} translation wrapper must be unclipped & visible (${JSON.stringify(c)})`);
  }
  assert.equal(gd.tinyBarUnlocked, false, "Tiny 8px absolute progress bar fill must not unlock nowrap");
  assert.equal(gd.tab2Before, false, "Hidden tab page 2 must be skipped initially");
  assert.equal(gd.tab2After, true, "Revealing tab page 2 via CSS class removal must auto-translate it");
  assert.equal(gd.reuseTranslatedPages, 5, `All 5 reused SPA page transitions (pages 2..6) must re-translate, got ${gd.reuseTranslatedPages}`);
  assert.equal(gd.swappedBodyTranslated, true, "Full document.body replacement must re-attach observer and translate new body");
  assert.equal(gd.xRes.quotedAuthor1Translated, false, `Quoted author 1 must not be translated in main mode (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.xAllAuthorTranslated, false, `Quoted author 1 must not be translated even in whole-page mode (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.quotedAuthor2Translated, false, `Quoted author 2 must not be translated in main mode (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.likeWalked, false, `Like count must not be walked/spinnered (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.xAllLikeWalked, false, `Like/retweet counts must not be walked even in whole-page mode (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.rtWalked, false, `Retweet compact count must not be walked/spinnered (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.quotedBodyTranslated, true, `Quoted tweet body must still translate (${JSON.stringify(gd.xRes)})`);
  assert.equal(gd.xRes.xCalls.some((s) => /Jean-Luc|Mélenchon|JLMelenchon|Ryan Matthew|1\.7万|1\.2K/.test(s)), false, `RPC must never be called for quoted authors or counts: ${JSON.stringify(gd.xRes.xCalls)}`);
  assert.equal(gd.leftovers, 0, "restore() must leave 0 wrappers or height-unlock attributes");
  console.log(`  [OK] 12. Gallery, pagination & x.com main-area gate: cards unclipped (${gd.cardChecks.map(c => c.height + 'px').join(',')}), CSS-class tab reveal, 6-page DOM reuse, x.com quoted-author/count guard, body-swap`);

  // 13. Proposal #1 & Phase 2 Real-Chromium Gate:
  //     Shadow-scoped injectedCss/immediatelyInjectedCss, Host Polarity (light vs dark),
  //     wrapperPrefix/wrapperSuffix, detectParagraphLanguage:false, & rich Escape restore
  const loadModern2 = waitForCdpEvent("Page.loadEventFired");
  await cdp("Page.navigate", { url: `http://127.0.0.1:${port}/modern.html` });
  await loadModern2;
  const phase2Eval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        globalThis.chrome = {
          runtime: { getURL: (p) => location.origin + '/' + p },
        };
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const { mergeConfig } = await import(location.origin + '/shared/constants.js');
        const waitFor = async (pred, timeoutMs = 3000) => {
          const end = performance.now() + timeoutMs;
          while (performance.now() < end) {
            if (pred()) return true;
            await new Promise((r) => setTimeout(r, 25));
          }
          return pred();
        };

        // Light surface check (white background -> data-bf-color-scheme="light")
        document.body.style.backgroundColor = 'rgb(255, 255, 255)';
        document.body.style.color = 'rgb(20, 20, 20)';

        // Add inline span, Chinese paragraph, and rich link paragraph
        const extraWrap = document.createElement('div');
        extraWrap.innerHTML =
          '<span id="inline-pfx-span">Inline short label</span>' +
          '<p id="zh-same-p">这是一段简体中文段落用于测试跳过同语种过滤。</p>' +
          '<p id="rich-edit-p">Read the <a id="rich-edit-a" href="#doc">official docs</a> carefully.</p>';
        document.querySelector('main').appendChild(extraWrap);

        const pt = new PageTranslator(async (method, data) => {
          if (method === 'translateBatch') {
            return {
              providerId: 'mock',
              translations: data.texts.map((t) => {
                if (t.includes('official docs')) return '请仔细阅读 <span id="0">官方文档</span>。';
                return '【译】' + t;
              }),
            };
          }
          return true;
        });

        const cfg = mergeConfig({
          translationMode: 'dual',
          translationArea: 'all',
          targetLanguage: 'zh-CN',
          activeProvider: 'mock',
          enableEditTranslation: true,
          customGlobalCss: '.custom-shadow-probe { letter-spacing: 2px; }',
          customSiteRules: [
            {
              id: 'phase2-probe',
              matches: ['*'],
              immediatelyInjectedCss: ['#modern-shadow-p { border-left: 3px solid rgb(220, 38, 38); }'],
              injectedCss: ['#modern-shadow-p { padding-left: 7px; }'],
              wrapperPrefix: ' [',
              wrapperSuffix: ']',
              detectParagraphLanguage: false,
            },
          ],
        });

        await pt.start(cfg, { immediateToEnd: true });
        await waitFor(() =>
          Boolean(document.getElementById('inline-pfx-span')?.querySelector('.bf-translate-wrapper')) &&
          Boolean(document.getElementById('zh-same-p')?.querySelector('.bf-translate-wrapper')) &&
          Boolean(document.getElementById('rich-edit-p')?.querySelector('.bf-translate-wrapper'))
        );

        const sr = document.getElementById('modern-shadow-host').shadowRoot;
        const shadowP = sr.getElementById('modern-shadow-p');
        const shadowStyle = getComputedStyle(shadowP);
        // Capture computed style strings BEFORE pt.restore() because getComputedStyle() returns a live object
        const shadowBorderLeft = shadowStyle.borderLeftWidth + ' ' + shadowStyle.borderLeftColor;
        const shadowPaddingLeft = shadowStyle.paddingLeft;
        const lightScheme = document.documentElement.getAttribute('data-bf-color-scheme');

        // Verify dark polarity detection when host switches to dark background
        document.body.style.backgroundColor = 'rgb(16, 18, 22)';
        pt.styleManager.applyDocumentPolarity(document);
        const darkScheme = document.documentElement.getAttribute('data-bf-color-scheme');

        const inlineWrapText = document.getElementById('inline-pfx-span').querySelector('.bf-translate-inline-wrapper')?.textContent || '';
        const zhTranslated = Boolean(document.getElementById('zh-same-p').querySelector('.bf-translate-wrapper'));

        // Verify double-click edit + Escape preserves rich <a> inside translated inner
        const richInner = document.getElementById('rich-edit-p').querySelector('.bf-translate-inner');
        richInner.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        richInner.textContent = 'corrupted temporary edit';
        richInner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const richLinkPreservedAfterEsc = Boolean(richInner.querySelector('a[href="#doc"]'));
        const richEditingAttrAfterEsc = richInner.getAttribute('data-bf-editing');

        pt.restore();
        const shadowStyleAfterRestore = getComputedStyle(shadowP);
        const schemeAfterRestore = document.documentElement.getAttribute('data-bf-color-scheme');

        return {
          shadowBorderLeft,
          shadowPaddingLeft,
          shadowPaddingAfterRestore: shadowStyleAfterRestore.paddingLeft,
          lightScheme,
          darkScheme,
          schemeAfterRestore,
          inlineWrapText,
          zhTranslated,
          richLinkPreservedAfterEsc,
          richEditingAttrAfterEsc,
        };
      })()
    `,
  });
  if (phase2Eval.exceptionDetails) {
    throw new Error("Phase 2 Chromium gate failed: " + JSON.stringify(phase2Eval.exceptionDetails, null, 2));
  }
  const p2 = phase2Eval.result.value;
  assert.equal(p2.shadowBorderLeft, "3px rgb(220, 38, 38)", `ShadowRoot must adopt immediatelyInjectedCss (${JSON.stringify(p2)})`);
  assert.equal(p2.shadowPaddingLeft, "7px", "ShadowRoot must adopt injectedCss");
  assert.equal(p2.shadowPaddingAfterRestore, "0px", "restore() must cleanly detach ShadowRoot site CSS");
  assert.equal(p2.lightScheme, "light", "White page must get data-bf-color-scheme=light");
  assert.equal(p2.darkScheme, "dark", "Dark page must get data-bf-color-scheme=dark");
  assert.equal(p2.schemeAfterRestore, null, "restore() must remove data-bf-color-scheme");
  assert.ok(p2.inlineWrapText.startsWith(" [") && p2.inlineWrapText.endsWith("]"), `wrapperPrefix/Suffix must wrap inline translation, got ${JSON.stringify(p2.inlineWrapText)}`);
  assert.equal(p2.zhTranslated, true, "detectParagraphLanguage:false must allow translating same-script paragraph");
  assert.equal(p2.richLinkPreservedAfterEsc, true, "Escape during double-click edit must restore rich <a> markup");
  assert.equal(p2.richEditingAttrAfterEsc, null, "Escape must clear data-bf-editing");
  console.log("  [OK] 13. SiteRule closure & Phase 2 gate: Shadow-scoped CSS, host polarity (light/dark), wrapperPrefix/Suffix, detectParagraphLanguage:false, rich Escape restore");

  // 14. Proposal #2 Real-Chromium Gate: Zero-Code Visual Rule Inspector & Picker
  const pickerEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        const { RulePicker, RULE_PICKER_HOST_ID } = await import(location.origin + '/content/rule-picker.js');
        const { diagnoseElement, generateRuleSelector } = await import(location.origin + '/content/dom-walker.js');
        const { resolveMergedSiteRule } = await import(location.origin + '/shared/site-rules-core.js');
        const { mergeConfig } = await import(location.origin + '/shared/constants.js');

        const box = document.createElement('div');
        box.className = 'picker-demo-wrap';
        box.innerHTML =
          '<p class="promo-tip" id="rp-demo-1">First promotional banner message for Rule Picker test.</p>' +
          '<p class="promo-tip" id="rp-demo-2">Second promotional banner message matching same class.</p>' +
          '<p class="notranslate" id="rp-demo-nt">Untranslated brand slogan marked notranslate.</p>';
        document.querySelector('main').appendChild(box);

        let customRules = [];
        const rpcEvents = [];
        const cfg = mergeConfig({ targetLanguage: 'zh-CN' });
        const getRule = () => resolveMergedSiteRule(location.href, { customRules, doc: document });

        const ntDiag = diagnoseElement(document.getElementById('rp-demo-nt'), getRule(), cfg, { translationArea: 'all' });

        const picker = new RulePicker({
          getConfig: () => ({ ...cfg, customSiteRules: customRules }),
          getSiteRule: getRule,
          getEffectiveArea: () => 'all',
          rpcCall: async (method, data) => {
            rpcEvents.push({ method, data });
            if (method === 'upsertCustomSiteRule') {
              if (data.remove) {
                customRules = [];
              } else {
                customRules = [{ id: 'picker-local', matches: ['*'], [data.field]: [data.selector] }];
              }
              return { saved: true };
            }
            return {};
          },
          onRuleChanged: async () => {},
          onToast: () => {},
        });

        picker.start();
        const hostMounted = Boolean(document.getElementById(RULE_PICKER_HOST_ID));

        // Lock target element & verify live selector, match count, and parent/child traversal
        const target = document.getElementById('rp-demo-1');
        picker.lockElement(target);
        const sr = document.getElementById(RULE_PICKER_HOST_ID).shadowRoot;
        const initialSelector = sr.getElementById('rpSelectorInput')?.value || '';
        const initialDiagStatus = picker.currentDiagnosis?.status;

        // Change selector to class selector matching both promo tips
        const selInput = sr.getElementById('rpSelectorInput');
        selInput.value = 'p.promo-tip';
        selInput.dispatchEvent(new Event('input'));
        const matchTextAfterEdit = sr.getElementById('rpMatchCount')?.textContent || '';
        const outlineCount = sr.querySelectorAll('.match-outline').length;

        // Click Exclude button -> persists rule and updates live diagnosis to excluded_by_rule
        sr.getElementById('rpExcludeBtn').click();
        await new Promise((r) => setTimeout(r, 40));
        const diagAfterExclude = picker.currentDiagnosis?.status;

        // Click Undo button -> removes rule and restores eligible diagnosis
        sr.getElementById('rpUndoBtn').click();
        await new Promise((r) => setTimeout(r, 40));
        const diagAfterUndo = picker.currentDiagnosis?.status;

        // Test parent traversal button
        sr.getElementById('rpParentBtn').click();
        const lockedParentClass = picker.lockedEl?.className || '';

        // Press Escape to exit and verify 0 leftovers
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const hostAfterEsc = Boolean(document.getElementById(RULE_PICKER_HOST_ID));

        return {
          ntDiagStatus: ntDiag.status,
          hostMounted,
          initialSelector,
          initialDiagStatus,
          matchTextAfterEdit,
          outlineCount,
          diagAfterExclude,
          diagAfterUndo,
          lockedParentClass,
          hostAfterEsc,
          rpcCount: rpcEvents.length,
          firstRpcField: rpcEvents[0]?.data?.field,
          firstRpcSelector: rpcEvents[0]?.data?.selector,
          secondRpcRemove: rpcEvents[1]?.data?.remove,
          generatedSel: generateRuleSelector(target),
        };
      })()
    `,
  });
  if (pickerEval.exceptionDetails) {
    throw new Error("Rule Picker Chromium gate failed: " + JSON.stringify(pickerEval.exceptionDetails, null, 2));
  }
  const rp = pickerEval.result.value;
  assert.equal(rp.ntDiagStatus, "excluded_notranslate");
  assert.equal(rp.hostMounted, true, "Rule Picker Shadow DOM host must mount");
  assert.equal(rp.initialDiagStatus, "eligible");
  assert.equal(rp.matchTextAfterEdit, "匹配 2 个元素");
  assert.equal(rp.outlineCount, 1, "Second matching promo element should render a live dashed match outline");
  assert.equal(rp.firstRpcField, "additionalExcludeSelectors");
  assert.equal(rp.firstRpcSelector, "p.promo-tip");
  assert.equal(rp.diagAfterExclude, "excluded_by_rule", "Re-diagnosis after saving Exclude must immediately reflect excluded_by_rule");
  assert.equal(rp.secondRpcRemove, true, "Undo must dispatch remove:true RPC");
  assert.equal(rp.diagAfterUndo, "eligible", "Re-diagnosis after Undo must return to eligible");
  assert.equal(rp.lockedParentClass, "picker-demo-wrap", "Parent traversal button must move lock to parent container");
  assert.equal(rp.hostAfterEsc, false, "Pressing Escape must cleanly unmount Rule Picker host");
  console.log("  [OK] 14. Rule Inspector & Picker gate: live diagnosis, multi-match outline, Exclude -> excluded_by_rule, Undo -> eligible, parent traversal, Esc cleanup");

  // 15. Zero-flicker loading, idempotent site CSS, microtask unlock & error retry gate
  const flickerEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const host = document.createElement('div');
        host.id = 'flicker-gate-host';
        host.style.cssText = 'width: 420px; padding: 12px; background: #fff; color: #111;';
        host.innerHTML = \`
          <style>
            #fg-header-wrap { display: flex; justify-content: center; width: 400px; }
            #fg-header { margin: 0; font: 600 18px/1.4 system-ui; white-space: nowrap; }
            #fg-flex-divider { display: flex; align-items: center; gap: 12px; width: 300px; }
            #fg-flex-divider::before, #fg-flex-divider::after { content: ""; flex: 1; height: 1px; background: #ccc; }
            #fg-quote .line-clamp-5 {
              width: 300px;
              font: 14px/20px system-ui;
              display: -webkit-box;
              -webkit-line-clamp: 5;
              -webkit-box-orient: vertical;
              overflow: hidden;
            }
          </style>
          <div id="fg-header-wrap"><h2 id="fg-header">Timeline</h2></div>
          <div id="fg-flex-divider">or</div>
          <div id="fg-quote" data-slot="embedded-tweet-frame">
            <div id="fg-quote-body" class="line-clamp-5">
              Line one of a long embedded quoted post that exceeds five visible lines in a narrow container so line clamping clips it before translation starts.
              Line two adds more words to ensure the box overflows five lines and stays clamped during loading until translated content actually arrives.
              Line three finishes the long quoted text cleanly.
            </div>
          </div>
          <p id="fg-fail-p">This sentence intentionally fails to verify retry button visibility.</p>
        \`;
        document.body.appendChild(host);

        const headMuts = [];
        const headMo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes) {
              if (n.nodeType === 1 && n.tagName === 'STYLE' && n.id === 'bf-site-rule-css') headMuts.push('add');
            }
            for (const n of m.removedNodes) {
              if (n.nodeType === 1 && n.tagName === 'STYLE' && n.id === 'bf-site-rule-css') headMuts.push('remove');
            }
          }
        });
        headMo.observe(document.head, { childList: true });

        const unlockEvents = [];
        const unlockMo = new MutationObserver((muts) => {
          for (const m of muts) {
            if (m.attributeName === 'data-bf-clamp-unlocked') {
              unlockEvents.push(m.target.getAttribute('data-bf-clamp-unlocked'));
            }
          }
        });
        unlockMo.observe(host, { attributes: true, subtree: true, attributeFilter: ['data-bf-clamp-unlocked'] });

        const headerEl = document.getElementById('fg-header');
        const dividerEl = document.getElementById('fg-flex-divider');
        const quoteBodyEl = document.getElementById('fg-quote-body');
        const failP = document.getElementById('fg-fail-p');

        const baseHeaderX = Math.round(headerEl.getBoundingClientRect().x);
        const baseDividerH = Math.round(dividerEl.getBoundingClientRect().height);
        const baseQuoteH = Math.round(quoteBodyEl.getBoundingClientRect().height);

        let releaseBatch;
        const batchGate = new Promise((r) => { releaseBatch = r; });
        const rpc = async (action, data) => {
          if (action === 'translateBatch') {
            await batchGate;
            const texts = data.texts || [];
            if (texts.some((t) => t.includes('intentionally fails'))) {
              throw new Error('Simulated provider error');
            }
            return {
              translations: texts.map((t) => '【译】' + t),
              providerId: 'mock',
            };
          }
          return null;
        };

        const tr = new PageTranslator(rpc);
        tr.siteRule = {
          id: 'flicker-test',
          injectedCss: [
            "[data-slot='embedded-tweet-frame'] .line-clamp-5:has(.bf-translate-wrapper:not(.bf-loading-wrapper)) { -webkit-line-clamp: unset !important; line-clamp: unset !important; }",
          ],
        };
        const cfg = {
          enabled: true,
          activeProvider: 'mock',
          targetLanguage: 'zh-CN',
          translationMode: 'dual',
          translationArea: 'all',
          theme: 'default',
          translationPosition: 'after',
          batchSize: 1,
          maxCharsPerBatch: 2000,
          enableCache: false,
        };

        // Start translation (only against our isolated fixture elements via start + direct enqueue)
        tr.config = cfg;
        tr.active = true;
        await tr.ensureStylesAsync();
        tr.applyDocumentState(cfg);
        tr.applyDocumentState(cfg); // second call must be idempotent (0 remove/re-add)
        tr._setupResizeObserver();
        tr._enqueueElementsBatch([headerEl, dividerEl, quoteBodyEl, failP], { immediate: true });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const loadingHeaderX = Math.round(headerEl.getBoundingClientRect().x);
        const loadingDividerH = Math.round(dividerEl.getBoundingClientRect().height);
        const loadingDividerChildren = dividerEl.querySelectorAll('.bf-loading-wrapper').length;
        const loadingQuoteH = Math.round(quoteBodyEl.getBoundingClientRect().height);
        const headerHasZeroBoxSpinner = Boolean(headerEl.querySelector('.bf-loading-wrapper'));

        // Release batch and check that unlock completes via microtask BEFORE next rAF paint
        releaseBatch();
        await new Promise((r) => setTimeout(r, 80));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const finalQuoteH = Math.round(quoteBodyEl.getBoundingClientRect().height);
        const retryBtn = failP.querySelector('.bf-translate-retry');
        const retryRect = retryBtn ? retryBtn.getBoundingClientRect() : null;
        const retryPointerEvents = retryBtn ? getComputedStyle(retryBtn).pointerEvents : null;
        const failWrapperHasLoadingCls = Boolean(failP.querySelector('.bf-loading-wrapper'));

        tr.restore();
        const rootAttrsAfterRestore = ['data-bf-state', 'data-bf-theme', 'data-bf-position', 'data-bf-mask']
          .map((a) => document.documentElement.getAttribute(a));
        const styleAfterRestore = Boolean(document.getElementById('bf-site-rule-css'));

        headMo.disconnect();
        unlockMo.disconnect();
        host.remove();

        return {
          headMuts,
          baseHeaderX,
          loadingHeaderX,
          headerHasZeroBoxSpinner,
          baseDividerH,
          loadingDividerH,
          loadingDividerChildren,
          baseQuoteH,
          loadingQuoteH,
          finalQuoteH,
          unlockEvents,
          retryWidth: retryRect ? Math.round(retryRect.width) : 0,
          retryPointerEvents,
          failWrapperHasLoadingCls,
          rootAttrsAfterRestore,
          styleAfterRestore,
        };
      })()
    `,
  });
  if (flickerEval.exceptionDetails) {
    throw new Error("Zero-flicker Chromium gate failed: " + JSON.stringify(flickerEval.exceptionDetails, null, 2));
  }
  const fg = flickerEval.result.value;
  assert.deepEqual(fg.headMuts, ["add"], "bf-site-rule-css must be added once with zero remove/re-insert churn");
  assert.equal(fg.headerHasZeroBoxSpinner, true, "Centered header should display zero-box loading spinner");
  assert.equal(fg.loadingHeaderX, fg.baseHeaderX, "Zero-box loading spinner must cause 0px horizontal shift on centered header");
  assert.equal(fg.loadingDividerChildren, 0, "Flex container must not receive a flex-child loading spinner");
  assert.equal(fg.loadingDividerH, fg.baseDividerH, "Flex divider height must not bounce during loading");
  assert.equal(fg.loadingQuoteH, fg.baseQuoteH, "Clamped quote must not jump before translation arrives");
  assert.ok(fg.finalQuoteH > fg.baseQuoteH + 40, "Clamped quote must expand once translated content renders");
  assert.ok(!fg.unlockEvents.includes(null), "ResizeObserver must not trigger relock/unlock flash after initial unlock");
  assert.ok(fg.retryWidth > 0, "Retry button after error must have visible non-zero width");
  assert.notEqual(fg.retryPointerEvents, "none", "Retry button after error must remain clickable");
  assert.equal(fg.failWrapperHasLoadingCls, false, "Error fallback must remove bf-loading-wrapper class");
  assert.deepEqual(fg.rootAttrsAfterRestore, [null, null, null, null], "restore() must clear all root data-bf-* state/theme/position/mask attributes");
  assert.equal(fg.styleAfterRestore, false, "restore() must remove bf-site-rule-css");
  console.log("  [OK] 15. Zero-flicker gate: 1-shot site CSS, 0px spinner shift, flex guard, deferred quote unclamp, microtask unlock, clickable retry, spotless restore");

  // 16. Zero-flash SPA route transition gate (reproduces X.com pushState/popstate Chinese -> English -> Chinese flash)
  const spaFlashEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const spaHost = document.createElement('div');
        spaHost.id = 'spa-flash-host';
        spaHost.innerHTML =
          '<div id="spa-sidebar"><p id="spa-side-p">Persistent sidebar recommendation that stays mounted across SPA routes.</p></div>' +
          '<div id="spa-feed"><article id="spa-post-1"><p id="spa-post-1-p">Original thread post one discussing browser layout stability.</p></article></div>';
        document.body.appendChild(spaHost);

        const origHref = location.href;
        let urlChangeCount = 0;
        let rpcBatchCalls = 0;
        const rpc = async (action, data) => {
          if (action === 'translateBatch') {
            rpcBatchCalls += 1;
            return {
              translations: (data.texts || []).map((t) => '【中译】' + t),
              providerId: 'mock',
            };
          }
          return null;
        };

        const tr = new PageTranslator(rpc, {
          onUrlChange: () => { urlChangeCount += 1; },
        });
        const cfg = {
          enabled: true,
          activeProvider: 'mock',
          targetLanguage: 'zh-CN',
          translationMode: 'translation',
          translationArea: 'all',
          theme: 'default',
          translationPosition: 'after',
          batchSize: 4,
          maxCharsPerBatch: 2000,
          enableCache: true,
          userBlockUrls: ['*/blocked-settings*'],
        };

        await tr.start(cfg, { immediateToEnd: true });
        await new Promise((r) => setTimeout(r, 120));
        const genBeforeNav = tr.generation;
        const sidebarTranslatedBefore = document.getElementById('spa-side-p').textContent.startsWith('【中译】');

        // Track ANY revert back to English after a Chinese translation has been rendered
        let sidebarFlashedToEnglish = false;
        let post2FlashedToEnglish = false;
        let post2SawChinese = false;

        // Simulate X.com SPA click into a reply (/status/2):
        // 1. pushState changes URL
        // 2. Old article unmounts & new article mounts
        // 3. Streaming DOM mutations continue every 55ms for 450ms
        history.pushState({}, '', '/status/2');
        const feed = document.getElementById('spa-feed');
        feed.innerHTML = '<article id="spa-post-2"><p id="spa-post-2-p">They do this because they understand that power enforces belief across every thread.</p></article>';

        const post2P = document.getElementById('spa-post-2-p');
        const sideP = document.getElementById('spa-side-p');
        const textMo = new MutationObserver(() => {
          const sTxt = sideP.textContent || '';
          if (!sTxt.startsWith('【中译】')) sidebarFlashedToEnglish = true;
          const p2Txt = post2P.textContent || '';
          if (p2Txt.startsWith('【中译】')) post2SawChinese = true;
          else if (post2SawChinese) post2FlashedToEnglish = true;
        });
        textMo.observe(spaHost, { childList: true, subtree: true, characterData: true });

        // Stream unrelated sibling DOM mutations for 450ms (like X.com loading "Related people")
        for (let i = 0; i < 8; i++) {
          await new Promise((r) => setTimeout(r, 55));
          const badge = document.createElement('span');
          badge.className = 'notranslate';
          badge.textContent = String(i);
          spaHost.appendChild(badge);
        }
        // Wait past _scheduleSpaRescan window too
        await new Promise((r) => setTimeout(r, 450));

        const genAfterPush = tr.generation;
        const detachedPruned = !Array.from(tr.records).some((r) => !r.el?.isConnected);
        const post2FinalText = post2P.textContent || '';

        // Simulate X.com TweetDetail GraphQL arriving +400ms later and UNMOUNTING/REMOUNTING the exact same tweet,
        // AND simulate Browser Back remounting post 1!
        // Must hydrate synchronously inside the MutationObserver microtask BEFORE a single rAF paints (0 frames of English, 0 RPC calls)!
        const rpcBeforeRemount = rpcBatchCalls;
        feed.innerHTML = '<article id="spa-post-2-remount"><p id="spa-post-2-remount-p">They do this because they understand that power enforces belief across every thread.</p></article>';
        await Promise.resolve();
        await Promise.resolve();
        const remountedBeforePaint = document.getElementById('spa-post-2-remount-p').textContent || '';

        // Simulate React overwriting an existing in-place translation-only text node back to English
        const remountP = document.getElementById('spa-post-2-remount-p');
        if (remountP.firstChild?.nodeType === 3) {
          remountP.firstChild.nodeValue = 'They do this because they understand that power enforces belief across every thread.';
        }
        await Promise.resolve();
        await Promise.resolve();
        const overwrittenRepairedBeforePaint = remountP.textContent || '';

        // Simulate Browser Back remounting post 1 (already cached in this tab)
        history.pushState({}, '', '/status/1');
        feed.innerHTML = '<article id="spa-post-1-back"><p id="spa-post-1-back-p">Original thread post one discussing browser layout stability.</p></article>';
        await Promise.resolve();
        await Promise.resolve();
        const backRemountBeforePaint = document.getElementById('spa-post-1-back-p').textContent || '';
        const rpcAfterRemount = rpcBatchCalls;

        // Hash-only navigation must NEVER restore or increment generation
        history.pushState({}, '', '/status/1#replies');
        await new Promise((r) => setTimeout(r, 150));
        const genAfterHash = tr.generation;

        // Disconnect flash monitor BEFORE intentionally navigating to a blocked URL (which SHOULD restore!)
        textMo.disconnect();

        // Navigating to a userBlockUrls route MUST cleanly restore and turn off translation
        history.pushState({}, '', '/blocked-settings');
        await new Promise((r) => setTimeout(r, 180));
        const activeOnBlocked = tr.active;
        const sideTextOnBlocked = sideP.textContent || '';

        tr.restore();
        tr.urlUnsub?.();
        history.replaceState({}, '', origHref);
        spaHost.remove();

        return {
          sidebarTranslatedBefore,
          genBeforeNav,
          genAfterPush,
          genAfterHash,
          urlChangeCount,
          post2SawChinese,
          post2FinalText,
          sidebarFlashedToEnglish,
          post2FlashedToEnglish,
          detachedPruned,
          remountedBeforePaint,
          overwrittenRepairedBeforePaint,
          backRemountBeforePaint,
          extraRpcsOnRemount: rpcAfterRemount - rpcBeforeRemount,
          activeOnBlocked,
          sideTextOnBlocked,
        };
      })()
    `,
  });
  if (spaFlashEval.exceptionDetails) {
    throw new Error("Zero-flash SPA route transition gate failed: " + JSON.stringify(spaFlashEval.exceptionDetails, null, 2));
  }
  const sf = spaFlashEval.result.value;
  assert.equal(sf.sidebarTranslatedBefore, true, "Sidebar should be translated before SPA navigation");
  assert.equal(sf.post2SawChinese, true, "New SPA route post must translate cleanly");
  assert.ok(sf.post2FinalText.startsWith("【中译】"), "New SPA route post must remain translated");
  assert.equal(sf.sidebarFlashedToEnglish, false, "Persistent sidebar must NEVER flash back to English on same-rule SPA navigation");
  assert.equal(sf.post2FlashedToEnglish, false, "Newly translated SPA post must NEVER flash Chinese -> English -> Chinese");
  assert.equal(sf.genAfterPush, sf.genBeforeNav, "Same-rule SPA navigation must NOT call restore()+start() (generation stays stable)");
  assert.equal(sf.genAfterHash, sf.genBeforeNav, "Hash-only navigation must NOT trigger restore()+start()");
  assert.equal(sf.detachedPruned, true, "Detached old-route records must be pruned on SPA transition");
  assert.ok(sf.remountedBeforePaint.startsWith("【中译】"), "React TweetDetail remount must hydrate synchronously BEFORE paint (0 frames of English)");
  assert.ok(sf.overwrittenRepairedBeforePaint.startsWith("【中译】"), "React in-place English overwrite must repair synchronously BEFORE paint (0 frames of English)");
  assert.ok(sf.backRemountBeforePaint.startsWith("【中译】"), "Browser Back remount of cached thread must hydrate synchronously BEFORE paint (0 frames of English)");
  assert.equal(sf.extraRpcsOnRemount, 0, "Pre-paint textCache hydration must issue 0 extra translateBatch RPCs");
  assert.ok(sf.urlChangeCount >= 2, "onUrlChange callback must still fire without timer starvation");
  assert.equal(sf.activeOnBlocked, false, "Navigating onto userBlockUrls must cleanly restore & deactivate");
  assert.ok(!sf.sideTextOnBlocked.startsWith("【中译】"), "Blocked URL must restore original text");
  console.log("  [OK] 16. Zero-flash SPA route transition gate: 0-frame pre-paint textCache hydration (remount/overwrite/Back), 0 RPCs, detached pruned, hash no-op, blockUrl restores");

  // 17. Heavy X.com 25-tweet (~2500-node) Back-navigation 0-frame / 0px vertical shift & recycled-node gate
  const heavyBackEval = await cdp("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `
      (async () => {
        const { PageTranslator } = await import(location.origin + '/content/translator.js');
        const { findSiteRule } = await import(location.origin + '/shared/site-rules.js');

        const twitterRule = findSiteRule('https://x.com/TaylorEggCheese/status/2137583586102436148');

        const root = document.createElement('main');
        root.setAttribute('role', 'main');
        root.id = 'x-heavy-back-main';
        root.style.cssText = 'width: 600px; margin: 0 auto; font: 15px/20px system-ui; background: #fff; color: #111;';
        document.body.appendChild(root);

        const tweetTemplates = Array.from({ length: 25 }, (_, i) => ({
          id: i,
          en:
            i % 5 === 0
              ? \`Reply number \${i + 1}: First paragraph of a multi-line tweet.\nSecond paragraph explaining why pre-paint hydration matters.\`
              : \`Reply number \${i + 1}: Weird that the community that is vulnerable to social contagions caught a massive social contagion across every thread today.\`,
          zh:
            i % 5 === 0
              ? \`回复\${i + 1}：多行推文第一段。\n第二段解释渲染前水合的意义。\`
              : \`回复\${i + 1}：易受传染社区感染了。\`,
        }));

        const buildTimelineHtml = () => {
          const cells = tweetTemplates.map((t) => \`
            <div data-testid="cellInnerDiv" class="css-175oi2r" style="overflow: hidden; border-bottom: 1px solid #eee; padding: 12px 16px;">
              <article data-testid="tweet" class="css-175oi2r" style="display: flex; gap: 10px; overflow: hidden;">
                <div class="css-175oi2r" style="width: 40px; flex-shrink: 0;">
                  <div data-testid="Tweet-User-Avatar" class="css-175oi2r" style="width: 40px; height: 40px;">
                    <div data-testid="UserAvatar-Container-user\${t.id}"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="40" /></div>
                  </div>
                </div>
                <div class="css-175oi2r" style="flex: 1; min-width: 0; overflow: hidden;">
                  <div data-testid="User-Name" class="css-175oi2r"><span>User \${t.id}</span><span>@handle\${t.id}</span><time datetime="2026-12-29T12:00:00Z">6小时</time></div>
                  <div class="css-175oi2r" style="overflow: hidden;">
                    <div data-testid="tweetText" dir="auto" lang="en" class="css-146c3p1" style="white-space: pre-wrap;"><span class="css-1jxf684">\${t.en}</span></div>
                  </div>
                  <div role="group" class="css-175oi2r" style="display: flex; gap: 24px; margin-top: 8px;">
                    <div data-testid="reply"><span data-testid="app-text-transition-container"><span>\${t.id + 1}</span></span></div>
                    <div data-testid="retweet"><span data-testid="app-text-transition-container"><span>\${t.id + 2}</span></span></div>
                    <div data-testid="like"><span data-testid="app-text-transition-container"><span>\${t.id * 3}</span></span></div>
                    <div data-testid="bookmark"><span></span></div>
                  </div>
                  <div class="css-175oi2r"><span></span><span></span><span></span><span></span><span></span><span></span></div>
                </div>
              </article>
            </div>
          \`).join('');
          return '<div data-testid="primaryColumn"><section aria-label="Timeline: Conversation"><div>' + cells + '</div></section></div>';
        };

        root.innerHTML = buildTimelineHtml();
        const totalDomNodes = root.getElementsByTagName('*').length;

        const zhByEn = new Map();
        for (const t of tweetTemplates) {
          zhByEn.set(t.en, t.zh);
          zhByEn.set(t.en.replace(/\\s+/g, ' ').trim(), t.zh.replace(/\\s+/g, ' ').trim());
          const enLines = t.en.split('\\n');
          const zhLines = t.zh.split('\\n');
          if (enLines.length === zhLines.length) {
            enLines.forEach((line, idx) => zhByEn.set(line, zhLines[idx]));
          }
        }
        let rpcCalls = 0;
        const rpc = async (action, data) => {
          if (action === 'translateBatch') {
            rpcCalls += 1;
            return {
              translations: (data.texts || []).map((txt) => {
                if (zhByEn.has(txt)) return zhByEn.get(txt);
                const stripped = txt.replace(/<[^>]+>/g, '').trim();
                if (zhByEn.has(stripped)) return txt.replace(stripped, zhByEn.get(stripped));
                return '【中译】' + txt;
              }),
              providerId: 'mock',
            };
          }
          return null;
        };

        const origHref = location.href;
        const tr = new PageTranslator(rpc);
        // Pin the real merged 36-selector + 46-excludeSelector twitter-x rule regardless of localhost URL
        tr._resolveRule = () => twitterRule;
        const cfg = {
          enabled: true,
          activeProvider: 'mock',
          targetLanguage: 'zh-CN',
          translationMode: 'translation',
          translationArea: 'all',
          theme: 'default',
          translationPosition: 'after',
          batchSize: 8,
          maxCharsPerBatch: 4000,
          enableCache: true,
        };

        await tr.start(cfg, { immediateToEnd: true });
        await new Promise((r) => setTimeout(r, 150));

        const initialTranslatedCount = Array.from(root.querySelectorAll('[data-testid="tweetText"]'))
          .filter((el) => (el.textContent || '').startsWith('回复')).length;

        // Forward click into reply #15 (1-tweet detail page)
        history.pushState({}, '', '/pdt2211/status/2019783109781091526');
        root.innerHTML = \`
          <div data-testid="primaryColumn"><article data-testid="tweet">
            <div data-testid="tweetText" dir="auto" lang="en"><span class="css-1jxf684">\${tweetTemplates[14].en}</span></div>
          </article></div>
        \`;
        await Promise.resolve();
        await Promise.resolve();
        const detailHydratedBeforePaint = (root.querySelector('[data-testid="tweetText"]')?.textContent || '').startsWith('回复15');
        await new Promise((r) => setTimeout(r, 80));

        // Press Back -> React unmounts detail page and mounts ALL 25 tweets (~2500 DOM nodes) in fresh English DOM!
        const rpcBeforeBack = rpcCalls;
        history.pushState({}, '', '/TaylorEggCheese/status/2137583586102436148');
        const t0 = performance.now();
        root.innerHTML = buildTimelineHtml();
        // Flush only microtasks (BEFORE a single browser paint / rAF!)
        await Promise.resolve();
        await Promise.resolve();
        const backHydrateMs = Math.round((performance.now() - t0) * 100) / 100;

        const tweetElsAfterBack = Array.from(root.querySelectorAll('[data-testid="tweetText"]'));
        const backTranslatedBeforePaint = tweetElsAfterBack
          .filter((el) => (el.textContent || '').startsWith('回复')).length;
        const frame1Tops = tweetElsAfterBack.slice(0, 12).map((el) => Math.round(el.getBoundingClientRect().top));

        // Wait past MO debounce (120ms) + IO + spaRescan to confirm ZERO late layout shift!
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        await new Promise((r) => setTimeout(r, 220));
        const frameLaterTops = tweetElsAfterBack.slice(0, 12).map((el) => Math.round(el.getBoundingClientRect().top));
        const maxVerticalShiftPx = frame1Tops.reduce((mx, top, i) => Math.max(mx, Math.abs(top - frameLaterTops[i])), 0);
        const extraRpcOnBack = rpcCalls - rpcBeforeBack;

        // Recycled DOM node test: React swaps an existing translated tweetText node to a DIFFERENT cached tweet (#20 -> #3)
        const recycledEl = tweetElsAfterBack[19];
        const spanInside = recycledEl.querySelector('span');
        spanInside.textContent = tweetTemplates[2].en;
        await Promise.resolve();
        await Promise.resolve();
        const recycledBeforePaint = (recycledEl.textContent || '').startsWith('回复3');

        // Generic large-DOM site test (NO siteRule.selectors, > 600 DOM nodes, whole-page mode)
        tr._resolveRule = () => ({ id: 'generic-test', matches: ['*'] });
        tr.siteRule = { id: 'generic-test', matches: ['*'] };
        tr.config.translationArea = 'all';
        const genericBox = document.createElement('div');
        genericBox.id = 'generic-back-box';
        const buildGenericHtml = () =>
          tweetTemplates.slice(0, 20).map((t) =>
            '<div class="card"><div><div><p>' + t.en + '</p></div></div><div><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span></div></div>'
          ).join('');
        root.innerHTML = '';
        genericBox.innerHTML = buildGenericHtml();
        const genericDomNodes = genericBox.getElementsByTagName('*').length;
        root.appendChild(genericBox);
        // Wait until all 20 generic paragraphs complete initial translation
        const genDeadline = performance.now() + 2000;
        while (performance.now() < genDeadline) {
          const done = Array.from(genericBox.querySelectorAll('p')).filter((p) => (p.textContent || '').startsWith('回复')).length;
          if (done === 20) break;
          await new Promise((r) => setTimeout(r, 25));
        }
        // Now remount all 20 cards (> 260 DOM nodes!) on Back navigation
        genericBox.innerHTML = buildGenericHtml();
        await Promise.resolve();
        await Promise.resolve();
        const genericTranslatedBeforePaint = Array.from(genericBox.querySelectorAll('p'))
          .filter((p) => (p.textContent || '').startsWith('回复')).length;

        tr.restore();
        tr.urlUnsub?.();
        history.replaceState({}, '', origHref);
        root.remove();

        return {
          totalDomNodes,
          initialTranslatedCount,
          detailHydratedBeforePaint,
          backHydrateMs,
          backTranslatedBeforePaint,
          maxVerticalShiftPx,
          extraRpcOnBack,
          recycledBeforePaint,
          genericDomNodes,
          genericTranslatedBeforePaint,
        };
      })()
    `,
  });
  if (heavyBackEval.exceptionDetails) {
    throw new Error("Heavy X.com Back-navigation gate failed: " + JSON.stringify(heavyBackEval.exceptionDetails, null, 2));
  }
  const hb = heavyBackEval.result.value;
  assert.equal(hb.initialTranslatedCount, 25, "All 25 initial tweets should translate");
  assert.equal(hb.detailHydratedBeforePaint, true, "Forward detail tweet must hydrate before paint");
  assert.equal(
    hb.backTranslatedBeforePaint,
    25,
    `All 25 remounted tweets (${hb.totalDomNodes} DOM nodes) must hydrate synchronously BEFORE Frame 1 paint, got ${hb.backTranslatedBeforePaint}/25 in ${hb.backHydrateMs}ms`,
  );
  assert.equal(hb.maxVerticalShiftPx, 0, `Back navigation must have 0px vertical bounce/shift between Frame 1 and +220ms, got ${hb.maxVerticalShiftPx}px`);
  assert.equal(hb.extraRpcOnBack, 0, "Cached Back navigation must trigger 0 extra RPCs");
  assert.equal(hb.recycledBeforePaint, true, "Virtualized recycled DOM node swapped to another cached tweet must hydrate before paint");
  assert.ok(hb.genericDomNodes > 240, `Generic fixture should exceed 240 DOM nodes, got ${hb.genericDomNodes}`);
  assert.equal(hb.genericTranslatedBeforePaint, 20, `Large generic site (${hb.genericDomNodes} nodes, no selectors) Back remount must hydrate all 20 cached paragraphs before paint`);
  console.log(
    `  [OK] 17. Heavy X.com Back-navigation gate (${hb.totalDomNodes} DOM nodes, 25 tweets): 25/25 hydrated pre-paint in ${hb.backHydrateMs}ms, 0px vertical shift, 0 RPCs, recycled-node=OK, generic(${hb.genericDomNodes} nodes)=20/20`,
  );

  console.log("\nALL 17 REAL-BROWSER CHROMIUM E2E LAYOUT, STRESS, MODERN ENGINE, PICKER & ZERO-FLICKER TESTS PASSED!");
} finally {
  try { ws?.close(); } catch {}
  try { chromeProc.kill(); } catch {}
  server.close();
  await new Promise((r) => setTimeout(r, 400));
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
