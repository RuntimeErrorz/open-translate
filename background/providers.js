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
  resolveSceneProviderId,
} from "../shared/constants.js";
import { matchUrlPattern } from "../shared/site-rules.js";
import { collectActiveGlossaryEntries, resolveActiveExpert } from "../shared/ai-experts.js";
import { debugLog } from "../shared/debug.js";
import { maskPiiBatch, maskPiiText, restorePiiBatch } from "../shared/pii-guard.js";
import { translateWithChromeAI } from "./browser-translator.js";
import { callChatgptCodex } from "./chatgpt-oauth.js";
import {
  LLM_PROVIDER_TYPES,
  buildLlmPrompts,
  callClaude,
  callGemini,
  callOpenAiCompatible,
  createIncrementalBatchParser,
  fetchJsonWithRetry,
  splitBatchResult,
} from "./llm-client.js";
import {
  analyzeArticleContext,
  completeAssistantChat,
  lookupDictionaryWord as lookupDictionaryWordBase,
  translateImageWithVision,
} from "./assistant.js";
import {
  decodeHtmlNewlines,
  encodeHtmlNewlines,
  LANGUAGE_MAPS,
  supportsLanguagePair,
  translateWithMtProvider,
} from "./mt-providers.js";
import { detectLang, isSameLang } from "../shared/lang.js";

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

function fastStringHash(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x01000193);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function resolveEffectiveSystemPrompt(providerCfg, expert) {
  const customProviderPrompt =
    typeof providerCfg?.systemPrompt === "string" &&
    providerCfg.systemPrompt.trim() &&
    providerCfg.systemPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()
      ? providerCfg.systemPrompt.trim()
      : "";
  if (customProviderPrompt && (!expert || expert.id === "general")) {
    return customProviderPrompt;
  }
  return expert?.systemPrompt || providerCfg?.systemPrompt || DEFAULT_SYSTEM_PROMPT;
}

/**
 * Compute a deterministic cache variant string incorporating expert, full active site glossary,
 * AI Refined context, and active LLM model/prompt so IndexedDB never serves stale translations across modes.
 */
export function computeTranslationVariant(
  config,
  pageUrl = "",
  articleContext = null,
  providerId = null,
  siteRuleGlossaries = [],
) {
  const parts = [];
  const activeId = providerId || resolveSceneProviderId(config, "webpage");
  const providerCfg = config?.providers?.[activeId];
  if (providerCfg?.model) {
    parts.push(`mdl:${providerCfg.model}`);
  }
  const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
  const effectiveSysPrompt = resolveEffectiveSystemPrompt(providerCfg, expert);
  if (effectiveSysPrompt && effectiveSysPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()) {
    parts.push(`sys:${fastStringHash(effectiveSysPrompt.trim())}`);
  }
  if (expert?.id && expert.id !== "general") {
    parts.push(`exp:${expert.id}`);
  }
  if (providerCfg?.reasoningEffort && providerCfg.type === "chatgpt-oauth") {
    parts.push(`eff:${providerCfg.reasoningEffort}`);
  }
  const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern, siteRuleGlossaries);
  if (glossaryEntries.length > 0) {
    const gSig = glossaryEntries
      .map((g) => `${g.source}=${g.target}`)
      .join("|");
    parts.push(`glo:${glossaryEntries.length}:${fastStringHash(gSig)}`);
  }
  if (articleContext && (articleContext.theme || articleContext.styleGuide || Object.keys(articleContext.terms || {}).length)) {
    const termSig = Object.entries(articleContext.terms || {})
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${k}=${v}`)
      .join("|");
    parts.push(`ctx:${fastStringHash(`${articleContext.theme || ""}\u0000${articleContext.styleGuide || ""}\u0000${termSig}`)}`);
  }
  return parts.join(";");
}

function compileRefusalPatterns(patterns) {
  if (!Array.isArray(patterns)) return [];
  const compiled = [];
  for (const raw of patterns) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      compiled.push(new RegExp(raw, "i"));
    } catch {
      // Skip malformed user pattern
    }
  }
  return compiled;
}

function assertNotRefused(text, providerCfg) {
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

function isEchoedUntranslated(sourceText, translatedText, targetLang) {
  const src = String(sourceText || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const out = String(translatedText || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  if (!src || src.length < 18) return false;
  if (src.toLowerCase() !== out.toLowerCase()) return false;
  const detected = detectLang(src);
  if (detected !== "auto" && isSameLang(detected, targetLang)) return false;
  return true;
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/％3C/gi, "<")
    .replace(/％3E/gi, ">")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#34;/gi, '"')
    .replace(/&#60;/gi, "<")
    .replace(/&#62;/gi, ">")
    .replace(/&#160;|&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

function escapePlainForHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function translateGoogleFree(texts, { from = "auto", to = "zh-CN", signal }) {
  if (!texts.length) return [];
  const spanTagRe = /<span\b[^>]*\bid="\d+"[^>]*>/i;
  const hasHtmlTags = texts.some((t) => spanTagRe.test(t));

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
      ? encodeHtmlNewlines(spanTagRe.test(text) ? text : escapePlainForHtml(text))
      : text;
    formBody.append("q", payloadText);
  }

  try {
    const data = await fetchJsonWithRetry(
      `https://translate.googleapis.com/translate_a/t?${query.toString()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: formBody.toString(),
      },
      { signal, retries: 2, timeoutMs: 15000 },
    );

    if (Array.isArray(data) && data.length === texts.length) {
      return data.map((item, idx) => {
        const raw = Array.isArray(item) ? item[0] : item;
        if (typeof raw !== "string") return texts[idx];
        return hasHtmlTags ? decodeHtmlEntities(decodeHtmlNewlines(raw)) : raw;
      });
    }
    if (texts.length === 1 && Array.isArray(data) && typeof data[0] === "string") {
      return [hasHtmlTags ? decodeHtmlEntities(decodeHtmlNewlines(data[0])) : data[0]];
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  // Bounded concurrency (4) GET fallback to avoid 50-way parallel bursts triggering Google 429 bans
  const out = new Array(texts.length);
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
        hasHtmlTags
          ? decodeHtmlEntities(text.replace(/<span\b[^>]*\bid=["']?\d+["']?[^>]*>|<\/span\s*>/gi, ""))
          : text,
      );
      const data = await fetchJsonWithRetry(url.toString(), { method: "GET" }, { signal, retries: 1, timeoutMs: 12000 });
      const translated = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || "").join("") : "";
      out[idx] = translated || text;
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return out;
}

async function translateDeepL(texts, providerCfg, { from, to, signal }) {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 DeepL API Key");
  const targetLang = LANGUAGE_MAPS.deepl?.[to] || (to === "zh-CN" ? "ZH-HANS" : to === "zh-TW" ? "ZH-HANT" : to.toUpperCase());
  const spanTagRe = /<span\b[^>]*\bid="\d+"[^>]*>/i;
  const payload = {
    text: texts.map((t) => encodeHtmlNewlines(spanTagRe.test(t) ? t : escapePlainForHtml(t))),
    target_lang: targetLang,
    tag_handling: "html",
  };
  if (from && from !== "auto") payload.source_lang = from.split("-")[0].toUpperCase();

  const data = await fetchJsonWithRetry(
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
  return (data.translations || []).map((t, idx) => {
    const raw = decodeHtmlNewlines(t.text || "");
    return spanTagRe.test(texts[idx] || "") ? raw : decodeHtmlEntities(raw);
  });
}

async function translateViaLlm(texts, providerCfg, opts) {
  const isDefaultBatchTpl = !providerCfg.batchPrompt || providerCfg.batchPrompt.trim() === DEFAULT_BATCH_PROMPT.trim();
  const wantIncrementalMarkers = Boolean(
    texts.length > 1 && opts.onItem && isDefaultBatchTpl && providerCfg.stream !== false,
  );
  const { systemPrompt, userPrompt, isBatch, batchProtocol } = buildLlmPrompts(texts, providerCfg, {
    ...opts,
    useBatchMarkers: wantIncrementalMarkers,
  });

  const runSingle = async (sys, user, onDelta) => {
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
    if (typeof opts.onItem === "function") opts.onItem(0, raw);
    return [raw];
  }

  const parser =
    typeof opts.onItem === "function"
      ? createIncrementalBatchParser(texts.length, { mode: batchProtocol, onItem: opts.onItem })
      : null;

  const raw = await runSingle(
    systemPrompt,
    userPrompt,
    parser ? (_delta, full) => parser.push(full) : undefined,
  );

  if (parser) {
    parser.finalize(raw);
    const missing = parser.getMissingIndices();
    if (missing.length === 0) return parser.getItems();

    // Recover ONLY missing slots cleanly instead of re-translating already streamed items!
    const items = [...parser.getItems()];
    for (const idx of missing) {
      const p = buildLlmPrompts([texts[idx]], providerCfg, opts);
      const val = await runSingle(p.systemPrompt, p.userPrompt);
      items[idx] = val;
      opts.onItem(idx, val);
    }
    return items;
  }

  const split = splitBatchResult(raw, texts.length);
  if (split) return split;

  // Fallback: if LLM dropped delimiters cleanly translate each segment one by one
  const fallbackResults = [];
  for (const single of texts) {
    const p = buildLlmPrompts([single], providerCfg, opts);
    fallbackResults.push(await runSingle(p.systemPrompt, p.userPrompt));
  }
  return fallbackResults;
}

async function executeProviderTranslate(activeId, providerCfg, workingTexts, opts) {
  const {
    sourceLang,
    targetLang,
    pageUrl,
    config,
    articleContext,
    siteRuleGlossaries = [],
    signal,
    onDelta,
    onItem,
  } = opts;
  const type = providerCfg.type || activeId;

  if (type === "google-free") {
    return translateGoogleFree(workingTexts, { from: sourceLang, to: targetLang, signal });
  }
  if (type === "chrome-ai") {
    return translateWithChromeAI(workingTexts, { from: sourceLang, to: targetLang, signal });
  }
  if (type === "deepl") {
    return translateDeepL(workingTexts, providerCfg, { from: sourceLang, to: targetLang, signal });
  }
  if (MT_PROVIDER_TYPES.has(type)) {
    return translateWithMtProvider(activeId, providerCfg, workingTexts, {
      from: sourceLang,
      to: targetLang,
      signal,
    });
  }
  if (LLM_PROVIDER_TYPES.has(type)) {
    const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
    const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern, siteRuleGlossaries);
    const effectiveSysPrompt = resolveEffectiveSystemPrompt(providerCfg, expert);
    return translateViaLlm(workingTexts, providerCfg, {
      to: targetLang,
      glossary: glossaryEntries,
      expertPrompt: effectiveSysPrompt,
      articleContext,
      signal,
      onDelta,
      onItem,
    });
  }
  throw new Error(`不支持的服务类型: ${type}`);
}

export async function translateTextsWithMeta(
  texts,
  config,
  {
    providerId,
    scene = "webpage",
    pageUrl = "",
    articleContext = null,
    siteRuleGlossaries = [],
    from,
    to,
    signal,
    onDelta,
    onItem,
    disableFallback = false,
  } = {},
) {
  const activeId = providerId || resolveSceneProviderId(config, scene);
  const providerCfg = config.providers?.[activeId];
  if (!providerCfg) throw new Error(`未知的翻译服务: ${activeId}`);

  const targetLang = to || config.targetLanguage || "zh-CN";
  const sourceLang = from || config.sourceLanguage || "auto";
  debugLog(config, "providers", "translateBatch", { activeId, scene, count: texts.length, from: sourceLang, to: targetLang });

  let workingTexts = texts;
  let piiTokens = null;
  if (config.enablePiiMasking) {
    const masked = maskPiiBatch(texts);
    workingTexts = masked.maskedTexts;
    piiTokens = masked.tokenLists;
  }

  const isLlmProvider = LLM_PROVIDER_TYPES.has(providerCfg.type || activeId);
  const fallbackId = providerCfg.fallbackService;
  const canFallback = Boolean(!disableFallback && fallbackId && fallbackId !== activeId && config.providers?.[fallbackId]);

  let usedProviderId = activeId;
  let primaryError = null;
  let translated;
  try {
    if (!supportsLanguagePair(providerCfg.type || activeId, sourceLang, targetLang)) {
      throw new Error(`Service "${providerCfg.name || activeId}" does not support ${sourceLang} -> ${targetLang}`);
    }
    translated = await executeProviderTranslate(activeId, providerCfg, workingTexts, {
      sourceLang,
      targetLang,
      pageUrl,
      config,
      articleContext,
      siteRuleGlossaries,
      signal,
      onDelta,
      onItem: piiTokens
        ? (idx, txt) => {
            if (typeof onItem === "function") {
              const [restored] = restorePiiBatch([txt], [piiTokens[idx]]);
              onItem(idx, restored, activeId);
            }
          }
        : onItem
          ? (idx, txt) => onItem(idx, txt, activeId)
          : undefined,
    });

    // sameTextFallback (parity with 1.36.5_0 & OIT partial fallback):
    // if an LLM echoes substantive non-target-language paragraphs unchanged, recover ONLY those items via fallbackService.
    if (isLlmProvider && canFallback && !signal?.aborted && Array.isArray(translated)) {
      const echoedIndices = [];
      for (let i = 0; i < workingTexts.length; i++) {
        if (isEchoedUntranslated(workingTexts[i], translated[i], targetLang)) {
          echoedIndices.push(i);
        }
      }
      if (echoedIndices.length > 0) {
        try {
          const fbTexts = echoedIndices.map((i) => workingTexts[i]);
          const fbOut = await executeProviderTranslate(fallbackId, config.providers[fallbackId], fbTexts, {
            sourceLang,
            targetLang,
            pageUrl,
            config,
            articleContext,
            siteRuleGlossaries,
            signal,
          });
          translated = [...translated];
          echoedIndices.forEach((origIdx, k) => {
            if (fbOut?.[k] && fbOut[k] !== workingTexts[origIdx]) {
              translated[origIdx] = fbOut[k];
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
    if (!signal?.aborted && canFallback) {
      primaryError = primaryErr;
      usedProviderId = fallbackId;
      debugLog(config, "providers", "fallback", { from: activeId, to: fallbackId, reason: primaryErr?.message });
      const fbCfg = config.providers[fallbackId];
      if (!supportsLanguagePair(fbCfg.type || fallbackId, sourceLang, targetLang)) {
        throw primaryErr;
      }
      translated = await executeProviderTranslate(fallbackId, fbCfg, workingTexts, {
        sourceLang,
        targetLang,
        pageUrl,
        config,
        articleContext,
        siteRuleGlossaries,
        signal,
        onDelta,
        onItem: piiTokens
          ? (idx, txt) => {
              if (typeof onItem === "function") {
                const [restored] = restorePiiBatch([txt], [piiTokens[idx]]);
                onItem(idx, restored, fallbackId);
              }
            }
          : onItem
            ? (idx, txt) => onItem(idx, txt, fallbackId)
            : undefined,
      });
    } else {
      throw primaryErr;
    }
  }

  if (piiTokens) {
    translated = restorePiiBatch(translated, piiTokens);
  }
  return { translations: translated, providerId: usedProviderId, primaryError };
}

export async function translateTexts(texts, config, opts = {}) {
  const { translations, providerId } = await translateTextsWithMeta(texts, config, opts);
  if (typeof opts?.onProviderUsed === "function") opts.onProviderUsed(providerId);
  return translations;
}

export async function lookupDictionaryWord(word, config, opts = {}) {
  return lookupDictionaryWordBase(word, config, { ...opts, translateFn: translateTexts });
}

/**
 * Live latency & health verification for any configured translation provider.
 */
export async function testTranslationService(providerId, config) {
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
    return { ok: false, latencyMs: Date.now() - start, error: err?.message || String(err) };
  }
}
