/**
 * Chrome Built-in On-Device AI Wrapper (Translator & LanguageDetector APIs).
 * Gracefully degrades when Chrome Built-in AI is unavailable on the host browser.
 */

type ChromeTranslatorInstance = Awaited<ReturnType<NonNullable<typeof Translator>["create"]>>;
type ChromeDetectorInstance = Awaited<ReturnType<NonNullable<typeof LanguageDetector>["create"]>>;

interface TimeoutError extends Error {
  isTimeout?: boolean;
}

const translatorPool = new Map<string, ChromeTranslatorInstance>();
const translatorCreating = new Map<string, Promise<ChromeTranslatorInstance>>();
const MAX_POOL_SIZE = 12;
let cachedDetector: ChromeDetectorInstance | null = null;
let detectorCreating: Promise<ChromeDetectorInstance> | null = null;
let detectorUnavailable = false;

function normalizeChromeLang(lang: string | null | undefined): string | null {
  if (!lang || lang === "auto") return null;
  const lower = String(lang).trim().replaceAll("_", "-").toLowerCase();
  if (lower === "zh-cn" || lower === "zh-hans" || lower === "zh") return "zh";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant") return "zh-Hant";
  return lower.split("-")[0];
}

function createAbortError(signal: AbortSignal | null | undefined): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error(typeof signal?.reason === "string" && signal.reason ? signal.reason : "Translation cancelled");
  err.name = "AbortError";
  return err;
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    Promise.resolve(promise).catch(() => {});
    return Promise.reject(createAbortError(signal));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export async function detectLanguageOnDevice(text: string, signal: AbortSignal | null = null): Promise<string> {
  if (signal?.aborted) throw createAbortError(signal);
  const sample = String(text || "").trim().slice(0, 500);
  if (!sample) return "en";

  if (!detectorUnavailable && typeof globalThis.LanguageDetector !== "undefined") {
    let timer: ReturnType<typeof setTimeout> | null = null;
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
          // Prevent unhandledRejection if timeout or abort wins the race before create() rejects
          detectorCreating.catch(() => {});
        }
        await raceWithAbort(
          Promise.race([
            detectorCreating,
            new Promise<never>((_, rej) => {
              timer = setTimeout(() => rej(Object.assign(new Error("timeout"), { isTimeout: true })), 800);
            }),
          ]),
          signal,
        );
      }
      if (cachedDetector) {
        const results = await raceWithAbort(cachedDetector.detect(sample), signal);
        if (results?.length && results[0].confidence >= 0.35 && results[0].detectedLanguage !== "und") {
          return results[0].detectedLanguage;
        }
      }
    } catch (err) {
      const e = err as TimeoutError | null;
      if (signal?.aborted || e?.name === "AbortError") throw err;
      // Only mark permanently unavailable on non-timeout errors (downloads may take >800ms initially)
      if (!e?.isTimeout) detectorUnavailable = true;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (typeof chrome !== "undefined" && chrome.i18n?.detectLanguage) {
    try {
      const res = await raceWithAbort(chrome.i18n.detectLanguage(sample), signal);
      if (res?.languages?.length) {
        return res.languages[0].language;
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw err;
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

async function getOrCreateTranslator(sourceLanguage: string, targetLanguage: string): Promise<ChromeTranslatorInstance> {
  const key = `${sourceLanguage}->${targetLanguage}`;
  const existing = translatorPool.get(key);
  if (existing) {
    // Refresh LRU order
    translatorPool.delete(key);
    translatorPool.set(key, existing);
    return existing;
  }
  const pending = translatorCreating.get(key);
  if (pending) {
    return pending;
  }
  const createPromise = (async () => {
    const translatorApi = globalThis.Translator;
    if (!translatorApi) {
      throw new Error("当前浏览器未启用 Chrome 内置 Translator API，请改用其他翻译引擎或在 chrome://flags 启用。");
    }
    if (typeof translatorApi.availability === "function") {
      const status = await translatorApi.availability({ sourceLanguage, targetLanguage });
      if (status === "unavailable") {
        throw new Error(`Chrome 内置 AI 不支持语种对 ${sourceLanguage} -> ${targetLanguage}`);
      }
    }
    const inst = await translatorApi.create({ sourceLanguage, targetLanguage });
    if (translatorPool.size >= MAX_POOL_SIZE) {
      const oldestKey = translatorPool.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = translatorPool.get(oldestKey);
        translatorPool.delete(oldestKey);
        try { oldest?.destroy?.(); } catch {}
      }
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

export async function translateWithChromeAI(
  texts: string[],
  { from = "auto", to = "zh-CN", signal = null }: { from?: string; to?: string; signal?: AbortSignal | null } = {},
): Promise<string[]> {
  if (typeof globalThis.Translator === "undefined") {
    throw new Error("当前浏览器未启用 Chrome 内置 Translator API，请改用其他翻译引擎或在 chrome://flags 启用。");
  }

  const targetLanguage = normalizeChromeLang(to) || "zh";
  const explicitFrom = from && from !== "auto" ? normalizeChromeLang(from) : null;

  const results: string[] = [];
  for (const text of texts) {
    if (signal?.aborted) {
      throw createAbortError(signal);
    }
    const sourceLanguage =
      explicitFrom || normalizeChromeLang(await detectLanguageOnDevice(text || "", signal)) || "en";
    if (sourceLanguage === targetLanguage) {
      results.push(text);
      continue;
    }
    const key = `${sourceLanguage}->${targetLanguage}`;
    const instance = await raceWithAbort(getOrCreateTranslator(sourceLanguage, targetLanguage), signal);
    try {
      results.push(await raceWithAbort(instance.translate(text), signal));
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw err;
      translatorPool.delete(key);
      try { instance?.destroy?.(); } catch {}
      throw err;
    }
  }
  return results;
}
