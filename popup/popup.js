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
    modeDual.classList.toggle("active", mode !== "translation");
    modeOnly.classList.toggle("active", mode === "translation");
  };
  renderMode(config.translationMode);

  const renderArea = (area) => {
    areaAll.classList.toggle("active", area !== "main");
    areaMain.classList.toggle("active", area === "main");
  };
  renderArea(config.translationArea || "all");

  const renderMask = (mask) => {
    maskBtn.classList.toggle("active", Boolean(mask));
  };
  renderMask(config.translationMask);

  const localToggleKey = config.localShortcuts?.toggleTranslatePage || "Alt+Q";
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
  let siteHostname = "";
  try {
    const u = new URL(tab?.url || "");
    if (u.protocol === "http:" || u.protocol === "https:") siteHostname = u.hostname;
  } catch {}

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
      neverSiteCb.checked = matchUrlPattern(tab?.url || "", nextNever || []);
      config = await rpc("saveConfig", { autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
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
      alwaysSiteCb.checked = matchUrlPattern(tab?.url || "", nextAuto || []);
      config = await rpc("saveConfig", { autoTranslateDomains: nextAuto, userBlockUrls: nextNever });
    });
  } else {
    siteHostEl.textContent = t("popup.noSite");
    siteHostEl.classList.remove("has-site");
    alwaysSiteCb.disabled = true;
    neverSiteCb.disabled = true;
    document.getElementById("alwaysSiteWrap")?.classList.add("disabled");
    document.getElementById("neverSiteWrap")?.classList.add("disabled");
  }

  const sendTabMsg = (action) => sendTabMessage(tab?.id, action);

  const queryStatus = async () => {
    const res = await sendTabMsg("getPageStatus");
    if (res.ok) renderPageState(res.value);
  };
  queryStatus();

  toggleBtn.addEventListener("click", async () => {
    const res = await sendTabMsg("toggleTranslatePage");
    if (!res.ok) {
      statsText.textContent = t("popup.toggleFailed");
      statsText.hidden = false;
      return;
    }
    queryStatus();
  });

  const saveField = async (patch) => {
    try {
      config = await rpc("saveConfig", patch);
    } catch (err) {
      statsText.textContent = err?.message || t("common.saveFailed");
      statsText.hidden = false;
    }
  };

  providerSel.addEventListener("change", () => saveField({ activeProvider: providerSel.value }));
  langSel.addEventListener("change", () => saveField({ targetLanguage: langSel.value }));
  themeSel.addEventListener("change", () => saveField({ theme: themeSel.value }));

  modeDual.addEventListener("click", async () => {
    await saveField({ translationMode: "dual" });
    renderMode("dual");
  });
  modeOnly.addEventListener("click", async () => {
    await saveField({ translationMode: "translation" });
    renderMode("translation");
  });
  areaAll.addEventListener("click", async () => {
    await saveField({ translationArea: "all" });
    renderArea("all");
  });
  areaMain.addEventListener("click", async () => {
    await saveField({ translationArea: "main" });
    renderArea("main");
  });

  maskBtn.addEventListener("click", async () => {
    const next = !config.translationMask;
    await saveField({ translationMask: next });
    renderMask(next);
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
  document.getElementById("openSidePanel").addEventListener("click", async () => {
    try {
      if (tab?.windowId) await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    } catch {}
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
