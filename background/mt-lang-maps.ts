/**
 * Language code mappings and pair-support guards for Machine Translation providers.
 */

export const LANGUAGE_MAPS: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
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

export const LANGUAGE_MAP_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "bing-free": "bing",
  "azure-translator": "azure",
});

export function supportsLanguagePair(typeOrId: string, from: string | undefined | null, to: string): boolean {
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
    if (from && from !== "auto") {
      // Caiyun only supports zh <-> en and zh <-> ja (not en <-> ja or identical mapped codes)
      if (f === t) return false;
      if (f !== "zh" && t !== "zh") return false;
    }
  }
  return true;
}
