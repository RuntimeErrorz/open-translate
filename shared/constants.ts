/**
 * BilingualFlow — Shared Constants, Default Configuration & Provider Definitions
 * Supports 38+ engines (Free MT, Cloud MT, ChatGPT OAuth, 14 OpenAI Presets, Claude, Gemini, Chrome AI, Custom HTTP),
 * 24 themes, 14 languages, scene-based service routing, typography, blur mask, remote rules, and URL/lang rules.
 */

import {
  CURATED_HAND_TUNED_RULES,
  GENERAL_RULE,
  findSiteRule,
  getMainDomain,
  isSameMainDomain,
  matchUrlPattern,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRule,
  resolveMergedSiteRuleWithTrace,
  validateSiteRules,
} from "./site-rules-core.ts";

export {
  CURATED_HAND_TUNED_RULES,
  CURATED_HAND_TUNED_RULES as BUILTIN_SITE_RULES,
  GENERAL_RULE,
  findSiteRule,
  getMainDomain,
  isSameMainDomain,
  matchUrlPattern,
  mergeSiteRules,
  resolveEffectiveTranslationArea,
  resolveMergedSiteRule,
  resolveMergedSiteRuleWithTrace,
  validateSiteRules,
};

export const APP_PREFIX = "bilingualFlow";
export const CSS_PREFIX = "bf-translate";
export const CONFIG_STORAGE_KEY = "bilingualFlowConfig";
export const STATS_STORAGE_KEY = "bilingualFlowStats";

export const GUARD_MESSAGES = {
  ASK_VISIBILITY: `${APP_PREFIX}#ask#iframe-visibility`,
  ACK_VISIBILITY: `${APP_PREFIX}#ack#iframe-visibility`,
  RES_VISIBILITY: `${APP_PREFIX}#res#iframe-visibility`,
};

export const BLOCKED_IFRAME_DOMAINS = [
  "doubleclick.net",
  "googlesyndication.com",
  "adnxs.com",
  "criteo.com",
  "taboola.com",
  "outbrain.com",
  "pubmatic.com",
  "openx.net",
  "rubiconproject.com",
  "amazon-adsystem.com",
  "js.stripe.com",
  "imasdk.googleapis.com",
  "login.dingtalk.com",
  "open.weixin.qq.com",
];

export const LANGUAGES = [
  { code: "zh-CN", label: "简体中文" },
  { code: "zh-TW", label: "繁體中文" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "es", label: "Español" },
  { code: "ru", label: "Русский" },
  { code: "pt", label: "Português" },
  { code: "it", label: "Italiano" },
  { code: "ar", label: "العربية" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "th", label: "ไทย" },
];

export const THEMES = [
  { id: "default", label: "默认双语" },
  { id: "weakening", label: "弱化显示" },
  { id: "subtle", label: "柔和灰字" },
  { id: "underline", label: "实线下划线" },
  { id: "dashed", label: "虚线下划线" },
  { id: "dotted", label: "点状下划线" },
  { id: "wavy", label: "波浪下划线" },
  { id: "nativeUnderline", label: "原生下划线" },
  { id: "nativeDashed", label: "原生虚线下划线" },
  { id: "nativeDotted", label: "原生点线下划线" },
  { id: "thinDashed", label: "极细虚线下划线" },
  { id: "highlight", label: "荧光高亮" },
  { id: "marker", label: "马克笔高亮" },
  { id: "background", label: "浅色背景块" },
  { id: "paper", label: "暖纸卡片" },
  { id: "quote", label: "左侧引用竖线" },
  { id: "blockquote", label: "块级引用卡片" },
  { id: "dashedBorder", label: "虚线边框" },
  { id: "solidBorder", label: "实线边框" },
  { id: "dividingLine", label: "顶部分割线" },
  { id: "bold", label: "粗体强调" },
  { id: "italic", label: "斜体区分" },
  { id: "opacity", label: "悬浮渐显" },
  { id: "grey", label: "冷灰对比" },
  { id: "mask", label: "模糊遮罩" },
];

export const OPENAI_PRESETS = Object.freeze([
  { id: "openai", name: "OpenAI", apiUrl: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" },
  { id: "deepseek", name: "DeepSeek", apiUrl: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" },
  { id: "openrouter", name: "OpenRouter", apiUrl: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-4o-mini" },
  { id: "siliconflow", name: "SiliconFlow (硅基流动)", apiUrl: "https://api.siliconflow.cn/v1/chat/completions", model: "Qwen/Qwen2.5-7B-Instruct" },
  { id: "zhipu", name: "智谱清言 (GLM)", apiUrl: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4-flash" },
  { id: "moonshot", name: "Moonshot (Kimi)", apiUrl: "https://api.moonshot.cn/v1/chat/completions", model: "moonshot-v1-8k" },
  { id: "groq", name: "Groq", apiUrl: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile" },
  { id: "together", name: "Together AI", apiUrl: "https://api.together.xyz/v1/chat/completions", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo" },
  { id: "mistral", name: "Mistral AI", apiUrl: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest" },
  { id: "fireworks", name: "Fireworks AI", apiUrl: "https://api.fireworks.ai/inference/v1/chat/completions", model: "accounts/fireworks/models/llama-v3p3-70b-instruct" },
  { id: "xai", name: "xAI (Grok)", apiUrl: "https://api.x.ai/v1/chat/completions", model: "grok-2-latest" },
  { id: "qwen", name: "通义千问 (Qwen)", apiUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", model: "qwen-plus" },
  { id: "ollama", name: "Ollama 本地大模型", apiUrl: "http://127.0.0.1:11434/v1/chat/completions", model: "qwen2.5:7b" },
  { id: "lmstudio", name: "LM Studio 本地大模型", apiUrl: "http://127.0.0.1:1234/v1/chat/completions", model: "local-model" },
]);

export const DEFAULT_LOCAL_SHORTCUTS = {
  toggleTranslatePage: "Alt+Q",
  toggleTranslationMode: "Alt+T",
  toggleTranslationArea: "Alt+W",
  toggleHoverDirect: "Alt+H",
  toggleTranslationMask: "Alt+M",
  toggleImmediateEnd: "Alt+Shift+Q",
  screenshotAreaTranslate: "Alt+X",
  translateInputBox: "Alt+U",
  toggleSidePanel: "Alt+E",
  searchBilingual: "Alt+S",
};

export const INPUT_LANGUAGE_ALIASES = {
  en: ["en", "英文", "英语"],
  "zh-CN": ["zh", "cn", "中文", "简体"],
  "zh-TW": ["zht", "tw", "繁中", "繁体"],
  ja: ["ja", "jp", "日语", "日文"],
  ko: ["ko", "kr", "韩语", "韩文"],
  fr: ["fr", "法语", "法文"],
  de: ["de", "德语", "德文"],
  es: ["es", "西语", "西班牙语"],
  ru: ["ru", "俄语", "俄文"],
  pt: ["pt", "葡语", "葡萄牙语"],
  it: ["it", "意语", "意大利语"],
  ar: ["ar", "阿语", "阿拉伯语"],
  vi: ["vi", "越语", "越南语"],
  th: ["th", "泰语", "泰文"],
};

export const DEFAULT_SYSTEM_PROMPT =
  'You are a professional translation engine. Translate the input accurately and naturally into {{to}}. Preserve all inline HTML tags like <span id="0">...</span> and line breaks (\\n) verbatim. Do not add explanations, notes, or markdown wrappers.';

export const DEFAULT_BATCH_PROMPT =
  "Translate each numbered segment below into {{to}}. Keep the exact separator `%%%` between translated segments, preserve paragraph line breaks inside each segment, and return the exact same number of segments as input:\n\n{{text}}";

import type { OpenTranslateConfig, ProviderConfig, SceneName } from "./types.ts";

interface OpenAiPreset {
  id: string;
  name: string;
  apiUrl: string;
  model: string;
}

function makePresetProvider(preset: OpenAiPreset, overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return {
    name: preset.name,
    type: "openai-compatible",
    apiUrl: preset.apiUrl,
    apiKey: preset.id === "ollama" ? "ollama" : preset.id === "lmstudio" ? "lm-studio" : "",
    model: preset.model,
    temperature: 0,
    maxTokens: 2048,
    timeoutMs: 30000,
    limit: 5,
    minIntervalMs: 120,
    stream: true,
    supportsVision: preset.id === "openai" || preset.id === "openrouter" || preset.id === "ollama",
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    batchPrompt: DEFAULT_BATCH_PROMPT,
    fallbackService: "",
    ignoreResRegexs: [],
    ...overrides,
  };
}

export const SCENE_SYSTEM_PROMPTS = Object.freeze({
  selection:
    "You are a concise, accurate bilingual reading assistant translating a selected excerpt into {{to}}. Preserve nuances, idioms, and technical terms cleanly; output ONLY the translated text without explanations or markdown wrappers.",
  inputBox:
    "You are a native-level writing translator. Translate the user's draft input into natural, idiomatic {{to}} ready to send directly. Preserve tone, emojis, and line breaks; output ONLY the translated text.",
});

export const DEFAULT_CONFIG: OpenTranslateConfig = {
  enabled: true,
  uiLanguage: "auto",
  activeProvider: "google-free",
  sceneServices: {
    webpage: "inherit",
    mouseHover: "inherit",
    selection: "inherit",
    screenshotArea: "inherit",
    inputBox: "inherit",
  },
  targetLanguage: "zh-CN",
  sourceLanguage: "auto",
  translationMode: "dual", // "dual" | "translation"
  translationArea: "all", // "all" | "main"
  translationPosition: "after", // "after" | "before"
  translationSpacing: 8,
  theme: "default",

  // Typography & visual controls
  translationFont: "inherit",
  translationFontSize: "",
  translationColor: "",
  translationLineHeight: "",
  translationMask: false,
  enableEditTranslation: true,
  translateToPageEndImmediately: false,
  enableDeferredRender: false,
  immediateConcurrency: 4,
  lineBreakMaxTextCount: 0,
  enablePreLineTranslation: true,

  // Floating Ball & UI
  showFloatingBall: true,
  floatBallPosition: "right", // "right" | "left"
  floatBallTransparency: 30,
  floatBallTopPct: 68,
  floatBallBlockUrls: [],
  sidePanelHistoryLimit: 20,

  // Selection translation
  enableSelectionPopup: false,
  selectionMode: "icon", // legacy compat: "icon" | "direct" | "off"
  selectionTriggerMode: "icon-click", // "icon-hover" | "icon-click" | "direct" | "off"
  selectionDictionary: true,
  selectionAutoRead: false,
  selectionVoices: {},
  selectionSitePatterns: [],
  selectionBlockUrls: [],

  // Hover & Area OCR
  enableHoverTranslate: true,
  hoverModifierKey: "Alt",
  hoverDirectMode: false,
  enableScreenshotArea: true,
  screenshotHoldKey: "z",

  // Input box translation
  enableInputTranslation: true,
  enableTripleSpaceInput: true,
  inputMode: "both", // "prefix" | "trailing" | "both"
  inputTargetLanguage: "en",
  enableEnToZhInputTargetLang: true,
  inputStartingTriggerKey: "/",
  inputStartingKey: "//",
  inputTrailingTriggerTimes: 3,
  inputTranslationMode: "translation",
  inputShowTargetBar: true,
  inputConfirmLength: 200,
  inputBlockUrls: [],

  // Search enhancement
  enableSearchEnhancement: false,

  // Core translation pipeline
  enableRichInlineTags: true,
  enablePiiMasking: false,
  enableMtGlossaries: true,
  enableLightweightPageContext: true,
  llmPlaceholderStyle: "html", // "html" | "compact"
  enableCache: true,
  cacheMaxAgeDays: 30,
  batchSize: 4,
  maxCharsPerBatch: 2400,
  activeExpertId: "smart",
  customExperts: [],
  glossaries: [],
  builtinGlossaryEnabled: {},
  aiRefined: {
    enabled: false,
    enableArticleTerminology: true,
    showExtractionResults: true,
    showHighlights: true,
  },

  localShortcuts: { ...DEFAULT_LOCAL_SHORTCUTS },
  autoTranslateSameSite: true,
  tempTranslateDomainMinutes: 0,
  userBlockUrls: [],
  autoTranslateDomains: [],
  alwaysTranslateLangs: [],
  neverTranslateLangs: [],
  translationLanguagePairs: [],
  dualModeDomains: [],
  translationOnlyDomains: [],
  wholePageDomains: [],
  mainAreaDomains: [],
  translationModeUrlPattern: {},
  translationModeLanguagePattern: {},
  translationThemePatterns: {},
  customSiteRules: [],
  remoteRules: {
    enabled: false,
    url: "",
    refreshHours: 24,
  },
  glossary: [],
  debug: false,
  customGlobalCss: "",

  providers: {
    "google-free": {
      name: "Google 免费翻译",
      type: "google-free",
      limit: 20,
      minIntervalMs: 0,
      batchSize: 50,
      maxCharsPerBatch: 1800,
      supportsHtml: true,
      supportsVision: false,
      fallbackService: "bing-free",
      ignoreResRegexs: [],
    },
    "bing-free": {
      name: "微软必应免费翻译",
      type: "bing-free",
      limit: 16,
      minIntervalMs: 0,
      batchSize: 20,
      maxCharsPerBatch: 1800,
      supportsHtml: true,
      supportsVision: false,
      fallbackService: "google-free",
      ignoreResRegexs: [],
    },
    "chrome-ai": {
      name: "Chrome 内置端侧 AI",
      type: "chrome-ai",
      limit: 8,
      minIntervalMs: 0,
      batchSize: 8,
      maxCharsPerBatch: 2400,
      supportsHtml: false,
      supportsVision: false,
      fallbackService: "google-free",
      ignoreResRegexs: [],
    },
    "chatgpt-oauth": {
      name: "ChatGPT (Codex OAuth 免 Key 登录)",
      type: "chatgpt-oauth",
      model: "gpt-5.4-mini",
      reasoningEffort: "low",
      temperature: 0,
      limit: 3,
      minIntervalMs: 250,
      batchSize: 8,
      maxCharsPerBatch: 2400,
      supportsVision: false,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      batchPrompt: DEFAULT_BATCH_PROMPT,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    openai: makePresetProvider(OPENAI_PRESETS[0], { limit: 5, minIntervalMs: 150 }),
    deepseek: makePresetProvider(OPENAI_PRESETS[1], { limit: 8, minIntervalMs: 100 }),
    claude: {
      name: "Anthropic Claude",
      type: "claude",
      apiUrl: "https://api.anthropic.com/v1/messages",
      apiKey: "",
      model: "claude-3-5-haiku-latest",
      temperature: 0,
      maxTokens: 2048,
      timeoutMs: 30000,
      limit: 4,
      minIntervalMs: 200,
      supportsVision: true,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      batchPrompt: DEFAULT_BATCH_PROMPT,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    gemini: {
      name: "Google Gemini",
      type: "gemini",
      apiUrl: "https://generativelanguage.googleapis.com/v1beta/models",
      apiKey: "",
      model: "gemini-2.5-flash",
      temperature: 0,
      maxTokens: 2048,
      timeoutMs: 30000,
      limit: 5,
      minIntervalMs: 150,
      supportsVision: true,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      batchPrompt: DEFAULT_BATCH_PROMPT,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    "azure-openai": {
      name: "Azure OpenAI",
      type: "azure-openai",
      endpoint: "",
      deployment: "gpt-4o-mini",
      apiVersion: "2024-10-21",
      apiKey: "",
      temperature: 0,
      maxTokens: 2048,
      timeoutMs: 30000,
      limit: 5,
      minIntervalMs: 150,
      supportsVision: true,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      batchPrompt: DEFAULT_BATCH_PROMPT,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    openrouter: makePresetProvider(OPENAI_PRESETS[2]),
    siliconflow: makePresetProvider(OPENAI_PRESETS[3]),
    zhipu: makePresetProvider(OPENAI_PRESETS[4]),
    moonshot: makePresetProvider(OPENAI_PRESETS[5]),
    groq: makePresetProvider(OPENAI_PRESETS[6]),
    together: makePresetProvider(OPENAI_PRESETS[7]),
    mistral: makePresetProvider(OPENAI_PRESETS[8]),
    fireworks: makePresetProvider(OPENAI_PRESETS[9]),
    xai: makePresetProvider(OPENAI_PRESETS[10]),
    qwen: makePresetProvider(OPENAI_PRESETS[11]),
    ollama: makePresetProvider(OPENAI_PRESETS[12], { limit: 3, minIntervalMs: 50 }),
    lmstudio: makePresetProvider(OPENAI_PRESETS[13], { limit: 3, minIntervalMs: 50 }),
    custom: {
      name: "自定义 OpenAI 兼容接口",
      type: "openai-compatible",
      apiUrl: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: "",
      model: "google/gemini-2.0-flash-001",
      temperature: 0,
      maxTokens: 2048,
      timeoutMs: 30000,
      limit: 5,
      minIntervalMs: 150,
      stream: true,
      supportsVision: true,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      batchPrompt: DEFAULT_BATCH_PROMPT,
      fallbackService: "",
      ignoreResRegexs: [],
    },

    // Cloud & Self-hosted Machine Translation Suite
    deepl: {
      name: "DeepL API",
      type: "deepl",
      apiUrl: "https://api-free.deepl.com/v2/translate",
      apiKey: "",
      limit: 8,
      minIntervalMs: 50,
      batchSize: 30,
      maxCharsPerBatch: 4500,
      supportsHtml: true,
      supportsVision: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    deeplx: {
      name: "DeepLX (自托管)",
      type: "deeplx",
      apiUrl: "http://127.0.0.1:1188/translate",
      apiKey: "",
      limit: 10,
      minIntervalMs: 50,
      batchSize: 10,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      supportsVision: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    "azure-translator": {
      name: "Azure 微软认知翻译",
      type: "azure-translator",
      apiKey: "",
      region: "global",
      apiUrl: "https://api.cognitive.microsofttranslator.com/translate",
      limit: 12,
      minIntervalMs: 50,
      batchSize: 25,
      maxCharsPerBatch: 3000,
      supportsHtml: true,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    volcengine: {
      name: "火山翻译 (字节跳动)",
      type: "volcengine",
      accessKeyId: "",
      secretKey: "",
      limit: 10,
      minIntervalMs: 100,
      batchSize: 16,
      maxCharsPerBatch: 2000,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    tencent: {
      name: "腾讯机器翻译 (TMT)",
      type: "tencent",
      secretId: "",
      secretKey: "",
      region: "ap-beijing",
      projectId: 0,
      limit: 5,
      minIntervalMs: 220,
      batchSize: 10,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    baidu: {
      name: "百度翻译 API",
      type: "baidu",
      appId: "",
      secretKey: "",
      limit: 10,
      minIntervalMs: 120,
      batchSize: 10,
      maxCharsPerBatch: 2000,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    youdao: {
      name: "有道智云翻译",
      type: "youdao",
      appKey: "",
      secretKey: "",
      limit: 8,
      minIntervalMs: 150,
      batchSize: 10,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    caiyun: {
      name: "彩云小译",
      type: "caiyun",
      token: "",
      limit: 10,
      minIntervalMs: 100,
      batchSize: 15,
      maxCharsPerBatch: 2000,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    aliyun: {
      name: "阿里机器翻译",
      type: "aliyun",
      accessKeyId: "",
      accessKeySecret: "",
      limit: 10,
      minIntervalMs: 100,
      batchSize: 10,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    papago: {
      name: "Naver Papago",
      type: "papago",
      clientId: "",
      clientSecret: "",
      limit: 8,
      minIntervalMs: 150,
      batchSize: 1,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    "yandex-free": {
      name: "Yandex 免费翻译",
      type: "yandex-free",
      limit: 10,
      minIntervalMs: 100,
      batchSize: 15,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "google-free",
      ignoreResRegexs: [],
    },
    transmart: {
      name: "腾讯交互翻译 (TranSmart)",
      type: "transmart",
      token: "",
      limit: 8,
      minIntervalMs: 120,
      batchSize: 15,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    niutrans: {
      name: "小牛翻译 (NiuTrans)",
      type: "niutrans",
      apiKey: "",
      limit: 10,
      minIntervalMs: 100,
      batchSize: 10,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    openl: {
      name: "OpenL 翻译",
      type: "openl",
      apiKey: "",
      limit: 8,
      minIntervalMs: 120,
      batchSize: 1,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    "custom-http": {
      name: "自定义 HTTP JSON 接口",
      type: "custom-http",
      url: "",
      method: "POST",
      headersJson: "{}",
      requestBodyTemplate: '{"text":"{{text}}","from":"{{from}}","to":"{{to}}"}',
      responseJsonPath: "$.translation",
      timeoutMs: 25000,
      limit: 6,
      minIntervalMs: 100,
      batchSize: 1,
      maxCharsPerBatch: 1800,
      supportsHtml: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
    mock: {
      name: "Mock 测试引擎 (本地)",
      type: "mock",
      limit: 32,
      minIntervalMs: 0,
      batchSize: 20,
      maxCharsPerBatch: 4000,
      supportsHtml: true,
      supportsVision: false,
      fallbackService: "",
      ignoreResRegexs: [],
    },
  },
};

export const SITE_RULES = CURATED_HAND_TUNED_RULES;

export function resolveSceneProviderId(config: Partial<OpenTranslateConfig> | null | undefined, scene: SceneName | string = "webpage"): string {
  const assigned = config?.sceneServices?.[scene as SceneName];
  if (
    typeof assigned === "string" &&
    assigned &&
    assigned !== "inherit" &&
    config?.providers &&
    Object.prototype.hasOwnProperty.call(config.providers, assigned) &&
    config.providers[assigned]
  ) {
    return assigned;
  }
  return config?.activeProvider || "google-free";
}

function stripUnsafeValue(val: unknown): unknown {
  if (Array.isArray(val)) {
    return val.map((item) => stripUnsafeValue(item));
  }
  if (val && typeof val === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (v === undefined) continue;
      clean[k] = stripUnsafeValue(v);
    }
    return clean;
  }
  return val;
}

function stripUnsafeKeys(obj: unknown): Record<string, unknown> {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  return stripUnsafeValue(obj) as Record<string, unknown>;
}

export function mergeConfig(stored?: Record<string, unknown> | Partial<OpenTranslateConfig> | null): OpenTranslateConfig {
  const base = structuredClone(DEFAULT_CONFIG) as OpenTranslateConfig;
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return base;
  const safeStored = stripUnsafeKeys(stored);
  const merged: OpenTranslateConfig = { ...base };
  for (const [k, v] of Object.entries(safeStored)) {
    if (v === undefined) continue;
    const baseVal = base[k];
    if (Array.isArray(baseVal)) {
      if (!Array.isArray(v)) continue;
    } else if (baseVal !== undefined && baseVal !== null) {
      if (v === null) continue;
      if (typeof baseVal === "boolean" && typeof v !== "boolean") continue;
      if (typeof baseVal === "number" && (typeof v !== "number" || !Number.isFinite(v))) continue;
      if (typeof baseVal === "string" && typeof v !== "string") continue;
    }
    merged[k] = v;
  }
  if (merged.translationMode !== "dual" && merged.translationMode !== "translation") {
    merged.translationMode = base.translationMode;
  }
  if (merged.translationArea !== "all" && merged.translationArea !== "main") {
    merged.translationArea = base.translationArea;
  }

  // Migrate legacy sidebar input toggle (which wrote enableTripleSpaceInput=false before enableInputTranslation existed)
  if (safeStored.enableInputTranslation === undefined && safeStored.enableTripleSpaceInput === false) {
    merged.enableInputTranslation = false;
  }

  // Sync legacy selectionMode <-> selectionTriggerMode cleanly
  const storedSelMode = typeof safeStored.selectionMode === "string" ? safeStored.selectionMode : "";
  const storedSelTrigger = typeof safeStored.selectionTriggerMode === "string" ? safeStored.selectionTriggerMode : "";
  if (storedSelMode && !storedSelTrigger) {
    merged.selectionTriggerMode = storedSelMode === "icon" ? "icon-click" : storedSelMode;
  } else if (storedSelTrigger) {
    merged.selectionMode =
      storedSelTrigger === "icon-hover" || storedSelTrigger === "icon-click"
        ? "icon"
        : storedSelTrigger;
  }

  const cleanStringRecord = (raw: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(stripUnsafeKeys(raw))) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  };

  merged.localShortcuts = { ...DEFAULT_LOCAL_SHORTCUTS, ...cleanStringRecord(safeStored.localShortcuts) };
  merged.sceneServices = { ...base.sceneServices, ...cleanStringRecord(safeStored.sceneServices) } as OpenTranslateConfig["sceneServices"];
  merged.aiRefined = { ...base.aiRefined, ...stripUnsafeKeys(safeStored.aiRefined) } as OpenTranslateConfig["aiRefined"];
  merged.builtinGlossaryEnabled = { ...stripUnsafeKeys(safeStored.builtinGlossaryEnabled) } as Record<string, boolean>;
  merged.remoteRules = { ...base.remoteRules, ...stripUnsafeKeys(safeStored.remoteRules) } as OpenTranslateConfig["remoteRules"];
  merged.selectionVoices = cleanStringRecord(safeStored.selectionVoices);
  merged.translationModeUrlPattern = cleanStringRecord(safeStored.translationModeUrlPattern);
  merged.translationModeLanguagePattern = cleanStringRecord(safeStored.translationModeLanguagePattern);
  merged.translationThemePatterns = cleanStringRecord(safeStored.translationThemePatterns);

  const storedProviders = stripUnsafeKeys(safeStored.providers);
  merged.providers = {};
  for (const [id, def] of Object.entries(base.providers)) {
    const cleanProv = stripUnsafeKeys(storedProviders[id]);
    const nextProv: ProviderConfig = { ...def };
    for (const [pk, pv] of Object.entries(cleanProv)) {
      if (pv === undefined || pv === null) continue;
      if (pk === "type" && (typeof pv !== "string" || !pv.trim())) continue;
      if (Array.isArray(def[pk]) && !Array.isArray(pv)) continue;
      nextProv[pk] = pv;
    }
    merged.providers[id] = nextProv;
  }
  for (const [id, customVal] of Object.entries(storedProviders)) {
    if (!merged.providers[id] && customVal && typeof customVal === "object" && !Array.isArray(customVal)) {
      merged.providers[id] = stripUnsafeKeys(customVal) as ProviderConfig;
    }
  }
  if (typeof merged.activeProvider !== "string" || !Object.prototype.hasOwnProperty.call(merged.providers, merged.activeProvider)) {
    merged.activeProvider = "google-free";
  }
  return merged;
}
