/**
 * Layout Unlocker & Width-Aware ResizeObserver Controller.
 * Extracted from `content/translator.js` to isolate CSS clipping measurement,
 * batched rAF unlock writes, and responsive re-evaluation from translation orchestration.
 */

const STOP_ANCESTOR_TAGS = new Set(["BODY", "HTML", "MAIN", "NAV", "ASIDE", "HEADER", "FOOTER"]);

export function clearClampTargets(rec) {
  if (rec?.clampTargets?.length) {
    for (const item of rec.clampTargets) {
      if (item?.el?.isConnected) {
        item.el.removeAttribute(item.attr);
      } else if (item?.isConnected) {
        item.removeAttribute("data-bf-clamp-unlocked");
        item.removeAttribute("data-bf-height-unlocked");
        item.removeAttribute("data-bf-nowrap-unlocked");
      }
    }
    rec.clampTargets = null;
  }
  if (rec?.el?.isConnected) {
    rec.el.removeAttribute("data-bf-clamp-unlocked");
    rec.el.removeAttribute("data-bf-height-unlocked");
    rec.el.removeAttribute("data-bf-nowrap-unlocked");
  }
}

export function measureAncestorsBefore(el, siteRule = null, styleCache = null) {
  const metrics = new Map();
  if (!el || typeof getComputedStyle !== "function") return metrics;
  if (siteRule?.mixedMode?.enable === false) return metrics;
  let cur = el;
  for (let depth = 0; depth < 5 && cur && cur.nodeType === 1 && !STOP_ANCESTOR_TAGS.has(cur.tagName); depth++) {
    try {
      let cs = styleCache ? styleCache.get(cur) : null;
      if (!cs) {
        cs = getComputedStyle(cur);
        if (styleCache && cs) styleCache.set(cur, cs);
      }
      const clampRaw = cs.webkitLineClamp || cs.lineClamp || "";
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
    const next = cur.parentElement;
    if (next) {
      cur = next;
    } else {
      const rn = cur.getRootNode?.();
      cur = rn?.host && rn.host.nodeType === 1 ? rn.host : null;
    }
  }
  return metrics;
}

export function collectUnlockActions(mode, beforeMetrics, siteRule = null, rec = null) {
  const actions = [];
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
