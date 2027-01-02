/**
 * Options Page — Remote Rules, Rule Validation, Encrypted Backup/Restore & Diagnostics Controller.
 */

import type { ProviderConfig, ValidationResult } from "../shared/types.ts";
import { rpc } from "../shared/rpc.ts";
import { $btn, $id, $input, $textarea, downloadBlob, errMsg } from "../shared/ui-utils.ts";

const SECRET_FIELDS = ["apiKey", "accessKeySecret", "secretKey", "clientSecret", "token", "headersJson"] as const;
const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

interface ParsedBackup {
  __encrypted?: boolean;
  providers?: Record<string, Record<string, unknown>>;
  customGlobalCss?: unknown;
  remoteRules?: { enabled?: unknown; url?: unknown };
  customSiteRules?: unknown[];
  [key: string]: unknown;
}

interface CacheStatsResult {
  databases: number;
  entries: number;
}

interface RefreshRemoteRulesResult {
  error?: string;
  rules?: unknown[];
}

interface ClearCacheResult {
  clearedCount?: number;
}

export interface BackupControllerDeps {
  saveAll: (extraWarning?: string, providerOverrides?: Record<string, ProviderConfig> | null) => Promise<void>;
  flashStatus: (msg: string, isErr?: boolean) => void;
}

function backupHasAnySecret(parsed: ParsedBackup | null | undefined): boolean {
  if (parsed?.__encrypted) return true;
  for (const p of Object.values(parsed?.providers || {})) {
    if (!p || typeof p !== "object") continue;
    for (const f of SECRET_FIELDS) {
      const v = p[f];
      if (!v) continue;
      if (f === "headersJson") {
        const s = String(v).trim();
        if (s && s !== "{}") return true;
        continue;
      }
      const s = String(v).trim();
      if (s && s !== "ollama" && s !== "lm-studio") {
        return true;
      }
    }
  }
  return false;
}

function summarizeImportRisks(parsed: ParsedBackup | null | undefined): string[] {
  const notes: string[] = [];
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

export function createBackupController({ saveAll, flashStatus }: BackupControllerDeps) {
  async function refreshDiagnostics(): Promise<void> {
    const stats = await rpc<CacheStatsResult>("getCacheStats").catch(() => ({ databases: 0, entries: 0 }));
    $id("cacheStats").textContent =
      `本地已缓存 ${stats.entries} 条段落译文，分布在 ${stats.databases} 个独立 IndexedDB 分库中。`;
    const snap = await rpc<unknown>("getPermitSnapshot").catch(() => []);
    $id("permitSnapshot").textContent = JSON.stringify(snap, null, 2);
  }

  function bindEvents(): void {
    $btn("refreshRemoteRulesBtn").addEventListener("click", async () => {
      const enabled = (document.getElementById("remoteRulesEnabled") as HTMLInputElement | null)?.checked;
      const urlVal = (document.getElementById("remoteRulesUrl") as HTMLInputElement | null)?.value.trim();
      const st = $id("remoteRulesStatus");
      if (!enabled || !urlVal) {
        st.textContent = "请先开启远程规则订阅并填写 HTTPS 订阅链接";
        return;
      }
      await saveAll();
      st.textContent = "同步中…";
      const res = await rpc<RefreshRemoteRulesResult>("refreshRemoteRules").catch(
        (e: unknown): RefreshRemoteRulesResult => ({ error: errMsg(e) }),
      );
      st.textContent = res?.error
        ? `同步失败：${res.error}`
        : `已同步 ${res?.rules?.length || 0} 条规则 (${new Date().toLocaleTimeString()})`;
    });

    $btn("validateRulesBtn").addEventListener("click", async () => {
      const raw = $textarea("customSiteRules").value.trim();
      const out = $id("rulesValidationMsg");
      if (!raw) {
        out.style.color = "";
        out.textContent = "当前为空，无需校验";
        await saveAll();
        return;
      }
      const res = await rpc<ValidationResult>("validateRules", { rules: raw }).catch(
        (e: unknown): ValidationResult => ({ ok: false, errors: [errMsg(e)], warnings: [] }),
      );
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

    $btn("openChromeShortcutsBtn").addEventListener("click", () => {
      chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
    });

    $btn("exportBtn").addEventListener("click", async () => {
      try {
        await saveAll();
        const includeTerms = $input("exportIncludeTerms").checked;
        const includeSecrets = $input("exportIncludeSecrets").checked;
        const passEl = $input("cryptoPass");
        const password = passEl.value.trim();
        if (includeSecrets && !password) {
          const ok = confirm("未填写加密口令，导出的 JSON 将以明文包含 API Key / Secret 等凭据。确认继续明文导出吗？");
          if (!ok) return;
        }
        const data = await rpc<unknown>("exportConfig", { includeTerms, includeSecrets, password });
        downloadBlob(
          JSON.stringify(data, null, 2),
          `open-translate-backup-${new Date().toISOString().slice(0, 10)}.json`,
          "application/json",
        );
        passEl.value = "";
        flashStatus("✓ 配置备份已导出");
      } catch (err: unknown) {
        flashStatus(`导出失败：${errMsg(err)}`, true);
      }
    });

    const importFile = $input("importFile");
    $btn("importBtn").addEventListener("click", () => importFile.click());
    importFile.addEventListener("change", async () => {
      const f = importFile.files?.[0];
      if (!f) return;
      if (f.size > MAX_IMPORT_FILE_BYTES) {
        flashStatus("导入失败：备份文件超过 5 MB 限制", true);
        importFile.value = "";
        return;
      }
      const passEl = $input("cryptoPass");
      try {
        const parsed = JSON.parse(await f.text()) as ParsedBackup;
        const riskNotes = summarizeImportRisks(parsed);
        if (riskNotes.length > 0) {
          const proceed = confirm(`即将导入配置备份，请注意以下项目：\n- ${riskNotes.join("\n- ")}\n\n确认覆盖当前配置吗？`);
          if (!proceed) return;
        }
        let preserveLocalSecrets = false;
        if (!backupHasAnySecret(parsed)) {
          preserveLocalSecrets = confirm("该备份未包含服务密钥（已脱敏）。点击“确定”保留本机现有的 API Key / 密钥，点击“取消”清空现有密钥。");
        }
        const password = passEl.value.trim();
        await rpc("importEncryptedConfig", { config: parsed, password, preserveLocalSecrets });
        passEl.value = "";
        location.reload();
      } catch (err: unknown) {
        flashStatus(`导入失败：${errMsg(err)}`, true);
      } finally {
        importFile.value = "";
      }
    });

    $btn("clearCacheBtn").addEventListener("click", async () => {
      try {
        const res = await rpc<ClearCacheResult>("clearCache");
        await refreshDiagnostics();
        flashStatus(`✓ 已清空 ${res?.clearedCount || 0} 条缓存`);
      } catch (err: unknown) {
        flashStatus(`清空失败：${errMsg(err)}`, true);
      }
    });

    $btn("refreshPermitBtn").addEventListener("click", refreshDiagnostics);

    $btn("resetAllBtn").addEventListener("click", async () => {
      if (!confirm("确定要恢复全部出厂默认设置吗？")) return;
      try {
        await rpc("resetConfig");
        location.reload();
      } catch (err: unknown) {
        flashStatus(`恢复默认失败：${errMsg(err)}`, true);
      }
    });
  }

  return { refreshDiagnostics, bindEvents };
}
