/**
 * Authoritative Shared TypeScript Domain Types for Open Translate.
 * Zero runtime output (`erasableSyntaxOnly` compatible).
 */

export type TranslationMode = "dual" | "translation";
export type TranslationArea = "all" | "main";
export type TranslationPosition = "after" | "before";
export type SceneName = "webpage" | "mouseHover" | "selection" | "screenshotArea" | "inputBox";
export type PlaceholderStyle = "html" | "compact";
export type UiLocale = "zh-CN" | "zh-TW" | "en" | "ja";

export interface GlossaryEntry {
  source: string;
  target: string;
}

export interface NamedGlossary {
  id: string;
  name: string;
  enabled?: boolean;
  matches?: string[];
  entries: GlossaryEntry[];
}

export interface AiExpert {
  id: string;
  name: string;
  description?: string;
  matches?: string[];
  systemPrompt: string;
}

export interface ArticleContext {
  theme?: string;
  styleGuide?: string;
  terms?: Record<string, string>;
}

export interface LightweightPageContext {
  title: string;
  summary: string;
}

export interface SearchEnhancementRule {
  engine: string;
  paths?: string[];
  queryParam: string;
  mountSelector?: string;
  setParams?: Record<string, string>;
  deleteParams?: string[];
}

export interface SiteRule {
  id?: string;
  name?: string;
  description?: string;
  matches?: string[];
  excludeMatches?: string[];
  selectorMatches?: string[];
  selectors?: string[];
  additionalSelectors?: string[];
  removeSelectors?: string[];
  containerSelectors?: string[];
  mainFrameSelector?: string;
  additionalMainFrameSelector?: string[];
  excludeSelectors?: string[];
  additionalExcludeSelectors?: string[];
  removeExcludeSelectors?: string[];
  coreExcludeSelectors?: string[];
  excludeSelectorsRegexes?: string[] | Record<string, string | string[]>;
  additionalExcludeSelectorsRegexes?: string[] | Record<string, string | string[]>;
  stayOriginalSelectors?: string[];
  additionalStayOriginalSelectors?: string[];
  removeStayOriginalSelectors?: string[];
  atomicBlockSelectors?: string[];
  additionalAtomicBlockSelectors?: string[];
  removeAtomicBlockSelectors?: string[];
  extraInlineSelectors?: string[];
  additionalExtraInlineSelectors?: string[];
  extraBlockSelectors?: string[];
  additionalExtraBlockSelectors?: string[];
  removeExtraBlockSelectors?: string[];
  ignoreRichSelectors?: string[];
  additionalIgnoreRichSelectors?: string[];
  likePreSelectors?: string[];
  additionalLikePreSelectors?: string[];
  mutationExcludeSelectors?: string[];
  additionalMutationExcludeSelectors?: string[];
  mutationExcludeContainsSelectors?: string[];
  mutationObserverLimitTargetSelectors?: string[];
  mouseHoverExcludeSelectors?: string[];
  additionalMouseHoverExcludeSelectors?: string[];
  injectedCss?: string[];
  additionalInjectedCss?: string[];
  removeInjectedCss?: string[];
  immediatelyInjectedCss?: string[];
  globalStyles?: Record<string, string>;
  additionalGlobalStyles?: Record<string, string>;
  globalAttributes?: Record<string, Record<string, string | null>>;
  initialGlobalAttributes?: Record<string, Record<string, string | null>>;
  additionalInitialGlobalAttributes?: Record<string, Record<string, string | null>>;
  excludeTags?: string[];
  removeExcludeTags?: string[];
  stayOriginalTags?: string[];
  removeStayOriginalTags?: string[];
  excludeRegexps?: string[];
  noTranslateRegexp?: string[];
  waitForSelectors?: string[];
  waitForSelectorsTimeout?: number;
  skipIgnoreSelectors?: string[];
  glossaries?: Array<GlossaryEntry | string>;
  additionalGlossaries?: Array<GlossaryEntry | string>;
  mixedMode?: {
    enable?: boolean;
    translationOnlySelectors?: string[];
  };
  searchEnhancement?: SearchEnhancementRule;
  service?: string;
  theme?: string;
  translationMode?: TranslationMode;
  translationArea?: TranslationArea;
  autoTranslate?: boolean;
  enableAutoTranslateByReferrer?: boolean;
  enableRichTranslate?: boolean;
  allowNotranslate?: boolean;
  isTranslateTitle?: boolean;
  isTransformPreTagNewLine?: boolean;
  advanceTransformPreTagNewLine?: boolean;
  forceFormatPre?: boolean;
  observeUrlChange?: boolean;
  urlChangeDelay?: number;
  domCheckTimeout?: number;
  mutationChangeDelay?: number;
  paragraphStableWindow?: boolean;
  paragraphStableWindowMs?: number;
  enableDeferredRender?: boolean;
  enableBatchPatternDetection?: boolean;
  detectParagraphLanguage?: boolean;
  sameLangCheck?: boolean;
  paragraphMinTextCount?: number;
  paragraphMinWordCount?: number;
  blockMinTextCount?: number;
  lineBreakMaxTextCount?: number;
  mainFrameMinTextCount?: number;
  wrapperPrefix?: string;
  wrapperSuffix?: string;
  [key: string]: unknown;
}

export interface ProviderConfig {
  name?: string;
  type: string;
  apiUrl?: string;
  url?: string;
  endpoint?: string;
  deployment?: string;
  apiVersion?: string;
  apiKey?: string;
  secretKey?: string;
  accessKeyId?: string;
  accessKeySecret?: string;
  secretId?: string;
  appId?: string;
  appKey?: string;
  clientId?: string;
  clientSecret?: string;
  token?: string;
  region?: string;
  model?: string;
  reasoningEffort?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  limit?: number;
  minIntervalMs?: number;
  batchSize?: number;
  maxCharsPerBatch?: number;
  stream?: boolean;
  supportsHtml?: boolean;
  supportsVision?: boolean;
  systemPrompt?: string;
  batchPrompt?: string;
  placeholderStyle?: PlaceholderStyle;
  fallbackService?: string;
  ignoreResRegexs?: string[];
  disableDefaultRefusals?: boolean;
  method?: string;
  headersJson?: string;
  requestBodyTemplate?: string;
  responseJsonPath?: string;
  [key: string]: unknown;
}

export interface OpenTranslateConfig {
  enabled: boolean;
  uiLanguage: string;
  activeProvider: string;
  sceneServices: Record<SceneName, string>;
  targetLanguage: string;
  sourceLanguage: string;
  translationMode: TranslationMode;
  translationArea: TranslationArea;
  translationPosition: TranslationPosition;
  translationSpacing: number;
  theme: string;
  translationFont: string;
  translationFontSize: string;
  translationColor: string;
  translationLineHeight: string;
  translationMask: boolean;
  enableEditTranslation: boolean;
  translateToPageEndImmediately: boolean;
  enableDeferredRender: boolean;
  immediateConcurrency: number;
  lineBreakMaxTextCount: number;
  enablePreLineTranslation: boolean;
  enableRichInlineTags: boolean;
  enablePiiMasking: boolean;
  enableMtGlossaries: boolean;
  enableLightweightPageContext: boolean;
  llmPlaceholderStyle: PlaceholderStyle;
  enableCache: boolean;
  cacheMaxAgeDays: number;
  batchSize: number;
  maxCharsPerBatch: number;
  activeExpertId: string;
  customExperts: AiExpert[];
  glossaries: NamedGlossary[];
  builtinGlossaryEnabled: Record<string, boolean>;
  glossary: GlossaryEntry[];
  aiRefined: {
    enabled: boolean;
    enableArticleTerminology: boolean;
    showExtractionResults: boolean;
    showHighlights: boolean;
  };
  customSiteRules: SiteRule[];
  remoteRules: {
    enabled: boolean;
    url: string;
    refreshHours: number;
  };
  providers: Record<string, ProviderConfig>;
  [key: string]: unknown;
}

export interface PiiToken {
  placeholder: string;
  original: string;
  type: string;
}

export interface PiiMaskResult {
  maskedText: string;
  tokens: PiiToken[];
}

export interface MtGlossaryToken {
  id: number;
  placeholder: string;
  target: string;
}

export interface TranslateBatchPayload {
  texts: string[];
  scene?: SceneName;
  providerId?: string;
  from?: string;
  to?: string;
  pageUrl?: string;
  articleContext?: ArticleContext | null;
  pageContext?: LightweightPageContext | null;
  siteRuleGlossaries?: Array<GlossaryEntry | string>;
  skipCache?: boolean;
  priority?: "high" | "normal";
  requestId?: string;
  [key: string]: unknown;
}

export interface TranslateBatchResult {
  translations: string[];
  cacheHits?: number;
  providerId?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}
