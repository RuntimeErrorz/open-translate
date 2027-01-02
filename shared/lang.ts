/**
 * BilingualFlow — Shared Language Normalization, Detection & Comparison Helpers
 * Zero-dependency pure ES Module (works in SW, Content Scripts, UI Pages, and Node tests).
 */

export const LANGUAGE_CODES = Object.freeze([
  "auto",
  "en",
  "zh-CN",
  "zh-TW",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "ru",
  "pt",
  "it",
  "ar",
  "vi",
  "th",
]);

export const LANGUAGE_DISPLAY_NAMES = Object.freeze({
  auto: "Auto detect",
  en: "English",
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  de: "German",
  es: "Spanish",
  ru: "Russian",
  pt: "Portuguese",
  it: "Italian",
  ar: "Arabic",
  vi: "Vietnamese",
  th: "Thai",
});

const LANGUAGE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  auto: "auto",
  en: "en",
  zh: "zh-CN",
  "zh-cn": "zh-CN",
  "zh-sg": "zh-CN",
  "zh-hans": "zh-CN",
  "zh-tw": "zh-TW",
  "zh-hk": "zh-TW",
  "zh-mo": "zh-TW",
  "zh-hant": "zh-TW",
  ja: "ja",
  jp: "ja",
  ko: "ko",
  kr: "ko",
  fr: "fr",
  de: "de",
  es: "es",
  ru: "ru",
  pt: "pt",
  it: "it",
  ar: "ar",
  vi: "vi",
  th: "th",
});

const LATIN_STOPWORDS: Readonly<Record<string, Set<string>>> = Object.freeze({
  en: new Set([
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for",
    "from", "has", "have", "he", "her", "his", "in", "is", "it", "its",
    "not", "of", "on", "or", "she", "that", "the", "their", "they", "this",
    "to", "was", "were", "which", "will", "with", "you", "your",
  ]),
  fr: new Set([
    "au", "aux", "avec", "ce", "cette", "ces", "dans", "de", "des", "du",
    "elle", "en", "est", "et", "il", "ils", "je", "la", "le", "les",
    "leur", "mais", "nous", "ou", "par", "pas", "pour", "que", "qui",
    "se", "son", "sont", "sur", "un", "une", "vous",
  ]),
  de: new Set([
    "aber", "als", "auch", "auf", "aus", "bei", "das", "dem", "den", "der",
    "des", "die", "ein", "eine", "einem", "einen", "einer", "er", "es", "für",
    "hat", "ich", "im", "in", "ist", "mit", "nach", "nicht", "oder", "sich",
    "sie", "sind", "und", "von", "vor", "was", "werden", "wie", "wird", "zu",
  ]),
  es: new Set([
    "al", "como", "con", "de", "del", "el", "ella", "en", "entre", "es",
    "esta", "este", "fue", "ha", "la", "las", "lo", "los", "más", "no",
    "o", "para", "pero", "por", "que", "se", "sin", "sobre", "su", "sus",
    "un", "una", "y",
  ]),
  it: new Set([
    "che", "chi", "con", "da", "dal", "dei", "del", "della", "di", "e",
    "è", "gli", "ha", "i", "il", "in", "la", "le", "lo", "ma",
    "nel", "nella", "non", "per", "più", "questa", "questo", "se", "si",
    "sono", "su", "tra", "un", "una",
  ]),
  pt: new Set([
    "a", "ao", "as", "com", "como", "da", "das", "de", "do", "dos",
    "e", "é", "em", "entre", "esta", "este", "eu", "foi", "mas", "na",
    "não", "no", "nos", "o", "os", "ou", "para", "pelo", "por", "que",
    "se", "sem", "ser", "seu", "sua", "um", "uma",
  ]),
  vi: new Set([
    "bạn", "các", "cho", "có", "của", "cũng", "đã", "đang", "để", "đến",
    "được", "khi", "không", "là", "làm", "một", "này", "người", "nhiều",
    "như", "những", "ở", "rất", "sẽ", "theo", "thì", "tôi", "trong", "từ",
    "và", "về", "với",
  ]),
});

const LATIN_LANGS = Object.keys(LATIN_STOPWORDS);
const VIETNAMESE_CHAR_RE =
  /[ăơưđĂƠƯĐảạằẳẵắặầẩẫấậẻẽẹềểễếệỉĩịỏọồổỗốộờởỡớợủũụừửữứựỳỷỹỵẢẠẰẲẴẮẶẦẨẪẤẬẺẼẸỀỂỄẾỆỈĨỊỎỌỒỔỖỐỘỜỞỠỚỢỦŨỤỪỬỮỨỰỲỶỸỴ]/u;
const TRADITIONAL_HAN_RE =
  /[這為體語學國點發經時說關與對過機業現會來個們開門問間聽見視訊資訊軟體網路網站翻譯繁體書畫寫讀買賣車馬風雲電長門雙萬億應當實際問題處理設計開發測試運行]/g;
const SIMPLIFIED_HAN_RE =
  /[这为体语学国点发经时说关与对过机业现会来个们开门问间听见视讯资讯软件网路网站翻译繁体书画写读买卖车马风云电长门双万亿应当实际问题处理设计开发测试运行]/g;

/**
 * Convert common BCP-47 variants and aliases to a canonical language code.
 */
export type LanguagePairSpec = string | { from?: string; to?: string };

export function normalizeLang(value: unknown): string {
  if (!value || typeof value !== "string") return "auto";
  const normalized = value.trim().replaceAll("_", "-").toLowerCase();
  if (!normalized) return "auto";

  const exact = LANGUAGE_ALIASES[normalized];
  if (exact) return exact;

  if (normalized.startsWith("zh")) {
    if (/(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/.test(normalized)) return "zh-TW";
    if (/(?:^|-)(?:hans|cn|sg)(?:-|$)/.test(normalized)) return "zh-CN";
  }

  const base = normalized.split("-")[0];
  return (base && LANGUAGE_ALIASES[base]) || "auto";
}

/**
 * Compare two languages for skip-translation / equality checks.
 * Chinese Simplified and Traditional are treated equal unless a directional
 * translationLanguagePair explicitly enables converting between them.
 */
export function isSameLang(left: unknown, right: unknown, configuredPairs: readonly LanguagePairSpec[] = []): boolean {
  const from = normalizeLang(left);
  const to = normalizeLang(right);

  if (from === "auto" || to === "auto") return false;
  if (from === to) return true;

  const isChinesePair =
    (from === "zh-CN" && to === "zh-TW") ||
    (from === "zh-TW" && to === "zh-CN");
  if (!isChinesePair) return false;

  if (!Array.isArray(configuredPairs) || configuredPairs.length === 0) return true;

  return !configuredPairs.some((pair) => {
    if (!pair) return false;
    if (typeof pair === "string") {
      const parts = pair.split(/->|→|:|,/).map((s) => s.trim());
      return parts.length >= 2 && normalizeLang(parts[0]) === from && normalizeLang(parts[1]) === to;
    }
    return normalizeLang(pair.from) === from && normalizeLang(pair.to) === to;
  });
}

function countScripts(text: string) {
  const counts = {
    latin: 0,
    han: 0,
    kana: 0,
    hangul: 0,
    cyrillic: 0,
    arabic: 0,
    thai: 0,
  };
  for (const ch of text) {
    if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(ch)) counts.kana += 1;
    else if (/\p{Script=Hangul}/u.test(ch)) counts.hangul += 1;
    else if (/\p{Script=Han}/u.test(ch)) counts.han += 1;
    else if (/\p{Script=Cyrillic}/u.test(ch)) counts.cyrillic += 1;
    else if (/\p{Script=Arabic}/u.test(ch)) counts.arabic += 1;
    else if (/\p{Script=Thai}/u.test(ch)) counts.thai += 1;
    else if (/\p{Script=Latin}/u.test(ch)) counts.latin += 1;
  }
  return counts;
}

/**
 * Detect a text's language purely locally via Unicode scripts + Latin stopwords.
 * Supports all 14 languages including Simplified vs Traditional Chinese discrimination.
 */
export function detectLang(text: unknown): string {
  if (!text || typeof text !== "string") return "auto";
  const trimmed = text.trim();
  if (trimmed.length < 2) return "auto";

  const counts = countScripts(trimmed);
  const total =
    counts.latin +
    counts.han +
    counts.kana +
    counts.hangul +
    counts.cyrillic +
    counts.arabic +
    counts.thai;

  if (total < 2) return "auto";

  if (counts.kana / total >= 0.03) return "ja";
  if (counts.hangul / total >= 0.2) return "ko";
  if (counts.han / total >= 0.35) {
    const tradCount = trimmed.match(TRADITIONAL_HAN_RE)?.length ?? 0;
    const simpCount = trimmed.match(SIMPLIFIED_HAN_RE)?.length ?? 0;
    if (tradCount > simpCount && tradCount >= 1) return "zh-TW";
    return "zh-CN";
  }
  if (counts.cyrillic / total >= 0.45) return "ru";
  if (counts.arabic / total >= 0.45) return "ar";
  if (counts.thai / total >= 0.45) return "th";
  if (counts.latin / total < 0.6) return "auto";

  const lower = trimmed.toLowerCase();
  const words = lower.match(/[\p{L}\p{M}]+/gu) ?? [];
  if (words.length === 0) return "auto";

  let viBonus = 0;
  if (VIETNAMESE_CHAR_RE.test(trimmed)) {
    const viChars = trimmed.match(new RegExp(VIETNAMESE_CHAR_RE.source, "gu"))?.length ?? 0;
    if (viChars >= 2) viBonus = 2;
  }

  const scores = LATIN_LANGS.map((lang) => {
    const set = LATIN_STOPWORDS[lang];
    let score = 0;
    for (const word of words) {
      if (set.has(word)) score += 1;
    }
    if (lang === "vi") score += viBonus;
    return { lang, score };
  }).sort((a, b) => b.score - a.score);

  const best = scores[0];
  const next = scores[1];
  if (!best) return "auto";

  const minScore = words.length <= 8 ? 1 : 2;
  if (best.score < minScore) return "auto";
  if (best.score === next?.score) return "auto";
  return best.lang;
}

/**
 * Prefer valid <html lang="...">, otherwise inspect first body sample.
 */
export function detectPageLanguage(doc: { documentElement?: { lang?: string }; body?: { textContent?: string | null } } | null | undefined, sampleLimit = 4000): string {
  if (!doc) return "auto";
  const declared = normalizeLang(doc.documentElement?.lang);
  if (declared !== "auto") return declared;
  const text = (doc.body?.textContent ?? "").replace(/\s+/g, " ").slice(0, sampleLimit);
  return detectLang(text);
}

/**
 * Determine if a paragraph already matches the target language (should be skipped).
 */
export function isParagraphTargetLanguage(
  text: unknown,
  targetLanguage: unknown,
  configuredPairs: readonly LanguagePairSpec[] = [],
): boolean {
  const normalizedTarget = normalizeLang(targetLanguage);
  if (normalizedTarget === "auto") return false;
  const detected = detectLang(text);
  if (detected === "auto") return false;
  return isSameLang(detected, normalizedTarget, configuredPairs);
}
