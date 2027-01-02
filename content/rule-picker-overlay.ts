/**
 * Visual Overlay & Shadow DOM HUD Renderer for Rule Studio v2 (`content/rule-picker.ts`).
 * Extracted from `content/rule-picker.ts` to keep DOM overlay geometry, CSS isolation,
 * match outlines, and Dry-Run Live Diff outlines cleanly separated from Rule Studio state & RPCs.
 */

import { createShadowHost } from "./ui-utils.ts";

export const RULE_PICKER_HOST_ID = "bf-rule-picker-host";

export const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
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

export function statusStyle(status?: string): { label: string; color: string; bg: string } {
  return (status && STATUS_META[status]) || { label: status || "未知", color: "#475569", bg: "rgba(71, 85, 105, 0.14)" };
}

export function queryMatchesSafely(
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

const OVERLAY_CSS = `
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
  .match-layer, .diff-layer {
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
  .diff-outline {
    position: fixed;
    border-radius: 4px;
    pointer-events: none;
  }
  .diff-outline.diff-include {
    border: 2px dashed #16a34a;
    background: rgba(22, 163, 74, 0.14);
  }
  .diff-outline.diff-exclude {
    border: 2px dashed #dc2626;
    background: rgba(220, 38, 38, 0.14);
  }
  .badge {
    position: fixed;
    display: none;
    pointer-events: none;
    max-width: 420px;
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
  .badge .src-pill {
    font-size: 10.5px;
    color: #cbd5e1;
    background: rgba(255, 255, 255, 0.1);
    padding: 1px 6px;
    border-radius: 5px;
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
    width: 392px;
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
  .tab-bar {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 3px;
    border-radius: 9px;
    background: #f1f5f9;
    margin-bottom: 10px;
  }
  .tab-btn {
    border: none;
    background: transparent;
    color: #475569;
    border-radius: 7px;
    padding: 5px 6px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;
  }
  .tab-btn.active {
    background: #ffffff;
    color: #0f172a;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.10);
  }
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
  .diag-matched, .diag-source {
    margin-top: 5px;
    font-size: 11px;
    color: #64748b;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    word-break: break-all;
  }
  .diag-source {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: #eff6ff;
    color: #1d4ed8;
    padding: 2px 7px;
    border-radius: 6px;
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
  .sel-input, .json-area {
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
  .json-area {
    min-height: 128px;
    resize: vertical;
    line-height: 1.45;
  }
  .sel-input:focus, .json-area:focus {
    border-color: #2563eb;
    box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
  }
  .sel-input.invalid, .json-area.invalid { border-color: #dc2626; }
  .actions-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
    margin-bottom: 8px;
  }
  .preview-bar {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 8px;
  }
  .preview-select {
    flex: 1;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    color: #0f172a;
    font-size: 11.5px;
  }
  .diff-banner {
    padding: 8px 10px;
    border-radius: 9px;
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    color: #166534;
    font-size: 11.5px;
    margin-bottom: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .diff-banner.has-removals {
    background: #fefce8;
    border-color: #fde68a;
    color: #854d0e;
  }
  .diff-actions {
    display: flex;
    gap: 6px;
  }
  .trace-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
    margin-bottom: 10px;
  }
  .trace-item {
    padding: 8px 10px;
    border-radius: 9px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }
  .trace-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 4px;
  }
  .trace-id {
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    color: #0f172a;
  }
  .trace-layer {
    font-size: 10.5px;
    font-weight: 600;
    padding: 1px 6px;
    border-radius: 999px;
    background: #e2e8f0;
    color: #334155;
  }
  .trace-layer.layer-custom { background: #dcfce7; color: #15803d; }
  .trace-layer.layer-remote { background: #ede9fe; color: #6d28d9; }
  .trace-layer.layer-builtin { background: #dbeafe; color: #1d4ed8; }
  .trace-meta {
    font-size: 11px;
    color: #64748b;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    word-break: break-all;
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
    .title, .trace-id { color: #f8fafc; }
    .meta-tag { background: #1e293b; color: #cbd5e1; }
    .tab-bar { background: #1e293b; }
    .tab-btn { color: #94a3b8; }
    .tab-btn.active { background: #0f172a; color: #f8fafc; }
    .icon-close { border-color: #334155; color: #cbd5e1; }
    .icon-close:hover { background: #1e293b; color: #ffffff; }
    .hint, .diag-card, .trace-item { background: #1e293b; border-color: #334155; color: #cbd5e1; }
    .diag-reason { color: #e2e8f0; }
    .diag-source { background: rgba(37, 99, 235, 0.22); color: #93c5fd; }
    .sel-input, .json-area, .preview-select { background: #020617; border-color: #334155; color: #f8fafc; }
    .btn { background: #1e293b; border-color: #334155; color: #f8fafc; }
    .btn:hover:not(:disabled) { background: #334155; }
    .btn-danger { background: rgba(220, 38, 38, 0.16); border-color: rgba(248, 113, 113, 0.35); color: #fca5a5; }
    .btn-warn { background: rgba(217, 119, 6, 0.16); border-color: rgba(251, 191, 36, 0.35); color: #fcd34d; }
    .btn-ok { background: rgba(22, 163, 74, 0.16); border-color: rgba(74, 222, 128, 0.35); color: #86efac; }
    .btn-info { background: rgba(37, 99, 235, 0.18); border-color: rgba(96, 165, 250, 0.35); color: #93c5fd; }
    .diff-banner { background: rgba(22, 163, 74, 0.14); border-color: rgba(74, 222, 128, 0.35); color: #86efac; }
    .diff-banner.has-removals { background: rgba(217, 119, 6, 0.14); border-color: rgba(251, 191, 36, 0.35); color: #fcd34d; }
    .footer { border-top-color: #334155; }
  }
`;

export class RulePickerOverlay {
  host: HTMLDivElement | null = null;
  shadow: ShadowRoot | null = null;

  mount(): { host: HTMLDivElement; shadow: ShadowRoot } {
    const { host, shadow } = createShadowHost({
      id: RULE_PICKER_HOST_ID,
      pointerEvents: "none",
      extraCss: "inset: 0;",
    });
    shadow.innerHTML = `
      <style>${OVERLAY_CSS}</style>
      <div class="match-layer" id="matchLayer"></div>
      <div class="diff-layer" id="diffLayer"></div>
      <div class="hover-box" id="hoverBox"></div>
      <div class="badge" id="badge"></div>
      <div class="panel" id="panel" role="dialog" aria-label="Rule Studio"></div>
    `;
    this.host = host;
    this.shadow = shadow;
    document.documentElement.appendChild(host);
    return { host, shadow };
  }

  destroy(): void {
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.shadow = null;
  }

  getPanel(): HTMLElement | null {
    return this.shadow?.getElementById("panel") || null;
  }

  isInsideOwnHost(ev: Event): boolean {
    const path = typeof ev?.composedPath === "function" ? ev.composedPath() : [ev?.target];
    return path.some((n) => n === this.host || (n instanceof Element && n.id === RULE_PICKER_HOST_ID));
  }

  pickElementFromEvent(ev: Event): Element | null {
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

  hideHoverOverlay(): void {
    const box = this.shadow?.getElementById("hoverBox");
    const badge = this.shadow?.getElementById("badge");
    if (box) box.style.display = "none";
    if (badge) badge.style.display = "none";
  }

  hideBadge(): void {
    const badge = this.shadow?.getElementById("badge");
    if (badge) badge.style.display = "none";
  }

  positionBox(el: Element, color = "#2563eb"): void {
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

  updateBadge(
    status: string,
    selector: string,
    cx = 16,
    cy = 16,
    sourceLabel?: string | null,
  ): void {
    const badge = this.shadow?.getElementById("badge");
    if (!badge) return;
    const st = statusStyle(status);
    badge.textContent = "";
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = st.label;
    pill.style.color = "#fff";
    pill.style.background = st.color;
    const code = document.createElement("code");
    code.textContent = selector;
    badge.append(pill, code);
    if (sourceLabel) {
      const src = document.createElement("span");
      src.className = "src-pill";
      src.textContent = sourceLabel;
      badge.appendChild(src);
    }
    badge.style.display = "flex";
    const left = Math.min(Math.max(8, cx + 14), Math.max(8, (window.innerWidth || 800) - 380));
    const top = Math.min(Math.max(8, cy + 16), Math.max(8, (window.innerHeight || 600) - 56));
    badge.style.left = `${left}px`;
    badge.style.top = `${top}px`;
  }

  renderMatchOutlines(elements: Element[] = [], lockedEl: Element | null = null): void {
    const layer = this.shadow?.getElementById("matchLayer");
    if (!layer) return;
    layer.textContent = "";
    const vh = window.innerHeight || 1000;
    const vw = window.innerWidth || 1200;
    const scanCap = Math.min(elements.length, 2000);
    let rendered = 0;
    for (let i = 0; i < scanCap && rendered < 60; i++) {
      const el = elements[i];
      if (!el || el === lockedEl || !el.getBoundingClientRect) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
      const box = document.createElement("div");
      box.className = "match-outline";
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      layer.appendChild(box);
      rendered += 1;
    }
  }

  clearDiffOutlines(): void {
    const layer = this.shadow?.getElementById("diffLayer");
    if (layer) layer.textContent = "";
  }

  renderDiffOutlines(newlyTranslated: Element[] = [], newlyExcluded: Element[] = []): void {
    const layer = this.shadow?.getElementById("diffLayer");
    if (!layer) return;
    layer.textContent = "";
    const vh = window.innerHeight || 1000;
    const vw = window.innerWidth || 1200;
    let rendered = 0;
    const drawGroup = (els: Element[], cls: string): void => {
      for (let i = 0; i < els.length && rendered < 80; i++) {
        const el = els[i];
        if (!el?.isConnected || !el.getBoundingClientRect) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
        const box = document.createElement("div");
        box.className = `diff-outline ${cls}`;
        box.style.left = `${rect.left}px`;
        box.style.top = `${rect.top}px`;
        box.style.width = `${rect.width}px`;
        box.style.height = `${rect.height}px`;
        layer.appendChild(box);
        rendered += 1;
      }
    };
    drawGroup(newlyTranslated, "diff-include");
    drawGroup(newlyExcluded, "diff-exclude");
  }
}
