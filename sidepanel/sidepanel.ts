import { CONFIG_STORAGE_KEY, LANGUAGES, mergeConfig } from "../shared/constants.ts";
import { QUICK_GLOSSARY_ID, QUICK_GLOSSARY_NAME, buildUnifiedGlossaries } from "../shared/ai-experts.ts";
import { getActiveTab, rpc, sendTabMessage } from "../shared/rpc.ts";
import { applyI18nToDom, setUiLocaleOverride, t } from "../shared/i18n.ts";
import type { ArticleContext, GlossaryEntry, OpenTranslateConfig } from "../shared/types.ts";
import { $btn, $id, $input, $select, $textarea, errMsg } from "../shared/ui-utils.ts";

const HISTORY_KEY = "bilingualFlowSideHistory";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  ephemeral?: boolean;
}

interface HistoryEntry {
  source: string;
  translated: string;
  to: string;
  at: number;
}

interface StreamPortMessage {
  type?: string;
  full?: string;
  error?: string;
}

interface PageSnapshot {
  url?: string;
  title?: string;
  text?: string;
}

interface SidePanelPageStatus {
  active?: boolean;
  translatedCount?: number;
  errorCount?: number;
  providerId?: string;
  selectedText?: string;
  articleContext?: ArticleContext | null;
}

let activePort: chrome.runtime.Port | null = null;
let config!: OpenTranslateConfig;
let chatMessages: ChatMessage[] = [];
let lastTranslation = "";
let chatInFlight = false;
let activeTabName = "translate";
let streamGen = 0;
let activeStreamingMsg: ChatMessage | null = null;
let activeStreamingDiv: HTMLDivElement | null = null;

async function init(): Promise<void> {
  config = await rpc<OpenTranslateConfig>("getConfig");
  setUiLocaleOverride(config.uiLanguage);
  applyI18nToDom(document);

  const statusEl = $id("streamStatus");
  const providerSel = $select("providerSel");
  const langSel = $select("langSel");
  const inputText = $textarea("inputText");
  const output = $id("output");
  const historyList = $id("historyList");

  // Tabs switching
  const tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>(".tab-btn"));
  const panes = Array.from(document.querySelectorAll<HTMLElement>(".pane"));
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab || "";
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

  function stopStream(): void {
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
  let historyItems: HistoryEntry[] = [];
  async function loadHistory(): Promise<void> {
    const data = await chrome.storage.local.get(HISTORY_KEY).catch((): Record<string, unknown> => ({}));
    historyItems = Array.isArray(data?.[HISTORY_KEY]) ? (data[HISTORY_KEY] as HistoryEntry[]) : [];
    renderHistory();
  }
  async function saveHistoryEntry(source: string, translated: string, to: string): Promise<void> {
    const limit = Math.min(200, Math.max(5, Number(config.sidePanelHistoryLimit) || 20));
    const entry: HistoryEntry = {
      source: String(source || "").slice(0, MAX_HISTORY_TEXT_LEN),
      translated: String(translated || "").slice(0, MAX_HISTORY_TEXT_LEN),
      to,
      at: Date.now(),
    };
    historyItems = [entry, ...historyItems].slice(0, limit);
    await chrome.storage.local.set({ [HISTORY_KEY]: historyItems }).catch(() => {});
    renderHistory();
  }
  function renderHistory(): void {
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
      const loadEntry = (): void => {
        inputText.value = item.source;
        lastTranslation = item.translated;
        output.textContent = item.translated;
      };
      row.addEventListener("click", loadEntry);
      row.addEventListener("keydown", (ev: KeyboardEvent) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          loadEntry();
        }
      });
      historyList.appendChild(row);
    }
  }

  $btn("clearHistoryBtn").addEventListener("click", async () => {
    historyItems = [];
    await chrome.storage.local.set({ [HISTORY_KEY]: [] }).catch(() => {});
    renderHistory();
  });

  function startTranslate(): void {
    const text = inputText.value.trim();
    if (!text) return;
    stopStream();

    const targetLang = langSel.value;
    lastTranslation = "";
    output.textContent = "";
    statusEl.textContent = "流式生成中…";
    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect({ name: "fetchStream" });
    } catch (err: unknown) {
      output.textContent = `错误：${errMsg(err) || "无法连接后台服务"}`;
      statusEl.textContent = "失败";
      return;
    }
    activePort = port;
    let settled = false;

    const releasePort = (): void => {
      if (activePort === port) activePort = null;
      try { port.disconnect(); } catch {}
    };

    port.onMessage.addListener((msg: StreamPortMessage) => {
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
        if (result) saveHistoryEntry(text, result, targetLang);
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

    try {
      port.postMessage({
        type: "start",
        text,
        providerId: providerSel.value,
        to: targetLang,
      });
    } catch (err: unknown) {
      settled = true;
      releasePort();
      output.textContent = `错误：${errMsg(err) || "发送翻译请求失败"}`;
      statusEl.textContent = "失败";
    }
  }

  $btn("translateBtn").addEventListener("click", startTranslate);
  $btn("stopBtn").addEventListener("click", () => {
    stopStream();
    statusEl.textContent = "已中止";
  });
  $btn("copyBtn").addEventListener("click", async () => {
    if (!lastTranslation) return;
    try {
      await navigator.clipboard.writeText(lastTranslation);
      statusEl.textContent = t("common.copied");
    } catch {
      statusEl.textContent = t("common.failed");
    }
  });
  inputText.addEventListener("keydown", (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") startTranslate();
  });

  // Unified Glossary management (syncs directly into config.glossaries[id="quick-glossary"])
  const gList = $id("glossaryList");
  const gSource = $input("gSource");
  const gTarget = $input("gTarget");

  function getQuickGlossaryEntries(): GlossaryEntry[] {
    const { glossaries } = buildUnifiedGlossaries(config);
    const quick = glossaries.find((g) => g.id === QUICK_GLOSSARY_ID);
    return quick?.entries || [];
  }

  async function saveQuickGlossaryEntries(entries: GlossaryEntry[]): Promise<void> {
    const { glossaries } = buildUnifiedGlossaries(config);
    let quick = glossaries.find((g) => g.id === QUICK_GLOSSARY_ID);
    if (!quick) {
      quick = { id: QUICK_GLOSSARY_ID, name: QUICK_GLOSSARY_NAME, enabled: true, matches: [], entries: [] };
      glossaries.unshift(quick);
    }
    quick.entries = entries;
    config = await rpc<OpenTranslateConfig>("saveConfig", { glossaries, glossary: [] });
    renderGlossary();
  }

  function renderGlossary(): void {
    gList.textContent = "";
    const entries = getQuickGlossaryEntries();
    entries.forEach((item) => {
      const row = document.createElement("div");
      row.className = "g-item";
      const label = document.createElement("span");
      label.textContent = `${item.source} → ${item.target}`;
      const delBtn = document.createElement("button");
      delBtn.className = "g-del";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        const fresh = getQuickGlossaryEntries();
        const removeIdx = fresh.findIndex((e) => e?.source === item.source && e?.target === item.target);
        if (removeIdx < 0) return;
        const next = fresh.filter((_, i) => i !== removeIdx);
        await saveQuickGlossaryEntries(next).catch(() => {});
      });
      row.append(label, delBtn);
      gList.appendChild(row);
    });
  }

  $btn("gAddBtn").addEventListener("click", async () => {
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
    } catch (err: unknown) {
      statusEl.textContent = `术语保存失败：${errMsg(err) || "未知错误"}`;
    }
  });

  // Migrate legacy flat config.glossary automatically if present
  if (Array.isArray(config.glossary) && config.glossary.length > 0) {
    const { glossaries } = buildUnifiedGlossaries(config);
    config = await rpc<OpenTranslateConfig>("saveConfig", { glossaries, glossary: [] }).catch(() => config);
  }

  // --- Tab 2: AI Chat & Explain Selection ---
  const chatLog = $id("chatLog");
  const chatInput = $textarea("chatInput");

  function renderChat(): void {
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

  async function sendChat(promptText: string, includePageContext = false): Promise<void> {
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
        const snap = await sendTabMessage<PageSnapshot>(tab.id, "getPageTextSnapshot", { maxChars: 2800 }, { frameId: 0 });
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
    const requestHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
    let historyChars = content.length;
    for (let i = validHistory.length - 1; i >= 0 && requestHistory.length < 20; i--) {
      const item = validHistory[i];
      if (historyChars + item.content.length > 16000) break;
      requestHistory.unshift(item);
      historyChars += item.content.length;
    }
    requestHistory.push({ role: "user", content });

    chatMessages.push({ role: "user", content });
    const assistantMsg: ChatMessage = { role: "assistant", content: "…", ephemeral: true };
    chatMessages.push(assistantMsg);
    if (chatMessages.length > 60) chatMessages = chatMessages.slice(-60);
    activeStreamingMsg = assistantMsg;
    renderChat();
    chatLog.scrollTop = chatLog.scrollHeight;
    statusEl.textContent = "AI 思考中…";

    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect({ name: "fetchStream" });
    } catch (err: unknown) {
      chatInFlight = false;
      activeStreamingMsg = null;
      activeStreamingDiv = null;
      assistantMsg.content = `错误：${errMsg(err) || "无法连接后台服务"}`;
      assistantMsg.ephemeral = true;
      renderChat();
      statusEl.textContent = "失败";
      return;
    }
    activePort = port;
    let settled = false;

    const releasePort = (): void => {
      chatInFlight = false;
      if (activeStreamingMsg === assistantMsg) {
        activeStreamingMsg = null;
        activeStreamingDiv = null;
      }
      if (activePort === port) activePort = null;
      try { port.disconnect(); } catch {}
    };

    port.onMessage.addListener((msg: StreamPortMessage) => {
      if (activePort !== port || myGen !== streamGen) return;
      if (msg.type === "delta") {
        assistantMsg.content = msg.full || "";
        if (activeStreamingDiv?.isConnected) {
          const nearBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 48;
          activeStreamingDiv.textContent = msg.full || "";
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

    try {
      port.postMessage({
        type: "start",
        mode: "chat",
        providerId: providerSel.value,
        messages: requestHistory,
        pageContext,
      });
    } catch (err: unknown) {
      settled = true;
      assistantMsg.content = `错误：${errMsg(err) || "发送消息失败"}`;
      assistantMsg.ephemeral = true;
      releasePort();
      renderChat();
      statusEl.textContent = "失败";
    }
  }

  $btn("chatSendBtn").addEventListener("click", () => {
    const val = chatInput.value;
    if (chatInFlight || !val.trim()) return;
    chatInput.value = "";
    sendChat(val, true);
  });
  $btn("chatStopBtn").addEventListener("click", () => {
    stopStream();
    statusEl.textContent = "已中止";
  });
  $btn("clearChatBtn").addEventListener("click", () => {
    stopStream();
    chatMessages = [];
    renderChat();
  });
  chatInput.addEventListener("keydown", (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      const val = chatInput.value;
      if (chatInFlight || !val.trim()) return;
      chatInput.value = "";
      sendChat(val, true);
    }
  });
  $btn("explainSelBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage<SidePanelPageStatus>(tab?.id, "getPageStatus", {}, { frameId: 0 });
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
  const pageInfo = $id("pageInfo");
  const aiRefinedBody = $id("aiRefinedBody");
  let pageRefreshGen = 0;

  async function refreshPageTab(): Promise<void> {
    const myRefreshGen = ++pageRefreshGen;
    const tab = await getActiveTab().catch(() => null);
    if (myRefreshGen !== pageRefreshGen) return;
    if (!tab?.id) {
      pageInfo.textContent = t("side.loadFailed");
      return;
    }
    const res = await sendTabMessage<SidePanelPageStatus>(tab.id, "getPageStatus", {}, { frameId: 0 });
    if (myRefreshGen !== pageRefreshGen) return;
    if (!res.ok) {
      pageInfo.textContent = "当前页面不可读（系统页或尚未加载）。";
      aiRefinedBody.textContent = t("side.aiRefinedEmpty");
      return;
    }
    const st: SidePanelPageStatus = res.value || {};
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

  $btn("pageRefreshBtn").addEventListener("click", refreshPageTab);
  $btn("pageToggleBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "toggleTranslatePage", {}, { frameId: 0 });
    if (!res.ok) {
      pageInfo.textContent = t("popup.toggleFailed");
      return;
    }
    setTimeout(refreshPageTab, 300);
  });
  $btn("pageImmediateBtn").addEventListener("click", async () => {
    const tab = await getActiveTab().catch(() => null);
    const res = await sendTabMessage(tab?.id, "immediateTranslateToEnd", {}, { frameId: 0 });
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

  let currentWindowId: number | null = null;
  chrome.windows?.getCurrent?.().then((win) => {
    if (typeof win?.id === "number") currentWindowId = win.id;
  }).catch(() => {});

  chrome.tabs.onActivated?.addListener((activeInfo) => {
    if (activeTabName !== "page") return;
    if (currentWindowId !== null && typeof activeInfo?.windowId === "number" && activeInfo.windowId !== currentWindowId) return;
    refreshPageTab();
  });
  chrome.tabs.onUpdated?.addListener((_tabId, info, updatedTab) => {
    if (activeTabName !== "page" || !updatedTab?.active) return;
    if (info.status !== "complete" && !info.url) return;
    if (currentWindowId !== null && typeof updatedTab.windowId === "number" && updatedTab.windowId !== currentWindowId) return;
    refreshPageTab();
  });

  // Live config sync when changed from Popup or Options
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[CONFIG_STORAGE_KEY]) return;
    const prevCfg = config;
    config = mergeConfig(changes[CONFIG_STORAGE_KEY].newValue as Partial<OpenTranslateConfig> | null | undefined);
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

init().catch((err: unknown) => {
  const statusEl = document.getElementById("streamStatus");
  if (statusEl) statusEl.textContent = errMsg(err) || "侧边栏初始化失败";
});
