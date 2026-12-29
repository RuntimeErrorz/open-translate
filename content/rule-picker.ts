/**
 * Zero-Code Visual Site Rule Inspector & Picker (lazy-loaded on demand via dynamic import).
 * Renders an isolated Shadow DOM HUD (`#bf-rule-picker-host`) with:
 * - Live hover highlight + diagnosis pill (`diagnoseElement`)
 * - Click-to-lock element inspector with editable CSS selector & live multi-match highlight
 * - Parent / child DOM scope traversal
 * - One-click declarative SiteRule actions persisted via SW `upsertCustomSiteRule` RPC
 * - Undo stack, rule JSON copy, and full `AbortController` cleanup on Escape / destroy()
 */

import { diagnoseElement, generateRuleSelector } from "./dom-walker.ts";
import type { DiagnoseElementConfig } from "./dom-inspector.ts";
import { t } from "../shared/i18n.ts";
import type { OpenTranslateConfig, SiteRule, TranslationArea } from "../shared/types.ts";
import { createShadowHost } from "./ui-utils.ts";

export const RULE_PICKER_HOST_ID = "bf-rule-picker-host";

export interface ElementDiagnosis {
  eligible: boolean;
  alreadyTranslated: boolean;
  status: string;
  reason: string;
  matchedSelector: string | null;
  siteRuleId: string;
  effectiveArea: string;
  suggestedSelector: string;
  matchCount: number;
  tagName: string;
  sampleText: string;
}

export interface RulePickerOptions {
  getConfig?: () => Partial<OpenTranslateConfig> | null | undefined;
  getSiteRule?: () => SiteRule | null | undefined;
  getEffectiveArea?: () => TranslationArea | string;
  rpcCall?: <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
  onRuleChanged?: () => Promise<void> | void;
  onToast?: (msg: string) => void;
}

interface UndoEntry {
  fields: string[];
  selector: string;
}

const SKIP_CHILD_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  eligible: { label: "可翻译", color: "#16a34a", bg: "rgba(22, 163, 74, 0.14)" },
  excluded_by_rule: { label: "规则排除", color: "#dc2626", bg: "rgba(220, 38, 38, 0.14)" },
  excluded_notranslate: { label: "notranslate", color: "#dc2626", bg: "rgba(220, 38, 38, 0.14)" },
  excluded_tag: { label: "排除标签", color: "#dc2626", bg: "rgba(220, 38, 38, 0.14)" },
  excluded_editable: { label: "可编辑区", color: "#dc2626", bg: "rgba(220, 38, 38, 0.14)" },
  stay_original: { label: "保持原文", color: "#d97706", bg: "rgba(217, 119, 6, 0.14)" },
  container: { label: "容器节点", color: "#2563eb", bg: "rgba(37, 99, 235, 0.14)" },
  outside_main_area: { label: "正文区外", color: "#9333ea", bg: "rgba(147, 51, 234, 0.14)" },
  already_target_lang: { label: "已是目标语言", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
  repetitive_widget: { label: "重复微件", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
  non_translatable_text: { label: "非正文文本", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
  invisible: { label: "不可见", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
  empty: { label: "空内容", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
  extension_ui: { label: "扩展界面", color: "#64748b", bg: "rgba(100, 116, 139, 0.14)" },
};

function statusStyle(status?: string): { label: string; color: string; bg: string } {
  return (status && STATUS_META[status]) || { label: status || "未知", color: "#475569", bg: "rgba(71, 85, 105, 0.14)" };
}

function queryMatchesSafely(
  selector: unknown,
  root: Document | ShadowRoot | Element = document,
): { valid: boolean; elements: Element[] } {
  const s = String(selector || "").trim();
  if (!s) return { valid: false, elements: [] };
  const queryRoot = root && typeof root.querySelectorAll === "function" ? root : document;
  try {
    return { valid: true, elements: Array.from(queryRoot.querySelectorAll(s)) };
  } catch {
    return { valid: false, elements: [] };
  }
}

export class RulePicker {
  getConfig: () => Partial<OpenTranslateConfig> | null | undefined;
  getSiteRule: () => SiteRule | null | undefined;
  getEffectiveArea: () => TranslationArea | string;
  rpcCall: <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
  onRuleChanged: () => Promise<void> | void;
  onToast: (msg: string) => void;
  active: boolean;
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  abortController: AbortController | null;
  hoveredEl: Element | null;
  lockedEl: Element | null;
  currentDiagnosis: ElementDiagnosis | null;
  undoStack: UndoEntry[];
  lastActionField: string;
  _repositionRaf: number | null;
  busy: boolean;

  constructor({
    getConfig = () => ({}),
    getSiteRule = () => null,
    getEffectiveArea = () => "all",
    rpcCall = async <T = unknown>() => ({}) as T,
    onRuleChanged = async () => {},
    onToast = () => {},
  }: RulePickerOptions = {}) {
    this.getConfig = getConfig;
    this.getSiteRule = getSiteRule;
    this.getEffectiveArea = getEffectiveArea;
    this.rpcCall = rpcCall;
    this.onRuleChanged = onRuleChanged;
    this.onToast = onToast;

    this.active = false;
    this.host = null;
    this.shadow = null;
    this.abortController = null;
    this.hoveredEl = null;
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this.undoStack = [];
    this.lastActionField = "additionalExcludeSelectors";
    this._repositionRaf = null;
    this.busy = false;
  }

  _getQueryRoot(el: Element | null = this.lockedEl): Document | ShadowRoot {
    const rn = el?.getRootNode?.();
    return rn && typeof (rn as ShadowRoot).querySelectorAll === "function" ? (rn as Document | ShadowRoot) : document;
  }

  start(): void {
    if (this.active) {
      this._unlockSelection();
      return;
    }
    this.active = true;
    this.abortController = new AbortController();
    this._mountUi();
    this._bindGlobalEvents();
    this._renderPanel();
  }

  stop(): void {
    this.destroy();
  }

  destroy(): void {
    this.active = false;
    if (this._repositionRaf) {
      cancelAnimationFrame(this._repositionRaf);
      this._repositionRaf = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.shadow = null;
    this.hoveredEl = null;
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this.undoStack = [];
    this.lastActionField = "additionalExcludeSelectors";
    this.busy = false;
  }

  _mountUi(): void {
    const { host, shadow } = createShadowHost({
      id: RULE_PICKER_HOST_ID,
      pointerEvents: "none",
      extraCss: "inset: 0;",
    });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .hover-box {
          position: fixed;
          display: none;
          pointer-events: none;
          border: 2px solid #2563eb;
          background: rgba(37, 99, 235, 0.10);
          border-radius: 4px;
          transition: all 60ms ease-out;
        }
        .match-layer {
          position: fixed;
          inset: 0;
          pointer-events: none;
        }
        .match-outline {
          position: fixed;
          border: 1.5px dashed #f59e0b;
          background: rgba(245, 158, 11, 0.08);
          border-radius: 3px;
          pointer-events: none;
        }
        .badge {
          position: fixed;
          display: none;
          pointer-events: none;
          max-width: 380px;
          padding: 5px 9px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.94);
          color: #f8fafc;
          font-size: 12px;
          line-height: 1.4;
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
          gap: 6px;
          align-items: center;
          flex-wrap: wrap;
        }
        .badge code {
          font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
          font-size: 11px;
          color: #93c5fd;
          word-break: break-all;
        }
        .pill {
          display: inline-flex;
          align-items: center;
          padding: 2px 7px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
        }
        .panel {
          position: fixed;
          right: 18px;
          bottom: 18px;
          width: 360px;
          max-width: calc(100vw - 24px);
          max-height: calc(100vh - 36px);
          overflow-y: auto;
          background: #ffffff;
          color: #0f172a;
          border: 1px solid #cbd5e1;
          border-radius: 14px;
          box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
          padding: 14px;
          pointer-events: auto;
          font-size: 12.5px;
          line-height: 1.45;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 10px;
        }
        .title {
          font-size: 13.5px;
          font-weight: 700;
          color: #0f172a;
        }
        .meta-tag {
          font-size: 11px;
          color: #475569;
          background: #f1f5f9;
          padding: 2px 7px;
          border-radius: 6px;
          font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
        }
        .icon-close {
          border: 1px solid #cbd5e1;
          background: transparent;
          color: #475569;
          border-radius: 7px;
          padding: 3px 8px;
          font-size: 11.5px;
          cursor: pointer;
        }
        .icon-close:hover { background: #f1f5f9; color: #0f172a; }
        .hint {
          padding: 10px;
          border-radius: 9px;
          background: #f8fafc;
          border: 1px dashed #cbd5e1;
          color: #475569;
          font-size: 12px;
        }
        .diag-card {
          padding: 10px;
          border-radius: 10px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 10px;
        }
        .diag-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 5px;
        }
        .diag-reason {
          font-size: 12px;
          color: #1e293b;
          margin-top: 4px;
        }
        .diag-matched {
          margin-top: 5px;
          font-size: 11px;
          color: #64748b;
          font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
          word-break: break-all;
        }
        .diag-sample {
          margin-top: 5px;
          font-size: 11.5px;
          color: #475569;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .nav-bar {
          display: flex;
          gap: 6px;
          margin-bottom: 10px;
        }
        .sel-row {
          margin-bottom: 10px;
        }
        .sel-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 4px;
          font-size: 11.5px;
          color: #475569;
        }
        .sel-input {
          width: 100%;
          padding: 7px 9px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
          font-size: 12px;
          background: #ffffff;
          color: #0f172a;
          outline: none;
        }
        .sel-input:focus {
          border-color: #2563eb;
          box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
        }
        .sel-input.invalid { border-color: #dc2626; }
        .actions-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
          margin-bottom: 10px;
        }
        .btn {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #0f172a;
          border-radius: 8px;
          padding: 7px 9px;
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          transition: background 120ms ease, border-color 120ms ease;
        }
        .btn:hover:not(:disabled) { background: #f1f5f9; border-color: #94a3b8; }
        .btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .btn-danger { color: #b91c1c; border-color: #fecaca; background: #fef2f2; }
        .btn-danger:hover:not(:disabled) { background: #fee2e2; }
        .btn-warn { color: #b45309; border-color: #fde68a; background: #fffbeb; }
        .btn-warn:hover:not(:disabled) { background: #fef3c7; }
        .btn-ok { color: #15803d; border-color: #bbf7d0; background: #f0fdf4; }
        .btn-ok:hover:not(:disabled) { background: #dcfce7; }
        .btn-info { color: #1d4ed8; border-color: #bfdbfe; background: #eff6ff; }
        .btn-info:hover:not(:disabled) { background: #dbeafe; }
        .footer {
          display: flex;
          gap: 6px;
          justify-content: space-between;
          border-top: 1px solid #e2e8f0;
          padding-top: 9px;
        }
        .status-msg {
          font-size: 11.5px;
          color: #16a34a;
          min-height: 16px;
          margin-bottom: 6px;
        }
        .status-msg.err { color: #dc2626; }
        @media (prefers-color-scheme: dark) {
          .panel { background: #0f172a; color: #f8fafc; border-color: #334155; }
          .title { color: #f8fafc; }
          .meta-tag { background: #1e293b; color: #cbd5e1; }
          .icon-close { border-color: #334155; color: #cbd5e1; }
          .icon-close:hover { background: #1e293b; color: #ffffff; }
          .hint, .diag-card { background: #1e293b; border-color: #334155; color: #cbd5e1; }
          .diag-reason { color: #e2e8f0; }
          .sel-input { background: #020617; border-color: #334155; color: #f8fafc; }
          .btn { background: #1e293b; border-color: #334155; color: #f8fafc; }
          .btn:hover:not(:disabled) { background: #334155; }
          .btn-danger { background: rgba(220, 38, 38, 0.16); border-color: rgba(248, 113, 113, 0.35); color: #fca5a5; }
          .btn-warn { background: rgba(217, 119, 6, 0.16); border-color: rgba(251, 191, 36, 0.35); color: #fcd34d; }
          .btn-ok { background: rgba(22, 163, 74, 0.16); border-color: rgba(74, 222, 128, 0.35); color: #86efac; }
          .btn-info { background: rgba(37, 99, 235, 0.18); border-color: rgba(96, 165, 250, 0.35); color: #93c5fd; }
          .footer { border-top-color: #334155; }
        }
      </style>
      <div class="match-layer" id="matchLayer"></div>
      <div class="hover-box" id="hoverBox"></div>
      <div class="badge" id="badge"></div>
      <div class="panel" id="panel" role="dialog" aria-label="Rule Inspector"></div>
    `;

    this.host = host;
    this.shadow = shadow;
    document.documentElement.appendChild(host);
  }

  _isInsideOwnHost(ev: Event): boolean {
    const path = typeof ev?.composedPath === "function" ? ev.composedPath() : [ev?.target];
    return path.some((n) => n === this.host || (n instanceof Element && n.id === RULE_PICKER_HOST_ID));
  }

  _pickElementFromEvent(ev: Event): Element | null {
    const path = typeof ev?.composedPath === "function" ? ev.composedPath() : [ev?.target];
    for (const node of path) {
      const el = node as Element | null;
      if (!el || el.nodeType !== 1) continue;
      if (el === this.host || el.id === RULE_PICKER_HOST_ID) return null;
      if (el.tagName === "HTML" || el.tagName === "BODY") continue;
      return el;
    }
    return null;
  }

  _bindGlobalEvents(): void {
    const controller = this.abortController;
    if (!controller) return;
    const sig: AddEventListenerOptions = { signal: controller.signal, capture: true };

    document.addEventListener(
      "pointermove",
      (ev: PointerEvent) => {
        if (!this.active || this.lockedEl) return;
        if (this._isInsideOwnHost(ev)) {
          this._hideHoverOverlay();
          return;
        }
        const el = this._pickElementFromEvent(ev);
        if (!el || el === this.hoveredEl) return;
        this.hoveredEl = el;
        this._updateHoverVisual(el, ev.clientX, ev.clientY);
      },
      sig,
    );

    for (const evtName of ["pointerdown", "mousedown", "pointerup", "mouseup"] as const) {
      document.addEventListener(
        evtName,
        (ev: Event) => {
          if (!this.active) return;
          if (this._isInsideOwnHost(ev)) return;
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation?.();
        },
        sig,
      );
    }

    document.addEventListener(
      "click",
      (ev: MouseEvent) => {
        if (!this.active) return;
        if (this._isInsideOwnHost(ev)) return;
        const el = this._pickElementFromEvent(ev);
        if (!el) return;
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        this.lockElement(el);
      },
      sig,
    );

    const scheduleReposition = (): void => {
      if (!this.active || this._repositionRaf) return;
      this._repositionRaf = requestAnimationFrame(() => {
        this._repositionRaf = null;
        if (!this.active) return;
        if (this.lockedEl) {
          if (!this.lockedEl.isConnected) {
            this._unlockSelection();
            return;
          }
          const st = statusStyle(this.currentDiagnosis?.status);
          this._positionBox(this.lockedEl, st.color);
          const selInput = this.shadow?.getElementById("rpSelectorInput") as HTMLInputElement | null;
          const sel = selInput ? selInput.value : this.currentDiagnosis?.suggestedSelector;
          const { valid, elements } = queryMatchesSafely(sel, this._getQueryRoot(this.lockedEl));
          this._renderMatchOutlines(valid ? elements : []);
        } else if (this.hoveredEl) {
          if (!this.hoveredEl.isConnected) {
            this.hoveredEl = null;
            this._hideHoverOverlay();
          } else {
            const st = statusStyle(this.currentDiagnosis?.status);
            this._positionBox(this.hoveredEl, st.color);
          }
        }
      });
    };
    window.addEventListener("scroll", scheduleReposition, { capture: true, passive: true, signal: controller.signal });
    window.addEventListener("resize", scheduleReposition, { passive: true, signal: controller.signal });

    document.addEventListener(
      "keydown",
      (ev: KeyboardEvent) => {
        if (!this.active) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this.stop();
        }
      },
      sig,
    );
  }

  _hideHoverOverlay(): void {
    const box = this.shadow?.getElementById("hoverBox");
    const badge = this.shadow?.getElementById("badge");
    if (box) box.style.display = "none";
    if (badge) badge.style.display = "none";
  }

  _positionBox(el: Element, color = "#2563eb"): void {
    const box = this.shadow?.getElementById("hoverBox");
    if (!box || !el?.getBoundingClientRect) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(vw, rect.right);
    const bottom = Math.min(vh, rect.bottom);
    const width = right - left;
    const height = bottom - top;
    if (width <= 0 || height <= 0) {
      box.style.display = "none";
      return;
    }
    box.style.display = "block";
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;
    box.style.borderColor = color;
    box.style.background = `${color}1a`;
  }

  _updateHoverVisual(el: Element, cx = 16, cy = 16): void {
    const diag = diagnoseElement(el, this.getSiteRule() || null, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
      translationArea: this.getEffectiveArea(),
    }) as ElementDiagnosis;
    this.currentDiagnosis = diag;
    const st = statusStyle(diag.status);
    this._positionBox(el, st.color);

    const badge = this.shadow?.getElementById("badge");
    if (badge) {
      badge.textContent = "";
      const pill = document.createElement("span");
      pill.className = "pill";
      pill.textContent = st.label;
      pill.style.color = "#fff";
      pill.style.background = st.color;
      const code = document.createElement("code");
      code.textContent = diag.suggestedSelector || diag.tagName;
      badge.append(pill, code);
      badge.style.display = "flex";
      const left = Math.min(Math.max(8, cx + 14), Math.max(8, (window.innerWidth || 800) - 360));
      const top = Math.min(Math.max(8, cy + 16), Math.max(8, (window.innerHeight || 600) - 56));
      badge.style.left = `${left}px`;
      badge.style.top = `${top}px`;
    }
  }

  _renderMatchOutlines(elements: Element[] = []): void {
    const layer = this.shadow?.getElementById("matchLayer");
    if (!layer) return;
    layer.textContent = "";
    const cap = Math.min(elements.length, 60);
    for (let i = 0; i < cap; i++) {
      const el = elements[i];
      if (!el || el === this.lockedEl || !el.getBoundingClientRect) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < 0 || rect.top > (window.innerHeight || 1000)) continue;
      const box = document.createElement("div");
      box.className = "match-outline";
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      layer.appendChild(box);
    }
  }

  lockElement(el: Element): void {
    if (!el || el.nodeType !== 1) return;
    this.lockedEl = el;
    this.hoveredEl = el;
    const diag = diagnoseElement(el, this.getSiteRule() || null, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
      translationArea: this.getEffectiveArea(),
    }) as ElementDiagnosis;
    this.currentDiagnosis = diag;
    const st = statusStyle(diag.status);
    this._positionBox(el, st.color);
    const badge = this.shadow?.getElementById("badge");
    if (badge) badge.style.display = "none";
    this._renderPanel();
    const { elements } = queryMatchesSafely(diag.suggestedSelector, this._getQueryRoot(el));
    this._renderMatchOutlines(elements);
  }

  _unlockSelection(): void {
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this._hideHoverOverlay();
    this._renderMatchOutlines([]);
    this._renderPanel();
  }

  _setStatusMsg(msg: string, isErr = false): void {
    const el = this.shadow?.getElementById("rpStatusMsg");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("err", Boolean(isErr));
  }

  async _applyRuleAction(field: string, selector: string, extraFields: string[] = []): Promise<void> {
    if (this.busy || !this.active) return;
    const trimmed = String(selector || "").trim();
    const { valid } = queryMatchesSafely(trimmed, this._getQueryRoot());
    if (!trimmed || !valid) {
      this._setStatusMsg("CSS 选择器语法无效，无法保存", true);
      return;
    }
    this.busy = true;
    const fields = [field, ...extraFields];
    const succeeded: string[] = [];
    try {
      for (const f of fields) {
        await this.rpcCall("upsertCustomSiteRule", {
          field: f,
          selector: trimmed,
          pageUrl: location.href,
        });
        succeeded.push(f);
      }
      if (!this.active) return;
      if (succeeded.length) {
        this.undoStack.push({ fields: succeeded, selector: trimmed });
        this.lastActionField = field;
      }
      await this.onRuleChanged();
      if (!this.active) return;
      if (this.lockedEl?.isConnected) {
        this.currentDiagnosis = diagnoseElement(this.lockedEl, this.getSiteRule() || null, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
          translationArea: this.getEffectiveArea(),
        }) as ElementDiagnosis;
      }
      this._renderPanel();
      this._setStatusMsg(`已保存 ${field}: ${trimmed}`);
      this.onToast?.(`已更新站点规则 (${trimmed})`);
    } catch (err) {
      if (succeeded.length) {
        this.undoStack.push({ fields: succeeded, selector: trimmed });
        this.lastActionField = succeeded[0];
      }
      if (!this.active) return;
      this._setStatusMsg((err instanceof Error ? err.message : String(err)) || "保存规则失败", true);
    } finally {
      this.busy = false;
    }
  }

  async _undoLastAction(): Promise<void> {
    if (this.busy || !this.active || !this.undoStack.length) return;
    const last = this.undoStack.pop();
    if (!last) return;
    this.busy = true;
    try {
      for (const f of last.fields) {
        await this.rpcCall("upsertCustomSiteRule", {
          field: f,
          selector: last.selector,
          remove: true,
          pageUrl: location.href,
        });
      }
      if (!this.active) return;
      await this.onRuleChanged();
      if (!this.active) return;
      if (this.lockedEl?.isConnected) {
        this.currentDiagnosis = diagnoseElement(this.lockedEl, this.getSiteRule() || null, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
          translationArea: this.getEffectiveArea(),
        }) as ElementDiagnosis;
      }
      this._renderPanel();
      this._setStatusMsg(`已撤销: ${last.selector}`);
    } catch (err) {
      this.undoStack.push(last);
      if (!this.active) return;
      this._setStatusMsg((err instanceof Error ? err.message : String(err)) || "撤销失败", true);
    } finally {
      this.busy = false;
    }
  }

  _buildCopyJson(selector: string): string {
    const host = location.hostname || "example.com";
    const s = String(selector || "").trim() || generateRuleSelector(this.lockedEl);
    const field = this.lastActionField || "additionalExcludeSelectors";
    return JSON.stringify(
      {
        id: `picker-${host}`,
        matches: [host],
        [field]: s ? [s] : [],
      },
      null,
      2,
    );
  }

  _renderPanel(): void {
    const panel = this.shadow?.getElementById("panel");
    if (!panel) return;
    const ruleId = this.getSiteRule()?.id || "general";
    panel.textContent = "";

    const header = document.createElement("div");
    header.className = "header";
    const titleWrap = document.createElement("div");
    titleWrap.style.cssText = "display:flex;align-items:center;gap:6px;min-width:0;";
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = t("rulePicker.title");
    const ruleTag = document.createElement("span");
    ruleTag.className = "meta-tag";
    ruleTag.textContent = ruleId;
    titleWrap.append(title, ruleTag);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon-close";
    closeBtn.id = "rpCloseBtn";
    closeBtn.textContent = `${t("rulePicker.exit")} (Esc)`;
    closeBtn.addEventListener("click", () => this.stop());
    header.append(titleWrap, closeBtn);
    panel.appendChild(header);

    if (!this.lockedEl || !this.currentDiagnosis) {
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = t("rulePicker.hoverHint");
      panel.appendChild(hint);
      return;
    }

    const diag = this.currentDiagnosis;
    const st = statusStyle(diag.status);

    const diagCard = document.createElement("div");
    diagCard.className = "diag-card";
    const diagRow = document.createElement("div");
    diagRow.className = "diag-row";
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = st.label;
    pill.style.color = st.color;
    pill.style.background = st.bg;
    const tagInfo = document.createElement("span");
    tagInfo.className = "meta-tag";
    tagInfo.textContent = `<${diag.tagName}> · ${diag.effectiveArea}`;
    diagRow.append(pill, tagInfo);

    const reasonEl = document.createElement("div");
    reasonEl.className = "diag-reason";
    reasonEl.textContent = diag.reason;
    diagCard.append(diagRow, reasonEl);

    if (diag.matchedSelector) {
      const matched = document.createElement("div");
      matched.className = "diag-matched";
      matched.textContent = `命中: ${diag.matchedSelector}`;
      diagCard.appendChild(matched);
    }
    if (diag.sampleText) {
      const sample = document.createElement("div");
      sample.className = "diag-sample";
      sample.textContent = `“${diag.sampleText}”`;
      diagCard.appendChild(sample);
    }
    panel.appendChild(diagCard);

    // Parent / Child / Repick navigation
    const navBar = document.createElement("div");
    navBar.className = "nav-bar";

    const parentBtn = document.createElement("button");
    parentBtn.type = "button";
    parentBtn.className = "btn";
    parentBtn.id = "rpParentBtn";
    parentBtn.textContent = `↑ ${t("rulePicker.parent")}`;
    let parentTarget: Element | null = this.lockedEl.parentElement;
    if (!parentTarget) {
      const rn = this.lockedEl.getRootNode?.();
      if (rn && "host" in rn && (rn as ShadowRoot).host && (rn as ShadowRoot).host !== this.host) {
        parentTarget = (rn as ShadowRoot).host;
      }
    }
    if (parentTarget && (parentTarget.tagName === "BODY" || parentTarget.tagName === "HTML")) {
      parentTarget = null;
    }
    parentBtn.disabled = !parentTarget;
    parentBtn.addEventListener("click", () => {
      if (parentTarget) this.lockElement(parentTarget);
    });

    const childTarget = Array.from(this.lockedEl.children || []).find(
      (c) =>
        !c.classList?.contains("bf-translate-wrapper") &&
        !SKIP_CHILD_TAGS.has(String(c.tagName || "").toUpperCase()),
    );
    const childBtn = document.createElement("button");
    childBtn.type = "button";
    childBtn.className = "btn";
    childBtn.id = "rpChildBtn";
    childBtn.textContent = `↓ ${t("rulePicker.child")}`;
    childBtn.disabled = !childTarget;
    childBtn.addEventListener("click", () => {
      if (childTarget) this.lockElement(childTarget);
    });

    const repickBtn = document.createElement("button");
    repickBtn.type = "button";
    repickBtn.className = "btn";
    repickBtn.id = "rpRepickBtn";
    repickBtn.textContent = "重新拾取";
    repickBtn.addEventListener("click", () => this._unlockSelection());

    navBar.append(parentBtn, childBtn, repickBtn);
    panel.appendChild(navBar);

    // Editable selector input with live match counter
    const selRow = document.createElement("div");
    selRow.className = "sel-row";
    const selHead = document.createElement("div");
    selHead.className = "sel-head";
    const selLbl = document.createElement("span");
    selLbl.textContent = "目标 CSS 选择器";
    const matchCountEl = document.createElement("span");
    matchCountEl.id = "rpMatchCount";
    matchCountEl.textContent = `匹配 ${diag.matchCount} 个元素`;
    selHead.append(selLbl, matchCountEl);

    const selInput = document.createElement("input");
    selInput.type = "text";
    selInput.id = "rpSelectorInput";
    selInput.className = "sel-input";
    selInput.value = diag.suggestedSelector || diag.tagName;
    selInput.addEventListener("input", () => {
      const { valid, elements } = queryMatchesSafely(selInput.value, this._getQueryRoot());
      selInput.classList.toggle("invalid", !valid);
      matchCountEl.textContent = valid ? `匹配 ${elements.length} 个元素` : "选择器语法无效";
      this._renderMatchOutlines(valid ? elements : []);
    });
    selRow.append(selHead, selInput);
    panel.appendChild(selRow);

    // 4 one-click declarative rule actions
    const actionsGrid = document.createElement("div");
    actionsGrid.className = "actions-grid";

    const btnExclude = document.createElement("button");
    btnExclude.type = "button";
    btnExclude.id = "rpExcludeBtn";
    btnExclude.className = "btn btn-danger";
    btnExclude.textContent = `✕ ${t("rulePicker.exclude")}`;
    btnExclude.addEventListener("click", () =>
      this._applyRuleAction("additionalExcludeSelectors", selInput.value),
    );

    const btnStay = document.createElement("button");
    btnStay.type = "button";
    btnStay.id = "rpStayOriginalBtn";
    btnStay.className = "btn btn-warn";
    btnStay.textContent = `◇ ${t("rulePicker.stayOriginal")}`;
    btnStay.addEventListener("click", () =>
      this._applyRuleAction("additionalStayOriginalSelectors", selInput.value),
    );

    const btnInclude = document.createElement("button");
    btnInclude.type = "button";
    btnInclude.id = "rpIncludeBtn";
    btnInclude.className = "btn btn-ok";
    btnInclude.textContent = `✓ ${t("rulePicker.forceInclude")}`;
    btnInclude.addEventListener("click", () => {
      const needsSkipIgnore =
        diag.status === "excluded_by_rule" ||
        diag.status === "excluded_notranslate" ||
        diag.status === "stay_original";
      this._applyRuleAction(
        "additionalSelectors",
        selInput.value,
        needsSkipIgnore ? ["skipIgnoreSelectors"] : [],
      );
    });

    const btnAtomic = document.createElement("button");
    btnAtomic.type = "button";
    btnAtomic.id = "rpAtomicBtn";
    btnAtomic.className = "btn btn-info";
    btnAtomic.textContent = `▢ ${t("rulePicker.atomicBlock")}`;
    btnAtomic.addEventListener("click", () =>
      this._applyRuleAction("additionalAtomicBlockSelectors", selInput.value),
    );

    actionsGrid.append(btnExclude, btnStay, btnInclude, btnAtomic);
    panel.appendChild(actionsGrid);

    const statusMsg = document.createElement("div");
    statusMsg.id = "rpStatusMsg";
    statusMsg.className = "status-msg";
    panel.appendChild(statusMsg);

    const footer = document.createElement("div");
    footer.className = "footer";

    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.id = "rpUndoBtn";
    undoBtn.className = "btn";
    undoBtn.textContent = `↩ ${t("rulePicker.undo")}`;
    undoBtn.disabled = this.undoStack.length === 0;
    undoBtn.addEventListener("click", () => this._undoLastAction());

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.id = "rpCopyJsonBtn";
    copyBtn.className = "btn";
    copyBtn.textContent = t("rulePicker.copyJson");
    copyBtn.addEventListener("click", async () => {
      const snippet = this._buildCopyJson(selInput.value);
      try {
        await navigator.clipboard.writeText(snippet);
        this._setStatusMsg("已复制规则 JSON 到剪贴板");
      } catch {
        this._setStatusMsg("复制失败，请手动复制", true);
      }
    });

    footer.append(undoBtn, copyBtn);
    panel.appendChild(footer);
  }
}
