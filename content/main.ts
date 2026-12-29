/**
 * Content Script Main Engine (dynamically imported by guard.js after visibility check).
 * Orchestrates webpage translation & interactive tools across frames:
 * - PageTranslator (24 themes, typography, blur mask, edit override, AI Refined, remote rules, immediate-to-end)
 * - UiOverlay (left/right docked Floating Ball with Mode/Area/Mask/Full-Page/OCR/SidePanel/Hide)
 * - SelectionTranslator (icon-hover / icon-click / direct / dictionary + TTS)
 * - ScreenshotAreaTranslator (hold-key or Alt+X box OCR & translate)
 * - InputBoxTranslator (// prefix, target bar, trailing triggers, long-text confirm)
 * - SearchEnhancement (Google / Bing / DuckDuckGo bilingual query expansion)
 * - Cross-frame broadcast synchronization & always/never language policy auto-translate
 */

import {
  CONFIG_STORAGE_KEY,
  DEFAULT_LOCAL_SHORTCUTS,
  mergeConfig,
  resolveMergedSiteRule,
} from "../shared/constants.ts";
import { rpc as rpcCall } from "../shared/rpc.ts";
import { setUiLocaleOverride } from "../shared/i18n.ts";
import { detectPageLanguage, isSameLang } from "../shared/lang.ts";
import type { LanguagePairSpec } from "../shared/lang.ts";
import { matchUrlPattern } from "../shared/site-rules-core.ts";
import type {
  ArticleContext,
  OpenTranslateConfig,
  SiteRule,
  TranslationArea,
  TranslationMode,
} from "../shared/types.ts";
import { PageTranslator } from "./translator.ts";
import { resolveHoverTranslatableElement } from "./dom-walker.ts";
import { UiOverlay } from "./ui-overlay.ts";
import { SelectionTranslator } from "./selection-translator.ts";
import { ScreenshotAreaTranslator } from "./screenshot-area.ts";
import { InputBoxTranslator } from "./input-translator.ts";
import { SearchEnhancement } from "./search-enhancement.ts";
import type { RulePicker } from "./rule-picker.ts";
import { getDeepActiveElement, isEditableElement, isExtensionEnabledOnPage } from "./ui-utils.ts";

interface FrameStateSnapshot {
  active?: boolean;
  url?: string;
  mode?: TranslationMode;
  area?: TranslationArea;
  mask?: boolean;
  articleContext?: ArticleContext | null;
}

interface FrameBootstrapResponse {
  config?: Partial<OpenTranslateConfig>;
  remoteRules?: SiteRule[];
  generatedRules?: SiteRule[];
  continueTranslation?: FrameStateSnapshot | null;
}

interface RuntimeTabMessage {
  namespace?: string;
  action?: string;
  area?: string;
  maxChars?: number;
  text?: string;
  active?: boolean;
  mode?: TranslationMode;
  mask?: boolean;
  articleContext?: ArticleContext | null;
  _fromFrameBroadcast?: boolean;
  _senderFrameToken?: string;
}

interface PageTranslatorInstance {
  active: boolean;
  config: OpenTranslateConfig | null;
  siteRule: SiteRule | null;
  articleContext: ArticleContext | null;
  urlUnsub: (() => void) | null;
  setRemoteRules(rules: SiteRule[]): void;
  setGeneratedRules(rules: SiteRule[]): void;
  installUrlListener(): void;
  start(config: OpenTranslateConfig, opts?: { articleContext?: ArticleContext | null }): Promise<void>;
  toggle(config: OpenTranslateConfig): Promise<boolean>;
  restore(): void;
  setMode(mode: TranslationMode): void;
  setArea(area: TranslationArea): void;
  setMask(mask: boolean): void;
  translateToPageEndNow(config: OpenTranslateConfig): Promise<void>;
  translateSingleElement(el: Element, config: OpenTranslateConfig, scene?: string): Promise<void> | void;
  applyDocumentState(config: OpenTranslateConfig): void;
  _effectiveMode(config: OpenTranslateConfig | null, siteRule?: SiteRule | null): TranslationMode;
  _effectiveArea(config: OpenTranslateConfig | null, siteRule?: SiteRule | null): TranslationArea;
  getStats(): Record<string, unknown>;
  getPageTextSnapshot(maxChars?: number): string;
}

export function matchesShortcut(ev: KeyboardEvent, combo: unknown): boolean {
  if (!combo || typeof combo !== "string") return false;
  const parts = combo
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return false;

  const needAlt = parts.includes("alt") || parts.includes("option");
  const needCtrl = parts.includes("ctrl") || parts.includes("control");
  const needShift = parts.includes("shift");
  const needMeta = parts.includes("meta") || parts.includes("cmd") || parts.includes("command");
  const keyPart = parts.find(
    (p) => !["alt", "option", "ctrl", "control", "shift", "meta", "cmd", "command"].includes(p),
  );
  if (!keyPart) return false;

  if (ev.altKey !== needAlt || ev.ctrlKey !== needCtrl || ev.shiftKey !== needShift || ev.metaKey !== needMeta) {
    return false;
  }

  const code = String(ev.code || "").toLowerCase();
  const key = String(ev.key || "").toLowerCase();
  if (keyPart === "space") {
    return code === "space" || key === " ";
  }
  if (keyPart === "plus") {
    return key === "+" || code === "numpadadd";
  }
  if (keyPart.length === 1 && /^[a-z]$/.test(keyPart)) {
    return code === `key${keyPart}` || key === keyPart;
  }
  if (keyPart.length === 1 && /^[0-9]$/.test(keyPart)) {
    return code === `digit${keyPart}` || key === keyPart;
  }
  return key === keyPart || code === keyPart;
}

export function shouldAutoTranslatePage(
  href: string,
  config: Partial<OpenTranslateConfig> | null | undefined,
  doc: Document = globalThis.document,
  remoteRules: SiteRule[] = [],
  generatedRules: SiteRule[] = [],
): boolean {
  if (!config || config.enabled === false) return false;
  const blockUrls = Array.isArray(config.userBlockUrls) ? (config.userBlockUrls as string[]) : undefined;
  if (matchUrlPattern(href, blockUrls)) return false;

  const rule = resolveMergedSiteRule(href, {
    generatedRules,
    customRules: config.customSiteRules || [],
    remoteRules,
    doc,
  });

  // Explicit URL whitelist or site rule `autoTranslate` ALWAYS bypasses document `<html lang>` heuristic,
  // because multilingual SPAs like x.com / youtube.com / reddit.com often set `<html lang="zh">` from UI chrome.
  const autoDomains = Array.isArray(config.autoTranslateDomains) ? (config.autoTranslateDomains as string[]) : undefined;
  if (matchUrlPattern(href, autoDomains) || rule?.autoTranslate === true) {
    return true;
  }

  const pageLang = detectPageLanguage(doc);
  if (Array.isArray(config.neverTranslateLangs) && config.neverTranslateLangs.includes(pageLang)) {
    return false;
  }
  const pairs = Array.isArray(config.translationLanguagePairs)
    ? (config.translationLanguagePairs as LanguagePairSpec[])
    : [];
  if (pageLang !== "auto" && isSameLang(pageLang, config.targetLanguage || "zh-CN", pairs)) {
    return false;
  }
  return (
    Array.isArray(config.alwaysTranslateLangs) &&
    pageLang !== "auto" &&
    config.alwaysTranslateLangs.includes(pageLang)
  );
}

let initialized = false;

export async function runContentMain(): Promise<() => void> {
  if (initialized) return () => {};
  initialized = true;
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  const scheduleSafe = (fn: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (!signal.aborted) fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  };

  try {
  // Remove any stale Shadow DOM UI hosts left over from a previous extension reload
  for (const staleId of [
    "bilingual-flow-shadow-host",
    "bf-selection-shadow-host",
    "bf-input-bar-host",
    "bf-translate-area-root",
    "bf-rule-picker-host",
  ]) {
    document.getElementById(staleId)?.remove();
  }

  let navigationType = "navigate";
  try {
    const navEntry = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
    if (navEntry?.type) navigationType = navEntry.type;
  } catch {}
  const bootstrap = await rpcCall<FrameBootstrapResponse | null>("getFrameBootstrap", {
    pageUrl: location.href,
    referrer: document.referrer || "",
    navigationType,
    isTopFrame: window === window.top,
  }).catch(() => null);
  let config: OpenTranslateConfig = bootstrap?.config
    ? mergeConfig(bootstrap.config)
    : await rpcCall<Partial<OpenTranslateConfig>>("getConfig")
        .then((c) => mergeConfig(c))
        .catch(() => mergeConfig(null));
  setUiLocaleOverride(config.uiLanguage);
  let remoteRules: SiteRule[] = Array.isArray(bootstrap?.remoteRules)
    ? bootstrap.remoteRules
    : await rpcCall<SiteRule[]>("getRemoteRules").catch(() => []);
  let generatedRules: SiteRule[] = Array.isArray(bootstrap?.generatedRules) ? bootstrap.generatedRules : [];
  let pendingContinuation: FrameStateSnapshot | null =
    window === window.top && bootstrap?.continueTranslation?.active === true ? bootstrap.continueTranslation : null;
  const getConfig = (): OpenTranslateConfig => config;
  let directHoverActive = Boolean(config.hoverDirectMode);

  const screenshotTool = new ScreenshotAreaTranslator(rpcCall, getConfig);
  const selectionTool = new SelectionTranslator(rpcCall, getConfig);
  const searchTool = new SearchEnhancement(rpcCall, getConfig, () => ({ remoteRules, generatedRules }));
  let rulePicker: RulePicker | null = null;
  let rulePickerLoadPromise: Promise<RulePicker | null> | null = null;
  let urlRuleGen = 0;

  const syncUi = (tr: PageTranslatorInstance): void => {
    ui.setState({
      active: tr.active,
      mode: tr._effectiveMode(config, tr.siteRule),
      area: tr._effectiveArea(config, tr.siteRule),
      mask: config.translationMask,
    });
  };

  const ui = new UiOverlay({
    onToggleTranslate: () => handleTogglePage(true),
    onToggleMode: () => handleToggleMode(true),
    onToggleArea: () => handleToggleArea(true),
    onToggleMask: () => handleToggleMask(true),
    onImmediateEnd: () => handleImmediateEnd(true),
    onScreenshotArea: () => screenshotTool.startSelection(),
    onOpenSidePanel: () => rpcCall("openSidePanel").catch(() => {}),
    onHideOnSite: async () => {
      const host = location.hostname;
      if (!host) return;
      const prevHosts = Array.isArray(config.floatBallBlockUrls) ? (config.floatBallBlockUrls as string[]) : [];
      const next = Array.from(new Set([...prevHosts, host]));
      config = await rpcCall<Partial<OpenTranslateConfig>>("saveConfig", { floatBallBlockUrls: next })
        .then((c) => mergeConfig(c))
        .catch(() => ({
          ...config,
          floatBallBlockUrls: next,
        }));
      ui.setBallVisibility(false);
    },
  });

  const routeKey = (href: string): string => {
    try {
      const u = new URL(href, location.origin);
      u.hash = "";
      return u.toString();
    } catch {
      return String(href || "").split("#")[0];
    }
  };

  const urlPathOf = (href: string): string => {
    try {
      return new URL(href, location.origin).pathname;
    } catch {
      return "";
    }
  };

  const frameToken = crypto.randomUUID?.() || Math.random().toString(36).slice(2);
  let manualDisabledKey: string | null = null;
  let lastAutoCheckKey = routeKey(location.href);
  let autoStartInFlight = false;
  let toggleQueue: Promise<unknown> = Promise.resolve();

  const syncTopFrameBridge = (partialState: FrameStateSnapshot): void => {
    if (window !== window.top) return;
    rpcCall("syncTopFrameState", { url: location.href, ...partialState }).catch(() => {});
  };

  const canTranslateInFrame = (): boolean => {
    if (window === window.top) return true;
    const rule = resolveMergedSiteRule(location.href, {
      generatedRules,
      customRules: config.customSiteRules || [],
      remoteRules,
      doc: document,
    });
    if (rule?.useIframePostMessage === false || rule?.enableDeepFrameTranslatePage === false) {
      return false;
    }
    return true;
  };

  const checkAutoTranslate = async (): Promise<void> => {
    if (signal.aborted || translator.active || autoStartInFlight) return;
    const key = routeKey(location.href);
    if (manualDisabledKey === key) return;

    autoStartInFlight = true;
    try {
      const topFrameState =
        window !== window.top && canTranslateInFrame()
          ? await rpcCall<FrameStateSnapshot | null>("queryTabFrameState").catch(() => null)
          : null;
      if (signal.aborted) return;
      const inheritTopActive = Boolean(topFrameState?.active === true);
      const continuationState = !inheritTopActive && pendingContinuation?.active === true ? pendingContinuation : null;
      const shouldContinue = Boolean(continuationState && isExtensionEnabledOnPage(config));
      if (
        !inheritTopActive &&
        !shouldContinue &&
        !shouldAutoTranslatePage(location.href, config, document, remoteRules, generatedRules)
      ) {
        return;
      }

      const runAutoStart = async (): Promise<void> => {
        if (signal.aborted || translator.active || manualDisabledKey === routeKey(location.href)) return;
        config = await rpcCall<Partial<OpenTranslateConfig>>("getConfig")
          .then((c) => mergeConfig(c))
          .catch(() => config);
        if (signal.aborted || translator.active || manualDisabledKey === routeKey(location.href)) return;
        const stillAllowedToContinue = Boolean(continuationState && isExtensionEnabledOnPage(config));
        if (
          !inheritTopActive &&
          !stillAllowedToContinue &&
          !shouldAutoTranslatePage(location.href, config, document, remoteRules, generatedRules)
        ) {
          return;
        }
        if (stillAllowedToContinue) pendingContinuation = null;
        const inherited = inheritTopActive ? topFrameState : stillAllowedToContinue ? continuationState : null;
        const startCfg: OpenTranslateConfig = inherited
          ? {
              ...config,
              ...(inherited.mode ? { translationMode: inherited.mode } : {}),
              ...(inherited.area ? { translationArea: inherited.area } : {}),
              ...(inherited.mask !== undefined ? { translationMask: inherited.mask } : {}),
            }
          : config;
        await translator.start(startCfg, {
          articleContext: topFrameState?.articleContext || null,
        });
        syncUi(translator);
        syncTopFrameBridge({
          active: true,
          url: location.href,
          mode: startCfg.translationMode,
          area: startCfg.translationArea,
          mask: Boolean(startCfg.translationMask),
          articleContext: translator.articleContext || null,
        });
        if (window === window.top) {
          broadcastToFrames("syncFrameState", {
            active: true,
            url: location.href,
            mode: startCfg.translationMode,
            area: startCfg.translationArea,
            mask: Boolean(startCfg.translationMask),
            articleContext: translator.articleContext || null,
          });
        }
      };
      const queued = toggleQueue.then(runAutoStart, runAutoStart);
      toggleQueue = queued.catch(() => {});
      await queued;
    } finally {
      autoStartInFlight = false;
    }
  };

  const translator: PageTranslatorInstance = new PageTranslator(rpcCall, {
    onLoadingChange: (loading: boolean) => ui.setLoading(loading),
    onContextReady: (ctx: ArticleContext | null) => {
      syncTopFrameBridge({ articleContext: ctx });
      broadcastToFrames("syncFrameState", { articleContext: ctx });
    },
    onUrlChange: (newHref: string, reason: string) => {
      searchTool.onUrlChange();
      cachedHoverRule = null;
      const myRuleGen = ++urlRuleGen;
      rpcCall<SiteRule[]>("getGeneratedRulesForUrl", { pageUrl: newHref })
        .then((rules) => {
          if (signal.aborted || myRuleGen !== urlRuleGen) return;
          if (Array.isArray(rules)) {
            generatedRules = rules;
            cachedHoverRule = null;
            translator.setGeneratedRules(rules);
          }
        })
        .catch(() => {});
      const nextKey = routeKey(newHref);
      if (translator.active && window === window.top) {
        syncTopFrameBridge({
          active: true,
          url: newHref,
          mode: config.translationMode,
          area: config.translationArea,
          mask: Boolean(config.translationMask),
          articleContext: translator.articleContext || null,
        });
      }
      if (nextKey !== lastAutoCheckKey) {
        const samePathInPlaceUpdate =
          reason === "replaceState" &&
          manualDisabledKey !== null &&
          urlPathOf(newHref) === urlPathOf(lastAutoCheckKey);
        lastAutoCheckKey = nextKey;
        if (samePathInPlaceUpdate) {
          manualDisabledKey = nextKey;
          return;
        }
        manualDisabledKey = null;
        scheduleSafe(() => checkAutoTranslate(), 220);
      }
    },
  }) as unknown as PageTranslatorInstance;
  translator.setRemoteRules(remoteRules);
  translator.setGeneratedRules(generatedRules);
  translator.installUrlListener();

  const inputTool = new InputBoxTranslator(rpcCall, getConfig, (err: string) => ui.showToast(err));

  const shouldShowBall = (): boolean =>
    isExtensionEnabledOnPage(config) &&
    config.showFloatingBall !== false &&
    !matchUrlPattern(
      location.href,
      Array.isArray(config.floatBallBlockUrls) ? (config.floatBallBlockUrls as string[]) : undefined,
    );

  const mountAllUi = (): void => {
    if (signal.aborted) return;
    try {
      const transp = typeof config.floatBallTransparency === "number" ? config.floatBallTransparency : 30;
      const pos = typeof config.floatBallPosition === "string" && config.floatBallPosition ? config.floatBallPosition : "right";
      ui.mount(shouldShowBall(), transp, pos);
    } catch {}
    try { syncUi(translator); } catch {}
    try { selectionTool.mount(signal); } catch {}
    try { screenshotTool.bindHoldKey(signal); } catch {}
    try { inputTool.bind(signal); } catch {}
    try { searchTool.mount(); } catch {}
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAllUi, { once: true, signal });
  } else {
    mountAllUi();
  }

  const lastShortcutByAction = new Map<string, number>();
  function guardDuplicateShortcut(actionKey = "*"): boolean {
    const now = Date.now();
    const prev = lastShortcutByAction.get(actionKey) || 0;
    if (now - prev < 180) return false;
    lastShortcutByAction.set(actionKey, now);
    return true;
  }

  function broadcastToFrames(action: string, payload: Record<string, unknown> = {}): void {
    rpcCall("broadcastToTabFrames", { action, payload, senderFrameToken: frameToken }).catch(() => {});
  }

  function handleTogglePage(syncFrames = true): Promise<boolean> {
    const run = async (): Promise<boolean> => {
      config = await rpcCall<Partial<OpenTranslateConfig>>("getConfig")
        .then((c) => mergeConfig(c))
        .catch(() => config);
      pendingContinuation = null;
      const active = await translator.toggle(config);
      manualDisabledKey = active ? null : routeKey(location.href);
      syncUi(translator);
      syncTopFrameBridge({
        active,
        url: location.href,
        mode: config.translationMode,
        area: config.translationArea,
        mask: Boolean(config.translationMask),
        articleContext: translator.articleContext || null,
      });
      if (syncFrames) {
        const broadcastPayload: Record<string, unknown> = {
          active,
          mode: config.translationMode,
          area: config.translationArea,
          mask: Boolean(config.translationMask),
          articleContext: translator.articleContext || null,
        };
        if (window === window.top) broadcastPayload.url = location.href;
        broadcastToFrames("syncFrameState", broadcastPayload);
      }
      return active;
    };
    const next = toggleQueue.then(run, run);
    toggleQueue = next.catch(() => {});
    return next;
  }

  async function handleToggleMode(syncFrames = true): Promise<void> {
    const nextMode: TranslationMode = config.translationMode === "dual" ? "translation" : "dual";
    config = await rpcCall<Partial<OpenTranslateConfig>>("saveConfig", { translationMode: nextMode })
      .then((c) => mergeConfig(c))
      .catch(() => ({
        ...config,
        translationMode: nextMode,
      }));
    translator.setMode(nextMode);
    syncUi(translator);
    syncTopFrameBridge({ mode: nextMode });
    if (syncFrames) broadcastToFrames("syncFrameState", { mode: nextMode });
  }

  function handleToggleArea(syncFrames = true): Promise<TranslationArea> {
    const run = async (): Promise<TranslationArea> => {
      const currentArea = translator._effectiveArea(config, translator.siteRule);
      const nextArea: TranslationArea = currentArea === "main" ? "all" : "main";
      config = await rpcCall<Partial<OpenTranslateConfig>>("saveConfig", { translationArea: nextArea })
        .then((c) => mergeConfig(c))
        .catch(() => ({
          ...config,
          translationArea: nextArea,
        }));
      if (translator._effectiveArea(translator.config || config, translator.siteRule) !== nextArea) {
        translator.setArea(nextArea);
      }
      syncUi(translator);
      syncTopFrameBridge({ area: nextArea });
      if (syncFrames) broadcastToFrames("syncFrameState", { area: nextArea });
      return nextArea;
    };
    const next = toggleQueue.then(run, run);
    toggleQueue = next.catch(() => {});
    return next;
  }

  async function handleToggleMask(syncFrames = true): Promise<void> {
    const nextMask = !config.translationMask;
    config = await rpcCall<Partial<OpenTranslateConfig>>("saveConfig", { translationMask: nextMask })
      .then((c) => mergeConfig(c))
      .catch(() => ({
        ...config,
        translationMask: nextMask,
      }));
    translator.setMask(nextMask);
    syncUi(translator);
    syncTopFrameBridge({ mask: nextMask });
    if (syncFrames) broadcastToFrames("syncFrameState", { mask: nextMask });
  }

  function handleImmediateEnd(syncFrames = true): Promise<void> {
    const run = async (): Promise<void> => {
      config = await rpcCall<Partial<OpenTranslateConfig>>("getConfig")
        .then((c) => mergeConfig(c))
        .catch(() => config);
      manualDisabledKey = null;
      pendingContinuation = null;
      await translator.translateToPageEndNow(config);
      syncUi(translator);
      syncTopFrameBridge({
        active: true,
        url: location.href,
        mode: config.translationMode,
        area: config.translationArea,
        mask: Boolean(config.translationMask),
        articleContext: translator.articleContext || null,
      });
      ui.showToast("已开始全页立即翻译到底", 1800);
      if (syncFrames) broadcastToFrames("immediateTranslateToEnd");
    };
    const next = toggleQueue.then(run, run);
    toggleQueue = next.catch(() => {});
    return next;
  }

  // Local in-page shortcuts
  let modifierChordUsed = false;
  const ALL_MODIFIER_FLAGS = ["altKey", "ctrlKey", "shiftKey", "metaKey"] as const;
  type ModifierFlag = (typeof ALL_MODIFIER_FLAGS)[number];
  const MODIFIER_FLAG_MAP: Record<string, ModifierFlag> = {
    Alt: "altKey",
    Control: "ctrlKey",
    Shift: "shiftKey",
    Meta: "metaKey",
  };
  const getHoverModFlag = (): ModifierFlag => {
    const k = typeof config.hoverModifierKey === "string" ? config.hoverModifierKey : "Alt";
    return MODIFIER_FLAG_MAP[k] || "altKey";
  };
  const isOtherModifierDown = (ev: KeyboardEvent, modFlag: ModifierFlag): boolean =>
    ALL_MODIFIER_FLAGS.some((flag) => flag !== modFlag && Boolean(ev[flag]));
  const isEditableActive = (): boolean => isEditableElement(getDeepActiveElement());
  const shortcutAllowedInInput = (combo: unknown): boolean => {
    if (!combo) return false;
    const lower = String(combo).toLowerCase();
    // Require Ctrl or Meta when focused inside an editable field (avoid hijacking typing or macOS Option dead-keys)
    return lower.includes("ctrl") || lower.includes("control") || lower.includes("meta") || lower.includes("cmd");
  };

  document.addEventListener("pointerdown", (ev: PointerEvent) => {
    const modFlag = getHoverModFlag();
    if (ev[modFlag]) {
      modifierChordUsed = true;
    }
  }, { passive: true, signal });

  document.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.isComposing || ev.keyCode === 229 || ev.repeat) return;
    if (!isExtensionEnabledOnPage(config)) return;
    const modKey = typeof config.hoverModifierKey === "string" && config.hoverModifierKey ? config.hoverModifierKey : "Alt";
    const modFlag = getHoverModFlag();
    if (ev.key === modKey) {
      modifierChordUsed = isOtherModifierDown(ev, modFlag);
    }

    const sc = { ...DEFAULT_LOCAL_SHORTCUTS, ...((config.localShortcuts as Record<string, string>) || {}) };
    const inEditable = isEditableActive();

    if (matchesShortcut(ev, sc.translateInputBox)) {
      if (inEditable) {
        ev.preventDefault();
        if (ev[modFlag]) modifierChordUsed = true;
        if (guardDuplicateShortcut("translateInputBox")) inputTool.translateActiveInput();
        return;
      }
    }

    if (matchesShortcut(ev, sc.toggleTranslatePage) && (!inEditable || shortcutAllowedInInput(sc.toggleTranslatePage))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleTranslatePage")) handleTogglePage(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationMode) && (!inEditable || shortcutAllowedInInput(sc.toggleTranslationMode))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleTranslationMode")) handleToggleMode(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationArea) && (!inEditable || shortcutAllowedInInput(sc.toggleTranslationArea))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleTranslationArea")) handleToggleArea(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationMask) && (!inEditable || shortcutAllowedInInput(sc.toggleTranslationMask))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleTranslationMask")) handleToggleMask(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleImmediateEnd) && (!inEditable || shortcutAllowedInInput(sc.toggleImmediateEnd))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("immediateTranslateToEnd")) handleImmediateEnd(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleHoverDirect) && (!inEditable || shortcutAllowedInInput(sc.toggleHoverDirect))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleHoverDirect")) {
        directHoverActive = !directHoverActive;
        ui.showToast(directHoverActive ? "已开启鼠标直接悬停翻译" : "已关闭鼠标直接悬停翻译", 1500);
      }
      return;
    }
    if (matchesShortcut(ev, sc.screenshotAreaTranslate) && (!inEditable || shortcutAllowedInInput(sc.screenshotAreaTranslate))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("startScreenshotArea") && config.enableScreenshotArea !== false) {
        if (window === window.top) screenshotTool.startSelection();
        else broadcastToFrames("startScreenshotArea");
      }
      return;
    }
    if (matchesShortcut(ev, sc.toggleSidePanel) && (!inEditable || shortcutAllowedInInput(sc.toggleSidePanel))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("toggleSidePanel")) rpcCall("openSidePanel").catch(() => {});
      return;
    }
    if (matchesShortcut(ev, sc.searchBilingual) && (!inEditable || shortcutAllowedInInput(sc.searchBilingual))) {
      ev.preventDefault();
      if (ev[modFlag]) modifierChordUsed = true;
      if (guardDuplicateShortcut("searchBilingual")) searchTool.triggerCurrentSearch();
      return;
    }

    if (ev[modFlag] && (ev.key !== modKey || isOtherModifierDown(ev, modFlag))) {
      modifierChordUsed = true;
    }
  }, { signal });

  // Mouse Hover Paragraph Translation (modifier tap OR direct-hover mode across arbitrary DOM & Shadow DOM)
  let lastHoverLeaf: Element | null = null;
  let directHoverTimer: ReturnType<typeof setTimeout> | undefined;
  let lastDirectBlock: Element | null = null;
  let cachedHoverRuleHref = "";
  let cachedHoverRule: SiteRule | null = null;

  const extractPointerLeaf = (ev: MouseEvent): Element | null => {
    const path = typeof ev?.composedPath === "function" ? ev.composedPath() : null;
    if (path?.length && path[0] instanceof Element) return path[0];
    return ev?.target instanceof Element ? ev.target : null;
  };

  const resolveHoverBlock = (leafEl: Element | null): Element | null => {
    if (!leafEl) return null;
    let activeRule: SiteRule | null = translator.siteRule;
    if (!activeRule) {
      if (cachedHoverRuleHref !== location.href || !cachedHoverRule) {
        cachedHoverRuleHref = location.href;
        cachedHoverRule = resolveMergedSiteRule(location.href, {
          generatedRules,
          customRules: config.customSiteRules || [],
          remoteRules,
          doc: document,
        });
      }
      activeRule = cachedHoverRule;
    }
    return resolveHoverTranslatableElement(leafEl, activeRule, {
      targetLanguage: config.targetLanguage || "zh-CN",
      configuredPairs: Array.isArray(config.translationLanguagePairs) ? config.translationLanguagePairs : [],
      enablePreLineTranslation: config.enablePreLineTranslation !== false,
    });
  };

  document.addEventListener(
    "mousemove",
    (ev: MouseEvent) => {
      const leaf = extractPointerLeaf(ev);
      if (!leaf || leaf === lastHoverLeaf) return;
      lastHoverLeaf = leaf;
      if (!config.enableHoverTranslate || !directHoverActive || !isExtensionEnabledOnPage(config)) return;
      const block = resolveHoverBlock(leaf);
      if (!block) {
        clearTimeout(directHoverTimer);
        lastDirectBlock = null;
        return;
      }
      if (block === lastDirectBlock) return;
      lastDirectBlock = block;
      clearTimeout(directHoverTimer);
      directHoverTimer = setTimeout(() => {
        if (!signal.aborted && config.enableHoverTranslate && directHoverActive && isExtensionEnabledOnPage(config) && block.isConnected && !block.hasAttribute("data-bf-walked")) {
          translator.translateSingleElement(block, config, "mouseHover");
        }
      }, 220);
    },
    { passive: true, signal },
  );

  window.addEventListener("blur", () => {
    lastHoverLeaf = null;
    lastDirectBlock = null;
    modifierChordUsed = false;
    clearTimeout(directHoverTimer);
  }, { signal });

  if (window === window.top) {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      syncTopFrameBridge({
        active: translator.active,
        url: location.href,
        mode: config.translationMode,
        area: config.translationArea,
        mask: Boolean(config.translationMask),
        articleContext: translator.articleContext || null,
      });
    }, { signal });
  }

  document.addEventListener("keyup", (ev: KeyboardEvent) => {
    const modKey = typeof config.hoverModifierKey === "string" && config.hoverModifierKey ? config.hoverModifierKey : "Alt";
    if (ev.key !== modKey) return;
    if (modifierChordUsed) {
      modifierChordUsed = false;
      return;
    }
    if (!lastHoverLeaf || !lastHoverLeaf.isConnected) return;

    if (!config.enableHoverTranslate || !isExtensionEnabledOnPage(config)) return;
    const block = resolveHoverBlock(lastHoverLeaf);
    if (block) {
      translator.translateSingleElement(block, config, "mouseHover");
    }
  }, { signal });

  // Live config sync from Popup / Options
  const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
    if (signal.aborted || area !== "local" || !changes[CONFIG_STORAGE_KEY]) return;
    const prevCfg = config;
    const prevDomains = JSON.stringify(prevCfg?.autoTranslateDomains || []);
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue as Record<string, unknown> | null | undefined);
    cachedHoverRule = null;
    setUiLocaleOverride(config.uiLanguage);
    // Only overwrite local Alt+H directHoverActive toggle when hoverDirectMode itself changed in storage
    if (Boolean(prevCfg?.hoverDirectMode) !== Boolean(config.hoverDirectMode)) {
      directHoverActive = Boolean(config.hoverDirectMode);
    }

    if (!isExtensionEnabledOnPage(config)) {
      clearTimeout(directHoverTimer);
      lastDirectBlock = null;
      selectionTool.hideAll();
      screenshotTool.hideAll();
      searchTool.syncConfig();
      inputTool.syncConfig();
      ui.setBallVisibility(false);
      const runDisable = async (): Promise<void> => {
        if (signal.aborted || isExtensionEnabledOnPage(config)) return;
        if (translator.active) {
          translator.restore();
          syncUi(translator);
          syncTopFrameBridge({ active: false });
        }
      };
      const queued = toggleQueue.then(runDisable, runDisable);
      toggleQueue = queued.catch(() => {});
      return;
    }

    ui.setBallVisibility(
      shouldShowBall(),
      typeof config.floatBallTransparency === "number" ? config.floatBallTransparency : 30,
      typeof config.floatBallPosition === "string" && config.floatBallPosition ? config.floatBallPosition : "right",
    );
    if (!config.enableHoverTranslate) {
      clearTimeout(directHoverTimer);
      lastDirectBlock = null;
    }
    if (config.selectionTriggerMode === "off" || config.selectionMode === "off") {
      selectionTool.hideAll();
    }
    if (config.enableScreenshotArea === false) {
      screenshotTool.hideAll();
    }
    inputTool.syncConfig();
    searchTool.syncConfig();

    const runApply = async (): Promise<void> => {
      if (signal.aborted || !isExtensionEnabledOnPage(config)) return;
      translator.applyDocumentState(config);
      syncUi(translator);
    };
    const queued = toggleQueue.then(runApply, runApply);
    toggleQueue = queued.catch(() => {});

    const autoDomainsChanged = JSON.stringify(config.autoTranslateDomains || []) !== prevDomains;
    if (autoDomainsChanged) {
      manualDisabledKey = null;
    }
    if (
      autoDomainsChanged ||
      prevCfg?.enabled !== config.enabled ||
      prevCfg?.targetLanguage !== config.targetLanguage ||
      JSON.stringify(prevCfg?.alwaysTranslateLangs || []) !== JSON.stringify(config.alwaysTranslateLangs || []) ||
      JSON.stringify(prevCfg?.userBlockUrls || []) !== JSON.stringify(config.userBlockUrls || [])
    ) {
      checkAutoTranslate();
    }
  };
  chrome.storage.onChanged.addListener(onStorageChanged);

  const TOP_FRAME_ONLY_ACTIONS = new Set([
    "getPageStatus",
    "getPageTextSnapshot",
    "toggleTranslatePage",
    "toggleTranslationMode",
    "toggleTranslationMask",
    "setTranslationArea",
    "startScreenshotArea",
    "startRulePicker",
  ]);
  const KNOWN_TAB_ACTIONS = new Set([
    ...TOP_FRAME_ONLY_ACTIONS,
    "immediateTranslateToEnd",
    "translateInputBox",
    "translateSelection",
    "syncFrameState",
  ]);

  // Commands from Service Worker / Popup / SidePanel / Parent Frame
  const onRuntimeMessage = (
    msg: RuntimeTabMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ): boolean => {
    if (signal.aborted) return false;
    if (msg?.namespace !== "bilingualFlow") return false;
    if (chrome.runtime?.id && sender?.id !== chrome.runtime.id) return false;
    if (!msg.action || !KNOWN_TAB_ACTIONS.has(msg.action)) return false;

    const isTop = window === window.top;
    // Prevent multi-frame fan-out double-toggles and subframe hijacking of top-frame replies
    if (TOP_FRAME_ONLY_ACTIONS.has(msg.action) && !isTop) return false;
    if (msg.action === "immediateTranslateToEnd" && !msg._fromFrameBroadcast && !isTop) return false;
    if (msg.action === "translateInputBox" && !document.hasFocus()) return false;

    (async () => {
      switch (msg.action) {
        case "getPageStatus":
          return {
            ...translator.getStats(),
            mode: translator._effectiveMode(config, translator.siteRule),
            area: translator._effectiveArea(config, translator.siteRule),
            mask: Boolean(config.translationMask),
            url: location.href,
            selectedText: String(window.getSelection?.()?.toString() || "").trim(),
          };
        case "getPageTextSnapshot":
          return {
            url: location.href,
            title: document.title || "",
            text: translator.getPageTextSnapshot(msg.maxChars || 3000),
          };
        case "toggleTranslatePage":
          if (!guardDuplicateShortcut("toggleTranslatePage")) return { active: translator.active };
          return { active: await handleTogglePage(true) };
        case "toggleTranslationMode":
          if (!guardDuplicateShortcut("toggleTranslationMode")) return { mode: config.translationMode };
          await handleToggleMode(true);
          return { mode: config.translationMode };
        case "toggleTranslationMask":
          if (!guardDuplicateShortcut("toggleTranslationMask")) return { mask: Boolean(config.translationMask) };
          await handleToggleMask(true);
          return { mask: Boolean(config.translationMask) };
        case "setTranslationArea": {
          const nextArea: TranslationArea = msg.area === "main" ? "main" : "all";
          const runSetArea = async (): Promise<TranslationArea> => {
            if (
              translator._effectiveArea(translator.config || config, translator.siteRule) === nextArea &&
              config.translationArea === nextArea
            ) {
              syncUi(translator);
              return nextArea;
            }
            config = await rpcCall<Partial<OpenTranslateConfig>>("saveConfig", { translationArea: nextArea })
              .then((c) => mergeConfig(c))
              .catch(() => ({
                ...config,
                translationArea: nextArea,
              }));
            if (translator._effectiveArea(translator.config || config, translator.siteRule) !== nextArea) {
              translator.setArea(nextArea);
            }
            syncUi(translator);
            syncTopFrameBridge({ area: nextArea });
            broadcastToFrames("syncFrameState", { area: nextArea });
            return nextArea;
          };
          const queued = toggleQueue.then(runSetArea, runSetArea);
          toggleQueue = queued.catch(() => {});
          return { area: await queued };
        }
        case "immediateTranslateToEnd":
          if (msg._senderFrameToken && msg._senderFrameToken === frameToken) return true;
          if (!msg._fromFrameBroadcast && !guardDuplicateShortcut("immediateTranslateToEnd")) return true;
          await handleImmediateEnd(isTop && !msg._fromFrameBroadcast);
          return true;
        case "translateInputBox":
          if (!guardDuplicateShortcut("translateInputBox")) return true;
          await inputTool.translateActiveInput();
          return true;
        case "startScreenshotArea":
          if (!guardDuplicateShortcut("startScreenshotArea")) return true;
          screenshotTool.startSelection();
          return true;
        case "startRulePicker": {
          if (!rulePicker) {
            if (!rulePickerLoadPromise) {
              const modUrl =
                typeof chrome !== "undefined" && chrome.runtime?.getURL
                  ? chrome.runtime.getURL("content/rule-picker.js")
                  : "./rule-picker.js";
              rulePickerLoadPromise = import(modUrl)
                .then(({ RulePicker: RulePickerClass }: { RulePicker: typeof RulePicker }) => {
                  if (signal.aborted) return null;
                  if (!rulePicker) {
                    rulePicker = new RulePickerClass({
                      getConfig,
                      getSiteRule: () =>
                        resolveMergedSiteRule(location.href, {
                          generatedRules,
                          customRules: config.customSiteRules || [],
                          remoteRules,
                          doc: document,
                        }),
                      getEffectiveArea: () => translator._effectiveArea(config),
                      rpcCall,
                      onRuleChanged: async () => {
                        config = await rpcCall<Partial<OpenTranslateConfig>>("getConfig")
                          .then((c) => mergeConfig(c))
                          .catch(() => config);
                        cachedHoverRule = null;
                        if (translator.active) {
                          translator.restore();
                          await translator.start(config);
                          syncUi(translator);
                        }
                      },
                      onToast: (m: string) => ui.showToast(m, 2200),
                    });
                  }
                  return rulePicker;
                })
                .finally(() => {
                  rulePickerLoadPromise = null;
                });
            }
            await rulePickerLoadPromise;
          }
          if (!signal.aborted) rulePicker?.start();
          return true;
        }
        case "translateSelection": {
          const text = String(msg.text || "").trim();
          if (!text) return false;
          await selectionTool.openCard(text, window.innerWidth / 2 - 170, 90);
          return true;
        }
        case "syncFrameState": {
          if (msg._senderFrameToken && msg._senderFrameToken === frameToken) return true;
          if (!canTranslateInFrame()) return true;
          const runSync = async (): Promise<void> => {
            const prevArea = translator._effectiveArea(config, translator.siteRule);
            const justStarted = msg.active === true && !translator.active;
            if (msg.articleContext !== undefined && translator.active && !translator.articleContext) {
              translator.articleContext = msg.articleContext;
            }
            if (msg.mode && config.translationMode !== msg.mode) {
              config = { ...config, translationMode: msg.mode };
            }
            if (msg.area && config.translationArea !== msg.area) {
              config = { ...config, translationArea: msg.area as TranslationArea };
            }
            if (msg.mask !== undefined && Boolean(config.translationMask) !== Boolean(msg.mask)) {
              config = { ...config, translationMask: Boolean(msg.mask) };
            }
            if (msg.active === true && !translator.active) {
              manualDisabledKey = null;
              await translator.start(config, { articleContext: msg.articleContext || null });
            } else if (msg.active === false && translator.active) {
              manualDisabledKey = routeKey(location.href);
              translator.restore();
            }
            if (msg.mode) translator.setMode(msg.mode);
            if (!justStarted && msg.area && msg.area !== prevArea) {
              translator.setArea(msg.area as TranslationArea);
            }
            if (msg.mask !== undefined) translator.setMask(msg.mask);
            syncUi(translator);
            if (isTop) {
              syncTopFrameBridge({
                active: translator.active,
                mode: config.translationMode,
                area: config.translationArea,
                mask: Boolean(config.translationMask),
                articleContext: translator.articleContext || null,
              });
            }
          };
          const queued = toggleQueue.then(runSync, runSync);
          toggleQueue = queued.catch(() => {});
          await queued;
          return true;
        }
        default:
          return false;
      }
    })()
      .then((value) => sendResponse({ ok: true, value }))
      .catch((err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  };
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      checkAutoTranslate();
      scheduleSafe(() => checkAutoTranslate(), 800);
    }, { once: true, signal });
  } else {
    checkAutoTranslate();
    scheduleSafe(() => checkAutoTranslate(), 800);
  }

  return function destroy(): void {
    if (signal.aborted) return;
    lifecycle.abort();
    clearTimeout(directHoverTimer);
    lastHoverLeaf = null;
    lastDirectBlock = null;
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers.clear();
    try { chrome.storage?.onChanged?.removeListener?.(onStorageChanged); } catch {}
    try { chrome.runtime?.onMessage?.removeListener?.(onRuntimeMessage); } catch {}
    try { translator.restore(); } catch {}
    try { translator.urlUnsub?.(); translator.urlUnsub = null; } catch {}
    try { ui.destroy(); } catch {}
    try { selectionTool.destroy(); } catch {}
    try { inputTool.destroy(); } catch {}
    try { screenshotTool.destroy(); } catch {}
    try { searchTool.destroy(); } catch {}
    try { rulePicker?.destroy(); rulePicker = null; } catch {}
    initialized = false;
  };
  } catch (err) {
    lifecycle.abort();
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers.clear();
    initialized = false;
    throw err;
  }
}
