/**
 * Ambient Chromium MV3 & Modern Web Platform Type Declarations.
 * Covers bleeding-edge Chrome APIs not yet in standard TypeScript DOM lib
 * (Chrome Built-in On-Device AI Translator/LanguageDetector, Navigation API, Prioritized Task Scheduling).
 */

interface ChromeAiTranslatorInstance {
  translate(text: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy?: () => void;
}

interface ChromeAiTranslatorStatic {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    signal?: AbortSignal;
    monitor?: (m: EventTarget) => void;
  }): Promise<ChromeAiTranslatorInstance>;
}

interface ChromeAiLanguageDetectorInstance {
  detect(text: string, options?: { signal?: AbortSignal }): Promise<Array<{ detectedLanguage: string; confidence: number }>>;
  destroy?: () => void;
}

interface ChromeAiLanguageDetectorStatic {
  availability?: () => Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  create(options?: { signal?: AbortSignal; monitor?: (m: EventTarget) => void }): Promise<ChromeAiLanguageDetectorInstance>;
}

interface SchedulerApi {
  yield?: () => Promise<void>;
  postTask?: <T = unknown>(callback: () => T, options?: { priority?: "user-blocking" | "user-visible" | "background"; signal?: AbortSignal }) => Promise<T>;
}

interface NavigationApi extends EventTarget {
  addEventListener(type: string, listener: (ev: Event & { navigationType?: string }) => void, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: (ev: Event & { navigationType?: string }) => void, options?: boolean | EventListenerOptions): void;
}

interface Window {
  __bfHistoryPatched?: boolean;
  navigation?: NavigationApi;
  scheduler?: SchedulerApi;
}

declare var Translator: ChromeAiTranslatorStatic | undefined;
declare var LanguageDetector: ChromeAiLanguageDetectorStatic | undefined;

declare global {
  var __bfGuardInitialized: boolean | undefined;
  var Translator: ChromeAiTranslatorStatic | undefined;
  var LanguageDetector: ChromeAiLanguageDetectorStatic | undefined;
  var scheduler: SchedulerApi | undefined;
}

interface ShadowRoot {
  getSelection?: () => Selection | null;
}

interface Document {
  checkVisibility?: (options?: Record<string, boolean>) => boolean;
}

interface Element {
  checkVisibility?: (options?: {
    checkOpacity?: boolean;
    checkVisibilityCSS?: boolean;
    contentVisibilityAuto?: boolean;
    opacityProperty?: boolean;
    visibilityProperty?: boolean;
  }) => boolean;
}

interface CSSStyleDeclaration {
  contentVisibility: string;
  lineClamp: string;
}

export {};
