/**
 * Screenshot Area Translation (圈选翻译 — aligned with Immersive Translate's captureVisibleTab flow):
 * - Triggered by holding configured key (default 'z') + dragging mouse, OR shortcut (Alt+X), OR Floating Ball
 * - Draws selection path/box (rgba(234, 76, 137, 0.96)) on full-viewport overlay
 * - Captures viewport via SW `captureVisibleTab` (JPEG 92%), crops with exact HiDPI scaling
 * - Sends cropped image to Vision/OCR engine (`scene: "screenshotArea"`) and renders copyable result card
 */

export class ScreenshotAreaTranslator {
  constructor(rpcCall, getConfig) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.activeOverlay = null;
    this.holdKeyDown = false;
    this.resultHost = null;
    this.reqGen = 0;
  }

  bindHoldKey(signal = null) {
    if (window !== window.top) return;
    const listenerOpts = signal ? { signal } : undefined;

    document.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229 || typeof ev?.key !== "string") return;
      const cfg = this.getConfig();
      if (!cfg?.enableScreenshotArea) return;
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const holdKey = String(cfg.screenshotHoldKey || "z").toLowerCase();
      if (ev.key.toLowerCase() === holdKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
        this.holdKeyDown = true;
      }
    }, listenerOpts);

    document.addEventListener("keyup", (ev) => {
      if (typeof ev?.key !== "string") return;
      const holdKey = String(this.getConfig()?.screenshotHoldKey || "z").toLowerCase();
      if (ev.key.toLowerCase() === holdKey) {
        this.holdKeyDown = false;
      }
    }, listenerOpts);

    window.addEventListener("blur", () => {
      this.holdKeyDown = false;
    }, listenerOpts);

    document.addEventListener("mousedown", (ev) => {
      if (!this.holdKeyDown || ev.button !== 0 || this.activeOverlay) return;
      ev.preventDefault();
      this.startSelection({ startX: ev.clientX, startY: ev.clientY, immediateDrag: true });
    }, listenerOpts);
  }

  destroy() {
    this.reqGen += 1;
    this.holdKeyDown = false;
    if (this.activeOverlay) {
      this.activeOverlay.remove();
      this.activeOverlay = null;
    }
    if (this.resultHost) {
      this.resultHost.remove();
      this.resultHost = null;
    }
  }

  startSelection({ startX = null, startY = null, immediateDrag = false } = {}) {
    if (window !== window.top || this.activeOverlay) return;

    const canvas = document.createElement("canvas");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.cssText =
      "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;cursor:crosshair;background:rgba(15,23,42,0.16);";
    document.documentElement.appendChild(canvas);
    this.activeOverlay = canvas;

    const ctx = canvas.getContext("2d");
    let dragging = immediateDrag;
    let x0 = startX ?? 0;
    let y0 = startY ?? 0;
    let x1 = x0;
    let y1 = y0;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!dragging) return;
      const left = Math.min(x0, x1);
      const top = Math.min(y0, y1);
      const w = Math.abs(x1 - x0);
      const h = Math.abs(y1 - y0);
      ctx.fillStyle = "rgba(234, 76, 137, 0.08)";
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = "rgba(234, 76, 137, 0.96)";
      ctx.lineWidth = 2;
      ctx.strokeRect(left, top, w, h);
    };

    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("keydown", onEsc);
      window.removeEventListener("blur", cleanup);
      window.removeEventListener("contextmenu", onCancel);
      canvas.remove();
      this.activeOverlay = null;
    };

    const onEsc = (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
      }
    };

    const onCancel = (ev) => {
      ev.preventDefault();
      cleanup();
    };

    const onDown = (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      dragging = true;
      x0 = x1 = ev.clientX;
      y0 = y1 = ev.clientY;
      draw();
    };

    const onMove = (ev) => {
      if (!dragging) return;
      x1 = ev.clientX;
      y1 = ev.clientY;
      draw();
    };

    const onUp = async () => {
      if (!dragging) return;
      const cx0 = Math.max(0, Math.min(window.innerWidth, x0));
      const cx1 = Math.max(0, Math.min(window.innerWidth, x1));
      const cy0 = Math.max(0, Math.min(window.innerHeight, y0));
      const cy1 = Math.max(0, Math.min(window.innerHeight, y1));
      const bounds = {
        left: Math.min(cx0, cx1),
        top: Math.min(cy0, cy1),
        width: Math.abs(cx1 - cx0),
        height: Math.abs(cy1 - cy0),
      };
      cleanup();
      if (bounds.width < 12 || bounds.height < 12) return;
      await this._captureAndTranslate(bounds);
    };

    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("keydown", onEsc);
    window.addEventListener("blur", cleanup);
    window.addEventListener("contextmenu", onCancel);
  }

  async _captureAndTranslate(bounds) {
    const myGen = ++this.reqGen;
    try {
      // Wait 2 frames so the translucent overlay is completely gone before captureVisibleTab
      // (and NEVER render the loading card before captureVisibleTab, or it would cover the screenshot!)
      if (this.resultHost) {
        this.resultHost.remove();
        this.resultHost = null;
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (myGen !== this.reqGen) return;
      const fullDataUrl = await this.rpcCall("captureVisibleTab");
      if (myGen !== this.reqGen) return;
      this._showResultCard(bounds.left, bounds.top + bounds.height + 10, "正在识别并翻译选中区域...");
      const croppedUrl = await cropScreenshotDataUrl(fullDataUrl, bounds);
      const { boxes } = await this.rpcCall("translateImage", {
        dataUrl: croppedUrl,
        scene: "screenshotArea",
      });
      if (myGen !== this.reqGen) return;
      if (!boxes?.length) {
        this._showResultCard(bounds.left, bounds.top + bounds.height + 10, "未在选区内识别到文字。");
        return;
      }
      const combined = boxes
        .map((b) => (b.original ? `${b.translated}\n(${b.original})` : b.translated))
        .filter(Boolean)
        .join("\n\n");
      this._showResultCard(bounds.left, bounds.top + bounds.height + 10, combined);
    } catch (err) {
      if (myGen !== this.reqGen) return;
      this._showResultCard(bounds.left, bounds.top + bounds.height + 10, `圈选翻译失败：${err.message}`);
    }
  }

  _showResultCard(x, y, text) {
    if (this.resultHost) this.resultHost.remove();
    const host = document.createElement("div");
    host.id = "bf-translate-area-root";
    host.setAttribute("translate", "no");
    host.style.cssText = "all: initial; position: fixed; z-index: 2147483647;";
    const shadow = host.attachShadow({ mode: "open" });
    const left = Math.max(12, Math.min(window.innerWidth - 380, x));
    const top = Math.max(12, Math.min(window.innerHeight - 240, y));

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .box {
          position: fixed;
          left: ${left}px;
          top: ${top}px;
          width: 360px;
          max-width: calc(100vw - 24px);
          background: #fff;
          color: #0f172a;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
          overflow: hidden;
        }
        .head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 8px 12px;
          background: #fdf2f8;
          border-bottom: 1px solid #fbcfe8;
          font-size: 12px;
          font-weight: 700;
          color: #be185d;
        }
        .body {
          padding: 12px;
          font-size: 13.5px;
          line-height: 1.6;
          max-height: 280px;
          overflow-y: auto;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .foot { display: flex; justify-content: flex-end; gap: 6px; padding: 0 12px 10px; }
        button {
          border: 1px solid #cbd5e1;
          background: #fff;
          color: #334155;
          border-radius: 6px;
          padding: 3px 9px;
          font-size: 12px;
          cursor: pointer;
        }
        button:hover { border-color: #db2777; color: #db2777; }
      </style>
      <div class="box">
        <div class="head">
          <span>圈选翻译结果</span>
          <button id="closeBtn" style="border:none;background:transparent;font-size:15px;padding:0 4px;">×</button>
        </div>
        <div class="body" id="bodyEl"></div>
        <div class="foot">
          <button id="copyBtn">复制结果</button>
        </div>
      </div>
    `;
    shadow.getElementById("bodyEl").textContent = text;
    shadow.getElementById("closeBtn").addEventListener("click", () => {
      host.remove();
      this.resultHost = null;
    });
    const copyBtn = shadow.getElementById("copyBtn");
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "已复制";
        setTimeout(() => {
          copyBtn.textContent = "复制结果";
        }, 1500);
      } catch {
        copyBtn.textContent = "复制失败";
      }
    });
    document.documentElement.appendChild(host);
    this.resultHost = host;
  }
}

export function cropScreenshotDataUrl(dataUrl, bounds) {
  return new Promise((resolve, reject) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!vw || !vh) {
      reject(new Error("无效的视口尺寸"));
      return;
    }
    const img = new Image();
    img.onload = () => {
      let c = null;
      try {
        const scaleX = img.naturalWidth / vw;
        const scaleY = img.naturalHeight / vh;
        const sx = Math.max(0, Math.round(bounds.left * scaleX));
        const sy = Math.max(0, Math.round(bounds.top * scaleY));
        const ex = Math.min(img.naturalWidth, Math.round((bounds.left + bounds.width) * scaleX));
        const ey = Math.min(img.naturalHeight, Math.round((bounds.top + bounds.height) * scaleY));
        const sw = ex - sx;
        const sh = ey - sy;
        if (sw <= 0 || sh <= 0) {
          reject(new Error("无效的圈选区域尺寸"));
          return;
        }
        c = document.createElement("canvas");
        c.width = sw;
        c.height = sh;
        c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(c.toDataURL("image/jpeg", 0.92));
      } catch (e) {
        reject(e);
      } finally {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
        img.onload = null;
        img.onerror = null;
        img.src = "";
      }
    };
    img.onerror = () => {
      img.onload = null;
      img.onerror = null;
      reject(new Error("截图解码失败"));
    };
    img.src = dataUrl;
  });
}
