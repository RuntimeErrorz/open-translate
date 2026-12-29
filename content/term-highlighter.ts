/**
 * AI Refined Glossary Term Highlighter.
 * Extracted from `content/translator.js` with pre-compiled term regexes,
 * safe parent-identity undo checks, and i18n tooltip support.
 */

import { t } from "../shared/i18n.ts";

const SKIP_HIGHLIGHT_TAGS = new Set(["CODE", "PRE", "KBD", "VAR", "SCRIPT", "STYLE", "BUTTON"]);

interface UndoOp {
  parent: Node;
  origNode: Text;
  inserted: ChildNode[];
}

interface CompiledTermEntry {
  src: string;
  tgt: string;
  targetStr: string;
  srcRegex: RegExp | null;
  tooltip: string;
}

export interface TermHighlightResult {
  count: number;
  undo: () => void;
}

function escapeTermRegExp(str: unknown): string {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTermTooltip(src: string, tgt: string): string {
  const key = "translator.termTooltip";
  const localized = t(key, { src, tgt });
  return localized && localized !== key ? localized : `术语对照：${src} → ${tgt}`;
}

/**
 * Highlight extracted AI Refined glossary terms inside a translated container node.
 * Returns `{ count, undo }` where `undo()` losslessly restores original TextNodes.
 */
export function applyTermHighlightsToElement(
  container: Element | null | undefined,
  terms: Record<string, string> | null | undefined = {},
): TermHighlightResult {
  const undoOps: UndoOp[] = [];
  const undo = (): void => {
    for (let i = undoOps.length - 1; i >= 0; i--) {
      const { parent, origNode, inserted } = undoOps[i];
      if (!parent || !inserted[0]?.isConnected || inserted[0].parentNode !== parent) continue;
      parent.insertBefore(origNode, inserted[0]);
      for (const n of inserted) n.remove();
    }
    undoOps.length = 0;
  };
  if (!container || !terms || typeof terms !== "object") return { count: 0, undo };

  // Pre-compile term matchers once before walking the subtree
  const compiledEntries: CompiledTermEntry[] = Object.entries(terms)
    .filter(([src, tgt]) => src && tgt && String(tgt).trim().length >= 2)
    .sort((a, b) => String(b[1]).length - String(a[1]).length)
    .map(([src, tgt]) => {
      const srcStr = String(src);
      const srcTrim = srcStr.trim();
      const targetStr = String(tgt).trim();
      let srcRegex: RegExp | null = null;
      if (srcTrim.length >= 3) {
        const isAsciiWord = /^[A-Za-z0-9]/.test(srcTrim) && /[A-Za-z0-9]$/.test(srcTrim);
        srcRegex = new RegExp(
          isAsciiWord ? `(?<![A-Za-z0-9_])${escapeTermRegExp(srcTrim)}(?![A-Za-z0-9_])` : escapeTermRegExp(srcTrim),
          "i",
        );
      }
      return {
        src: srcStr,
        tgt: String(tgt),
        targetStr,
        srcRegex,
        tooltip: buildTermTooltip(srcStr, tgt),
      };
    });

  if (!compiledEntries.length) return { count: 0, undo };

  const doc = container.ownerDocument || document;
  const highlightedOnce = new Set<string>();
  let count = 0;

  const walk = (node: Node | null): void => {
    if (!node) return;
    if (node.nodeType === 1) {
      const el = node as Element;
      const tag = String(el.tagName || "").toUpperCase();
      if (
        el.classList?.contains("bf-term-highlight") ||
        el.classList?.contains("notranslate") ||
        el.getAttribute?.("translate") === "no" ||
        SKIP_HIGHLIGHT_TAGS.has(tag)
      ) {
        return;
      }
      for (const child of Array.from(el.childNodes)) walk(child);
      return;
    }
    if (node.nodeType !== 3) return;
    const textNode = node as Text;
    const text = textNode.nodeValue || "";
    if (text.trim().length < 2) return;

    for (const entry of compiledEntries) {
      if (highlightedOnce.has(entry.targetStr)) continue;
      let matched = "";
      let idx = text.indexOf(entry.targetStr);
      if (idx >= 0) {
        matched = entry.targetStr;
      } else if (entry.srcRegex) {
        const m = entry.srcRegex.exec(text);
        if (m) {
          idx = m.index;
          matched = m[0];
        }
      }
      if (idx < 0 || !matched || !textNode.parentNode) continue;

      const parent = textNode.parentNode;
      const before = text.slice(0, idx);
      const after = text.slice(idx + matched.length);
      const inserted: ChildNode[] = [];
      let beforeNode: Text | null = null;
      let afterNode: Text | null = null;
      if (before) {
        beforeNode = doc.createTextNode(before);
        inserted.push(beforeNode);
      }
      const span = doc.createElement("span");
      span.className = "bf-term-highlight";
      span.setAttribute("data-term", entry.src);
      span.title = entry.tooltip;
      span.textContent = matched;
      inserted.push(span);
      if (after) {
        afterNode = doc.createTextNode(after);
        inserted.push(afterNode);
      }

      const frag = doc.createDocumentFragment();
      for (const n of inserted) frag.appendChild(n);
      parent.replaceChild(frag, textNode);
      undoOps.push({ parent, origNode: textNode, inserted });
      highlightedOnce.add(entry.targetStr);
      count += 1;
      if (beforeNode) walk(beforeNode);
      if (afterNode) walk(afterNode);
      break;
    }
  };

  walk(container);
  return { count, undo };
}
