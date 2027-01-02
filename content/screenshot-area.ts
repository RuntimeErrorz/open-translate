/**
 * Screenshot Area Translation (圈选翻译 — aligned with Immersive Translate's captureVisibleTab flow):
 * - Triggered by holding configured key (default 'z') + dragging mouse, OR shortcut (Alt+X), OR Floating Ball
 * - Draws selection path/box (rgba(234, 76, 137, 0.96)) on full-viewport overlay
 * - Captures viewport via SW `captureVisibleTab` (JPEG 92%), crops with exact HiDPI scaling
 * - Sends cropped image to Vision/OCR engine (`scene: "screenshotArea"`) and renders copyable result card
 */

import type { OpenTranslateConfig } from "../shared/types.ts";
import {
  createShadowHost,
  getDeepActiveElement,
  isEditableElement,
  isExtensionEnabledOnPage,
  positionFloatingBox,
} from "./ui-utils.ts";
import type { AnchorRectInput } from "./ui-utils.ts";

export type ScreenshotRpcFn = <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
export type ScreenshotConfigGetter = () => Partial<OpenTranslateConfig> | null | undefined;

export interface ScreenshotBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ScreenshotViewport {
  vw: number;
  vh: number;
}

export interface StartSelectionOptions {
  startX?: number | null;
  startY?: number | null;
  immediateDrag?: boolean;
}

interface OcrBox {
  original?: string;
  translated?: string;
}

export class ScreenshotAreaTranslator {
  rpcCall: ScreenshotRpcFn;
  getConfig: ScreenshotConfigGetter;
  activeOverlay: HTMLCanvasElement | null;
  _cleanupOverlay: (() => void) | null;
  holdKeyDown: boolean;
  resultHost: HTMLDivElement | null;
  _resultAbort: AbortController | null;
  _copyResetTimer: ReturnType<typeof setTimeout> | undefined;
  _holdAbort: AbortController | null;
  _destroyed: boolean;
  reqGen: number;

  constructor(rpcCall: ScreenshotRpcFn, getConfig: ScreenshotConfigGetter) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.activeOverlay = null;
    this._cleanupOverlay = null;
    this.holdKeyDown = false;
    this.resultHost = null;
    this._resultAbort = null;
    this._copyResetTimer = undefined;
    this._holdAbort = null;
    this._destroyed = false;
    this.reqGen = 0;
  }

  _matchesHoldKey(ev: KeyboardEvent, holdKey: string): boolean {
    const k = String(holdKey || "z").trim().toLowerCase();
    if (!k) return false;
    const evKey = typeof ev?.key === "string" ? ev.key.toLowerCase() : "";
    const evCode = typeof ev?.code === "string" ? ev.code.toLowerCase() : "";
    if (k.length === 1 && /^[a-z]$/.test(k)) {
      return evCode === `key${k}` || evKey === k;
    }
    if (k.length === 1 && /^[0-9]$/.test(k)) {
      return evCode === `digit${k}` || evKey === k;
    }
    return evKey === k || evCode === k;
  }

  bindHoldKey(signal: AbortSignal | null = null): void {
    if (window !== window.top) return;
    if (this._holdAbort) {
      this._holdAbort.abort();
      this._holdAbort = null;
    }
    this._destroyed = false;
    this._holdAbort = new AbortController();
    if (signal) {
      if (signal.aborted) {
        this._holdAbort.abort();
        this._holdAbort = null;
        return;
      }
      signal.addEventListener("abort", () => {
        this._holdAbort?.abort();
        this._holdAbort = null;
      }, { once: true });
    }
    const listenerOpts: AddEventListenerOptions = { signal: this._holdAbort.signal };

    document.addEventListener("keydown", (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      const cfg = this.getConfig?.();
      if (!isExtensionEnabledOnPage(cfg) || !cfg?.enableScreenshotArea) return;
      if (isEditableElement(getDeepActiveElement())) return;
      const holdKey = String(cfg.screenshotHoldKey || "z").toLowerCase();
      if (this._matchesHoldKey(ev, holdKey) && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.shiftKey) {
        this.holdKeyDown = true;
      }
    }, listenerOpts);

    document.addEventListener("keyup", (ev: KeyboardEvent) => {
      const holdKey = String(this.getConfig?.()?.screenshotHoldKey || "z").toLowerCase();
      if (this._matchesHoldKey(ev, holdKey)) {
        this.holdKeyDown = false;
      }
    }, listenerOpts);

    window.addEventListener("blur", () => {
      this.holdKeyDown = false;
    }, listenerOpts);

    document.addEventListener("mousedown", (ev: MouseEvent) => {
      if (!this.holdKeyDown || ev.button !== 0 || this.activeOverlay) return;
      const cfg = this.getConfig?.();
      if (!isExtensionEnabledOnPage(cfg) || !cfg?.enableScreenshotArea) {
        this.holdKeyDown = false;
        return;
      }
      ev.preventDefault();
      this.startSelection({ startX: ev.clientX, startY: ev.clientY, immediateDrag: true });
    }, listenerOpts);
  }

  _closeResultCard(): void {
    this.reqGen += 1;
    clearTimeout(this._copyResetTimer);
    this._copyResetTimer = undefined;
    if (this._resultAbort) {
      this._resultAbort.abort();
      this._resultAbort = null;
    }
    if (this.resultHost) {
      this.resultHost.remove();
      this.resultHost = null;
    }
  }

  hideAll(): void {
    this.reqGen += 1;
    this.holdKeyDown = false;
    if (this._cleanupOverlay) {
      this._cleanupOverlay();
    } else if (this.activeOverlay) {
      this.activeOverlay.remove();
      this.activeOverlay = null;
    }
    this._closeResultCard();
  }

  destroy(): void {
    this._destroyed = true;
    this.hideAll();
    if (this._holdAbort) {
      this._holdAbort.abort();
      this._holdAbort = null;
    }
  }

  startSelection({ startX = null, startY = null, immediateDrag = false }: StartSelectionOptions = {}): void {
    if (window !== window.top || this.activeOverlay || this._destroyed) return;
    if (!isExtensionEnabledOnPage(this.getConfig?.())) return;
    this.holdKeyDown = false;

    const canvas = document.createElement("canvas");
    const initVw = document.documentElement?.clientWidth || window.innerWidth;
    const initVh = document.documentElement?.clientHeight || window.innerHeight;
    canvas.width = initVw;
    canvas.height = initVh;
    canvas.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;cursor:crosshair;background:rgba(15,23,42,0.16);";
    document.documentElement.appendChild(canvas);
    this.activeOverlay = canvas;

    const ctx = canvas.getContext("2d");
    let dragging = immediateDrag;
    let x0 = startX ?? 0;
    let y0 = startY ?? 0;
    let x1 = x0;
    let y1 = y0;

    const draw = (): void => {
      if (!ctx) return;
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

    const cleanup = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("keydown", onEsc, true);
      window.removeEventListener("blur", cleanup);
      window.removeEventListener("contextmenu", onCancel);
      canvas.remove();
      this.activeOverlay = null;
      if (this._cleanupOverlay === cleanup) this._cleanupOverlay = null;
    };
    this._cleanupOverlay = cleanup;

    const onEsc = (ev: KeyboardEvent): void => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
      }
    };

    const onCancel = (ev: MouseEvent): void => {
      ev.preventDefault();
      cleanup();
    };

    const onDown = (ev: MouseEvent): void => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      dragging = true;
      x0 = x1 = ev.clientX;
      y0 = y1 = ev.clientY;
      draw();
    };

    const onMove = (ev: MouseEvent): void => {
      if (!dragging) return;
      x1 = ev.clientX;
      y1 = ev.clientY;
      draw();
    };

    const onUp = async (): Promise<void> => {
      if (!dragging) return;
      const vv = window.visualViewport;
      const vw = vv && vv.scale > 1.01 ? vv.width : document.documentElement?.clientWidth || window.innerWidth;
      const vh = vv && vv.scale > 1.01 ? vv.height : document.documentElement?.clientHeight || window.innerHeight;
      const offX = vv && vv.scale > 1.01 ? vv.offsetLeft : 0;
      const offY = vv && vv.scale > 1.01 ? vv.offsetTop : 0;
      const viewport: ScreenshotViewport = { vw, vh };
      const cx0 = Math.max(0, Math.min(viewport.vw, x0 - offX));
      const cx1 = Math.max(0, Math.min(viewport.vw, x1 - offX));
      const cy0 = Math.max(0, Math.min(viewport.vh, y0 - offY));
      const cy1 = Math.max(0, Math.min(viewport.vh, y1 - offY));
      const bounds: ScreenshotBounds = {
        left: Math.min(cx0, cx1),
        top: Math.min(cy0, cy1),
        width: Math.abs(cx1 - cx0),
        height: Math.abs(cy1 - cy0),
      };
      cleanup();
      if (this._destroyed || bounds.width < 12 || bounds.height < 12) return;
      await this._captureAndTranslate(bounds, viewport);
    };

    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("keydown", onEsc, true);
    window.addEventListener("blur", cleanup);
    window.addEventListener("contextmenu", onCancel);
  }

  async _captureAndTranslate(bounds: ScreenshotBounds, viewport: ScreenshotViewport | null = null): Promise<void> {
    // Wait 2 frames so the translucent overlay is completely gone before captureVisibleTab
    // (and NEVER render the loading card before captureVisibleTab, or it would cover the screenshot!)
    this._closeResultCard();
    const myGen = ++this.reqGen;
    const anchorRect: AnchorRectInput = {
      left: bounds.left,
      right: bounds.left + bounds.width,
      top: bounds.top,
      bottom: bounds.top + bounds.height,
    };
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      if (myGen !== this.reqGen || this._destroyed) return;
      const fullDataUrl = await this.rpcCall<string>("captureVisibleTab");
      if (myGen !== this.reqGen || this._destroyed) return;
      this._showResultCard(anchorRect, "正在识别并翻译选中区域...");
      const croppedUrl = await cropScreenshotDataUrl(fullDataUrl, bounds, viewport);
      if (myGen !== this.reqGen || this._destroyed) return;
      const { boxes } = await this.rpcCall<{ boxes?: OcrBox[] }>("translateImage", {
        dataUrl: croppedUrl,
        scene: "screenshotArea",
      });
      if (myGen !== this.reqGen || this._destroyed) return;
      if (!boxes?.length) {
        this._showResultCard(anchorRect, "未在选区内识别到文字。");
        return;
      }
      const combined = boxes
        .map((b) => (b.original ? `${b.translated}\n(${b.original})` : b.translated))
        .filter(Boolean)
        .join("\n\n");
      this._showResultCard(anchorRect, combined);
    } catch (err) {
      if (myGen !== this.reqGen || this._destroyed) return;
      this._showResultCard(anchorRect, `圈选翻译失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }

  _showResultCard(anchorOrX: AnchorRectInput | number, textOrY?: string | number, maybeText?: string): void {
    const anchorRect: AnchorRectInput =
      anchorOrX && typeof anchorOrX === "object"
        ? anchorOrX
        : { left: Number(anchorOrX) || 12, top: Number(textOrY) || 12, right: Number(anchorOrX) || 12, bottom: Number(textOrY) || 12 };
    const text = anchorOrX && typeof anchorOrX === "object" ? String(textOrY ?? "") : String(maybeText ?? "");

    this._closeResultCard();
    const { host, shadow } = createShadowHost({ id: "bf-translate-area-root", pointerEvents: "none" });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .box {
          position: fixed;
          width: 360px;
          max-width: calc(100vw - 24px);
          background: #fff;
          color: #0f172a;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
          overflow: hidden;
          pointer-events: auto;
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
        @media (prefers-color-scheme: dark) {
          .box { background: #1e293b; color: #f8fafc; border-color: #334155; }
          .head { background: #3b1228; border-bottom-color: #6b1d45; color: #f9a8d4; }
          .body { color: #f8fafc; }
          button { background: #0f172a; color: #e2e8f0; border-color: #475569; }
          button:hover { border-color: #f472b6; color: #f472b6; }
        }
      </style>
      <div class="box" id="boxEl">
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
    const bodyEl = shadow.getElementById("bodyEl");
    if (bodyEl) bodyEl.textContent = text;
    shadow.getElementById("closeBtn")?.addEventListener("click", () => this._closeResultCard());
    const copyBtn = shadow.getElementById("copyBtn") as HTMLButtonElement;
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = "已复制";
        clearTimeout(this._copyResetTimer);
        this._copyResetTimer = setTimeout(() => {
          this._copyResetTimer = undefined;
          copyBtn.textContent = "复制结果";
        }, 1500);
      } catch {
        copyBtn.textContent = "复制失败";
      }
    });
    document.documentElement.appendChild(host);
    this.resultHost = host;
    const boxEl = shadow.getElementById("boxEl");
    positionFloatingBox(boxEl, anchorRect, {
      margin: 12,
      gap: 10,
      prefer: "below",
      align: "left",
      fallbackWidth: 360,
      fallbackHeight: 200,
    });
    this._resultAbort = new AbortController();
    document.addEventListener(
      "keydown",
      (ev: KeyboardEvent) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this._closeResultCard();
        }
      },
      { capture: true, signal: this._resultAbort.signal },
    );
  }
}

export function cropScreenshotDataUrl(
  dataUrl: string,
  bounds: ScreenshotBounds,
  viewport: ScreenshotViewport | null = null,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const vw = Number(viewport?.vw) || document.documentElement?.clientWidth || window.innerWidth;
    const vh = Number(viewport?.vh) || document.documentElement?.clientHeight || window.innerHeight;
    if (!vw || !vh) {
      reject(new Error("无效的视口尺寸"));
      return;
    }
    const img = new Image();
    img.onload = () => {
      let c: HTMLCanvasElement | null = null;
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
        const ctx = c.getContext("2d");
        if (!ctx) {
          reject(new Error("无法创建画布上下文"));
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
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
