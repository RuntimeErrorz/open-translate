/**
 * Token-Level Structural In-Place TextNode Mapper (inspired by Immersive Translate's Xye/lrt/Fv).
 * Maps translated rich DOM fragments back onto the exact original DOM TextNodes so
 * <a>, <strong>, <code>, <img>, <svg>, flex/grid containers, CSS classes, and JS event
 * listeners remain 100% untouched in Translation-Only mode.
 */

import { WRAPPER_CLASS, collectElementTextNodes, renderTranslatedIntoFragment, stripPlaceholderTags } from "./dom-walker.js";

function isEllipsisOrNbsp(node) {
  const val = node.nodeValue || "";
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (/^[\s\u00A0]+$/.test(val) && val.includes("\u00A0")) return true;
  if (/^(?:\.|\u2026|\u22EF|\u3002|\u00B7|\u2022|\uFE19){3,}$/.test(trimmed)) return true;
  return false;
}

function isMention(str) {
  return String(str || "").trim().startsWith("@");
}

function preserveEdgeAndNewlines(original, replacement) {
  const lead = original.match(/^\s*/)?.[0] || "";
  const trail = original.match(/\s*$/)?.[0] || "";
  const core = String(replacement || "").trim();

  if (!original.includes("\n") || core.includes("\n")) {
    return `${lead}${core}${trail}`;
  }
  const parts = original.split(/(\n+)/);
  let placed = false;
  return parts
    .map((p) => {
      if (p.startsWith("\n")) return p;
      if (!placed && p.trim().length > 0) {
        placed = true;
        return preserveEdgeAndNewlines(p, core);
      }
      return placed ? "" : p;
    })
    .join("");
}

export function collectCleanTextNodes(root, opts = {}) {
  const nodes = collectElementTextNodes(root, opts);
  while (nodes.length && isEllipsisOrNbsp(nodes[nodes.length - 1])) {
    nodes.pop();
  }
  return nodes;
}

function elementSignature(el) {
  if (!el || el.nodeType !== 1) return "root";
  const tag = el.tagName.toLowerCase();
  let sig = tag;
  const role = el.getAttribute?.("role");
  if (role) sig += `|role:${role}`;
  if (tag === "a") {
    sig += `|href:${el.getAttribute?.("href") || ""}`;
  }
  if (tag === "button" || tag === "input") {
    const type = el.getAttribute?.("type");
    if (type) sig += `|type:${type}`;
  }
  const aria = el.getAttribute?.("aria-label");
  if (aria) sig += `|aria:${aria}`;
  const title = el.getAttribute?.("title");
  if (title) sig += `|title:${title}`;
  return sig;
}

function textNodeIndexInParent(textNode) {
  const parent = textNode?.parentElement;
  if (!parent) return 0;
  let tidx = 0;
  for (const child of parent.childNodes || []) {
    if (child === textNode) break;
    if (child.nodeType === 3 && (child.nodeValue || "").trim().length > 0) tidx += 1;
  }
  return tidx;
}

function textNodeSignature(textNode, rootBoundary) {
  const parent = textNode.parentElement;
  if (!parent || parent === rootBoundary) return "self";
  const parentSig = elementSignature(parent);
  const tidx = textNodeIndexInParent(textNode);
  return `${parentSig}|tidx:${tidx}`;
}

/**
 * Structural pairing with Exact Original-Element Identity + Length-Order Inversion Guard
 * (surpasses Immersive Translate's `lrt` when stayOriginal/emote/media siblings sit between inline spans).
 */
export function pairTextNodesStructurally(
  sourceNodes,
  targetNodes,
  sourceRoot,
  targetRoot,
  targetToOriginalEl = null,
) {
  if (!sourceNodes.length || !targetNodes.length || targetNodes.length > sourceNodes.length) {
    return { ok: false, pairs: [], reason: "count-mismatch" };
  }

  const matchedByTarget = new Map();
  const usedSources = new Set();

  // Pass 0: Exact original-element identity match via tagMap (never confused by emotes/mentions/stayOriginal siblings)
  if (targetToOriginalEl) {
    const byOrigEl = new Map();
    for (const s of sourceNodes) {
      const parent = s.parentElement;
      if (!parent || parent === sourceRoot) continue;
      const list = byOrigEl.get(parent) || [];
      list.push(s);
      byOrigEl.set(parent, list);
    }
    for (const t of targetNodes) {
      const origParent = t.parentElement ? targetToOriginalEl.get(t.parentElement) : null;
      if (!origParent) continue;
      const bucket = byOrigEl.get(origParent);
      if (bucket && bucket.length > 0) {
        const s = bucket.shift();
        matchedByTarget.set(t, s);
        usedSources.add(s);
      }
    }
  }

  // Pass 1: Semantic structural signature match (parent tag + href/role + text index, preserving reading order)
  const sigBuckets = new Map();
  for (const s of sourceNodes) {
    if (usedSources.has(s)) continue;
    const sig = textNodeSignature(s, sourceRoot);
    const list = sigBuckets.get(sig) || [];
    list.push(s);
    sigBuckets.set(sig, list);
  }

  for (const t of targetNodes) {
    if (matchedByTarget.has(t)) continue;
    const sig = textNodeSignature(t, targetRoot);
    const bucket = sigBuckets.get(sig);
    if (bucket && bucket.length > 0) {
      const s = bucket.shift();
      matchedByTarget.set(t, s);
      usedSources.add(s);
    }
  }

  // When sourceNodes.length > targetNodes.length (e.g. EN->ZH drops/merges a trailing root clause),
  // allow zero-destruction in-place mapping ONLY if every inline-tagged source/target node matched 1-to-1
  // and only surplus root-level bare text nodes need to be blanked.
  if (sourceNodes.length > targetNodes.length) {
    const unmatchedTaggedTarget = targetNodes.some(
      (t) => !matchedByTarget.has(t) && t.parentElement && t.parentElement !== targetRoot,
    );
    const unmatchedTaggedSource = sourceNodes.some(
      (s) => !usedSources.has(s) && s.parentElement && s.parentElement !== sourceRoot,
    );
    if (unmatchedTaggedTarget || unmatchedTaggedSource) {
      return { ok: false, pairs: [], reason: "count-mismatch" };
    }
    const remainingRootSources = sourceNodes.filter((s) => !usedSources.has(s));
    const pairs = [];
    for (const t of targetNodes) {
      const s = matchedByTarget.get(t) || remainingRootSources.shift();
      if (!s) return { ok: false, pairs: [], reason: "unmatched-target" };
      pairs.push({ source: s, target: t });
    }
    for (const surplus of remainingRootSources) {
      pairs.push({ source: surplus, target: null });
    }
    // Check inversion guard on non-empty pairs
    const activePairs = pairs.filter((p) => p.target !== null);
    if (activePairs.length >= 2) {
      const sLens = activePairs.map((p) => (p.source.nodeValue || "").trim().length);
      const tLens = activePairs.map((p) => (p.target.nodeValue || "").trim().length);
      for (let i = 0; i < activePairs.length; i++) {
        for (let j = i + 1; j < activePairs.length; j++) {
          const sDiff = sLens[i] - sLens[j];
          const tDiff = tLens[i] - tLens[j];
          const sThresh = Math.max(Math.max(sLens[i], sLens[j]) * 0.4, 15);
          const tThresh = Math.max(Math.max(tLens[i], tLens[j]) * 0.4, 15);
          if (Math.abs(sDiff) > sThresh && Math.abs(tDiff) > tThresh && Math.sign(sDiff) !== Math.sign(tDiff)) {
            return { ok: false, pairs: [], reason: "length-order-inversion" };
          }
        }
      }
    }
    return { ok: true, pairs };
  }

  // Pass 2: Remaining unpaired nodes in reading order
  const remainingSources = sourceNodes.filter((s) => !usedSources.has(s));
  const pairs = [];
  for (const t of targetNodes) {
    const s = matchedByTarget.get(t) || remainingSources.shift();
    if (!s) return { ok: false, pairs: [], reason: "unmatched-target" };
    pairs.push({ source: s, target: t });
  }

  // Length-Order Inversion Guard: detect when translation drastically swapped unequal phrases across tags
  if (pairs.length >= 2) {
    const sLens = pairs.map((p) => (p.source.nodeValue || "").trim().length);
    const tLens = pairs.map((p) => (p.target.nodeValue || "").trim().length);
    for (let i = 0; i < pairs.length; i++) {
      for (let j = i + 1; j < pairs.length; j++) {
        const sDiff = sLens[i] - sLens[j];
        const tDiff = tLens[i] - tLens[j];
        const sThresh = Math.max(Math.max(sLens[i], sLens[j]) * 0.4, 15);
        const tThresh = Math.max(Math.max(tLens[i], tLens[j]) * 0.4, 15);
        if (Math.abs(sDiff) > sThresh && Math.abs(tDiff) > tThresh && Math.sign(sDiff) !== Math.sign(tDiff)) {
          return { ok: false, pairs: [], reason: "length-order-inversion" };
        }
      }
    }
  }

  return { ok: true, pairs };
}

function stripTags(str) {
  return stripPlaceholderTags(str);
}

/**
 * Applies zero-destruction in-place TextNode replacement on `el`.
 * 1) Fast path for 1 TextNode
 * 2) Token-level structural TextNode pairing for rich inline HTML (`<a>`, `<strong>`, `<code>`)
 * 3) Safe fallback (clears only original TextNodes, never touches `<img>`/`<svg>`, inserts rich fragment)
 */
export function applyInPlaceTextReplacement(
  el,
  translatedText,
  tagMap,
  targetLang,
  doc = globalThis.document,
  filterOpts = {}
) {
  const sourceNodes = Array.isArray(filterOpts.precollectedSourceNodes)
    ? filterOpts.precollectedSourceNodes
    : collectCleanTextNodes(el, {
        checkVisibility: el?.isConnected !== false,
        excludeSelectors: filterOpts.excludeSelectors || [],
        stayOriginalSelectors: filterOpts.stayOriginalSelectors || [],
      });
  const plainTranslated = stripTags(translatedText).trim();
  const prevLang = el.hasAttribute("lang") ? el.getAttribute("lang") : null;
  const backup = {
    items: [],
    hiddenOriginals: [],
    prevLang,
    fallbackWrapper: null,
    addedTranslationOnlyAttr: false,
    mode: "inplace",
  };

  // Safety guard: never wipe an element if there are no visible source text nodes or translation is empty
  if (sourceNodes.length === 0 || !plainTranslated) {
    return backup;
  }

  if (targetLang) el.setAttribute("lang", targetLang);
  if (!el.hasAttribute("data-bf-translation-only")) {
    el.setAttribute("data-bf-translation-only", "1");
    backup.addedTranslationOnlyAttr = true;
  }

  // Fast Path: single meaningful TextNode (covers links, navs, table cells, dates, cards, headings)
  if (sourceNodes.length === 1) {
    const node = sourceNodes[0];
    const orig = node.nodeValue || "";
    const parentSig = elementSignature(node.parentElement);
    if (parentSig.includes("href:") && isMention(orig) && !isMention(plainTranslated)) {
      return backup;
    }
    const nextVal = preserveEdgeAndNewlines(orig, plainTranslated);
    node.nodeValue = nextVal;
    backup.items.push({ node, original: orig, mapped: nextVal });
    return backup;
  }

  // Token-Level Structural Mapping for multi-node / rich inline elements
  if (sourceNodes.length > 1 && tagMap?.length > 0 && doc?.createElement) {
    const targetToOriginalEl = new WeakMap();
    const tempContainer = doc.createElement("div");
    tempContainer.appendChild(
      renderTranslatedIntoFragment(translatedText, tagMap, doc, {
        skipStayOriginal: true,
        onElementCreated: (createdEl, spec) => {
          if (spec?.originalEl) targetToOriginalEl.set(createdEl, spec.originalEl);
        },
      })
    );
    const targetNodes = collectCleanTextNodes(tempContainer, { checkVisibility: false });

    const paired = pairTextNodesStructurally(sourceNodes, targetNodes, el, tempContainer, targetToOriginalEl);
    if (paired.ok) {
      for (const { source, target } of paired.pairs) {
        const orig = source.nodeValue || "";
        if (!target) {
          backup.items.push({ node: source, original: orig, mapped: "" });
          source.nodeValue = "";
          continue;
        }
        const tgtVal = target.nodeValue || "";
        const parentSig = elementSignature(source.parentElement);
        if (parentSig.includes("href:") && isMention(orig) && !isMention(tgtVal)) {
          continue;
        }
        const mapped = preserveEdgeAndNewlines(orig, tgtVal);
        backup.items.push({ node: source, original: orig, mapped });
        source.nodeValue = mapped;
      }
      backup.mode = "structural-inplace";
      return backup;
    }
  }

  // Multi-node plain text (no inline tags): if <br> separates text nodes and translation has lines,
  // distribute lines across existing text nodes so native <br> tags provide line breaks without pre-wrap.
  if (sourceNodes.length > 1 && (!tagMap || tagMap.length === 0)) {
    const hasBr = Boolean(el.querySelector?.("br"));
    const translatedLines =
      hasBr && plainTranslated.includes("\n")
        ? plainTranslated
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : null;

    if (translatedLines && translatedLines.length > 1) {
      for (let i = 0; i < sourceNodes.length; i++) {
        const n = sourceNodes[i];
        const orig = n.nodeValue || "";
        let nextVal = "";
        if (i < sourceNodes.length - 1) {
          nextVal = i < translatedLines.length ? preserveEdgeAndNewlines(orig, translatedLines[i]) : "";
        } else if (i < translatedLines.length) {
          nextVal = preserveEdgeAndNewlines(orig, translatedLines.slice(i).join(" "));
        }
        n.nodeValue = nextVal;
        backup.items.push({ node: n, original: orig, mapped: nextVal });
      }
      return backup;
    }

    const first = sourceNodes[0];
    const origFirst = first.nodeValue || "";
    const nextFirst = preserveEdgeAndNewlines(origFirst, plainTranslated);
    first.nodeValue = nextFirst;
    backup.items.push({ node: first, original: origFirst, mapped: nextFirst });
    for (let i = 1; i < sourceNodes.length; i++) {
      const n = sourceNodes[i];
      backup.items.push({ node: n, original: n.nodeValue || "", mapped: "" });
      n.nodeValue = "";
    }
    return backup;
  }

  // Safe Fallback (when translation inverted/reordered inline tag structure):
  // Blank ONLY original TextNodes (never hiding <img>/<svg>!) and insert restored rich fragment
  for (const n of sourceNodes) {
    backup.items.push({ node: n, original: n.nodeValue || "", mapped: "" });
    n.nodeValue = "";
  }
  // Hide original inline elements cloned into the fallback fragment so styled badges/pills/links
  // never remain as empty ghost boxes before the translated text (never hide containers holding media/controls).
  const hiddenSet = new Set();
  for (const spec of tagMap || []) {
    const origEl = spec?.originalEl;
    if (!origEl || !origEl.style || origEl.isConnected === false || hiddenSet.has(origEl)) continue;
    if (!spec.stayOriginal && origEl.querySelector?.("img, svg, picture, video, canvas, iframe, input, button")) {
      continue;
    }
    hiddenSet.add(origEl);
    backup.hiddenOriginals.push({
      el: origEl,
      prevDisplay: origEl.style.display || "",
    });
    origEl.style.display = "none";
  }
  if (doc?.createElement) {
    const wrapper = doc.createElement("font");
    wrapper.className = `notranslate ${WRAPPER_CLASS} bf-translation-only-fallback`;
    wrapper.setAttribute("translate", "no");
    if (targetLang) wrapper.setAttribute("lang", targetLang);
    const inner = doc.createElement("font");
    inner.className = "bf-translate-inner";
    if (plainTranslated.includes("\n") || String(translatedText || "").includes("\n")) {
      inner.classList.add("bf-preserve-whitespace");
    }
    inner.appendChild(renderTranslatedIntoFragment(translatedText, tagMap, doc));
    wrapper.appendChild(inner);
    el.appendChild(wrapper);
    backup.fallbackWrapper = wrapper;
  }
  backup.mode = "fallback-inline";
  return backup;
}

export function revertInPlaceTextReplacement(el, backup) {
  if (!backup) return;
  for (const item of backup.items || []) {
    if (item.node?.isConnected) {
      item.node.nodeValue = item.original;
    }
  }
  for (const h of backup.hiddenOriginals || []) {
    if (h.el?.isConnected && h.el.style) {
      h.el.style.display = h.prevDisplay;
    }
  }
  if (backup.fallbackWrapper?.isConnected) {
    backup.fallbackWrapper.remove();
  }
  if (el?.isConnected) {
    if (backup.prevLang === null) el.removeAttribute("lang");
    else el.setAttribute("lang", backup.prevLang);
    if (backup.addedTranslationOnlyAttr) {
      el.removeAttribute("data-bf-translation-only");
    }
  }
}
