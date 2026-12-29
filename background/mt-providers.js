/**
 * BilingualFlow — Machine Translation Engine Suite, Cryptographic Signers & Custom HTTP Adapter
 * Covers: Bing Edge Auth HTML v3 (+ legacy fallback), Azure Translator, Azure OpenAI URL,
 * Volcengine HMAC-SHA256, Tencent TC3, Baidu MD5, Youdao SHA-256, Aliyun HMAC-SHA1,
 * Caiyun, Papago, Yandex Free, TranSmart, NiuTrans, OpenL, DeepLX, Custom HTTP JSON, and Mock.
 */

const encoder = new TextEncoder();

export const LANGUAGE_MAPS = Object.freeze({
  bing: {
    auto: "auto", en: "en", "zh-CN": "zh-Hans", "zh-TW": "zh-Hant", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  azure: {
    auto: "auto", en: "en", "zh-CN": "zh-Hans", "zh-TW": "zh-Hant", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  deepl: {
    auto: "", en: "EN-US", "zh-CN": "ZH-HANS", "zh-TW": "ZH-HANT", ja: "JA", ko: "KO",
    fr: "FR", de: "DE", es: "ES", ru: "RU", pt: "PT-PT", it: "IT", ar: "AR", vi: "VI", th: "TH",
  },
  deeplx: {
    auto: "auto", en: "EN", "zh-CN": "ZH", "zh-TW": "ZH", ja: "JA", ko: "KO",
    fr: "FR", de: "DE", es: "ES", ru: "RU", pt: "PT", it: "IT", ar: "AR", vi: "VI", th: "TH",
  },
  volcengine: {
    auto: "", en: "en", "zh-CN": "zh", "zh-TW": "zh-Hant", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  tencent: {
    auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "zh-TW", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  baidu: {
    auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "cht", ja: "jp", ko: "kor",
    fr: "fra", de: "de", es: "spa", ru: "ru", pt: "pt", it: "it", ar: "ara", vi: "vie", th: "th",
  },
  youdao: {
    auto: "auto", en: "en", "zh-CN": "zh-CHS", "zh-TW": "zh-CHT", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  caiyun: { auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "zh", ja: "ja" },
  aliyun: {
    auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "zh-tw", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  papago: {
    auto: "auto", en: "en", "zh-CN": "zh-CN", "zh-TW": "zh-TW", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", it: "it", vi: "vi", th: "th",
  },
  "yandex-free": {
    auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "zh", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  transmart: { auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "zh-TW", ja: "ja" },
  niutrans: {
    auto: "auto", en: "en", "zh-CN": "zh", "zh-TW": "cht", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
  openl: {
    auto: "auto", en: "en", "zh-CN": "zh-CN", "zh-TW": "zh-TW", ja: "ja", ko: "ko",
    fr: "fr", de: "de", es: "es", ru: "ru", pt: "pt", it: "it", ar: "ar", vi: "vi", th: "th",
  },
});

const LANGUAGE_MAP_ALIASES = Object.freeze({
  "bing-free": "bing",
  "azure-translator": "azure",
});

export function supportsLanguagePair(typeOrId, from, to) {
  const canonical = LANGUAGE_MAP_ALIASES[typeOrId] || typeOrId;
  const map = LANGUAGE_MAPS[canonical];
  if (!map) return true;
  const f = from && from !== "auto" ? map[from] : "auto";
  const t = map[to];
  if (to && t === undefined) return false;
  if (from && from !== "auto" && f === undefined) return false;
  if (canonical === "caiyun") {
    const allowedFrom = ["auto", "en", "zh-CN", "zh-TW", "ja"];
    const allowedTo = ["en", "zh-CN", "zh-TW", "ja"];
    if (!allowedFrom.includes(from || "auto") || !allowedTo.includes(to)) return false;
  }
  return true;
}

function bytes(value) {
  if (typeof value === "string") return encoder.encode(value);
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

export function hex(buf) {
  return Array.from(bytes(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export async function hmac(algo, key, value) {
  const imported = await crypto.subtle.importKey(
    "raw",
    bytes(key),
    { name: "HMAC", hash: algo },
    false,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", imported, encoder.encode(value));
}

export async function hmacHex(algo, key, value) {
  return hex(await hmac(algo, key, value));
}

export function toBase64(buf) {
  let binary = "";
  for (const byte of new Uint8Array(buf)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function rotateLeft(val, bits) {
  return (val << bits) | (val >>> (32 - bits));
}

function add32(...vals) {
  return vals.reduce((s, v) => (s + v) | 0, 0);
}

const MD5_SHIFTS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);

/** Pure UTF-8 MD5 for Baidu Fanyi API signing. */
export function md5(value) {
  const input = Array.from(encoder.encode(value));
  const bitLength = input.length * 8;
  input.push(0x80);
  while (input.length % 64 !== 56) input.push(0);
  for (let i = 0; i < 8; i++) input.push(i < 4 ? (bitLength >>> (i * 8)) & 0xff : 0);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < input.length; offset += 64) {
    const words = Array.from({ length: 16 }, (_, i) => {
      const s = offset + i * 4;
      return (input[s] ?? 0) | ((input[s + 1] ?? 0) << 8) | ((input[s + 2] ?? 0) << 16) | ((input[s + 3] ?? 0) << 24);
    });
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const shift = MD5_SHIFTS[(Math.floor(i / 16) * 4) + (i % 4)];
      const temp = d;
      d = c;
      c = b;
      b = add32(b, rotateLeft(add32(a, f, MD5_K[i], words[g]), shift));
      a = temp;
    }
    a0 = add32(a0, a);
    b0 = add32(b0, b);
    c0 = add32(c0, c);
    d0 = add32(d0, d);
  }
  const out = new Uint8Array(16);
  [a0, b0, c0, d0].forEach((word, idx) => {
    for (let j = 0; j < 4; j++) out[idx * 4 + j] = (word >>> (j * 8)) & 0xff;
  });
  return hex(out);
}

export function renderBodyTemplate(template, values) {
  const src = String(template || '{"text":"{{text}}","from":"{{from}}","to":"{{to}}"}');
  return src.replace(
    /(["']){{(text|from|to)}}\1|{{(text|from|to)}}/g,
    (match, quote, qk, bk, offset) => {
      const encoded = JSON.stringify(values[qk ?? bk] ?? "");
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

export function readJsonPath(value, path) {
  if (!path) return value;
  const norm = String(path).replace(/^\$/, "").replace(/\[(\d+)\]/g, ".$1").replace(/^\./, "");
  if (!norm) return value;
  return norm.split(".").reduce((cur, key) => {
    if (!key || key === "__proto__" || key === "prototype" || key === "constructor") return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(key)) return cur[Number(key)];
    if (typeof cur === "object" && cur !== null) return cur[key];
    return undefined;
  }, value);
}

export function buildAzureOpenAiUrl(endpoint = "", deployment = "gpt-4o-mini", apiVersion = "2024-10-21") {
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

export function parseRetryAfterMs(headerVal) {
  if (!headerVal) return 0;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
  const ts = Date.parse(headerVal);
  if (Number.isFinite(ts)) return Math.max(0, ts - Date.now());
  return 0;
}

function abortableSleep(ms, signal) {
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

function assertHttpUrl(url, label = "API") {
  let parsed;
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

async function parseMtJson(res, label) {
  const text = await res.text().catch(() => "");
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const detail =
      json?.ResponseMetadata?.Error?.Message ||
      json?.Response?.Error?.Message ||
      json?.error_msg ||
      json?.message ||
      json?.Message ||
      text.slice(0, 200);
    const err = new Error(detail ? `${label} HTTP ${res.status}: ${detail}` : `${label} HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  if (json === null) {
    throw new Error(`${label} returned invalid JSON (HTTP ${res.status}).`);
  }
  return json;
}

export async function fetchMtWithRetry(url, init = {}, { retries = 2, timeoutMs = 25000, signal } = {}) {
  const safeUrl = assertHttpUrl(url, "MT provider");
  let lastErr;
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
        const err = new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
        err.status = res.status;
        err.retryAfterMs = retryAfterMs;
        throw err;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (signal?.aborted || attempt === retries) throw err;
      const delay = Math.min(8000, err?.retryAfterMs || 350 * Math.pow(2, attempt));
      await abortableSleep(delay, signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastErr;
}

let bingEdgeToken = null;
let bingEdgeTokenPromise = null;
async function getBingEdgeToken(signal, forceRefresh = false, failedToken = null) {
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
    new Promise((_, reject) => {
      const onAbort = () => reject(signal.reason || Object.assign(new Error("Aborted"), { name: "AbortError" }));
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    }),
  ]);
}

export function encodeHtmlNewlines(text) {
  return String(text || "").replace(/\r?\n/g, "<br>");
}

export function decodeHtmlNewlines(text) {
  return String(text || "").replace(/<br\s*\/?>/gi, "\n");
}

async function translateBingFreeV3(texts, from, to, signal) {
  const params = new URLSearchParams({
    "api-version": "3.0",
    to: LANGUAGE_MAPS.bing[to] || to || "zh-Hans",
    textType: "html",
  });
  const mappedFrom = from && from !== "auto" ? LANGUAGE_MAPS.bing[from] || from : "";
  if (mappedFrom) params.set("from", mappedFrom);
  const url = `https://api-edge.cognitive.microsofttranslator.com/translate?${params}`;
  const htmlTexts = texts.map((Text) => ({ Text: encodeHtmlNewlines(Text) }));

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
    const data = await res.json();
    if (Array.isArray(data) && data.length === texts.length) {
      return data.map((item, idx) => {
        const raw = item?.translations?.[0]?.text;
        return typeof raw === "string" ? decodeHtmlNewlines(raw) : texts[idx];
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
  const fbData = await fallbackRes.json();
  if (!Array.isArray(fbData)) throw new Error("Bing invalid response");
  return fbData.map((item, idx) => item?.translations?.[0]?.text ?? texts[idx]);
}

function percentEncode(val) {
  return encodeURIComponent(val).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export async function translateWithMtProvider(providerId, cfg, texts, { from = "auto", to = "zh-CN", signal } = {}) {
  if (!texts.length) return [];
  const type = cfg.type || providerId;
  if (!supportsLanguagePair(type, from, to)) {
    throw new Error(`Service "${cfg.name || providerId}" does not support ${from} -> ${to}`);
  }

  switch (type) {
    case "mock":
      return texts.map((t) => `[${to}] ${t}`);

    case "bing-free":
      return translateBingFreeV3(texts, from, to, signal);

    case "deeplx": {
      const apiUrl = cfg.apiUrl || "http://127.0.0.1:1188/translate";
      const targetLang = LANGUAGE_MAPS.deeplx[to] || to.toUpperCase();
      const sourceLang = from !== "auto" ? LANGUAGE_MAPS.deeplx[from] || from.toUpperCase() : undefined;
      return Promise.all(
        texts.map(async (text) => {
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
          const json = await res.json();
          if (typeof json?.data === "string") return json.data;
          throw new Error(json?.message || "DeepLX invalid response");
        }),
      );
    }

    case "azure-translator": {
      if (!cfg.apiKey) throw new Error("Azure Translator requires API Key.");
      const params = new URLSearchParams({
        "api-version": "3.0",
        to: LANGUAGE_MAPS.azure[to] || to,
        textType: "html",
      });
      if (from !== "auto" && LANGUAGE_MAPS.azure[from]) params.set("from", LANGUAGE_MAPS.azure[from]);
      const base = (cfg.apiUrl || "https://api.cognitive.microsofttranslator.com/translate").replace(/\/+$/, "");
      const url = base.endsWith("/translate") ? `${base}?${params}` : `${base}/translate?${params}`;
      const res = await fetchMtWithRetry(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Ocp-Apim-Subscription-Key": cfg.apiKey,
            ...(cfg.region ? { "Ocp-Apim-Subscription-Region": cfg.region } : {}),
            "X-ClientTraceId": crypto.randomUUID(),
          },
          body: JSON.stringify(texts.map((Text) => ({ Text: encodeHtmlNewlines(Text) }))),
        },
        { signal, timeoutMs: Number(cfg.timeoutMs) || 25000 },
      );
      const data = await parseMtJson(res, "Azure Translator");
      if (!Array.isArray(data)) throw new Error("Azure Translator returned invalid response");
      return data.map((item, idx) => {
        const raw = item?.translations?.[0]?.text;
        return typeof raw === "string" ? decodeHtmlNewlines(raw) : texts[idx];
      });
    }

    case "volcengine": {
      if (!cfg.accessKeyId || !cfg.secretKey) throw new Error("Volcengine requires AccessKey ID and SecretKey.");
      const base = (cfg.apiUrl || "https://open.volcengineapi.com").replace(/\/+$/, "");
      const host = new URL(base).host;
      const query = "Action=TranslateText&Version=2020-06-01";
      const body = JSON.stringify({
        SourceLanguage: LANGUAGE_MAPS.volcengine[from] ?? "",
        TargetLanguage: LANGUAGE_MAPS.volcengine[to] || to,
        TextList: texts,
      });
      const region = cfg.region || "cn-north-1";
      const xDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
      const shortDate = xDate.slice(0, 8);
      const contentType = "application/json; charset=utf-8";
      const bodyHash = await sha256Hex(body);
      const signedHeaders = "content-type;host;x-content-sha256;x-date";
      const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-content-sha256:${bodyHash}\nx-date:${xDate}\n`;
      const canonicalRequest = `POST\n/\n${query}\n${canonicalHeaders}\n${signedHeaders}\n${bodyHash}`;
      const scope = `${shortDate}/${region}/translate/request`;
      const stringToSign = `HMAC-SHA256\n${xDate}\n${scope}\n${await sha256Hex(canonicalRequest)}`;
      const kDate = await hmac("SHA-256", cfg.secretKey, shortDate);
      const kRegion = await hmac("SHA-256", kDate, region);
      const kService = await hmac("SHA-256", kRegion, "translate");
      const kSigning = await hmac("SHA-256", kService, "request");
      const sig = await hmacHex("SHA-256", kSigning, stringToSign);
      const res = await fetchMtWithRetry(
        `${base}/?${query}`,
        {
          method: "POST",
          headers: {
            Authorization: `HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
            "Content-Type": contentType,
            "X-Date": xDate,
            "X-Content-Sha256": bodyHash,
          },
          body,
        },
        { signal, timeoutMs: Number(cfg.timeoutMs) || 25000 },
      );
      const json = await parseMtJson(res, "Volcengine");
      const list = json?.Result?.TranslationList;
      if (!Array.isArray(list) || list.length !== texts.length) {
        throw new Error(json?.ResponseMetadata?.Error?.Message || `Volcengine invalid response (${res.status})`);
      }
      return list.map((item, idx) => item?.Translation ?? texts[idx]);
    }

    case "tencent": {
      if (!cfg.secretId || !cfg.secretKey) throw new Error("Tencent TMT requires SecretId and SecretKey.");
      const base = cfg.apiUrl || "https://tmt.tencentcloudapi.com";
      const host = new URL(base).host;
      const results = [];
      for (const text of texts) {
        const body = JSON.stringify({
          SourceText: text,
          Source: LANGUAGE_MAPS.tencent[from] || "auto",
          Target: LANGUAGE_MAPS.tencent[to] || to,
          ProjectId: Number(cfg.projectId) || 0,
        });
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const date = new Date(Number(timestamp) * 1000).toISOString().slice(0, 10);
        const contentType = "application/json; charset=utf-8";
        const signedHeaders = "content-type;host;x-tc-action";
        const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-tc-action:texttranslate\n`;
        const canonicalRequest = `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${await sha256Hex(body)}`;
        const scope = `${date}/tmt/tc3_request`;
        const stringToSign = `TC3-HMAC-SHA256\n${timestamp}\n${scope}\n${await sha256Hex(canonicalRequest)}`;
        const kDate = await hmac("SHA-256", `TC3${cfg.secretKey}`, date);
        const kSvc = await hmac("SHA-256", kDate, "tmt");
        const kSigning = await hmac("SHA-256", kSvc, "tc3_request");
        const sig = await hmacHex("SHA-256", kSigning, stringToSign);
        const res = await fetchMtWithRetry(
          base,
          {
            method: "POST",
            headers: {
              Authorization: `TC3-HMAC-SHA256 Credential=${cfg.secretId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
              "Content-Type": contentType,
              "X-TC-Action": "TextTranslate",
              "X-TC-Timestamp": timestamp,
              "X-TC-Version": "2018-03-21",
              "X-TC-Region": cfg.region || "ap-beijing",
            },
            body,
          },
          { signal, timeoutMs: Number(cfg.timeoutMs) || 25000 },
        );
        const json = await parseMtJson(res, "Tencent TMT");
        if (json?.Response?.Error) throw new Error(json.Response.Error.Message || "Tencent TMT error");
        results.push(json?.Response?.TargetText ?? text);
      }
      return results;
    }

    case "baidu": {
      if (!cfg.appId || !cfg.secretKey) throw new Error("Baidu Fanyi requires appId and secretKey.");
      const results = [];
      for (const text of texts) {
        const salt = String(Math.floor(Math.random() * 1e9));
        const sign = md5(`${cfg.appId}${text}${salt}${cfg.secretKey}`);
        const form = new URLSearchParams({
          q: text,
          from: LANGUAGE_MAPS.baidu[from] || "auto",
          to: LANGUAGE_MAPS.baidu[to] || to,
          appid: cfg.appId,
          salt,
          sign,
        });
        const res = await fetchMtWithRetry(
          cfg.apiUrl || "https://fanyi-api.baidu.com/api/trans/vip/translate",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form,
          },
          { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
        );
        const json = await parseMtJson(res, "Baidu Fanyi");
        if (json?.error_msg) throw new Error(json.error_msg);
        results.push((json?.trans_result || []).map((r) => r.dst).join("\n") || text);
      }
      return results;
    }

    case "youdao": {
      if (!cfg.appKey || !cfg.secretKey) throw new Error("Youdao requires appKey and secretKey.");
      const results = [];
      for (const text of texts) {
        const salt = crypto.randomUUID();
        const curtime = Math.floor(Date.now() / 1000).toString();
        const input = text.length <= 20 ? text : `${text.slice(0, 10)}${text.length}${text.slice(-10)}`;
        const sign = await sha256Hex(`${cfg.appKey}${input}${salt}${curtime}${cfg.secretKey}`);
        const form = new URLSearchParams({
          q: text,
          from: LANGUAGE_MAPS.youdao[from] || "auto",
          to: LANGUAGE_MAPS.youdao[to] || to,
          appKey: cfg.appKey,
          salt,
          sign,
          signType: "v3",
          curtime,
        });
        const res = await fetchMtWithRetry(
          cfg.apiUrl || "https://openapi.youdao.com/api",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form,
          },
          { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
        );
        const json = await parseMtJson(res, "Youdao");
        if (json?.errorCode && json.errorCode !== "0") throw new Error(`Youdao error ${json.errorCode}`);
        results.push(json?.translation?.[0] ?? text);
      }
      return results;
    }

    case "caiyun": {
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
        throw new Error(json?.message || `Caiyun invalid response (${res.status})`);
      }
      return json.target;
    }

    case "aliyun": {
      if (!cfg.accessKeyId || !cfg.accessKeySecret) throw new Error("Aliyun requires accessKeyId and accessKeySecret.");
      const results = [];
      for (const text of texts) {
        const params = {
          AccessKeyId: cfg.accessKeyId,
          Action: "TranslateGeneral",
          Format: "JSON",
          FormatType: "text",
          RegionId: cfg.region || "cn-hangzhou",
          Scene: "general",
          SignatureMethod: "HMAC-SHA1",
          SignatureNonce: crypto.randomUUID(),
          SignatureVersion: "1.0",
          SourceLanguage: LANGUAGE_MAPS.aliyun[from] || "auto",
          SourceText: text,
          TargetLanguage: LANGUAGE_MAPS.aliyun[to] || to,
          Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
          Version: "2018-10-12",
        };
        const canonical = Object.entries(params)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, v]) => `${percentEncode(k)}=${percentEncode(v)}`)
          .join("&");
        params.Signature = toBase64(await hmac("SHA-1", `${cfg.accessKeySecret}&`, `POST&%2F&${percentEncode(canonical)}`));
        const res = await fetchMtWithRetry(
          cfg.apiUrl || "https://mt.cn-hangzhou.aliyuncs.com/",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(params),
          },
          { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
        );
        const json = await parseMtJson(res, "Aliyun");
        if (json?.Message && json?.Data?.Translated === undefined) throw new Error(json.Message);
        results.push(json?.Data?.Translated ?? text);
      }
      return results;
    }

    case "papago": {
      if (!cfg.clientId || !cfg.clientSecret) throw new Error("Papago requires clientId and clientSecret.");
      const results = [];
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
        const out = json?.translatedText ?? json?.message?.result?.translatedText;
        if (typeof out !== "string") throw new Error(`Papago invalid response (${res.status})`);
        results.push(out);
      }
      return results;
    }

    case "yandex-free": {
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
        throw new Error(json?.message || `Yandex invalid response (${res.status})`);
      }
      return json.text;
    }

    case "transmart": {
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
      const vals = json?.target?.text_list ?? json?.auto_translation;
      if (!Array.isArray(vals) || vals.length !== texts.length) {
        throw new Error(json?.message || `TranSmart invalid response (${res.status})`);
      }
      return vals.map((v, idx) => (typeof v === "string" ? v : v?.translation ?? v?.text ?? texts[idx]));
    }

    case "niutrans": {
      const results = [];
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
        if (json?.error_msg) throw new Error(json.error_msg);
        results.push(json?.tgt_text ?? text);
      }
      return results;
    }

    case "openl": {
      const results = [];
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

    case "custom-http": {
      const targetUrl = String(cfg.url || cfg.apiUrl || "").trim();
      if (!targetUrl) throw new Error("Custom HTTP requires a target URL.");
      let parsedUrl;
      try {
        parsedUrl = new URL(targetUrl);
      } catch {
        throw new Error("Custom HTTP target URL is invalid.");
      }
      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Custom HTTP target URL must use http or https.");
      }
      let extraHeaders = {};
      try {
        if (cfg.headersJson) {
          const parsedHeaders = JSON.parse(cfg.headersJson);
          if (!parsedHeaders || typeof parsedHeaders !== "object" || Array.isArray(parsedHeaders)) {
            throw new Error("must be an object");
          }
          extraHeaders = parsedHeaders;
        }
      } catch {
        throw new Error("Custom HTTP headersJson is invalid JSON.");
      }
      const method = (cfg.method || "POST").toUpperCase();
      const timeoutMs = Math.max(1000, Number(cfg.timeoutMs) || 25000);
      const results = [];
      for (const text of texts) {
        const reqInit = {
          method,
          headers: { "Content-Type": "application/json", ...extraHeaders },
        };
        if (method !== "GET" && method !== "HEAD") {
          reqInit.body = renderBodyTemplate(cfg.requestBodyTemplate, { text, from, to });
        }
        const res = await fetchMtWithRetry(parsedUrl.href, reqInit, { signal, timeoutMs, retries: 1 });
        if (!res.ok) throw new Error(`Custom HTTP error ${res.status}`);
        const json = await res.json();
        const extracted = readJsonPath(json, cfg.responseJsonPath || "$.translation");
        if (typeof extracted !== "string") throw new Error(`Custom HTTP JSONPath "${cfg.responseJsonPath}" did not return a string.`);
        results.push(extracted);
      }
      return results;
    }

    default:
      throw new Error(`Unsupported MT provider type: ${type}`);
  }
}
