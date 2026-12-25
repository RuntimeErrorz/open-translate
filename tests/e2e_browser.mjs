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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(__dirname, "..");

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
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
  const safePath = path.resolve(WORKSPACE, "." + urlPath);
  if (!safePath.startsWith(WORKSPACE) || !fs.existsSync(safePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(safePath);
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
    `--load-extension=${WORKSPACE}`,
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
  if (swTargets.some((t) => t.url.includes("service-worker.js"))) {
    console.log("  [OK] 0. Unpacked extension service worker loaded cleanly");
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

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    await sleep(350);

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
    await sleep(550);
    const arch7AfterSpaReuse = document.getElementById('arch7-spa').textContent;

    // Switch to Dual Mode to verify Archetype 5 (flex-row vs flex-col) & Archetype 9 (clamp unlock)
    translator.setMode('dual');
    await sleep(200);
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
    await sleep(150);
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
        const { PageTranslator } = await import('/content/translator.js');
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
        const { PageTranslator } = await import('/content/translator.js');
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
        await new Promise((r) => setTimeout(r, 250));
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

  console.log("\nALL 11 REAL-BROWSER CHROMIUM E2E LAYOUT, STRESS & MODERN ENGINE TESTS PASSED!");
} finally {
  try { ws?.close(); } catch {}
  try { chromeProc.kill(); } catch {}
  server.close();
  await new Promise((r) => setTimeout(r, 400));
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
