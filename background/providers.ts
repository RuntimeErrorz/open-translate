/**
 * Multi-provider translation engine supporting:
 * - Google Translate Free (POST /translate_a/t?format=html + GET /translate_a/single fallback)
 * - Bing Free (Edge Auth v3 HTML + translatetext fallback)
 * - Chrome Built-in On-Device AI (Translator API)
 * - ChatGPT Codex OAuth (device-code auth + SSE Responses API)
 * - OpenAI & 14 OpenAI-compatible presets (DeepSeek, OpenRouter, SiliconFlow, Zhipu, Moonshot, Groq, Ollama, LM Studio, etc.)
 * - Azure OpenAI, Anthropic Claude, Google Gemini
 * - 14 Cloud & Self-Hosted MT Providers + Custom HTTP JSON + Mock
 * - Refusal pattern check, language-pair check, automatic fallbackService failover
 * - Single-word Dictionary lookup & SidePanel AI Chat streaming
 */

import {
  DEFAULT_BATCH_PROMPT,
  DEFAULT_SYSTEM_PROMPT,
  SCENE_SYSTEM_PROMPTS,
  resolveSceneProviderId,
} from "../shared/constants.ts";
import { matchUrlPattern } from "../shared/site-rules.ts";
import {
  collectActiveGlossaryEntries,
  maskMtGlossaryBatch,
  resolveActiveExpert,
  restoreMtGlossaryBatch,
} from "../shared/ai-experts.ts";
import { debugLog } from "../shared/debug.ts";
import { maskPiiBatch, restorePiiBatch } from "../shared/pii-guard.ts";
import type {
  AiExpert,
  ArticleContext,
  GlossaryEntry,
  LightweightPageContext,
  MtGlossaryToken,
  OpenTranslateConfig,
  PiiToken,
  PlaceholderStyle,
  ProviderConfig,
  SceneName,
} from "../shared/types.ts";
import { translateWithChromeAI } from "./browser-translator.ts";
import { callChatgptCodex } from "./chatgpt-oauth.ts";
import { decodeHtmlEntities, escapePlainForHtml, hasInlineSpanTag, type HttpError } from "./http-utils.ts";
import { scrubErrorMessage } from "./sw-config.ts";
import {
  LLM_PROVIDER_TYPES,
  buildLlmPrompts,
  callClaude,
  callGemini,
  callOpenAiCompatible,
  createIncrementalBatchParser,
  decodeCompactPlaceholders,
  encodeCompactPlaceholders,
  fetchJsonWithRetry,
  splitBatchResult,
  type SseDeltaCallback,
} from "./llm-client.ts";
import {
  analyzeArticleContext,
  completeAssistantChat,
  lookupDictionaryWord as lookupDictionaryWordBase,
  translateImageWithVision,
  type DictionaryLookupResult,
} from "./assistant.ts";
import {
  decodeHtmlNewlines,
  encodeHtmlNewlines,
  LANGUAGE_MAPS,
  supportsLanguagePair,
  translateWithMtProvider,
} from "./mt-providers.ts";
import { detectLang, isSameLang } from "../shared/lang.ts";

export interface TranslateTextsOptions {
  providerId?: string;
  scene?: SceneName;
  pageUrl?: string;
  articleContext?: ArticleContext | null;
  pageContext?: LightweightPageContext | null;
  siteRuleGlossaries?: Array<GlossaryEntry | string>;
  from?: string;
  to?: string;
  signal?: AbortSignal | null;
  onDelta?: SseDeltaCallback;
  onItem?: (idx: number, text: string, providerId: string) => void;
  disableFallback?: boolean;
  runWithPermit?: ((targetId: string, fn: () => Promise<string[]>) => Promise<string[]>) | null;
  onProviderUsed?: (providerId: string) => void;
}

export interface TranslateTextsMetaResult {
  translations: string[];
  providerId: string;
  primaryError: unknown;
  fallbackRecoveredIndices: number[] | null;
  fallbackProviderId: string | null;
}

export interface TestServiceResult {
  ok: boolean;
  latencyMs: number;
  sample?: string;
  error?: string;
}

export {
  analyzeArticleContext,
  buildLlmPrompts,
  completeAssistantChat,
  createIncrementalBatchParser,
  splitBatchResult,
  translateImageWithVision,
};

export const DEFAULT_REFUSAL_PATTERNS = Object.freeze([
  "^\\s*(?:I'?m sorry|I apologize|Sorry),?\\s+I\\s+(?:cannot|can't|am unable to)\\b",
  "^\\s*As an AI(?:\\s+language\\s+model)?\\b",
  "^\\s*I\\s+(?:cannot|can't)\\s+(?:fulfill|assist with|translate|comply with)\\b",
  "^\\s*(?:抱歉|对不起)[，,]?\\s*我(?:无法|不能)(?:翻译|提供|满足|协助)",
  "^\\s*作为(?:一个)?人工智能",
]);

const MT_PROVIDER_TYPES = new Set([
  "bing-free",
  "deeplx",
  "azure-translator",
  "volcengine",
  "tencent",
  "baidu",
  "youdao",
  "caiyun",
  "aliyun",
  "papago",
  "yandex-free",
  "transmart",
  "niutrans",
  "openl",
  "custom-http",
  "mock",
]);

function fastStringHash(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x01000193);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function resolveEffectiveSystemPrompt(
  providerCfg: ProviderConfig | null | undefined,
  expert: AiExpert | null | undefined,
  scene: SceneName | string = "webpage",
): string {
  const customProviderPrompt =
    typeof providerCfg?.systemPrompt === "string" &&
    providerCfg.systemPrompt.trim() &&
    providerCfg.systemPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()
      ? providerCfg.systemPrompt.trim()
      : "";
  if (customProviderPrompt && (!expert || expert.id === "general")) {
    return customProviderPrompt;
  }
  if (expert?.id && expert.id !== "general" && expert.systemPrompt) {
    return expert.systemPrompt;
  }
  const scenePrompts = SCENE_SYSTEM_PROMPTS as Record<string, string>;
  if (scene && scene !== "webpage" && scenePrompts[scene]) {
    return scenePrompts[scene];
  }
  return expert?.systemPrompt || providerCfg?.systemPrompt || DEFAULT_SYSTEM_PROMPT;
}

/**
 * Compute a deterministic cache variant string incorporating expert, full active site glossary,
 * AI Refined context, scene prompt, and active LLM model/prompt so IndexedDB never serves stale translations across modes.
 */
export function computeTranslationVariant(
  config: Partial<OpenTranslateConfig> | null | undefined,
  pageUrl = "",
  articleContext: ArticleContext | null = null,
  providerId: string | null = null,
  siteRuleGlossaries: Array<GlossaryEntry | string> = [],
  { scene = "webpage", pageContext = null }: { scene?: SceneName; pageContext?: LightweightPageContext | null } = {},
): string {
  const parts: string[] = [];
  const activeId = providerId || resolveSceneProviderId(config as OpenTranslateConfig, scene);
  const providerCfg = config?.providers?.[activeId];
  const isLlm = LLM_PROVIDER_TYPES.has(providerCfg?.type || activeId);
  if (providerCfg?.model) {
    parts.push(`mdl:${providerCfg.model}`);
  }
  if (providerCfg?.deployment) {
    parts.push(`dep:${providerCfg.deployment}`);
  }
  if (activeId === "custom-http" || providerCfg?.type === "custom-http") {
    const httpSig = [
      providerCfg?.url || providerCfg?.apiUrl || providerCfg?.endpoint || "",
      providerCfg?.method || "POST",
      providerCfg?.requestBodyTemplate || "",
      providerCfg?.responseJsonPath || "",
    ].join("\u0000");
    if (httpSig.replace(/\u0000/g, "")) {
      parts.push(`ep:${fastStringHash(httpSig)}`);
    }
  } else if (isLlm && (providerCfg?.endpoint || providerCfg?.apiUrl)) {
    parts.push(`ep:${fastStringHash(String(providerCfg.endpoint || providerCfg.apiUrl))}`);
  }
  if (isLlm) {
    if (providerCfg?.temperature !== undefined && providerCfg?.temperature !== 0) {
      parts.push(`tmp:${providerCfg.temperature}`);
    }
    if (
      typeof providerCfg?.batchPrompt === "string" &&
      providerCfg.batchPrompt.trim() &&
      providerCfg.batchPrompt.trim() !== DEFAULT_BATCH_PROMPT.trim()
    ) {
      parts.push(`bp:${fastStringHash(providerCfg.batchPrompt.trim())}`);
    }
    const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
    const effectiveSysPrompt = resolveEffectiveSystemPrompt(providerCfg, expert, scene);
    if (effectiveSysPrompt && effectiveSysPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()) {
      parts.push(`sys:${fastStringHash(effectiveSysPrompt.trim())}`);
    }
    if (expert?.id && expert.id !== "general") {
      parts.push(`exp:${expert.id}`);
    }
    if (scene && scene !== "webpage" && (SCENE_SYSTEM_PROMPTS as Record<string, string>)[scene]) {
      parts.push(`sc:${scene}`);
    }
    if (providerCfg?.placeholderStyle === "compact" || config?.llmPlaceholderStyle === "compact") {
      parts.push("ph:c");
    }
    if (providerCfg?.reasoningEffort && providerCfg.type === "chatgpt-oauth") {
      parts.push(`eff:${providerCfg.reasoningEffort}`);
    }
  }
  const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern, siteRuleGlossaries);
  if (glossaryEntries.length > 0 && (isLlm || config?.enableMtGlossaries !== false)) {
    const gSig = glossaryEntries
      .map((g) => `${g.source}=${g.target}`)
      .join("|");
    parts.push(`glo:${glossaryEntries.length}:${fastStringHash(gSig)}`);
  } else if (!isLlm && glossaryEntries.length > 0 && config?.enableMtGlossaries === false) {
    parts.push("mtGlo:0");
  }
  if (isLlm) {
    if (articleContext && (articleContext.theme || articleContext.styleGuide || Object.keys(articleContext.terms || {}).length)) {
      const termSig = Object.entries(articleContext.terms || {})
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => `${k}=${v}`)
        .join("|");
      parts.push(`ctx:${fastStringHash(`${articleContext.theme || ""}\u0000${articleContext.styleGuide || ""}\u0000${termSig}`)}`);
    } else if (config?.enableLightweightPageContext !== false && (pageContext?.title || pageContext?.summary)) {
      const ctxStr = `${String(pageContext.title || "").slice(0, 140)}\u0000${String(pageContext.summary || "").slice(0, 420)}`;
      parts.push(`pt:${fastStringHash(ctxStr)}`);
    }
  }
  return parts.join(";");
}

function compileRefusalPatterns(patterns: unknown): RegExp[] {
  if (!Array.isArray(patterns)) return [];
  const compiled: RegExp[] = [];
  for (const raw of patterns) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      compiled.push(new RegExp(raw, "im"));
    } catch {
      // Skip malformed user pattern
    }
  }
  return compiled;
}

function assertNotRefused(text: string, providerCfg: ProviderConfig | null | undefined): void {
  const merged = [
    ...(providerCfg?.disableDefaultRefusals ? [] : DEFAULT_REFUSAL_PATTERNS),
    ...(Array.isArray(providerCfg?.ignoreResRegexs) ? providerCfg.ignoreResRegexs : []),
  ];
  const patterns = compileRefusalPatterns(merged);
  if (!patterns.length) return;
  for (const re of patterns) {
    if (re.test(text)) {
      throw new Error(`Translation response rejected by refusal pattern (${re.source}).`);
    }
  }
}

function isEchoedUntranslated(sourceText: unknown, translatedText: unknown, targetLang: string): boolean {
  const src = String(sourceText || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const out = String(translatedText || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  if (!src || src.length < 18) return false;
  if (src.toLowerCase() !== out.toLowerCase()) return false;
  const detected = detectLang(src);
  if (detected !== "auto" && isSameLang(detected, targetLang)) return false;
  return true;
}

async function translateGoogleFree(
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: { from?: string; to?: string; signal?: AbortSignal | null },
): Promise<string[]> {
  if (!texts.length) return [];
  const hasHtmlTags = texts.some((t) => hasInlineSpanTag(t));

  const query = new URLSearchParams({
    client: "gtx",
    dt: "t",
    sl: from || "auto",
    tl: to,
  });
  if (hasHtmlTags) query.set("format", "html");

  const formBody = new URLSearchParams();
  for (const text of texts) {
    const payloadText = hasHtmlTags
      ? encodeHtmlNewlines(hasInlineSpanTag(text) ? text : escapePlainForHtml(text))
      : text;
    formBody.append("q", payloadText);
  }

  try {
    const data = await fetchJsonWithRetry<unknown>(
      `https://translate.googleapis.com/translate_a/t?${query.toString()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: formBody.toString(),
      },
      { signal, retries: 2, timeoutMs: 15000 },
    );

    if (Array.isArray(data) && data.length === texts.length) {
      return data.map((item: unknown, idx) => {
        const raw = Array.isArray(item) ? item[0] : item;
        if (typeof raw !== "string") return texts[idx];
        return hasHtmlTags ? decodeHtmlEntities(decodeHtmlNewlines(raw)) : raw;
      });
    }
    if (texts.length === 1 && Array.isArray(data) && typeof data[0] === "string") {
      return [hasHtmlTags ? decodeHtmlEntities(decodeHtmlNewlines(data[0])) : data[0]];
    }
  } catch (err) {
    if (signal?.aborted || (err as HttpError | null)?.status === 429) throw err;
  }

  // Bounded concurrency (4) GET fallback to avoid 50-way parallel bursts triggering Google 429 bans
  const out = new Array<string>(texts.length);
  let cursor = 0;
  const workerCount = Math.min(4, texts.length);
  const worker = async () => {
    while (cursor < texts.length) {
      if (signal?.aborted) throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
      const idx = cursor++;
      const text = texts[idx];
      const url = new URL("https://translate.googleapis.com/translate_a/single");
      url.searchParams.set("client", "gtx");
      url.searchParams.set("sl", from || "auto");
      url.searchParams.set("tl", to);
      url.searchParams.set("dt", "t");
      url.searchParams.set(
        "q",
        hasInlineSpanTag(text)
          ? decodeHtmlEntities(text.replace(/<span\b[^>]*\bid=["']?\d+["']?[^>]*>|<\/span\s*>/gi, ""))
          : text,
      );
      const data = await fetchJsonWithRetry<unknown[]>(url.toString(), { method: "GET" }, { signal, retries: 1, timeoutMs: 12000 });
      const segs = Array.isArray(data?.[0]) ? (data[0] as Array<unknown[]>) : null;
      const translated = segs ? segs.map((seg) => (typeof seg?.[0] === "string" ? seg[0] : "")).join("") : "";
      out[idx] = translated || text;
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return out;
}

async function translateDeepL(
  texts: string[],
  providerCfg: ProviderConfig,
  { from, to, signal }: { from?: string; to: string; signal?: AbortSignal | null },
): Promise<string[]> {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 DeepL API Key");
  const targetLang = LANGUAGE_MAPS.deepl?.[to] || (to === "zh-CN" ? "ZH-HANS" : to === "zh-TW" ? "ZH-HANT" : to.toUpperCase());
  const spanTagRe = /<span\b[^>]*\bid="\d+"[^>]*>/i;
  const payload: Record<string, unknown> = {
    text: texts.map((t) => encodeHtmlNewlines(spanTagRe.test(t) ? t : escapePlainForHtml(t))),
    target_lang: targetLang,
    tag_handling: "html",
  };
  if (from && from !== "auto") payload.source_lang = from.split("-")[0].toUpperCase();

  const data = await fetchJsonWithRetry<{ translations?: Array<{ text?: string }> }>(
    providerCfg.apiUrl || "https://api-free.deepl.com/v2/translate",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `DeepL-Auth-Key ${providerCfg.apiKey}`,
      },
      body: JSON.stringify(payload),
    },
    { signal, timeoutMs: Number(providerCfg.timeoutMs) || 30000 },
  );
  if (!Array.isArray(data?.translations) || data.translations.length !== texts.length) {
    throw new Error(`DeepL returned ${data?.translations?.length ?? 0} translations for ${texts.length} inputs.`);
  }
  return data.translations.map((t, idx) => {
    const raw = decodeHtmlNewlines(t.text || "");
    return spanTagRe.test(texts[idx] || "") ? raw : decodeHtmlEntities(raw);
  });
}

interface TranslateViaLlmOpts {
  from?: string;
  to: string;
  scene?: SceneName | string;
  glossary?: GlossaryEntry[];
  expertPrompt?: string;
  articleContext?: ArticleContext | null;
  pageContext?: LightweightPageContext | null;
  placeholderStyle?: PlaceholderStyle;
  signal?: AbortSignal | null;
  onDelta?: SseDeltaCallback;
  onItem?: (idx: number, text: string) => void;
}

async function translateViaLlm(texts: string[], providerCfg: ProviderConfig, opts: TranslateViaLlmOpts): Promise<string[]> {
  const useCompact = opts.placeholderStyle === "compact";
  const llmTexts = useCompact ? texts.map(encodeCompactPlaceholders) : texts;
  const decodeItem = (idx: number, txt: string | null): string =>
    useCompact ? decodeCompactPlaceholders(txt, texts[idx]) : String(txt ?? "");
  const wrappedOnItem =
    typeof opts.onItem === "function"
      ? (idx: number, txt: string) => opts.onItem!(idx, decodeItem(idx, txt))
      : undefined;

  const isDefaultBatchTpl = !providerCfg.batchPrompt || providerCfg.batchPrompt.trim() === DEFAULT_BATCH_PROMPT.trim();
  const wantIncrementalMarkers = Boolean(
    llmTexts.length > 1 && wrappedOnItem && isDefaultBatchTpl && providerCfg.stream !== false,
  );
  const { systemPrompt, userPrompt, isBatch, batchProtocol } = buildLlmPrompts(llmTexts, providerCfg, {
    ...opts,
    useBatchMarkers: wantIncrementalMarkers,
  });

  const runSingle = async (sys: string, user: string, onDelta?: SseDeltaCallback): Promise<string> => {
    let output = "";
    if (providerCfg.type === "claude") {
      output = await callClaude(providerCfg, sys, user, { signal: opts.signal, onDelta });
    } else if (providerCfg.type === "gemini") {
      output = await callGemini(providerCfg, sys, [{ text: user }], { signal: opts.signal, onDelta });
    } else if (providerCfg.type === "chatgpt-oauth") {
      output = await callChatgptCodex({
        systemPrompt: sys,
        messages: [{ role: "user", content: user }],
        model: providerCfg.model,
        reasoningEffort: providerCfg.reasoningEffort || "low",
        signal: opts.signal,
        onPartial: onDelta ? (full, delta) => onDelta(delta, full) : undefined,
      });
    } else {
      output = await callOpenAiCompatible(
        providerCfg,
        [
          { role: "system", content: sys },
          { role: "user", content: user },
        ],
        { signal: opts.signal, onDelta },
      );
    }
    assertNotRefused(output, providerCfg);
    return output;
  };

  if (!isBatch) {
    const raw = await runSingle(systemPrompt, userPrompt, opts.onDelta);
    const decoded = decodeItem(0, raw);
    if (typeof opts.onItem === "function") opts.onItem(0, decoded);
    return [decoded];
  }

  const parser =
    typeof wrappedOnItem === "function"
      ? createIncrementalBatchParser(llmTexts.length, { mode: batchProtocol, onItem: wrappedOnItem })
      : null;

  const raw = await runSingle(
    systemPrompt,
    userPrompt,
    parser ? (_delta, full) => parser.push(full) : undefined,
  );

  if (parser) {
    parser.finalize(raw);
    const missing = parser.getMissingIndices();
    if (missing.length === 0) return parser.getItems().map((v, idx) => decodeItem(idx, v));

    // Recover ONLY missing slots cleanly instead of re-translating already streamed items!
    const items = parser.getItems().map((v, idx) => (v != null ? decodeItem(idx, v) : null));
    for (const idx of missing) {
      const p = buildLlmPrompts([llmTexts[idx]], providerCfg, opts);
      const val = decodeItem(idx, await runSingle(p.systemPrompt, p.userPrompt));
      items[idx] = val;
      opts.onItem!(idx, val);
    }
    return items as string[];
  }

  const split = splitBatchResult(raw, llmTexts.length);
  if (split) return split.map((v, idx) => decodeItem(idx, v));

  // Fallback: if LLM dropped delimiters cleanly translate each segment one by one
  const fallbackResults: string[] = [];
  for (let i = 0; i < llmTexts.length; i++) {
    const p = buildLlmPrompts([llmTexts[i]], providerCfg, opts);
    fallbackResults.push(decodeItem(i, await runSingle(p.systemPrompt, p.userPrompt)));
  }
  return fallbackResults;
}

interface ExecuteProviderOpts {
  sourceLang: string;
  targetLang: string;
  scene?: SceneName;
  pageUrl: string;
  config: OpenTranslateConfig;
  articleContext: ArticleContext | null;
  pageContext?: LightweightPageContext | null;
  siteRuleGlossaries?: Array<GlossaryEntry | string>;
  signal?: AbortSignal | null;
  onDelta?: SseDeltaCallback;
  onItem?: (idx: number, text: string) => void;
}

async function executeProviderTranslate(
  activeId: string,
  providerCfg: ProviderConfig,
  workingTexts: string[],
  opts: ExecuteProviderOpts,
): Promise<string[]> {
  const {
    sourceLang,
    targetLang,
    scene = "webpage",
    pageUrl,
    config,
    articleContext,
    pageContext = null,
    siteRuleGlossaries = [],
    signal,
    onDelta,
    onItem,
  } = opts;
  const type = providerCfg.type || activeId;

  if (LLM_PROVIDER_TYPES.has(type)) {
    const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
    const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern, siteRuleGlossaries);
    const effectiveSysPrompt = resolveEffectiveSystemPrompt(providerCfg, expert, scene);
    const placeholderStyle = providerCfg.placeholderStyle || config?.llmPlaceholderStyle || "html";
    return translateViaLlm(workingTexts, providerCfg, {
      from: sourceLang,
      to: targetLang,
      scene,
      glossary: glossaryEntries,
      expertPrompt: effectiveSysPrompt,
      articleContext,
      pageContext: config?.enableLightweightPageContext !== false ? pageContext : null,
      placeholderStyle,
      signal,
      onDelta,
      onItem,
    });
  }

  // Unified Glossary Protection for ALL non-LLM machine translation engines (Google, Bing, DeepL, Chrome AI, 14 MT adapters)
  let mtInputs = workingTexts;
  let glossaryTokenLists: MtGlossaryToken[][] | null = null;
  if (config?.enableMtGlossaries !== false) {
    const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern, siteRuleGlossaries);
    if (glossaryEntries.length > 0) {
      const masked = maskMtGlossaryBatch(workingTexts, glossaryEntries);
      if (masked.hasAny) {
        mtInputs = masked.maskedTexts;
        glossaryTokenLists = masked.tokenLists;
      }
    }
  }

  let mtOut: string[];
  if (type === "google-free") {
    mtOut = await translateGoogleFree(mtInputs, { from: sourceLang, to: targetLang, signal });
  } else if (type === "chrome-ai") {
    mtOut = await translateWithChromeAI(mtInputs, { from: sourceLang, to: targetLang, signal });
  } else if (type === "deepl") {
    mtOut = await translateDeepL(mtInputs, providerCfg, { from: sourceLang, to: targetLang, signal });
  } else if (MT_PROVIDER_TYPES.has(type)) {
    mtOut = await translateWithMtProvider(activeId, providerCfg, mtInputs, {
      from: sourceLang,
      to: targetLang,
      signal,
    });
  } else {
    throw new Error(`不支持的服务类型: ${type}`);
  }

  return glossaryTokenLists ? restoreMtGlossaryBatch(mtOut, glossaryTokenLists) : mtOut;
}

export async function translateTextsWithMeta(
  texts: string[],
  config: OpenTranslateConfig,
  {
    providerId,
    scene = "webpage",
    pageUrl = "",
    articleContext = null,
    pageContext = null,
    siteRuleGlossaries = [],
    from,
    to,
    signal,
    onDelta,
    onItem,
    disableFallback = false,
    runWithPermit = null,
  }: TranslateTextsOptions = {},
): Promise<TranslateTextsMetaResult> {
  const activeId = providerId || resolveSceneProviderId(config, scene);
  const providerCfg = config.providers?.[activeId];
  if (!providerCfg) throw new Error(`未知的翻译服务: ${activeId}`);

  const targetLang = to || config.targetLanguage || "zh-CN";
  const sourceLang = from || config.sourceLanguage || "auto";
  debugLog(Boolean(config.debug), "providers", "translateBatch", { activeId, scene, count: texts.length, from: sourceLang, to: targetLang });

  let workingTexts = texts;
  let piiTokens: PiiToken[][] | null = null;
  if (config.enablePiiMasking) {
    const masked = maskPiiBatch(texts);
    workingTexts = masked.maskedTexts;
    piiTokens = masked.tokenLists;
  }

  const isLlmProvider = LLM_PROVIDER_TYPES.has(providerCfg.type || activeId);
  const fallbackId = providerCfg.fallbackService;
  const canFallback = Boolean(!disableFallback && fallbackId && fallbackId !== activeId && config.providers?.[fallbackId]);

  const invokeWithPermit = (targetId: string, fn: () => Promise<string[]>): Promise<string[]> =>
    typeof runWithPermit === "function" ? runWithPermit(targetId, fn) : fn();

  let usedProviderId = activeId;
  let primaryError: unknown = null;
  const fallbackRecoveredIndices = new Set<number>();
  let translated: string[];
  try {
    if (!supportsLanguagePair(providerCfg.type || activeId, sourceLang, targetLang)) {
      throw new Error(`Service "${providerCfg.name || activeId}" does not support ${sourceLang} -> ${targetLang}`);
    }
    translated = await invokeWithPermit(activeId, () =>
      executeProviderTranslate(activeId, providerCfg, workingTexts, {
        sourceLang,
        targetLang,
        scene,
        pageUrl,
        config,
        articleContext,
        pageContext,
        siteRuleGlossaries,
        signal,
        onDelta,
        onItem: piiTokens
          ? (idx, txt) => {
              if (typeof onItem === "function") {
                const [restored] = restorePiiBatch([txt], [piiTokens![idx]]);
                onItem(idx, restored, activeId);
              }
            }
          : onItem
            ? (idx, txt) => onItem(idx, txt, activeId)
            : undefined,
      }),
    );

    // sameTextFallback (parity with 1.36.5_0 & OIT partial fallback):
    // if an LLM echoes substantive non-target-language paragraphs unchanged, recover ONLY those items via fallbackService.
    if (isLlmProvider && canFallback && fallbackId && !signal?.aborted && Array.isArray(translated)) {
      const echoedIndices: number[] = [];
      for (let i = 0; i < workingTexts.length; i++) {
        if (isEchoedUntranslated(workingTexts[i], translated[i], targetLang)) {
          echoedIndices.push(i);
        }
      }
      if (echoedIndices.length > 0 && supportsLanguagePair(config.providers[fallbackId]?.type || fallbackId, sourceLang, targetLang)) {
        try {
          const fbTexts = echoedIndices.map((i) => workingTexts[i]);
          const fbOut = await invokeWithPermit(fallbackId, () =>
            executeProviderTranslate(fallbackId, config.providers[fallbackId], fbTexts, {
              sourceLang,
              targetLang,
              scene,
              pageUrl,
              config,
              articleContext,
              pageContext,
              siteRuleGlossaries,
              signal,
            }),
          );
          translated = [...translated];
          echoedIndices.forEach((origIdx, k) => {
            if (fbOut?.[k] && fbOut[k] !== workingTexts[origIdx]) {
              translated[origIdx] = fbOut[k];
              fallbackRecoveredIndices.add(origIdx);
              if (typeof onItem === "function") {
                const outItem = piiTokens ? restorePiiBatch([fbOut[k]], [piiTokens[origIdx]])[0] : fbOut[k];
                onItem(origIdx, outItem, fallbackId);
              }
            }
          });
        } catch {
          // Keep primary result if partial fallback fails
        }
      }
    }
  } catch (primaryErr) {
    if (!signal?.aborted && canFallback && fallbackId) {
      primaryError = primaryErr;
      usedProviderId = fallbackId;
      debugLog(Boolean(config.debug), "providers", "fallback", {
        from: activeId,
        to: fallbackId,
        reason: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
      });
      const fbCfg = config.providers[fallbackId];
      if (!supportsLanguagePair(fbCfg.type || fallbackId, sourceLang, targetLang)) {
        throw primaryErr;
      }
      translated = await invokeWithPermit(fallbackId, () =>
        executeProviderTranslate(fallbackId, fbCfg, workingTexts, {
          sourceLang,
          targetLang,
          scene,
          pageUrl,
          config,
          articleContext,
          pageContext,
          siteRuleGlossaries,
          signal,
          onDelta,
          onItem: piiTokens
            ? (idx, txt) => {
                if (typeof onItem === "function") {
                  const [restored] = restorePiiBatch([txt], [piiTokens![idx]]);
                  onItem(idx, restored, fallbackId);
                }
              }
            : onItem
              ? (idx, txt) => onItem(idx, txt, fallbackId)
              : undefined,
        }),
      );
    } else {
      throw primaryErr;
    }
  }

  if (piiTokens) {
    translated = restorePiiBatch(translated, piiTokens);
  }
  return {
    translations: translated,
    providerId: usedProviderId,
    primaryError,
    fallbackRecoveredIndices: fallbackRecoveredIndices.size ? Array.from(fallbackRecoveredIndices) : null,
    fallbackProviderId: fallbackRecoveredIndices.size && fallbackId ? fallbackId : null,
  };
}

export async function translateTexts(texts: string[], config: OpenTranslateConfig, opts: TranslateTextsOptions = {}): Promise<string[]> {
  const { translations, providerId } = await translateTextsWithMeta(texts, config, opts);
  if (typeof opts?.onProviderUsed === "function") opts.onProviderUsed(providerId);
  return translations;
}

export async function lookupDictionaryWord(
  word: string,
  config: OpenTranslateConfig,
  opts: { to?: string; from?: string; signal?: AbortSignal | null } = {},
): Promise<DictionaryLookupResult> {
  return lookupDictionaryWordBase(word, config, { ...opts, translateFn: translateTexts });
}

/**
 * Live latency & health verification for any configured translation provider.
 */
export async function testTranslationService(providerId: string, config: OpenTranslateConfig): Promise<TestServiceResult> {
  const start = Date.now();
  try {
    const [sample] = await translateTexts(["Hello, world!"], config, {
      providerId,
      from: "en",
      to: config.targetLanguage || "zh-CN",
      disableFallback: true,
    });
    return { ok: true, latencyMs: Date.now() - start, sample: sample || "" };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: scrubErrorMessage(err instanceof Error ? err.message : String(err)) };
  }
}
