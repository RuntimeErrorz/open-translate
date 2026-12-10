/**
 * Chrome Built-in On-Device AI Wrapper (Translator & LanguageDetector APIs).
 * Gracefully degrades when Chrome Built-in AI is unavailable on the host browser.
 */

const translatorPool = new Map();
let cachedDetector = null;
let detectorUnavailable = false;

function normalizeChromeLang(lang) {
  if (!lang || lang === "auto") return null;
  const lower = lang.toLowerCase();
  if (lower === "zh-cn" || lower === "zh-hans" || lower === "zh") return "zh";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-hant") return "zh-Hant";
  return lang.split("-")[0];
}

export async function detectLanguageOnDevice(text) {
  const sample = String(text || "").trim().slice(0, 500);
  if (!sample) return "en";

  if (!detectorUnavailable && typeof globalThis.LanguageDetector !== "undefined") {
    try {
      if (!cachedDetector) {
        cachedDetector = await Promise.race([
          globalThis.LanguageDetector.create(),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 800)),
        ]);
      }
      const results = await cachedDetector.detect(sample);
      if (results?.length && results[0].confidence >= 0.35 && results[0].detectedLanguage !== "und") {
        return results[0].detectedLanguage;
      }
    } catch {
      detectorUnavailable = true;
    }
  }

  if (typeof chrome !== "undefined" && chrome.i18n?.detectLanguage) {
    try {
      const res = await chrome.i18n.detectLanguage(sample);
      if (res?.languages?.length) {
        return res.languages[0].language;
      }
    } catch {
      // Fallback to heuristic below
    }
  }

  // Lightweight script heuristic fallback
  if (/[\u4e00-\u9fff]/.test(sample)) return "zh";
  if (/[\u3040-\u30ff]/.test(sample)) return "ja";
  if (/[\uac00-\ud7af]/.test(sample)) return "ko";
  if (/[\u0400-\u04ff]/.test(sample)) return "ru";
  return "en";
}

export async function translateWithChromeAI(texts, { from = "auto", to = "zh-CN" }) {
  if (typeof globalThis.Translator === "undefined") {
    throw new Error("当前浏览器未启用 Chrome 内置 Translator API，请改用其他翻译引擎或在 chrome://flags 启用。");
  }

  const targetLanguage = normalizeChromeLang(to) || "zh";
  const detectedFrom =
    from && from !== "auto"
      ? normalizeChromeLang(from)
      : normalizeChromeLang(await detectLanguageOnDevice(texts[0] || ""));
  const sourceLanguage = detectedFrom || "en";

  if (sourceLanguage === targetLanguage) {
    return texts.slice();
  }

  const key = `${sourceLanguage}->${targetLanguage}`;
  let instance = translatorPool.get(key);
  if (!instance) {
    if (typeof globalThis.Translator.availability === "function") {
      const status = await globalThis.Translator.availability({ sourceLanguage, targetLanguage });
      if (status === "unavailable") {
        throw new Error(`Chrome 内置 AI 不支持语种对 ${sourceLanguage} -> ${targetLanguage}`);
      }
    }
    instance = await globalThis.Translator.create({ sourceLanguage, targetLanguage });
    translatorPool.set(key, instance);
  }

  const results = [];
  for (const text of texts) {
    results.push(await instance.translate(text));
  }
  return results;
}
