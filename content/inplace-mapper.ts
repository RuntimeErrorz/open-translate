/**
 * Token-Level Structural In-Place TextNode Mapper (inspired by Immersive Translate's Xye/lrt/Fv).
 * Maps translated rich DOM fragments back onto the exact original DOM TextNodes so
 * <a>, <strong>, <code>, <img>, <svg>, flex/grid containers, CSS classes, and JS event
 * listeners remain 100% untouched in Translation-Only mode.
 */

import {
  WRAPPER_CLASS,
  collectElementTextNodes,
  decodeHtmlEntitiesText,
  renderTranslatedIntoFragment,
  stripPlaceholderTags,
} from "./dom-walker.ts";
import type { CollectTextNodesOptions } from "./inline-run-splitter.ts";
import type { TagMapSpec } from "./inline-serializer.ts";

export interface TextNodePair {
  source: Text;
  target: Text | null;
}

export interface PairTextNodesResult {
  ok: boolean;
  pairs: TextNodePair[];
  reason?: string;
}

export interface InPlaceBackupItem {
  node: Text;
  original: string;
  mapped: string;
}

export interface InPlaceHiddenOriginal {
  el: HTMLElement;
  prevDisplay: string;
  prevDisplayPriority: string;
}

export interface InPlaceBackup {
  items: InPlaceBackupItem[];
  hiddenOriginals: InPlaceHiddenOriginal[];
  prevLang: string | null;
  fallbackWrapper: HTMLElement | null;
  addedTranslationOnlyAttr: boolean;
  mode: "inplace" | "structural-inplace" | "fallback-inline";
}

export interface InPlaceFilterOptions {
  precollectedSourceNodes?: Text[];
  excludeSelectors?: readonly string[];
  stayOriginalSelectors?: readonly string[];
  skipLayoutReads?: boolean;
}

const RTL_LANGS = new Set(["ar", "he", "fa", "ur"]);

function isEllipsisOrNbsp(node: Text): boolean {
  const val = node.nodeValue || "";
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (/^(?:\.|\u2026|\u22EF|\u3002|\u00B7|\u2022|\uFE19){3,}$/.test(trimmed)) return true;
  return false;
}

function isMention(str: unknown): boolean {
  return String(str || "").trim().startsWith("@");
}

function preserveEdgeAndNewlines(original: string, replacement: string): string {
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

export function collectCleanTextNodes(root: Element, opts: CollectTextNodesOptions = {}): Text[] {
  const nodes = collectElementTextNodes(root, opts);
  while (nodes.length && isEllipsisOrNbsp(nodes[nodes.length - 1])) {
    nodes.pop();
  }
  return nodes;
}

function elementSignature(el: Element | null | undefined): string {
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

function textNodeIndexInParent(textNode: Text): number {
  const parent = textNode?.parentElement;
  if (!parent) return 0;
  let tidx = 0;
  for (const child of parent.childNodes || []) {
    if (child === textNode) break;
    if (child.nodeType === 3 && (child.nodeValue || "").trim().length > 0) tidx += 1;
  }
  return tidx;
}

function textNodeSignature(textNode: Text, rootBoundary: Element): string {
  const parent = textNode.parentElement;
  if (!parent || parent === rootBoundary) return "self";
  const parentSig = elementSignature(parent);
  const tidx = textNodeIndexInParent(textNode);
  return `${parentSig}|tidx:${tidx}`;
}

function hasLengthOrderInversion(pairs: readonly TextNodePair[]): boolean {
  const activePairs = pairs.filter((p): p is { source: Text; target: Text } => p.target !== null);
  if (activePairs.length < 2) return false;
  const sLens = activePairs.map((p) => (p.source.nodeValue || "").trim().length);
  const tLens = activePairs.map((p) => (p.target.nodeValue || "").trim().length);
  for (let i = 0; i < activePairs.length; i++) {
    for (let j = i + 1; j < activePairs.length; j++) {
      const sDiff = sLens[i] - sLens[j];
      const tDiff = tLens[i] - tLens[j];
      const sThresh = Math.max(Math.max(sLens[i], sLens[j]) * 0.4, 15);
      const tThresh = Math.max(Math.max(tLens[i], tLens[j]) * 0.4, 15);
      if (Math.abs(sDiff) > sThresh && Math.abs(tDiff) > tThresh && Math.sign(sDiff) !== Math.sign(tDiff)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Structural pairing with Exact Original-Element Identity + Length-Order Inversion Guard
 * (surpasses Immersive Translate's `lrt` when stayOriginal/emote/media siblings sit between inline spans).
 */
export function pairTextNodesStructurally(
  sourceNodes: readonly Text[],
  targetNodes: readonly Text[],
  sourceRoot: Element,
  targetRoot: Element,
  targetToOriginalEl: WeakMap<Element, Element> | null = null,
): PairTextNodesResult {
  if (!sourceNodes.length || !targetNodes.length || targetNodes.length > sourceNodes.length) {
    return { ok: false, pairs: [], reason: "count-mismatch" };
  }

  const matchedByTarget = new Map<Text, Text>();
  const usedSources = new Set<Text>();

  // Pass 0: Exact original-element identity match via tagMap (never confused by emotes/mentions/stayOriginal siblings)
  if (targetToOriginalEl) {
    const targetOrigMap = new Map<Text, Element>();
    const origElSet = new Set<Element>();
    for (const t of targetNodes) {
      let cur = t.parentElement;
      while (cur && cur !== targetRoot) {
        const mapped = targetToOriginalEl.get(cur);
        if (mapped) {
          targetOrigMap.set(t, mapped);
          origElSet.add(mapped);
          break;
        }
        cur = cur.parentElement;
      }
    }
    if (origElSet.size > 0) {
      const byOrigEl = new Map<Element, Text[]>();
      for (const s of sourceNodes) {
        let cur = s.parentElement;
        while (cur && cur !== sourceRoot) {
          if (origElSet.has(cur)) {
            const list = byOrigEl.get(cur) || [];
            list.push(s);
            byOrigEl.set(cur, list);
            break;
          }
          cur = cur.parentElement;
        }
      }
      for (const t of targetNodes) {
        const origParent = targetOrigMap.get(t);
        if (!origParent) continue;
        const bucket = byOrigEl.get(origParent);
        if (bucket && bucket.length > 0) {
          const s = bucket.shift()!;
          matchedByTarget.set(t, s);
          usedSources.add(s);
        }
      }
    }
  }

  // Pass 1: Semantic structural signature match (parent tag + href/role + text index, preserving reading order)
  const sigBuckets = new Map<string, Text[]>();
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
      const s = bucket.shift()!;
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
    const pairs: TextNodePair[] = [];
    for (const t of targetNodes) {
      const s = matchedByTarget.get(t) || remainingRootSources.shift();
      if (!s) return { ok: false, pairs: [], reason: "unmatched-target" };
      pairs.push({ source: s, target: t });
    }
    for (const surplus of remainingRootSources) {
      pairs.push({ source: surplus, target: null });
    }
    if (hasLengthOrderInversion(pairs)) {
      return { ok: false, pairs: [], reason: "length-order-inversion" };
    }
    return { ok: true, pairs };
  }

  // Pass 2: Remaining unpaired nodes in reading order
  const remainingSources = sourceNodes.filter((s) => !usedSources.has(s));
  const pairs: TextNodePair[] = [];
  for (const t of targetNodes) {
    const s = matchedByTarget.get(t) || remainingSources.shift();
    if (!s) return { ok: false, pairs: [], reason: "unmatched-target" };
    pairs.push({ source: s, target: t });
  }

  if (hasLengthOrderInversion(pairs)) {
    return { ok: false, pairs: [], reason: "length-order-inversion" };
  }

  return { ok: true, pairs };
}

function stripTags(str: unknown, hasTagMap = false): string {
  return stripPlaceholderTags(str, { hasTagMap });
}

function buildSourceOrderMap(
  root: Element,
  sourceNodes: readonly Text[],
  stayOriginalEls: Set<Element>,
): Map<Node, number> {
  const sourceNodeSet = new Set<Node>(sourceNodes);
  const orderMap = new Map<Node, number>();
  let ord = 0;
  const walk = (node: Node | null): void => {
    if (!node) return;
    if (stayOriginalEls.has(node as Element)) {
      orderMap.set(node, ord++);
      return;
    }
    if (node.nodeType === 3) {
      if (sourceNodeSet.has(node)) {
        orderMap.set(node, ord++);
      }
      return;
    }
    if (node.nodeType === 1) {
      for (const ch of node.childNodes || []) walk(ch);
    }
  };
  walk(root);
  return orderMap;
}

function isStayOriginalReorderedInStructuralMap(
  el: Element,
  sourceNodes: readonly Text[],
  pairs: readonly TextNodePair[],
  tempContainer: Element,
  stayMarkerToOrigEl: Map<Node, Element>,
  stayOriginalEls: Set<Element>,
): boolean {
  if (!stayMarkerToOrigEl.size) return false;
  const sourceOrder = buildSourceOrderMap(el, sourceNodes, stayOriginalEls);
  const targetToSource = new Map<Text, Text>();
  for (const { source, target } of pairs) {
    if (target && (target.nodeValue || "").trim().length > 0) {
      targetToSource.set(target, source);
    }
  }

  const targetSeq: Array<{ ord: number; isStay: boolean }> = [];
  const walkTarget = (node: Node | null): void => {
    if (!node) return;
    const stayOrig = stayMarkerToOrigEl.get(node);
    if (stayOrig) {
      const ord = sourceOrder.get(stayOrig);
      if (ord !== undefined) targetSeq.push({ ord, isStay: true });
      return;
    }
    if (node.nodeType === 3) {
      const src = targetToSource.get(node as Text);
      if (src) {
        const ord = sourceOrder.get(src);
        if (ord !== undefined) targetSeq.push({ ord, isStay: false });
      }
      return;
    }
    if (node.nodeType === 1) {
      for (const ch of node.childNodes || []) walkTarget(ch);
    }
  };
  walkTarget(tempContainer);

  for (let i = 0; i < targetSeq.length; i++) {
    if (!targetSeq[i].isStay) continue;
    const stayOrd = targetSeq[i].ord;
    for (let j = 0; j < i; j++) {
      if (targetSeq[j].ord > stayOrd) return true;
    }
    for (let j = i + 1; j < targetSeq.length; j++) {
      if (targetSeq[j].ord < stayOrd) return true;
    }
  }
  return false;
}

/**
 * Applies zero-destruction in-place TextNode replacement on `el`.
 * 1) Fast path for 1 TextNode
 * 2) Token-level structural TextNode pairing for rich inline HTML (`<a>`, `<strong>`, `<code>`)
 * 3) Safe fallback (clears only original TextNodes, never touches `<img>`/`<svg>`, inserts rich fragment)
 */
export function applyInPlaceTextReplacement(
  el: Element,
  translatedText: string,
  tagMap: TagMapSpec[] | null | undefined,
  targetLang: string,
  doc: Document = globalThis.document,
  filterOpts: InPlaceFilterOptions = {},
): InPlaceBackup {
  const sourceNodes = Array.isArray(filterOpts.precollectedSourceNodes)
    ? filterOpts.precollectedSourceNodes
    : collectCleanTextNodes(el, {
        checkVisibility: el?.isConnected !== false,
        excludeSelectors: filterOpts.excludeSelectors || [],
        stayOriginalSelectors: filterOpts.stayOriginalSelectors || [],
        skipLayoutReads: Boolean(filterOpts.skipLayoutReads),
      });
  const hasTagMap = Boolean(tagMap && tagMap.length > 0);
  const stripped = stripTags(translatedText, hasTagMap).trim();
  const plainTranslated = hasTagMap ? decodeHtmlEntitiesText(stripped) : stripped;
  const prevLang = el.hasAttribute("lang") ? el.getAttribute("lang") : null;
  const backup: InPlaceBackup = {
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

  // Fast Path: single meaningful TextNode (covers links, navs, table cells, dates, cards, headings).
  // Skip fast path if ANY stayOriginal inline tag (e.g. <code>) exists AND was reordered by translation.
  const stayOriginalIndices: number[] = [];
  const stayOriginalEls = new Set<Element>();
  if (Array.isArray(tagMap)) {
    for (let i = 0; i < tagMap.length; i++) {
      if (tagMap[i]?.stayOriginal) {
        stayOriginalIndices.push(i);
        if (tagMap[i].originalEl) stayOriginalEls.add(tagMap[i].originalEl!);
      }
    }
  }
  const hasStayOriginal = stayOriginalIndices.length > 0;
  let stayOriginalReordered = false;
  if (sourceNodes.length === 1 && hasStayOriginal && typeof translatedText === "string") {
    const node = sourceNodes[0];
    const sourceOrder = buildSourceOrderMap(el, sourceNodes, stayOriginalEls);
    const nodeOrd = sourceOrder.get(node);
    const matchedStayPositions: Array<{ pos: number; ord: number | undefined }> = [];
    for (const stayIdx of stayOriginalIndices) {
      const stayEl = tagMap![stayIdx]?.originalEl;
      let stayAfterInSource = false;
      let stayBeforeInSource = false;
      if (stayEl && sourceOrder.has(stayEl) && nodeOrd !== undefined) {
        const stayOrd = sourceOrder.get(stayEl)!;
        stayAfterInSource = stayOrd > nodeOrd;
        stayBeforeInSource = stayOrd < nodeOrd;
      } else if (stayEl && typeof node.compareDocumentPosition === "function") {
        const origPos = node.compareDocumentPosition(stayEl);
        stayAfterInSource = Boolean(origPos & 4); // Node.DOCUMENT_POSITION_FOLLOWING
        stayBeforeInSource = Boolean(origPos & 2); // Node.DOCUMENT_POSITION_PRECEDING
      }
      const markerRe = new RegExp(`<span\\b[^>]*\\bid\\s*=\\s*["']?\\s*${stayIdx}\\s*["']?[^>]*>(?:<\\/span\\s*>)?`, "i");
      const m = markerRe.exec(translatedText);
      if (m) {
        matchedStayPositions.push({ pos: m.index, ord: stayEl ? sourceOrder.get(stayEl) : undefined });
        const beforeText = stripTags(translatedText.slice(0, m.index), true).trim();
        const afterText = stripTags(translatedText.slice(m.index + m[0].length), true).trim();
        if (
          (beforeText && afterText) ||
          (stayAfterInSource && !beforeText && afterText) ||
          (stayBeforeInSource && beforeText && !afterText)
        ) {
          stayOriginalReordered = true;
          break;
        }
      }
    }
    if (!stayOriginalReordered && matchedStayPositions.length >= 2) {
      matchedStayPositions.sort((a, b) => a.pos - b.pos);
      for (let i = 1; i < matchedStayPositions.length; i++) {
        const prevOrd = matchedStayPositions[i - 1].ord;
        const curOrd = matchedStayPositions[i].ord;
        if (prevOrd !== undefined && curOrd !== undefined && curOrd < prevOrd) {
          stayOriginalReordered = true;
          break;
        }
      }
    }
  }

  if (sourceNodes.length === 1 && !stayOriginalReordered) {
    const node = sourceNodes[0];
    const orig = node.nodeValue || "";
    const parentSig = elementSignature(node.parentElement);
    if (parentSig.includes("href:") && isMention(orig) && !isMention(plainTranslated)) {
      return backup;
    }
    if (targetLang) el.setAttribute("lang", targetLang);
    if (!el.hasAttribute("data-bf-translation-only")) {
      el.setAttribute("data-bf-translation-only", "1");
      backup.addedTranslationOnlyAttr = true;
    }
    const nextVal = preserveEdgeAndNewlines(orig, plainTranslated);
    node.nodeValue = nextVal;
    backup.items.push({ node, original: orig, mapped: nextVal });
    return backup;
  }

  if (targetLang) el.setAttribute("lang", targetLang);
  if (!el.hasAttribute("data-bf-translation-only")) {
    el.setAttribute("data-bf-translation-only", "1");
    backup.addedTranslationOnlyAttr = true;
  }

  // Token-Level Structural Mapping for multi-node / rich inline elements
  if (sourceNodes.length > 1 && tagMap && tagMap.length > 0 && doc?.createElement) {
    const targetToOriginalEl = new WeakMap<Element, Element>();
    const stayMarkerToOrigEl = new Map<Node, Element>();
    const tempContainer = doc.createElement("div");
    tempContainer.appendChild(
      renderTranslatedIntoFragment(translatedText, tagMap, doc, {
        skipStayOriginal: true,
        onElementCreated: (createdEl, spec) => {
          if (spec?.originalEl) targetToOriginalEl.set(createdEl, spec.originalEl);
        },
        onStayOriginalSkipped: hasStayOriginal
          ? (parentNode, spec) => {
              if (!spec?.originalEl) return;
              const marker = doc.createElement("span");
              stayMarkerToOrigEl.set(marker, spec.originalEl);
              parentNode.appendChild(marker);
            }
          : null,
      })
    );
    const targetNodes = collectCleanTextNodes(tempContainer, { checkVisibility: false });

    const paired = pairTextNodesStructurally(sourceNodes, targetNodes, el, tempContainer, targetToOriginalEl);
    if (
      paired.ok &&
      (!hasStayOriginal ||
        !isStayOriginalReorderedInStructuralMap(
          el,
          sourceNodes,
          paired.pairs,
          tempContainer,
          stayMarkerToOrigEl,
          stayOriginalEls,
        ))
    ) {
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
      const sourceSet = new Set<Text>(sourceNodes);
      const rawBuckets: Text[][] = [[]];
      let visited = 0;
      const collectBuckets = (node: Node): void => {
        const children = node.childNodes;
        if (!children || typeof children[Symbol.iterator] !== "function") return;
        for (const child of children) {
          if (child.nodeType === 3) {
            if (sourceSet.has(child as Text)) {
              rawBuckets[rawBuckets.length - 1].push(child as Text);
              visited += 1;
            }
          } else if (child.nodeType === 1) {
            if (String((child as Element).tagName || "").toUpperCase() === "BR") {
              if (rawBuckets[rawBuckets.length - 1].length > 0) rawBuckets.push([]);
            } else {
              collectBuckets(child);
            }
          }
        }
      };
      collectBuckets(el);
      const lineBuckets =
        visited === sourceNodes.length
          ? rawBuckets.filter((b) => b.length > 0)
          : sourceNodes.map((n) => [n]);

      if (lineBuckets.length > 1) {
        for (let i = 0; i < lineBuckets.length; i++) {
          const bucket = lineBuckets[i];
          const primary = bucket[0];
          const orig = primary.nodeValue || "";
          let nextVal = "";
          if (i < lineBuckets.length - 1) {
            nextVal = i < translatedLines.length ? preserveEdgeAndNewlines(orig, translatedLines[i]) : "";
          } else if (i < translatedLines.length) {
            nextVal = preserveEdgeAndNewlines(orig, translatedLines.slice(i).join(" "));
          }
          primary.nodeValue = nextVal;
          backup.items.push({ node: primary, original: orig, mapped: nextVal });
          for (let j = 1; j < bucket.length; j++) {
            const extra = bucket[j];
            backup.items.push({ node: extra, original: extra.nodeValue || "", mapped: "" });
            extra.nodeValue = "";
          }
        }
        return backup;
      }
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
  const hiddenSet = new Set<HTMLElement>();
  for (const spec of tagMap || []) {
    const origEl = spec?.originalEl as HTMLElement | undefined;
    if (!origEl || !origEl.style || origEl.isConnected === false || hiddenSet.has(origEl)) continue;
    if (!spec.stayOriginal && origEl.querySelector?.("img, svg, picture, video, canvas, iframe, input, button")) {
      continue;
    }
    hiddenSet.add(origEl);
    const prevDisplay = origEl.style.getPropertyValue?.("display") ?? (origEl.style.display || "");
    const prevDisplayPriority = origEl.style.getPropertyPriority?.("display") || "";
    backup.hiddenOriginals.push({
      el: origEl,
      prevDisplay,
      prevDisplayPriority,
    });
    if (typeof origEl.style.setProperty === "function") {
      origEl.style.setProperty("display", "none", "important");
    } else {
      origEl.style.display = "none";
    }
  }
  if (doc?.createElement) {
    const wrapper = doc.createElement("font");
    wrapper.className = `notranslate ${WRAPPER_CLASS} bf-translation-only-fallback`;
    wrapper.setAttribute("translate", "no");
    if (targetLang) {
      wrapper.setAttribute("lang", targetLang);
      if (RTL_LANGS.has(String(targetLang).split("-")[0].toLowerCase())) {
        wrapper.setAttribute("dir", "rtl");
      }
    }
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

export function revertInPlaceTextReplacement(
  el: Element | null | undefined,
  backup: InPlaceBackup | null | undefined,
  { preserveHostMutations = false }: { preserveHostMutations?: boolean } = {},
): void {
  if (!backup) return;
  for (const item of backup.items || []) {
    if (!item.node?.isConnected) continue;
    if (preserveHostMutations && item.node.nodeValue !== item.mapped) continue;
    item.node.nodeValue = item.original;
  }
  for (const h of backup.hiddenOriginals || []) {
    if (h.el?.isConnected && h.el.style) {
      if (typeof h.el.style.setProperty === "function") {
        if (h.prevDisplay) h.el.style.setProperty("display", h.prevDisplay, h.prevDisplayPriority || "");
        else h.el.style.removeProperty("display");
      } else {
        h.el.style.display = h.prevDisplay || "";
      }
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
