/**
 * Signed Cloud MT Provider Adapters:
 * Azure Translator, Volcengine (HMAC-SHA256), Tencent TMT (TC3), Baidu (MD5), Youdao (SHA-256 v3), Aliyun (HMAC-SHA1).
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
  type HttpError,
} from "./http-utils.ts";
import { hmac, hmacHex, md5, percentEncode, sha256Hex, toBase64 } from "./mt-crypto.ts";
import { LANGUAGE_MAPS } from "./mt-lang-maps.ts";
import type { MtTranslateOptions } from "./mt-simple-adapters.ts";

export async function translateAzureTranslator(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.apiKey) throw new Error("Azure Translator requires API Key.");
  const params = new URLSearchParams({
    "api-version": "3.0",
    to: LANGUAGE_MAPS.azure[to] || to,
    textType: "html",
  });
  if (from !== "auto" && LANGUAGE_MAPS.azure[from]) params.set("from", LANGUAGE_MAPS.azure[from]);
  const base = (cfg.apiUrl || "https://api.cognitive.microsofttranslator.com/translate").replace(/\/+$/, "");
  const url = base.endsWith("/translate") ? `${base}?${params}` : `${base}/translate?${params}`;
  const htmlItems = texts.map((t) => ({
    Text: encodeHtmlNewlines(hasInlineSpanTag(t) ? t : escapePlainForHtml(t)),
  }));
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
      body: JSON.stringify(htmlItems),
    },
    { signal, timeoutMs: Number(cfg.timeoutMs) || 25000 },
  );
  const data = (await parseMtJson(res, "Azure Translator")) as unknown;
  if (!Array.isArray(data) || data.length !== texts.length) {
    throw new Error("Azure Translator returned invalid response");
  }
  return (data as Array<{ translations?: Array<{ text?: string }> }>).map((item, idx) => {
    const raw = item?.translations?.[0]?.text;
    if (typeof raw !== "string") return texts[idx];
    const decoded = decodeHtmlNewlines(raw);
    return hasInlineSpanTag(texts[idx]) ? decoded : decodeHtmlEntities(decoded);
  });
}

export async function translateVolcengine(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.accessKeyId || !cfg.secretKey) throw new Error("Volcengine requires AccessKey ID and SecretKey.");
  const base = (cfg.apiUrl || "https://open.volcengineapi.com").replace(/\/+$/, "");
  const parsedBase = new URL(base);
  const host = parsedBase.host;
  const canonicalUri = parsedBase.pathname || "/";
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
  const canonicalRequest = `POST\n${canonicalUri}\n${query}\n${canonicalHeaders}\n${signedHeaders}\n${bodyHash}`;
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
  const resultObj = json?.Result as { TranslationList?: Array<{ Translation?: string }> } | undefined;
  const list = resultObj?.TranslationList;
  if (!Array.isArray(list) || list.length !== texts.length) {
    const meta = json?.ResponseMetadata as { Error?: { Message?: string } } | undefined;
    throw new Error(meta?.Error?.Message || `Volcengine invalid response (${res.status})`);
  }
  return list.map((item, idx) => item?.Translation ?? texts[idx]);
}

export async function translateTencent(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.secretId || !cfg.secretKey) throw new Error("Tencent TMT requires SecretId and SecretKey.");
  const base = cfg.apiUrl || "https://tmt.tencentcloudapi.com";
  const parsedBase = new URL(base);
  const host = parsedBase.host;
  const canonicalUri = parsedBase.pathname || "/";
  const results: string[] = [];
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
    const canonicalRequest = `POST\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${await sha256Hex(body)}`;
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
    const resp = json?.Response as { Error?: { Code?: string; Message?: string }; TargetText?: string } | undefined;
    if (resp?.Error) {
      const err: HttpError = new Error(resp.Error.Message || "Tencent TMT error");
      if (resp.Error.Code === "RequestLimitExceeded") err.status = 429;
      throw err;
    }
    results.push(resp?.TargetText ?? text);
  }
  return results;
}

export async function translateBaidu(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.appId || !cfg.secretKey) throw new Error("Baidu Fanyi requires appId and secretKey.");
  const results: string[] = [];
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
    if (json?.error_code && String(json.error_code) !== "52000") {
      const msg = typeof json?.error_msg === "string" ? json.error_msg : "";
      const err: HttpError = new Error(msg || `Baidu Fanyi error ${json.error_code}`);
      if (String(json.error_code) === "54003") err.status = 429;
      throw err;
    }
    if (typeof json?.error_msg === "string" && json.error_msg) throw new Error(json.error_msg);
    const transResult = Array.isArray(json?.trans_result) ? (json.trans_result as Array<{ dst?: string }>) : [];
    results.push(transResult.map((r) => r.dst).join("\n") || text);
  }
  return results;
}

export async function translateYoudao(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.appKey || !cfg.secretKey) throw new Error("Youdao requires appKey and secretKey.");
  const results: string[] = [];
  for (const text of texts) {
    const salt = crypto.randomUUID();
    const curtime = Math.floor(Date.now() / 1000).toString();
    const chars = Array.from(text);
    const input =
      chars.length <= 20
        ? text
        : `${chars.slice(0, 10).join("")}${chars.length}${chars.slice(-10).join("")}`;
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
    if (json?.errorCode && json.errorCode !== "0") {
      const err: HttpError = new Error(`Youdao error ${json.errorCode}`);
      if (String(json.errorCode) === "411") err.status = 429;
      throw err;
    }
    const translation = Array.isArray(json?.translation) ? (json.translation as string[]) : undefined;
    results.push(translation?.[0] ?? text);
  }
  return results;
}

export async function translateAliyun(
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!cfg.accessKeyId || !cfg.accessKeySecret) throw new Error("Aliyun requires accessKeyId and accessKeySecret.");
  const region = cfg.region || "cn-hangzhou";
  const endpoint = cfg.apiUrl || `https://mt.${region}.aliyuncs.com/`;
  const results: string[] = [];
  for (const text of texts) {
    const params: Record<string, string> = {
      AccessKeyId: cfg.accessKeyId,
      Action: "TranslateGeneral",
      Format: "JSON",
      FormatType: "text",
      RegionId: region,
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
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params),
      },
      { signal, timeoutMs: Number(cfg.timeoutMs) || 20000 },
    );
    const json = await parseMtJson(res, "Aliyun");
    const dataObj = json?.Data as { Translated?: string } | undefined;
    const codeStr = json?.Code !== undefined ? String(json.Code) : "";
    if (codeStr && codeStr !== "200") {
      const err: HttpError = new Error((typeof json?.Message === "string" && json.Message) || `Aliyun error ${codeStr}`);
      if (codeStr === "10008") err.status = 429;
      throw err;
    }
    if (typeof json?.Message === "string" && json.Message && dataObj?.Translated === undefined) {
      throw new Error(json.Message);
    }
    results.push(dataObj?.Translated ?? text);
  }
  return results;
}
