/**
 * Shadow DOM Isolated Floating UI:
 * - Left- or right-edge docked subtle pill (vertically draggable, remembers position)
 * - Compact hover actions: Dual/Only mode, Main/All area, Blur Mask, Full-Page-Now, Area OCR, SidePanel, Hide
 * - Clean toast notifications
 */

import { t } from "../shared/i18n.ts";
import type { TranslationArea, TranslationMode } from "../shared/types.ts";
import { createShadowHost, escapeAttr } from "./ui-utils.ts";

const POS_STORAGE_KEY = "bf_float_ball_top_pct";

export interface UiOverlayCallbacks {
  onToggleTranslate?: () => void;
  onToggleMode?: () => void;
  onToggleArea?: () => void;
  onToggleMask?: () => void;
  onImmediateEnd?: () => void;
  onScreenshotArea?: () => void;
  onOpenSidePanel?: () => void;
  onHideOnSite?: () => void | Promise<void>;
}

export interface UiOverlayState {
  active: boolean;
  mode: TranslationMode | string;
  area?: TranslationArea | string;
  mask: boolean;
}

export class UiOverlay {
  callbacks: UiOverlayCallbacks;
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  ballWrap: HTMLElement | null;
  ballBtn: HTMLButtonElement | null;
  glyphEl: HTMLElement | null;
  modeBtn: HTMLButtonElement | null;
  areaBtn: HTMLButtonElement | null;
  maskBtn: HTMLButtonElement | null;
  toastEl: HTMLElement | null;
  toastTimer: ReturnType<typeof setTimeout> | undefined;
  suppressTimer: ReturnType<typeof setTimeout> | undefined;

  constructor({
    onToggleTranslate,
    onToggleMode,
    onToggleArea,
    onToggleMask,
    onImmediateEnd,
    onScreenshotArea,
    onOpenSidePanel,
    onHideOnSite,
  }: UiOverlayCallbacks) {
    this.callbacks = {
      onToggleTranslate,
      onToggleMode,
      onToggleArea,
      onToggleMask,
      onImmediateEnd,
      onScreenshotArea,
      onOpenSidePanel,
      onHideOnSite,
    };
    this.host = null;
    this.shadow = null;
    this.ballWrap = null;
    this.ballBtn = null;
    this.glyphEl = null;
    this.modeBtn = null;
    this.areaBtn = null;
    this.maskBtn = null;
    this.toastEl = null;
    this.toastTimer = undefined;
    this.suppressTimer = undefined;
  }

  _shouldOpenDown(pct: number): boolean {
    const vh = window.innerHeight || 768;
    return (pct / 100) * vh < 230;
  }

  mount(showBall = true, transparencyPct: number | string = 30, position = "right"): void {
    if (this.host || window !== window.top) return;
    const parsedT = Number(transparencyPct);
    const pctVal = Number.isFinite(parsedT) ? parsedT : 30;
    const idleOpacity = Math.max(0.2, Math.min(1, 1 - pctVal / 100));

    const savedTop = 68;
    let userDragged = false;
    // Cross-origin synced position from chrome.storage.local (never touches host-page localStorage)
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.get(POS_STORAGE_KEY).then((data) => {
        if (userDragged) return;
        const synced = Number(data?.[POS_STORAGE_KEY]);
        if (Number.isFinite(synced) && synced >= 10 && synced <= 90 && this.ballWrap) {
          this.ballWrap.style.top = `clamp(24px, ${synced}%, calc(100vh - 24px))`;
          this.ballWrap.classList.toggle("open-down", this._shouldOpenDown(synced));
        }
      }).catch(() => {});
    }

    const { host, shadow } = createShadowHost({ id: "bilingual-flow-shadow-host" });
    this.host = host;
    this.shadow = shadow;

    this.shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .dock {
          position: fixed;
          right: 0;
          top: clamp(24px, ${savedTop}%, calc(100vh - 24px));
          transform: translateY(-50%);
          display: ${showBall ? "flex" : "none"};
          flex-direction: column;
          align-items: flex-end;
          pointer-events: auto;
          user-select: none;
        }
        .dock.left {
          right: auto;
          left: 0;
          align-items: flex-start;
        }
        .pill {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 36px;
          padding-left: 4px;
          border: 1px solid rgba(15, 23, 42, 0.1);
          border-right: none;
          border-radius: 18px 0 0 18px;
          background: rgba(255, 255, 255, 0.92);
          color: #334155;
          box-shadow: -2px 2px 10px rgba(15, 23, 42, 0.12);
          cursor: pointer;
          opacity: var(--bf-ball-idle-opacity, ${idleOpacity});
          transform: translateX(4px);
          transition: opacity 0.18s ease, transform 0.18s ease, width 0.18s ease;
          position: relative;
        }
        .dock.left .pill {
          padding-left: 0;
          padding-right: 4px;
          border-right: 1px solid rgba(15, 23, 42, 0.1);
          border-left: none;
          border-radius: 0 18px 18px 0;
          box-shadow: 2px 2px 10px rgba(15, 23, 42, 0.12);
          transform: translateX(-4px);
        }
        .dock:hover .pill,
        .dock:focus-within .pill {
          opacity: 1;
          width: 40px;
          transform: translateX(0);
        }
        .pill.active {
          background: rgba(237, 243, 252, 0.96);
          color: #3a66c4;
          border-color: rgba(58, 102, 196, 0.3);
        }
        .glyph {
          font-size: 13px;
          font-weight: 700;
          line-height: 1;
        }
        .pill.loading .glyph { display: none; }
        .pill-spinner {
          display: none;
          width: 14px;
          height: 14px;
          border: 2px solid rgba(58, 102, 196, 0.22);
          border-top-color: #3a66c4;
          border-radius: 50%;
          animation: spin 0.7s linear infinite;
        }
        .pill.loading .pill-spinner { display: block; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .mini-actions {
          position: absolute;
          bottom: 100%;
          right: 0;
          display: none;
          flex-direction: column;
          align-items: flex-end;
          gap: 5px;
          padding-right: 4px;
          padding-bottom: 6px;
        }
        .dock.open-down .mini-actions {
          bottom: auto;
          top: 100%;
          padding-bottom: 0;
          padding-top: 6px;
        }
        .dock.left .mini-actions {
          right: auto;
          left: 0;
          align-items: flex-start;
          padding-right: 0;
          padding-left: 4px;
        }
        .dock:hover .mini-actions,
        .dock:focus-within .mini-actions { display: flex; }
        .mini-btn {
          height: 25px;
          padding: 0 9px;
          border-radius: 13px;
          border: 1px solid rgba(148, 163, 184, 0.35);
          background: rgba(255, 255, 255, 0.96);
          color: #334155;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
          white-space: nowrap;
        }
        .mini-btn:hover,
        .mini-btn.on {
          background: #edf3fc;
          color: #3a66c4;
          border-color: rgba(58, 102, 196, 0.36);
        }
        .toast {
          position: fixed;
          top: 5%;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(15, 23, 42, 0.88);
          color: #fff;
          padding: 9px 15px;
          border-radius: 10px;
          font-size: 13px;
          display: none;
          pointer-events: none;
          max-width: 360px;
        }
        @media (prefers-color-scheme: dark) {
          .pill {
            background: rgba(30, 41, 59, 0.92);
            color: #e2e8f0;
            border-color: rgba(148, 163, 184, 0.25);
          }
          .pill.active {
            background: rgba(37, 88, 212, 0.28);
            color: #93c5fd;
            border-color: rgba(147, 197, 253, 0.4);
          }
          .mini-btn {
            background: rgba(30, 41, 59, 0.96);
            color: #e2e8f0;
            border-color: rgba(148, 163, 184, 0.3);
          }
          .mini-btn:hover,
          .mini-btn.on {
            background: rgba(37, 88, 212, 0.32);
            color: #93c5fd;
            border-color: rgba(147, 197, 253, 0.45);
          }
        }
        @media print {
          .dock,
          .toast {
            display: none !important;
          }
        }
      </style>
      <div class="dock ${position === "left" ? "left" : ""} ${this._shouldOpenDown(savedTop) ? "open-down" : ""}" id="ballWrap">
        <div class="mini-actions">
          <button class="mini-btn" id="modeBtn" title="${escapeAttr(t("overlay.modeDual"))} (Alt+T)">双语</button>
          <button class="mini-btn" id="areaBtn" title="切换全网页 / 仅正文 (Alt+W)">全页</button>
          <button class="mini-btn" id="maskBtn" title="${escapeAttr(t("overlay.toggleMask"))} (Alt+M)">遮罩</button>
          <button class="mini-btn" id="immediateEndBtn" title="${escapeAttr(t("overlay.immediateEnd"))} (Alt+Shift+Q)">全速</button>
          <button class="mini-btn" id="areaShotBtn" title="${escapeAttr(t("overlay.areaTranslate"))} (Alt+X)">圈选</button>
          <button class="mini-btn" id="panelBtn" title="${escapeAttr(t("overlay.openSidePanel"))} (Alt+E)">侧栏</button>
          <button class="mini-btn" id="hideSiteBtn" title="${escapeAttr(t("common.hide"))}">隐藏</button>
        </div>
        <button class="pill" id="ballBtn" title="${escapeAttr(t("overlay.translatePage"))} (Alt+Q)">
          <span class="glyph" id="glyph">译</span>
          <span class="pill-spinner"></span>
        </button>
      </div>
      <div class="toast" id="toast"></div>
    `;

    const ballWrap = this.shadow.getElementById("ballWrap") as HTMLElement;
    const ballBtn = this.shadow.getElementById("ballBtn") as HTMLButtonElement;
    const glyphEl = this.shadow.getElementById("glyph") as HTMLElement;
    const modeBtn = this.shadow.getElementById("modeBtn") as HTMLButtonElement;
    const areaBtn = this.shadow.getElementById("areaBtn") as HTMLButtonElement;
    const maskBtn = this.shadow.getElementById("maskBtn") as HTMLButtonElement;
    const toastEl = this.shadow.getElementById("toast") as HTMLElement;

    this.ballWrap = ballWrap;
    this.ballBtn = ballBtn;
    this.glyphEl = glyphEl;
    this.modeBtn = modeBtn;
    this.areaBtn = areaBtn;
    this.maskBtn = maskBtn;
    this.toastEl = toastEl;

    let dragging = false;
    let moved = false;
    let suppressNextClick = false;
    let startY = 0;

    const persistTopPct = (pct: number): void => {
      const rounded = Math.round(pct);
      try { chrome?.storage?.local?.set?.({ [POS_STORAGE_KEY]: rounded })?.catch?.(() => {}); } catch {}
    };

    ballBtn.addEventListener("pointerdown", (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      dragging = true;
      moved = false;
      suppressNextClick = false;
      startY = ev.clientY;
      try { ballBtn.setPointerCapture(ev.pointerId); } catch {}
    });

    let lastTopPct = savedTop;

    ballBtn.addEventListener("pointermove", (ev: PointerEvent) => {
      if (!dragging || !window.innerHeight) return;
      if (Math.abs(ev.clientY - startY) > 4) moved = true;
      if (!moved) return;
      userDragged = true;
      const pct = Math.max(10, Math.min(90, (ev.clientY / window.innerHeight) * 100));
      lastTopPct = pct;
      ballWrap.style.top = `clamp(24px, ${pct}%, calc(100vh - 24px))`;
      ballWrap.classList.toggle("open-down", this._shouldOpenDown(pct));
    });

    const endDrag = (ev: PointerEvent): void => {
      if (!dragging) return;
      dragging = false;
      try { ballBtn.releasePointerCapture(ev.pointerId); } catch {}
      if (moved) {
        moved = false;
        if (ev.type === "pointerup") {
          suppressNextClick = true;
          clearTimeout(this.suppressTimer);
          this.suppressTimer = setTimeout(() => { suppressNextClick = false; }, 120);
        }
        if (Number.isFinite(lastTopPct)) persistTopPct(lastTopPct);
      }
    };
    ballBtn.addEventListener("pointerup", endDrag);
    ballBtn.addEventListener("pointercancel", endDrag);
    ballBtn.addEventListener("lostpointercapture", () => { dragging = false; });

    ballBtn.addEventListener("click", () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      this.callbacks.onToggleTranslate?.();
    });
    modeBtn.addEventListener("click", () => this.callbacks.onToggleMode?.());
    areaBtn.addEventListener("click", () => this.callbacks.onToggleArea?.());
    maskBtn.addEventListener("click", () => this.callbacks.onToggleMask?.());
    this.shadow.getElementById("immediateEndBtn")?.addEventListener("click", () => this.callbacks.onImmediateEnd?.());
    this.shadow.getElementById("areaShotBtn")?.addEventListener("click", () => this.callbacks.onScreenshotArea?.());
    this.shadow.getElementById("panelBtn")?.addEventListener("click", () => this.callbacks.onOpenSidePanel?.());
    this.shadow.getElementById("hideSiteBtn")?.addEventListener("click", () => this.callbacks.onHideOnSite?.());

    document.documentElement.appendChild(this.host);
  }

  setBallVisibility(show: boolean, transparencyPct?: number | string, position?: string): void {
    if (this.ballWrap) {
      this.ballWrap.style.display = show ? "flex" : "none";
      if (position) this.ballWrap.classList.toggle("left", position === "left");
    }
    if (this.ballBtn && transparencyPct !== undefined) {
      const parsedT = Number(transparencyPct);
      const pctVal = Number.isFinite(parsedT) ? parsedT : 30;
      const idleOpacity = Math.max(0.2, Math.min(1, 1 - pctVal / 100));
      this.ballBtn.style.setProperty("--bf-ball-idle-opacity", String(idleOpacity));
    }
  }

  setLoading(isLoading: boolean): void {
    if (this.ballBtn) this.ballBtn.classList.toggle("loading", Boolean(isLoading));
  }

  setState({ active, mode, area, mask }: UiOverlayState): void {
    if (this.ballBtn) this.ballBtn.classList.toggle("active", Boolean(active));
    if (this.glyphEl) this.glyphEl.textContent = active ? "原" : "译";
    if (this.modeBtn) this.modeBtn.textContent = mode === "translation" ? "仅译文" : "双语";
    if (this.areaBtn && area) this.areaBtn.textContent = area === "main" ? "仅正文" : "全页";
    if (this.maskBtn) this.maskBtn.classList.toggle("on", Boolean(mask));
  }

  showToast(message: string, durationMs = 2600): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.style.display = "block";
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.style.display = "none";
    }, durationMs);
  }

  destroy(): void {
    clearTimeout(this.toastTimer);
    this.toastTimer = undefined;
    clearTimeout(this.suppressTimer);
    this.suppressTimer = undefined;
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.shadow = null;
    this.ballWrap = null;
    this.ballBtn = null;
    this.glyphEl = null;
    this.modeBtn = null;
    this.areaBtn = null;
    this.maskBtn = null;
    this.toastEl = null;
  }
}
