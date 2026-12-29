/**
 * Shared lightweight UI & DOM helpers for content interaction modules.
 * Zero-build pure ES Module (Chrome MV3).
 */

import { matchUrlPattern } from "../shared/site-rules-core.ts";
import type { OpenTranslateConfig } from "../shared/types.ts";

export interface ShadowHostOptions {
  id?: string;
  pointerEvents?: string;
  zIndex?: string;
  extraCss?: string;
}

export interface AnchorRectInput {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  x?: number;
  y?: number;
}

export interface PositionFloatingBoxOptions {
  margin?: number;
  gap?: number;
  prefer?: "above" | "below";
  align?: "left" | "right";
  fallbackWidth?: number;
  fallbackHeight?: number;
}

interface EditableLike {
  nodeType?: number;
  disabled?: boolean;
  readOnly?: boolean;
  isContentEditable?: boolean;
  tagName?: string;
  type?: string;
  getAttribute?: (name: string) => string | null;
}

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

export function getDeepActiveElement(
  doc: Document | null = typeof document !== "undefined" ? document : null,
): Element | null {
  let el: Element | null = doc?.activeElement || null;
  while (el?.shadowRoot?.activeElement) {
    el = el.shadowRoot.activeElement;
  }
  return el;
}

export function isEditableElement(el: unknown): boolean {
  if (!el || typeof el !== "object") return false;
  const node = el as EditableLike;
  if (node.nodeType !== 1) return false;
  if (node.disabled || node.readOnly) return false;
  if (node.isContentEditable) return true;
  const tag = String(node.tagName || "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = String(node.type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  if (String(node.getAttribute?.("role") || "").toLowerCase() === "textbox") {
    return node.getAttribute?.("aria-readonly") !== "true" && node.getAttribute?.("aria-disabled") !== "true";
  }
  return false;
}

export function createShadowHost({
  id = "",
  pointerEvents = "none",
  zIndex = "2147483647",
  extraCss = "",
}: ShadowHostOptions = {}): { host: HTMLDivElement; shadow: ShadowRoot } {
  if (id) document.getElementById(id)?.remove();
  const host = document.createElement("div");
  if (id) host.id = id;
  host.setAttribute("translate", "no");
  host.style.cssText = `all: initial; position: fixed; z-index: ${zIndex}; pointer-events: ${pointerEvents};${extraCss ? ` ${extraCss}` : ""}`;
  const shadow = host.attachShadow({ mode: "open" });
  return { host, shadow };
}

export function positionFloatingBox(
  el: HTMLElement | null | undefined,
  anchorRect: AnchorRectInput | null | undefined,
  {
    margin = 12,
    gap = 10,
    prefer = "below",
    align = "left",
    fallbackWidth = 360,
    fallbackHeight = 220,
  }: PositionFloatingBoxOptions = {},
): { left: number; top: number } | null {
  if (!el || !anchorRect) return null;
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const rect = el.getBoundingClientRect?.() || ({} as Partial<DOMRect>);
  const w = rect.width || fallbackWidth;
  const h = rect.height || fallbackHeight;

  const aLeft = Number.isFinite(anchorRect.left) ? (anchorRect.left as number) : (anchorRect.x ?? margin);
  const aRight = Number.isFinite(anchorRect.right) ? (anchorRect.right as number) : aLeft;
  const aTop = Number.isFinite(anchorRect.top) ? (anchorRect.top as number) : (anchorRect.y ?? margin);
  const aBottom = Number.isFinite(anchorRect.bottom) ? (anchorRect.bottom as number) : aTop;

  const rawLeft = align === "right" ? aRight - w : aLeft;
  const maxLeft = Math.max(margin, vw - w - margin);
  const left = Math.max(margin, Math.min(maxLeft, rawLeft));

  let top: number;
  if (prefer === "above") {
    top = aTop - h - gap;
    if (top < margin) {
      top = aBottom + gap;
    }
  } else {
    top = aBottom + gap;
    if (top + h > vh - margin) {
      const above = aTop - h - gap;
      if (above >= margin || aTop > vh - aBottom) {
        top = above;
      }
    }
  }
  const maxTop = Math.max(margin, vh - h - margin);
  top = Math.max(margin, Math.min(maxTop, top));

  const rx = Math.round(left);
  const ry = Math.round(top);
  el.style.left = `${rx}px`;
  el.style.top = `${ry}px`;
  return { left: rx, top: ry };
}

export function isExtensionEnabledOnPage(
  cfg: Partial<OpenTranslateConfig> | null | undefined,
  href = typeof location !== "undefined" ? location.href : "",
): boolean {
  const blockUrls = Array.isArray(cfg?.userBlockUrls) ? (cfg.userBlockUrls as string[]) : undefined;
  return cfg?.enabled !== false && !matchUrlPattern(href, blockUrls);
}

export function escapeAttr(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
