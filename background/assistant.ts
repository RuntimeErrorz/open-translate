/**
 * AI Assistant, Article Context Extraction, Dictionary Lookup & Vision OCR.
 * Extracted from `background/providers.js` for clean single-responsibility architecture.
 */

import { resolveSceneProviderId } from "../shared/constants.ts";
import { maskPiiText } from "../shared/pii-guard.ts";
import type { ArticleContext, OpenTranslateConfig, ProviderConfig, SceneName } from "../shared/types.ts";
import { callChatgptCodex } from "./chatgpt-oauth.ts";
import {
  callClaude,
  callGemini,
  callOpenAiCompatible,
  hasUsableLlmCredentials,
  langName,
  type LlmChatMessage,
  type SseDeltaCallback,
} from "./llm-client.ts";

export interface DictionaryDefinition {
  definition: string;
  example: string;
}

export interface DictionaryPart {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
}

export interface DictionaryLookupResult {
  word: string;
  phonetic: string;
  translation: string;
  parts: DictionaryPart[];
}

export interface VisionBoxResult {
  original: string;
  translated: string;
  box: number[];
}

export type TranslateFn = (
  texts: string[],
  config: OpenTranslateConfig,
  opts?: { scene?: SceneName; from?: string; to?: string; signal?: AbortSignal | null },
) => Promise<string[]>;

/**
 * AI Refined Stage-1 Article Context & Terminology Extraction.
 */
export async function analyzeArticleContext(
  { title = "", excerpts = [], to = "zh-CN", pageUrl: _pageUrl = "" }: { title?: string; excerpts?: string[]; to?: string; pageUrl?: string },
  config: OpenTranslateConfig,
  { signal }: { signal?: AbortSignal | null } = {},
): Promise<ArticleContext | null> {
  const activeId = resolveSceneProviderId(config, "webpage");
  const providerCfg = config.providers?.[activeId];
  if (!hasUsableLlmCredentials(activeId, providerCfg, { allowLocalFallback: true })) {
    return null;
  }

  const targetLabel = `${langName(to || config.targetLanguage)} (${to || config.targetLanguage})`;
  let sample = [title, ...excerpts].filter(Boolean).join("\n\n").slice(0, 3200);
  if (config.enablePiiMasking && sample) {
    sample = maskPiiText(sample).maskedText;
  }
  const sysPrompt =
    "You are an expert terminology extractor. Analyze the webpage title and excerpts, identify the article theme, desired translation tone/style guide, and key domain-specific proper nouns / technical terms with their concise translations in " +
    targetLabel +
    '. Respond ONLY with valid JSON: {"theme":"...","styleGuide":"...","terms":{"SourceTerm":"TranslatedTerm"}}';

  try {
    let raw = "";
    if (providerCfg.type === "claude") {
      raw = await callClaude(providerCfg, sysPrompt, sample, { signal });
    } else if (providerCfg.type === "gemini") {
      raw = await callGemini(providerCfg, sysPrompt, [{ text: sample }], { signal });
    } else if (providerCfg.type === "chatgpt-oauth") {
      raw = await callChatgptCodex({
        systemPrompt: sysPrompt,
        messages: [{ role: "user", content: sample }],
        model: providerCfg.model,
        reasoningEffort: "low",
        signal,
      });
    } else {
      raw = await callOpenAiCompatible(
        { ...providerCfg, stream: false },
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: sample },
        ],
        { signal },
      );
    }
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]) as { theme?: unknown; styleGuide?: unknown; terms?: unknown };
    return {
      theme: typeof parsed.theme === "string" ? parsed.theme.slice(0, 200) : "",
      styleGuide: typeof parsed.styleGuide === "string" ? parsed.styleGuide.slice(0, 200) : "",
      terms: parsed.terms && typeof parsed.terms === "object" && !Array.isArray(parsed.terms)
        ? (parsed.terms as Record<string, string>)
        : {},
    };
  } catch {
    return null;
  }
}

/**
 * Dictionary lookup for single selected word (+ translation fallback).
 */
export async function lookupDictionaryWord(
  word: string,
  config: OpenTranslateConfig,
  { to, from = "auto", signal, translateFn }: { to?: string; from?: string; signal?: AbortSignal | null; translateFn?: TranslateFn } = {},
): Promise<DictionaryLookupResult> {
  const clean = String(word || "").trim();
  if (!clean) throw new Error("Empty word");
  const targetLang = to || config.targetLanguage || "zh-CN";

  const transPromise =
    typeof translateFn === "function"
      ? translateFn([clean], config, { scene: "selection", from, to: targetLang, signal }).catch(() => [""])
      : Promise.resolve([""]);

  let dictPromise: Promise<unknown> = Promise.resolve(null);
  if (/^[a-zA-Z][a-zA-Z'-]{0,36}$/.test(clean)) {
    const dictCtrl = new AbortController();
    const dictTimer = setTimeout(() => dictCtrl.abort(), 4500);
    const onParentAbort = () => dictCtrl.abort();
    signal?.addEventListener?.("abort", onParentAbort, { once: true });
    dictPromise = fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, {
      signal: dictCtrl.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .finally(() => {
        clearTimeout(dictTimer);
        signal?.removeEventListener?.("abort", onParentAbort);
      });
  }

  interface DictApiEntry {
    word?: string;
    phonetic?: string;
    phonetics?: Array<{ text?: string }>;
    meanings?: Array<{
      partOfSpeech?: string;
      definitions?: Array<{ definition?: string; example?: string }>;
    }>;
  }

  const [[translation], dictJson] = await Promise.all([transPromise, dictPromise]);
  const entry = Array.isArray(dictJson) ? (dictJson[0] as DictApiEntry | undefined) : null;
  const phonetic =
    entry?.phonetic ||
    (entry?.phonetics || []).find((p) => typeof p?.text === "string" && p.text)?.text ||
    "";
  const parts: DictionaryPart[] = (entry?.meanings || []).slice(0, 4).map((m) => ({
    partOfSpeech: m.partOfSpeech || "",
    definitions: (m.definitions || []).slice(0, 3).map((d) => ({
      definition: d.definition || "",
      example: d.example || "",
    })),
  }));

  return {
    word: entry?.word || clean,
    phonetic,
    translation: translation || clean,
    parts,
  };
}

/**
 * Multi-turn streaming AI Assistant for Side Panel chat / explain-selection.
 */
export async function completeAssistantChat({
  messages = [],
  systemPrompt = "",
  pageContext = "",
  providerId,
  config,
  signal,
  onDelta,
}: {
  messages?: LlmChatMessage[];
  systemPrompt?: string;
  pageContext?: string;
  providerId?: string;
  config: OpenTranslateConfig;
  signal?: AbortSignal | null;
  onDelta?: SseDeltaCallback;
}): Promise<string> {
  const activeId = providerId || resolveSceneProviderId(config, "selection");
  let providerCfg: ProviderConfig | undefined = config.providers?.[activeId];

  if (!hasUsableLlmCredentials(activeId, providerCfg, { allowLocalFallback: true })) {
    const candidate = Object.entries(config.providers || {}).find(
      ([id, p]) => hasUsableLlmCredentials(id, p, { allowLocalFallback: false }),
    );
    if (!candidate) {
      throw new Error("AI 对话功能需要配置至少一个大模型服务（如 OpenAI、DeepSeek、Claude、Gemini、ChatGPT OAuth，或在当前场景中选择本地 Ollama）。");
    }
    providerCfg = candidate[1];
  }

  const baseSys =
    systemPrompt ||
    `You are a concise, accurate bilingual reading assistant inside Open Translate. Respond primarily in ${langName(config.targetLanguage || "zh-CN")}.`;
  let safePageContext = pageContext ? String(pageContext).slice(0, 3000) : "";
  if (config.enablePiiMasking && safePageContext) {
    safePageContext = maskPiiText(safePageContext).maskedText;
  }
  const sys = safePageContext ? `${baseSys}\n\nCurrent Page Context:\n${safePageContext}` : baseSys;
  const normMsgs: Array<{ role: "user" | "assistant"; content: string }> = messages.map((m) => {
    const rawContent = String(m.content || "");
    const content = config.enablePiiMasking && m.role !== "assistant" ? maskPiiText(rawContent).maskedText : rawContent;
    return { role: m.role === "assistant" ? "assistant" : "user", content };
  });

  const normalizeAlternatingTurns = (msgs: Array<{ role: "user" | "assistant"; content: string }>) => {
    const merged: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const m of msgs) {
      if (!merged.length && m.role !== "user") {
        merged.push({ role: "user", content: "..." });
      }
      if (merged.length && merged[merged.length - 1].role === m.role) {
        merged[merged.length - 1] = {
          role: m.role,
          content: `${merged[merged.length - 1].content}\n\n${m.content}`,
        };
      } else {
        merged.push({ role: m.role, content: m.content });
      }
    }
    return merged.length ? merged : [{ role: "user" as const, content: "" }];
  };

  if (providerCfg.type === "chatgpt-oauth") {
    return callChatgptCodex({
      systemPrompt: sys,
      messages: normMsgs,
      model: providerCfg.model,
      reasoningEffort: providerCfg.reasoningEffort || "medium",
      signal,
      onPartial: onDelta ? (full, delta) => onDelta(delta, full) : undefined,
    });
  }
  if (providerCfg.type === "claude") {
    const claudeMsgs = normalizeAlternatingTurns(normMsgs);
    return callClaude(providerCfg, sys, claudeMsgs, { signal, onDelta, isMessageList: true });
  }
  if (providerCfg.type === "gemini") {
    const geminiContents = normalizeAlternatingTurns(normMsgs).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));
    return callGemini(providerCfg, sys, geminiContents, { signal, onDelta, isContentsList: true });
  }
  return callOpenAiCompatible(
    providerCfg,
    [{ role: "system", content: sys }, ...normMsgs],
    { signal, onDelta },
  );
}

const ALLOWED_VISION_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_VISION_DATAURL_CHARS = 16 * 1024 * 1024;

/**
 * Vision LLM OCR + Translation for screenshot area selection.
 */
export async function translateImageWithVision(
  dataUrl: string,
  config: OpenTranslateConfig,
  { providerId, to, signal }: { providerId?: string; to?: string; signal?: AbortSignal | null } = {},
): Promise<VisionBoxResult[]> {
  const activeId = providerId || config.activeProvider;
  let providerCfg: ProviderConfig | undefined = config.providers?.[activeId];
  const isVisionCapable = (id: string, p: ProviderConfig | undefined, opts: { allowLocalFallback?: boolean }) =>
    Boolean(p?.supportsVision && p.type !== "chatgpt-oauth" && hasUsableLlmCredentials(id, p, opts));
  if (!isVisionCapable(activeId, providerCfg, { allowLocalFallback: true })) {
    const candidate = Object.entries(config.providers || {}).find(
      ([id, p]) => isVisionCapable(id, p, { allowLocalFallback: false }),
    );
    if (!candidate) {
      throw new Error("圈选截图 OCR 翻译需要配置支持视觉的大模型（OpenAI / Gemini / Claude，或将当前服务切换为本地 Ollama 视觉模型）。");
    }
    providerCfg = candidate[1];
  }

  if (typeof dataUrl !== "string" || dataUrl.length > MAX_VISION_DATAURL_CHARS) {
    throw new Error("截图数据无效或超过大小限制");
  }
  const targetLabel = `${langName(to || config.targetLanguage)} (${to || config.targetLanguage})`;
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error("无效的图片 Data URL");
  const [, rawMime, base64Data] = match;
  const mimeType = rawMime.toLowerCase().trim();
  if (!ALLOWED_VISION_MIMES.has(mimeType)) {
    throw new Error(`不支持的图片格式: ${mimeType}`);
  }

  const sysPrompt =
    "You are an OCR and visual text translation engine. Extract every visible text region in reading order, translate it naturally into " +
    targetLabel +
    ', and return ONLY a valid JSON array of objects: [{"original":"...","translated":"...","box":[x_pct,y_pct,w_pct,h_pct]}] where box coordinates are percentages 0-100 of image width/height.';

  let raw = "";
  if (providerCfg.type === "gemini") {
    raw = await callGemini(
      providerCfg,
      sysPrompt,
      [
        { text: `Extract and translate all text in this image into ${targetLabel} as JSON.` },
        { inline_data: { mime_type: mimeType, data: base64Data } },
      ],
      { signal },
    );
  } else if (providerCfg.type === "claude") {
    raw = await callClaude(
      providerCfg,
      sysPrompt,
      [
        { type: "image", source: { type: "base64", media_type: mimeType, data: base64Data } },
        { type: "text", text: `Extract and translate all text in this image into ${targetLabel} as JSON.` },
      ],
      { signal },
    );
  } else {
    raw = await callOpenAiCompatible(
      { ...providerCfg, stream: false },
      [
        { role: "system", content: sysPrompt },
        {
          role: "user",
          content: [
            { type: "text", text: `Extract and translate all text in this image into ${targetLabel} as JSON.` },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      { signal },
    );
  }

  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    return [{ original: "", translated: raw.trim(), box: [5, 5, 90, 20] }];
  }
  try {
    const parsed: unknown = JSON.parse(jsonMatch[0]);
    return Array.isArray(parsed)
      ? (parsed as VisionBoxResult[])
      : [{ original: "", translated: raw.trim(), box: [5, 5, 90, 20] }];
  } catch {
    return [{ original: "", translated: raw.trim(), box: [5, 5, 90, 20] }];
  }
}
