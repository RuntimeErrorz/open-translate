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
  projectId?: number;
  [key: string]: unknown;
}

export interface LocalShortcutsConfig {
  toggleTranslatePage: string;
  toggleTranslationMode: string;
  toggleTranslationArea: string;
  toggleTranslationMask: string;
  toggleImmediateEnd: string;
  toggleHoverDirect: string;
  screenshotAreaTranslate: string;
  translateInputBox: string;
  searchBilingual: string;
  toggleSidePanel: string;
  [key: string]: string;
}

export type LanguagePairConfig =
  | string
  | {
      from?: string;
      to?: string;
      source?: string;
      target?: string;
    };

export type SelectionTriggerMode = "icon-hover" | "icon-click" | "direct" | "off";
export type InputTriggerMode = "prefix" | "trailing" | "both";
export type FloatBallPosition = "right" | "left";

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

  // Typography & visual controls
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

  // Floating Ball & UI
  showFloatingBall: boolean;
  floatBallPosition: FloatBallPosition | string;
  floatBallTransparency: number;
  floatBallTopPct?: number;
  floatBallBlockUrls: string[];
  sidePanelHistoryLimit: number;

  // Selection translation
  enableSelectionPopup: boolean;
  selectionMode: string;
  selectionTriggerMode: SelectionTriggerMode | string;
  selectionDictionary: boolean;
  selectionAutoRead: boolean;
  selectionVoices: Record<string, string>;
  selectionSitePatterns: string[];
  selectionBlockUrls: string[];

  // Hover & Area OCR
  enableHoverTranslate: boolean;
  hoverModifierKey: string;
  hoverDirectMode: boolean;
  enableScreenshotArea: boolean;
  screenshotHoldKey: string;

  // Input box translation
  enableInputTranslation: boolean;
  enableTripleSpaceInput: boolean;
  inputMode: InputTriggerMode | string;
  inputTargetLanguage: string;
  enableEnToZhInputTargetLang: boolean;
  inputStartingTriggerKey: string;
  inputStartingKey: string;
  inputTrailingTriggerTimes: number;
  inputTranslationMode: string;
  inputShowTargetBar: boolean;
  inputConfirmLength: number;
  inputBlockUrls: string[];

  // Search enhancement
  enableSearchEnhancement: boolean;

  // Core translation pipeline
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

  // Site / language policies & shortcuts
  localShortcuts: LocalShortcutsConfig;
  autoTranslateSameSite: boolean;
  tempTranslateDomainMinutes: number;
  userBlockUrls: string[];
  autoTranslateDomains: string[];
  alwaysTranslateLangs: string[];
  neverTranslateLangs: string[];
  translationLanguagePairs: readonly LanguagePairConfig[];
  dualModeDomains: string[];
  translationOnlyDomains: string[];
  wholePageDomains: string[];
  mainAreaDomains: string[];
  translationModeUrlPattern: Record<string, string>;
  translationModeLanguagePattern: Record<string, string>;
  translationThemePatterns: Record<string, string>;
  customSiteRules: SiteRule[];
  remoteRules: {
    enabled: boolean;
    url: string;
    refreshHours: number;
  };
  debug: boolean;
  customGlobalCss: string;
  providers: Record<string, ProviderConfig>;
  [key: string]: unknown;
}

export type SiteRuleLayer = "general" | "builtin" | "remote" | "custom";

export interface SiteRuleMatchTrace {
  id: string;
  layer: SiteRuleLayer;
  specificity: number;
  matchedBy: string;
  fields: string[];
}

export interface SiteRuleFieldContribution {
  ruleId: string;
  layer: SiteRuleLayer;
  op: "set" | "add" | "remove" | "merge";
  detail?: string;
}

export interface SiteRuleTrace {
  matchedRules: SiteRuleMatchTrace[];
  fieldContributions: Record<string, SiteRuleFieldContribution[]>;
  selectorOwners: Record<string, Record<string, { ruleId: string; layer: SiteRuleLayer }>>;
}

export interface MergedSiteRuleResult {
  rule: SiteRule;
  trace: SiteRuleTrace;
}

export interface EditOverrideEntry {
  value: string;
  at: number;
}

export interface GuardRegisterResult {
  ok: boolean;
  blocked: boolean;
  instanceId: string;
  tabId: number | null;
  frameId: number | null;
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

export interface RpcMethodMap {
  getConfig: { req?: Record<string, never>; res: OpenTranslateConfig };
  saveConfig: { req: Partial<OpenTranslateConfig>; res: OpenTranslateConfig };
  resetConfig: { req?: Record<string, never>; res: OpenTranslateConfig };
  getFrameBootstrap: {
    req: { pageUrl?: string; includeGeneratedRules?: boolean };
    res: {
      config: OpenTranslateConfig;
      remoteRules: SiteRule[];
      generatedRules: SiteRule[];
      tabFrameState: Record<string, unknown> | null;
      pendingContinuation: Record<string, unknown> | null;
      tempDomainActive: boolean;
    };
  };
  getGeneratedRulesForUrl: { req: { pageUrl?: string }; res: SiteRule[] };
  getBuiltinRulesSummary: { req?: Record<string, never>; res: Record<string, unknown> };
  translateBatch: { req: TranslateBatchPayload; res: TranslateBatchResult };
  cancelTranslation: { req?: { requestId?: string }; res: boolean };
  translateImage: { req: Record<string, unknown>; res: Record<string, unknown> };
  captureVisibleTab: { req?: Record<string, never>; res: string };
  analyzeArticleContext: { req: Record<string, unknown>; res: ArticleContext | null };
  lookupDictionary: { req: { word: string; to?: string; skipCache?: boolean }; res: Record<string, unknown> };
  testService: { req: { providerId?: string }; res: { ok: boolean; latencyMs: number; sample?: string; error?: string } };
  getCacheStats: { req?: Record<string, never>; res: { databases: number; entries: number } };
  clearCache: { req?: Record<string, never>; res: { clearedCount: number } };
  getPermitSnapshot: { req?: Record<string, never>; res: unknown[] };
  validateRules: { req: { rules: unknown }; res: ValidationResult };
  upsertCustomSiteRule: {
    req: { field: string; selector: string; remove?: boolean; pageUrl?: string };
    res: OpenTranslateConfig;
  };
  importCustomSiteRuleForSite: {
    req: { rule: SiteRule | string; pageUrl?: string };
    res: { ok: boolean; rule: SiteRule; config: OpenTranslateConfig };
  };
  getRemoteRules: { req?: Record<string, never>; res: SiteRule[] };
  refreshRemoteRules: { req?: Record<string, never>; res: { rules?: SiteRule[]; error?: string } };
  chatgptOauthStatus: { req?: Record<string, never>; res: Record<string, unknown> };
  chatgptOauthStart: { req?: Record<string, never>; res: Record<string, unknown> };
  chatgptOauthCancel: { req?: Record<string, never>; res: Record<string, unknown> };
  chatgptOauthLogout: { req?: Record<string, never>; res: Record<string, unknown> };
  chatgptOauthImportCodex: { req: { json: string }; res: Record<string, unknown> };
  chatgptOauthModels: { req?: { force?: boolean }; res: string[] };
  exportConfig: { req: { includeTerms?: boolean; includeSecrets?: boolean; password?: string }; res: unknown };
  importEncryptedConfig: { req: { config: unknown; password?: string; preserveLocalSecrets?: boolean }; res: OpenTranslateConfig };
  openSidePanel: { req?: Record<string, never>; res: boolean };
  openOptions: { req?: Record<string, never>; res: boolean };
  setBadge: { req: { text?: string; color?: string }; res: boolean };
  syncTopFrameState: { req: Record<string, unknown>; res: boolean };
  queryTabFrameState: { req?: Record<string, never>; res: Record<string, unknown> | null };
  broadcastToTabFrames: { req: { action: string; payload?: Record<string, unknown> }; res: boolean };
  registerGuardInstance: { req: { instanceId: string; pageUrl?: string }; res: GuardRegisterResult };
  getEditOverrides: { req?: Record<string, never>; res: Record<string, EditOverrideEntry> };
  setEditOverride: { req: { key: string; value?: string | null }; res: boolean };
  clearEditOverrides: { req?: Record<string, never>; res: boolean };
}

export interface TabActionMap {
  getPageStatus: { req?: Record<string, never>; res: Record<string, unknown> };
  getPageTextSnapshot: { req?: { maxChars?: number }; res: { url: string; title: string; text: string } };
  toggleTranslatePage: { req?: Record<string, never>; res: { active: boolean } };
  toggleTranslationMode: { req?: Record<string, never>; res: { mode: TranslationMode } };
  toggleTranslationMask: { req?: Record<string, never>; res: { mask: boolean } };
  setTranslationArea: { req: { area: TranslationArea }; res: { area: TranslationArea } };
  immediateTranslateToEnd: { req?: Record<string, unknown>; res: boolean };
  translateInputBox: { req?: Record<string, never>; res: boolean };
  startScreenshotArea: { req?: Record<string, never>; res: boolean };
  startRulePicker: { req?: Record<string, never>; res: boolean };
  translateSelection: { req: { text: string }; res: boolean };
  syncFrameState: { req: Record<string, unknown>; res: boolean };
  configUpdated: { req: { config: OpenTranslateConfig }; res: boolean };
  editOverridesUpdated: { req: { cleared?: boolean; key?: string; value?: string | null; at?: number }; res: boolean };
  retireGuardInstance: { req: { activeInstanceId: string }; res: boolean };
}
