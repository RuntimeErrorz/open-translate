/**
 * Tab-Local In-Memory Translation Cache & Text Normalization Helpers.
 * Extracted from `content/translator.js` for bounded LRU caching (`textCache`, `plainTextCache`,
 * `elementCache`) with full provider/source/target/expert/AI-Refined key isolation.
 */

import { stripPlaceholderTags } from "./inline-serializer.ts";

const MAX_CACHE_ENTRIES = 2000;

export interface ElementCacheEntry {
  key: string;
  translated: string;
}

export interface PlainCacheEntry {
  tags: Set<string>;
}

export interface CacheKeyPrefixParts {
  providerId?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  activeExpertId?: string;
  aiRefinedEnabled?: boolean;
}

export function stripTags(str: unknown, hasTagMap = false): string {
  return stripPlaceholderTags(String(str ?? ""), { hasTagMap });
}

export function normalizeCompare(str: unknown, hasTagMap = false): string {
  return stripTags(str, hasTagMap).replace(/\s+/g, " ").trim().toLowerCase();
}

export function normalizePlainLookup(str: unknown): string {
  return String(str || "").replace(/\s+/g, " ").trim();
}

export class TranslationCache {
  maxEntries: number;
  elementCache: WeakMap<object, ElementCacheEntry>;
  textCache: Map<string, string>;
  plainTextCache: Map<string, PlainCacheEntry>;
  minCachedPlainLen: number;
  maxCachedPlainLen: number;

  constructor({ maxEntries = MAX_CACHE_ENTRIES }: { maxEntries?: number } = {}) {
    this.maxEntries = maxEntries;
    this.elementCache = new WeakMap();
    this.textCache = new Map();
    this.plainTextCache = new Map();
    this.minCachedPlainLen = Infinity;
    this.maxCachedPlainLen = 0;
  }

  buildKeyPrefix({
    providerId = "",
    sourceLanguage = "auto",
    targetLanguage = "",
    activeExpertId = "",
    aiRefinedEnabled = false,
  }: CacheKeyPrefixParts = {}): string {
    return `${providerId}|${sourceLanguage || "auto"}|${targetLanguage}|${activeExpertId}|${aiRefinedEnabled ? "r1" : "r0"}|`;
  }

  buildKey(prefix: string, serializedText: string): string {
    return `${prefix}${serializedText}`;
  }

  getText(key: string, enabled = true): string | null {
    if (!key || !enabled) return null;
    const hit = this.textCache.get(key);
    if (hit === undefined) return null;
    this.textCache.delete(key);
    this.textCache.set(key, hit);
    return hit;
  }

  indexPlainText(prefix: string, plainText: string, tagName = ""): void {
    const norm = normalizePlainLookup(plainText);
    if (!norm) return;
    const pKey = `${prefix}${norm}`;
    const entry = this.plainTextCache.get(pKey);
    if (entry) {
      this.plainTextCache.delete(pKey);
      if (tagName) entry.tags.add(tagName);
      this.plainTextCache.set(pKey, entry);
      return;
    }
    const tags = new Set<string>();
    if (tagName) tags.add(tagName);
    this.plainTextCache.set(pKey, { tags });
    if (norm.length < this.minCachedPlainLen) this.minCachedPlainLen = norm.length;
    if (norm.length > this.maxCachedPlainLen) this.maxCachedPlainLen = norm.length;
    if (this.plainTextCache.size > this.maxEntries) {
      const oldest = this.plainTextCache.keys().next().value;
      if (oldest !== undefined) this.plainTextCache.delete(oldest);
    }
  }

  putText(
    key: string,
    translated: string,
    prefix: string,
    rawTextNorm: string | null = null,
    el: { tagName?: string } | null = null,
    enabled = true,
  ): void {
    if (!key || !translated || !enabled) return;
    if (this.textCache.has(key)) this.textCache.delete(key);
    this.textCache.set(key, translated);
    if (this.textCache.size > this.maxEntries) {
      const oldest = this.textCache.keys().next().value;
      if (oldest !== undefined) this.textCache.delete(oldest);
    }
    const tagName = el?.tagName ? String(el.tagName).toUpperCase() : "";
    if (rawTextNorm) this.indexPlainText(prefix, rawTextNorm, tagName);
    if (prefix && key.startsWith(prefix)) {
      const serializedPart = key.slice(prefix.length);
      const strippedPlain = normalizePlainLookup(stripTags(serializedPart));
      if (strippedPlain && strippedPlain !== rawTextNorm) {
        this.indexPlainText(prefix, strippedPlain, tagName);
      }
    }
  }

  getPlainTextEntry(prefix: string, rawText: string): PlainCacheEntry | null {
    if (this.plainTextCache.size === 0 || !rawText) return null;
    const len = rawText.length;
    if (len < this.minCachedPlainLen) return null;
    if (this.maxCachedPlainLen > 0 && len > this.maxCachedPlainLen * 2 + 64) return null;
    const norm = normalizePlainLookup(rawText);
    if (!norm || norm.length < this.minCachedPlainLen || norm.length > this.maxCachedPlainLen) return null;
    return this.plainTextCache.get(`${prefix}${norm}`) || null;
  }
}
