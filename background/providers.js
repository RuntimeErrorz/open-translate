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
  LANGUAGES,
  resolveSceneProviderId,
} from "../shared/constants.js";
import { matchUrlPattern } from "../shared/site-rules.js";
import { collectActiveGlossaryEntries, resolveActiveExpert } from "../shared/ai-experts.js";
import { maskPiiBatch, restorePiiBatch } from "../shared/pii-guard.js";
import { translateWithChromeAI } from "./browser-translator.js";
import { callChatgptCodex } from "./chatgpt-oauth.js";
import {
  buildAzureOpenAiUrl,
  decodeHtmlNewlines,
  encodeHtmlNewlines,
  parseRetryAfterMs,
  supportsLanguagePair,
  translateWithMtProvider,
} from "./mt-providers.js";
import { detectLang, isSameLang } from "../shared/lang.js";

export const DEFAULT_REFUSAL_PATTERNS = Object.freeze([
  "^\\s*(?:I'?m sorry|I apologize|Sorry),?\\s+I\\s+(?:cannot|can't|am unable to)\\b",
  "^\\s*As an AI(?:\\s+language\\s+model)?\\b",
  "^\\s*I\\s+(?:cannot|can't)\\s+(?:fulfill|assist with|translate|comply with)\\b",
  "^\\s*(?:抱歉|对不起)[，,]?\\s*我(?:无法|不能)(?:翻译|提供|满足|协助)",
  "^\\s*作为(?:一个)?人工智能",
]);

const BATCH_SEP = "\n%%%\n";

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

function langName(code) {
  return LANGUAGES.find((l) => l.code === code)?.label || code;
}

function buildGlossaryAndContextInstruction(glossary, articleContext, texts) {
  const joined = texts.join("\n").toLowerCase();
  const lines = [];

  if (articleContext?.theme) lines.push(`Article Theme: ${articleContext.theme}`);
  if (articleContext?.styleGuide) lines.push(`Style Guide: ${articleContext.styleGuide}`);

  const combined = [...(glossary || [])];
  if (articleContext?.terms && typeof articleContext.terms === "object") {
    for (const [source, target] of Object.entries(articleContext.terms)) {
      if (source && target) combined.push({ source, target });
    }
  }

  const seen = new Set();
  const matched = [];
  for (const g of combined) {
    if (!g.source || !g.target) continue;
    const k = g.source.toLowerCase();
    if (seen.has(k)) continue;
    if (joined.includes(k)) {
      seen.add(k);
      matched.push(`- "${g.source}" => "${g.target}"`);
    }
  }
  if (matched.length) {
    lines.push("Strictly follow this terminology glossary when applicable:\n" + matched.join("\n"));
  }
  return lines.length ? "\n\n" + lines.join("\n") : "";
}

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

/**
 * Compute a deterministic cache variant string incorporating expert, full active site glossary,
 * AI Refined context, and active LLM model/prompt so IndexedDB never serves stale translations across modes.
 */
export function computeTranslationVariant(config, pageUrl = "", articleContext = null, providerId = null) {
  const parts = [];
  const activeId = providerId || resolveSceneProviderId(config, "webpage");
  const providerCfg = config?.providers?.[activeId];
  if (providerCfg?.model) {
    parts.push(`mdl:${providerCfg.model}`);
  }
  if (providerCfg?.systemPrompt && providerCfg.systemPrompt.trim() !== DEFAULT_SYSTEM_PROMPT.trim()) {
    parts.push(`sys:${fastStringHash(providerCfg.systemPrompt.trim())}`);
  }
  const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
  if (expert?.id && expert.id !== "general") {
    parts.push(`exp:${expert.id}`);
  }
  const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern);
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

const MARKER_LINE_RE = /^[ \t]*\[\[(p(\d+)|end)\]\][ \t]*$/gm;

function stripEnclosingCodeFence(text) {
  const s = String(text || "").trim();
  const m = /^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/.exec(s);
  return m ? m[1] : s;
}

export function createIncrementalBatchParser(expectedCount, { mode = "markers", onItem } = {}) {
  const emitted = new Set();
  const items = new Array(expectedCount).fill(null);

  const emitSlot = (idx, rawText) => {
    if (idx < 0 || idx >= expectedCount || emitted.has(idx)) return;
    const text = String(rawText || "").trim();
    if (!text) return;
    emitted.add(idx);
    items[idx] = text;
    if (typeof onItem === "function") onItem(idx, text);
  };

  const scanMarkers = (full, isFinal = false) => {
    const clean = stripEnclosingCodeFence(full);
    MARKER_LINE_RE.lastIndex = 0;
    const marks = [];
    let m;
    while ((m = MARKER_LINE_RE.exec(clean))) {
      const afterPos = clean.indexOf("\n", m.index);
      marks.push({
        kind: m[1] === "end" ? "end" : "item",
        index: m[2] !== undefined ? Number.parseInt(m[2], 10) : -1,
        start: m.index,
        contentStart: afterPos >= 0 ? afterPos + 1 : m.index + m[0].length,
      });
    }
    for (let i = 0; i < marks.length; i++) {
      const cur = marks[i];
      if (cur.kind !== "item") continue;
      const next = marks[i + 1];
      if (next) {
        emitSlot(cur.index, clean.slice(cur.contentStart, next.start));
      } else if (isFinal) {
        emitSlot(cur.index, clean.slice(cur.contentStart));
      }
    }
  };

  const scanSep = (full, isFinal = false) => {
    const clean = stripEnclosingCodeFence(full);
    const sepRe = /\r?\n[ \t]*%%%\r?\n/g;
    let lastStart = 0;
    let slot = 0;
    let m;
    while ((m = sepRe.exec(clean))) {
      emitSlot(slot, clean.slice(lastStart, m.index));
      lastStart = m.index + m[0].length;
      slot += 1;
    }
    if (isFinal && slot < expectedCount && lastStart < clean.length) {
      // Only finalize trailing segment on final pass if exact count matches
      if (slot === expectedCount - 1) {
        emitSlot(slot, clean.slice(lastStart));
      }
    }
  };

  return {
    push(full) {
      if (expectedCount <= 1) return;
      if (mode === "markers") scanMarkers(full, false);
      else scanSep(full, false);
    },
    finalize(full) {
      if (expectedCount <= 1) {
        const single = stripEnclosingCodeFence(full).trim();
        if (single) emitSlot(0, single);
        return items;
      }
      if (mode === "markers") scanMarkers(full, true);
      else scanSep(full, true);
      return items;
    },
    getItems() {
      return items;
    },
    getMissingIndices() {
      const missing = [];
      for (let i = 0; i < expectedCount; i++) {
        if (!emitted.has(i)) missing.push(i);
      }
      return missing;
    },
  };
}

export function buildLlmPrompts(
  texts,
  providerCfg,
  { to, glossary = [], expertPrompt = "", articleContext = null, useBatchMarkers = false } = {},
) {
  const targetLabel = `${langName(to)} (${to})`;
  const ctxNote = buildGlossaryAndContextInstruction(glossary, articleContext, texts);
  const sysTpl = expertPrompt || providerCfg.systemPrompt || DEFAULT_SYSTEM_PROMPT;
  const systemPrompt = sysTpl.replaceAll("{{to}}", targetLabel) + ctxNote;

  if (texts.length === 1) {
    return {
      systemPrompt,
      userPrompt: `Translate to ${targetLabel}:\n\n${texts[0]}`,
      isBatch: false,
      batchProtocol: "single",
    };
  }

  if (useBatchMarkers) {
    const wrappedItems = texts.map((t, idx) => `[[p${idx}]]\n${t}`).join("\n\n") + "\n[[source_end]]";
    const markerPrompt = [
      `Translate every [[pN]] block below independently into ${targetLabel}.`,
      "Return each [[pN]] header on its own line followed immediately by only its translated text, preserving all inline tags (<span id=\"N\">...</span>) and line breaks inside each block.",
      "End the whole response with a single [[end]] line and do not wrap in Markdown fences:",
      "",
      wrappedItems,
    ].join("\n");
    return { systemPrompt, userPrompt: markerPrompt, isBatch: true, batchProtocol: "markers" };
  }

  const batchTpl = providerCfg.batchPrompt || DEFAULT_BATCH_PROMPT;
  const userPrompt = batchTpl
    .replaceAll("{{to}}", targetLabel)
    .replaceAll("{{text}}", texts.join(BATCH_SEP));

  return { systemPrompt, userPrompt, isBatch: true, batchProtocol: "sep" };
}

export function splitBatchResult(rawOutput, expectedCount) {
  const clean = stripEnclosingCodeFence(rawOutput);
  if (expectedCount <= 1) return [clean.trim()];

  // 1. Prefer structured [[pN]] markers if present
  MARKER_LINE_RE.lastIndex = 0;
  if (MARKER_LINE_RE.test(clean)) {
    const parser = createIncrementalBatchParser(expectedCount, { mode: "markers" });
    parser.finalize(clean);
    if (parser.getMissingIndices().length === 0) {
      return parser.getItems();
    }
  }

  // 2. Fallback to legacy %%% separator
  const parts = clean.split(/\n?\s*%%%\s*\n?/).map((s) => s.trim());
  if (parts.length === expectedCount) return parts;
  return null;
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

async function fetchJsonWithRetry(url, init, { retries = 2, timeoutMs = 45000, signal } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("Request timeout")), timeoutMs);
    const onAbort = () => ctrl.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`HTTP ${res.status}: ${body.slice(0, 240)}`);
        err.status = res.status;
        if (res.status === 429) {
          err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
        }
        if (res.status >= 500 || res.status === 429) throw err;
        throw Object.assign(err, { noRetry: true });
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (err?.noRetry || signal?.aborted || attempt === retries) throw err;
      const delay = Math.min(8000, err?.retryAfterMs || 400 * Math.pow(2, attempt));
      await new Promise((r) => setTimeout(r, delay));
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastErr;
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
        return decodeHtmlEntities(hasHtmlTags ? decodeHtmlNewlines(raw) : raw);
      });
    }
    if (texts.length === 1 && Array.isArray(data) && typeof data[0] === "string") {
      return [decodeHtmlEntities(hasHtmlTags ? decodeHtmlNewlines(data[0]) : data[0])];
    }
  } catch (err) {
    if (signal?.aborted) throw err;
  }

  return Promise.all(
    texts.map(async (text) => {
      const url = new URL("https://translate.googleapis.com/translate_a/single");
      url.searchParams.set("client", "gtx");
      url.searchParams.set("sl", from || "auto");
      url.searchParams.set("tl", to);
      url.searchParams.set("dt", "t");
      url.searchParams.set(
        "q",
        decodeHtmlEntities(text.replace(/<span\b[^>]*\bid=["']?\d+["']?[^>]*>|<\/span\s*>/gi, "")),
      );
      const data = await fetchJsonWithRetry(url.toString(), { method: "GET" }, { signal, retries: 1, timeoutMs: 12000 });
      const translated = Array.isArray(data?.[0]) ? data[0].map((seg) => seg?.[0] || "").join("") : "";
      return translated || text;
    }),
  );
}

async function translateDeepL(texts, providerCfg, { from, to, signal }) {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 DeepL API Key");
  const targetLang = to === "zh-CN" ? "ZH-HANS" : to === "zh-TW" ? "ZH-HANT" : to.toUpperCase();
  const payload = { text: texts.map(encodeHtmlNewlines), target_lang: targetLang, tag_handling: "html" };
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
  return (data.translations || []).map((t) => decodeHtmlNewlines(t.text));
}

async function consumeSseDeltaStream(res, extractDelta, onDelta, extractNonStreamFallback) {
  const ctype = String(res.headers?.get?.("content-type") || "").toLowerCase();
  if (!res.body?.getReader || (ctype && ctype.includes("application/json") && !ctype.includes("text/event-stream"))) {
    const data = await res.json();
    const out = extractNonStreamFallback ? extractNonStreamFallback(data) : "";
    if (out && typeof onDelta === "function") onDelta(out, out);
    return String(out || "").trim();
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  const processLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const json = JSON.parse(payload);
      const delta = extractDelta(json);
      if (delta) {
        full += delta;
        if (typeof onDelta === "function") onDelta(delta, full);
      }
    } catch {
      // Ignore partial / heartbeat SSE payloads
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) processLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) processLine(buffer);
  } finally {
    reader.cancel().catch(() => {});
  }
  return full.trim();
}

async function fetchStreamWithTimeout(url, init, { timeoutMs = 45000, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("Request timeout")), timeoutMs);
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) ctrl.abort(signal.reason);
  else signal?.addEventListener("abort", onAbort, { once: true });

  const cleanup = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  };
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    return { res, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function callOpenAiCompatible(providerCfg, messages, { signal, onDelta } = {}) {
  const isAzure = providerCfg.type === "azure-openai";
  const url = isAzure
    ? buildAzureOpenAiUrl(providerCfg.endpoint || providerCfg.apiUrl, providerCfg.deployment, providerCfg.apiVersion)
    : providerCfg.apiUrl;
  if (!url) throw new Error(`Missing API endpoint for ${providerCfg.name || "OpenAI Compatible"}`);

  const headers = { "Content-Type": "application/json" };
  if (providerCfg.apiKey) {
    if (isAzure) headers["api-key"] = providerCfg.apiKey;
    else headers.Authorization = `Bearer ${providerCfg.apiKey}`;
  }

  const useStream = Boolean(onDelta && providerCfg.stream !== false);
  const maxTokens = Number(providerCfg.maxTokens);
  const timeoutMs = Number(providerCfg.timeoutMs) || 45000;

  const body = JSON.stringify({
    ...(isAzure ? {} : { model: providerCfg.model }),
    temperature: Number(providerCfg.temperature ?? 0),
    ...(Number.isFinite(maxTokens) && maxTokens > 0 ? { max_tokens: maxTokens } : {}),
    stream: useStream,
    messages,
  });

  if (!useStream) {
    const data = await fetchJsonWithRetry(url, { method: "POST", headers, body }, { signal, timeoutMs });
    return data?.choices?.[0]?.message?.content?.trim() || "";
  }

  const { res, cleanup } = await fetchStreamWithTimeout(url, { method: "POST", headers, body }, { timeoutMs, signal });
  try {
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
      err.status = res.status;
      if (res.status === 429) err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
      throw err;
    }

    return await consumeSseDeltaStream(
      res,
      (json) => json?.choices?.[0]?.delta?.content || "",
      onDelta,
      (data) => data?.choices?.[0]?.message?.content || "",
    );
  } finally {
    cleanup();
  }
}

async function callClaude(providerCfg, systemPrompt, userContentOrMessages, { signal, onDelta, isMessageList = false } = {}) {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 Anthropic Claude API Key");
  const url = providerCfg.apiUrl || "https://api.anthropic.com/v1/messages";
  const headers = {
    "Content-Type": "application/json",
    "x-api-key": providerCfg.apiKey,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  };
  const useStream = Boolean(onDelta && providerCfg.stream !== false);
  const timeoutMs = Number(providerCfg.timeoutMs) || 45000;
  const extractClaudeFull = (data) =>
    (data?.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

  const messages = isMessageList
    ? userContentOrMessages
    : [{ role: "user", content: userContentOrMessages }];

  const body = JSON.stringify({
    model: providerCfg.model || "claude-3-5-haiku-latest",
    max_tokens: Number(providerCfg.maxTokens) || 4096,
    temperature: Number(providerCfg.temperature ?? 0),
    ...(useStream ? { stream: true } : {}),
    system: systemPrompt,
    messages,
  });

  if (!useStream) {
    const data = await fetchJsonWithRetry(url, { method: "POST", headers, body }, { signal, timeoutMs });
    return extractClaudeFull(data);
  }

  const { res, cleanup } = await fetchStreamWithTimeout(url, { method: "POST", headers, body }, { timeoutMs, signal });
  try {
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
      err.status = res.status;
      if (res.status === 429) err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
      throw err;
    }
    return await consumeSseDeltaStream(
      res,
      (json) => (json?.type === "content_block_delta" && json?.delta?.type === "text_delta" ? json.delta.text || "" : ""),
      onDelta,
      extractClaudeFull,
    );
  } finally {
    cleanup();
  }
}

async function callGemini(providerCfg, systemPrompt, partsOrContents, { signal, onDelta, isContentsList = false } = {}) {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 Google Gemini API Key");
  const base = (providerCfg.apiUrl || "https://generativelanguage.googleapis.com/v1beta/models").replace(/\/$/, "");
  const modelId = encodeURIComponent(providerCfg.model || "gemini-2.5-flash");
  const useStream = Boolean(onDelta && providerCfg.stream !== false);
  const url = useStream
    ? `${base}/${modelId}:streamGenerateContent?alt=sse`
    : `${base}/${modelId}:generateContent`;
  const headers = {
    "Content-Type": "application/json",
    "x-goog-api-key": providerCfg.apiKey,
  };
  const maxTokens = Number(providerCfg.maxTokens);
  const timeoutMs = Number(providerCfg.timeoutMs) || 45000;
  const extractGeminiDelta = (data) =>
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  const extractGeminiFull = (data) => extractGeminiDelta(data).trim();

  const contents = isContentsList
    ? partsOrContents
    : [{ role: "user", parts: partsOrContents }];

  const body = JSON.stringify({
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: {
      temperature: Number(providerCfg.temperature ?? 0),
      ...(Number.isFinite(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
    },
  });

  if (!useStream) {
    const data = await fetchJsonWithRetry(
      url,
      { method: "POST", headers, body },
      { signal, timeoutMs },
    );
    return extractGeminiFull(data);
  }

  const { res, cleanup } = await fetchStreamWithTimeout(url, { method: "POST", headers, body }, { timeoutMs, signal });
  try {
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
      err.status = res.status;
      if (res.status === 429) err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
      throw err;
    }
    return await consumeSseDeltaStream(res, extractGeminiDelta, onDelta, extractGeminiFull);
  } finally {
    cleanup();
  }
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
  const { sourceLang, targetLang, pageUrl, config, articleContext, signal, onDelta, onItem } = opts;
  const type = providerCfg.type || activeId;

  if (type === "google-free") {
    return translateGoogleFree(workingTexts, { from: sourceLang, to: targetLang, signal });
  }
  if (type === "chrome-ai") {
    return translateWithChromeAI(workingTexts, { from: sourceLang, to: targetLang });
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
  if (["openai-compatible", "azure-openai", "claude", "gemini", "chatgpt-oauth"].includes(type)) {
    const expert = resolveActiveExpert(config, pageUrl, matchUrlPattern);
    const glossaryEntries = collectActiveGlossaryEntries(config, pageUrl, matchUrlPattern);
    return translateViaLlm(workingTexts, providerCfg, {
      to: targetLang,
      glossary: glossaryEntries,
      expertPrompt: expert?.systemPrompt || "",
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
  { providerId, scene = "webpage", pageUrl = "", articleContext = null, from, to, signal, onDelta, onItem } = {},
) {
  const activeId = providerId || resolveSceneProviderId(config, scene);
  const providerCfg = config.providers?.[activeId];
  if (!providerCfg) throw new Error(`未知的翻译服务: ${activeId}`);

  const targetLang = to || config.targetLanguage || "zh-CN";
  const sourceLang = from || config.sourceLanguage || "auto";

  let workingTexts = texts;
  let piiTokens = null;
  if (config.enablePiiMasking) {
    const masked = maskPiiBatch(texts);
    workingTexts = masked.maskedTexts;
    piiTokens = masked.tokenLists;
  }

  const isLlmProvider = ["openai-compatible", "azure-openai", "claude", "gemini", "chatgpt-oauth"].includes(
    providerCfg.type || activeId,
  );
  const fallbackId = providerCfg.fallbackService;
  const canFallback = Boolean(fallbackId && fallbackId !== activeId && config.providers?.[fallbackId]);

  let usedProviderId = activeId;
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
      signal,
      onDelta,
      onItem: piiTokens
        ? (idx, txt) => {
            if (typeof onItem === "function") {
              const [restored] = restorePiiBatch([txt], [piiTokens[idx]]);
              onItem(idx, restored);
            }
          }
        : onItem,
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
            signal,
          });
          translated = [...translated];
          echoedIndices.forEach((origIdx, k) => {
            if (fbOut?.[k] && fbOut[k] !== workingTexts[origIdx]) {
              translated[origIdx] = fbOut[k];
              if (typeof onItem === "function") {
                const outItem = piiTokens ? restorePiiBatch([fbOut[k]], [piiTokens[origIdx]])[0] : fbOut[k];
                onItem(origIdx, outItem);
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
      usedProviderId = fallbackId;
      translated = await executeProviderTranslate(fallbackId, config.providers[fallbackId], workingTexts, {
        sourceLang,
        targetLang,
        pageUrl,
        config,
        articleContext,
        signal,
        onDelta,
        onItem: piiTokens
          ? (idx, txt) => {
              if (typeof onItem === "function") {
                const [restored] = restorePiiBatch([txt], [piiTokens[idx]]);
                onItem(idx, restored);
              }
            }
          : onItem,
      });
    } else {
      throw primaryErr;
    }
  }

  if (piiTokens) {
    translated = restorePiiBatch(translated, piiTokens);
  }
  return { translations: translated, providerId: usedProviderId };
}

export async function translateTexts(texts, config, opts = {}) {
  const { translations, providerId } = await translateTextsWithMeta(texts, config, opts);
  if (typeof opts?.onProviderUsed === "function") opts.onProviderUsed(providerId);
  return translations;
}

/**
 * AI Refined Stage-1 Article Context & Terminology Extraction.
 */
export async function analyzeArticleContext({ title = "", excerpts = [], to = "zh-CN", pageUrl = "" }, config) {
  const activeId = resolveSceneProviderId(config, "webpage");
  const providerCfg = config.providers?.[activeId];
  if (
    !providerCfg ||
    !["openai-compatible", "azure-openai", "claude", "gemini", "chatgpt-oauth"].includes(providerCfg.type)
  ) {
    return null;
  }
  if (
    !providerCfg.apiKey &&
    activeId !== "ollama" &&
    activeId !== "lmstudio" &&
    providerCfg.type !== "chatgpt-oauth"
  ) {
    return null;
  }

  const targetLabel = `${langName(to || config.targetLanguage)} (${to || config.targetLanguage})`;
  const sample = [title, ...excerpts].filter(Boolean).join("\n\n").slice(0, 3200);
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
      terms: parsed.terms && typeof parsed.terms === "object" ? parsed.terms : {},
    };
  } catch {
    return null;
  }
}

/**
 * Dictionary lookup for single selected word (+ translation fallback).
 */
export async function lookupDictionaryWord(word, config, { to, from = "auto", signal } = {}) {
  const clean = String(word || "").trim();
  if (!clean) throw new Error("Empty word");
  const targetLang = to || config.targetLanguage || "zh-CN";

  const transPromise = translateTexts([clean], config, {
    scene: "selection",
    from,
    to: targetLang,
    signal,
  }).catch(() => [""]);

  let dictPromise = Promise.resolve(null);
  if (/^[a-zA-Z][a-zA-Z'-]{0,36}$/.test(clean)) {
    dictPromise = fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, { signal })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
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
  const isLlm = (cfg) =>
    cfg && ["openai-compatible", "azure-openai", "claude", "gemini", "chatgpt-oauth"].includes(cfg.type);

  if (!isLlm(providerCfg)) {
    const candidate = Object.entries(config.providers || {}).find(
      ([id, p]) => isLlm(p) && (p.apiKey || id === "ollama" || id === "lmstudio" || p.type === "chatgpt-oauth"),
    );
    if (!candidate) {
      throw new Error("AI 对话功能需要配置至少一个大模型服务（如 OpenAI、DeepSeek、Claude、Gemini、ChatGPT OAuth 或本地 Ollama）。");
    }
    providerCfg = candidate[1];
  }

  const baseSys =
    systemPrompt ||
    `You are a concise, accurate bilingual reading assistant inside Open Translate. Respond primarily in ${langName(config.targetLanguage || "zh-CN")}.`;
  const sys = pageContext ? `${baseSys}\n\nCurrent Page Context:\n${String(pageContext).slice(0, 3000)}` : baseSys;
  const normMsgs = messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") }));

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
 * Live latency & health verification for any configured translation provider.
 */
export async function testTranslationService(providerId, config) {
  const start = Date.now();
  try {
    const [sample] = await translateTexts(["Hello, world!"], config, {
      providerId,
      from: "en",
      to: config.targetLanguage || "zh-CN",
    });
    return { ok: true, latencyMs: Date.now() - start, sample: sample || "" };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: err?.message || String(err) };
  }
}

/**
 * Vision LLM OCR + Translation for screenshot area selection.
 */
export async function translateImageWithVision(dataUrl, config, { providerId, to, signal } = {}) {
  const activeId = providerId || config.activeProvider;
  let providerCfg = config.providers?.[activeId];
  if (!providerCfg?.supportsVision || (!providerCfg.apiKey && activeId !== "ollama" && activeId !== "lmstudio")) {
    const candidate = Object.entries(config.providers || {}).find(
      ([id, p]) => p.supportsVision && (p.apiKey || id === "ollama" || id === "lmstudio"),
    );
    if (!candidate) {
      throw new Error("圈选截图 OCR 翻译需要配置支持视觉的大模型（OpenAI / Gemini / Claude / Ollama 视觉模型）。");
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
