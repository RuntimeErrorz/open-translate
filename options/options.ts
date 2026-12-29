/**
 * Open Translate — Options Page Main Orchestrator (zero-build native ESM).
 * Delegates feature domains to `providers-ui.js`, `experts-ui.js`, and `backup-ui.js`,
 * synchronizes external Popup/SidePanel changes via `chrome.storage.onChanged`,
 * applies 4-locale i18n, and dynamically displays manifest version.
 */

import { CONFIG_STORAGE_KEY, LANGUAGES, SITE_RULES, THEMES, mergeConfig } from "../shared/constants.ts";
import { validateSiteRules } from "../shared/site-rules-core.ts";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.ts";
import { rpc } from "../shared/rpc.ts";
import type { OpenTranslateConfig, ProviderConfig, SiteRule } from "../shared/types.ts";
import { $id, $input, $select, $textarea, csvToArray, errMsg, linesToArray, populateSelect } from "../shared/ui-utils.ts";
import { createProvidersController } from "./providers-ui.ts";
import { createExpertsController } from "./experts-ui.ts";
import { createBackupController } from "./backup-ui.ts";

interface LanguagePair {
  from: string;
  to: string;
}

type ParseJsonResult<T> = { ok: true; value: T } | { ok: false; error: string };

interface BuiltinRulesSummary {
  total: number;
  previewIds: string[];
}

let config!: OpenTranslateConfig;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
let statusTimer: ReturnType<typeof setTimeout> | null = null;
let saveInFlight: Promise<void> = Promise.resolve();
let isSavingLocally = false;

function parsePairsInput(text: string): LanguagePair[] {
  return csvToArray(text)
    .map((token): LanguagePair | null => {
      const parts = token.split(/->|→|:/).map((s) => s.trim());
      return parts.length >= 2 ? { from: parts[0], to: parts[1] } : null;
    })
    .filter((pair): pair is LanguagePair => pair !== null);
}

function formatPairsInput(pairs: readonly Partial<LanguagePair>[] = []): string {
  return (Array.isArray(pairs) ? pairs : [])
    .map((p) => (p?.from && p?.to ? `${p.from}->${p.to}` : ""))
    .filter(Boolean)
    .join(", ");
}

function parseJsonOrFallback<T>(raw: string, fallback: T, label: string): ParseJsonResult<T> {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, value: fallback };
  try {
    const parsed = JSON.parse(s) as T;
    return { ok: true, value: parsed };
  } catch (err: unknown) {
    return { ok: false, error: `${label}: ${errMsg(err)}` };
  }
}

function flashStatus(msg: string, isErr = false): void {
  const el = document.getElementById("saveMsg");
  if (!el) return;
  el.style.color = isErr ? "var(--danger, #dc2626)" : "var(--ok, #059669)";
  el.textContent = msg;
  if (statusTimer !== null) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    if (el.textContent === msg) el.textContent = "";
  }, isErr ? 4500 : 1800);
}

const INVALID_SHORTCUT_KEYS = new Set([
  "Control", "Alt", "Shift", "Meta", "AltGraph",
  "CapsLock", "NumLock", "ScrollLock", "Dead", "Process", "Unidentified",
]);

function formatKeyCombo(ev: KeyboardEvent): string | null {
  const mods: string[] = [];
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

function setupNavigation(): { refreshActiveHeading: () => void } {
  const navItems = Array.from(document.querySelectorAll<HTMLElement>(".nav-item"));
  const sections = Array.from(document.querySelectorAll<HTMLElement>(".section"));
  const heading = $id("pageHeading");
  const searchInput = $input("navSearch");

  function activate(secId: string): void {
    navItems.forEach((b) => {
      const isActive = b.dataset.sec === secId;
      b.classList.toggle("active", isActive);
      const row = b.closest(".nav-row");
      if (row) row.classList.toggle("active", isActive);
    });
    sections.forEach((s) => s.classList.toggle("active", s.id === `sec-${secId}`));
    const activeBtn = navItems.find((b) => b.dataset.sec === secId);
    if (activeBtn) {
      heading.textContent = (activeBtn.querySelector(".nav-label")?.textContent || activeBtn.textContent || "").trim();
    }
  }

  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      activate(btn.dataset.sec || "");
    });
  });

  document.addEventListener("keydown", (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && typeof ev.key === "string" && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    const groups = Array.from(document.querySelectorAll<HTMLElement>(".nav-group"));
    if (!q) {
      navItems.forEach((b) => {
        const container = (b.closest(".nav-row") as HTMLElement | null) || b;
        container.style.display = "flex";
      });
      groups.forEach((g) => (g.style.display = ""));
      return;
    }
    let firstMatch: string | null = null;
    for (const btn of navItems) {
      const sec = document.getElementById(`sec-${btn.dataset.sec}`);
      const hay = `${btn.textContent} ${sec?.dataset.keywords || ""}`.toLowerCase();
      const matched = hay.includes(q);
      const container = (btn.closest(".nav-row") as HTMLElement | null) || btn;
      container.style.display = matched ? "flex" : "none";
      if (matched && !firstMatch) firstMatch = btn.dataset.sec || null;
    }
    for (const g of groups) {
      const hasVisible = Array.from(g.querySelectorAll<HTMLElement>(".nav-item")).some((item) => {
        const container = (item.closest(".nav-row") as HTMLElement | null) || item;
        return container.style.display !== "none";
      });
      g.style.display = hasVisible ? "" : "none";
    }
    if (firstMatch) activate(firstMatch);
  });

  return {
    refreshActiveHeading(): void {
      const activeBtn = navItems.find((b) => b.classList.contains("active"));
      if (activeBtn) {
        heading.textContent = (activeBtn.querySelector(".nav-label")?.textContent || activeBtn.textContent || "").trim();
      }
    },
  };
}

function setupShortcutRecorders(scheduleAutoSave: (immediate?: boolean, warningMsg?: string) => void): void {
  const recorders = Array.from(document.querySelectorAll<HTMLInputElement>(".recorder"));
  recorders.forEach((input) => {
    const startRecording = (): void => {
      if (input.classList.contains("recording")) return;
      input.classList.add("recording");
      const prev = input.value;
      input.value = "请按下组合键…";

      const onKey = (ev: KeyboardEvent): void => {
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

      const onBlur = (): void => {
        if (input.value === "请按下组合键…") input.value = prev;
        cleanup();
      };

      const cleanup = (): void => {
        input.classList.remove("recording");
        window.removeEventListener("keydown", onKey, true);
        input.removeEventListener("blur", onBlur);
      };

      window.addEventListener("keydown", onKey, true);
      input.addEventListener("blur", onBlur);
    };

    input.addEventListener("click", startRecording);
    input.addEventListener("keydown", (ev: KeyboardEvent) => {
      if (!input.classList.contains("recording") && (ev.key === "Enter" || ev.key === " ")) {
        ev.preventDefault();
        startRecording();
      }
    });
  });
}

function syncThemeSwatches(): void {
  const cur = (document.getElementById("themeSel") as HTMLSelectElement | null)?.value || "default";
  document.querySelectorAll<HTMLElement>("#themeSwatches .theme-swatch-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === cur);
  });
}

function updateThemePreview(): void {
  const target = document.getElementById("themePreviewTarget");
  if (!target) return;
  const theme = (document.getElementById("themeSel") as HTMLSelectElement | null)?.value || "default";
  const color = (document.getElementById("translationColor") as HTMLInputElement | null)?.value.trim();
  const font = (document.getElementById("translationFont") as HTMLInputElement | HTMLSelectElement | null)?.value.trim();
  const size = (document.getElementById("translationFontSize") as HTMLInputElement | HTMLSelectElement | null)?.value.trim();
  const lh = (document.getElementById("translationLineHeight") as HTMLInputElement | HTMLSelectElement | null)?.value.trim();
  const spacing = Number((document.getElementById("spacingInput") as HTMLInputElement | null)?.value);
  const mask = (document.getElementById("translationMask") as HTMLInputElement | null)?.checked;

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

function syncAllSegmentedControls(): void {
  document.querySelectorAll<HTMLElement>(".seg-control[data-bind]").forEach((group) => {
    const bindId = group.dataset.bind;
    const sel = bindId ? (document.getElementById(bindId) as HTMLSelectElement | null) : null;
    if (!sel) return;
    const val = sel.value;
    group.querySelectorAll<HTMLElement>("button[data-val]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.val === val);
    });
  });
}

function initSegmentedControls(): void {
  document.querySelectorAll<HTMLElement>(".seg-control[data-bind]").forEach((group) => {
    if (group.dataset.segWired === "1") return;
    group.dataset.segWired = "1";
    const bindId = group.dataset.bind;
    const sel = bindId ? (document.getElementById(bindId) as HTMLSelectElement | null) : null;
    if (!sel) return;
    group.querySelectorAll<HTMLElement>("button[data-val]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextVal = btn.dataset.val ?? "";
        if (sel.value === nextVal) return;
        sel.value = nextVal;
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

function hydrateSimpleFieldsFromConfig(cfg: OpenTranslateConfig): void {
  const activeEl = document.activeElement;
  const setVal = (id: string, val: unknown): void => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    if (el && el !== activeEl) el.value = String(val ?? "");
  };
  const setChecked = (id: string, checked: unknown): void => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (el && el !== activeEl) el.checked = Boolean(checked);
  };

  setVal("uiLanguageSel", cfg.uiLanguage || "auto");
  setVal("activeProviderSel", cfg.activeProvider || "google-free");
  setVal("targetLangSel", cfg.targetLanguage || "zh-CN");
  setVal("themeSel", cfg.theme || "default");
  setVal("modeSel", cfg.translationMode || "dual");
  setVal("areaSel", cfg.translationArea || "all");
  setVal("posSel", cfg.translationPosition || "after");
  setChecked("masterEnabled", cfg.enabled !== false);
  setChecked("translationMask", cfg.translationMask);
  setChecked("showFloatingBall", cfg.showFloatingBall !== false);
  setChecked("enableHoverTranslate", cfg.enableHoverTranslate !== false);
  const syncedSelMode = String(cfg.selectionTriggerMode || cfg.selectionMode || "icon-click");
  setChecked("enableSelectionTranslate", syncedSelMode !== "off");
  setChecked("enableScreenshotArea", cfg.enableScreenshotArea !== false);
  setChecked("enableInputTranslation", cfg.enableInputTranslation !== false);
  setVal("autoDomains", ((cfg.autoTranslateDomains as string[] | undefined) || []).join("\n"));
  setVal("blockUrls", ((cfg.userBlockUrls as string[] | undefined) || []).join("\n"));
  setVal("dualDomains", ((cfg.dualModeDomains as string[] | undefined) || []).join("\n"));
  setVal("onlyDomains", ((cfg.translationOnlyDomains as string[] | undefined) || []).join("\n"));
  setVal("wholePageDomains", ((cfg.wholePageDomains as string[] | undefined) || []).join("\n"));
  setVal("mainAreaDomains", ((cfg.mainAreaDomains as string[] | undefined) || []).join("\n"));
  setVal("floatBallBlockUrls", ((cfg.floatBallBlockUrls as string[] | undefined) || []).join("\n"));
  if (cfg.inputTargetLanguage) setVal("inputTargetLangSel", cfg.inputTargetLanguage);
  syncAllSegmentedControls();
  updateThemePreview();
}

async function init(): Promise<void> {
  const nav = setupNavigation();
  config = await rpc<OpenTranslateConfig>("getConfig");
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

  let providersCtrl!: ReturnType<typeof createProvidersController>;
  let expertsCtrl!: ReturnType<typeof createExpertsController>;

  let lastLocalSaveCompletedAt = 0;

  function scheduleAutoSave(immediate = false, warningMsg = ""): void {
    if (autoSaveTimer !== null) clearTimeout(autoSaveTimer);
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

  function saveAll(extraWarning = "", providerOverrides: Record<string, ProviderConfig> | null = null): Promise<void> {
    const run = async (): Promise<void> => {
      const nextProviders = structuredClone(config.providers || {});
      if (providerOverrides && typeof providerOverrides === "object") {
        for (const [pid, pval] of Object.entries(providerOverrides)) {
          nextProviders[pid] = structuredClone(pval);
        }
      }
      const captureRes = providersCtrl.captureProviderForm(undefined, nextProviders);

      const jsonWarnings: string[] = [];
      if (extraWarning) jsonWarnings.push(extraWarning);
      if (captureRes?.warning) jsonWarnings.push(captureRes.warning);

      const rawCustomRules = $textarea("customSiteRules").value.trim();
      let customSiteRules: SiteRule[] = config.customSiteRules || [];
      if (!rawCustomRules) {
        customSiteRules = [];
      } else {
        const valRes = validateSiteRules(rawCustomRules);
        if (valRes?.ok) {
          const parsed = JSON.parse(rawCustomRules) as SiteRule | SiteRule[];
          customSiteRules = Array.isArray(parsed) ? parsed : [parsed];
        } else {
          jsonWarnings.push(`自定义规则无效（已保留原值）：${(valRes?.errors || []).join("; ")}`);
        }
      }

      const modeUrlParsed = parseJsonOrFallback<Record<string, unknown>>($textarea("modeByUrlJson").value, {}, "按网址模式 JSON");
      const modeLangParsed = parseJsonOrFallback<Record<string, unknown>>($textarea("modeByLangJson").value, {}, "按语种模式 JSON");
      const themePatParsed = parseJsonOrFallback<Record<string, unknown>>($textarea("themePatternsJson").value, {}, "按网址主题 JSON");
      const voicesParsed = parseJsonOrFallback<Record<string, unknown>>($textarea("selectionVoicesJson").value, {}, "TTS 语音 JSON");
      for (const chk of [modeUrlParsed, modeLangParsed, themePatParsed, voicesParsed]) {
        if (!chk.ok) jsonWarnings.push(chk.error);
      }

      const rawHoldKey = $input("screenshotHoldKey").value.trim();
      let screenshotHoldKey = "z";
      if (rawHoldKey) {
        if (/^[a-z]$/i.test(rawHoldKey)) {
          screenshotHoldKey = rawHoldKey.toLowerCase();
        } else {
          screenshotHoldKey = /^[a-z]$/i.test(String(config.screenshotHoldKey || ""))
            ? String(config.screenshotHoldKey).toLowerCase()
            : "z";
          jsonWarnings.push("圈选触发按键需为单个英文字母 a-z，已保留原值");
        }
      }

      const uiLang = $select("uiLanguageSel").value || "auto";
      setUiLocaleOverride(uiLang);
      applyI18nToDom(document);
      document.title = t("options.title");
      nav.refreshActiveHeading();

      const selEnabled = $input("enableSelectionTranslate").checked;
      const selStyle = $select("selectionTriggerSel").value || "icon-click";
      const rawTrans = Number($input("floatBallTransparency").value);

      // Scoped patch (excludes customExperts / glossaries / builtinGlossaryEnabled so concurrent SidePanel/sub-module saves aren't clobbered)
      const patch: Record<string, unknown> = {
        uiLanguage: uiLang,
        enabled: $input("masterEnabled").checked,
        activeProvider: $select("activeProviderSel").value,
        providers: nextProviders,
        sceneServices: {
          webpage: $select("sceneWebpageSel").value,
          mouseHover: $select("sceneHoverSel").value,
          selection: $select("sceneSelectionSel").value,
          screenshotArea: $select("sceneAreaSel").value,
          inputBox: $select("sceneInputSel").value,
        },
        targetLanguage: $select("targetLangSel").value,
        theme: $select("themeSel").value,
        translationMode: $select("modeSel").value,
        translationArea: $select("areaSel").value,
        translationPosition: $select("posSel").value,
        translationFont: $input("translationFont").value.trim() || "inherit",
        translationFontSize: $input("translationFontSize").value.trim() || "inherit",
        translationColor: $input("translationColor").value.trim(),
        translationLineHeight: $input("translationLineHeight").value.trim() || "inherit",
        translationSpacing: Math.max(0, Math.min(24, Number($input("spacingInput").value) || 0)),
        lineBreakMaxTextCount: Math.max(0, Number($input("lineBreakMaxTextCount").value) || 0),
        translationMask: $input("translationMask").checked,
        enableEditTranslation: $input("enableEditTranslation").checked,
        autoTranslateSameSite: $input("autoTranslateSameSite").checked,
        tempTranslateDomainMinutes: Math.max(0, Math.min(1440, Number($input("tempTranslateDomainMinutes").value) || 0)),
        translateToPageEndImmediately: $input("translateToPageEndImmediately").checked,
        immediateConcurrency: Math.max(1, Math.min(8, Number($input("immediateConcurrency").value) || 4)),
        enablePreLineTranslation: $input("enablePreLineTranslation").checked,
        enableRichInlineTags: $input("enableRichInlineTags").checked,
        enableSearchEnhancement: $input("enableSearchEnhancement").checked,
        enableCache: $input("enableCache").checked,
        showFloatingBall: $input("showFloatingBall").checked,
        floatBallPosition: $select("floatBallPosition").value || "right",
        floatBallTransparency: Number.isFinite(rawTrans) ? rawTrans : 30,
        floatBallBlockUrls: linesToArray($textarea("floatBallBlockUrls").value),
        enableHoverTranslate: $input("enableHoverTranslate").checked,
        hoverModifierKey: $select("hoverKey").value,
        hoverDirectMode: $input("hoverDirectMode").checked,
        selectionTriggerMode: selEnabled ? selStyle : "off",
        selectionMode: selEnabled ? (selStyle === "direct" ? "direct" : "icon") : "off",
        selectionDictionary: $input("selectionDictionary").checked,
        selectionAutoRead: $input("selectionAutoRead").checked,
        selectionSitePatterns: linesToArray($textarea("selectionSitePatterns").value),
        selectionBlockUrls: linesToArray($textarea("selectionBlockUrls").value),
        selectionVoices: voicesParsed.ok ? voicesParsed.value : (config.selectionVoices || {}),
        enableScreenshotArea: $input("enableScreenshotArea").checked,
        screenshotHoldKey,
        enableInputTranslation: $input("enableInputTranslation").checked,
        enableTripleSpaceInput: $input("enableTripleSpaceInput").checked,
        inputTargetLanguage: $select("inputTargetLangSel").value,
        inputMode: $select("inputTriggerModeSel").value || "both",
        inputTranslationMode: $select("inputModeSel").value,
        inputStartingKey: $input("inputStartingKey").value.trim() || "//",
        inputTrailingTriggerTimes: Math.max(2, Math.min(5, Number($input("inputTrailingTimes").value) || 3)),
        inputConfirmLength: Math.max(0, Number($input("inputConfirmLength").value) || 0),
        inputShowTargetBar: $input("inputShowTargetBar").checked,
        enableEnToZhInputTargetLang: $input("enableEnToZhInput").checked,
        inputBlockUrls: linesToArray($textarea("inputBlockUrls").value),
        activeExpertId: $select("activeExpertSel").value,
        aiRefined: {
          enabled: $input("aiRefinedEnabled").checked,
          enableArticleTerminology: $input("aiRefinedTerms").checked,
          showExtractionResults: true,
          showHighlights: $input("aiRefinedHighlights").checked,
        },
        autoTranslateDomains: linesToArray($textarea("autoDomains").value),
        userBlockUrls: linesToArray($textarea("blockUrls").value),
        dualModeDomains: linesToArray($textarea("dualDomains").value),
        translationOnlyDomains: linesToArray($textarea("onlyDomains").value),
        wholePageDomains: linesToArray($textarea("wholePageDomains").value),
        mainAreaDomains: linesToArray($textarea("mainAreaDomains").value),
        alwaysTranslateLangs: csvToArray($input("alwaysTranslateLangs").value),
        neverTranslateLangs: csvToArray($input("neverTranslateLangs").value),
        translationLanguagePairs: parsePairsInput($input("translationLanguagePairs").value),
        translationModeUrlPattern: modeUrlParsed.ok ? modeUrlParsed.value : (config.translationModeUrlPattern || {}),
        translationModeLanguagePattern: modeLangParsed.ok ? modeLangParsed.value : (config.translationModeLanguagePattern || {}),
        translationThemePatterns: themePatParsed.ok ? themePatParsed.value : (config.translationThemePatterns || {}),
        customSiteRules,
        remoteRules: {
          ...(config.remoteRules || {}),
          enabled: $input("remoteRulesEnabled").checked,
          url: $input("remoteRulesUrl").value.trim(),
          refreshHours: Math.max(1, Number($input("remoteRulesHours").value) || 24),
        },
        localShortcuts: {
          toggleTranslatePage: $input("scTogglePage").value.trim(),
          toggleTranslationMode: $input("scToggleMode").value.trim(),
          toggleTranslationArea: $input("scToggleArea").value.trim(),
          toggleTranslationMask: $input("scToggleMask").value.trim(),
          toggleImmediateEnd: $input("scImmediateEnd").value.trim(),
          toggleHoverDirect: $input("scHoverDirect").value.trim(),
          screenshotAreaTranslate: $input("scScreenshot").value.trim(),
          translateInputBox: $input("scInputBox").value.trim(),
          searchBilingual: $input("scSearchBilingual").value.trim(),
          toggleSidePanel: $input("scSidePanel").value.trim(),
        },
        enablePiiMasking: $input("enablePiiMasking").checked,
        debug: $input("debugMode").checked,
        customGlobalCss: $textarea("customGlobalCss").value,
      };

      isSavingLocally = true;
      try {
        config = await rpc<OpenTranslateConfig>("saveConfig", patch);
        updateThemePreview();
        if (jsonWarnings.length) {
          flashStatus(`其他设置已保存；${jsonWarnings[0]}`, true);
        } else {
          flashStatus(t("common.saved"));
        }
      } catch (err: unknown) {
        flashStatus(`保存失败：${errMsg(err)}`, true);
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
  populateSelect("inputTargetLangSel", langOpts, String(config.inputTargetLanguage || "en"));
  populateSelect("themeSel", themeOpts, config.theme || "default");

  providersCtrl.loadProviderForm(config.activeProvider);

  $select("uiLanguageSel").value = config.uiLanguage || "auto";
  $select("modeSel").value = config.translationMode || "dual";
  $select("areaSel").value = config.translationArea || "all";
  $select("posSel").value = config.translationPosition || "after";
  $input("translationFont").value = config.translationFont || "inherit";
  $input("translationFontSize").value = config.translationFontSize || "inherit";
  $input("translationColor").value = config.translationColor || "";
  $input("translationLineHeight").value = config.translationLineHeight || "inherit";
  $input("spacingInput").value = String(config.translationSpacing ?? 8);
  $input("lineBreakMaxTextCount").value = String(config.lineBreakMaxTextCount ?? 0);
  $input("translationMask").checked = Boolean(config.translationMask);
  $input("enableEditTranslation").checked = config.enableEditTranslation !== false;
  $input("autoTranslateSameSite").checked = config.autoTranslateSameSite !== false;
  $input("tempTranslateDomainMinutes").value = String(config.tempTranslateDomainMinutes ?? 0);
  $input("translateToPageEndImmediately").checked = Boolean(config.translateToPageEndImmediately);
  $input("immediateConcurrency").value = String(config.immediateConcurrency ?? 4);
  $input("enablePreLineTranslation").checked = config.enablePreLineTranslation !== false;
  $input("enableRichInlineTags").checked = config.enableRichInlineTags !== false;
  $input("enableSearchEnhancement").checked = Boolean(config.enableSearchEnhancement);
  $input("enableCache").checked = config.enableCache !== false;

  $input("showFloatingBall").checked = config.showFloatingBall !== false;
  $select("floatBallPosition").value = String(config.floatBallPosition || "right");
  const transSlider = $input("floatBallTransparency");
  const transVal = $id("floatTransVal");
  const syncSliderFill = (): void => {
    const min = Number(transSlider.min) || 0;
    const max = Number(transSlider.max) || 75;
    const val = Number(transSlider.value) || 0;
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    transSlider.style.background = `linear-gradient(to right, var(--primary) 0%, var(--primary) ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
    transVal.textContent = String(val);
  };
  transSlider.value = String(config.floatBallTransparency ?? 30);
  syncSliderFill();
  transSlider.addEventListener("input", syncSliderFill);
  $textarea("floatBallBlockUrls").value = ((config.floatBallBlockUrls as string[] | undefined) || []).join("\n");

  $input("enableHoverTranslate").checked = config.enableHoverTranslate !== false;
  $select("hoverKey").value = String(config.hoverModifierKey || "Alt");
  $input("hoverDirectMode").checked = Boolean(config.hoverDirectMode);

  const selMode = String(config.selectionTriggerMode || config.selectionMode || "icon-click");
  $input("enableSelectionTranslate").checked = selMode !== "off";
  $select("selectionTriggerSel").value = selMode === "off" ? "icon-click" : selMode === "icon" ? "icon-click" : selMode;
  $input("selectionDictionary").checked = config.selectionDictionary !== false;
  $input("selectionAutoRead").checked = Boolean(config.selectionAutoRead);
  $textarea("selectionSitePatterns").value = ((config.selectionSitePatterns as string[] | undefined) || []).join("\n");
  $textarea("selectionBlockUrls").value = ((config.selectionBlockUrls as string[] | undefined) || []).join("\n");
  $textarea("selectionVoicesJson").value =
    config.selectionVoices && Object.keys(config.selectionVoices as Record<string, unknown>).length
      ? JSON.stringify(config.selectionVoices, null, 2)
      : "";

  $input("enableScreenshotArea").checked = config.enableScreenshotArea !== false;
  $input("screenshotHoldKey").value = String(config.screenshotHoldKey || "z");

  $input("enableInputTranslation").checked = config.enableInputTranslation !== false;
  $input("enableTripleSpaceInput").checked = config.enableTripleSpaceInput !== false;
  $select("inputTriggerModeSel").value = String(config.inputMode || "both");
  $select("inputModeSel").value = String(config.inputTranslationMode || "translation");
  $input("inputStartingKey").value = String(config.inputStartingKey || "//");
  $input("inputTrailingTimes").value = String(config.inputTrailingTriggerTimes || 3);
  $input("inputConfirmLength").value = String(config.inputConfirmLength ?? 200);
  $input("inputShowTargetBar").checked = config.inputShowTargetBar !== false;
  $input("enableEnToZhInput").checked = config.enableEnToZhInputTargetLang !== false;
  $textarea("inputBlockUrls").value = ((config.inputBlockUrls as string[] | undefined) || []).join("\n");

  $input("aiRefinedEnabled").checked = Boolean(config.aiRefined?.enabled);
  $input("aiRefinedTerms").checked = config.aiRefined?.enableArticleTerminology !== false;
  $input("aiRefinedHighlights").checked = config.aiRefined?.showHighlights !== false;

  $textarea("autoDomains").value = ((config.autoTranslateDomains as string[] | undefined) || []).join("\n");
  $textarea("blockUrls").value = ((config.userBlockUrls as string[] | undefined) || []).join("\n");
  $textarea("dualDomains").value = ((config.dualModeDomains as string[] | undefined) || []).join("\n");
  $textarea("onlyDomains").value = ((config.translationOnlyDomains as string[] | undefined) || []).join("\n");
  $textarea("wholePageDomains").value = ((config.wholePageDomains as string[] | undefined) || []).join("\n");
  $textarea("mainAreaDomains").value = ((config.mainAreaDomains as string[] | undefined) || []).join("\n");
  $input("alwaysTranslateLangs").value = ((config.alwaysTranslateLangs as string[] | undefined) || []).join(", ");
  $input("neverTranslateLangs").value = ((config.neverTranslateLangs as string[] | undefined) || []).join(", ");
  $input("translationLanguagePairs").value = formatPairsInput(config.translationLanguagePairs as Partial<LanguagePair>[] | undefined);
  $textarea("modeByUrlJson").value =
    config.translationModeUrlPattern && Object.keys(config.translationModeUrlPattern as Record<string, unknown>).length
      ? JSON.stringify(config.translationModeUrlPattern, null, 2) : "";
  $textarea("modeByLangJson").value =
    config.translationModeLanguagePattern && Object.keys(config.translationModeLanguagePattern as Record<string, unknown>).length
      ? JSON.stringify(config.translationModeLanguagePattern, null, 2) : "";
  $textarea("themePatternsJson").value =
    config.translationThemePatterns && Object.keys(config.translationThemePatterns as Record<string, unknown>).length
      ? JSON.stringify(config.translationThemePatterns, null, 2) : "";
  $input("remoteRulesEnabled").checked = Boolean(config.remoteRules?.enabled);
  $input("remoteRulesUrl").value = config.remoteRules?.url || "";
  $input("remoteRulesHours").value = String(config.remoteRules?.refreshHours || 24);

  // Fetch full 660+ builtin rule summary from Service Worker (zero 230KB load in Options UI)
  const rulesSummary = await rpc<BuiltinRulesSummary>("getBuiltinRulesSummary").catch((): BuiltinRulesSummary => ({
    total: SITE_RULES.length,
    previewIds: SITE_RULES.slice(0, 24).map((r) => r.id || ""),
  }));
  const previewList = (rulesSummary?.previewIds || []).join("、");
  $id("builtinRulesSummary").textContent =
    `已内置 ${rulesSummary.total} 个主流网站精准规则（包含 ${previewList} 等 ${rulesSummary.total} 项）：`;
  $textarea("customSiteRules").value =
    config.customSiteRules?.length ? JSON.stringify(config.customSiteRules, null, 2) : "";

  const localShortcuts = (config.localShortcuts as Record<string, string> | undefined) || {};
  $input("scTogglePage").value = localShortcuts.toggleTranslatePage ?? "Alt+Q";
  $input("scToggleMode").value = localShortcuts.toggleTranslationMode ?? "Alt+T";
  $input("scToggleArea").value = localShortcuts.toggleTranslationArea ?? "Alt+W";
  $input("scToggleMask").value = localShortcuts.toggleTranslationMask ?? "Alt+M";
  $input("scImmediateEnd").value = localShortcuts.toggleImmediateEnd ?? "Alt+Shift+Q";
  $input("scHoverDirect").value = localShortcuts.toggleHoverDirect ?? "Alt+H";
  $input("scScreenshot").value = localShortcuts.screenshotAreaTranslate ?? "Alt+X";
  $input("scInputBox").value = localShortcuts.translateInputBox ?? "Alt+U";
  $input("scSearchBilingual").value = localShortcuts.searchBilingual ?? "Alt+S";
  $input("scSidePanel").value = localShortcuts.toggleSidePanel ?? "Alt+E";

  $input("masterEnabled").checked = config.enabled !== false;
  $input("enablePiiMasking").checked = Boolean(config.enablePiiMasking);
  $input("debugMode").checked = Boolean(config.debug);
  $textarea("customGlobalCss").value = String(config.customGlobalCss || "");

  initSegmentedControls();
  syncAllSegmentedControls();

  document.querySelectorAll<HTMLElement>("#themeSwatches .theme-swatch-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sel = document.getElementById("themeSel") as HTMLSelectElement | null;
      if (!sel || sel.value === btn.dataset.theme) return;
      sel.value = btn.dataset.theme || "default";
      updateThemePreview();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  const colorText = $input("translationColor");
  const colorPicker = document.getElementById("translationColorPicker") as HTMLInputElement | null;
  const syncColorPicker = (): void => {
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

  const bindEl = (el: Element): void => {
    const ctrl = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (!ctrl || AUTO_SAVE_IGNORE_IDS.has(ctrl.id)) return;
    if (ctrl.dataset.bgId || ctrl.dataset.cgToggle !== undefined) return;
    if (ctrl.classList.contains("recorder")) return;
    const tag = ctrl.tagName;
    const type = ("type" in ctrl ? String(ctrl.type || "") : "").toLowerCase();
    if (JSON_TEXTAREA_IDS.has(ctrl.id)) {
      ctrl.addEventListener("change", () => scheduleAutoSave(true));
    } else if (tag === "SELECT" || type === "checkbox" || type === "radio") {
      ctrl.addEventListener("change", () => scheduleAutoSave(true));
    } else if (type === "range") {
      ctrl.addEventListener("input", () => scheduleAutoSave(false));
      ctrl.addEventListener("change", () => scheduleAutoSave(true));
    } else {
      ctrl.addEventListener("input", () => scheduleAutoSave(false));
      ctrl.addEventListener("change", () => scheduleAutoSave(true));
    }
  };
  document.querySelectorAll("aside .nav-switch input, main input, main select, main textarea").forEach(bindEl);

  providersCtrl.bindEvents();
  expertsCtrl.bindEvents();
  backupCtrl.bindEvents();

  // Flush any pending debounced edits when leaving or closing the Options tab
  const flushPendingSave = (): void => {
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
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue as Partial<OpenTranslateConfig> | null | undefined);
    setUiLocaleOverride(config.uiLanguage);
    applyI18nToDom(document);
    nav.refreshActiveHeading();
    hydrateSimpleFieldsFromConfig(config);
    const activeEl = document.activeElement;
    const providerCard = document.getElementById("providerEditSel")?.closest(".card");
    if (!(activeEl && providerCard && providerCard.contains(activeEl))) {
      providersCtrl.loadProviderForm(providersCtrl.getCurrentProviderId() || config.activeProvider);
    }
    expertsCtrl.renderExperts();
    expertsCtrl.renderGlossaries();
  });

  await backupCtrl.refreshDiagnostics();
}

init().catch((err: unknown) => {
  flashStatus(`初始化失败：${errMsg(err)}`, true);
});
