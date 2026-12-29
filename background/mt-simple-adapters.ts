/**
 * Simple & Token-Auth MT Provider Adapters:
 * Bing Free (Edge Auth v3 HTML + fallback), DeepLX, Caiyun, Papago, Yandex Free, TranSmart, NiuTrans, OpenL, Custom HTTP, Mock.
 */

import type { ProviderConfig } from "../shared/types.ts";
import {
  decodeHtmlEntities,
  decodeHtmlNewlines,
  encodeHtmlNewlines,
  escapePlainForHtml,
  fetchMtWithRetry,
  hasInlineSpanTag,
  parseMtJson,
} from "./http-utils.ts";
import { LANGUAGE_MAPS } from "./mt-lang-maps.ts";

export interface MtTranslateOptions {
  from?: string;
  to?: string;
  signal?: AbortSignal | null;
}

export function renderBodyTemplate(template: string | undefined, values: Record<string, string | undefined>): string {
  const src = String(template || '{"text":"{{text}}","from":"{{from}}","to":"{{to}}"}');
  return src.replace(
    /(["']){{(text|from|to)}}\1|{{(text|from|to)}}/g,
    (_match, quote: string | undefined, qk: string | undefined, bk: string | undefined, offset: number) => {
      const key = (qk ?? bk) as string;
      const encoded = JSON.stringify(values[key] ?? "");
      if (quote) return encoded;
      // If {{var}} sits inside an enclosing JSON string literal (odd unescaped quotes before offset),
      // emit the JSON-escaped inner string without adding outer double quotes.
      let quoteCount = 0;
      for (let i = 0; i < offset; i++) {
        if (src[i] === '"' && (i === 0 || src[i - 1] !== "\\")) quoteCount += 1;
      }
      return quoteCount % 2 === 1 ? encoded.slice(1, -1) : encoded;
    },
  );
}

export function readJsonPath(value: unknown, path: string | undefined): unknown {
  if (!path) return value;
  const norm = String(path).replace(/^\$/, "").replace(/\[(\d+)\]/g, ".$1").replace(/^\./, "");
  if (!norm) return value;
  return norm.split(".").reduce<unknown>((cur, key) => {
    if (!key || key === "__proto__" || key === "prototype" || key === "constructor") return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(key)) return cur[Number(key)];
    if (typeof cur === "object" && cur !== null) return (cur as Record<string, unknown>)[key];
    return undefined;
  }, value);
}

let bingEdgeToken: { value: string; expiresAt: number } | null = null;
let bingEdgeTokenPromise: Promise<string> | null = null;

export async function getBingEdgeToken(
  signal?: AbortSignal | null,
  forceRefresh = false,
  failedToken: string | null = null,
): Promise<string> {
  if (signal?.aborted) {
    throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
  }
  if (!forceRefresh && bingEdgeToken && bingEdgeToken.expiresAt > Date.now()) {
    return bingEdgeToken.value;
  }
  // If another concurrent batch already refreshed past failedToken, reuse the fresh token
  if (forceRefresh && failedToken && bingEdgeToken && bingEdgeToken.value !== failedToken && bingEdgeToken.expiresAt > Date.now()) {
    return bingEdgeToken.value;
  }
  if (!bingEdgeTokenPromise) {
    // Do NOT bind shared token fetch to a single caller's AbortSignal (prevents abort-poisoning sibling tabs)
    const fetchToken = (async () => {
      const res = await fetchMtWithRetry("https://edge.microsoft.com/translate/auth", { method: "GET" }, { timeoutMs: 12000 });
      if (!res.ok) throw new Error(`Bing Edge auth error ${res.status}`);
      const token = (await res.text()).trim();
      if (!token) throw new Error("Bing Edge auth returned empty token.");
      bingEdgeToken = { value: token, expiresAt: Date.now() + 8 * 60 * 1000 };
      return token;
    })();
    bingEdgeTokenPromise = fetchToken.finally(() => {
      if (bingEdgeTokenPromise === fetchToken) bingEdgeTokenPromise = null;
    });
  }
  if (!signal) return bingEdgeTokenPromise;
  return Promise.race([
    bingEdgeTokenPromise,
    new Promise<never>((_, reject) => {
      const onAbort = () => reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }),
  ]);
}

interface BingTranslationItem {
  translations?: Array<{ text?: string }>;
}

export async function translateBingFreeV3(
  texts: string[],
  from: string,
  to: string,
  signal?: AbortSignal | null,
): Promise<string[]> {
  const params = new URLSearchParams({
    "api-version": "3.0",
    to: LANGUAGE_MAPS.bing[to] || to || "zh-Hans",
    textType: "html",
  });
  const mappedFrom = from && from !== "auto" ? LANGUAGE_MAPS.bing[from] || from : "";
  if (mappedFrom) params.set("from", mappedFrom);
  const url = `https://api-edge.cognitive.microsofttranslator.com/translate?${params}`;
  const htmlTexts = texts.map((t) => ({
    Text: encodeHtmlNewlines(hasInlineSpanTag(t) ? t : escapePlainForHtml(t)),
  }));

  let token = await getBingEdgeToken(signal, false);
  let res = await fetchMtWithRetry(
    url,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(htmlTexts),
    },
    { signal, timeoutMs: 15000 },
  );
  if (res.status === 401 || res.status === 403) {
    token = await getBingEdgeToken(signal, true, token);
    res = await fetchMtWithRetry(
      url,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(htmlTexts),
      },
      { signal, timeoutMs: 15000 },
    );
  }
  if (res.ok) {
    const data = (await res.json()) as unknown;
    if (Array.isArray(data) && data.length === texts.length) {
      return (data as BingTranslationItem[]).map((item, idx) => {
        const raw = item?.translations?.[0]?.text;
        if (typeof raw !== "string") return texts[idx];
        const decoded = decodeHtmlNewlines(raw);
        return hasInlineSpanTag(texts[idx]) ? decoded : decodeHtmlEntities(decoded);
      });
    }
  }

  // Fallback to translatetext JSON endpoint
  const fallbackRes = await fetchMtWithRetry(
    "https://edge.microsoft.com/translate/translatetext",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: mappedFrom, to: LANGUAGE_MAPS.bing[to] || "zh-Hans", texts }),
    },
    { signal, timeoutMs: 15000 },
  );
  if (!fallbackRes.ok) {
    throw new Error(`Bing translate error ${res.status}/${fallbackRes.status}`);
  }
  const fbData = (await fallbackRes.json()) as unknown;
  if (!Array.isArray(fbData)) throw new Error("Bing invalid response");
  return (fbData as BingTranslationItem[]).map((item, idx) => item?.translations?.[0]?.text ?? texts[idx]);
}

export async function translateDeepLX(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const apiUrl = cfg.apiUrl || "http://127.0.0.1:1188/translate";
  const targetLang = LANGUAGE_MAPS.deeplx[to] || to.toUpperCase();
  const sourceLang = from !== "auto" ? LANGUAGE_MAPS.deeplx[from] || from.toUpperCase() : undefined;
  const out = new Array<string>(texts.length);
  let cursor = 0;
  const workers = Math.min(3, texts.length);
  const runWorker = async () => {
    while (cursor < texts.length) {
      if (signal?.aborted) {
        throw signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" });
      }
      const idx = cursor++;
      const text = texts[idx];
      const res = await fetchMtWithRetry(
        apiUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
          },
          body: JSON.stringify({ text, target_lang: targetLang, ...(sourceLang ? { source_lang: sourceLang } : {}) }),
        },
        { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
      );
      if (!res.ok) throw new Error(`DeepLX HTTP ${res.status}`);
      const json = (await res.json()) as { data?: unknown; message?: string } | null;
      if (typeof json?.data !== "string") {
        throw new Error(json?.message || "DeepLX invalid response");
      }
      out[idx] = json.data;
    }
  };
  await Promise.all(Array.from({ length: workers }, () => runWorker()));
  return out;
}

export async function translateCaiyun(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const res = await fetchMtWithRetry(
    cfg.apiUrl || "https://api.interpreter.caiyunai.com/v1/translator",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.token ? { "x-authorization": `token ${cfg.token}` } : {}),
      },
      body: JSON.stringify({
        source: texts,
        trans_type: `${LANGUAGE_MAPS.caiyun[from] || "auto"}2${LANGUAGE_MAPS.caiyun[to] || "zh"}`,
        request_id: crypto.randomUUID(),
        detect: from === "auto",
      }),
    },
    { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
  );
  const json = await parseMtJson(res, "Caiyun");
  if (!Array.isArray(json?.target) || json.target.length !== texts.length) {
    throw new Error((typeof json?.message === "string" && json.message) || `Caiyun invalid response (${res.status})`);
  }
  return json.target as string[];
}

export async function translatePapago(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.clientId || !cfg.clientSecret) throw new Error("Papago requires clientId and clientSecret.");
  const results: string[] = [];
  for (const text of texts) {
    const res = await fetchMtWithRetry(
      cfg.apiUrl || "https://papago.apigw.ntruss.com/nmt/v1/translation",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-NCP-APIGW-API-KEY-ID": cfg.clientId,
          "X-NCP-APIGW-API-KEY": cfg.clientSecret,
        },
        body: JSON.stringify({
          source: LANGUAGE_MAPS.papago[from] || "auto",
          target: LANGUAGE_MAPS.papago[to] || to,
          text,
        }),
      },
      { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
    );
    const json = await parseMtJson(res, "Papago");
    const msg = json?.message as { result?: { translatedText?: unknown } } | undefined;
    const out = json?.translatedText ?? msg?.result?.translatedText;
    if (typeof out !== "string") throw new Error(`Papago invalid response (${res.status})`);
    results.push(out);
  }
  return results;
}

export async function translateYandexFree(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const yf = LANGUAGE_MAPS["yandex-free"][from] || "auto";
  const yt = LANGUAGE_MAPS["yandex-free"][to] || "zh";
  const form = new URLSearchParams({ lang: yf === "auto" ? yt : `${yf}-${yt}`, options: "1" });
  for (const text of texts) form.append("text", text);
  const res = await fetchMtWithRetry(
    cfg.apiUrl || "https://translate.yandex.net/api/v1/tr.json/translate",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    },
    { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
  );
  const json = await parseMtJson(res, "Yandex");
  if (!Array.isArray(json?.text) || json.text.length !== texts.length) {
    throw new Error((typeof json?.message === "string" && json.message) || `Yandex invalid response (${res.status})`);
  }
  return json.text as string[];
}

export async function translateTransmart(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const res = await fetchMtWithRetry(
    cfg.apiUrl || "https://transmart.qq.com/api/imt",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        header: { fn: "auto_translation", session: crypto.randomUUID(), ...(cfg.token ? { token: cfg.token } : {}) },
        type: "plain",
        model_category: "normal",
        source: { lang: LANGUAGE_MAPS.transmart[from] || "auto", text_list: texts },
        target: { lang: LANGUAGE_MAPS.transmart[to] || "zh" },
      }),
    },
    { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
  );
  const json = await parseMtJson(res, "TranSmart");
  const targetObj = json?.target as { text_list?: unknown } | undefined;
  const vals = targetObj?.text_list ?? json?.auto_translation;
  if (!Array.isArray(vals) || vals.length !== texts.length) {
    throw new Error((typeof json?.message === "string" && json.message) || `TranSmart invalid response (${res.status})`);
  }
  return vals.map((v, idx) => {
    if (typeof v === "string") return v;
    const obj = v as { translation?: string; text?: string } | null | undefined;
    return obj?.translation ?? obj?.text ?? texts[idx];
  });
}

export async function translateNiutrans(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const results: string[] = [];
  for (const text of texts) {
    const res = await fetchMtWithRetry(
      cfg.apiUrl || "https://api.niutrans.com/NiuTransServer/translation",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          from: LANGUAGE_MAPS.niutrans[from] || "auto",
          to: LANGUAGE_MAPS.niutrans[to] || "zh",
          src_text: text,
          ...(cfg.apiKey ? { apikey: cfg.apiKey } : {}),
        }),
      },
      { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
    );
    const json = await parseMtJson(res, "NiuTrans");
    if (typeof json?.error_msg === "string" && json.error_msg) throw new Error(json.error_msg);
    results.push(typeof json?.tgt_text === "string" ? json.tgt_text : text);
  }
  return results;
}

export async function translateOpenL(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const results: string[] = [];
  for (const text of texts) {
    const res = await fetchMtWithRetry(
      cfg.apiUrl || "https://api.openl.club/translate",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({
          source_lang: LANGUAGE_MAPS.openl[from] || "auto",
          target_lang: LANGUAGE_MAPS.openl[to] || to,
          text,
        }),
      },
      { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
    );
    const json = await parseMtJson(res, "OpenL");
    const out = json?.translatedText ?? json?.translation;
    if (typeof out !== "string") throw new Error(`OpenL invalid response (${res.status})`);
    results.push(out);
  }
  return results;
}

export async function translateCustomHttp(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  const targetUrl = String(cfg.url || cfg.apiUrl || "").trim();
  if (!targetUrl) throw new Error("Custom HTTP requires a target URL.");
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    throw new Error("Custom HTTP target URL is invalid.");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("Custom HTTP target URL must use http or https.");
  }
  let extraHeaders: Record<string, string> = {};
  try {
    if (cfg.headersJson) {
      const parsedHeaders: unknown = JSON.parse(cfg.headersJson);
      if (!parsedHeaders || typeof parsedHeaders !== "object" || Array.isArray(parsedHeaders)) {
        throw new Error("must be an object");
      }
      extraHeaders = parsedHeaders as Record<string, string>;
    }
  } catch {
    throw new Error("Custom HTTP headersJson is invalid JSON.");
  }
  const method = (cfg.method || "POST").toUpperCase();
  if (!["GET", "POST", "PUT"].includes(method)) {
    throw new Error(`Custom HTTP method "${method}" is not allowed (only GET, POST, PUT).`);
  }
  const timeoutMs = Math.max(1000, Number(cfg.timeoutMs) || 25000);
  const results: string[] = [];
  for (const text of texts) {
    const reqInit: RequestInit = {
      method,
      credentials: "omit",
      headers: { "Content-Type": "application/json", ...extraHeaders },
    };
    if (method !== "GET" && method !== "HEAD") {
      reqInit.body = renderBodyTemplate(cfg.requestBodyTemplate, { text, from, to });
    }
    const res = await fetchMtWithRetry(parsedUrl.href, reqInit, { signal, timeoutMs, retries: 1 });
    if (!res.ok) throw new Error(`Custom HTTP error ${res.status}`);
    const json: unknown = await res.json();
    const extracted = readJsonPath(json, cfg.responseJsonPath || "$.translation");
    if (typeof extracted !== "string") {
      throw new Error(`Custom HTTP JSONPath "${cfg.responseJsonPath}" did not return a string.`);
    }
    results.push(extracted);
  }
  return results;
}

export function translateMock(texts: string[], to = "zh-CN"): string[] {
  return texts.map((t) => `[${to}] ${t}`);
}
