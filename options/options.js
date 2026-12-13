import { LANGUAGES, SITE_RULES, THEMES } from "../shared/constants.js";
import { setUiLocaleOverride } from "../shared/i18n.js";
import {
  BUILTIN_AI_EXPERTS,
  BUILTIN_GLOSSARIES,
  parseGlossaryCsv,
  serializeGlossaryCsv,
} from "../shared/ai-experts.js";

function rpc(method, data = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ namespace: "bilingualFlow", method, data }, (resp) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (!resp?.ok) reject(new Error(resp?.error || "RPC error"));
      else resolve(resp.value);
    });
  });
}

let config = null;
let currentEditProviderId = null;
let autoSaveTimer = null;
let statusTimer = null;

function scheduleAutoSave(immediate = false) {
  clearTimeout(autoSaveTimer);
  if (immediate) {
    autoSaveTimer = null;
    saveAll();
    return;
  }
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    saveAll();
  }, 300);
}

function linesToArray(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function csvToArray(text) {
  return String(text || "")
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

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
  el.style.color = isErr ? "#dc2626" : "#059669";
  el.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    if (el.textContent === msg) el.textContent = "";
  }, isErr ? 4500 : 1800);
}

function formatKeyCombo(ev) {
  const mods = [];
  if (ev.ctrlKey) mods.push("Ctrl");
  if (ev.altKey) mods.push("Alt");
  if (ev.shiftKey) mods.push("Shift");
  if (ev.metaKey) mods.push("Meta");
  if (typeof ev?.key !== "string" || ["Control", "Alt", "Shift", "Meta"].includes(ev.key)) return null;
  let key = ev.key;
  if (/^Key([A-Z])$/.test(ev.code)) key = ev.code.slice(3);
  else if (/^Digit(\d)$/.test(ev.code)) key = ev.code.slice(5);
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
    navItems.forEach((b) => b.classList.toggle("active", b.dataset.sec === secId));
    sections.forEach((s) => s.classList.toggle("active", s.id === `sec-${secId}`));
    const activeBtn = navItems.find((b) => b.dataset.sec === secId);
    if (activeBtn) {
      heading.textContent = (activeBtn.querySelector(".nav-label")?.textContent || activeBtn.textContent).trim();
    }
  }

  navItems.forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      if (ev.target.closest(".nav-switch")) return;
      activate(btn.dataset.sec);
    });
    btn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        if (ev.target.closest(".nav-switch")) return;
        ev.preventDefault();
        activate(btn.dataset.sec);
      }
    });
  });

  document.querySelectorAll(".nav-switch").forEach((sw) => {
    sw.addEventListener("click", (ev) => ev.stopPropagation());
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
    if (!q) {
      navItems.forEach((b) => (b.style.display = "flex"));
      return;
    }
    let firstMatch = null;
    for (const btn of navItems) {
      const sec = document.getElementById(`sec-${btn.dataset.sec}`);
      const hay = `${btn.textContent} ${sec?.dataset.keywords || ""}`.toLowerCase();
      const matched = hay.includes(q);
      btn.style.display = matched ? "flex" : "none";
      if (matched && !firstMatch) firstMatch = btn.dataset.sec;
    }
    if (firstMatch) activate(firstMatch);
  });
}

function setupShortcutRecorders() {
  document.querySelectorAll(".recorder").forEach((input) => {
    input.addEventListener("click", () => {
      if (input.classList.contains("recording")) return;
      input.classList.add("recording");
      const prev = input.value;
      input.value = "请按下组合键…";

      const onKey = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === "Escape") {
          input.value = prev;
          cleanup();
          return;
        }
        if (ev.key === "Backspace" || ev.key === "Delete") {
          input.value = "";
          cleanup();
          scheduleAutoSave(true);
          return;
        }
        const combo = formatKeyCombo(ev);
        if (combo) {
          input.value = combo;
          cleanup();
          scheduleAutoSave(true);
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
    });
  });
}

function populateSelect(selId, options, value) {
  const sel = document.getElementById(selId);
  if (!sel) return;
  sel.innerHTML = "";
  for (const { value: v, label } of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    sel.appendChild(opt);
  }
  if (value !== undefined) sel.value = value;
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
  if (theme === "underline" || theme === "nativeUnderline") target.style.borderBottom = "2px solid #2558d4";
  if (theme === "dashed" || theme === "nativeDashed" || theme === "thinDashed") target.style.borderBottom = "1px dashed #2558d4";
  if (theme === "dotted" || theme === "nativeDotted") target.style.borderBottom = "2px dotted #71717a";
  if (theme === "wavy") target.style.textDecoration = "underline wavy #2558d4";
  if (theme === "quote" || theme === "blockquote") {
    target.style.borderLeft = "3px solid #2558d4";
    target.style.paddingLeft = "12px";
  }
  if (theme === "paper") {
    target.style.background = "#f7f4ea";
    target.style.padding = "8px 12px";
    target.style.borderRadius = "8px";
    target.style.color = color || "#18181b";
  }
  if (theme === "highlight" || theme === "marker") target.style.background = "rgba(251, 218, 65, 0.45)";
  if (theme === "bold") target.style.fontWeight = "700";
  if (theme === "italic") target.style.fontStyle = "italic";
  if (mask || theme === "mask" || theme === "blur") target.style.filter = "blur(4px)";
  syncThemeSwatches();
}

function updateDynamicProviderFields(type) {
  document.querySelectorAll(".dyn-field").forEach((el) => {
    const allowed = (el.dataset.for || "").split(",").map((s) => s.trim()).filter(Boolean);
    el.classList.toggle("hidden", !allowed.includes(type));
  });
  const oauthBox = document.getElementById("chatgptOauthBox");
  if (oauthBox) oauthBox.classList.toggle("hidden", type !== "chatgpt-oauth");
}

function loadProviderForm(providerId) {
  const p = config.providers?.[providerId] || {};
  const type = p.type || providerId;
  updateDynamicProviderFields(type);

  document.getElementById("pFallbackSel").value = p.fallbackService || "";
  document.getElementById("pLimit").value = p.limit || 5;
  document.getElementById("pBatchSize").value = p.batchSize || config.batchSize || 4;
  document.getElementById("pApiUrl").value = p.apiUrl || "";
  document.getElementById("pEndpoint").value = p.endpoint || "";
  document.getElementById("pDeployment").value = p.deployment || "";
  document.getElementById("pApiVersion").value = p.apiVersion || "2024-10-21";
  document.getElementById("pApiKey").value = p.apiKey || "";
  document.getElementById("pAccessKeyId").value = p.accessKeyId || "";
  document.getElementById("pAccessKeySecret").value = p.accessKeySecret || "";
  document.getElementById("pSecretId").value = p.secretId || "";
  document.getElementById("pAppId").value = p.appId || "";
  document.getElementById("pAppKey").value = p.appKey || "";
  document.getElementById("pSecretKey").value = p.secretKey || "";
  document.getElementById("pClientId").value = p.clientId || "";
  document.getElementById("pClientSecret").value = p.clientSecret || "";
  document.getElementById("pToken").value = p.token || "";
  document.getElementById("pRegion").value = p.region || "";
  document.getElementById("pModel").value = p.model || "";
  document.getElementById("pReasoningEffort").value = p.reasoningEffort || "low";
  document.getElementById("pTemperature").value = p.temperature ?? 0;
  document.getElementById("pMaxTokens").value = p.maxTokens ?? 2048;
  document.getElementById("pTimeoutMs").value = p.timeoutMs ?? 30000;
  document.getElementById("pHttpMethod").value = p.method || "POST";
  document.getElementById("pHeadersJson").value = p.headersJson || "{}";
  document.getElementById("pBodyTemplate").value = p.requestBodyTemplate || "";
  document.getElementById("pResponsePath").value = p.responseJsonPath || "$.translation";
  document.getElementById("pSystemPrompt").value = p.systemPrompt || "";
  document.getElementById("pIgnoreResRegexs").value = (p.ignoreResRegexs || []).join("\n");

  if (type === "chatgpt-oauth") refreshOauthStatus();
}

function captureProviderForm(providerId) {
  const p = config.providers?.[providerId];
  if (!p) return;

  p.fallbackService = document.getElementById("pFallbackSel").value;
  p.limit = Math.max(1, Math.min(50, Number(document.getElementById("pLimit").value) || 5));
  p.batchSize = Math.max(1, Math.min(100, Number(document.getElementById("pBatchSize").value) || 4));

  const setTrim = (id, key) => {
    const val = document.getElementById(id)?.value.trim();
    if (val !== undefined) p[key] = val;
  };
  setTrim("pApiUrl", "apiUrl");
  setTrim("pEndpoint", "endpoint");
  setTrim("pDeployment", "deployment");
  setTrim("pApiVersion", "apiVersion");
  setTrim("pApiKey", "apiKey");
  setTrim("pAccessKeyId", "accessKeyId");
  setTrim("pAccessKeySecret", "accessKeySecret");
  setTrim("pSecretId", "secretId");
  setTrim("pAppId", "appId");
  setTrim("pAppKey", "appKey");
  setTrim("pSecretKey", "secretKey");
  setTrim("pClientId", "clientId");
  setTrim("pClientSecret", "clientSecret");
  setTrim("pToken", "token");
  setTrim("pRegion", "region");
  setTrim("pModel", "model");
  p.reasoningEffort = document.getElementById("pReasoningEffort").value || "low";
  p.temperature = Number(document.getElementById("pTemperature").value) || 0;
  p.maxTokens = Number(document.getElementById("pMaxTokens").value) || 2048;
  p.timeoutMs = Number(document.getElementById("pTimeoutMs").value) || 30000;
  p.method = document.getElementById("pHttpMethod").value || "POST";
  p.headersJson = document.getElementById("pHeadersJson").value.trim() || "{}";
  p.requestBodyTemplate = document.getElementById("pBodyTemplate").value;
  p.responseJsonPath = document.getElementById("pResponsePath").value.trim() || "$.translation";
  const sysVal = document.getElementById("pSystemPrompt").value.trim();
  if (sysVal) p.systemPrompt = sysVal;
  p.ignoreResRegexs = linesToArray(document.getElementById("pIgnoreResRegexs").value);
}

let oauthPollTimer = null;
async function refreshOauthStatus() {
  const st = await rpc("chatgptOauthStatus").catch(() => null);
  const textEl = document.getElementById("oauthStateText");
  const codeRow = document.getElementById("oauthCodeRow");
  const userCodeEl = document.getElementById("oauthUserCode");
  const startBtn = document.getElementById("oauthStartBtn");
  const cancelBtn = document.getElementById("oauthCancelBtn");
  const logoutBtn = document.getElementById("oauthLogoutBtn");
  if (!textEl || !st) return;

  clearTimeout(oauthPollTimer);
  if (st.status === "pending") {
    textEl.textContent = "正在等待 ChatGPT 授权确认…";
    codeRow.classList.remove("hidden");
    userCodeEl.textContent = st.userCode || "";
    startBtn.classList.add("hidden");
    cancelBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    oauthPollTimer = setTimeout(refreshOauthStatus, 3000);
  } else if (st.loggedIn) {
    const exp = st.account?.expiresAt ? new Date(st.account.expiresAt).toLocaleString() : "";
    textEl.textContent = `已登录：${st.account?.email || "ChatGPT 账号"} · ${st.account?.planType || "Plus/Pro"}${exp ? ` · 有效期至 ${exp}` : ""}`;
    codeRow.classList.add("hidden");
    startBtn.classList.remove("hidden");
    startBtn.textContent = "重新登录";
    cancelBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
  } else {
    textEl.textContent = st.error ? `授权失败：${st.error}` : "尚未登录 ChatGPT OAuth 账号";
    codeRow.classList.add("hidden");
    startBtn.classList.remove("hidden");
    startBtn.textContent = "发起设备码登录";
    cancelBtn.classList.add("hidden");
    logoutBtn.classList.add("hidden");
  }
}

function renderExperts() {
  const all = [...(config.customExperts || []), ...BUILTIN_AI_EXPERTS];
  populateSelect(
    "activeExpertSel",
    [
      { value: "smart", label: "智能选择" },
      ...all.map((e) => ({ value: e.id, label: e.name })),
    ],
    config.activeExpertId || "smart",
  );

  const list = document.getElementById("expertsList");
  list.innerHTML = "";
  for (const exp of all) {
    const isCustom = (config.customExperts || []).some((c) => c.id === exp.id);
    const card = document.createElement("div");
    card.className = "list-item";
    card.innerHTML = `
      <div class="list-head">
        <div><span class="list-title">${exp.name}</span><span class="list-meta">${isCustom ? "自定义" : "内置"}</span></div>
        ${isCustom ? `<button class="btn btn-sm btn-danger" data-del-exp="${exp.id}">删除</button>` : ""}
      </div>
      <div class="row-sub">${exp.description || ""}</div>
      ${exp.matches?.length ? `<div class="row-sub mono" style="margin-top:4px;">匹配站点：${exp.matches.join(", ")}</div>` : ""}
    `;
    list.appendChild(card);
  }

  list.querySelectorAll("[data-del-exp]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.delExp;
      config.customExperts = (config.customExperts || []).filter((e) => e.id !== id);
      if (config.activeExpertId === id) config.activeExpertId = "smart";
      config = await rpc("saveConfig", {
        customExperts: config.customExperts,
        activeExpertId: config.activeExpertId,
      });
      renderExperts();
      flashStatus("已删除自定义专家");
    });
  });
}

function renderGlossaries() {
  const builtinList = document.getElementById("builtinGlossaryList");
  builtinList.innerHTML = "";
  for (const g of BUILTIN_GLOSSARIES) {
    const enabled = Object.prototype.hasOwnProperty.call(config.builtinGlossaryEnabled || {}, g.id)
      ? Boolean(config.builtinGlossaryEnabled[g.id])
      : g.enabled;
    const item = document.createElement("div");
    item.className = "list-item";
    item.innerHTML = `
      <div class="list-head">
        <div><span class="list-title">${g.name}</span><span class="list-meta">${g.entries.length} 条</span></div>
        <input type="checkbox" class="toggle-switch" data-bg-id="${g.id}" ${enabled ? "checked" : ""} />
      </div>
      <div class="row-sub">${g.entries.slice(0, 5).map((e) => `${e.source} → ${e.target}`).join(" · ")}</div>
    `;
    builtinList.appendChild(item);
  }
  builtinList.querySelectorAll("[data-bg-id]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      config.builtinGlossaryEnabled = {
        ...(config.builtinGlossaryEnabled || {}),
        [cb.dataset.bgId]: cb.checked,
      };
      config = await rpc("saveConfig", { builtinGlossaryEnabled: config.builtinGlossaryEnabled });
      flashStatus("术语库状态已更新");
    });
  });

  const customList = document.getElementById("customGlossaryList");
  customList.innerHTML = "";
  const customs = config.glossaries || [];
  if (!customs.length) {
    customList.innerHTML = '<div class="row-sub" style="margin-bottom:8px;">尚未创建自定义术语库。</div>';
  }
  customs.forEach((g, idx) => {
    const item = document.createElement("div");
    item.className = "list-item";
    item.innerHTML = `
      <div class="list-head">
        <div><span class="list-title">${g.name}</span><span class="list-meta">${g.entries?.length || 0} 条</span></div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="checkbox" class="toggle-switch" data-cg-toggle="${idx}" ${g.enabled ? "checked" : ""} />
          <button class="btn btn-sm" data-cg-export="${idx}">导出 CSV</button>
          <button class="btn btn-sm btn-danger" data-cg-del="${idx}">删除</button>
        </div>
      </div>
      <div class="row-sub">${(g.entries || []).slice(0, 6).map((e) => `${e.source} → ${e.target}`).join(" · ")}</div>
    `;
    customList.appendChild(item);
  });

  customList.querySelectorAll("[data-cg-toggle]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      config.glossaries[Number(cb.dataset.cgToggle)].enabled = cb.checked;
      config = await rpc("saveConfig", { glossaries: config.glossaries });
      flashStatus("术语库状态已保存");
    });
  });
  customList.querySelectorAll("[data-cg-export]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = config.glossaries[Number(btn.dataset.cgExport)];
      const csv = serializeGlossaryCsv(g.entries);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${g.name || "glossary"}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  });
  customList.querySelectorAll("[data-cg-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.cgDel);
      config.glossaries = config.glossaries.filter((_, i) => i !== idx);
      config = await rpc("saveConfig", { glossaries: config.glossaries });
      renderGlossaries();
      flashStatus("已删除术语库");
    });
  });
}

async function refreshDiagnostics() {
  const stats = await rpc("getCacheStats").catch(() => ({ databases: 0, entries: 0 }));
  document.getElementById("cacheStats").textContent =
    `本地已缓存 ${stats.entries} 条段落译文，分布在 ${stats.databases} 个独立 IndexedDB 分库中。`;
  const snap = await rpc("getPermitSnapshot").catch(() => []);
  document.getElementById("permitSnapshot").textContent = JSON.stringify(snap, null, 2);
}

async function saveAll() {
  captureProviderForm(currentEditProviderId);

  const rawCustomRules = document.getElementById("customSiteRules").value.trim();
  let customSiteRules = [];
  if (rawCustomRules) {
    const valRes = await rpc("validateRules", { rules: rawCustomRules }).catch((e) => ({ ok: false, errors: [e.message] }));
    if (!valRes?.ok) {
      flashStatus(`自定义规则校验失败：${(valRes?.errors || []).join("; ")}`, true);
      return;
    }
    customSiteRules = JSON.parse(rawCustomRules);
    if (!Array.isArray(customSiteRules)) customSiteRules = [customSiteRules];
  }

  const modeUrlParsed = parseJsonOrFallback(document.getElementById("modeByUrlJson").value, {}, "按网址模式 JSON");
  const modeLangParsed = parseJsonOrFallback(document.getElementById("modeByLangJson").value, {}, "按语种模式 JSON");
  const themePatParsed = parseJsonOrFallback(document.getElementById("themePatternsJson").value, {}, "按网址主题 JSON");
  const voicesParsed = parseJsonOrFallback(document.getElementById("selectionVoicesJson").value, {}, "TTS 语音 JSON");
  for (const chk of [modeUrlParsed, modeLangParsed, themePatParsed, voicesParsed]) {
    if (!chk.ok) {
      flashStatus(chk.error, true);
      return;
    }
  }

  config.uiLanguage = document.getElementById("uiLanguageSel").value || "auto";
  setUiLocaleOverride(config.uiLanguage);

  config.enabled = document.getElementById("masterEnabled").checked;
  config.activeProvider = document.getElementById("activeProviderSel").value;
  config.sceneServices = {
    webpage: document.getElementById("sceneWebpageSel").value,
    mouseHover: document.getElementById("sceneHoverSel").value,
    selection: document.getElementById("sceneSelectionSel").value,
    screenshotArea: document.getElementById("sceneAreaSel").value,
    inputBox: document.getElementById("sceneInputSel").value,
  };
  config.targetLanguage = document.getElementById("targetLangSel").value;
  config.theme = document.getElementById("themeSel").value;
  config.translationMode = document.getElementById("modeSel").value;
  config.translationArea = document.getElementById("areaSel").value;
  config.translationPosition = document.getElementById("posSel").value;
  config.translationFont = document.getElementById("translationFont").value.trim() || "inherit";
  config.translationFontSize = document.getElementById("translationFontSize").value.trim() || "inherit";
  config.translationColor = document.getElementById("translationColor").value.trim();
  config.translationLineHeight = document.getElementById("translationLineHeight").value.trim() || "inherit";
  config.translationSpacing = Math.max(0, Math.min(24, Number(document.getElementById("spacingInput").value) || 0));
  config.lineBreakMaxTextCount = Math.max(0, Number(document.getElementById("lineBreakMaxTextCount").value) || 0);
  config.translationMask = document.getElementById("translationMask").checked;
  config.enableEditTranslation = document.getElementById("enableEditTranslation").checked;
  config.translateToPageEndImmediately = document.getElementById("translateToPageEndImmediately").checked;
  config.immediateConcurrency = Math.max(1, Math.min(8, Number(document.getElementById("immediateConcurrency").value) || 4));
  config.enablePreLineTranslation = document.getElementById("enablePreLineTranslation").checked;
  config.enableRichInlineTags = document.getElementById("enableRichInlineTags").checked;
  config.enableSearchEnhancement = document.getElementById("enableSearchEnhancement").checked;
  config.enableCache = document.getElementById("enableCache").checked;

  config.showFloatingBall = document.getElementById("showFloatingBall").checked;
  config.floatBallPosition = document.getElementById("floatBallPosition").value || "right";
  const rawTrans = Number(document.getElementById("floatBallTransparency").value);
  config.floatBallTransparency = Number.isFinite(rawTrans) ? rawTrans : 30;
  config.floatBallBlockUrls = linesToArray(document.getElementById("floatBallBlockUrls").value);

  config.enableHoverTranslate = document.getElementById("enableHoverTranslate").checked;
  config.hoverModifierKey = document.getElementById("hoverKey").value;
  config.hoverDirectMode = document.getElementById("hoverDirectMode").checked;

  const selEnabled = document.getElementById("enableSelectionTranslate").checked;
  const selStyle = document.getElementById("selectionTriggerSel").value || "icon-click";
  config.selectionTriggerMode = selEnabled ? selStyle : "off";
  config.selectionMode = selEnabled ? (selStyle === "direct" ? "direct" : "icon") : "off";
  config.selectionDictionary = document.getElementById("selectionDictionary").checked;
  config.selectionAutoRead = document.getElementById("selectionAutoRead").checked;
  config.selectionSitePatterns = linesToArray(document.getElementById("selectionSitePatterns").value);
  config.selectionBlockUrls = linesToArray(document.getElementById("selectionBlockUrls").value);
  config.selectionVoices = voicesParsed.value;

  config.enableScreenshotArea = document.getElementById("enableScreenshotArea").checked;
  config.screenshotHoldKey = (document.getElementById("screenshotHoldKey").value.trim() || "z")[0].toLowerCase();

  config.enableInputTranslation = document.getElementById("enableInputTranslation").checked;
  config.enableTripleSpaceInput = document.getElementById("enableTripleSpaceInput").checked;
  config.inputTargetLanguage = document.getElementById("inputTargetLangSel").value;
  config.inputMode = document.getElementById("inputTriggerModeSel").value || "both";
  config.inputTranslationMode = document.getElementById("inputModeSel").value;
  config.inputStartingKey = document.getElementById("inputStartingKey").value.trim() || "//";
  config.inputTrailingTriggerTimes = Math.max(2, Math.min(5, Number(document.getElementById("inputTrailingTimes").value) || 3));
  config.inputConfirmLength = Math.max(20, Number(document.getElementById("inputConfirmLength").value) || 200);
  config.inputShowTargetBar = document.getElementById("inputShowTargetBar").checked;
  config.enableEnToZhInputTargetLang = document.getElementById("enableEnToZhInput").checked;
  config.inputBlockUrls = linesToArray(document.getElementById("inputBlockUrls").value);

  config.activeExpertId = document.getElementById("activeExpertSel").value;
  config.aiRefined = {
    enabled: document.getElementById("aiRefinedEnabled").checked,
    enableArticleTerminology: document.getElementById("aiRefinedTerms").checked,
    showExtractionResults: true,
    showHighlights: document.getElementById("aiRefinedHighlights").checked,
  };

  config.autoTranslateDomains = linesToArray(document.getElementById("autoDomains").value);
  config.userBlockUrls = linesToArray(document.getElementById("blockUrls").value);
  config.dualModeDomains = linesToArray(document.getElementById("dualDomains").value);
  config.translationOnlyDomains = linesToArray(document.getElementById("onlyDomains").value);
  config.wholePageDomains = linesToArray(document.getElementById("wholePageDomains").value);
  config.mainAreaDomains = linesToArray(document.getElementById("mainAreaDomains").value);
  config.alwaysTranslateLangs = csvToArray(document.getElementById("alwaysTranslateLangs").value);
  config.neverTranslateLangs = csvToArray(document.getElementById("neverTranslateLangs").value);
  config.translationLanguagePairs = parsePairsInput(document.getElementById("translationLanguagePairs").value);
  config.translationModeUrlPattern = modeUrlParsed.value;
  config.translationModeLanguagePattern = modeLangParsed.value;
  config.translationThemePatterns = themePatParsed.value;
  config.customSiteRules = customSiteRules;
  config.remoteRules = {
    ...(config.remoteRules || {}),
    enabled: document.getElementById("remoteRulesEnabled").checked,
    url: document.getElementById("remoteRulesUrl").value.trim(),
    refreshHours: Math.max(1, Number(document.getElementById("remoteRulesHours").value) || 24),
  };

  config.localShortcuts = {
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
  };

  config.enablePiiMasking = document.getElementById("enablePiiMasking").checked;
  config.debug = document.getElementById("debugMode").checked;
  config.customGlobalCss = document.getElementById("customGlobalCss").value;

  config = await rpc("saveConfig", config);
  updateThemePreview();
  flashStatus("已自动保存");
}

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

function setupAutoSave() {
  const bindEl = (el) => {
    if (!el || AUTO_SAVE_IGNORE_IDS.has(el.id)) return;
    if (el.dataset.bgId || el.dataset.cgToggle !== undefined) return;
    if (el.classList.contains("recorder")) return;
    const tag = el.tagName;
    const type = (el.type || "").toLowerCase();
    if (tag === "SELECT" || type === "checkbox" || type === "radio") {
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
}

async function init() {
  setupNavigation();
  setupShortcutRecorders();
  config = await rpc("getConfig");
  setUiLocaleOverride(config.uiLanguage);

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

  currentEditProviderId = config.activeProvider;
  loadProviderForm(currentEditProviderId);
  document.getElementById("providerEditSel").addEventListener("change", (ev) => {
    captureProviderForm(currentEditProviderId);
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
      saveAll();
    }
    currentEditProviderId = ev.target.value;
    loadProviderForm(currentEditProviderId);
  });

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
  document.getElementById("inputConfirmLength").value = config.inputConfirmLength || 200;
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

  const previewList = SITE_RULES.slice(0, 24).map((r) => r.id).join("、");
  document.getElementById("builtinRulesSummary").textContent =
    `已内置 ${SITE_RULES.length} 个主流网站精准规则（包含 ${previewList} 等 ${SITE_RULES.length} 项）：`;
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

  // Wire quick theme swatches + color picker + instant live preview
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
    if (!colorPicker || !colorText) return;
    const val = colorText.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) colorPicker.value = val;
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
  renderExperts();
  renderGlossaries();
  setupAutoSave();

  // OAuth Buttons
  document.getElementById("oauthStartBtn").addEventListener("click", async () => {
    await rpc("chatgptOauthStart");
    refreshOauthStatus();
  });
  document.getElementById("oauthCancelBtn").addEventListener("click", async () => {
    await rpc("chatgptOauthCancel");
    refreshOauthStatus();
  });
  document.getElementById("oauthLogoutBtn").addEventListener("click", async () => {
    await rpc("chatgptOauthLogout");
    refreshOauthStatus();
  });
  document.getElementById("oauthCopyCodeBtn").addEventListener("click", async () => {
    const code = document.getElementById("oauthUserCode").textContent;
    if (code) await navigator.clipboard.writeText(code);
    flashStatus("✓ 设备代码已复制");
  });
  document.getElementById("importCodexBtn").addEventListener("click", async () => {
    const raw = document.getElementById("codexAuthJsonInput").value.trim();
    if (!raw) return;
    try {
      await rpc("chatgptOauthImportCodex", { json: raw });
      document.getElementById("codexAuthJsonInput").value = "";
      await refreshOauthStatus();
      flashStatus("✓ Codex auth.json 导入成功");
    } catch (err) {
      flashStatus(`导入失败：${err.message}`, true);
    }
  });
  document.getElementById("refreshChatgptModelsBtn").addEventListener("click", async () => {
    const models = await rpc("chatgptOauthModels", { force: true }).catch(() => []);
    if (models.length) {
      document.getElementById("pModel").value = models[0];
      flashStatus(`✓ 已获取到 ${models.length} 个模型 (${models.slice(0, 3).join(", ")}...)`);
    }
  });

  // Remote rules sync & validate rules
  document.getElementById("refreshRemoteRulesBtn").addEventListener("click", async () => {
    await saveAll();
    const st = document.getElementById("remoteRulesStatus");
    st.textContent = "同步中…";
    const res = await rpc("refreshRemoteRules").catch((e) => ({ error: e.message }));
    st.textContent = res?.error
      ? `同步失败：${res.error}`
      : `已同步 ${res?.rules?.length || 0} 条规则 (${new Date().toLocaleTimeString()})`;
  });
  document.getElementById("validateRulesBtn").addEventListener("click", async () => {
    const raw = document.getElementById("customSiteRules").value.trim();
    const out = document.getElementById("rulesValidationMsg");
    if (!raw) {
      out.textContent = "当前为空，无需校验";
      await saveAll();
      return;
    }
    const res = await rpc("validateRules", { rules: raw });
    if (res.ok) {
      out.style.color = "#059669";
      out.textContent = "✓ 规则结构完全合法";
      await saveAll();
    } else {
      out.style.color = "#dc2626";
      out.textContent = `✕ ${(res.errors || []).join(" | ")}`;
    }
  });

  document.getElementById("testOneServiceBtn").addEventListener("click", async () => {
    await saveAll();
    const out = document.getElementById("oneTestResult");
    out.textContent = "测试中…";
    const res = await rpc("testService", { providerId: currentEditProviderId });
    out.innerHTML = res.ok
      ? `<span class="status-tag status-ok">服务正常 ${res.latencyMs}ms</span> ${res.sample}`
      : `<span class="status-tag status-err">失败 ${res.latencyMs}ms</span> ${res.error}`;
  });

  document.getElementById("testAllServicesBtn").addEventListener("click", async () => {
    await saveAll();
    const out = document.getElementById("batchTestResult");
    out.textContent = "批量测速中…";
    const ids = Object.keys(config.providers || {}).filter((id) => {
      const p = config.providers[id];
      return p.type === "google-free" || p.type === "bing-free" || p.type === "mock" || p.apiKey || p.accessKeyId || p.secretId || p.appId || p.appKey || p.token;
    });
    const results = await Promise.all(
      ids.map(async (id) => ({ id, ...(await rpc("testService", { providerId: id })) })),
    );
    out.textContent = results.map((r) => `${r.id}: ${r.ok ? `${r.latencyMs}ms✓` : "失败"}`).join(" | ");
  });

  document.getElementById("addExpertBtn").addEventListener("click", async () => {
    const name = document.getElementById("newExpertName").value.trim();
    const prompt = document.getElementById("newExpertPrompt").value.trim();
    if (!name || !prompt) {
      flashStatus("请填写专家名称与 System Prompt", true);
      return;
    }
    const exp = {
      id: `custom-${Date.now()}`,
      name,
      description: "用户自定义专家策略",
      matches: csvToArray(document.getElementById("newExpertMatches").value),
      systemPrompt: prompt,
    };
    config.customExperts = [...(config.customExperts || []), exp];
    config = await rpc("saveConfig", { customExperts: config.customExperts });
    document.getElementById("newExpertName").value = "";
    document.getElementById("newExpertMatches").value = "";
    document.getElementById("newExpertPrompt").value = "";
    renderExperts();
    flashStatus("✓ 自定义 AI 专家已添加");
  });

  document.getElementById("addGlossaryBtn").addEventListener("click", async () => {
    const name = document.getElementById("newGlossaryName").value.trim();
    const entries = parseGlossaryCsv(document.getElementById("newGlossaryCsv").value);
    if (!name || !entries.length) {
      flashStatus("请填写术语库名称和至少一条有效词条", true);
      return;
    }
    const g = {
      id: `gloss-${Date.now()}`,
      name,
      enabled: true,
      matches: csvToArray(document.getElementById("newGlossaryMatches").value),
      entries,
    };
    config.glossaries = [...(config.glossaries || []), g];
    config = await rpc("saveConfig", { glossaries: config.glossaries });
    document.getElementById("newGlossaryName").value = "";
    document.getElementById("newGlossaryMatches").value = "";
    document.getElementById("newGlossaryCsv").value = "";
    renderGlossaries();
    flashStatus(`✓ 已保存术语库（${entries.length} 条）`);
  });

  const csvFile = document.getElementById("glossaryCsvFile");
  document.getElementById("importGlossaryCsvBtn").addEventListener("click", () => csvFile.click());
  csvFile.addEventListener("change", async () => {
    const f = csvFile.files?.[0];
    if (!f) return;
    document.getElementById("newGlossaryName").value = f.name.replace(/\.[^.]+$/, "");
    document.getElementById("newGlossaryCsv").value = await f.text();
  });

  document.getElementById("openChromeShortcutsBtn").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
  });

  document.getElementById("exportBtn").addEventListener("click", async () => {
    await saveAll();
    const includeTerms = document.getElementById("exportIncludeTerms").checked;
    const includeSecrets = document.getElementById("exportIncludeSecrets").checked;
    const password = document.getElementById("cryptoPass").value;
    const data = await rpc("exportConfig", { includeTerms, includeSecrets, password });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `open-translate-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus("✓ 配置备份已导出");
  });

  const importFile = document.getElementById("importFile");
  document.getElementById("importBtn").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    const f = importFile.files?.[0];
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      const password = document.getElementById("cryptoPass").value;
      await rpc("importEncryptedConfig", { config: parsed, password });
      location.reload();
    } catch (err) {
      flashStatus(`导入失败：${err.message}`, true);
    }
  });

  document.getElementById("clearCacheBtn").addEventListener("click", async () => {
    const res = await rpc("clearCache");
    await refreshDiagnostics();
    flashStatus(`✓ 已清空 ${res?.clearedCount || 0} 条缓存`);
  });
  document.getElementById("refreshPermitBtn").addEventListener("click", refreshDiagnostics);
  document.getElementById("resetAllBtn").addEventListener("click", async () => {
    if (!confirm("确定要恢复全部出厂默认设置吗？")) return;
    await rpc("resetConfig");
    location.reload();
  });

  await refreshDiagnostics();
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

init();
