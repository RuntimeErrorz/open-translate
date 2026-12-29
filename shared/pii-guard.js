/**
 * Local PII Privacy Guard (inspired by OneAIFW architecture).
 * Masks emails, API keys/tokens, phone numbers, credit cards, national IDs,
 * and IPv4 addresses locally before text leaves the browser, then restores them
 * deterministically into translated output.
 */

const VERSION_PREFIX_RE = /(?:^|[\s([{"'])(?:v|ver|version|release|node|chrome|safari|firefox|edge|python|ios|android|macos|windows)\s*\.?\s*$/i;

const PII_RULES = [
  {
    type: "KEY",
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{16,})\b/g,
  },
  {
    type: "EMAIL",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    type: "IPV4",
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|1?\d\d?)\b/g,
    validate: (m, offset, fullStr) => {
      // Avoid masking software version numbers like "Version 1.2.3.4", "v18.19.0.1", "Node 20.10.0.1"
      const prefix = fullStr.slice(Math.max(0, offset - 16), offset);
      if (VERSION_PREFIX_RE.test(prefix)) return false;
      if (/^0\./.test(m)) return false;
      return true;
    },
  },
  {
    type: "CARD",
    regex: /\b\d(?:[ -]?\d){12,18}\b/g,
    validate: (m, offset, fullStr) => {
      // Avoid stealing international phone numbers like "+86 138-1234-5678"
      if (offset > 0 && fullStr[offset - 1] === "+") return false;
      const digits = m.replace(/\D/g, "");
      if (digits.length < 13 || digits.length > 19) return false;
      // Luhn checksum check to prevent masking normal numbers
      let sum = 0;
      let alt = false;
      for (let i = digits.length - 1; i >= 0; i--) {
        let n = Number(digits[i]);
        if (alt) {
          n *= 2;
          if (n > 9) n -= 9;
        }
        sum += n;
        alt = !alt;
      }
      return sum % 10 === 0;
    },
  },
  {
    type: "ID",
    regex: /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
  },
  {
    type: "PHONE",
    regex: /(?<![/\w.])(?:\+\d{1,3}[-.\s]?|\b)(?:\(?\d{2,4}\)?[-.\s]?)\d{3,4}[-.\s]?\d{4}\b(?![/\w])/g,
    validate: (m, offset, fullStr) => {
      const digits = m.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) return false;
      // Reject bare unformatted 10-15 digit IDs/timestamps unless formatted with +/separators or CN mobile 1[3-9]xxxxxxxxx
      const hasSeparatorOrPlus = /[+\-.\s()]/.test(m);
      if (!hasSeparatorOrPlus && !/^1[3-9]\d{9}$/.test(digits)) return false;
      // Avoid URL path segments
      const before = fullStr.slice(Math.max(0, offset - 8), offset);
      if (before.includes("://")) return false;
      return true;
    },
  },
];

export function maskPiiText(text) {
  if (!text || typeof text !== "string") {
    return { maskedText: text || "", tokens: [] };
  }
  const tokens = [];
  let result = text;
  // Advance counter past any pre-existing [[PII_*_N]] token in input to prevent placeholder collision
  let counter = 0;
  for (const existing of text.matchAll(/\[\[PII_[A-Z0-9]+_(\d+)\]\]/gi)) {
    const n = Number(existing[1]);
    if (Number.isFinite(n) && n >= counter) counter = n + 1;
  }

  for (const rule of PII_RULES) {
    result = result.replace(rule.regex, (match, offset, fullStr) => {
      if (rule.validate && !rule.validate(match, offset, fullStr)) return match;
      const placeholder = `[[PII_${rule.type}_${counter++}]]`;
      tokens.push({ placeholder, original: match, type: rule.type });
      return placeholder;
    });
  }

  return { maskedText: result, tokens };
}

export function restorePiiText(translatedText, tokens) {
  if (!translatedText || !tokens?.length) return translatedText;
  let output = translatedText;
  for (const { placeholder, original } of tokens) {
    if (output.includes(placeholder)) {
      output = output.split(placeholder).join(original);
    } else {
      // Tolerate MT/LLM spacing, underscore->space/hyphen, case, or single/full-width bracket mutations
      const inner = placeholder.slice(2, -2).replace(/_/g, "[_\\s-]+");
      const fuzzy = new RegExp(`(?:\\[|［|【){1,2}\\s*${inner}\\s*(?:\\]|］|】){1,2}`, "gi");
      output = output.replace(fuzzy, () => original);
    }
  }
  return output;
}

export function maskPiiBatch(texts) {
  const maskedTexts = [];
  const tokenLists = [];
  for (const t of texts) {
    const { maskedText, tokens } = maskPiiText(t);
    maskedTexts.push(maskedText);
    tokenLists.push(tokens);
  }
  return { maskedTexts, tokenLists };
}

export function restorePiiBatch(translatedTexts, tokenLists) {
  return translatedTexts.map((t, i) => restorePiiText(t, tokenLists[i]));
}
