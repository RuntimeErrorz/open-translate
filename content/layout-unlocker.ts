/**
 * Layout Unlocker & Reference-Counted Shared-Ancestor CSS Clipping Controller.
 * Extracted from `content/translator.js` to isolate CSS clipping measurement,
 * batched microtask unlock writes, ref-counted shared ancestor protection, and responsive re-evaluation.
 */

import type { SiteRule, TranslationMode } from "../shared/types.ts";

export interface BeforeAncestorMetric {
  clamped: boolean;
  overflowClippedCss: boolean;
  nowrapClippedCss: boolean;
  hadOverflow: boolean;
  hadHorizOverflow: boolean;
  beforeClientHeight: number;
  beforeScrollHeight: number;
  beforeClientWidth: number;
  beforeScrollWidth: number;
  position: string;
}

export interface UnlockAction {
  el: Element;
  attr: string;
}

export interface ClampTargetRecord {
  el?: Element | null;
  wrapper?: Element | null;
  clampTargets?: UnlockAction[] | null;
}

const STOP_ANCESTOR_TAGS = new Set(["BODY", "HTML", "MAIN", "NAV", "ASIDE", "HEADER", "FOOTER"]);
const UNLOCK_ATTRS = ["data-bf-clamp-unlocked", "data-bf-height-unlocked", "data-bf-nowrap-unlocked"];

// WeakMap<Element, Map<string, Set<object>>> — reference counts per (ancestorEl, attr) across sibling records
const unlockRefCounts = new WeakMap<Element, Map<string, Set<object>>>();

function acquireUnlockRef(el: Element, attr: string, owner: object): void {
  if (!el || !attr || !owner) return;
  let byAttr = unlockRefCounts.get(el);
  if (!byAttr) {
    byAttr = new Map();
    unlockRefCounts.set(el, byAttr);
  }
  let owners = byAttr.get(attr);
  if (!owners) {
    owners = new Set();
    byAttr.set(attr, owners);
  }
  owners.add(owner);
  el.setAttribute(attr, "1");
}

function releaseUnlockRef(el: Element, attr: string, owner: object | null | undefined): void {
  if (!el || !attr) return;
  const byAttr = unlockRefCounts.get(el);
  const owners = byAttr?.get(attr);
  if (owners) {
    if (owner) owners.delete(owner);
    if (owners.size > 0) {
      if (el.isConnected && !el.hasAttribute(attr)) el.setAttribute(attr, "1");
      return; // Still needed by another active translated sibling
    }
    byAttr?.delete(attr);
    if (byAttr && byAttr.size === 0) unlockRefCounts.delete(el);
  }
  if (el.isConnected) {
    el.removeAttribute(attr);
  }
}

export function applyUnlockActions(rec: ClampTargetRecord | null | undefined, actions: UnlockAction[] = []): void {
  if (!rec) return;
  const applied: UnlockAction[] = [];
  for (const item of actions) {
    if (!item?.el?.isConnected || !item.attr) continue;
    acquireUnlockRef(item.el, item.attr, rec);
    applied.push(item);
  }
  if (rec.clampTargets?.length) {
    for (const old of rec.clampTargets) {
      if (!old?.el || !old.attr) continue;
      const kept = applied.some((a) => a.el === old.el && a.attr === old.attr);
      if (!kept) releaseUnlockRef(old.el, old.attr, rec);
    }
  }
  rec.clampTargets = applied.length ? applied : null;
}

export function clearClampTargets(rec: ClampTargetRecord | null | undefined): void {
  if (rec?.clampTargets?.length) {
    for (const item of rec.clampTargets) {
      if (item?.el && item.attr) {
        releaseUnlockRef(item.el, item.attr, rec);
      }
    }
    rec.clampTargets = null;
  }
  if (rec?.el?.isConnected) {
    for (const attr of UNLOCK_ATTRS) {
      const owners = unlockRefCounts.get(rec.el)?.get(attr);
      if (!owners || owners.size === 0) {
        rec.el.removeAttribute(attr);
      }
    }
  }
}

export function measureAncestorsBefore(
  el: Element | null | undefined,
  siteRule: SiteRule | null = null,
  styleCache: WeakMap<Element, CSSStyleDeclaration> | null = null,
): Map<Element, BeforeAncestorMetric> {
  const metrics = new Map<Element, BeforeAncestorMetric>();
  if (!el || typeof getComputedStyle !== "function") return metrics;
  if (siteRule?.mixedMode?.enable === false) return metrics;
  let cur: Element | null = el;
  for (let depth = 0; depth < 5 && cur && cur.nodeType === 1 && !STOP_ANCESTOR_TAGS.has(cur.tagName); depth++) {
    try {
      let cs = styleCache ? styleCache.get(cur) ?? null : null;
      if (!cs) {
        cs = getComputedStyle(cur);
        if (styleCache && cs) styleCache.set(cur, cs);
      }
      const clampRaw = cs.webkitLineClamp || (cs as CSSStyleDeclaration & { lineClamp?: string }).lineClamp || "";
      const clamped = Boolean(
        clampRaw && clampRaw !== "none" && clampRaw !== "unset" && clampRaw !== "normal" && clampRaw !== "initial",
      );
      const overflowClippedCss =
        cs.overflowY === "hidden" || cs.overflowY === "clip" || cs.overflow === "hidden" || cs.overflow === "clip";
      const nowrapClippedCss =
        cs.whiteSpace === "nowrap" &&
        (cs.textOverflow === "ellipsis" ||
          cs.textOverflow === "clip" ||
          cs.overflowX === "hidden" ||
          cs.overflowX === "clip" ||
          overflowClippedCss);
      if (clamped || overflowClippedCss || nowrapClippedCss) {
        const beforeClientHeight = cur.clientHeight;
        const beforeScrollHeight = cur.scrollHeight;
        const beforeClientWidth = cur.clientWidth;
        const beforeScrollWidth = cur.scrollWidth;
        const hadOverflow =
          (clamped || overflowClippedCss) && beforeClientHeight > 0 && beforeScrollHeight > beforeClientHeight + 2;
        const hadHorizOverflow =
          nowrapClippedCss && beforeClientWidth > 0 && beforeScrollWidth > beforeClientWidth + 2;
        metrics.set(cur, {
          clamped,
          overflowClippedCss,
          nowrapClippedCss,
          hadOverflow,
          hadHorizOverflow,
          beforeClientHeight,
          beforeScrollHeight,
          beforeClientWidth,
          beforeScrollWidth,
          position: cs.position || "",
        });
      }
    } catch {}
    const next: Element | null = cur.parentElement;
    if (next) {
      cur = next;
    } else {
      const rn = cur.getRootNode?.() as ShadowRoot | undefined;
      cur = rn?.host && rn.host.nodeType === 1 ? rn.host : null;
    }
  }
  return metrics;
}

export function collectUnlockActions(
  mode: TranslationMode | string,
  beforeMetrics: Map<Element, BeforeAncestorMetric> | null | undefined,
  siteRule: SiteRule | null = null,
  rec: ClampTargetRecord | null = null,
): UnlockAction[] {
  const actions: UnlockAction[] = [];
  if (!beforeMetrics?.size || typeof getComputedStyle !== "function") return actions;
  if (siteRule?.mixedMode?.enable === false) return actions;
  const wrapperRect =
    mode === "dual" && rec?.wrapper?.isConnected && typeof rec.wrapper.getBoundingClientRect === "function"
      ? rec.wrapper.getBoundingClientRect()
      : null;
  for (const [cur, info] of beforeMetrics.entries()) {
    if (!cur?.isConnected) continue;
    if (info.clamped) {
      const shouldUnlockClamp =
        mode === "dual" ||
        (!info.hadOverflow && cur.clientHeight > 0 && cur.scrollHeight > cur.clientHeight + 2);
      if (shouldUnlockClamp) {
        actions.push({ el: cur, attr: "data-bf-clamp-unlocked" });
      }
    }
    if (
      info.nowrapClippedCss &&
      (mode === "dual" || !info.hadHorizOverflow) &&
      cur.clientWidth >= 24 &&
      cur.clientWidth <= 900 &&
      cur.scrollWidth > cur.clientWidth + 2 &&
      !cur.closest?.("pre, code")
    ) {
      actions.push({ el: cur, attr: "data-bf-nowrap-unlocked" });
    }
    if (
      info.overflowClippedCss &&
      cur.clientHeight > 0 &&
      cur.clientHeight <= 260 &&
      !(info.position === "absolute" && cur.clientWidth < 40) &&
      !cur.querySelector?.("video, canvas, iframe")
    ) {
      const newlyOverflowed = !info.hadOverflow && cur.scrollHeight > cur.clientHeight + 2;
      const grewFurtherInDual =
        mode === "dual" &&
        cur.scrollHeight > Math.max(cur.clientHeight, info.beforeScrollHeight || 0) + 4;
      const wrapperClippedBelow = Boolean(
        wrapperRect &&
          wrapperRect.height > 0 &&
          cur.scrollHeight > cur.clientHeight + 2 &&
          typeof cur.getBoundingClientRect === "function" &&
          wrapperRect.bottom > cur.getBoundingClientRect().bottom + 2,
      );
      if (newlyOverflowed || grewFurtherInDual || wrapperClippedBelow) {
        actions.push({ el: cur, attr: "data-bf-height-unlocked" });
      }
    }
  }
  return actions;
}
