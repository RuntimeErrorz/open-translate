/**
 * Open Translate — Options Page Main Orchestrator (zero-build native ESM).
 * Delegates feature domains to `providers-ui.js`, `experts-ui.js`, and `backup-ui.js`,
 * synchronizes external Popup/SidePanel changes via `chrome.storage.onChanged`,
 * applies 4-locale i18n, and dynamically displays manifest version.
 */

import { CONFIG_STORAGE_KEY, LANGUAGES, SITE_RULES, THEMES, mergeConfig } from "../shared/constants.js";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.js";
import { rpc } from "../shared/rpc.js";
import { csvToArray, linesToArray, populateSelect } from "../shared/ui-utils.js";
import { createProvidersController } from "./providers-ui.js";
import { createExpertsController } from "./experts-ui.js";
import { createBackupController } from "./backup-ui.js";

let config = null;
let autoSaveTimer = null;
let statusTimer = null;
let saveInFlight = Promise.resolve();
let isSavingLocally = false;

function parsePairsInput(text) {
  return csvToArray(text)
    .map((token) => {
      const parts = token.split(/->|→|:/).map((s) => s.trim());
      return parts.length >= 2 ? { from: parts[0], to: parts[1] } : null;
    })
    .filter(Boolean);
}

function formatPairsInput(pairs = []) {
  return (Array.isArray(pairs) ? pairs : [])
    .map((p) => (p?.from && p?.to ? `${p.from}->${p.to}` : ""))
    .filter(Boolean)
    .join(", ");
}

function parseJsonOrFallback(raw, fallback, label) {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, value: fallback };
  try {
    const parsed = JSON.parse(s);
    return { ok: true, value: parsed };
  } catch (err) {
    return { ok: false, error: `${label}: ${err.message}` };
  }
}

function flashStatus(msg, isErr = false) {
  const el = document.getElementById("saveMsg");
  if (!el) return;
  el.style.color = isErr ? "var(--danger, #dc2626)" : "var(--ok, #059669)";
  el.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    if (el.textContent === msg) el.textContent = "";
  }, isErr ? 4500 : 1800);
}

const INVALID_SHORTCUT_KEYS = new Set([
  "Control", "Alt", "Shift", "Meta", "AltGraph",
  "CapsLock", "NumLock", "ScrollLock", "Dead", "Process", "Unidentified",
]);

function formatKeyCombo(ev) {
  const mods = [];
  if (ev.ctrlKey) mods.push("Ctrl");
  if (ev.altKey) mods.push("Alt");
  if (ev.shiftKey) mods.push("Shift");
  if (ev.metaKey) mods.push("Meta");
  if (typeof ev?.key !== "string" || INVALID_SHORTCUT_KEYS.has(ev.key)) return null;
  // Require at least one of Ctrl/Alt/Meta so Shift+Letter never hijacks typing uppercase letters in inputs
  if (!ev.ctrlKey && !ev.altKey && !ev.metaKey) return null;
  let key = ev.key;
  if (/^Key([A-Z])$/.test(ev.code)) key = ev.code.slice(3);
  else if (/^Digit(\d)$/.test(ev.code)) key = ev.code.slice(5);
  else if (key === " " || ev.code === "Space") key = "Space";
  else if (key === "+" || ev.code === "NumpadAdd") key = "Plus";
  else if (key.length === 1) key = key.toUpperCase();
  if (!mods.length) return null;
  return [...mods, key].join("+");
}

function setupNavigation() {
  const navItems = Array.from(document.querySelectorAll(".nav-item"));
  const sections = Array.from(document.querySelectorAll(".section"));
  const heading = document.getElementById("pageHeading");
  const searchInput = document.getElementById("navSearch");

  function activate(secId) {
    navItems.forEach((b) => {
      const isActive = b.dataset.sec === secId;
      b.classList.toggle("active", isActive);
      const row = b.closest(".nav-row");
      if (row) row.classList.toggle("active", isActive);
    });
    sections.forEach((s) => s.classList.toggle("active", s.id === `sec-${secId}`));
    const activeBtn = navItems.find((b) => b.dataset.sec === secId);
    if (activeBtn) {
      heading.textContent = (activeBtn.querySelector(".nav-label")?.textContent || activeBtn.textContent).trim();
    }
  }

  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      activate(btn.dataset.sec);
    });
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && typeof ev.key === "string" && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    const groups = Array.from(document.querySelectorAll(".nav-group"));
    if (!q) {
      navItems.forEach((b) => {
        const container = b.closest(".nav-row") || b;
        container.style.display = "flex";
      });
      groups.forEach((g) => (g.style.display = ""));
      return;
    }
    let firstMatch = null;
    for (const btn of navItems) {
      const sec = document.getElementById(`sec-${btn.dataset.sec}`);
      const hay = `${btn.textContent} ${sec?.dataset.keywords || ""}`.toLowerCase();
      const matched = hay.includes(q);
      const container = btn.closest(".nav-row") || btn;
      container.style.display = matched ? "flex" : "none";
      if (matched && !firstMatch) firstMatch = btn.dataset.sec;
    }
    for (const g of groups) {
      const hasVisible = Array.from(g.querySelectorAll(".nav-item")).some((item) => {
        const container = item.closest(".nav-row") || item;
        return container.style.display !== "none";
      });
      g.style.display = hasVisible ? "" : "none";
    }
    if (firstMatch) activate(firstMatch);
  });

  return {
    refreshActiveHeading() {
      const activeBtn = navItems.find((b) => b.classList.contains("active"));
      if (activeBtn) {
        heading.textContent = (activeBtn.querySelector(".nav-label")?.textContent || activeBtn.textContent).trim();
      }
    },
  };
}

function setupShortcutRecorders(scheduleAutoSave) {
  const recorders = Array.from(document.querySelectorAll(".recorder"));
  recorders.forEach((input) => {
    const startRecording = () => {
      if (input.classList.contains("recording")) return;
      input.classList.add("recording");
      const prev = input.value;
      input.value = "请按下组合键…";

      const onKey = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const hasMod = ev.ctrlKey || ev.altKey || ev.shiftKey || ev.metaKey;
        if (ev.key === "Escape" && !hasMod) {
          input.value = prev;
          cleanup();
          return;
        }
        if ((ev.key === "Backspace" || ev.key === "Delete") && !hasMod) {
          input.value = "";
          cleanup();
          scheduleAutoSave(true);
          return;
        }
        const combo = formatKeyCombo(ev);
        if (combo) {
          const dup = recorders.find((other) => other !== input && other.value.trim().toLowerCase() === combo.toLowerCase());
          input.value = combo;
          cleanup();
          scheduleAutoSave(true, dup ? `注意：快捷键 ${combo} 与其他功能冲突` : "");
        }
      };

      const onBlur = () => {
        if (input.value === "请按下组合键…") input.value = prev;
        cleanup();
      };

      const cleanup = () => {
        input.classList.remove("recording");
        window.removeEventListener("keydown", onKey, true);
        input.removeEventListener("blur", onBlur);
      };

      window.addEventListener("keydown", onKey, true);
      input.addEventListener("blur", onBlur);
    };

    input.addEventListener("click", startRecording);
    input.addEventListener("keydown", (ev) => {
      if (!input.classList.contains("recording") && (ev.key === "Enter" || ev.key === " ")) {
        ev.preventDefault();
        startRecording();
      }
    });
  });
}

function syncThemeSwatches() {
  const cur = document.getElementById("themeSel")?.value || "default";
  document.querySelectorAll("#themeSwatches .theme-swatch-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === cur);
  });
}

function updateThemePreview() {
  const target = document.getElementById("themePreviewTarget");
  if (!target) return;
  const theme = document.getElementById("themeSel")?.value || "default";
  const color = document.getElementById("translationColor")?.value.trim();
  const font = document.getElementById("translationFont")?.value.trim();
  const size = document.getElementById("translationFontSize")?.value.trim();
  const lh = document.getElementById("translationLineHeight")?.value.trim();
  const spacing = Number(document.getElementById("spacingInput")?.value);
  const mask = document.getElementById("translationMask")?.checked;

  const topGap = Number.isFinite(spacing) ? Math.max(0, Math.min(24, spacing)) : 6;
  target.style.cssText = `margin-top:${topGap}px;transition:opacity 150ms ease, color 150ms ease, filter 150ms ease;`;
  if (font && font !== "inherit") target.style.fontFamily = font;
  if (size && size !== "inherit") target.style.fontSize = size;
  if (lh && lh !== "inherit") target.style.lineHeight = lh;
  if (color) target.style.color = color;

  if (theme === "weakening" || theme === "opacity") target.style.opacity = "0.62";
  if (theme === "subtle" || theme === "grey") target.style.color = color || "#64748b";
  if (theme === "underline" || theme === "nativeUnderline") target.style.borderBottom = "2px solid #2558d4";
  if (theme === "dashed" || theme === "nativeDashed" || theme === "thinDashed") target.style.borderBottom = "1px dashed #2558d4";
  if (theme === "dotted" || theme === "nativeDotted") target.style.borderBottom = "2px dotted #71717a";
  if (theme === "wavy") target.style.textDecoration = "underline wavy #2558d4";
  if (theme === "quote" || theme === "blockquote") {
    target.style.borderLeft = "3px solid #2558d4";
    target.style.paddingLeft = "12px";
  }
  if (theme === "dashedBorder") {
    target.style.border = "1px dashed #94a3b8";
    target.style.padding = "6px 10px";
    target.style.borderRadius = "6px";
  }
  if (theme === "solidBorder") {
    target.style.border = "1px solid #94a3b8";
    target.style.padding = "6px 10px";
    target.style.borderRadius = "6px";
  }
  if (theme === "dividingLine") {
    target.style.borderTop = "1px dashed #94a3b8";
    target.style.paddingTop = "8px";
  }
  if (theme === "paper") {
    target.style.background = "#f7f4ea";
    target.style.padding = "8px 12px";
    target.style.borderRadius = "8px";
    target.style.color = color || "#18181b";
  }
  if (theme === "background") {
    target.style.background = "rgba(58, 102, 196, 0.08)";
    target.style.padding = "4px 8px";
    target.style.borderRadius = "4px";
  }
  if (theme === "highlight" || theme === "marker") target.style.background = "rgba(251, 218, 65, 0.45)";
  if (theme === "bold") target.style.fontWeight = "700";
  if (theme === "italic") target.style.fontStyle = "italic";
  if (mask || theme === "mask") target.style.filter = "blur(4px)";
  syncThemeSwatches();
}

function syncAllSegmentedControls() {
  document.querySelectorAll(".seg-control[data-bind]").forEach((group) => {
    const sel = document.getElementById(group.dataset.bind);
    if (!sel) return;
    const val = sel.value;
    group.querySelectorAll("button[data-val]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.val === val);
    });
  });
}

function initSegmentedControls() {
  document.querySelectorAll(".seg-control[data-bind]").forEach((group) => {
    if (group.dataset.segWired === "1") return;
    group.dataset.segWired = "1";
    const sel = document.getElementById(group.dataset.bind);
    if (!sel) return;
    group.querySelectorAll("button[data-val]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (sel.value === btn.dataset.val) return;
        sel.value = btn.dataset.val;
        syncAllSegmentedControls();
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      });
    });
  });
}

const JSON_TEXTAREA_IDS = new Set([
  "customSiteRules",
  "modeByUrlJson",
  "modeByLangJson",
  "themePatternsJson",
  "selectionVoicesJson",
  "pHeadersJson",
]);

const AUTO_SAVE_IGNORE_IDS = new Set([
  "navSearch",
  "providerEditSel",
  "translationColorPicker",
  "codexAuthJsonInput",
  "newExpertName",
  "newExpertMatches",
  "newExpertPrompt",
  "newGlossaryName",
  "newGlossaryMatches",
  "newGlossaryCsv",
  "glossaryCsvFile",
  "exportIncludeTerms",
  "exportIncludeSecrets",
  "cryptoPass",
  "importFile",
]);

function hydrateSimpleFieldsFromConfig(cfg) {
  document.getElementById("uiLanguageSel").value = cfg.uiLanguage || "auto";
  document.getElementById("activeProviderSel").value = cfg.activeProvider || "google-free";
  document.getElementById("targetLangSel").value = cfg.targetLanguage || "zh-CN";
  document.getElementById("themeSel").value = cfg.theme || "default";
  document.getElementById("modeSel").value = cfg.translationMode || "dual";
  document.getElementById("areaSel").value = cfg.translationArea || "all";
  document.getElementById("posSel").value = cfg.translationPosition || "after";
  document.getElementById("translationMask").checked = Boolean(cfg.translationMask);
  document.getElementById("showFloatingBall").checked = cfg.showFloatingBall !== false;
  document.getElementById("autoDomains").value = (cfg.autoTranslateDomains || []).join("\n");
  document.getElementById("blockUrls").value = (cfg.userBlockUrls || []).join("\n");
  document.getElementById("floatBallBlockUrls").value = (cfg.floatBallBlockUrls || []).join("\n");
  const inputTargetSel = document.getElementById("inputTargetLangSel");
  if (inputTargetSel && cfg.inputTargetLanguage) inputTargetSel.value = cfg.inputTargetLanguage;
  syncAllSegmentedControls();
  updateThemePreview();
}

async function init() {
  const nav = setupNavigation();
  config = await rpc("getConfig");
  setUiLocaleOverride(config.uiLanguage);
  applyI18nToDom(document);
  document.title = t("options.title");
  nav.refreshActiveHeading();

  // Populate dynamic extension version from manifest.json
  const version = globalThis.chrome?.runtime?.getManifest?.()?.version || "1.0.0";
  const sideVer = document.querySelector(".brand .ver");
  if (sideVer) sideVer.textContent = `v${version}`;
  const aboutHeading = document.querySelector("#sec-about h2");
  if (aboutHeading) aboutHeading.textContent = `Open Translate v${version}`;

  let providersCtrl;
  let expertsCtrl;

  let lastLocalSaveCompletedAt = 0;

  function scheduleAutoSave(immediate = false, warningMsg = "") {
    clearTimeout(autoSaveTimer);
    if (immediate) {
      autoSaveTimer = null;
      saveAll(warningMsg);
      return;
    }
    autoSaveTimer = setTimeout(() => {
      autoSaveTimer = null;
      saveAll(warningMsg);
    }, 300);
  }

  function saveAll(extraWarning = "") {
    const run = async () => {
      providersCtrl.captureProviderForm();

      const jsonWarnings = [];
      if (extraWarning) jsonWarnings.push(extraWarning);
      const rawCustomRules = document.getElementById("customSiteRules").value.trim();
      let customSiteRules = config.customSiteRules || [];
      if (!rawCustomRules) {
        customSiteRules = [];
      } else {
        const valRes = await rpc("validateRules", { rules: rawCustomRules }).catch((e) => ({ ok: false, errors: [e.message] }));
        if (valRes?.ok) {
          const parsed = JSON.parse(rawCustomRules);
          customSiteRules = Array.isArray(parsed) ? parsed : [parsed];
        } else {
          jsonWarnings.push(`自定义规则无效（已保留原值）：${(valRes?.errors || []).join("; ")}`);
        }
      }

      const modeUrlParsed = parseJsonOrFallback(document.getElementById("modeByUrlJson").value, {}, "按网址模式 JSON");
      const modeLangParsed = parseJsonOrFallback(document.getElementById("modeByLangJson").value, {}, "按语种模式 JSON");
      const themePatParsed = parseJsonOrFallback(document.getElementById("themePatternsJson").value, {}, "按网址主题 JSON");
      const voicesParsed = parseJsonOrFallback(document.getElementById("selectionVoicesJson").value, {}, "TTS 语音 JSON");
      for (const chk of [modeUrlParsed, modeLangParsed, themePatParsed, voicesParsed]) {
        if (!chk.ok) jsonWarnings.push(chk.error);
      }

      const uiLang = document.getElementById("uiLanguageSel").value || "auto";
      setUiLocaleOverride(uiLang);
      applyI18nToDom(document);
      document.title = t("options.title");
      nav.refreshActiveHeading();

      const selEnabled = document.getElementById("enableSelectionTranslate").checked;
      const selStyle = document.getElementById("selectionTriggerSel").value || "icon-click";
      const rawTrans = Number(document.getElementById("floatBallTransparency").value);

      // Scoped patch (excludes customExperts / glossaries / builtinGlossaryEnabled so concurrent SidePanel/sub-module saves aren't clobbered)
      const patch = {
        uiLanguage: uiLang,
        enabled: document.getElementById("masterEnabled").checked,
        activeProvider: document.getElementById("activeProviderSel").value,
        providers: config.providers,
        sceneServices: {
          webpage: document.getElementById("sceneWebpageSel").value,
          mouseHover: document.getElementById("sceneHoverSel").value,
          selection: document.getElementById("sceneSelectionSel").value,
          screenshotArea: document.getElementById("sceneAreaSel").value,
          inputBox: document.getElementById("sceneInputSel").value,
        },
        targetLanguage: document.getElementById("targetLangSel").value,
        theme: document.getElementById("themeSel").value,
        translationMode: document.getElementById("modeSel").value,
        translationArea: document.getElementById("areaSel").value,
        translationPosition: document.getElementById("posSel").value,
        translationFont: document.getElementById("translationFont").value.trim() || "inherit",
        translationFontSize: document.getElementById("translationFontSize").value.trim() || "inherit",
        translationColor: document.getElementById("translationColor").value.trim(),
        translationLineHeight: document.getElementById("translationLineHeight").value.trim() || "inherit",
        translationSpacing: Math.max(0, Math.min(24, Number(document.getElementById("spacingInput").value) || 0)),
        lineBreakMaxTextCount: Math.max(0, Number(document.getElementById("lineBreakMaxTextCount").value) || 0),
        translationMask: document.getElementById("translationMask").checked,
        enableEditTranslation: document.getElementById("enableEditTranslation").checked,
        autoTranslateSameSite: document.getElementById("autoTranslateSameSite").checked,
        tempTranslateDomainMinutes: Math.max(0, Math.min(1440, Number(document.getElementById("tempTranslateDomainMinutes").value) || 0)),
        translateToPageEndImmediately: document.getElementById("translateToPageEndImmediately").checked,
        immediateConcurrency: Math.max(1, Math.min(8, Number(document.getElementById("immediateConcurrency").value) || 4)),
        enablePreLineTranslation: document.getElementById("enablePreLineTranslation").checked,
        enableRichInlineTags: document.getElementById("enableRichInlineTags").checked,
        enableSearchEnhancement: document.getElementById("enableSearchEnhancement").checked,
        enableCache: document.getElementById("enableCache").checked,
        showFloatingBall: document.getElementById("showFloatingBall").checked,
        floatBallPosition: document.getElementById("floatBallPosition").value || "right",
        floatBallTransparency: Number.isFinite(rawTrans) ? rawTrans : 30,
        floatBallBlockUrls: linesToArray(document.getElementById("floatBallBlockUrls").value),
        enableHoverTranslate: document.getElementById("enableHoverTranslate").checked,
        hoverModifierKey: document.getElementById("hoverKey").value,
        hoverDirectMode: document.getElementById("hoverDirectMode").checked,
        selectionTriggerMode: selEnabled ? selStyle : "off",
        selectionMode: selEnabled ? (selStyle === "direct" ? "direct" : "icon") : "off",
        selectionDictionary: document.getElementById("selectionDictionary").checked,
        selectionAutoRead: document.getElementById("selectionAutoRead").checked,
        selectionSitePatterns: linesToArray(document.getElementById("selectionSitePatterns").value),
        selectionBlockUrls: linesToArray(document.getElementById("selectionBlockUrls").value),
        selectionVoices: voicesParsed.ok ? voicesParsed.value : (config.selectionVoices || {}),
        enableScreenshotArea: document.getElementById("enableScreenshotArea").checked,
        screenshotHoldKey: (document.getElementById("screenshotHoldKey").value.trim() || "z")[0].toLowerCase(),
        enableInputTranslation: document.getElementById("enableInputTranslation").checked,
        enableTripleSpaceInput: document.getElementById("enableTripleSpaceInput").checked,
        inputTargetLanguage: document.getElementById("inputTargetLangSel").value,
        inputMode: document.getElementById("inputTriggerModeSel").value || "both",
        inputTranslationMode: document.getElementById("inputModeSel").value,
        inputStartingKey: document.getElementById("inputStartingKey").value.trim() || "//",
        inputTrailingTriggerTimes: Math.max(2, Math.min(5, Number(document.getElementById("inputTrailingTimes").value) || 3)),
        inputConfirmLength: Math.max(0, Number(document.getElementById("inputConfirmLength").value) || 0),
        inputShowTargetBar: document.getElementById("inputShowTargetBar").checked,
        enableEnToZhInputTargetLang: document.getElementById("enableEnToZhInput").checked,
        inputBlockUrls: linesToArray(document.getElementById("inputBlockUrls").value),
        activeExpertId: document.getElementById("activeExpertSel").value,
        aiRefined: {
          enabled: document.getElementById("aiRefinedEnabled").checked,
          enableArticleTerminology: document.getElementById("aiRefinedTerms").checked,
          showExtractionResults: true,
          showHighlights: document.getElementById("aiRefinedHighlights").checked,
        },
        autoTranslateDomains: linesToArray(document.getElementById("autoDomains").value),
        userBlockUrls: linesToArray(document.getElementById("blockUrls").value),
        dualModeDomains: linesToArray(document.getElementById("dualDomains").value),
        translationOnlyDomains: linesToArray(document.getElementById("onlyDomains").value),
        wholePageDomains: linesToArray(document.getElementById("wholePageDomains").value),
        mainAreaDomains: linesToArray(document.getElementById("mainAreaDomains").value),
        alwaysTranslateLangs: csvToArray(document.getElementById("alwaysTranslateLangs").value),
        neverTranslateLangs: csvToArray(document.getElementById("neverTranslateLangs").value),
        translationLanguagePairs: parsePairsInput(document.getElementById("translationLanguagePairs").value),
        translationModeUrlPattern: modeUrlParsed.ok ? modeUrlParsed.value : (config.translationModeUrlPattern || {}),
        translationModeLanguagePattern: modeLangParsed.ok ? modeLangParsed.value : (config.translationModeLanguagePattern || {}),
        translationThemePatterns: themePatParsed.ok ? themePatParsed.value : (config.translationThemePatterns || {}),
        customSiteRules,
        remoteRules: {
          ...(config.remoteRules || {}),
          enabled: document.getElementById("remoteRulesEnabled").checked,
          url: document.getElementById("remoteRulesUrl").value.trim(),
          refreshHours: Math.max(1, Number(document.getElementById("remoteRulesHours").value) || 24),
        },
        localShortcuts: {
          toggleTranslatePage: document.getElementById("scTogglePage").value.trim(),
          toggleTranslationMode: document.getElementById("scToggleMode").value.trim(),
          toggleTranslationArea: document.getElementById("scToggleArea").value.trim(),
          toggleTranslationMask: document.getElementById("scToggleMask").value.trim(),
          toggleImmediateEnd: document.getElementById("scImmediateEnd").value.trim(),
          toggleHoverDirect: document.getElementById("scHoverDirect").value.trim(),
          screenshotAreaTranslate: document.getElementById("scScreenshot").value.trim(),
          translateInputBox: document.getElementById("scInputBox").value.trim(),
          searchBilingual: document.getElementById("scSearchBilingual").value.trim(),
          toggleSidePanel: document.getElementById("scSidePanel").value.trim(),
        },
        enablePiiMasking: document.getElementById("enablePiiMasking").checked,
        debug: document.getElementById("debugMode").checked,
        customGlobalCss: document.getElementById("customGlobalCss").value,
      };

      isSavingLocally = true;
      try {
        config = await rpc("saveConfig", patch);
        updateThemePreview();
        if (jsonWarnings.length) {
          flashStatus(`其他设置已保存；${jsonWarnings[0]}`, true);
        } else {
          flashStatus("已自动保存");
        }
      } catch (err) {
        flashStatus(`保存失败：${err.message}`, true);
      } finally {
        lastLocalSaveCompletedAt = Date.now();
        isSavingLocally = false;
      }
    };
    const next = saveInFlight.then(run, run);
    saveInFlight = next.catch(() => {});
    return next;
  }

  setupShortcutRecorders(scheduleAutoSave);

  providersCtrl = createProvidersController({
    getConfig: () => config,
    setConfig: (c) => { config = c; },
    flashStatus,
    scheduleAutoSave,
    saveAll,
  });
  expertsCtrl = createExpertsController({
    getConfig: () => config,
    setConfig: (c) => { config = c; },
    populateSelect,
    flashStatus,
  });
  const backupCtrl = createBackupController({ saveAll, flashStatus });

  const providerOpts = Object.entries(config.providers || {}).map(([id, p]) => ({ value: id, label: p.name || id }));
  const fallbackOpts = [{ value: "", label: "不启用备用服务" }, ...providerOpts];
  const sceneOpts = [{ value: "inherit", label: "跟随全局默认服务" }, ...providerOpts];
  const langOpts = LANGUAGES.map((l) => ({ value: l.code, label: l.label }));
  const themeOpts = THEMES.map((th) => ({ value: th.id, label: th.label }));

  populateSelect("activeProviderSel", providerOpts, config.activeProvider);
  populateSelect("providerEditSel", providerOpts, config.activeProvider);
  populateSelect("pFallbackSel", fallbackOpts, "");
  populateSelect("sceneWebpageSel", sceneOpts, config.sceneServices?.webpage || "inherit");
  populateSelect("sceneHoverSel", sceneOpts, config.sceneServices?.mouseHover || "inherit");
  populateSelect("sceneSelectionSel", sceneOpts, config.sceneServices?.selection || "inherit");
  populateSelect("sceneAreaSel", sceneOpts, config.sceneServices?.screenshotArea || "inherit");
  populateSelect("sceneInputSel", sceneOpts, config.sceneServices?.inputBox || "inherit");
  populateSelect("targetLangSel", langOpts, config.targetLanguage);
  populateSelect("inputTargetLangSel", langOpts, config.inputTargetLanguage || "en");
  populateSelect("themeSel", themeOpts, config.theme || "default");

  providersCtrl.loadProviderForm(config.activeProvider);

  document.getElementById("uiLanguageSel").value = config.uiLanguage || "auto";
  document.getElementById("modeSel").value = config.translationMode || "dual";
  document.getElementById("areaSel").value = config.translationArea || "all";
  document.getElementById("posSel").value = config.translationPosition || "after";
  document.getElementById("translationFont").value = config.translationFont || "inherit";
  document.getElementById("translationFontSize").value = config.translationFontSize || "inherit";
  document.getElementById("translationColor").value = config.translationColor || "";
  document.getElementById("translationLineHeight").value = config.translationLineHeight || "inherit";
  document.getElementById("spacingInput").value = config.translationSpacing ?? 8;
  document.getElementById("lineBreakMaxTextCount").value = config.lineBreakMaxTextCount ?? 0;
  document.getElementById("translationMask").checked = Boolean(config.translationMask);
  document.getElementById("enableEditTranslation").checked = config.enableEditTranslation !== false;
  document.getElementById("autoTranslateSameSite").checked = config.autoTranslateSameSite !== false;
  document.getElementById("tempTranslateDomainMinutes").value = config.tempTranslateDomainMinutes ?? 0;
  document.getElementById("translateToPageEndImmediately").checked = Boolean(config.translateToPageEndImmediately);
  document.getElementById("immediateConcurrency").value = config.immediateConcurrency ?? 4;
  document.getElementById("enablePreLineTranslation").checked = config.enablePreLineTranslation !== false;
  document.getElementById("enableRichInlineTags").checked = config.enableRichInlineTags !== false;
  document.getElementById("enableSearchEnhancement").checked = Boolean(config.enableSearchEnhancement);
  document.getElementById("enableCache").checked = config.enableCache !== false;

  document.getElementById("showFloatingBall").checked = config.showFloatingBall !== false;
  document.getElementById("floatBallPosition").value = config.floatBallPosition || "right";
  const transSlider = document.getElementById("floatBallTransparency");
  const transVal = document.getElementById("floatTransVal");
  const syncSliderFill = () => {
    const min = Number(transSlider.min) || 0;
    const max = Number(transSlider.max) || 75;
    const val = Number(transSlider.value) || 0;
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    transSlider.style.background = `linear-gradient(to right, var(--primary) 0%, var(--primary) ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
    transVal.textContent = String(val);
  };
  transSlider.value = config.floatBallTransparency ?? 30;
  syncSliderFill();
  transSlider.addEventListener("input", syncSliderFill);
  document.getElementById("floatBallBlockUrls").value = (config.floatBallBlockUrls || []).join("\n");

  document.getElementById("enableHoverTranslate").checked = config.enableHoverTranslate !== false;
  document.getElementById("hoverKey").value = config.hoverModifierKey || "Alt";
  document.getElementById("hoverDirectMode").checked = Boolean(config.hoverDirectMode);

  const selMode = config.selectionTriggerMode || config.selectionMode || "icon-click";
  document.getElementById("enableSelectionTranslate").checked = selMode !== "off";
  document.getElementById("selectionTriggerSel").value = selMode === "off" ? "icon-click" : selMode === "icon" ? "icon-click" : selMode;
  document.getElementById("selectionDictionary").checked = config.selectionDictionary !== false;
  document.getElementById("selectionAutoRead").checked = Boolean(config.selectionAutoRead);
  document.getElementById("selectionSitePatterns").value = (config.selectionSitePatterns || []).join("\n");
  document.getElementById("selectionBlockUrls").value = (config.selectionBlockUrls || []).join("\n");
  document.getElementById("selectionVoicesJson").value =
    config.selectionVoices && Object.keys(config.selectionVoices).length ? JSON.stringify(config.selectionVoices, null, 2) : "";

  document.getElementById("enableScreenshotArea").checked = config.enableScreenshotArea !== false;
  document.getElementById("screenshotHoldKey").value = config.screenshotHoldKey || "z";

  document.getElementById("enableInputTranslation").checked = config.enableInputTranslation !== false;
  document.getElementById("enableTripleSpaceInput").checked = config.enableTripleSpaceInput !== false;
  document.getElementById("inputTriggerModeSel").value = config.inputMode || "both";
  document.getElementById("inputModeSel").value = config.inputTranslationMode || "translation";
  document.getElementById("inputStartingKey").value = config.inputStartingKey || "//";
  document.getElementById("inputTrailingTimes").value = config.inputTrailingTriggerTimes || 3;
  document.getElementById("inputConfirmLength").value = config.inputConfirmLength ?? 200;
  document.getElementById("inputShowTargetBar").checked = config.inputShowTargetBar !== false;
  document.getElementById("enableEnToZhInput").checked = config.enableEnToZhInputTargetLang !== false;
  document.getElementById("inputBlockUrls").value = (config.inputBlockUrls || []).join("\n");

  document.getElementById("aiRefinedEnabled").checked = Boolean(config.aiRefined?.enabled);
  document.getElementById("aiRefinedTerms").checked = config.aiRefined?.enableArticleTerminology !== false;
  document.getElementById("aiRefinedHighlights").checked = config.aiRefined?.showHighlights !== false;

  document.getElementById("autoDomains").value = (config.autoTranslateDomains || []).join("\n");
  document.getElementById("blockUrls").value = (config.userBlockUrls || []).join("\n");
  document.getElementById("dualDomains").value = (config.dualModeDomains || []).join("\n");
  document.getElementById("onlyDomains").value = (config.translationOnlyDomains || []).join("\n");
  document.getElementById("wholePageDomains").value = (config.wholePageDomains || []).join("\n");
  document.getElementById("mainAreaDomains").value = (config.mainAreaDomains || []).join("\n");
  document.getElementById("alwaysTranslateLangs").value = (config.alwaysTranslateLangs || []).join(", ");
  document.getElementById("neverTranslateLangs").value = (config.neverTranslateLangs || []).join(", ");
  document.getElementById("translationLanguagePairs").value = formatPairsInput(config.translationLanguagePairs);
  document.getElementById("modeByUrlJson").value =
    config.translationModeUrlPattern && Object.keys(config.translationModeUrlPattern).length
      ? JSON.stringify(config.translationModeUrlPattern, null, 2) : "";
  document.getElementById("modeByLangJson").value =
    config.translationModeLanguagePattern && Object.keys(config.translationModeLanguagePattern).length
      ? JSON.stringify(config.translationModeLanguagePattern, null, 2) : "";
  document.getElementById("themePatternsJson").value =
    config.translationThemePatterns && Object.keys(config.translationThemePatterns).length
      ? JSON.stringify(config.translationThemePatterns, null, 2) : "";
  document.getElementById("remoteRulesEnabled").checked = Boolean(config.remoteRules?.enabled);
  document.getElementById("remoteRulesUrl").value = config.remoteRules?.url || "";
  document.getElementById("remoteRulesHours").value = config.remoteRules?.refreshHours || 24;

  // Fetch full 660+ builtin rule summary from Service Worker (zero 230KB load in Options UI)
  const rulesSummary = await rpc("getBuiltinRulesSummary").catch(() => ({
    total: SITE_RULES.length,
    previewIds: SITE_RULES.slice(0, 24).map((r) => r.id),
  }));
  const previewList = (rulesSummary?.previewIds || []).join("、");
  document.getElementById("builtinRulesSummary").textContent =
    `已内置 ${rulesSummary.total} 个主流网站精准规则（包含 ${previewList} 等 ${rulesSummary.total} 项）：`;
  document.getElementById("customSiteRules").value =
    config.customSiteRules?.length ? JSON.stringify(config.customSiteRules, null, 2) : "";

  document.getElementById("scTogglePage").value = config.localShortcuts?.toggleTranslatePage ?? "Alt+Q";
  document.getElementById("scToggleMode").value = config.localShortcuts?.toggleTranslationMode ?? "Alt+T";
  document.getElementById("scToggleArea").value = config.localShortcuts?.toggleTranslationArea ?? "Alt+W";
  document.getElementById("scToggleMask").value = config.localShortcuts?.toggleTranslationMask ?? "Alt+M";
  document.getElementById("scImmediateEnd").value = config.localShortcuts?.toggleImmediateEnd ?? "Alt+Shift+Q";
  document.getElementById("scHoverDirect").value = config.localShortcuts?.toggleHoverDirect ?? "Alt+H";
  document.getElementById("scScreenshot").value = config.localShortcuts?.screenshotAreaTranslate ?? "Alt+X";
  document.getElementById("scInputBox").value = config.localShortcuts?.translateInputBox ?? "Alt+U";
  document.getElementById("scSearchBilingual").value = config.localShortcuts?.searchBilingual ?? "Alt+S";
  document.getElementById("scSidePanel").value = config.localShortcuts?.toggleSidePanel ?? "Alt+E";

  document.getElementById("masterEnabled").checked = config.enabled !== false;
  document.getElementById("enablePiiMasking").checked = Boolean(config.enablePiiMasking);
  document.getElementById("debugMode").checked = Boolean(config.debug);
  document.getElementById("customGlobalCss").value = config.customGlobalCss || "";

  initSegmentedControls();
  syncAllSegmentedControls();

  document.querySelectorAll("#themeSwatches .theme-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sel = document.getElementById("themeSel");
      if (!sel || sel.value === btn.dataset.theme) return;
      sel.value = btn.dataset.theme;
      updateThemePreview();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  const colorText = document.getElementById("translationColor");
  const colorPicker = document.getElementById("translationColorPicker");
  const syncColorPicker = () => {
    const v = colorText?.value.trim() || "";
    if (colorPicker && /^#[0-9a-fA-F]{6}$/.test(v)) colorPicker.value = v;
  };
  syncColorPicker();
  colorPicker?.addEventListener("input", () => {
    colorText.value = colorPicker.value;
    updateThemePreview();
    colorText.dispatchEvent(new Event("input", { bubbles: true }));
  });
  ["themeSel", "translationFont", "translationFontSize", "translationColor", "translationLineHeight", "spacingInput", "translationMask"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("input", () => {
      if (id === "translationColor") syncColorPicker();
      updateThemePreview();
    });
    el.addEventListener("change", updateThemePreview);
  });

  updateThemePreview();
  expertsCtrl.renderExperts();
  expertsCtrl.renderGlossaries();

  const bindEl = (el) => {
    if (!el || AUTO_SAVE_IGNORE_IDS.has(el.id)) return;
    if (el.dataset.bgId || el.dataset.cgToggle !== undefined) return;
    if (el.classList.contains("recorder")) return;
    const tag = el.tagName;
    const type = (el.type || "").toLowerCase();
    if (JSON_TEXTAREA_IDS.has(el.id)) {
      el.addEventListener("change", () => scheduleAutoSave(true));
    } else if (tag === "SELECT" || type === "checkbox" || type === "radio") {
      el.addEventListener("change", () => scheduleAutoSave(true));
    } else if (type === "range") {
      el.addEventListener("input", () => scheduleAutoSave(false));
      el.addEventListener("change", () => scheduleAutoSave(true));
    } else {
      el.addEventListener("input", () => scheduleAutoSave(false));
      el.addEventListener("change", () => scheduleAutoSave(true));
    }
  };
  document.querySelectorAll("aside .nav-switch input, main input, main select, main textarea").forEach(bindEl);

  providersCtrl.bindEvents();
  expertsCtrl.bindEvents();
  backupCtrl.bindEvents();

  // Flush any pending debounced edits when leaving or closing the Options tab
  const flushPendingSave = () => {
    if (autoSaveTimer !== null) {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
      saveAll();
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingSave();
  });
  window.addEventListener("pagehide", flushPendingSave);

  // Live cross-page sync when Popup, SidePanel, or Content Script updates config
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[CONFIG_STORAGE_KEY]) return;
    if (isSavingLocally || Date.now() - lastLocalSaveCompletedAt < 400) return;
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue);
    setUiLocaleOverride(config.uiLanguage);
    applyI18nToDom(document);
    nav.refreshActiveHeading();
    hydrateSimpleFieldsFromConfig(config);
    expertsCtrl.renderExperts();
    expertsCtrl.renderGlossaries();
  });

  await backupCtrl.refreshDiagnostics();
}

init().catch((err) => {
  flashStatus(`初始化失败：${err.message}`, true);
});
