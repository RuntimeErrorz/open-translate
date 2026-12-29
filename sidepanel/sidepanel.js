import { CONFIG_STORAGE_KEY, LANGUAGES, mergeConfig } from "../shared/constants.js";
import { QUICK_GLOSSARY_ID, QUICK_GLOSSARY_NAME, buildUnifiedGlossaries } from "../shared/ai-experts.js";
import { getActiveTab, rpc, sendTabMessage } from "../shared/rpc.js";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.js";

const HISTORY_KEY = "bilingualFlowSideHistory";

let activePort = null;
let config = null;
let chatMessages = [];
let lastTranslation = "";
let chatInFlight = false;
let activeTabName = "translate";
let streamGen = 0;
let activeStreamingMsg = null;
let activeStreamingDiv = null;

async function init() {
  config = await rpc("getConfig");
  setUiLocaleOverride(config.uiLanguage);
  applyI18nToDom(document);

  const statusEl = document.getElementById("streamStatus");
  const providerSel = document.getElementById("providerSel");
  const langSel = document.getElementById("langSel");
  const inputText = document.getElementById("inputText");
  const output = document.getElementById("output");
  const historyList = document.getElementById("historyList");

  // Tabs switching
  const tabBtns = Array.from(document.querySelectorAll(".tab-btn"));
  const panes = Array.from(document.querySelectorAll(".pane"));
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      activeTabName = target;
      tabBtns.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });
      panes.forEach((p) => p.classList.toggle("active", p.id === `pane-${target}`));
      if (target === "page") refreshPageTab();
    });
  });

  for (const [id, p] of Object.entries(config.providers || {})) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = p.name || id;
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

  function stopStream() {
    streamGen += 1;
    chatInFlight = false;
    if (activeStreamingMsg) {
      if (activeStreamingMsg.content === "…") {
        const idx = chatMessages.indexOf(activeStreamingMsg);
        if (idx >= 0) chatMessages.splice(idx, 1);
      } else if (activeStreamingMsg.ephemeral) {
        activeStreamingMsg.ephemeral = false;
      }
      activeStreamingMsg = null;
      activeStreamingDiv = null;
      renderChat();
    }
    if (activePort) {
      const p = activePort;
      activePort = null;
      try {
        p.postMessage({ type: "abort" });
        p.disconnect();
      } catch {}
    }
  }

  // History persistence (cap per-entry length to protect chrome.storage.local 10MB quota)
  const MAX_HISTORY_TEXT_LEN = 4000;
  let historyItems = [];
  async function loadHistory() {
    const data = await chrome.storage.local.get(HISTORY_KEY).catch(() => ({}));
    historyItems = Array.isArray(data?.[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
    renderHistory();
  }
  async function saveHistoryEntry(source, translated, to) {
    const limit = Math.max(5, Number(config.sidePanelHistoryLimit) || 20);
    const entry = {
      source: String(source || "").slice(0, MAX_HISTORY_TEXT_LEN),
      translated: String(translated || "").slice(0, MAX_HISTORY_TEXT_LEN),
      to,
      at: Date.now(),
    };
    historyItems = [entry, ...historyItems].slice(0, limit);
    await chrome.storage.local.set({ [HISTORY_KEY]: historyItems }).catch(() => {});
    renderHistory();
  }
  function renderHistory() {
    historyList.textContent = "";
    if (!historyItems.length) {
      const empty = document.createElement("div");
      empty.style.color = "var(--muted)";
      empty.textContent = t("side.noHistory");
      historyList.appendChild(empty);
      return;
    }
    for (const item of historyItems) {
      const row = document.createElement("div");
      row.className = "hist-item";
      row.setAttribute("role", "button");
      row.tabIndex = 0;
      const srcDiv = document.createElement("div");
      srcDiv.style.fontWeight = "600";
      srcDiv.textContent = item.source.slice(0, 70);
      const outDiv = document.createElement("div");
      outDiv.style.color = "var(--muted)";
      outDiv.textContent = item.translated.slice(0, 90);
      row.append(srcDiv, outDiv);
      const loadEntry = () => {
        inputText.value = item.source;
        lastTranslation = item.translated;
        output.textContent = item.translated;
      };
      row.addEventListener("click", loadEntry);
      row.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          loadEntry();
        }
      });
      historyList.appendChild(row);
    }
  }

  document.getElementById("clearHistoryBtn").addEventListener("click", async () => {
    historyItems = [];
    await chrome.storage.local.set({ [HISTORY_KEY]: [] }).catch(() => {});
    renderHistory();
  });

  function startTranslate() {
    const text = inputText.value.trim();
    if (!text) return;
    stopStream();

    lastTranslation = "";
    output.textContent = "";
    statusEl.textContent = "流式生成中…";
    const port = chrome.runtime.connect({ name: "fetchStream" });
    activePort = port;
    let settled = false;

    const releasePort = () => {
      if (activePort === port) activePort = null;
      try { port.disconnect(); } catch {}
    };

    port.onMessage.addListener((msg) => {
      if (activePort !== port) return;
      if (msg.type === "delta") {
        lastTranslation = msg.full || "";
        output.textContent = lastTranslation;
      } else if (msg.type === "done") {
        settled = true;
        const result = msg.full || "";
        lastTranslation = result;
        output.textContent = result;
        statusEl.textContent = "完成";
        releasePort();
        if (result) saveHistoryEntry(text, result, langSel.value);
      } else if (msg.type === "error") {
        settled = true;
        lastTranslation = "";
        output.textContent = `错误：${msg.error}`;
        statusEl.textContent = "失败";
        releasePort();
      }
    });

    port.onDisconnect.addListener(() => {
      if (activePort === port) activePort = null;
      if (!settled) {
        statusEl.textContent = "连接已中断";
      }
    });

    port.postMessage({
      type: "start",
      text,
      providerId: providerSel.value,
      to: langSel.value,
    });
  }

  document.getElementById("translateBtn").addEventListener("click", startTranslate);
  document.getElementById("stopBtn").addEventListener("click", () => {
    stopStream();
    statusEl.textContent = "已中止";
  });
  document.getElementById("copyBtn").addEventListener("click", async () => {
    if (!lastTranslation) return;
    try {
      await navigator.clipboard.writeText(lastTranslation);
      statusEl.textContent = t("common.copied");
    } catch {
      statusEl.textContent = t("common.failed");
    }
  });
  inputText.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") startTranslate();
  });

  // Unified Glossary management (syncs directly into config.glossaries[id="quick-glossary"])
  const gList = document.getElementById("glossaryList");
  const gSource = document.getElementById("gSource");
  const gTarget = document.getElementById("gTarget");

  function getQuickGlossaryEntries() {
    const { glossaries } = buildUnifiedGlossaries(config);
    const quick = glossaries.find((g) => g.id === QUICK_GLOSSARY_ID);
    return quick?.entries || [];
  }

  async function saveQuickGlossaryEntries(entries) {
    const { glossaries } = buildUnifiedGlossaries(config);
    let quick = glossaries.find((g) => g.id === QUICK_GLOSSARY_ID);
    if (!quick) {
      quick = { id: QUICK_GLOSSARY_ID, name: QUICK_GLOSSARY_NAME, enabled: true, matches: [], entries: [] };
      glossaries.unshift(quick);
    }
    quick.entries = entries;
    config = await rpc("saveConfig", { glossaries, glossary: [] });
    renderGlossary();
  }

  function renderGlossary() {
    gList.textContent = "";
    const entries = getQuickGlossaryEntries();
    entries.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "g-item";
      const label = document.createElement("span");
      label.textContent = `${item.source} → ${item.target}`;
      const delBtn = document.createElement("button");
      delBtn.className = "g-del";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        const next = entries.filter((_, i) => i !== idx);
        await saveQuickGlossaryEntries(next).catch(() => {});
      });
      row.append(label, delBtn);
      gList.appendChild(row);
    });
  }

  document.getElementById("gAddBtn").addEventListener("click", async () => {
    const source = gSource.value.trim();
    const target = gTarget.value.trim();
    if (!source || !target) return;
    const existing = getQuickGlossaryEntries();
    const key = source.toLowerCase();
    const next = existing.filter((e) => String(e?.source || "").trim().toLowerCase() !== key);
    next.push({ source, target });
    try {
      await saveQuickGlossaryEntries(next);
      gSource.value = "";
      gTarget.value = "";
      statusEl.textContent = "术语已保存";
    } catch (err) {
      statusEl.textContent = `术语保存失败：${err?.message || "未知错误"}`;
    }
  });

  // Migrate legacy flat config.glossary automatically if present
  if (Array.isArray(config.glossary) && config.glossary.length > 0) {
    const { glossaries } = buildUnifiedGlossaries(config);
    config = await rpc("saveConfig", { glossaries, glossary: [] }).catch(() => config);
  }

  // --- Tab 2: AI Chat & Explain Selection ---
  const chatLog = document.getElementById("chatLog");
  const chatInput = document.getElementById("chatInput");

  function renderChat() {
    const nearBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 48;
    chatLog.textContent = "";
    activeStreamingDiv = null;
    for (const m of chatMessages) {
      const div = document.createElement("div");
      div.className = `msg ${m.role}`;
      div.textContent = m.content;
      if (m === activeStreamingMsg) activeStreamingDiv = div;
      chatLog.appendChild(div);
    }
    if (nearBottom) chatLog.scrollTop = chatLog.scrollHeight;
  }

  async function sendChat(promptText, includePageContext = false) {
    const content = promptText.trim();
    if (!content || chatInFlight) return;
    stopStream();
    const myGen = ++streamGen;
    chatInFlight = true;

    let pageContext = "";
    if (includePageContext) {
      const tab = await getActiveTab().catch(() => null);
      if (myGen !== streamGen) {
        chatInFlight = false;
        return;
      }
      if (tab?.id) {
        const snap = await sendTabMessage(tab.id, "getPageTextSnapshot", { maxChars: 2800 }, { frameId: 0 });
        if (myGen !== streamGen) {
          chatInFlight = false;
          return;
        }
        if (snap.ok && snap.value?.text) {
          pageContext = `Page URL: ${snap.value.url || tab.url || ""}\nTitle: ${snap.value.title || tab.title || ""}\n\nArticle Excerpt:\n${snap.value.text}`;
        } else if (tab.url) {
          pageContext = `Page URL: ${tab.url}\nTitle: ${tab.title || ""}`;
        }
      }
    }

    const validHistory = chatMessages
      .filter((m) => !m.ephemeral && m.content && m.content !== "…")
      .map(({ role, content: c }) => ({ role, content: c }));
    // Cap conversation context sent to LLM (last 20 turns / ~16k chars) to prevent HTTP 400 overflow
    const requestHistory = [];
    let historyChars = content.length;
    for (let i = validHistory.length - 1; i >= 0 && requestHistory.length < 20; i--) {
      const item = validHistory[i];
      if (historyChars + item.content.length > 16000) break;
      requestHistory.unshift(item);
      historyChars += item.content.length;
    }
    requestHistory.push({ role: "user", content });

    chatMessages.push({ role: "user", content });
    const assistantMsg = { role: "assistant", content: "…", ephemeral: true };
    chatMessages.push(assistantMsg);
    if (chatMessages.length > 60) chatMessages = chatMessages.slice(-60);
    activeStreamingMsg = assistantMsg;
    renderChat();
    chatLog.scrollTop = chatLog.scrollHeight;
    statusEl.textContent = "AI 思考中…";

    const port = chrome.runtime.connect({ name: "fetchStream" });
    activePort = port;
    let settled = false;

    const releasePort = () => {
      chatInFlight = false;
      if (activeStreamingMsg === assistantMsg) {
        activeStreamingMsg = null;
        activeStreamingDiv = null;
      }
      if (activePort === port) activePort = null;
      try { port.disconnect(); } catch {}
    };

    port.onMessage.addListener((msg) => {
      if (activePort !== port || myGen !== streamGen) return;
      if (msg.type === "delta") {
        assistantMsg.content = msg.full;
        if (activeStreamingDiv?.isConnected) {
          const nearBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 48;
          activeStreamingDiv.textContent = msg.full;
          if (nearBottom) chatLog.scrollTop = chatLog.scrollHeight;
        } else {
          renderChat();
        }
      } else if (msg.type === "done") {
        settled = true;
        assistantMsg.content = msg.full || "";
        assistantMsg.ephemeral = !assistantMsg.content;
        releasePort();
        renderChat();
        statusEl.textContent = "完成";
      } else if (msg.type === "error") {
        settled = true;
        assistantMsg.content = `错误：${msg.error}`;
        assistantMsg.ephemeral = true;
        releasePort();
        renderChat();
        statusEl.textContent = "失败";
      }
    });

    port.onDisconnect.addListener(() => {
      chatInFlight = false;
      if (activeStreamingMsg === assistantMsg) {
        activeStreamingMsg = null;
        activeStreamingDiv = null;
      }
      if (activePort === port) activePort = null;
      if (!settled && myGen === streamGen) {
        if (assistantMsg.content === "…") {
          assistantMsg.content = "连接已中断";
        }
        assistantMsg.ephemeral = true;
        renderChat();
        statusEl.textContent = "连接已中断";
      }
    });

    port.postMessage({
      type: "start",
      mode: "chat",
      providerId: providerSel.value,
      messages: requestHistory,
      pageContext,
    });
  }

  document.getElementById("chatSendBtn").addEventListener("click", () => {
    const val = chatInput.value;
    if (chatInFlight || !val.trim()) return;
    chatInput.value = "";
    sendChat(val, true);
  });
  document.getElementById("chatStopBtn").addEventListener("click", () => {
    stopStream();
    statusEl.textContent = "已中止";
  });
  document.getElementById("clearChatBtn").addEventListener("click", () => {
    stopStream();
    chatMessages = [];
    renderChat();
  });
  chatInput.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      const val = chatInput.value;
      if (chatInFlight || !val.trim()) return;
      chatInput.value = "";
      sendChat(val, true);
    }
  });
  document.getElementById("explainSelBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "getPageStatus");
    if (!res.ok) {
      statusEl.textContent = t("popup.toggleFailed");
      return;
    }
    const sel = res.value?.selectedText || "";
    if (!sel) {
      statusEl.textContent = t("side.noSelection");
      return;
    }
    sendChat(`请精准翻译并解释以下选中内容的核心语义与专业术语：\n\n${sel}`, true);
  });

  // --- Tab 3: Page Status & AI Refined Context ---
  const pageInfo = document.getElementById("pageInfo");
  const aiRefinedBody = document.getElementById("aiRefinedBody");

  async function refreshPageTab() {
    const tab = await getActiveTab().catch(() => null);
    if (!tab?.id) {
      pageInfo.textContent = t("side.loadFailed");
      return;
    }
    const res = await sendTabMessage(tab.id, "getPageStatus");
    if (!res.ok) {
      pageInfo.textContent = "当前页面不可读（系统页或尚未加载）。";
      aiRefinedBody.textContent = t("side.aiRefinedEmpty");
      return;
    }
    const st = res.value || {};
    pageInfo.textContent = `${st.active ? "已开启翻译" : "原文未翻译"} · 已译 ${st.translatedCount || 0} 段 · 错误 ${st.errorCount || 0} · 引擎 ${st.providerId || config.activeProvider}`;

    const ctx = st.articleContext;
    aiRefinedBody.textContent = "";
    if (!ctx || (!ctx.theme && !ctx.styleGuide && !Object.keys(ctx.terms || {}).length)) {
      aiRefinedBody.textContent = t("side.aiRefinedEmpty");
      return;
    }
    if (ctx.theme) {
      const p = document.createElement("p");
      p.style.color = "var(--text)";
      p.style.fontWeight = "600";
      p.textContent = t("side.aiRefinedTheme", { theme: ctx.theme });
      aiRefinedBody.appendChild(p);
    }
    if (ctx.styleGuide) {
      const p = document.createElement("p");
      p.style.marginTop = "4px";
      p.textContent = `译风指导：${ctx.styleGuide}`;
      aiRefinedBody.appendChild(p);
    }
    const entries = Object.entries(ctx.terms || {});
    if (entries.length) {
      const title = document.createElement("div");
      title.className = "section-title";
      title.style.marginTop = "8px";
      title.textContent = t("side.aiRefinedTerms", { count: entries.length });
      aiRefinedBody.appendChild(title);
      for (const [k, v] of entries) {
        const row = document.createElement("div");
        row.className = "term-row";
        const s = document.createElement("span");
        s.textContent = k;
        const tSpan = document.createElement("span");
        tSpan.style.color = "var(--primary)";
        tSpan.style.fontWeight = "600";
        tSpan.textContent = String(v);
        row.append(s, tSpan);
        aiRefinedBody.appendChild(row);
      }
    }
  }

  document.getElementById("pageRefreshBtn").addEventListener("click", refreshPageTab);
  document.getElementById("pageToggleBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "toggleTranslatePage");
    if (!res.ok) {
      pageInfo.textContent = t("popup.toggleFailed");
      return;
    }
    setTimeout(refreshPageTab, 300);
  });
  document.getElementById("pageImmediateBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "immediateTranslateToEnd");
    if (!res.ok) {
      pageInfo.textContent = t("popup.toggleFailed");
      return;
    }
    setTimeout(refreshPageTab, 400);
  });
  document.getElementById("pageRulePickerBtn")?.addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "startRulePicker", {}, { frameId: 0 });
    if (!res.ok) {
      pageInfo.textContent = t("popup.toggleFailed");
      return;
    }
    statusEl.textContent = "已在当前页面启动规则拾取器";
  });

  chrome.tabs.onActivated?.addListener(() => {
    if (activeTabName === "page") refreshPageTab();
  });
  chrome.tabs.onUpdated?.addListener((_tabId, info, updatedTab) => {
    if (activeTabName === "page" && info.status === "complete" && updatedTab?.active) refreshPageTab();
  });

  // Live config sync when changed from Popup or Options
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[CONFIG_STORAGE_KEY]) return;
    const prevCfg = config;
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue);
    setUiLocaleOverride(config.uiLanguage);
    applyI18nToDom(document);
    if (
      config.activeProvider &&
      config.activeProvider !== prevCfg?.activeProvider &&
      providerSel.querySelector(`option[value="${CSS.escape(config.activeProvider)}"]`)
    ) {
      providerSel.value = config.activeProvider;
    }
    if (config.targetLanguage && config.targetLanguage !== prevCfg?.targetLanguage) {
      langSel.value = config.targetLanguage;
    }
    renderGlossary();
  });

  renderGlossary();
  await loadHistory();
}

init().catch((err) => {
  const statusEl = document.getElementById("streamStatus");
  if (statusEl) statusEl.textContent = err?.message || "侧边栏初始化失败";
});
