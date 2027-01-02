/**
 * Rich Inline Tag Placeholder Stripper, HTML Entity Decoder & Fragment Renderer.
 * Extracted from `content/dom-walker.js` for modularity and reuse across walker & inplace-mapper.
 */

const PLACEHOLDER_SPAN_OPEN_RE = /<span\b[^>]*\bid\s*=\s*["']?[\d\s]+["']?[^>]*>/i;
const PLACEHOLDER_A_OPEN_RE = /<a\s+i\s*=\s*["']?[\d\s]+["']?\s*>/i;
const PLACEHOLDER_T_TAG_RE = /<\/?t\s*[\d\s]+>/i;

export interface TagMapStayOriginalSpec {
  stayOriginal: true;
  originalEl: Element;
}

export interface TagMapElementSpec {
  stayOriginal?: false;
  tag: string;
  attrs?: Record<string, string>;
  originalEl?: Element;
}

export type TagMapSpec = TagMapStayOriginalSpec | TagMapElementSpec;

export interface RenderFragmentOptions {
  skipStayOriginal?: boolean;
  onElementCreated?: ((el: Element, spec: TagMapElementSpec) => void) | null;
  onStayOriginalSkipped?: ((parentNode: DocumentFragment | Element, spec: TagMapStayOriginalSpec, idx: number) => void) | null;
}

interface FragmentStackFrame {
  node: DocumentFragment | Element | null;
  skipText: boolean;
  extraSpanDepth: number;
}

export function hasExplicitPlaceholderTags(str: unknown): boolean {
  const s = String(str || "");
  return PLACEHOLDER_SPAN_OPEN_RE.test(s) || PLACEHOLDER_A_OPEN_RE.test(s) || PLACEHOLDER_T_TAG_RE.test(s);
}

export function stripPlaceholderTags(str: unknown, { hasTagMap = false }: { hasTagMap?: boolean } = {}): string {
  let s = String(str || "");
  const hasSpanPlaceholder = hasTagMap || PLACEHOLDER_SPAN_OPEN_RE.test(s);
  const hasAPlaceholder = PLACEHOLDER_A_OPEN_RE.test(s);
  const hasTPlaceholder = PLACEHOLDER_T_TAG_RE.test(s);
  if (!hasSpanPlaceholder && !hasAPlaceholder && !hasTPlaceholder) return s;

  if (hasSpanPlaceholder) {
    s = s
      .replace(/<span\b[^>]*\bid\s*=\s*["']?[\d\s]+["']?[^>]*>/gi, "")
      .replace(/<\/span\s*>/gi, "");
  }
  if (hasAPlaceholder) {
    s = s
      .replace(/<a\s+i\s*=\s*["']?[\d\s]+["']?\s*>/gi, "")
      .replace(/<\/a\s*>/gi, "");
  }
  if (hasTPlaceholder) {
    s = s.replace(/<\/?t\s*[\d\s]+>/gi, "");
  }
  return s;
}

export function escapeHtmlText(str: unknown): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
  amp: "&",
};

export function decodeHtmlEntitiesText(str: unknown): string {
  const s = String(str || "");
  if (!s.includes("&")) return s;
  return s.replace(
    /&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp));/gi,
    (m, hex?: string, dec?: string, named?: string) => {
      if (hex) {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }
      if (dec) {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      }
      if (named) {
        return NAMED_HTML_ENTITIES[named.toLowerCase()] ?? m;
      }
      return m;
    },
  );
}

export function renderTranslatedIntoFragment(
  translatedText: string,
  tagMap: TagMapSpec[] | null | undefined,
  doc: Document = globalThis.document,
  { skipStayOriginal = false, onElementCreated = null, onStayOriginalSkipped = null }: RenderFragmentOptions = {},
): DocumentFragment {
  const frag = doc.createDocumentFragment();
  const text = String(translatedText || "");
  const hasTagMap = Boolean(tagMap && tagMap.length > 0);
  const hasPlaceholders = hasTagMap || hasExplicitPlaceholderTags(text);

  if (!hasPlaceholders) {
    if (text) frag.appendChild(doc.createTextNode(text));
    return frag;
  }

  const decodeChunk = (raw: string): string => {
    const stripped = stripPlaceholderTags(raw, { hasTagMap });
    return hasTagMap ? decodeHtmlEntitiesText(stripped) : stripped;
  };
  const tokenRegex = /<span\b[^>]*\bid\s*=\s*["']?\s*(\d+)\s*["']?[^>]*>|<span\b[^>]*>|<\/span\s*>/gi;

  const stack: FragmentStackFrame[] = [{ node: frag, skipText: false, extraSpanDepth: 0 }];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    const top = stack[stack.length - 1];
    if (match.index > lastIndex && !top.skipText && top.node) {
      const chunk = decodeChunk(text.slice(lastIndex, match.index));
      if (chunk) top.node.appendChild(doc.createTextNode(chunk));
    }
    const rawTag = match[0];
    const isSelfClosing = /\/\s*>$/.test(rawTag);
    if (/^<\/span/i.test(rawTag)) {
      if (top.extraSpanDepth > 0) {
        top.extraSpanDepth -= 1;
      } else if (stack.length > 1) {
        stack.pop();
      }
    } else if (match[1] === undefined) {
      // Non-placeholder <span ...> (e.g., provider-injected wrapper): track nesting depth so its
      // closing </span> never pops a valid tagMap element frame.
      if (!isSelfClosing) {
        top.extraSpanDepth += 1;
      }
    } else {
      const idx = Number(match[1]);
      const spec = tagMap?.[idx];
      if (spec?.stayOriginal) {
        if (!skipStayOriginal && !top.skipText && top.node && spec.originalEl?.cloneNode) {
          const clone = spec.originalEl.cloneNode(true);
          if (clone.nodeType === 1) {
            const cloneEl = clone as Element;
            cloneEl.removeAttribute?.("id");
            cloneEl.querySelectorAll?.("[id]")?.forEach((n) => n.removeAttribute("id"));
          }
          top.node.appendChild(clone);
        } else if (skipStayOriginal && !top.skipText && top.node && typeof onStayOriginalSkipped === "function") {
          onStayOriginalSkipped(top.node, spec, idx);
        }
        if (!isSelfClosing) {
          stack.push({ node: null, skipText: true, extraSpanDepth: 0 });
        }
      } else if (spec && !top.skipText && top.node) {
        const el = doc.createElement(spec.tag);
        for (const [k, v] of Object.entries(spec.attrs || {})) {
          el.setAttribute(k, v);
        }
        onElementCreated?.(el, spec);
        top.node.appendChild(el);
        if (!isSelfClosing) {
          stack.push({ node: el, skipText: false, extraSpanDepth: 0 });
        }
      } else if (!isSelfClosing) {
        stack.push({ node: top.node, skipText: top.skipText, extraSpanDepth: 0 });
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  const tailTop = stack[stack.length - 1];
  if (lastIndex < text.length && !tailTop.skipText && tailTop.node) {
    const tail = decodeChunk(text.slice(lastIndex));
    if (tail) tailTop.node.appendChild(doc.createTextNode(tail));
  }

  return frag;
}
