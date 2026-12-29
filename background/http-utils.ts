/**
 * Shared typed HTTP utilities, URL validation, Retry-After parsing, and HTML newline/entity helpers
 * used across MT providers, LLM clients, and OAuth engines.
 */

export interface HttpError extends Error {
  status?: number;
  retryAfterMs?: number;
  noRetry?: boolean;
}

export interface FetchRetryOptions {
  retries?: number;
  timeoutMs?: number;
  signal?: AbortSignal | null;
}

const INLINE_SPAN_TAG_RE = /<span\b[^>]*\bid="\d+"[^>]*>/i;

export function hasInlineSpanTag(text: unknown): boolean {
  return INLINE_SPAN_TAG_RE.test(String(text || ""));
}

export function escapePlainForHtml(str: unknown): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function decodeHtmlEntities(str: unknown): string {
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

export function encodeHtmlNewlines(text: unknown): string {
  return String(text || "").replace(/\r?\n/g, "<br>");
}

export function decodeHtmlNewlines(text: unknown): string {
  return String(text || "").replace(/<br\s*\/?>/gi, "\n");
}

export function isLoopbackUrl(url: unknown): boolean {
  if (!url) return false;
  try {
    const h = new URL(String(url)).hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
}

export function assertHttpUrl(url: unknown, label = "API"): string {
  let parsed: URL;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    throw new Error(`${label} URL is invalid.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label} URL must use http or https.`);
  }
  return parsed.href;
}

export function buildAzureOpenAiUrl(endpoint = "", deployment = "gpt-4o-mini", apiVersion = "2024-10-21"): string {
  const base = String(endpoint || "").trim().replace(/\/+$/, "");
  if (!base) return "";
  if (/\/chat\/completions(?:\?|$)/i.test(base)) {
    return base.includes("api-version=")
      ? base
      : `${base}${base.includes("?") ? "&" : "?"}api-version=${encodeURIComponent(apiVersion || "2024-10-21")}`;
  }
  const depBase = /\/openai\/deployments\/[^/]+$/i.test(base)
    ? base
    : `${base}/openai/deployments/${encodeURIComponent(deployment || "gpt-4o-mini")}`;
  return `${depBase}/chat/completions?api-version=${encodeURIComponent(apiVersion || "2024-10-21")}`;
}

export function parseRetryAfterMs(headerVal: string | null | undefined): number {
  if (!headerVal) return 0;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
  const ts = Date.parse(headerVal);
  if (Number.isFinite(ts)) return Math.max(0, ts - Date.now());
  return 0;
}

export function abortableSleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

export async function parseMtJson(res: Response, label: string): Promise<Record<string, unknown>> {
  const text = await res.text().catch(() => "");
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const meta = json?.ResponseMetadata as { Error?: { Message?: string } } | undefined;
    const resp = json?.Response as { Error?: { Message?: string } } | undefined;
    const detail =
      meta?.Error?.Message ||
      resp?.Error?.Message ||
      (typeof json?.error_msg === "string" ? json.error_msg : "") ||
      (typeof json?.message === "string" ? json.message : "") ||
      (typeof json?.Message === "string" ? json.Message : "") ||
      text.slice(0, 200);
    const err: HttpError = new Error(detail ? `${label} HTTP ${res.status}: ${detail}` : `${label} HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  if (json === null) {
    throw new Error(`${label} returned invalid JSON (HTTP ${res.status}).`);
  }
  return json;
}

export async function fetchMtWithRetry(
  url: string,
  init: RequestInit = {},
  { retries = 2, timeoutMs = 25000, signal }: FetchRetryOptions = {},
): Promise<Response> {
  const safeUrl = assertHttpUrl(url, "MT provider");
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("MT request timeout")), timeoutMs);
    const onAbort = () => ctrl.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const res = await fetch(safeUrl, { ...init, signal: ctrl.signal });
      if (res.status === 429 || res.status >= 500) {
        const retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after"));
        const body = await res.text().catch(() => "");
        const err: HttpError = new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
        err.status = res.status;
        err.retryAfterMs = retryAfterMs;
        throw err;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (signal?.aborted || attempt === retries) throw err;
      const retryMs = (err as HttpError | null)?.retryAfterMs || 0;
      const delay = Math.min(8000, retryMs || 350 * Math.pow(2, attempt));
      await abortableSleep(delay, signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastErr;
}
