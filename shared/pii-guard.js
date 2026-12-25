/**
 * Local PII Privacy Guard (inspired by OneAIFW architecture).
 * Masks emails, API keys/tokens, phone numbers, credit cards, national IDs,
 * and IPv4 addresses locally before text leaves the browser, then restores them
 * deterministically into translated output.
 */

const PII_RULES = [
  {
    type: "KEY",
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{16,})\b/g,
  },
  {
    type: "EMAIL",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    type: "IPV4",
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|1?\d\d?)\b/g,
  },
  {
    type: "CARD",
    regex: /\b(?:\d[ -]?){13,19}\b/g,
    validate: (m) => {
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
    regex: /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3,4}[-.\s]?\d{4}\b/g,
    validate: (m) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 10 && digits.length <= 15;
    },
  },
];

export function maskPiiText(text) {
  if (!text || typeof text !== "string") {
    return { maskedText: text || "", tokens: [] };
  }
  const tokens = [];
  let result = text;
  let counter = 0;

  for (const rule of PII_RULES) {
    result = result.replace(rule.regex, (match) => {
      if (rule.validate && !rule.validate(match)) return match;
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
      // Tolerate MT/LLM spacing, case, or full-width bracket mutations around [[PII_TYPE_N]]
      const inner = placeholder.slice(2, -2);
      const fuzzy = new RegExp(`(?:\\[|［|【){2}\\s*${inner}\\s*(?:\\]|］|】){2}`, "gi");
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
