/**
 * Shared LLM HTTP/SSE Transport, Prompt Builders, and Incremental Batch Parser.
 * Extracted from `background/providers.js` for clean separation of transport vs orchestration.
 */

import { DEFAULT_BATCH_PROMPT, DEFAULT_SYSTEM_PROMPT, LANGUAGES, SCENE_SYSTEM_PROMPTS } from "../shared/constants.ts";
import type {
  ArticleContext,
  GlossaryEntry,
  LightweightPageContext,
  PlaceholderStyle,
  ProviderConfig,
  SceneName,
} from "../shared/types.ts";
import { abortableSleep, assertHttpUrl, buildAzureOpenAiUrl, isLoopbackUrl, parseRetryAfterMs, type HttpError } from "./http-utils.ts";

export interface LlmChatMessage {
  role: string;
  content: unknown;
}

export interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
  thought?: boolean;
}

export interface GeminiContent {
  role?: string;
  parts: GeminiPart[];
}

export type ClaudeContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export interface ClaudeMessage {
  role: string;
  content: string | ClaudeContentBlock[];
}

export interface BuildLlmPromptsOptions {
  from?: string;
  to?: string;
  scene?: SceneName | string;
  glossary?: GlossaryEntry[];
  expertPrompt?: string;
  articleContext?: ArticleContext | null;
  pageContext?: LightweightPageContext | null;
  useBatchMarkers?: boolean;
  placeholderStyle?: PlaceholderStyle;
}

export interface BuiltLlmPrompts {
  systemPrompt: string;
  userPrompt: string;
  isBatch: boolean;
  batchProtocol: "single" | "markers" | "sep";
}

export type SseDeltaCallback = (delta: string, full: string) => void;

const BATCH_SEP = "\n%%%\n";
const MARKER_LINE_RE = /^[ \t]*\[\[(p(\d+)|end)\]\][ \t]*\r?$/gim;

export const LLM_PROVIDER_TYPES = new Set([
  "openai-compatible",
  "azure-openai",
  "claude",
  "gemini",
  "chatgpt-oauth",
]);

export function hasUsableLlmCredentials(
  id: string,
  providerCfg: ProviderConfig | null | undefined,
  {
    allowLocalFallback = false,
    hasChatgptOauthTokens = true,
  }: { allowLocalFallback?: boolean; hasChatgptOauthTokens?: boolean } = {},
): boolean {
  if (!providerCfg || !LLM_PROVIDER_TYPES.has(providerCfg.type)) return false;
  if (providerCfg.type === "chatgpt-oauth") return Boolean(providerCfg.model) && hasChatgptOauthTokens;
  if (providerCfg.type === "azure-openai") {
    return Boolean(String(providerCfg.apiKey || "").trim() && String(providerCfg.endpoint || providerCfg.apiUrl || "").trim());
  }
  const key = String(providerCfg.apiKey || "").trim();
  const isDefaultLocal = id === "ollama" || id === "lmstudio";
  if (providerCfg.type === "openai-compatible") {
    const apiUrl = String(providerCfg.apiUrl || "").trim();
    if (!apiUrl) return false;
    if (key && !(isDefaultLocal && (key === "ollama" || key === "lm-studio"))) return true;
    if (isDefaultLocal) return allowLocalFallback;
    return isLoopbackUrl(apiUrl);
  }
  if (key && !(isDefaultLocal && (key === "ollama" || key === "lm-studio"))) return true;
  if (isDefaultLocal) return allowLocalFallback;
  return false;
}

export function langName(code: string | undefined | null): string {
  return LANGUAGES.find((l) => l.code === code)?.label || code || "";
}

export function stripEnclosingCodeFence(text: unknown): string {
  const s = String(text || "").replace(/\r\n/g, "\n").trim();
  const m = /^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/.exec(s);
  if (m) return m[1];
  const openOnly = /^```[a-zA-Z0-9_-]*\n([\s\S]*)$/.exec(s);
  return openOnly ? openOnly[1] : s;
}

export function encodeCompactPlaceholders(htmlText: unknown): string {
  const s = String(htmlText || "");
  if (!s.includes("<span")) return s;
  return s
    .replace(/<span\b[^>]*\bid=["'](\d+)["'][^>]*\btranslate=["']?no["']?[^>]*>\s*<\/span\s*>/gi, "{$1/}")
    .replace(/<span\b[^>]*\btranslate=["']?no["']?[^>]*\bid=["'](\d+)["'][^>]*>\s*<\/span\s*>/gi, "{$1/}")
    .replace(/<span\b[^>]*\bid=["'](\d+)["'][^>]*>/gi, "{$1}")
    .replace(/<\/span\s*>/gi, "{/}");
}

export function decodeCompactPlaceholders(compactText: unknown, originalHtml = ""): string {
  const raw = String(compactText || "");
  if (!raw.includes("{")) return raw;

  // Determine valid IDs from originalHtml so arbitrary JSON/code braces like {0} in source are untouched
  const validWrapIds = new Set<string>();
  const validAtomicIds = new Set<string>();
  for (const m of String(originalHtml || "").matchAll(/<span\b([^>]*)>/gi)) {
    const attrs = m[1] || "";
    const idMatch = /\bid=["'](\d+)["']/i.exec(attrs);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (/\btranslate=["']?no["']?/i.test(attrs)) validAtomicIds.add(id);
    else validWrapIds.add(id);
  }
  if (!validWrapIds.size && !validAtomicIds.size) return raw;

  // Tokenize compact placeholders & unwrap any unmatched opening/closing frames cleanly
  type CompactToken =
    | { type: "text"; val: string }
    | { type: "atomic"; id: string }
    | { type: "open"; id: string }
    | { type: "close"; id: string };
  const tokenRe = /\{(\d+)\/\}|\{(\d+)\}|\{\/(\d*)\}/g;
  const tokens: CompactToken[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(raw))) {
    if (m.index > last) tokens.push({ type: "text", val: raw.slice(last, m.index) });
    if (m[1] !== undefined && validAtomicIds.has(m[1])) {
      tokens.push({ type: "atomic", id: m[1] });
    } else if (m[2] !== undefined && validWrapIds.has(m[2])) {
      tokens.push({ type: "open", id: m[2] });
    } else if (m[3] !== undefined && (m[3] === "" || validWrapIds.has(m[3]))) {
      tokens.push({ type: "close", id: m[3] });
    } else {
      tokens.push({ type: "text", val: m[0] });
    }
    last = tokenRe.lastIndex;
  }
  if (last < raw.length) tokens.push({ type: "text", val: raw.slice(last) });

  // Match open/close pairs on a stack; unmatched frames are dropped (inner text preserved)
  const stack: Array<{ idx: number; id: string }> = [];
  const validIndices = new Set<number>();
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === "open") {
      stack.push({ idx: i, id: tok.id });
    } else if (tok.type === "close") {
      let matchPos = -1;
      if (tok.id) {
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].id === tok.id) {
            matchPos = k;
            break;
          }
        }
      } else if (stack.length > 0) {
        matchPos = stack.length - 1;
      }
      if (matchPos >= 0) {
        const opened = stack.splice(matchPos, 1)[0];
        validIndices.add(opened.idx);
        validIndices.add(i);
      }
    }
  }

  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === "text") out += tok.val;
    else if (tok.type === "atomic") out += `<span id="${tok.id}" translate="no"></span>`;
    else if (tok.type === "open" && validIndices.has(i)) out += `<span id="${tok.id}">`;
    else if (tok.type === "close" && validIndices.has(i)) out += "</span>";
  }
  return out;
}

export function buildGlossaryAndContextInstruction(
  glossary: GlossaryEntry[] | null | undefined,
  articleContext: ArticleContext | null | undefined,
  texts: string[],
  {
    pageContext = null,
    omitGlossary = false,
    omitPageContext = false,
  }: { pageContext?: LightweightPageContext | null; omitGlossary?: boolean; omitPageContext?: boolean } = {},
): string {
  const joined = texts.join("\n").toLowerCase();
  const lines: string[] = [];

  if (!omitPageContext) {
    if (articleContext?.theme) {
      lines.push(`Article Theme: ${articleContext.theme}`);
    } else if (pageContext?.title) {
      lines.push(`Page Title (context only, do NOT translate): ${String(pageContext.title).slice(0, 140)}`);
    }
    if (articleContext?.styleGuide) {
      lines.push(`Style Guide: ${articleContext.styleGuide}`);
    } else if (pageContext?.summary) {
      lines.push(
        `Page Excerpt (read-only background context for terminology & tone, do NOT translate): ${String(pageContext.summary).slice(0, 420)}`,
      );
    }
  }

  if (!omitGlossary) {
    const combined: GlossaryEntry[] = [...(glossary || [])];
    if (articleContext?.terms && typeof articleContext.terms === "object") {
      for (const [source, target] of Object.entries(articleContext.terms)) {
        if (source && target) combined.push({ source, target });
      }
    }

    const seen = new Set<string>();
    const matched: string[] = [];
    for (const g of combined) {
      if (!g.source || !g.target) continue;
      const k = g.source.toLowerCase();
      if (seen.has(k)) continue;
      if (joined.includes(k)) {
        seen.add(k);
        matched.push(`- "${g.source}" => "${g.target}"`);
        if (matched.length >= 60) break;
      }
    }
    if (matched.length) {
      lines.push("Strictly follow this terminology glossary when applicable:\n" + matched.join("\n"));
    }
  }
  return lines.length ? "\n\n" + lines.join("\n") : "";
}

export interface IncrementalBatchParser {
  push: (full: string) => void;
  finalize: (full: string) => Array<string | null>;
  getItems: () => Array<string | null>;
  getMissingIndices: () => number[];
}

export function createIncrementalBatchParser(
  expectedCount: number,
  { mode = "markers", onItem }: { mode?: "markers" | "sep" | "single"; onItem?: (idx: number, text: string) => void } = {},
): IncrementalBatchParser {
  const emitted = new Set<number>();
  const items = new Array<string | null>(expectedCount).fill(null);

  const emitSlot = (idx: number, rawText: unknown): void => {
    if (idx < 0 || idx >= expectedCount || emitted.has(idx)) return;
    const text = String(rawText || "").trim();
    if (!text) return;
    emitted.add(idx);
    items[idx] = text;
    if (typeof onItem === "function") onItem(idx, text);
  };

  const scanMarkers = (full: string, isFinal = false): void => {
    const clean = stripEnclosingCodeFence(full);
    MARKER_LINE_RE.lastIndex = 0;
    const marks: Array<{ kind: "end" | "item"; index: number; start: number; contentStart: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = MARKER_LINE_RE.exec(clean))) {
      const afterPos = clean.indexOf("\n", m.index);
      marks.push({
        kind: m[1].toLowerCase() === "end" ? "end" : "item",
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
        const tail = clean.slice(cur.contentStart).replace(/[ \t]*\[\[end\]\][ \t]*$/i, "");
        emitSlot(cur.index, tail);
      }
    }
  };

  const scanSep = (full: string, isFinal = false): void => {
    const clean = stripEnclosingCodeFence(full);
    const sepRe = /\r?\n[ \t]*%%%[ \t]*\r?\n/g;
    let lastStart = 0;
    let slot = 0;
    let m: RegExpExecArray | null;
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
    push(full: string) {
      if (expectedCount <= 1) return;
      if (mode === "markers") scanMarkers(full, false);
      else scanSep(full, false);
    },
    finalize(full: string) {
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
      const missing: number[] = [];
      for (let i = 0; i < expectedCount; i++) {
        if (!emitted.has(i)) missing.push(i);
      }
      return missing;
    },
  };
}

export function buildLlmPrompts(
  texts: string[],
  providerCfg: ProviderConfig,
  {
    from = "auto",
    to,
    scene = "webpage",
    glossary = [],
    expertPrompt = "",
    articleContext = null,
    pageContext = null,
    useBatchMarkers = false,
    placeholderStyle = "html",
  }: BuildLlmPromptsOptions = {},
): BuiltLlmPrompts {
  const targetLabel = `${langName(to)} (${to})`;
  const sourceLabel = from && from !== "auto" ? `${langName(from)} (${from})` : "auto-detected language";
  const pageTitle = String(articleContext?.theme || pageContext?.title || "").slice(0, 140);
  const pageSummary = String(articleContext?.styleGuide || pageContext?.summary || "").slice(0, 420);

  const joinedLower = texts.join("\n").toLowerCase();
  const matchedGlossaryLines: string[] = [];
  const seenGloss = new Set<string>();
  const allGloss: GlossaryEntry[] = [...(glossary || [])];
  if (articleContext?.terms && typeof articleContext.terms === "object") {
    for (const [s, t] of Object.entries(articleContext.terms)) {
      if (s && t) allGloss.push({ source: s, target: t });
    }
  }
  for (const g of allGloss) {
    if (!g?.source || !g?.target) continue;
    const k = g.source.toLowerCase();
    if (seenGloss.has(k) || !joinedLower.includes(k)) continue;
    seenGloss.add(k);
    matchedGlossaryLines.push(`- "${g.source}" => "${g.target}"`);
  }
  const glossaryBlock = matchedGlossaryLines.join("\n");

  const defaultScenePrompt =
    (SCENE_SYSTEM_PROMPTS as Record<string, string>)[scene] || DEFAULT_SYSTEM_PROMPT;
  const sysTpl = expertPrompt || providerCfg.systemPrompt || defaultScenePrompt;
  const templateHasGlossary = sysTpl.includes("{{glossary}}");
  const templateHasPageCtx = sysTpl.includes("{{title}}") || sysTpl.includes("{{summary}}");

  const interpolatedSys = sysTpl
    .replaceAll("{{from}}", sourceLabel)
    .replaceAll("{{to}}", targetLabel)
    .replaceAll("{{title}}", pageTitle)
    .replaceAll("{{summary}}", pageSummary)
    .replaceAll("{{glossary}}", glossaryBlock);

  const ctxNote = buildGlossaryAndContextInstruction(
    glossary,
    articleContext,
    texts,
    {
      pageContext: templateHasPageCtx ? null : pageContext,
      omitGlossary: templateHasGlossary,
      omitPageContext: templateHasPageCtx,
    },
  );
  const compactHint =
    placeholderStyle === "compact"
      ? "\nPreserve all inline placeholders ({0}...{/} and {0/}) verbatim around the corresponding translated phrases."
      : "";
  const systemPrompt = interpolatedSys + ctxNote + compactHint;

  if (texts.length === 1) {
    return {
      systemPrompt,
      userPrompt: `Translate to ${targetLabel}:\n\n${texts[0]}`,
      isBatch: false,
      batchProtocol: "single",
    };
  }

  if (useBatchMarkers) {
    const tagDesc =
      placeholderStyle === "compact"
        ? "inline placeholders ({N}...{/} and {N/})"
        : 'inline tags (<span id="N">...</span>)';
    const wrappedItems = texts.map((t, idx) => `[[p${idx}]]\n${t}`).join("\n\n") + "\n[[source_end]]";
    const markerPrompt = [
      `Translate every [[pN]] block below independently into ${targetLabel}.`,
      `Return each [[pN]] header on its own line followed immediately by only its translated text, preserving all ${tagDesc} and line breaks inside each block.`,
      "End the whole response with a single [[end]] line and do not wrap in Markdown fences:",
      "",
      wrappedItems,
    ].join("\n");
    return { systemPrompt, userPrompt: markerPrompt, isBatch: true, batchProtocol: "markers" };
  }

  const batchTpl = providerCfg.batchPrompt || DEFAULT_BATCH_PROMPT;
  const userPrompt = batchTpl
    .replaceAll("{{from}}", sourceLabel)
    .replaceAll("{{to}}", targetLabel)
    .replaceAll("{{title}}", pageTitle)
    .replaceAll("{{summary}}", pageSummary)
    .replaceAll("{{glossary}}", glossaryBlock)
    .replaceAll("{{text}}", texts.join(BATCH_SEP));

  return { systemPrompt, userPrompt, isBatch: true, batchProtocol: "sep" };
}

export function splitBatchResult(rawOutput: unknown, expectedCount: number): string[] | null {
  const clean = stripEnclosingCodeFence(rawOutput);
  if (expectedCount <= 1) return [clean.trim()];

  MARKER_LINE_RE.lastIndex = 0;
  if (MARKER_LINE_RE.test(clean)) {
    const parser = createIncrementalBatchParser(expectedCount, { mode: "markers" });
    parser.finalize(clean);
    if (parser.getMissingIndices().length === 0) {
      return parser.getItems() as string[];
    }
  }

  const parts = clean.split(/\n?\s*%%%\s*\n?/).map((s) => s.trim());
  if (parts.length === expectedCount) return parts;
  return null;
}

export function abortableDelay(ms: number, signal?: AbortSignal | null): Promise<void> {
  return abortableSleep(ms, signal);
}

export function assertHttpEndpoint(url: unknown, label = "Provider"): string {
  return assertHttpUrl(url, `${label} API`);
}

export async function fetchJsonWithRetry<T = Record<string, unknown>>(
  url: unknown,
  init: RequestInit,
  { retries = 2, timeoutMs = 45000, signal }: { retries?: number; timeoutMs?: number; signal?: AbortSignal | null } = {},
): Promise<T> {
  const safeUrl = assertHttpEndpoint(url);
  let lastErr: unknown;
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
        const err: HttpError = new Error(`HTTP ${res.status}: ${body.slice(0, 240)}`);
        err.status = res.status;
        if (res.status === 429) {
          err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
        }
        if (res.status >= 500 || res.status === 429) throw err;
        throw Object.assign(err, { noRetry: true });
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      const httpErr = err as HttpError | null;
      if (httpErr?.noRetry || signal?.aborted || attempt === retries) throw err;
      const delay = Math.min(8000, httpErr?.retryAfterMs || 400 * Math.pow(2, attempt));
      await abortableDelay(delay, signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastErr;
}

export async function consumeSseDeltaStream<T = Record<string, unknown>>(
  res: Response,
  extractDelta: (json: T) => string,
  onDelta?: SseDeltaCallback,
  extractNonStreamFallback?: (data: T) => string,
  { onChunk }: { onChunk?: () => void } = {},
): Promise<string> {
  const ctype = String(res.headers?.get?.("content-type") || "").toLowerCase();
  if (!res.body?.getReader || (ctype && ctype.includes("application/json") && !ctype.includes("text/event-stream"))) {
    const data = (await res.json()) as T;
    const out = extractNonStreamFallback ? extractNonStreamFallback(data) : "";
    if (out && typeof onDelta === "function") onDelta(out, out);
    return String(out || "").trim();
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  const processLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(payload) as Record<string, unknown>;
    } catch {
      return;
    }
    if (json?.type === "error" || json?.error) {
      const errObj =
        typeof json.error === "object" && json.error !== null
          ? (json.error as { message?: string; code?: number; type?: string })
          : null;
      const errMsg =
        errObj?.message ||
        (typeof json.error === "string" ? json.error : "") ||
        (typeof json?.message === "string" ? json.message : "") ||
        "LLM stream error";
      const err: HttpError = new Error(errMsg);
      const errType = String(errObj?.type || "").toLowerCase();
      let statusCode = errObj?.code ?? (typeof json?.status === "number" ? json.status : undefined);
      if (!Number.isInteger(statusCode)) {
        if (errType === "rate_limit_error") statusCode = 429;
        else if (errType === "overloaded_error") statusCode = 529;
        else if (errType === "authentication_error" || errType === "permission_error" || errType === "invalid_request_error") {
          statusCode = 400;
        }
      }
      if (Number.isInteger(statusCode)) {
        err.status = statusCode;
        if ((statusCode as number) >= 400 && (statusCode as number) < 500 && statusCode !== 429) {
          err.noRetry = true;
        }
      }
      throw err;
    }
    const delta = extractDelta(json as T);
    if (delta) {
      full += delta;
      if (typeof onDelta === "function") onDelta(delta, full);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (typeof onChunk === "function") onChunk();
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

export interface StreamHandle {
  res: Response;
  cleanup: () => void;
  resetTimeout: () => void;
}

export async function fetchStreamWithTimeout(
  url: unknown,
  init: RequestInit,
  { timeoutMs = 45000, signal }: { timeoutMs?: number; signal?: AbortSignal | null } = {},
): Promise<StreamHandle> {
  const safeUrl = assertHttpEndpoint(url);
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const resetTimeout = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(new Error("Request timeout")), timeoutMs);
  };
  resetTimeout();
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal?.aborted) ctrl.abort(signal.reason);
  else signal?.addEventListener("abort", onAbort, { once: true });

  const cleanup = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
    signal?.removeEventListener("abort", onAbort);
  };
  try {
    const res = await fetch(safeUrl, { ...init, signal: ctrl.signal });
    return { res, cleanup, resetTimeout };
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function runStreamRequestWithRetry<T = Record<string, unknown>>(
  url: unknown,
  init: RequestInit,
  {
    timeoutMs = 45000,
    retries = 2,
    signal,
    extractDelta,
    onDelta,
    extractNonStreamFallback,
  }: {
    timeoutMs?: number;
    retries?: number;
    signal?: AbortSignal | null;
    extractDelta: (json: T) => string;
    onDelta?: SseDeltaCallback;
    extractNonStreamFallback?: (data: T) => string;
  },
): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    let emittedAny = false;
    const trackedOnDelta: SseDeltaCallback | undefined =
      typeof onDelta === "function"
        ? (delta, full) => {
            emittedAny = true;
            onDelta(delta, full);
          }
        : undefined;

    let streamHandle: StreamHandle | null = null;
    try {
      streamHandle = await fetchStreamWithTimeout(url, init, { timeoutMs, signal });
      const { res, resetTimeout } = streamHandle;
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const err: HttpError = new Error(`HTTP ${res.status}: ${errText.slice(0, 240)}`);
        err.status = res.status;
        if (res.status === 429) err.retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
        if (res.status >= 500 || res.status === 429) throw err;
        throw Object.assign(err, { noRetry: true });
      }
      return await consumeSseDeltaStream(res, extractDelta, trackedOnDelta, extractNonStreamFallback, {
        onChunk: resetTimeout,
      });
    } catch (err) {
      lastErr = err;
      const httpErr = err as HttpError | null;
      if (emittedAny || httpErr?.noRetry || signal?.aborted || attempt === retries) throw err;
      const delay = Math.min(8000, httpErr?.retryAfterMs || 400 * Math.pow(2, attempt));
      await abortableDelay(delay, signal);
    } finally {
      streamHandle?.cleanup?.();
    }
  }
  throw lastErr;
}

interface OpenAiChatResponse {
  choices?: Array<{
    message?: { content?: string | Array<{ type?: string; text?: string }> };
    delta?: { content?: string };
  }>;
}

function extractOpenAiMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
      .join("");
  }
  return "";
}

export async function callOpenAiCompatible(
  providerCfg: ProviderConfig,
  messages: LlmChatMessage[],
  { signal, onDelta }: { signal?: AbortSignal | null; onDelta?: SseDeltaCallback } = {},
): Promise<string> {
  const isAzure = providerCfg.type === "azure-openai";
  const url = isAzure
    ? buildAzureOpenAiUrl(providerCfg.endpoint || providerCfg.apiUrl, providerCfg.deployment, providerCfg.apiVersion)
    : providerCfg.apiUrl;
  if (!url) throw new Error(`Missing API endpoint for ${providerCfg.name || "OpenAI Compatible"}`);

  const headers: Record<string, string> = { "Content-Type": "application/json" };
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
    const data = await fetchJsonWithRetry<OpenAiChatResponse>(url, { method: "POST", headers, body }, { signal, timeoutMs });
    return extractOpenAiMessageText(data?.choices?.[0]?.message?.content).trim();
  }

  return runStreamRequestWithRetry<OpenAiChatResponse>(
    url,
    { method: "POST", headers, body },
    {
      timeoutMs,
      signal,
      extractDelta: (json) => json?.choices?.[0]?.delta?.content || "",
      onDelta,
      extractNonStreamFallback: (data) => extractOpenAiMessageText(data?.choices?.[0]?.message?.content),
    },
  );
}

interface ClaudeResponse {
  type?: string;
  delta?: { type?: string; text?: string };
  content?: Array<{ type?: string; text?: string }>;
}

export async function callClaude(
  providerCfg: ProviderConfig,
  systemPrompt: string,
  userContentOrMessages: string | ClaudeContentBlock[] | ClaudeMessage[],
  {
    signal,
    onDelta,
    isMessageList = false,
  }: { signal?: AbortSignal | null; onDelta?: SseDeltaCallback; isMessageList?: boolean } = {},
): Promise<string> {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 Anthropic Claude API Key");
  const url = providerCfg.apiUrl || "https://api.anthropic.com/v1/messages";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-api-key": providerCfg.apiKey,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  };
  const useStream = Boolean(onDelta && providerCfg.stream !== false);
  const timeoutMs = Number(providerCfg.timeoutMs) || 45000;
  const extractClaudeFull = (data: ClaudeResponse): string =>
    (data?.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text || "")
      .join("")
      .trim();

  const messages = isMessageList
    ? (userContentOrMessages as ClaudeMessage[])
    : [{ role: "user", content: userContentOrMessages as string | ClaudeContentBlock[] }];

  const body = JSON.stringify({
    model: providerCfg.model || "claude-3-5-haiku-latest",
    max_tokens: Number(providerCfg.maxTokens) || 4096,
    temperature: Number(providerCfg.temperature ?? 0),
    ...(useStream ? { stream: true } : {}),
    system: systemPrompt,
    messages,
  });

  if (!useStream) {
    const data = await fetchJsonWithRetry<ClaudeResponse>(url, { method: "POST", headers, body }, { signal, timeoutMs });
    return extractClaudeFull(data);
  }

  return runStreamRequestWithRetry<ClaudeResponse>(
    url,
    { method: "POST", headers, body },
    {
      timeoutMs,
      signal,
      extractDelta: (json) => (json?.type === "content_block_delta" && json?.delta?.type === "text_delta" ? json.delta.text || "" : ""),
      onDelta,
      extractNonStreamFallback: extractClaudeFull,
    },
  );
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

export async function callGemini(
  providerCfg: ProviderConfig,
  systemPrompt: string,
  partsOrContents: GeminiPart[] | GeminiContent[],
  {
    signal,
    onDelta,
    isContentsList = false,
  }: { signal?: AbortSignal | null; onDelta?: SseDeltaCallback; isContentsList?: boolean } = {},
): Promise<string> {
  if (!providerCfg.apiKey) throw new Error("请先在设置页配置 Google Gemini API Key");
  const base = (providerCfg.apiUrl || "https://generativelanguage.googleapis.com/v1beta/models").replace(/\/$/, "");
  const rawModel = String(providerCfg.model || "gemini-2.5-flash").replace(/^models\//i, "");
  const modelId = encodeURIComponent(rawModel);
  const useStream = Boolean(onDelta && providerCfg.stream !== false);
  const url = useStream
    ? `${base}/${modelId}:streamGenerateContent?alt=sse`
    : `${base}/${modelId}:generateContent`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-goog-api-key": providerCfg.apiKey,
  };
  const maxTokens = Number(providerCfg.maxTokens);
  const timeoutMs = Number(providerCfg.timeoutMs) || 45000;
  const extractGeminiDelta = (data: GeminiResponse): string =>
    data?.candidates?.[0]?.content?.parts
      ?.filter((p) => !p?.thought)
      .map((p) => p.text || "")
      .join("") || "";
  const extractGeminiFull = (data: GeminiResponse): string => extractGeminiDelta(data).trim();

  const contents = isContentsList
    ? (partsOrContents as GeminiContent[])
    : [{ role: "user", parts: partsOrContents as GeminiPart[] }];

  const body = JSON.stringify({
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents,
    generationConfig: {
      temperature: Number(providerCfg.temperature ?? 0),
      ...(Number.isFinite(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
    },
  });

  if (!useStream) {
    const data = await fetchJsonWithRetry<GeminiResponse>(
      url,
      { method: "POST", headers, body },
      { signal, timeoutMs },
    );
    return extractGeminiFull(data);
  }

  return runStreamRequestWithRetry<GeminiResponse>(
    url,
    { method: "POST", headers, body },
    {
      timeoutMs,
      signal,
      extractDelta: extractGeminiDelta,
      onDelta,
      extractNonStreamFallback: extractGeminiFull,
    },
  );
}
