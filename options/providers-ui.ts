/**
 * Options Page — Translation Service Form, ChatGPT Codex OAuth & Connectivity Test Controller.
 */

import { DEFAULT_SYSTEM_PROMPT } from "../shared/constants.ts";
import { rpc } from "../shared/rpc.ts";
import type { OpenTranslateConfig, ProviderConfig } from "../shared/types.ts";
import { $btn, $id, $input, $select, $textarea, errMsg, linesToArray } from "../shared/ui-utils.ts";

interface OAuthStatusResult {
  _rpcErr?: string;
  status?: string;
  loggedIn?: boolean;
  userCode?: string;
  verificationUri?: string;
  error?: string;
  account?: {
    email?: string;
    planType?: string;
    expiresAt?: number | string;
  };
}

interface TestServiceResult {
  ok?: boolean;
  latencyMs?: number;
  sample?: string;
  error?: string;
}

export interface ProvidersControllerDeps {
  getConfig: () => OpenTranslateConfig;
  setConfig?: (c: OpenTranslateConfig) => void;
  flashStatus: (msg: string, isErr?: boolean) => void;
  scheduleAutoSave: (immediate?: boolean, warningMsg?: string, sectionId?: string | null) => void;
  saveAll: (extraWarning?: string, providerOverrides?: Record<string, ProviderConfig> | null) => Promise<void>;
}

function isFieldVisibleForType(inputId: string, type: string): boolean {
  const el = document.getElementById(inputId);
  const wrap = el?.closest?.<HTMLElement>(".dyn-field");
  if (!wrap) return true;
  const allowed = (wrap.dataset.for || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(type);
}

export function createProvidersController({ getConfig, flashStatus, scheduleAutoSave, saveAll }: ProvidersControllerDeps) {
  let currentEditProviderId: string | null = null;
  let oauthPollTimer: ReturnType<typeof setTimeout> | null = null;
  let oauthReqGen = 0;
  let testReqGen = 0;

  function updateDynamicProviderFields(type: string): void {
    document.querySelectorAll<HTMLElement>(".dyn-field").forEach((el) => {
      const allowed = (el.dataset.for || "").split(",").map((s) => s.trim()).filter(Boolean);
      el.classList.toggle("hidden", !allowed.includes(type));
    });
    const oauthBox = document.getElementById("chatgptOauthBox");
    if (oauthBox) oauthBox.classList.toggle("hidden", type !== "chatgpt-oauth");
  }

  async function refreshOauthStatus(): Promise<void> {
    const textEl = document.getElementById("oauthStateText");
    const codeRow = $id("oauthCodeRow");
    const userCodeEl = $id("oauthUserCode");
    const startBtn = $btn("oauthStartBtn");
    const cancelBtn = $btn("oauthCancelBtn");
    const logoutBtn = $btn("oauthLogoutBtn");
    if (!textEl) return;

    const myGen = ++oauthReqGen;
    const st = await rpc<OAuthStatusResult>("chatgptOauthStatus").catch(
      (err: unknown): OAuthStatusResult => ({ _rpcErr: errMsg(err) || "查询状态失败" }),
    );
    // Stop polling if a newer request superseded this one or user switched away
    if (myGen !== oauthReqGen || currentEditProviderId !== "chatgpt-oauth") {
      if (currentEditProviderId !== "chatgpt-oauth" && oauthPollTimer !== null) {
        clearTimeout(oauthPollTimer);
        oauthPollTimer = null;
      }
      return;
    }

    if (oauthPollTimer !== null) clearTimeout(oauthPollTimer);
    if (st?._rpcErr) {
      textEl.textContent = `状态检查失败：${st._rpcErr}`;
      return;
    }
    if (st.status === "pending") {
      textEl.textContent = "正在等待 ChatGPT 授权确认…";
      codeRow.classList.remove("hidden");
      userCodeEl.textContent = st.userCode || "";
      const openLink = document.getElementById("oauthOpenLink") as HTMLAnchorElement | null;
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

  function loadProviderForm(providerId: string): void {
    currentEditProviderId = providerId;
    const config = getConfig();
    const p: Partial<ProviderConfig> = config.providers?.[providerId] || {};
    const type = p.type || providerId;
    updateDynamicProviderFields(type);
    const oneTestOut = document.getElementById("oneTestResult");
    if (oneTestOut) oneTestOut.textContent = "";

    $select("pFallbackSel").value = p.fallbackService || "";
    $input("pLimit").value = String(p.limit || 5);
    $input("pBatchSize").value = String(p.batchSize || config.batchSize || 4);
    $input("pApiUrl").value = type === "custom-http" ? (p.url || p.apiUrl || "") : (p.apiUrl || "");
    $input("pEndpoint").value = p.endpoint || "";
    $input("pDeployment").value = p.deployment || "";
    $input("pApiVersion").value = p.apiVersion || "2024-10-21";
    $input("pApiKey").value = p.apiKey || "";
    $input("pAccessKeyId").value = p.accessKeyId || "";
    $input("pAccessKeySecret").value = p.accessKeySecret || "";
    $input("pSecretId").value = p.secretId || "";
    $input("pAppId").value = p.appId || "";
    $input("pAppKey").value = p.appKey || "";
    $input("pSecretKey").value = p.secretKey || "";
    $input("pClientId").value = p.clientId || "";
    $input("pClientSecret").value = p.clientSecret || "";
    $input("pToken").value = p.token || "";
    $input("pRegion").value = p.region || "";
    const pProjectId = document.getElementById("pProjectId") as HTMLInputElement | null;
    if (pProjectId) pProjectId.value = String(p.projectId ?? 0);
    $input("pModel").value = p.model || "";
    $select("pReasoningEffort").value = p.reasoningEffort || "low";
    $input("pTemperature").value = String(p.temperature ?? 0);
    $input("pMaxTokens").value = String(p.maxTokens ?? 2048);
    $input("pTimeoutMs").value = String(p.timeoutMs ?? 30000);
    $select("pHttpMethod").value = p.method || "POST";
    $textarea("pHeadersJson").value = p.headersJson || "{}";
    $textarea("pBodyTemplate").value = p.requestBodyTemplate || "";
    $input("pResponsePath").value = p.responseJsonPath || "$.translation";
    $textarea("pSystemPrompt").value = p.systemPrompt || "";
    $textarea("pIgnoreResRegexs").value = (p.ignoreResRegexs || []).join("\n");

    if (type === "chatgpt-oauth") {
      refreshOauthStatus();
    } else {
      if (oauthPollTimer !== null) clearTimeout(oauthPollTimer);
      oauthPollTimer = null;
    }
  }

  function captureProviderForm(
    providerId: string | null = currentEditProviderId,
    targetProviders: Record<string, ProviderConfig> | null = null,
  ): { warning: string } {
    const config = getConfig();
    const container = targetProviders || config.providers;
    const p = providerId ? container?.[providerId] : undefined;
    if (!p || !providerId) return { warning: "" };
    const type = p.type || providerId;
    let warning = "";

    p.fallbackService = $select("pFallbackSel").value;
    p.limit = Math.max(1, Math.min(50, Number($input("pLimit").value) || 5));
    p.batchSize = Math.max(1, Math.min(100, Number($input("pBatchSize").value) || 4));

    const setIfVisible = (id: string, key: string): void => {
      if (!isFieldVisibleForType(id, type)) return;
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
      const val = el?.value.trim();
      if (val !== undefined) p[key] = val;
    };
    if (isFieldVisibleForType("pApiUrl", type)) {
      const urlVal = (document.getElementById("pApiUrl") as HTMLInputElement | null)?.value.trim() ?? "";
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
      const pidVal = Number((document.getElementById("pProjectId") as HTMLInputElement | null)?.value);
      p.projectId = Number.isFinite(pidVal) && pidVal >= 0 ? Math.round(pidVal) : 0;
    }
    setIfVisible("pModel", "model");

    if (isFieldVisibleForType("pReasoningEffort", type)) {
      p.reasoningEffort = $select("pReasoningEffort").value || "low";
    }
    if (isFieldVisibleForType("pTemperature", type)) {
      const tVal = Number($input("pTemperature").value);
      p.temperature = Number.isFinite(tVal) ? Math.max(0, Math.min(2, tVal)) : 0;
    }
    if (isFieldVisibleForType("pMaxTokens", type)) {
      const mVal = Number($input("pMaxTokens").value);
      p.maxTokens = Number.isFinite(mVal) && mVal >= 64 ? Math.round(mVal) : 2048;
    }
    if (isFieldVisibleForType("pTimeoutMs", type)) {
      const toVal = Number($input("pTimeoutMs").value);
      p.timeoutMs = Number.isFinite(toVal) && toVal >= 1000 ? Math.min(180000, Math.round(toVal)) : 30000;
    }
    if (isFieldVisibleForType("pHttpMethod", type)) {
      p.method = $select("pHttpMethod").value || "POST";
    }
    if (isFieldVisibleForType("pHeadersJson", type)) {
      const rawHeaders = $textarea("pHeadersJson").value.trim() || "{}";
      try {
        const parsed: unknown = JSON.parse(rawHeaders);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          p.headersJson = rawHeaders;
        } else {
          warning = "自定义 HTTP Headers JSON 必须是对象，已保留原值";
        }
      } catch {
        warning = "自定义 HTTP Headers JSON 格式无效，已保留原值";
      }
    }
    if (isFieldVisibleForType("pBodyTemplate", type)) {
      p.requestBodyTemplate = $textarea("pBodyTemplate").value;
    }
    if (isFieldVisibleForType("pResponsePath", type)) {
      p.responseJsonPath = $input("pResponsePath").value.trim() || "$.translation";
    }
    if (isFieldVisibleForType("pSystemPrompt", type)) {
      const sysVal = $textarea("pSystemPrompt").value.trim();
      p.systemPrompt = sysVal || DEFAULT_SYSTEM_PROMPT;
    }
    if (isFieldVisibleForType("pIgnoreResRegexs", type)) {
      p.ignoreResRegexs = linesToArray($textarea("pIgnoreResRegexs").value);
    }
    return { warning };
  }

  function bindEvents(): void {
    window.addEventListener("pagehide", () => {
      if (oauthPollTimer !== null) clearTimeout(oauthPollTimer);
      oauthPollTimer = null;
    });

    $select("providerEditSel").addEventListener("change", (ev: Event) => {
      const nextId = (ev.target as HTMLSelectElement).value;
      const prevId = currentEditProviderId;
      // Capture previous provider into an isolated clone so failed saves never corrupt in-memory config
      const clonedProviders = structuredClone(getConfig().providers || {});
      const { warning } = captureProviderForm(prevId, clonedProviders);
      const prevSnapshot = prevId && clonedProviders[prevId] ? { [prevId]: clonedProviders[prevId] } : null;
      loadProviderForm(nextId);
      saveAll(warning, prevSnapshot);
    });

    $btn("oauthStartBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthStart");
        await refreshOauthStatus();
      } catch (err: unknown) {
        flashStatus(`授权启动失败：${errMsg(err)}`, true);
      }
    });
    $btn("oauthCancelBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthCancel");
        await refreshOauthStatus();
      } catch (err: unknown) {
        flashStatus(`取消失败：${errMsg(err)}`, true);
      }
    });
    $btn("oauthLogoutBtn").addEventListener("click", async () => {
      try {
        await rpc("chatgptOauthLogout");
        await refreshOauthStatus();
      } catch (err: unknown) {
        flashStatus(`退出失败：${errMsg(err)}`, true);
      }
    });
    $btn("oauthCopyCodeBtn").addEventListener("click", async () => {
      try {
        const code = $id("oauthUserCode").textContent;
        if (code) await navigator.clipboard.writeText(code);
        flashStatus("✓ 设备代码已复制");
      } catch {
        flashStatus("复制失败，请手动选中复制", true);
      }
    });
    $btn("importCodexBtn").addEventListener("click", async () => {
      const raw = $textarea("codexAuthJsonInput").value.trim();
      if (!raw) return;
      try {
        await rpc("chatgptOauthImportCodex", { json: raw });
        $textarea("codexAuthJsonInput").value = "";
        await refreshOauthStatus();
        flashStatus("✓ Codex auth.json 导入成功");
      } catch (err: unknown) {
        flashStatus(`导入失败：${errMsg(err)}`, true);
      }
    });
    $btn("refreshChatgptModelsBtn").addEventListener("click", async () => {
      const models = await rpc<string[]>("chatgptOauthModels", { force: true }).catch(() => []);
      if (currentEditProviderId !== "chatgpt-oauth") return;
      if (models.length) {
        $input("pModel").value = models[0];
        scheduleAutoSave(true, "", "sec-services");
        flashStatus(`✓ 已获取到 ${models.length} 个模型 (${models.slice(0, 3).join(", ")}...)`);
      } else {
        flashStatus("未获取到可用模型列表", true);
      }
    });

    $btn("testOneServiceBtn").addEventListener("click", async () => {
      const testedId = currentEditProviderId;
      const myTestGen = ++testReqGen;
      await saveAll();
      if (myTestGen !== testReqGen || currentEditProviderId !== testedId) return;
      const out = $id("oneTestResult");
      out.textContent = "测试中…";
      try {
        const res = await rpc<TestServiceResult>("testService", { providerId: testedId });
        if (myTestGen !== testReqGen || currentEditProviderId !== testedId) return;
        out.textContent = "";
        const tag = document.createElement("span");
        tag.className = `status-tag ${res.ok ? "status-ok" : "status-err"}`;
        tag.textContent = res.ok ? `服务正常 ${res.latencyMs}ms` : `失败 ${res.latencyMs}ms`;
        out.append(tag, document.createTextNode(` ${res.ok ? (res.sample || "") : (res.error || "")}`));
      } catch (err: unknown) {
        if (myTestGen !== testReqGen || currentEditProviderId !== testedId) return;
        out.textContent = "";
        const tag = document.createElement("span");
        tag.className = "status-tag status-err";
        tag.textContent = "测试异常";
        out.append(tag, document.createTextNode(` ${errMsg(err)}`));
      }
    });

    $btn("testAllServicesBtn").addEventListener("click", async () => {
      await saveAll();
      const config = getConfig();
      const out = $id("batchTestResult");
      out.textContent = "批量测速中…";
      const oauthSt = await rpc<OAuthStatusResult>("chatgptOauthStatus").catch(() => ({ loggedIn: false }));
      const ids = Object.keys(config.providers || {}).filter((id) => {
        const p = config.providers[id];
        if (!p) return false;
        const type = p.type || id;
        if (id === "ollama" || id === "lmstudio" || type === "mock") return false;
        if (type === "chatgpt-oauth") return Boolean(oauthSt?.loggedIn);
        if (type === "custom-http") return Boolean(p.url || p.apiUrl);
        if (type === "papago") return Boolean(p.clientId && p.clientSecret);
        return (
          type === "google-free" ||
          type === "bing-free" ||
          type === "yandex-free" ||
          Boolean(p.apiKey || p.accessKeyId || p.secretId || p.appId || p.appKey || p.token)
        );
      });
      const settled = await Promise.allSettled(
        ids.map(async (id) => ({ id, ...(await rpc<TestServiceResult>("testService", { providerId: id })) })),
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
    getCurrentProviderId: (): string | null => currentEditProviderId,
    loadProviderForm,
    captureProviderForm,
    bindEvents,
  };
}
