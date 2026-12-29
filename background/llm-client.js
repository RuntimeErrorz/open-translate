/**
 * Shared LLM HTTP/SSE Transport, Prompt Builders, and Incremental Batch Parser.
 * Extracted from `background/providers.js` for clean separation of transport vs orchestration.
 */

import { DEFAULT_BATCH_PROMPT, DEFAULT_SYSTEM_PROMPT, LANGUAGES } from "../shared/constants.js";
import { buildAzureOpenAiUrl, parseRetryAfterMs } from "./mt-providers.js";

const BATCH_SEP = "\n%%%\n";
const MARKER_LINE_RE = /^[ \t]*\[\[(p(\d+)|end)\]\][ \t]*$/gm;

export const LLM_PROVIDER_TYPES = new Set([
  "openai-compatible",
  "azure-openai",
  "claude",
  "gemini",
  "chatgpt-oauth",
]);

function isLoopbackUrl(url) {
  if (!url) return false;
  try {
    const h = new URL(String(url)).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
}

export function hasUsableLlmCredentials(id, providerCfg, { allowLocalFallback = false } = {}) {
  if (!providerCfg || !LLM_PROVIDER_TYPES.has(providerCfg.type)) return false;
  if (providerCfg.type === "chatgpt-oauth") return Boolean(providerCfg.model);
  const key = String(providerCfg.apiKey || "").trim();
  const isDefaultLocal = id === "ollama" || id === "lmstudio";
  if (key && !(isDefaultLocal && (key === "ollama" || key === "lm-studio"))) return true;
  if (isDefaultLocal) return allowLocalFallback;
  return providerCfg.type === "openai-compatible" && isLoopbackUrl(providerCfg.apiUrl);
}

export function langName(code) {
  return LANGUAGES.find((l) => l.code === code)?.label || code;
}

export function stripEnclosingCodeFence(text) {
  const s = String(text || "").trim();
  const m = /^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/.exec(s);
  return m ? m[1] : s;
}

export function buildGlossaryAndContextInstruction(glossary, articleContext, texts) {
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
      'Return each [[pN]] header on its own line followed immediately by only its translated text, preserving all inline tags (<span id="N">...</span>) and line breaks inside each block.',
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

  MARKER_LINE_RE.lastIndex = 0;
  if (MARKER_LINE_RE.test(clean)) {
    const parser = createIncrementalBatchParser(expectedCount, { mode: "markers" });
    parser.finalize(clean);
    if (parser.getMissingIndices().length === 0) {
      return parser.getItems();
    }
  }

  const parts = clean.split(/\n?\s*%%%\s*\n?/).map((s) => s.trim());
  if (parts.length === expectedCount) return parts;
  return null;
}

export function abortableDelay(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

export function assertHttpEndpoint(url, label = "Provider") {
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    throw new Error(`${label} API URL is invalid.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label} API URL must use http or https.`);
  }
  return parsed.href;
}

export async function fetchJsonWithRetry(url, init, { retries = 2, timeoutMs = 45000, signal } = {}) {
  const safeUrl = assertHttpEndpoint(url);
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("Request timeout")), timeoutMs);
    const onAbort = () => ctrl.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const res = await fetch(safeUrl, { ...init, signal: ctrl.signal });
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
      await abortableDelay(delay, signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastErr;
}

export async function consumeSseDeltaStream(res, extractDelta, onDelta, extractNonStreamFallback) {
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
    let json;
    try {
      json = JSON.parse(payload);
    } catch {
      return;
    }
    if (json?.type === "error" || json?.error) {
      const errObj = typeof json.error === "object" ? json.error : null;
      const errMsg = errObj?.message || (typeof json.error === "string" ? json.error : "") || json?.message || "LLM stream error";
      const err = new Error(errMsg);
      if (Number.isInteger(errObj?.code || json?.status)) err.status = errObj?.code || json?.status;
      throw err;
    }
    const delta = extractDelta(json);
    if (delta) {
      full += delta;
      if (typeof onDelta === "function") onDelta(delta, full);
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

export async function fetchStreamWithTimeout(url, init, { timeoutMs = 45000, signal } = {}) {
  const safeUrl = assertHttpEndpoint(url);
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
    const res = await fetch(safeUrl, { ...init, signal: ctrl.signal });
    return { res, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export async function callOpenAiCompatible(providerCfg, messages, { signal, onDelta } = {}) {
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

export async function callClaude(providerCfg, systemPrompt, userContentOrMessages, { signal, onDelta, isMessageList = false } = {}) {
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

export async function callGemini(providerCfg, systemPrompt, partsOrContents, { signal, onDelta, isContentsList = false } = {}) {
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
    data?.candidates?.[0]?.content?.parts
      ?.filter((p) => !p?.thought)
      .map((p) => p.text || "")
      .join("") || "";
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
