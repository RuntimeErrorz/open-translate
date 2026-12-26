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
} from "../shared/constants.js";
import { rpc as rpcCall } from "../shared/rpc.js";
import { setUiLocaleOverride } from "../shared/i18n.js";
import { detectPageLanguage, isSameLang } from "../shared/lang.js";
import { matchUrlPattern } from "../shared/site-rules-core.js";
import { PageTranslator } from "./translator.js";
import { resolveHoverTranslatableElement } from "./dom-walker.js";
import { UiOverlay } from "./ui-overlay.js";
import { SelectionTranslator } from "./selection-translator.js";
import { ScreenshotAreaTranslator } from "./screenshot-area.js";
import { InputBoxTranslator } from "./input-translator.js";
import { SearchEnhancement } from "./search-enhancement.js";

export function matchesShortcut(ev, combo) {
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

export function shouldAutoTranslatePage(href, config, doc = globalThis.document, remoteRules = [], generatedRules = []) {
  if (!config || config.enabled === false) return false;
  if (matchUrlPattern(href, config.userBlockUrls)) return false;

  const rule = resolveMergedSiteRule(href, {
    generatedRules,
    customRules: config.customSiteRules || [],
    remoteRules,
    doc,
  });

  // Explicit URL whitelist or site rule `autoTranslate` ALWAYS bypasses document `<html lang>` heuristic,
  // because multilingual SPAs like x.com / youtube.com / reddit.com often set `<html lang="zh">` from UI chrome.
  if (matchUrlPattern(href, config.autoTranslateDomains) || rule?.autoTranslate === true) {
    return true;
  }

  const pageLang = detectPageLanguage(doc);
  if (Array.isArray(config.neverTranslateLangs) && config.neverTranslateLangs.includes(pageLang)) {
    return false;
  }
  if (
    pageLang !== "auto" &&
    isSameLang(pageLang, config.targetLanguage || "zh-CN", config.translationLanguagePairs || [])
  ) {
    return false;
  }
  return (
    Array.isArray(config.alwaysTranslateLangs) &&
    pageLang !== "auto" &&
    config.alwaysTranslateLangs.includes(pageLang)
  );
}

let initialized = false;

export async function runContentMain() {
  if (initialized) return;
  initialized = true;

  let navigationType = "navigate";
  try {
    const navEntry = performance.getEntriesByType?.("navigation")?.[0];
    if (navEntry?.type) navigationType = navEntry.type;
  } catch {}
  const bootstrap = await rpcCall("getFrameBootstrap", {
    pageUrl: location.href,
    referrer: document.referrer || "",
    navigationType,
    isTopFrame: window === window.top,
  }).catch(() => null);
  let config = bootstrap?.config ? mergeConfig(bootstrap.config) : await rpcCall("getConfig").catch(() => mergeConfig(null));
  setUiLocaleOverride(config.uiLanguage);
  let remoteRules = Array.isArray(bootstrap?.remoteRules) ? bootstrap.remoteRules : await rpcCall("getRemoteRules").catch(() => []);
  let generatedRules = Array.isArray(bootstrap?.generatedRules) ? bootstrap.generatedRules : [];
  let pendingContinuation = window === window.top && bootstrap?.continueTranslation?.active === true ? bootstrap.continueTranslation : null;
  const getConfig = () => config;
  let directHoverActive = Boolean(config.hoverDirectMode);

  const screenshotTool = new ScreenshotAreaTranslator(rpcCall, getConfig);
  const selectionTool = new SelectionTranslator(rpcCall, getConfig);
  const searchTool = new SearchEnhancement(rpcCall, getConfig, () => ({ remoteRules, generatedRules }));

  const syncUi = (translator) => {
    ui.setState({
      active: translator.active,
      mode: config.translationMode,
      area: config.translationArea,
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
      const next = Array.from(new Set([...(config.floatBallBlockUrls || []), host]));
      config = await rpcCall("saveConfig", { floatBallBlockUrls: next }).catch(() => ({
        ...config,
        floatBallBlockUrls: next,
      }));
      ui.setBallVisibility(false);
    },
  });

  const routeKey = (href) => {
    try {
      const u = new URL(href, location.origin);
      u.hash = "";
      return u.toString();
    } catch {
      return String(href || "").split("#")[0];
    }
  };

  const urlPathOf = (href) => {
    try {
      return new URL(href, location.origin).pathname;
    } catch {
      return "";
    }
  };

  const frameToken = Math.random().toString(36).slice(2);
  let manualDisabledKey = null;
  let lastAutoCheckKey = routeKey(location.href);
  let autoStartInFlight = false;
  let toggleQueue = Promise.resolve();

  const syncTopFrameBridge = (partialState) => {
    if (window !== window.top) return;
    rpcCall("syncTopFrameState", { url: location.href, ...partialState }).catch(() => {});
  };

  const canTranslateInFrame = () => {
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

  const checkAutoTranslate = async () => {
    if (translator.active || autoStartInFlight) return;
    const key = routeKey(location.href);
    if (manualDisabledKey === key) return;

    const topFrameState =
      window !== window.top && canTranslateInFrame()
        ? await rpcCall("queryTabFrameState").catch(() => null)
        : null;
    const inheritTopActive = Boolean(topFrameState?.active === true);
    const continuationState = !inheritTopActive && pendingContinuation?.active === true ? pendingContinuation : null;
    const shouldContinue = Boolean(continuationState && config.enabled !== false && !matchUrlPattern(location.href, config.userBlockUrls));
    if (
      !inheritTopActive &&
      !shouldContinue &&
      !shouldAutoTranslatePage(location.href, config, document, remoteRules, generatedRules)
    ) {
      return;
    }

    autoStartInFlight = true;
    try {
      config = await rpcCall("getConfig").catch(() => config);
      if (translator.active || manualDisabledKey === routeKey(location.href)) return;
      const stillAllowedToContinue = Boolean(
        continuationState && config.enabled !== false && !matchUrlPattern(location.href, config.userBlockUrls),
      );
      if (
        !inheritTopActive &&
        !stillAllowedToContinue &&
        !shouldAutoTranslatePage(location.href, config, document, remoteRules, generatedRules)
      ) {
        return;
      }
      if (stillAllowedToContinue) pendingContinuation = null;
      const inherited = inheritTopActive ? topFrameState : stillAllowedToContinue ? continuationState : null;
      const startCfg = inherited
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
    } finally {
      autoStartInFlight = false;
    }
  };

  const translator = new PageTranslator(rpcCall, {
    onLoadingChange: (loading) => ui.setLoading(loading),
    onContextReady: (ctx) => {
      syncTopFrameBridge({ articleContext: ctx });
      broadcastToFrames("syncFrameState", { articleContext: ctx });
    },
    onUrlChange: (newHref, reason) => {
      searchTool.onUrlChange();
      rpcCall("getGeneratedRulesForUrl", { pageUrl: newHref })
        .then((rules) => {
          if (Array.isArray(rules)) {
            generatedRules = rules;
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
        setTimeout(() => checkAutoTranslate(), 220);
      }
    },
  });
  translator.setRemoteRules(remoteRules);
  translator.setGeneratedRules(generatedRules);
  translator.installUrlListener();

  const inputTool = new InputBoxTranslator(rpcCall, getConfig, (err) => ui.showToast(err));

  const shouldShowBall = () =>
    config.showFloatingBall !== false && !matchUrlPattern(location.href, config.floatBallBlockUrls);

  const mountAllUi = () => {
    try { ui.mount(shouldShowBall(), config.floatBallTransparency ?? 30, config.floatBallPosition || "right"); } catch {}
    try { syncUi(translator); } catch {}
    try { selectionTool.mount(); } catch {}
    try { screenshotTool.bindHoldKey(); } catch {}
    try { inputTool.bind(); } catch {}
    try { searchTool.mount(); } catch {}
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAllUi, { once: true });
  } else {
    mountAllUi();
  }

  let lastShortcutAt = 0;
  function guardDuplicateShortcut() {
    const now = Date.now();
    if (now - lastShortcutAt < 180) return false;
    lastShortcutAt = now;
    return true;
  }

  function broadcastToFrames(action, payload = {}) {
    rpcCall("broadcastToTabFrames", { action, payload, senderFrameToken: frameToken }).catch(() => {});
  }

  function handleTogglePage(syncFrames = true) {
    const run = async () => {
      config = await rpcCall("getConfig").catch(() => config);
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
        broadcastToFrames("syncFrameState", {
          active,
          url: location.href,
          mode: config.translationMode,
          area: config.translationArea,
          mask: Boolean(config.translationMask),
          articleContext: translator.articleContext || null,
        });
      }
      return active;
    };
    const next = toggleQueue.then(run, run);
    toggleQueue = next.catch(() => {});
    return next;
  }

  async function handleToggleMode(syncFrames = true) {
    const nextMode = config.translationMode === "dual" ? "translation" : "dual";
    config = await rpcCall("saveConfig", { translationMode: nextMode }).catch(() => ({
      ...config,
      translationMode: nextMode,
    }));
    translator.setMode(nextMode);
    syncUi(translator);
    syncTopFrameBridge({ mode: nextMode });
    if (syncFrames) broadcastToFrames("syncFrameState", { mode: nextMode });
  }

  async function handleToggleArea(syncFrames = true) {
    const currentArea = translator._effectiveArea(config);
    const nextArea = currentArea === "main" ? "all" : "main";
    config = await rpcCall("saveConfig", { translationArea: nextArea }).catch(() => ({
      ...config,
      translationArea: nextArea,
    }));
    translator.setArea(nextArea);
    syncUi(translator);
    syncTopFrameBridge({ area: nextArea });
    if (syncFrames) broadcastToFrames("syncFrameState", { area: nextArea });
  }

  async function handleToggleMask(syncFrames = true) {
    const nextMask = !config.translationMask;
    config = await rpcCall("saveConfig", { translationMask: nextMask }).catch(() => ({
      ...config,
      translationMask: nextMask,
    }));
    translator.setMask(nextMask);
    syncUi(translator);
    syncTopFrameBridge({ mask: nextMask });
    if (syncFrames) broadcastToFrames("syncFrameState", { mask: nextMask });
  }

  async function handleImmediateEnd(syncFrames = true) {
    config = await rpcCall("getConfig").catch(() => config);
    await translator.translateToPageEndNow(config);
    syncUi(translator);
    ui.showToast("已开始全页立即翻译到底", 1800);
    if (syncFrames) broadcastToFrames("immediateTranslateToEnd");
  }

  // Local in-page shortcuts
  let modifierChordUsed = false;
  document.addEventListener("keydown", (ev) => {
    if (ev.isComposing || ev.keyCode === 229) return;
    const sc = { ...DEFAULT_LOCAL_SHORTCUTS, ...(config.localShortcuts || {}) };

    if (matchesShortcut(ev, sc.toggleTranslatePage)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) handleTogglePage(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationMode)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) handleToggleMode(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationArea)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) handleToggleArea(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleTranslationMask)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) handleToggleMask(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleImmediateEnd)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) handleImmediateEnd(true);
      return;
    }
    if (matchesShortcut(ev, sc.toggleHoverDirect)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) {
        directHoverActive = !directHoverActive;
        ui.showToast(directHoverActive ? "已开启鼠标直接悬停翻译" : "已关闭鼠标直接悬停翻译", 1500);
      }
      return;
    }
    if (matchesShortcut(ev, sc.screenshotAreaTranslate)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut() && config.enableScreenshotArea !== false) {
        screenshotTool.startSelection();
      }
      return;
    }
    if (matchesShortcut(ev, sc.translateInputBox)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) inputTool.translateActiveInput();
      return;
    }
    if (matchesShortcut(ev, sc.toggleSidePanel)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) rpcCall("openSidePanel").catch(() => {});
      return;
    }
    if (matchesShortcut(ev, sc.searchBilingual)) {
      ev.preventDefault();
      modifierChordUsed = true;
      if (guardDuplicateShortcut()) searchTool.triggerCurrentSearch();
      return;
    }

    if (ev.altKey || ev.ctrlKey || ev.shiftKey || ev.metaKey) {
      if (!["Alt", "Control", "Shift", "Meta"].includes(ev.key)) {
        modifierChordUsed = true;
      }
    }
  });

  // Mouse Hover Paragraph Translation (modifier tap OR direct-hover mode across arbitrary DOM & Shadow DOM)
  let lastHoverLeaf = null;
  let directHoverTimer = null;
  let lastDirectBlock = null;

  const extractPointerLeaf = (ev) => {
    const path = typeof ev?.composedPath === "function" ? ev.composedPath() : null;
    if (path?.length && path[0] instanceof Element) return path[0];
    return ev?.target instanceof Element ? ev.target : null;
  };

  const resolveHoverBlock = (leafEl) => {
    if (!leafEl) return null;
    const activeRule =
      translator.siteRule ||
      resolveMergedSiteRule(location.href, {
        generatedRules,
        customRules: config.customSiteRules || [],
        remoteRules,
        doc: document,
      });
    return resolveHoverTranslatableElement(leafEl, activeRule, {
      targetLanguage: config.targetLanguage || "zh-CN",
      configuredPairs: config.translationLanguagePairs || [],
      enablePreLineTranslation: config.enablePreLineTranslation !== false,
    });
  };

  document.addEventListener(
    "mousemove",
    (ev) => {
      const leaf = extractPointerLeaf(ev);
      if (leaf) lastHoverLeaf = leaf;
      if (!directHoverActive || !leaf) return;
      const block = resolveHoverBlock(leaf);
      if (!block || block === lastDirectBlock) return;
      lastDirectBlock = block;
      clearTimeout(directHoverTimer);
      directHoverTimer = setTimeout(() => {
        if (directHoverActive && block.isConnected && !block.hasAttribute("data-bf-walked")) {
          translator.translateSingleElement(block, config, "mouseHover");
        }
      }, 220);
    },
    { passive: true },
  );

  window.addEventListener("blur", () => {
    lastHoverLeaf = null;
    modifierChordUsed = false;
    clearTimeout(directHoverTimer);
  });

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
    });
  }

  document.addEventListener("keyup", (ev) => {
    const modKey = config.hoverModifierKey || "Alt";
    if (ev.key !== modKey) return;
    if (modifierChordUsed) {
      modifierChordUsed = false;
      return;
    }
    if (!lastHoverLeaf || !lastHoverLeaf.isConnected) return;

    if (!config.enableHoverTranslate) return;
    const block = resolveHoverBlock(lastHoverLeaf);
    if (block) {
      translator.translateSingleElement(block, config, "mouseHover");
    }
  });

  // Live config sync from Popup / Options
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[CONFIG_STORAGE_KEY]) return;
    const prevDomains = JSON.stringify(config?.autoTranslateDomains || []);
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue);
    setUiLocaleOverride(config.uiLanguage);
    directHoverActive = Boolean(config.hoverDirectMode);
    translator.applyDocumentState(config);
    ui.setBallVisibility(
      shouldShowBall(),
      config.floatBallTransparency ?? 30,
      config.floatBallPosition || "right",
    );
    syncUi(translator);
    inputTool.syncConfig();
    searchTool.syncConfig();
    if (JSON.stringify(config.autoTranslateDomains || []) !== prevDomains) {
      manualDisabledKey = null;
    }
    checkAutoTranslate();
  });

  // Commands from Service Worker / Popup / SidePanel / Parent Frame
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.namespace !== "bilingualFlow") return false;
    (async () => {
      switch (msg.action) {
        case "getPageStatus":
          return {
            ...translator.getStats(),
            mode: config.translationMode,
            area: translator._effectiveArea(config),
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
          if (!guardDuplicateShortcut()) return { active: translator.active };
          return { active: await handleTogglePage(true) };
        case "toggleTranslationMode":
          if (!guardDuplicateShortcut()) return { mode: config.translationMode };
          await handleToggleMode(true);
          return { mode: config.translationMode };
        case "toggleTranslationMask":
          await handleToggleMask(true);
          return { mask: Boolean(config.translationMask) };
        case "immediateTranslateToEnd":
          if (msg._senderFrameToken && msg._senderFrameToken === frameToken) return true;
          await handleImmediateEnd(window === window.top && !msg._fromFrameBroadcast);
          return true;
        case "translateInputBox":
          if (!guardDuplicateShortcut()) return true;
          await inputTool.translateActiveInput();
          return true;
        case "startScreenshotArea":
          screenshotTool.startSelection();
          return true;
        case "translateSelection": {
          const text = String(msg.text || "").trim();
          if (!text) return false;
          await selectionTool.openCard(text, window.innerWidth / 2 - 170, 90);
          return true;
        }
        case "syncFrameState": {
          if (msg._senderFrameToken && msg._senderFrameToken === frameToken) return true;
          if (!canTranslateInFrame()) return true;
          if (msg.articleContext !== undefined && translator.active && !translator.articleContext) {
            translator.articleContext = msg.articleContext;
          }
          if (msg.mode && config.translationMode !== msg.mode) {
            config = { ...config, translationMode: msg.mode };
          }
          if (msg.area && config.translationArea !== msg.area) {
            config = { ...config, translationArea: msg.area };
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
          if (msg.area) translator.setArea(msg.area);
          if (msg.mask !== undefined) translator.setMask(msg.mask);
          syncUi(translator);
          if (window === window.top) {
            syncTopFrameBridge({
              active: translator.active,
              mode: config.translationMode,
              area: config.translationArea,
              mask: Boolean(config.translationMask),
              articleContext: translator.articleContext || null,
            });
          }
          return true;
        }
        default:
          return false;
      }
    })()
      .then((value) => sendResponse({ ok: true, value }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      checkAutoTranslate();
      setTimeout(() => checkAutoTranslate(), 800);
    }, { once: true });
  } else {
    checkAutoTranslate();
    setTimeout(() => checkAutoTranslate(), 800);
  }
}
