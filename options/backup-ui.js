/**
 * Options Page — Remote Rules, Rule Validation, Encrypted Backup/Restore & Diagnostics Controller.
 */

import { rpc } from "../shared/rpc.js";
import { downloadBlob } from "../shared/ui-utils.js";

const SECRET_FIELDS = ["apiKey", "accessKeySecret", "secretKey", "clientSecret", "token"];

function backupHasAnySecret(parsed) {
  for (const p of Object.values(parsed?.providers || {})) {
    if (!p || typeof p !== "object") continue;
    for (const f of SECRET_FIELDS) {
      const v = p[f];
      if (v && (typeof v === "object" ? v.__enc : String(v).trim() && v !== "ollama" && v !== "lm-studio")) {
        return true;
      }
    }
  }
  return false;
}

function summarizeImportRisks(parsed) {
  const notes = [];
  if (typeof parsed?.customGlobalCss === "string" && parsed.customGlobalCss.trim()) {
    notes.push("包含自定义全局 CSS");
  }
  if (parsed?.remoteRules?.enabled && parsed?.remoteRules?.url) {
    notes.push(`远程规则订阅：${parsed.remoteRules.url}`);
  }
  if (Array.isArray(parsed?.customSiteRules) && parsed.customSiteRules.length > 0) {
    notes.push(`包含 ${parsed.customSiteRules.length} 条自定义站点规则`);
  }
  return notes;
}

export function createBackupController({ saveAll, flashStatus }) {
  async function refreshDiagnostics() {
    const stats = await rpc("getCacheStats").catch(() => ({ databases: 0, entries: 0 }));
    document.getElementById("cacheStats").textContent =
      `本地已缓存 ${stats.entries} 条段落译文，分布在 ${stats.databases} 个独立 IndexedDB 分库中。`;
    const snap = await rpc("getPermitSnapshot").catch(() => []);
    document.getElementById("permitSnapshot").textContent = JSON.stringify(snap, null, 2);
  }

  function bindEvents() {
    document.getElementById("refreshRemoteRulesBtn").addEventListener("click", async () => {
      const enabled = document.getElementById("remoteRulesEnabled")?.checked;
      const urlVal = document.getElementById("remoteRulesUrl")?.value.trim();
      const st = document.getElementById("remoteRulesStatus");
      if (!enabled || !urlVal) {
        st.textContent = "请先开启远程规则订阅并填写 HTTPS 订阅链接";
        return;
      }
      await saveAll();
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
        out.style.color = "";
        out.textContent = "当前为空，无需校验";
        await saveAll();
        return;
      }
      const res = await rpc("validateRules", { rules: raw }).catch((e) => ({ ok: false, errors: [e.message] }));
      if (res.ok) {
        if (res.warnings?.length) {
          out.style.color = "var(--warn, #d97706)";
          out.textContent = `✓ 已保存（注意未知字段：${res.warnings.slice(0, 3).join(" | ")}）`;
        } else {
          out.style.color = "var(--ok, #059669)";
          out.textContent = "✓ 规则结构完全合法";
        }
        await saveAll();
      } else {
        out.style.color = "var(--danger, #dc2626)";
        out.textContent = `✕ ${(res.errors || []).join(" | ")}`;
      }
    });

    document.getElementById("openChromeShortcutsBtn").addEventListener("click", () => {
      chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    });

    document.getElementById("exportBtn").addEventListener("click", async () => {
      try {
        await saveAll();
        const includeTerms = document.getElementById("exportIncludeTerms").checked;
        const includeSecrets = document.getElementById("exportIncludeSecrets").checked;
        const password = document.getElementById("cryptoPass").value;
        if (includeSecrets && !password.trim()) {
          const ok = confirm("未填写加密口令，导出的 JSON 将以明文包含 API Key / Secret 等凭据。确认继续明文导出吗？");
          if (!ok) return;
        }
        const data = await rpc("exportConfig", { includeTerms, includeSecrets, password });
        downloadBlob(
          JSON.stringify(data, null, 2),
          `open-translate-backup-${new Date().toISOString().slice(0, 10)}.json`,
          "application/json",
        );
        flashStatus("✓ 配置备份已导出");
      } catch (err) {
        flashStatus(`导出失败：${err.message}`, true);
      }
    });

    const importFile = document.getElementById("importFile");
    document.getElementById("importBtn").addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", async () => {
      const f = importFile.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        const riskNotes = summarizeImportRisks(parsed);
        if (riskNotes.length > 0) {
          const proceed = confirm(`即将导入配置备份，请注意以下项目：\n- ${riskNotes.join("\n- ")}\n\n确认覆盖当前配置吗？`);
          if (!proceed) return;
        }
        let preserveLocalSecrets = false;
        if (!backupHasAnySecret(parsed)) {
          preserveLocalSecrets = confirm("该备份未包含服务密钥（已脱敏）。点击“确定”保留本机现有的 API Key / 密钥，点击“取消”清空现有密钥。");
        }
        const password = document.getElementById("cryptoPass").value;
        await rpc("importEncryptedConfig", { config: parsed, password, preserveLocalSecrets });
        location.reload();
      } catch (err) {
        flashStatus(`导入失败：${err.message}`, true);
      } finally {
        importFile.value = "";
      }
    });

    document.getElementById("clearCacheBtn").addEventListener("click", async () => {
      try {
        const res = await rpc("clearCache");
        await refreshDiagnostics();
        flashStatus(`✓ 已清空 ${res?.clearedCount || 0} 条缓存`);
      } catch (err) {
        flashStatus(`清空失败：${err.message}`, true);
      }
    });

    document.getElementById("refreshPermitBtn").addEventListener("click", refreshDiagnostics);

    document.getElementById("resetAllBtn").addEventListener("click", async () => {
      if (!confirm("确定要恢复全部出厂默认设置吗？")) return;
      try {
        await rpc("resetConfig");
        location.reload();
      } catch (err) {
        flashStatus(`恢复默认失败：${err.message}`, true);
      }
    });
  }

  return { refreshDiagnostics, bindEvents };
}
