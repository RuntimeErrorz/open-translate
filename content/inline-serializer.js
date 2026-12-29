/**
 * Rich Inline Tag Placeholder Stripper, HTML Entity Decoder & Fragment Renderer.
 * Extracted from `content/dom-walker.js` for modularity and reuse across walker & inplace-mapper.
 */

export function stripPlaceholderTags(str) {
  return String(str || "")
    .replace(/<span\b[^>]*\bid\s*=\s*["']?[\d\s]+["']?[^>]*>/gi, "")
    .replace(/<\/span\s*>/gi, "")
    .replace(/<a\s+i\s*=\s*["']?[\d\s]+["']?\s*>/gi, "")
    .replace(/<\/a\s*>/gi, "")
    .replace(/<\/?t\s*[\d\s]+>/gi, "");
}

export function escapeHtmlText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function decodeHtmlEntitiesText(str) {
  const s = String(str || "");
  if (!s.includes("&")) return s;
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : _m;
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : _m;
    })
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, "\u00A0")
    .replace(/&amp;/gi, "&");
}

export function renderTranslatedIntoFragment(
  translatedText,
  tagMap,
  doc = globalThis.document,
  { skipStayOriginal = false, onElementCreated = null } = {},
) {
  const frag = doc.createDocumentFragment();
  const text = String(translatedText || "");
  const shouldDecodeEntities = Boolean(tagMap && tagMap.length > 0);
  const decodeChunk = (raw) => {
    const stripped = stripPlaceholderTags(raw);
    return shouldDecodeEntities ? decodeHtmlEntitiesText(stripped) : stripped;
  };
  const tokenRegex = /<span\b[^>]*\bid\s*=\s*["']?\s*(\d+)\s*["']?[^>]*>|<\/span\s*>/gi;

  const stack = [{ node: frag, skipText: false }];
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    const top = stack[stack.length - 1];
    if (match.index > lastIndex && !top.skipText && top.node) {
      const chunk = decodeChunk(text.slice(lastIndex, match.index));
      if (chunk) top.node.appendChild(doc.createTextNode(chunk));
    }
    const rawTag = match[0];
    const isSelfClosing = /\/\s*>$/.test(rawTag);
    if (/^<\/span/i.test(rawTag)) {
      if (stack.length > 1) stack.pop();
    } else {
      const idx = Number(match[1]);
      const spec = tagMap?.[idx];
      if (spec?.stayOriginal) {
        if (!skipStayOriginal && !top.skipText && top.node && spec.originalEl?.cloneNode) {
          const clone = spec.originalEl.cloneNode(true);
          if (clone.nodeType === 1) {
            clone.removeAttribute?.("id");
            clone.querySelectorAll?.("[id]")?.forEach((n) => n.removeAttribute("id"));
          }
          top.node.appendChild(clone);
        }
        if (!isSelfClosing) {
          stack.push({ node: null, skipText: true });
        }
      } else if (spec && !top.skipText && top.node) {
        const el = doc.createElement(spec.tag);
        for (const [k, v] of Object.entries(spec.attrs || {})) {
          el.setAttribute(k, v);
        }
        onElementCreated?.(el, spec);
        top.node.appendChild(el);
        if (!isSelfClosing) {
          stack.push({ node: el, skipText: false });
        }
      } else if (!isSelfClosing) {
        stack.push({ node: top.node, skipText: top.skipText });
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
