/**
 * Local PII Privacy Guard (inspired by OneAIFW architecture).
 * Masks emails, API keys/tokens, phone numbers, credit cards, national IDs,
 * and IPv4 addresses locally before text leaves the browser, then restores them
 * deterministically into translated output.
 */

import type { PiiMaskResult, PiiToken } from "./types.ts";

interface PiiRule {
  type: string;
  regex: RegExp;
  validate?: (match: string, offset: number, fullStr: string) => boolean;
}

const VERSION_PREFIX_RE =
  /(?:^|[\s([{"'])(?:v|ver|version|release|node|chrome|safari|firefox|edge|python|ios|android|macos|windows)\s*\.?\s*$/i;
const GB_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2] as const;
const GB_ID_CHECK_CHARS = "10X98765432";

function isValidGb11643Id(id: string): boolean {
  if (!/^[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]$/.test(id)) {
    return false;
  }
  const year = Number(id.slice(6, 10));
  const month = Number(id.slice(10, 12));
  const day = Number(id.slice(12, 14));
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return false;
  }
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += Number(id[i]) * GB_ID_WEIGHTS[i];
  }
  return id[17].toUpperCase() === GB_ID_CHECK_CHARS[sum % 11];
}

const RETINA_ASSET_RE = /@[1-4]x\.(?:png|jpe?g|webp|gif|svg|avif|ico)$/i;

const PII_RULES: readonly PiiRule[] = [
  {
    type: "KEY",
    regex:
      /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pous]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{16,})\b/g,
  },
  {
    type: "EMAIL",
    regex: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,}\b/g,
    validate: (m, offset, fullStr) => {
      if (RETINA_ASSET_RE.test(m)) return false;
      const before = fullStr.slice(Math.max(0, offset - 128), offset);
      const tokenStart = before.search(/\S+$/);
      const tokenPrefix = tokenStart >= 0 ? before.slice(tokenStart) : "";
      const schemeIdx = tokenPrefix.indexOf("://");
      if (schemeIdx >= 0) {
        const afterScheme = tokenPrefix.slice(schemeIdx + 3);
        if (!/[/?#]/.test(afterScheme)) return false;
      }
      return true;
    },
  },
  {
    type: "IPV4",
    regex: /(?<![.\d])(?:(?:25[0-5]|2[0-4]\d|1?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|1?\d\d?)(?![.\d])/g,
    validate: (m, offset, fullStr) => {
      const prefix = fullStr.slice(Math.max(0, offset - 16), offset);
      if (VERSION_PREFIX_RE.test(prefix)) return false;
      if (/^0\./.test(m)) return false;
      if (m.split(".").some((oct) => oct.length > 1 && oct.startsWith("0"))) return false;
      return true;
    },
  },
  {
    type: "ID",
    regex: /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
    validate: (m) => isValidGb11643Id(m),
  },
  {
    type: "CARD",
    regex: /\b\d(?:[ -]?\d){12,18}\b/g,
    validate: (m, offset, fullStr) => {
      if (offset > 0 && fullStr[offset - 1] === "+") return false;
      const digits = m.replace(/\D/g, "");
      if (digits.length < 13 || digits.length > 19) return false;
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
    type: "PHONE",
    regex:
      /(?<![/\w.#-])(?:\+\d{1,3}[-.\s]?(?:\(\d{2,4}\)|\d{2,4})|\(\d{2,4}\)|\b\d{2,4})[-.\s]?\d{3,4}[-.\s]?\d{4}\b(?![/\w])/g,
    validate: (m, offset, fullStr) => {
      const digits = m.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) return false;
      const hasSeparatorOrPlus = /[+\-.\s()]/.test(m);
      if (!hasSeparatorOrPlus && !/^1[3-9]\d{9}$/.test(digits)) return false;
      if (m.includes(".") && !m.startsWith("+") && !/[-\s()]/.test(m)) return false;
      const before = fullStr.slice(Math.max(0, offset - 8), offset);
      if (/#\s*$/.test(before)) return false;
      if (before.includes("://")) return false;
      return true;
    },
  },
];

export function maskPiiText(text: string): PiiMaskResult {
  if (!text || typeof text !== "string") {
    return { maskedText: text || "", tokens: [] };
  }
  const tokens: PiiToken[] = [];
  let result = text;
  let counter = 0;
  for (const existing of text.matchAll(/PII[_\s–—-]+[A-Z0-9]+[_\s–—-]*(\d+)/gi)) {
    const n = Number(existing[1]);
    if (Number.isFinite(n) && n >= counter) counter = n + 1;
  }

  for (const rule of PII_RULES) {
    result = result.replace(rule.regex, (match: string, offset: number, fullStr: string) => {
      if (rule.validate && !rule.validate(match, offset, fullStr)) return match;
      const placeholder = `[[PII_${rule.type}_${counter++}]]`;
      tokens.push({ placeholder, original: match, type: rule.type });
      return placeholder;
    });
  }

  return { maskedText: result, tokens };
}

export function restorePiiText(translatedText: string, tokens?: readonly PiiToken[] | null): string {
  if (!translatedText || !tokens?.length) return translatedText;
  let output = translatedText;
  for (const { placeholder, original } of tokens) {
    if (output.includes(placeholder)) {
      output = output.split(placeholder).join(original);
    } else {
      const inner = placeholder.slice(2, -2).replace(/_/g, "[_\\s–—-]*");
      const fuzzy = new RegExp(`(?:\\[|［|【|\\(|（|「|《){1,2}\\s*${inner}\\s*(?:\\]|］|】|\\)|）|」|》){1,2}`, "gi");
      output = output.replace(fuzzy, () => original);
    }
  }
  return output;
}

export function maskPiiBatch(texts: readonly string[]): { maskedTexts: string[]; tokenLists: PiiToken[][] } {
  const maskedTexts: string[] = [];
  const tokenLists: PiiToken[][] = [];
  for (const t of texts) {
    const { maskedText, tokens } = maskPiiText(t);
    maskedTexts.push(maskedText);
    tokenLists.push(tokens);
  }
  return { maskedTexts, tokenLists };
}

export function restorePiiBatch(
  translatedTexts: readonly string[],
  tokenLists: readonly (readonly PiiToken[] | null | undefined)[],
): string[] {
  return translatedTexts.map((t, i) => restorePiiText(t, tokenLists[i]));
}
