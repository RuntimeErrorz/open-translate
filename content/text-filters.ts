/**
 * Pure Text & Pattern Filters:
 * - Script/word counting (`countEffectiveWords`)
 * - Translatable text guard (`isTranslatableText`)
 * - Lazy target-language detector (`isAlreadyTargetLanguage`)
 * - Pre-like line splitting/joining (`splitPreLikeText`, `joinPreLikeTranslation`)
 * - Structural repetition guards (`detectBatchPatternIndices`, `shouldSkipRepetitiveWidget`)
 */

import { type LanguagePairSpec, detectLang, isSameLang, normalizeLang } from "../shared/lang.ts";
import { upperTagOf } from "./dom-style-cache.ts";
import { stripPlaceholderTags } from "./inline-serializer.ts";

export interface PreLikeLine {
  leading: string;
  text: string;
  trailing: string;
  newline: string;
}

export interface BatchPatternOptions {
  minConsecutiveCount?: number;
  confidenceThreshold?: number;
}

const NON_SPACE_SCRIPT_RE =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0e00-\u0e7f\u0e80-\u0eff\u1000-\u109f\u1780-\u17ff]/;

const INVISIBLE_FORMAT_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

const EN_STOPWORDS = new Set([
  "the", "and", "of", "to", "in", "is", "for", "that", "with", "on", "are", "this",
]);

const BATCH_BOILERPLATE_RE =
  /^(?:v?\d+(?:\.\d+){0,3}[a-z]?|\$?\d[\d,.\s]*[%$€£¥kmbKMB+]?|[\d/:.\-\s]+(?:am|pm|utc|pst|est|gmt)?|[A-Z]{2,6}\d{0,4}|[a-z0-9_-]{1,12}\.(?:js|ts|py|go|rs|json|md|css|html)|[+-]?\d+(?:\.\d+)?\s*(?:ms|s|m|h|d|kb|mb|gb|tb|px|rem|em|pt|%))$/i;

const BATCH_PROTECTED_PROSE_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"]);

export function compileRegexList(list: readonly (string | RegExp)[] | null | undefined): RegExp[] {
  if (!Array.isArray(list) || !list.length) return [];
  const compiled: RegExp[] = [];
  for (const pat of list) {
    try {
      if (pat) compiled.push(pat instanceof RegExp ? pat : new RegExp(pat));
    } catch {}
  }
  return compiled;
}

/**
 * Counts semantic words across both space-delimited scripts (Latin, Cyrillic, Arabic, etc.)
 * and non-space-delimited scripts (CJK, Kana, Hangul, Thai, Khmer, Myanmar).
 */
export function countEffectiveWords(text: unknown): number {
  const s = stripPlaceholderTags(text).trim();
  if (!s) return 0;
  if (NON_SPACE_SCRIPT_RE.test(s)) {
    return (s.match(/[\p{L}\p{N}]/gu) || []).length;
  }
  const tokens = s.split(/[\s/·•|—–]+/).filter((tok) => /\p{L}/u.test(tok));
  return tokens.length;
}

export function isTranslatableText(
  text: unknown,
  minTextCount = 2,
  noTranslateRegexes: readonly RegExp[] = [],
  minWordCount = 1,
): boolean {
  const s = String(text || "").replace(INVISIBLE_FORMAT_RE, "").trim();
  if (s.length < Math.max(1, minTextCount)) return false;
  if (/^[\d\s.,:%$€£¥￥₽₩₹+\-*/=<>()[\]{}!?@#&|^~`'"\\/_—–·•…|]+$/.test(s)) return false;
  if (/^https?:\/\/\S+$/i.test(s)) return false;
  if (/^@\w+$/.test(s)) return false;
  if (/^#[^\s#]+$/.test(s)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return false;
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s)) return false;
  if (minWordCount > 1 && countEffectiveWords(s) < minWordCount) return false;
  for (const re of noTranslateRegexes) {
    try {
      if (re.test(s)) return false;
    } catch {}
  }
  return true;
}

export function isAlreadyTargetLanguage(
  text: unknown,
  targetLanguage = "zh-CN",
  configuredPairs: readonly LanguagePairSpec[] = [],
): boolean {
  const clean = stripPlaceholderTags(text)
    .replace(/https?:\/\/\S+/g, "")
    .replace(INVISIBLE_FORMAT_RE, "")
    .replace(/[\d\s\p{P}\p{S}]/gu, "");

  if (clean.length === 0) return false;

  const target = normalizeLang(targetLanguage);
  if (target === "auto") return false;

  const base = target.toLowerCase().split("-")[0];
  const total = clean.length;

  // Single CJK/Kana/Hangul letter mixed with digits (e.g. "1.7万", "5天", "3件") is already target language
  if (total < 2) {
    if (base === "zh") {
      const zhCount = (clean.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
      if (zhCount === 1) {
        return isSameLang("zh-CN", target, configuredPairs) && isSameLang("zh-TW", target, configuredPairs);
      }
      return false;
    }
    if (base === "ja") {
      return (clean.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length === 1;
    }
    if (base === "ko") {
      return (clean.match(/[\uac00-\ud7af\u1100-\u11ff]/g) || []).length === 1;
    }
    return false;
  }

  if (base === "zh") {
    const zhCount = (clean.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
    if (zhCount / total < 0.35) return false;
    const kanaCount = (clean.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
    if (kanaCount / total >= 0.08) return false;
    const koCount = (clean.match(/[\uac00-\ud7af\u1100-\u11ff]/g) || []).length;
    if (koCount / total >= 0.08) return false;
    return isSameLang("zh-CN", target, configuredPairs) && isSameLang("zh-TW", target, configuredPairs);
  }
  if (base === "ja") {
    const kanaCount = (clean.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
    if (kanaCount < 1) return false;
    const zhCount = (clean.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
    return (kanaCount + zhCount) / total >= 0.45;
  }
  if (base === "ko") {
    const koCount = (clean.match(/[\uac00-\ud7af\u1100-\u11ff]/g) || []).length;
    return koCount / total >= 0.35;
  }
  if (base === "ru") {
    const cyrCount = (clean.match(/[\u0400-\u04ff]/g) || []).length;
    return cyrCount / total >= 0.5;
  }
  if (base === "ar") {
    const arCount = (clean.match(/[\u0600-\u06ff]/g) || []).length;
    return arCount / total >= 0.5;
  }
  if (base === "th") {
    const thCount = (clean.match(/[\u0e00-\u0e7f]/g) || []).length;
    return thCount / total >= 0.45;
  }
  if (base === "en") {
    const latinCount = (clean.match(/[A-Za-z\u00c0-\u024f]/g) || []).length;
    if (latinCount / total < 0.85) return false;
    const words = String(text || "").toLowerCase().match(/\b[a-z]+\b/g) || [];
    if (words.length < 4) return false;
    let stopHits = 0;
    for (let i = 0; i < words.length; i++) {
      if (EN_STOPWORDS.has(words[i])) {
        stopHits += 1;
        if (stopHits >= 2) return true;
      }
    }
    return false;
  }

  // Romance, Germanic, Vietnamese stopword/script detection
  const detected = detectLang(stripPlaceholderTags(text));
  return detected !== "auto" && isSameLang(detected, target, configuredPairs);
}

export function splitPreLikeText(text: unknown): PreLikeLine[] {
  const lines: PreLikeLine[] = [];
  const pattern = /([^\r\n]*)(\r\n|\r|\n|$)/g;
  let match: RegExpExecArray | null;
  const str = String(text || "");
  while ((match = pattern.exec(str))) {
    if (match[0] === "" && pattern.lastIndex === str.length) break;
    const raw = match[1];
    const leading = raw.match(/^\s*/)?.[0] ?? "";
    const trailing = raw.match(/\s*$/)?.[0] ?? "";
    const end = trailing.length ? raw.length - trailing.length : raw.length;
    lines.push({
      leading,
      text: raw.slice(leading.length, end),
      trailing,
      newline: match[2],
    });
    if (!match[2]) break;
  }
  return lines;
}

export function joinPreLikeTranslation(lines: readonly PreLikeLine[], translations: readonly string[]): string {
  let idx = 0;
  return lines
    .map((line) => {
      const translated = line.text ? (translations[idx++] ?? line.text) : "";
      return `${line.leading}${translated}${line.trailing}${line.newline}`;
    })
    .join("");
}

function batchStructureKey(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; i < 4 && cur && cur.nodeType === 1; i++) {
    const tag = upperTagOf(cur);
    const cls = typeof cur.className === "string"
      ? cur.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).sort().join(".")
      : "";
    parts.push(cls ? `${tag}.${cls}` : tag);
    if (tag === "BODY" || tag === "MAIN" || tag === "ARTICLE") break;
    cur = cur.parentElement;
  }
  return parts.reverse().join(">");
}

function isBatchPatternBoilerplateText(text: unknown): boolean {
  const s = String(text || "").trim();
  if (!s || s.length > 36) return false;
  if (BATCH_BOILERPLATE_RE.test(s)) return true;
  if (countEffectiveWords(s) <= 2 && s.length <= 14 && /^[A-Z0-9\s/·•|_-]+$/.test(s)) return true;
  if (s.length <= 10 && /\d/.test(s) && !/[.!?。！？]/.test(s)) return true;
  return false;
}

/**
 * Structural repetition (`batchPattern`) detector surpassing official `1.36.5_0`:
 * groups candidates by DOM ancestor/tag path and skips repetitive UI token slots
 * (prices, metrics, version tags, short codes, uppercase badges, timestamps) while
 * protecting real prose, headings, chat logs (`role="log"`), and feeds (`role="feed"`).
 */
export function detectBatchPatternIndices(
  elements: readonly Element[] = [],
  { minConsecutiveCount = 4, confidenceThreshold = 0.75 }: BatchPatternOptions = {},
): Set<number> {
  const skipped = new Set<number>();
  if (!Array.isArray(elements) || elements.length < minConsecutiveCount) return skipped;

  const groups = new Map<string, Array<{ index: number; text: string }>>();
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (!el || el.nodeType !== 1) continue;
    if (BATCH_PROTECTED_PROSE_TAGS.has(upperTagOf(el))) continue;
    const role = el.getAttribute?.("role");
    if (role === "log" || role === "feed" || el.closest?.("[role='log'], [role='feed'], article")) continue;
    const key = batchStructureKey(el);
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push({ index: i, text: (el.textContent || "").trim() });
  }

  for (const entries of groups.values()) {
    if (entries.length < minConsecutiveCount) continue;
    let boilerplateHits = 0;
    let proseHits = 0;
    for (const item of entries) {
      if (item.text.length > 36 || (/[.!?。！？]/.test(item.text) && countEffectiveWords(item.text) >= 5)) {
        proseHits += 1;
      } else if (isBatchPatternBoilerplateText(item.text)) {
        boilerplateHits += 1;
      }
    }
    if (proseHits > 0 && proseHits / entries.length >= 0.25) continue;
    if (boilerplateHits / entries.length >= confidenceThreshold) {
      for (const item of entries) {
        if (isBatchPatternBoilerplateText(item.text) || item.text.length <= 20) {
          skipped.add(item.index);
        }
      }
    }
  }
  return skipped;
}

/**
 * Guard against repetitive UI badge/tag lists (25+ sibling tiny tokens like tag clouds or pagination).
 */
export function shouldSkipRepetitiveWidget(el: Element | null | undefined): boolean {
  const parent = el?.parentElement;
  const tag = upperTagOf(el);
  if (!parent || !tag) return false;
  const parentRole = parent.getAttribute?.("role");
  if (parentRole === "log" || parentRole === "feed" || el?.closest?.("[role='log'], [role='feed']")) {
    return false;
  }
  const text = (el?.textContent || "").trim();
  if (text.length > 18) return false;
  const siblings = parent.children;
  if (!siblings || siblings.length < 25) return false;
  let sameTagShort = 0;
  for (const s of siblings) {
    if (upperTagOf(s) === tag && (s.textContent || "").trim().length <= 18) {
      sameTagShort += 1;
      if (sameTagShort >= 25) return true;
    }
  }
  return false;
}
