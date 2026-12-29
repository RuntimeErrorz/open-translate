/**
 * Options Page — Translation Service Form, ChatGPT Codex OAuth & Connectivity Test Controller.
 */

import { DEFAULT_SYSTEM_PROMPT } from "../shared/constants.js";
import { rpc } from "../shared/rpc.js";
import { linesToArray } from "../shared/ui-utils.js";

function isFieldVisibleForType(inputId, type) {
  const el = document.getElementById(inputId);
  const wrap = el?.closest?.(".dyn-field");
  if (!wrap) return true;
  const allowed = (wrap.dataset.for || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(type);
}

export function createProvidersController({ getConfig, setConfig, flashStatus, scheduleAutoSave, saveAll }) {
  let currentEditProviderId = null;
  let oauthPollTimer = null;

  function updateDynamicProviderFields(type) {
    document.querySelectorAll(".dyn-field").forEach((el) => {
      const allowed = (el.dataset.for || "").split(",").map((s) => s.trim()).filter(Boolean);
      el.classList.toggle("hidden", !allowed.includes(type));
    });
    const oauthBox = document.getElementById("chatgptOauthBox");
    if (oauthBox) oauthBox.classList.toggle("hidden", type !== "chatgpt-oauth");
  }

  async function refreshOauthStatus() {
    const textEl = document.getElementById("oauthStateText");
    const codeRow = document.getElementById("oauthCodeRow");
    const userCodeEl = document.getElementById("oauthUserCode");
    const startBtn = document.getElementById("oauthStartBtn");
    const cancelBtn = document.getElementById("oauthCancelBtn");
    const logoutBtn = document.getElementById("oauthLogoutBtn");
    if (!textEl) return;

    const st = await rpc("chatgptOauthStatus").catch((err) => ({ _rpcErr: err?.message || "查询状态失败" }));
    // Stop polling if user switched away from chatgpt-oauth while RPC was in flight
    if (currentEditProviderId !== "chatgpt-oauth") {
      clearTimeout(oauthPollTimer);
      oauthPollTimer = null;
      return;
    }

    clearTimeout(oauthPollTimer);
    if (st?._rpcErr) {
      textEl.textContent = `状态检查失败：${st._rpcErr}`;
      return;
    }
    if (st.status === "pending") {
      textEl.textContent = "正在等待 ChatGPT 授权确认…";
      codeRow.classList.remove("hidden");
      userCodeEl.textContent = st.userCode || "";
      const openLink = document.getElementById("oauthOpenLink");
      if (openLink && typeof st.verificationUri === "string" && st.verificationUri.startsWith("https://auth.openai.com/")) {
        openLink.href = st.verificationUri;
      }
      startBtn.classList.add("hidden");
      cancelBtn.classList.remove("hidden");
      logoutBtn.classList.add("hidden");
      oauthPollTimer = setTimeout(refreshOauthStatus, 3000);
    } else if (st.loggedIn) {
      const exp = st.account?.expiresAt ? new Date(st.account.expiresAt).toLocaleString() : "";
      const errSuffix = st.error ? `（上次操作异常：${st.error}）` : "";
      textEl.textContent = `已登录：${st.account?.email || "ChatGPT 账号"} · ${st.account?.planType || "Plus/Pro"}${exp ? ` · 有效期至 ${exp}` : ""}${errSuffix}`;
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

  function loadProviderForm(providerId) {
    currentEditProviderId = providerId;
    const config = getConfig();
    const p = config.providers?.[providerId] || {};
    const type = p.type || providerId;
    updateDynamicProviderFields(type);
    const oneTestOut = document.getElementById("oneTestResult");
    if (oneTestOut) oneTestOut.textContent = "";

    document.getElementById("pFallbackSel").value = p.fallbackService || "";
    document.getElementById("pLimit").value = p.limit || 5;
    document.getElementById("pBatchSize").value = p.batchSize || config.batchSize || 4;
    document.getElementById("pApiUrl").value = type === "custom-http" ? (p.url || p.apiUrl || "") : (p.apiUrl || "");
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
    const pProjectId = document.getElementById("pProjectId");
    if (pProjectId) pProjectId.value = p.projectId ?? 0;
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

    if (type === "chatgpt-oauth") {
      refreshOauthStatus();
    } else {
      clearTimeout(oauthPollTimer);
      oauthPollTimer = null;
    }
  }

  function captureProviderForm(providerId = currentEditProviderId) {
    const config = getConfig();
    const p = config.providers?.[providerId];
    if (!p) return;
    const type = p.type || providerId;

    p.fallbackService = document.getElementById("pFallbackSel").value;
    p.limit = Math.max(1, Math.min(50, Number(document.getElementById("pLimit").value) || 5));
    p.batchSize = Math.max(1, Math.min(100, Number(document.getElementById("pBatchSize").value) || 4));

    const setIfVisible = (id, key) => {
      if (!isFieldVisibleForType(id, type)) return;
      const val = document.getElementById(id)?.value.trim();
      if (val !== undefined) p[key] = val;
    };
    if (isFieldVisibleForType("pApiUrl", type)) {
      const urlVal = document.getElementById("pApiUrl")?.value.trim() ?? "";
      if (type === "custom-http") p.url = urlVal;
      else p.apiUrl = urlVal;
    }
    setIfVisible("pEndpoint", "endpoint");
    setIfVisible("pDeployment", "deployment");
    setIfVisible("pApiVersion", "apiVersion");
    setIfVisible("pApiKey", "apiKey");
    setIfVisible("pAccessKeyId", "accessKeyId");
    setIfVisible("pAccessKeySecret", "accessKeySecret");
    setIfVisible("pSecretId", "secretId");
    setIfVisible("pAppId", "appId");
    setIfVisible("pAppKey", "appKey");
    setIfVisible("pSecretKey", "secretKey");
    setIfVisible("pClientId", "clientId");
    setIfVisible("pClientSecret", "clientSecret");
    setIfVisible("pToken", "token");
    setIfVisible("pRegion", "region");
    if (isFieldVisibleForType("pProjectId", type)) {
      const pidVal = Number(document.getElementById("pProjectId")?.value);
      p.projectId = Number.isFinite(pidVal) && pidVal >= 0 ? Math.round(pidVal) : 0;
    }
    setIfVisible("pModel", "model");

    if (isFieldVisibleForType("pReasoningEffort", type)) {
      p.reasoningEffort = document.getElementById("pReasoningEffort").value || "low";
    }
    if (isFieldVisibleForType("pTemperature", type)) {
      const tVal = Number(document.getElementById("pTemperature").value);
      p.temperature = Number.isFinite(tVal) ? Math.max(0, Math.min(2, tVal)) : 0;
    }
    if (isFieldVisibleForType("pMaxTokens", type)) {
      const mVal = Number(document.getElementById("pMaxTokens").value);
      p.maxTokens = Number.isFinite(mVal) && mVal >= 64 ? Math.round(mVal) : 2048;
    }
    if (isFieldVisibleForType("pTimeoutMs", type)) {
      const toVal = Number(document.getElementById("pTimeoutMs").value);
      p.timeoutMs = Number.isFinite(toVal) && toVal >= 1000 ? Math.round(toVal) : 30000;
    }
    if (isFieldVisibleForType("pHttpMethod", type)) {
      p.method = document.getElementById("pHttpMethod").value || "POST";
    }
    if (isFieldVisibleForType("pHeadersJson", type)) {
      const rawHeaders = document.getElementById("pHeadersJson").value.trim() || "{}";
      try {
        const parsed = JSON.parse(rawHeaders);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          p.headersJson = rawHeaders;
        }
      } catch {
        flashStatus("自定义 HTTP Headers JSON 格式无效，已保留原值", true);
      }
    }
    if (isFieldVisibleForType("pBodyTemplate", type)) {
      p.requestBodyTemplate = document.getElementById("pBodyTemplate").value;
    }
    if (isFieldVisibleForType("pResponsePath", type)) {
      p.responseJsonPath = document.getElementById("pResponsePath").value.trim() || "$.translation";
    }
    if (isFieldVisibleForType("pSystemPrompt", type)) {
      const sysVal = document.getElementById("pSystemPrompt").value.trim();
      p.systemPrompt = sysVal || DEFAULT_SYSTEM_PROMPT;
    }
    if (isFieldVisibleForType("pIgnoreResRegexs", type)) {
      p.ignoreResRegexs = linesToArray(document.getElementById("pIgnoreResRegexs").value);
    }
  }

  function bindEvents() {
    window.addEventListener("pagehide", () => {
      clearTimeout(oauthPollTimer);
      oauthPollTimer = null;
    });

    document.getElementById("providerEditSel").addEventListener("change", (ev) => {
      const nextId = ev.target.value;
      // Capture previous provider synchronously into memory and switch UI immediately to avoid rapid-switch races
      captureProviderForm(currentEditProviderId);
      loadProviderForm(nextId);
      saveAll();
    });

    document.getElementById("oauthStartBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthStart");
        await refreshOauthStatus();
      } catch (err) {
        flashStatus(`授权启动失败：${err.message}`, true);
      }
    });
    document.getElementById("oauthCancelBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthCancel");
        await refreshOauthStatus();
      } catch (err) {
        flashStatus(`取消失败：${err.message}`, true);
      }
    });
    document.getElementById("oauthLogoutBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthLogout");
        await refreshOauthStatus();
      } catch (err) {
        flashStatus(`退出失败：${err.message}`, true);
      }
    });
    document.getElementById("oauthCopyCodeBtn").addEventListener("click", async () => {
      try {
        const code = document.getElementById("oauthUserCode").textContent;
        if (code) await navigator.clipboard.writeText(code);
        flashStatus("✓ 设备代码已复制");
      } catch {
        flashStatus("复制失败，请手动选中复制", true);
      }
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
      if (currentEditProviderId !== "chatgpt-oauth") return;
      if (models.length) {
        document.getElementById("pModel").value = models[0];
        scheduleAutoSave(true);
        flashStatus(`✓ 已获取到 ${models.length} 个模型 (${models.slice(0, 3).join(", ")}...)`);
      } else {
        flashStatus("未获取到可用模型列表", true);
      }
    });

    document.getElementById("testOneServiceBtn").addEventListener("click", async () => {
      await saveAll();
      const out = document.getElementById("oneTestResult");
      out.textContent = "测试中…";
      try {
        const res = await rpc("testService", { providerId: currentEditProviderId });
        out.textContent = "";
        const tag = document.createElement("span");
        tag.className = `status-tag ${res.ok ? "status-ok" : "status-err"}`;
        tag.textContent = res.ok ? `服务正常 ${res.latencyMs}ms` : `失败 ${res.latencyMs}ms`;
        out.append(tag, document.createTextNode(` ${res.ok ? (res.sample || "") : (res.error || "")}`));
      } catch (err) {
        out.textContent = "";
        const tag = document.createElement("span");
        tag.className = "status-tag status-err";
        tag.textContent = "测试异常";
        out.append(tag, document.createTextNode(` ${err.message}`));
      }
    });

    document.getElementById("testAllServicesBtn").addEventListener("click", async () => {
      await saveAll();
      const config = getConfig();
      const out = document.getElementById("batchTestResult");
      out.textContent = "批量测速中…";
      const oauthSt = await rpc("chatgptOauthStatus").catch(() => ({ loggedIn: false }));
      const ids = Object.keys(config.providers || {}).filter((id) => {
        const p = config.providers[id];
        if (!p) return false;
        const type = p.type || id;
        if (id === "ollama" || id === "lmstudio") return false;
        if (type === "chatgpt-oauth") return Boolean(oauthSt?.loggedIn);
        if (type === "custom-http") return Boolean(p.url || p.apiUrl);
        if (type === "papago") return Boolean(p.clientId && p.clientSecret);
        return (
          type === "google-free" ||
          type === "bing-free" ||
          type === "yandex-free" ||
          type === "mock" ||
          Boolean(p.apiKey || p.accessKeyId || p.secretId || p.appId || p.appKey || p.token)
        );
      });
      const settled = await Promise.allSettled(
        ids.map(async (id) => ({ id, ...(await rpc("testService", { providerId: id })) })),
      );
      out.textContent = settled
        .map((s, idx) => {
          if (s.status !== "fulfilled") return `${ids[idx]}: 失败`;
          const r = s.value;
          return `${r.id}: ${r.ok ? `${r.latencyMs}ms✓` : "失败"}`;
        })
        .join(" | ");
    });
  }

  return {
    getCurrentProviderId: () => currentEditProviderId,
    loadProviderForm,
    captureProviderForm,
    bindEvents,
  };
}
