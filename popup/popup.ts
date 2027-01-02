import { LANGUAGES, THEMES, matchUrlPattern, resolveSceneProviderId } from "../shared/constants.ts";
import { getActiveTab, rpc, sendTabMessage } from "../shared/rpc.ts";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.ts";
import type { OpenTranslateConfig, TranslationArea, TranslationMode } from "../shared/types.ts";
import { $btn, $id, $input, $select, errMsg } from "../shared/ui-utils.ts";

interface OAuthStatus {
  loggedIn?: boolean;
}

interface PageStatus {
  active?: boolean;
  mode?: TranslationMode;
  area?: TranslationArea;
  mask?: boolean;
  translatedCount?: number;
  errorCount?: number;
  providerId?: string;
  siteRuleId?: string;
  styleInjectionMode?: string;
  lastWalkMs?: number;
  lastWalkCount?: number;
  skippedByPattern?: number;
  deferredPending?: number;
}

interface CacheStatsResult {
  entries?: number;
}

interface ClearCacheResult {
  clearedCount?: number;
}

function toggleDomainInList(list: string[] = [], host: string, enabled: boolean): string[] {
  const clean = Array.isArray(list) ? list.filter((item) => item !== host) : [];
  if (enabled) clean.push(host);
  return clean;
}

async function init(): Promise<void> {
  let config = await rpc<OpenTranslateConfig>("getConfig");
  setUiLocaleOverride(config.uiLanguage);
  applyI18nToDom(document);

  const oauthStatus = await rpc<OAuthStatus>("chatgptOauthStatus").catch(() => ({ loggedIn: false }));

  const providerSel = $select("providerSel");
  const langSel = $select("langSel");
  const themeSel = $select("themeSel");
  const toggleBtn = $btn("toggleBtn");
  const toggleBtnLabel = document.getElementById("toggleBtnLabel");
  const toggleBtnKbd = document.getElementById("toggleBtnKbd");
  const modeDual = $btn("modeDual");
  const modeOnly = $btn("modeOnly");
  const areaAll = $btn("areaAll");
  const areaMain = $btn("areaMain");
  const maskBtn = $btn("maskBtn");
  const immediateEndBtn = $btn("immediateEndBtn");
  const statsText = $id("statsText");

  for (const [id, p] of Object.entries(config.providers || {})) {
    const opt = document.createElement("option");
    opt.value = id;
    const suffix = id === "chatgpt-oauth" && !oauthStatus?.loggedIn ? " (未登录)" : "";
    opt.textContent = (p.name || id) + suffix;
    providerSel.appendChild(opt);
  }
  providerSel.value = resolveSceneProviderId(config, "webpage");

  for (const l of LANGUAGES) {
    const opt = document.createElement("option");
    opt.value = l.code;
    opt.textContent = l.label;
    langSel.appendChild(opt);
  }
  langSel.value = config.targetLanguage;

  for (const th of THEMES) {
    const opt = document.createElement("option");
    opt.value = th.id;
    opt.textContent = th.label;
    themeSel.appendChild(opt);
  }
  themeSel.value = config.theme || "default";

  const renderMode = (mode: TranslationMode): void => {
    const isOnly = mode === "translation";
    modeDual.classList.toggle("active", !isOnly);
    modeOnly.classList.toggle("active", isOnly);
    modeDual.setAttribute("aria-pressed", String(!isOnly));
    modeOnly.setAttribute("aria-pressed", String(isOnly));
  };
  renderMode(config.translationMode);

  const renderArea = (area: TranslationArea): void => {
    const isMain = area === "main";
    areaAll.classList.toggle("active", !isMain);
    areaMain.classList.toggle("active", isMain);
    areaAll.setAttribute("aria-pressed", String(!isMain));
    areaMain.setAttribute("aria-pressed", String(isMain));
  };
  renderArea(config.translationArea || "all");

  const renderMask = (mask: boolean): void => {
    maskBtn.classList.toggle("active", Boolean(mask));
    maskBtn.setAttribute("aria-pressed", String(Boolean(mask)));
  };
  renderMask(config.translationMask);

  const localShortcuts = (config.localShortcuts as Record<string, string> | undefined) || {};
  const localToggleKey = localShortcuts.toggleTranslatePage ?? "Alt+Q";
  let effectiveToggleKey = localToggleKey;
  if (chrome.commands?.getAll) {
    const cmds = await chrome.commands.getAll().catch((): chrome.commands.Command[] => []);
    const toggleCmd = cmds.find((c) => c.name === "toggle-translate-page");
    if (toggleCmd?.shortcut) effectiveToggleKey = toggleCmd.shortcut;
  }

  const tab = await getActiveTab();
  const renderPageState = (status: PageStatus | null | undefined): void => {
    const active = Boolean(status?.active);
    if (status?.mode) renderMode(status.mode);
    if (status?.area) renderArea(status.area);
    if (typeof status?.mask === "boolean") renderMask(status.mask);
    toggleBtn.classList.toggle("active", active);
    if (toggleBtnLabel) {
      toggleBtnLabel.textContent = active ? t("popup.showOriginal") : t("popup.translate");
    } else {
      toggleBtn.textContent = active ? t("popup.showOriginal") : t("popup.translate");
    }
    if (toggleBtnKbd) {
      toggleBtnKbd.textContent = effectiveToggleKey || "";
      toggleBtnKbd.hidden = !effectiveToggleKey;
    }
    if (active && status) {
      const baseStats = t("popup.stats", {
        count: status.translatedCount || 0,
        errors: status.errorCount || 0,
        provider: status.providerId || config.activeProvider,
      });
      const diagParts: string[] = [];
      if (status.siteRuleId) diagParts.push(status.siteRuleId);
      if (typeof status.lastWalkMs === "number" && Number.isFinite(status.lastWalkMs) && status.lastWalkMs >= 0) {
        diagParts.push(`${status.lastWalkMs}ms`);
      }
      if ((status.skippedByPattern ?? 0) > 0) diagParts.push(`-${status.skippedByPattern}`);
      if ((status.deferredPending ?? 0) > 0) diagParts.push(`+${status.deferredPending}待挂`);
      statsText.textContent = diagParts.length ? `${baseStats} · ${diagParts.join(" · ")}` : baseStats;
      statsText.title = `规则: ${status.siteRuleId || "general"} | 样式: ${status.styleInjectionMode || "link"} | 扫描: ${status.lastWalkMs ?? 0}ms (${status.lastWalkCount ?? 0} 项) | 重复过滤: ${status.skippedByPattern ?? 0} | 待挂载: ${status.deferredPending ?? 0}`;
      statsText.hidden = false;
    } else {
      statsText.textContent = "";
      statsText.title = "";
      statsText.hidden = true;
    }
  };
  renderPageState(null);

  // Current site quick rule toggle
  const siteHostEl = $id("siteHost");
  const alwaysSiteCb = $input("alwaysSiteCb");
  const neverSiteCb = $input("neverSiteCb");
  const screenshotBtn = document.getElementById("screenshotBtn") as HTMLButtonElement | null;
  const rulePickerBtn = document.getElementById("rulePickerBtn") as HTMLButtonElement | null;
  let siteHostname = "";
  let isTranslatablePage = false;
  try {
    const u = new URL(tab?.url || "");
    const restrictedHost = u.hostname === "chromewebstore.google.com" || u.hostname === "chrome.google.com";
    if ((u.protocol === "http:" || u.protocol === "https:") && !restrictedHost) {
      siteHostname = u.hostname;
      isTranslatablePage = true;
    } else if (u.protocol === "file:") {
      isTranslatablePage = true;
    }
  } catch {}
  if (!isTranslatablePage) {
    toggleBtn.disabled = true;
    immediateEndBtn.disabled = true;
    if (screenshotBtn) screenshotBtn.disabled = true;
    if (rulePickerBtn) rulePickerBtn.disabled = true;
  }

  const sendTabMsg = <T = unknown>(action: string, payload: Record<string, unknown> = {}) =>
    sendTabMessage<T>(tab?.id, action, payload, { frameId: 0 });

  const saveField = async (patch: Record<string, unknown>): Promise<boolean> => {
    try {
      config = await rpc<OpenTranslateConfig>("saveConfig", patch);
      return true;
    } catch (err: unknown) {
      statsText.textContent = errMsg(err) || t("common.saveFailed");
      statsText.hidden = false;
      return false;
    }
  };

  const getAutoDomains = (): string[] =>
    Array.isArray(config.autoTranslateDomains) ? (config.autoTranslateDomains as string[]) : [];
  const getBlockUrls = (): string[] =>
    Array.isArray(config.userBlockUrls) ? (config.userBlockUrls as string[]) : [];

  if (siteHostname) {
    siteHostEl.textContent = siteHostname;
    siteHostEl.classList.add("has-site");
    alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", getAutoDomains());
    neverSiteCb.checked = matchUrlPattern(tab?.url || "", getBlockUrls());
    alwaysSiteCb.addEventListener("change", async () => {
      const autoDomains = getAutoDomains();
      const blockUrls = getBlockUrls();
      let nextAuto: string[];
      if (alwaysSiteCb.checked) {
        nextAuto = toggleDomainInList(autoDomains, siteHostname, true);
      } else {
        nextAuto = autoDomains.filter(
          (pat) => !matchUrlPattern(tab?.url || "", [pat]),
        );
      }
      const nextNever = alwaysSiteCb.checked
        ? blockUrls.filter((pat) => !matchUrlPattern(tab?.url || "", [pat]))
        : blockUrls;
      const ok = await saveField({ autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
      if (ok) {
        neverSiteCb.checked = matchUrlPattern(tab?.url || "", nextNever || []);
      } else {
        alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", getAutoDomains());
      }
    });
    neverSiteCb.addEventListener("change", async () => {
      const autoDomains = getAutoDomains();
      const blockUrls = getBlockUrls();
      let nextNever: string[];
      if (neverSiteCb.checked) {
        nextNever = toggleDomainInList(blockUrls, siteHostname, true);
      } else {
        nextNever = blockUrls.filter(
          (pat) => !matchUrlPattern(tab?.url || "", [pat]),
        );
      }
      const nextAuto = neverSiteCb.checked
        ? autoDomains.filter((pat) => !matchUrlPattern(tab?.url || "", [pat]))
        : autoDomains;
      const ok = await saveField({ autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
      if (ok) {
        alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", nextAuto || []);
      } else {
        neverSiteCb.checked = matchUrlPattern(tab?.url || "", getBlockUrls());
      }
    });
  } else {
    siteHostEl.textContent = t("popup.noSite");
    siteHostEl.classList.remove("has-site");
    alwaysSiteCb.disabled = true;
    neverSiteCb.disabled = true;
    document.getElementById("alwaysSiteWrap")?.classList.add("disabled");
    document.getElementById("neverSiteWrap")?.classList.add("disabled");
  }

  const queryStatus = async (): Promise<void> => {
    const res = await sendTabMsg<PageStatus>("getPageStatus");
    if (res.ok) renderPageState(res.value);
  };
  queryStatus();

  let toggleInFlight = false;
  toggleBtn.addEventListener("click", async () => {
    if (toggleInFlight) return;
    toggleInFlight = true;
    toggleBtn.disabled = true;
    try {
      const res = await sendTabMsg("toggleTranslatePage");
      if (!res.ok) {
        statsText.textContent = t("popup.toggleFailed");
        statsText.hidden = false;
        return;
      }
      await queryStatus();
    } finally {
      toggleInFlight = false;
      toggleBtn.disabled = false;
    }
  });

  providerSel.addEventListener("change", () => {
    const patch: Record<string, unknown> = { activeProvider: providerSel.value };
    if (config.sceneServices?.webpage && config.sceneServices.webpage !== "inherit") {
      patch.sceneServices = { ...(config.sceneServices || {}), webpage: "inherit" };
    }
    saveField(patch);
  });
  langSel.addEventListener("change", () => saveField({ targetLanguage: langSel.value }));
  themeSel.addEventListener("change", () => saveField({ theme: themeSel.value }));

  modeDual.addEventListener("click", async () => {
    if (await saveField({ translationMode: "dual" })) renderMode("dual");
  });
  modeOnly.addEventListener("click", async () => {
    if (await saveField({ translationMode: "translation" })) renderMode("translation");
  });
  areaAll.addEventListener("click", async () => {
    if (await saveField({ translationArea: "all" })) {
      renderArea("all");
      if (isTranslatablePage) sendTabMsg("setTranslationArea", { area: "all" }).catch(() => {});
    }
  });
  areaMain.addEventListener("click", async () => {
    if (await saveField({ translationArea: "main" })) {
      renderArea("main");
      if (isTranslatablePage) sendTabMsg("setTranslationArea", { area: "main" }).catch(() => {});
    }
  });

  maskBtn.addEventListener("click", async () => {
    const next = !config.translationMask;
    if (await saveField({ translationMask: next })) renderMask(next);
  });

  immediateEndBtn.addEventListener("click", async () => {
    const res = await sendTabMsg("immediateTranslateToEnd");
    if (!res.ok) {
      statsText.textContent = t("popup.toggleFailed");
      statsText.hidden = false;
      return;
    }
    setTimeout(queryStatus, 350);
  });

  screenshotBtn?.addEventListener("click", async () => {
    const res = await sendTabMsg("startScreenshotArea");
    if (!res.ok) {
      statsText.textContent = t("popup.toggleFailed");
      statsText.hidden = false;
      return;
    }
    window.close();
  });
  rulePickerBtn?.addEventListener("click", async () => {
    const res = await sendTabMsg("startRulePicker");
    if (!res.ok) {
      statsText.textContent = t("popup.toggleFailed");
      statsText.hidden = false;
      return;
    }
    window.close();
  });
  $btn("openSidePanel").addEventListener("click", async () => {
    try {
      const winId = tab?.windowId ?? (await chrome.windows.getCurrent())?.id;
      if (!winId) {
        statsText.textContent = "无法获取当前窗口以打开侧边栏";
        statsText.hidden = false;
        return;
      }
      await chrome.sidePanel.open({ windowId: winId });
      window.close();
    } catch (err: unknown) {
      statsText.textContent = errMsg(err) || "打开侧边栏失败";
      statsText.hidden = false;
    }
  });
  $btn("openOptions").addEventListener("click", () => rpc("openOptions").catch(() => {}));

  $btn("shortcutsBtn").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });

  // Two-step clear cache with count preview
  const clearCacheBtn = $btn("clearCacheBtn");
  const clearCacheLabel = document.getElementById("clearCacheLabel");
  let confirmingClear = false;
  let clearCacheTimer: ReturnType<typeof setTimeout> | null = null;
  const setClearLabel = (txt: string): void => {
    if (clearCacheLabel) clearCacheLabel.textContent = txt;
    else clearCacheBtn.textContent = txt;
  };
  clearCacheBtn.addEventListener("click", async () => {
    if (!confirmingClear) {
      const stats = await rpc<CacheStatsResult>("getCacheStats").catch((): CacheStatsResult => ({ entries: 0 }));
      confirmingClear = true;
      clearCacheBtn.classList.add("danger");
      setClearLabel(t("popup.clearCacheConfirm", { count: stats.entries || 0 }));
      if (clearCacheTimer !== null) clearTimeout(clearCacheTimer);
      clearCacheTimer = setTimeout(() => {
        clearCacheTimer = null;
        confirmingClear = false;
        clearCacheBtn.classList.remove("danger");
        setClearLabel(t("popup.clearCache"));
      }, 4000);
      return;
    }
    if (clearCacheTimer !== null) clearTimeout(clearCacheTimer);
    clearCacheTimer = null;
    confirmingClear = false;
    clearCacheBtn.classList.remove("danger");
    setClearLabel(t("popup.clearCache"));
    try {
      const res = await rpc<ClearCacheResult>("clearCache");
      statsText.textContent = t("popup.cacheCleared", { count: res?.clearedCount || 0 });
    } catch (err: unknown) {
      statsText.textContent = errMsg(err) || "清空缓存失败";
    }
    statsText.hidden = false;
  });
}

init().catch((err: unknown) => {
  const statsText = document.getElementById("statsText");
  if (statsText) {
    statsText.textContent = errMsg(err) || "初始化失败";
    statsText.hidden = false;
  }
});
