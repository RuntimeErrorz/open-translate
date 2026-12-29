/**
 * BilingualFlow — Machine Translation Engine Facade & Backward-Compatible Barrel
 * Delegates to modular HTTP, crypto, language-map, cloud-signed, and simple adapter modules.
 */

export {
  abortableSleep,
  assertHttpUrl,
  buildAzureOpenAiUrl,
  decodeHtmlEntities,
  decodeHtmlNewlines,
  encodeHtmlNewlines,
  escapePlainForHtml,
  fetchMtWithRetry,
  hasInlineSpanTag,
  isLoopbackUrl,
  parseMtJson,
  parseRetryAfterMs,
} from "./http-utils.ts";

export { hex, hmac, hmacHex, md5, percentEncode, sha256Hex, toBase64 } from "./mt-crypto.ts";
export { LANGUAGE_MAPS, LANGUAGE_MAP_ALIASES, supportsLanguagePair } from "./mt-lang-maps.ts";
export {
  getBingEdgeToken,
  readJsonPath,
  renderBodyTemplate,
  translateBingFreeV3,
} from "./mt-simple-adapters.ts";

import type { ProviderConfig } from "../shared/types.ts";
import { supportsLanguagePair } from "./mt-lang-maps.ts";
import {
  translateAliyun,
  translateAzureTranslator,
  translateBaidu,
  translateTencent,
  translateVolcengine,
  translateYoudao,
} from "./mt-cloud-signed.ts";
import {
  translateBingFreeV3,
  translateCaiyun,
  translateCustomHttp,
  translateDeepLX,
  translateMock,
  translateNiutrans,
  translateOpenL,
  translatePapago,
  translateTransmart,
  translateYandexFree,
  type MtTranslateOptions,
} from "./mt-simple-adapters.ts";

export async function translateWithMtProvider(
  providerId: string,
  cfg: ProviderConfig,
  texts: string[],
  { from = "auto", to = "zh-CN", signal }: MtTranslateOptions = {},
): Promise<string[]> {
  if (!texts.length) return [];
  const type = cfg.type || providerId;
  if (!supportsLanguagePair(type, from, to)) {
    throw new Error(`Service "${cfg.name || providerId}" does not support ${from} -> ${to}`);
  }
  const opts = { from, to, signal };
  switch (type) {
    case "mock":
      return translateMock(texts, to);
    case "bing-free":
      return translateBingFreeV3(texts, from, to, signal);
    case "deeplx":
      return translateDeepLX(cfg, texts, opts);
    case "azure-translator":
      return translateAzureTranslator(cfg, texts, opts);
    case "volcengine":
      return translateVolcengine(cfg, texts, opts);
    case "tencent":
      return translateTencent(cfg, texts, opts);
    case "baidu":
      return translateBaidu(cfg, texts, opts);
    case "youdao":
      return translateYoudao(cfg, texts, opts);
    case "caiyun":
      return translateCaiyun(cfg, texts, opts);
    case "aliyun":
      return translateAliyun(cfg, texts, opts);
    case "papago":
      return translatePapago(cfg, texts, opts);
    case "yandex-free":
      return translateYandexFree(cfg, texts, opts);
    case "transmart":
      return translateTransmart(cfg, texts, opts);
    case "niutrans":
      return translateNiutrans(cfg, texts, opts);
    case "openl":
      return translateOpenL(cfg, texts, opts);
    case "custom-http":
      return translateCustomHttp(cfg, texts, opts);
    default:
      throw new Error(`Unsupported MT provider type: ${type}`);
  }
}
