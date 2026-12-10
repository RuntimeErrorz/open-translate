import { LANGUAGES } from "../shared/constants.js";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.js";

const HISTORY_KEY = "bilingualFlowSideHistory";

function rpc(method, data = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ namespace: "bilingualFlow", method, data }, (resp) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (!resp?.ok) reject(new Error(resp?.error || "RPC error"));
      else resolve(resp.value);
    });
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

let activePort = null;
let config = null;
let chatMessages = [];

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
      tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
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
    if (activePort) {
      try {
        activePort.postMessage({ type: "abort" });
        activePort.disconnect();
      } catch {}
      activePort = null;
    }
  }

  // History persistence
  let historyItems = [];
  async function loadHistory() {
    const data = await chrome.storage.local.get(HISTORY_KEY).catch(() => ({}));
    historyItems = Array.isArray(data?.[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
    renderHistory();
  }
  async function saveHistoryEntry(source, translated, to) {
    const limit = Math.max(5, Number(config.sidePanelHistoryLimit) || 20);
    historyItems = [{ source, translated, to, at: Date.now() }, ...historyItems].slice(0, limit);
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
      const srcDiv = document.createElement("div");
      srcDiv.style.fontWeight = "600";
      srcDiv.textContent = item.source.slice(0, 70);
      const outDiv = document.createElement("div");
      outDiv.style.color = "var(--muted)";
      outDiv.textContent = item.translated.slice(0, 90);
      row.append(srcDiv, outDiv);
      row.addEventListener("click", () => {
        inputText.value = item.source;
        output.textContent = item.translated;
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

    output.textContent = "";
    statusEl.textContent = "流式生成中…";
    activePort = chrome.runtime.connect({ name: "fetchStream" });

    activePort.onMessage.addListener((msg) => {
      if (msg.type === "delta") {
        output.textContent = msg.full;
      } else if (msg.type === "done") {
        const result = msg.full || "";
        output.textContent = result;
        statusEl.textContent = "完成";
        activePort = null;
        if (result) saveHistoryEntry(text, result, langSel.value);
      } else if (msg.type === "error") {
        output.textContent = `错误：${msg.error}`;
        statusEl.textContent = "失败";
        activePort = null;
      }
    });

    activePort.postMessage({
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
    await navigator.clipboard.writeText(output.textContent || "");
    statusEl.textContent = t("common.copied");
  });
  inputText.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") startTranslate();
  });

  // Glossary management
  const gList = document.getElementById("glossaryList");
  const gSource = document.getElementById("gSource");
  const gTarget = document.getElementById("gTarget");

  function renderGlossary() {
    gList.textContent = "";
    (config.glossary || []).forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "g-item";
      const label = document.createElement("span");
      label.textContent = `${item.source} → ${item.target}`;
      const delBtn = document.createElement("button");
      delBtn.className = "g-del";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        const next = config.glossary.filter((_, i) => i !== idx);
        config = await rpc("saveConfig", { glossary: next });
        renderGlossary();
      });
      row.append(label, delBtn);
      gList.appendChild(row);
    });
  }

  document.getElementById("gAddBtn").addEventListener("click", async () => {
    const source = gSource.value.trim();
    const target = gTarget.value.trim();
    if (!source || !target) return;
    const next = [...(config.glossary || []), { source, target }];
    config = await rpc("saveConfig", { glossary: next });
    gSource.value = "";
    gTarget.value = "";
    renderGlossary();
  });

  // --- Tab 2: AI Chat & Explain Selection ---
  const chatLog = document.getElementById("chatLog");
  const chatInput = document.getElementById("chatInput");

  function renderChat() {
    chatLog.textContent = "";
    for (const m of chatMessages) {
      const div = document.createElement("div");
      div.className = `msg ${m.role}`;
      div.textContent = m.content;
      chatLog.appendChild(div);
    }
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  async function sendChat(promptText, includePageContext = false) {
    const content = promptText.trim();
    if (!content) return;
    stopStream();
    chatMessages.push({ role: "user", content });
    chatMessages.push({ role: "assistant", content: "…" });
    renderChat();
    statusEl.textContent = "AI 思考中…";

    let pageContext = "";
    if (includePageContext) {
      const tab = await getActiveTab();
      if (tab?.url) pageContext = `Page URL: ${tab.url}\nTitle: ${tab.title || ""}`;
    }

    activePort = chrome.runtime.connect({ name: "fetchStream" });
    activePort.onMessage.addListener((msg) => {
      const last = chatMessages[chatMessages.length - 1];
      if (!last) return;
      if (msg.type === "delta") {
        last.content = msg.full;
        renderChat();
      } else if (msg.type === "done") {
        last.content = msg.full || "";
        renderChat();
        statusEl.textContent = "完成";
        activePort = null;
      } else if (msg.type === "error") {
        last.content = `错误：${msg.error}`;
        renderChat();
        statusEl.textContent = "失败";
        activePort = null;
      }
    });

    activePort.postMessage({
      type: "start",
      mode: "chat",
      messages: chatMessages.slice(0, -1),
      pageContext,
    });
  }

  document.getElementById("chatSendBtn").addEventListener("click", () => {
    const val = chatInput.value;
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
      chatInput.value = "";
      sendChat(val, true);
    }
  });
  document.getElementById("explainSelBtn").addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "getPageStatus" }, (resp) => {
      const sel = resp?.value?.selectedText || "";
      if (!sel) {
        statusEl.textContent = t("side.noSelection");
        return;
      }
      sendChat(`请精准翻译并解释以下选中内容的核心语义与专业术语：\n\n${sel}`, true);
    });
  });

  // --- Tab 3: Page Status & AI Refined Context ---
  const pageInfo = document.getElementById("pageInfo");
  const aiRefinedBody = document.getElementById("aiRefinedBody");

  async function refreshPageTab() {
    const tab = await getActiveTab();
    if (!tab?.id) {
      pageInfo.textContent = t("side.loadFailed");
      return;
    }
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "getPageStatus" }, (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) {
        pageInfo.textContent = "当前页面不可读（系统页或尚未加载）。";
        aiRefinedBody.textContent = t("side.aiRefinedEmpty");
        return;
      }
      const st = resp.value || {};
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
        p.textContent = `主题：${ctx.theme}`;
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
        title.textContent = `提取专有术语 (${entries.length})`;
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
    });
  }

  document.getElementById("pageRefreshBtn").addEventListener("click", refreshPageTab);
  document.getElementById("pageToggleBtn").addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "toggleTranslatePage" }, () => {
      setTimeout(refreshPageTab, 300);
    });
  });
  document.getElementById("pageImmediateBtn").addEventListener("click", async () => {
    const tab = await getActiveTab();
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { namespace: "bilingualFlow", action: "immediateTranslateToEnd" }, () => {
      setTimeout(refreshPageTab, 400);
    });
  });

  renderGlossary();
  await loadHistory();
}

init();
