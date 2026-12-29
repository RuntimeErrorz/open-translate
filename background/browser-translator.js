/**
 * Chrome Built-in On-Device AI Wrapper (Translator & LanguageDetector APIs).
 * Gracefully degrades when Chrome Built-in AI is unavailable on the host browser.
 */

const translatorPool = new Map();
const translatorCreating = new Map();
const MAX_POOL_SIZE = 12;
let cachedDetector = null;
let detectorCreating = null;
let detectorUnavailable = false;

function normalizeChromeLang(lang) {
  if (!lang || lang === "auto") return null;
  const lower = String(lang).trim().replaceAll("_", "-").toLowerCase();
  if (lower === "zh-cn" || lower === "zh-hans" || lower === "zh") return "zh";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant") return "zh-Hant";
  return lower.split("-")[0];
}

export async function detectLanguageOnDevice(text) {
  const sample = String(text || "").trim().slice(0, 500);
  if (!sample) return "en";

  if (!detectorUnavailable && typeof globalThis.LanguageDetector !== "undefined") {
    let timer = null;
    try {
      if (!cachedDetector) {
        if (!detectorCreating) {
          detectorCreating = globalThis.LanguageDetector.create().then(
            (det) => {
              cachedDetector = det;
              detectorCreating = null;
              return det;
            },
            (err) => {
              detectorCreating = null;
              throw err;
            },
          );
        }
        await Promise.race([
          detectorCreating,
          new Promise((_, rej) => {
            timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { isTimeout: true })), 800);
          }),
        ]);
      }
      if (cachedDetector) {
        const results = await cachedDetector.detect(sample);
        if (results?.length && results[0].confidence >= 0.35 && results[0].detectedLanguage !== "und") {
          return results[0].detectedLanguage;
        }
      }
    } catch (err) {
      // Only mark permanently unavailable on non-timeout errors (downloads may take >800ms initially)
      if (!err?.isTimeout) detectorUnavailable = true;
    } finally {
      if (timer) clearTimeout(timer);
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

async function getOrCreateTranslator(sourceLanguage, targetLanguage) {
  const key = `${sourceLanguage}->${targetLanguage}`;
  const existing = translatorPool.get(key);
  if (existing) {
    // Refresh LRU order
    translatorPool.delete(key);
    translatorPool.set(key, existing);
    return existing;
  }
  if (translatorCreating.has(key)) {
    return translatorCreating.get(key);
  }
  const createPromise = (async () => {
    if (typeof globalThis.Translator.availability === "function") {
      const status = await globalThis.Translator.availability({ sourceLanguage, targetLanguage });
      if (status === "unavailable") {
        throw new Error(`Chrome 内置 AI 不支持语种对 ${sourceLanguage} -> ${targetLanguage}`);
      }
    }
    const inst = await globalThis.Translator.create({ sourceLanguage, targetLanguage });
    if (translatorPool.size >= MAX_POOL_SIZE) {
      const oldestKey = translatorPool.keys().next().value;
      const oldest = translatorPool.get(oldestKey);
      translatorPool.delete(oldestKey);
      try { oldest?.destroy?.(); } catch {}
    }
    translatorPool.set(key, inst);
    return inst;
  })();
  translatorCreating.set(key, createPromise);
  try {
    return await createPromise;
  } finally {
    translatorCreating.delete(key);
  }
}

export async function translateWithChromeAI(texts, { from = "auto", to = "zh-CN", signal = null }) {
  if (typeof globalThis.Translator === "undefined") {
    throw new Error("当前浏览器未启用 Chrome 内置 Translator API，请改用其他翻译引擎或在 chrome://flags 启用。");
  }

  const targetLanguage = normalizeChromeLang(to) || "zh";
  const explicitFrom = from && from !== "auto" ? normalizeChromeLang(from) : null;

  const results = [];
  for (const text of texts) {
    if (signal?.aborted) {
      const err = new Error("Translation cancelled");
      err.name = "AbortError";
      throw err;
    }
    const sourceLanguage =
      explicitFrom || normalizeChromeLang(await detectLanguageOnDevice(text || "")) || "en";
    if (sourceLanguage === targetLanguage) {
      results.push(text);
      continue;
    }
    const key = `${sourceLanguage}->${targetLanguage}`;
    const instance = await getOrCreateTranslator(sourceLanguage, targetLanguage);
    try {
      results.push(await instance.translate(text));
    } catch (err) {
      translatorPool.delete(key);
      try { instance?.destroy?.(); } catch {}
      throw err;
    }
  }
  return results;
}
