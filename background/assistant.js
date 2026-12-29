/**
 * AI Assistant, Article Context Extraction, Dictionary Lookup & Vision OCR.
 * Extracted from `background/providers.js` for clean single-responsibility architecture.
 */

import { resolveSceneProviderId } from "../shared/constants.js";
import { maskPiiText } from "../shared/pii-guard.js";
import { callChatgptCodex } from "./chatgpt-oauth.js";
import {
  callClaude,
  callGemini,
  callOpenAiCompatible,
  hasUsableLlmCredentials,
  langName,
} from "./llm-client.js";

/**
 * AI Refined Stage-1 Article Context & Terminology Extraction.
 */
export async function analyzeArticleContext({ title = "", excerpts = [], to = "zh-CN", pageUrl = "" }, config) {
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
      raw = await callClaude(providerCfg, sysPrompt, sample, {});
    } else if (providerCfg.type === "gemini") {
      raw = await callGemini(providerCfg, sysPrompt, [{ text: sample }], {});
    } else if (providerCfg.type === "chatgpt-oauth") {
      raw = await callChatgptCodex({
        systemPrompt: sysPrompt,
        messages: [{ role: "user", content: sample }],
        model: providerCfg.model,
        reasoningEffort: "low",
      });
    } else {
      raw = await callOpenAiCompatible(
        { ...providerCfg, stream: false },
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: sample },
        ],
        {},
      );
    }
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      theme: typeof parsed.theme === "string" ? parsed.theme.slice(0, 200) : "",
      styleGuide: typeof parsed.styleGuide === "string" ? parsed.styleGuide.slice(0, 200) : "",
      terms: parsed.terms && typeof parsed.terms === "object" && !Array.isArray(parsed.terms) ? parsed.terms : {},
    };
  } catch {
    return null;
  }
}

/**
 * Dictionary lookup for single selected word (+ translation fallback).
 */
export async function lookupDictionaryWord(word, config, { to, from = "auto", signal, translateFn } = {}) {
  const clean = String(word || "").trim();
  if (!clean) throw new Error("Empty word");
  const targetLang = to || config.targetLanguage || "zh-CN";

  const transPromise =
    typeof translateFn === "function"
      ? translateFn([clean], config, { scene: "selection", from, to: targetLang, signal }).catch(() => [""])
      : Promise.resolve([""]);

  let dictPromise = Promise.resolve(null);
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

  const [[translation], dictJson] = await Promise.all([transPromise, dictPromise]);
  const entry = Array.isArray(dictJson) ? dictJson[0] : null;
  const phonetic =
    entry?.phonetic ||
    (entry?.phonetics || []).find((p) => typeof p?.text === "string" && p.text)?.text ||
    "";
  const parts = (entry?.meanings || []).slice(0, 4).map((m) => ({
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
export async function completeAssistantChat({ messages = [], systemPrompt = "", pageContext = "", providerId, config, signal, onDelta }) {
  const activeId = providerId || resolveSceneProviderId(config, "selection");
  let providerCfg = config.providers?.[activeId];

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
  const normMsgs = messages.map((m) => {
    const rawContent = String(m.content || "");
    const content = config.enablePiiMasking && m.role !== "assistant" ? maskPiiText(rawContent).maskedText : rawContent;
    return { role: m.role === "assistant" ? "assistant" : "user", content };
  });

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
    const claudeMsgs = normMsgs.length ? normMsgs : [{ role: "user", content: "" }];
    return callClaude(providerCfg, sys, claudeMsgs, { signal, onDelta, isMessageList: true });
  }
  if (providerCfg.type === "gemini") {
    const geminiContents = (normMsgs.length ? normMsgs : [{ role: "user", content: "" }]).map((m) => ({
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

/**
 * Vision LLM OCR + Translation for screenshot area selection.
 */
export async function translateImageWithVision(dataUrl, config, { providerId, to, signal } = {}) {
  const activeId = providerId || config.activeProvider;
  let providerCfg = config.providers?.[activeId];
  if (!providerCfg?.supportsVision || !hasUsableLlmCredentials(activeId, providerCfg, { allowLocalFallback: true })) {
    const candidate = Object.entries(config.providers || {}).find(
      ([id, p]) => p?.supportsVision && hasUsableLlmCredentials(id, p, { allowLocalFallback: false }),
    );
    if (!candidate) {
      throw new Error("圈选截图 OCR 翻译需要配置支持视觉的大模型（OpenAI / Gemini / Claude，或将当前服务切换为本地 Ollama 视觉模型）。");
    }
    providerCfg = candidate[1];
  }

  const targetLabel = `${langName(to || config.targetLanguage)} (${to || config.targetLanguage})`;
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) throw new Error("无效的图片 Data URL");
  const [, mimeType, base64Data] = match;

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
    const parsed = JSON.parse(jsonMatch[0]);
    return Array.isArray(parsed) ? parsed : [{ original: "", translated: raw.trim(), box: [5, 5, 90, 20] }];
  } catch {
    return [{ original: "", translated: raw.trim(), box: [5, 5, 90, 20] }];
  }
}
