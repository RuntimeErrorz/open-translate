import { LANGUAGES, THEMES, matchUrlPattern } from "../shared/constants.js";
import { getActiveTab, rpc, sendTabMessage } from "../shared/rpc.js";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.js";

function toggleDomainInList(list = [], host, enabled) {
  const clean = Array.isArray(list) ? list.filter((item) => item !== host) : [];
  if (enabled) clean.push(host);
  return clean;
}

async function init() {
  let config = await rpc("getConfig");
  setUiLocaleOverride(config.uiLanguage);
  applyI18nToDom(document);

  const oauthStatus = await rpc("chatgptOauthStatus").catch(() => ({ loggedIn: false }));

  const providerSel = document.getElementById("providerSel");
  const langSel = document.getElementById("langSel");
  const themeSel = document.getElementById("themeSel");
  const toggleBtn = document.getElementById("toggleBtn");
  const toggleBtnLabel = document.getElementById("toggleBtnLabel");
  const toggleBtnKbd = document.getElementById("toggleBtnKbd");
  const modeDual = document.getElementById("modeDual");
  const modeOnly = document.getElementById("modeOnly");
  const areaAll = document.getElementById("areaAll");
  const areaMain = document.getElementById("areaMain");
  const maskBtn = document.getElementById("maskBtn");
  const immediateEndBtn = document.getElementById("immediateEndBtn");
  const statsText = document.getElementById("statsText");

  for (const [id, p] of Object.entries(config.providers || {})) {
    const opt = document.createElement("option");
    opt.value = id;
    const suffix = id === "chatgpt-oauth" && !oauthStatus?.loggedIn ? " (未登录)" : "";
    opt.textContent = (p.name || id) + suffix;
    providerSel.appendChild(opt);
  }
  providerSel.value = config.activeProvider;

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

  const renderMode = (mode) => {
    const isOnly = mode === "translation";
    modeDual.classList.toggle("active", !isOnly);
    modeOnly.classList.toggle("active", isOnly);
    modeDual.setAttribute("aria-pressed", String(!isOnly));
    modeOnly.setAttribute("aria-pressed", String(isOnly));
  };
  renderMode(config.translationMode);

  const renderArea = (area) => {
    const isMain = area === "main";
    areaAll.classList.toggle("active", !isMain);
    areaMain.classList.toggle("active", isMain);
    areaAll.setAttribute("aria-pressed", String(!isMain));
    areaMain.setAttribute("aria-pressed", String(isMain));
  };
  renderArea(config.translationArea || "all");

  const renderMask = (mask) => {
    maskBtn.classList.toggle("active", Boolean(mask));
    maskBtn.setAttribute("aria-pressed", String(Boolean(mask)));
  };
  renderMask(config.translationMask);

  const localToggleKey = config.localShortcuts?.toggleTranslatePage ?? "Alt+Q";
  let effectiveToggleKey = localToggleKey;
  if (chrome.commands?.getAll) {
    const cmds = await chrome.commands.getAll().catch(() => []);
    const toggleCmd = cmds.find((c) => c.name === "toggle-translate-page");
    if (toggleCmd?.shortcut) effectiveToggleKey = toggleCmd.shortcut;
  }

  const tab = await getActiveTab();
  const renderPageState = (status) => {
    const active = Boolean(status?.active);
    if (status?.area) renderArea(status.area);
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
    if (active) {
      const baseStats = t("popup.stats", {
        count: status.translatedCount || 0,
        errors: status.errorCount || 0,
        provider: status.providerId || config.activeProvider,
      });
      const diagParts = [];
      if (status.siteRuleId) diagParts.push(status.siteRuleId);
      if (Number.isFinite(status.lastWalkMs) && status.lastWalkMs >= 0) diagParts.push(`${status.lastWalkMs}ms`);
      if (status.skippedByPattern > 0) diagParts.push(`-${status.skippedByPattern}`);
      if (status.deferredPending > 0) diagParts.push(`+${status.deferredPending}待挂`);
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
  const siteHostEl = document.getElementById("siteHost");
  const alwaysSiteCb = document.getElementById("alwaysSiteCb");
  const neverSiteCb = document.getElementById("neverSiteCb");
  const screenshotBtn = document.getElementById("screenshotBtn");
  const rulePickerBtn = document.getElementById("rulePickerBtn");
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

  if (siteHostname) {
    siteHostEl.textContent = siteHostname;
    siteHostEl.classList.add("has-site");
    alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", config.autoTranslateDomains || []);
    neverSiteCb.checked = matchUrlPattern(tab?.url || "", config.userBlockUrls || []);
    alwaysSiteCb.addEventListener("change", async () => {
      let nextAuto;
      if (alwaysSiteCb.checked) {
        nextAuto = toggleDomainInList(config.autoTranslateDomains, siteHostname, true);
      } else {
        nextAuto = (config.autoTranslateDomains || []).filter(
          (pat) => !matchUrlPattern(tab?.url || "", [pat]),
        );
      }
      const nextNever = alwaysSiteCb.checked
        ? (config.userBlockUrls || []).filter((pat) => !matchUrlPattern(tab?.url || "", [pat]))
        : config.userBlockUrls;
      const ok = await saveField({ autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
      if (ok) {
        neverSiteCb.checked = matchUrlPattern(tab?.url || "", nextNever || []);
      } else {
        alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", config.autoTranslateDomains || []);
      }
    });
    neverSiteCb.addEventListener("change", async () => {
      let nextNever;
      if (neverSiteCb.checked) {
        nextNever = toggleDomainInList(config.userBlockUrls, siteHostname, true);
      } else {
        nextNever = (config.userBlockUrls || []).filter(
          (pat) => !matchUrlPattern(tab?.url || "", [pat]),
        );
      }
      const nextAuto = neverSiteCb.checked
        ? (config.autoTranslateDomains || []).filter((pat) => !matchUrlPattern(tab?.url || "", [pat]))
        : config.autoTranslateDomains;
      const ok = await saveField({ autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
      if (ok) {
        alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", nextAuto || []);
      } else {
        neverSiteCb.checked = matchUrlPattern(tab?.url || "", config.userBlockUrls || []);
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

  const sendTabMsg = (action, payload = {}) => sendTabMessage(tab?.id, action, payload, { frameId: 0 });

  const queryStatus = async () => {
    const res = await sendTabMsg("getPageStatus");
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

  const saveField = async (patch) => {
    try {
      config = await rpc("saveConfig", patch);
      return true;
    } catch (err) {
      statsText.textContent = err?.message || t("common.saveFailed");
      statsText.hidden = false;
      return false;
    }
  };

  providerSel.addEventListener("change", () => saveField({ activeProvider: providerSel.value }));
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

  document.getElementById("screenshotBtn").addEventListener("click", async () => {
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
  document.getElementById("openSidePanel").addEventListener("click", async () => {
    try {
      const winId = tab?.windowId ?? (await chrome.windows.getCurrent())?.id;
      if (!winId) {
        statsText.textContent = "无法获取当前窗口以打开侧边栏";
        statsText.hidden = false;
        return;
      }
      await chrome.sidePanel.open({ windowId: winId });
      window.close();
    } catch (err) {
      statsText.textContent = err?.message || "打开侧边栏失败";
      statsText.hidden = false;
    }
  });
  document.getElementById("openOptions").addEventListener("click", () => rpc("openOptions").catch(() => {}));

  document.getElementById("shortcutsBtn").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });

  // Two-step clear cache with count preview
  const clearCacheBtn = document.getElementById("clearCacheBtn");
  const clearCacheLabel = document.getElementById("clearCacheLabel");
  let confirmingClear = false;
  let clearCacheTimer = null;
  const setClearLabel = (txt) => {
    if (clearCacheLabel) clearCacheLabel.textContent = txt;
    else clearCacheBtn.textContent = txt;
  };
  clearCacheBtn.addEventListener("click", async () => {
    if (!confirmingClear) {
      const stats = await rpc("getCacheStats").catch(() => ({ entries: 0 }));
      confirmingClear = true;
      clearCacheBtn.classList.add("danger");
      setClearLabel(t("popup.clearCacheConfirm", { count: stats.entries || 0 }));
      clearTimeout(clearCacheTimer);
      clearCacheTimer = setTimeout(() => {
        clearCacheTimer = null;
        confirmingClear = false;
        clearCacheBtn.classList.remove("danger");
        setClearLabel(t("popup.clearCache"));
      }, 4000);
      return;
    }
    clearTimeout(clearCacheTimer);
    clearCacheTimer = null;
    confirmingClear = false;
    clearCacheBtn.classList.remove("danger");
    setClearLabel(t("popup.clearCache"));
    const res = await rpc("clearCache").catch(() => ({ clearedCount: 0 }));
    statsText.textContent = t("popup.cacheCleared", { count: res?.clearedCount || 0 });
    statsText.hidden = false;
  });
}

init().catch((err) => {
  const statsText = document.getElementById("statsText");
  if (statsText) {
    statsText.textContent = err?.message || "初始化失败";
    statsText.hidden = false;
  }
});
