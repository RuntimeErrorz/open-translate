/**
 * Options Page — AI Experts & Unified Multi-Glossary Library Controller.
 * Automatically unifies legacy SidePanel `config.glossary` into `config.glossaries` (single source of truth).
 */

import {
  BUILTIN_AI_EXPERTS,
  BUILTIN_GLOSSARIES,
  buildUnifiedGlossaries,
  parseGlossaryCsv,
  serializeGlossaryCsv,
} from "../shared/ai-experts.ts";
import { rpc } from "../shared/rpc.ts";
import type { AiExpert, NamedGlossary, OpenTranslateConfig } from "../shared/types.ts";
import { $btn, $id, $input, $textarea, csvToArray, downloadBlob, errMsg } from "../shared/ui-utils.ts";
import type { SelectOptionItem } from "../shared/ui-utils.ts";

export interface ExpertsControllerDeps {
  getConfig: () => OpenTranslateConfig;
  setConfig: (c: OpenTranslateConfig) => void;
  populateSelect: (
    selOrId: string | HTMLSelectElement | null,
    options: readonly SelectOptionItem[],
    value?: string,
  ) => void;
  flashStatus: (msg: string, isErr?: boolean) => void;
}

export function createExpertsController({ getConfig, setConfig, populateSelect, flashStatus }: ExpertsControllerDeps) {
  function renderExperts(): void {
    const config = getConfig();
    const all: AiExpert[] = [...(config.customExperts || []), ...BUILTIN_AI_EXPERTS];
    populateSelect(
      "activeExpertSel",
      [
        { value: "smart", label: "智能选择" },
        ...all.map((e) => ({ value: e.id, label: e.name })),
      ],
      config.activeExpertId || "smart",
    );

    const list = $id("expertsList");
    list.textContent = "";
    for (const exp of all) {
      const isCustom = (config.customExperts || []).some((c) => c.id === exp.id);
      const card = document.createElement("div");
      card.className = "list-item";

      const head = document.createElement("div");
      head.className = "list-head";
      const titleWrap = document.createElement("div");
      const titleSpan = document.createElement("span");
      titleSpan.className = "list-title";
      titleSpan.textContent = exp.name || exp.id;
      const metaSpan = document.createElement("span");
      metaSpan.className = "list-meta";
      metaSpan.textContent = isCustom ? "自定义" : "内置";
      titleWrap.append(titleSpan, metaSpan);
      head.appendChild(titleWrap);

      if (isCustom) {
        const delBtn = document.createElement("button");
        delBtn.className = "btn btn-sm btn-danger";
        delBtn.type = "button";
        delBtn.textContent = "删除";
        delBtn.dataset.delExp = exp.id;
        head.appendChild(delBtn);
      }
      card.appendChild(head);

      const desc = document.createElement("div");
      desc.className = "row-sub";
      desc.textContent = exp.description || "";
      card.appendChild(desc);

      if (exp.matches?.length) {
        const matchesEl = document.createElement("div");
        matchesEl.className = "row-sub mono";
        matchesEl.style.marginTop = "4px";
        matchesEl.textContent = `匹配站点：${exp.matches.join(", ")}`;
        card.appendChild(matchesEl);
      }
      list.appendChild(card);
    }

    list.querySelectorAll<HTMLButtonElement>("[data-del-exp]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const cfg = getConfig();
          const id = btn.dataset.delExp;
          const nextExperts = (cfg.customExperts || []).filter((e) => e.id !== id);
          const nextActive = cfg.activeExpertId === id ? "smart" : cfg.activeExpertId;
          const saved = await rpc<OpenTranslateConfig>("saveConfig", {
            customExperts: nextExperts,
            activeExpertId: nextActive,
          });
          setConfig(saved);
          renderExperts();
          flashStatus("已删除自定义专家");
        } catch (err: unknown) {
          flashStatus(`删除失败：${errMsg(err)}`, true);
        }
      });
    });
  }

  function renderGlossaries(): void {
    const config = getConfig();
    const builtinList = $id("builtinGlossaryList");
    builtinList.textContent = "";
    for (const g of BUILTIN_GLOSSARIES) {
      const enabled = Object.prototype.hasOwnProperty.call(config.builtinGlossaryEnabled || {}, g.id)
        ? Boolean(config.builtinGlossaryEnabled[g.id])
        : g.enabled;
      const item = document.createElement("div");
      item.className = "list-item";

      const head = document.createElement("div");
      head.className = "list-head";
      const titleWrap = document.createElement("div");
      const titleSpan = document.createElement("span");
      titleSpan.className = "list-title";
      titleSpan.textContent = g.name;
      const metaSpan = document.createElement("span");
      metaSpan.className = "list-meta";
      metaSpan.textContent = `${g.entries.length} 条`;
      titleWrap.append(titleSpan, metaSpan);

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "toggle-switch";
      cb.dataset.bgId = g.id;
      cb.checked = enabled;
      head.append(titleWrap, cb);

      const preview = document.createElement("div");
      preview.className = "row-sub";
      preview.textContent = g.entries.slice(0, 5).map((e) => `${e.source} → ${e.target}`).join(" · ");

      item.append(head, preview);
      builtinList.appendChild(item);
    }
    builtinList.querySelectorAll<HTMLInputElement>("[data-bg-id]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const desired = cb.checked;
        try {
          const cfg = getConfig();
          const bgId = cb.dataset.bgId;
          if (!bgId) return;
          const nextMap: Record<string, boolean> = {
            ...(cfg.builtinGlossaryEnabled || {}),
            [bgId]: desired,
          };
          const saved = await rpc<OpenTranslateConfig>("saveConfig", { builtinGlossaryEnabled: nextMap });
          setConfig(saved);
          flashStatus("术语库状态已更新");
        } catch (err: unknown) {
          cb.checked = !desired;
          flashStatus(`保存失败：${errMsg(err)}`, true);
        }
      });
    });

    const customList = $id("customGlossaryList");
    customList.textContent = "";
    const { glossaries: customs } = buildUnifiedGlossaries(config);
    if (!customs.length) {
      const empty = document.createElement("div");
      empty.className = "row-sub";
      empty.style.marginBottom = "8px";
      empty.textContent = "尚未创建自定义术语库。";
      customList.appendChild(empty);
    }
    customs.forEach((g, idx) => {
      const gKey = g.id || `idx:${idx}`;
      const item = document.createElement("div");
      item.className = "list-item";

      const head = document.createElement("div");
      head.className = "list-head";
      const titleWrap = document.createElement("div");
      const titleSpan = document.createElement("span");
      titleSpan.className = "list-title";
      titleSpan.textContent = g.name || "未命名术语库";
      const metaSpan = document.createElement("span");
      metaSpan.className = "list-meta";
      metaSpan.textContent = `${g.entries?.length || 0} 条`;
      titleWrap.append(titleSpan, metaSpan);

      const actionsWrap = document.createElement("div");
      actionsWrap.style.cssText = "display:flex;gap:8px;align-items:center;";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "toggle-switch";
      cb.dataset.cgToggle = gKey;
      cb.checked = Boolean(g.enabled);
      const exportBtn = document.createElement("button");
      exportBtn.className = "btn btn-sm";
      exportBtn.type = "button";
      exportBtn.dataset.cgExport = gKey;
      exportBtn.textContent = "导出 CSV";
      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-sm btn-danger";
      delBtn.type = "button";
      delBtn.dataset.cgDel = gKey;
      delBtn.textContent = "删除";
      actionsWrap.append(cb, exportBtn, delBtn);
      head.append(titleWrap, actionsWrap);

      const preview = document.createElement("div");
      preview.className = "row-sub";
      preview.textContent = (g.entries || []).slice(0, 6).map((e) => `${e.source} → ${e.target}`).join(" · ");

      item.append(head, preview);
      customList.appendChild(item);
    });

    const findByKey = (glossaries: NamedGlossary[], key: string): NamedGlossary | undefined => {
      if (key.startsWith("idx:")) return glossaries[Number(key.slice(4))];
      return glossaries.find((g) => g.id === key);
    };

    customList.querySelectorAll<HTMLInputElement>("[data-cg-toggle]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const desired = cb.checked;
        try {
          const key = cb.dataset.cgToggle;
          if (!key) return;
          const { glossaries } = buildUnifiedGlossaries(getConfig());
          const target = findByKey(glossaries, key);
          if (!target) return;
          target.enabled = desired;
          const saved = await rpc<OpenTranslateConfig>("saveConfig", { glossaries, glossary: [] });
          setConfig(saved);
          flashStatus("术语库状态已保存");
        } catch (err: unknown) {
          cb.checked = !desired;
          flashStatus(`保存失败：${errMsg(err)}`, true);
        }
      });
    });
    customList.querySelectorAll<HTMLButtonElement>("[data-cg-export]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.cgExport;
        if (!key) return;
        const { glossaries } = buildUnifiedGlossaries(getConfig());
        const g = findByKey(glossaries, key);
        if (!g) return;
        const csv = serializeGlossaryCsv(g.entries);
        const safeName = String(g.name || "glossary").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "glossary";
        downloadBlob(csv, `${safeName}.csv`, "text/csv;charset=utf-8");
      });
    });
    customList.querySelectorAll<HTMLButtonElement>("[data-cg-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const key = btn.dataset.cgDel;
          if (!key) return;
          const { glossaries } = buildUnifiedGlossaries(getConfig());
          const target = findByKey(glossaries, key);
          if (!target) return;
          const next = glossaries.filter((g) => g !== target);
          const saved = await rpc<OpenTranslateConfig>("saveConfig", { glossaries: next, glossary: [] });
          setConfig(saved);
          renderGlossaries();
          flashStatus("已删除术语库");
        } catch (err: unknown) {
          flashStatus(`删除失败：${errMsg(err)}`, true);
        }
      });
    });
  }

  function bindEvents(): void {
    const addExpertBtn = $btn("addExpertBtn");
    addExpertBtn.addEventListener("click", async () => {
      if (addExpertBtn.disabled) return;
      const name = $input("newExpertName").value.trim();
      const prompt = $textarea("newExpertPrompt").value.trim();
      if (!name || !prompt) {
        flashStatus("请填写专家名称与 System Prompt", true);
        return;
      }
      addExpertBtn.disabled = true;
      try {
        const cfg = getConfig();
        const exp: AiExpert = {
          id: `custom-${crypto.randomUUID?.() || Date.now()}`,
          name,
          description: "用户自定义专家策略",
          matches: csvToArray($input("newExpertMatches").value),
          systemPrompt: prompt,
        };
        const nextExperts = [...(cfg.customExperts || []), exp];
        const saved = await rpc<OpenTranslateConfig>("saveConfig", { customExperts: nextExperts });
        setConfig(saved);
        $input("newExpertName").value = "";
        $input("newExpertMatches").value = "";
        $textarea("newExpertPrompt").value = "";
        renderExperts();
        flashStatus("✓ 自定义 AI 专家已添加");
      } catch (err: unknown) {
        flashStatus(`添加失败：${errMsg(err)}`, true);
      } finally {
        addExpertBtn.disabled = false;
      }
    });

    const addGlossaryBtn = $btn("addGlossaryBtn");
    addGlossaryBtn.addEventListener("click", async () => {
      if (addGlossaryBtn.disabled) return;
      const name = $input("newGlossaryName").value.trim();
      const entries = parseGlossaryCsv($textarea("newGlossaryCsv").value);
      if (!name || !entries.length) {
        flashStatus("请填写术语库名称和至少一条有效词条", true);
        return;
      }
      addGlossaryBtn.disabled = true;
      try {
        const { glossaries } = buildUnifiedGlossaries(getConfig());
        const g: NamedGlossary = {
          id: `gloss-${crypto.randomUUID?.() || Date.now()}`,
          name,
          enabled: true,
          matches: csvToArray($input("newGlossaryMatches").value),
          entries,
        };
        const saved = await rpc<OpenTranslateConfig>("saveConfig", { glossaries: [...glossaries, g], glossary: [] });
        setConfig(saved);
        $input("newGlossaryName").value = "";
        $input("newGlossaryMatches").value = "";
        $textarea("newGlossaryCsv").value = "";
        renderGlossaries();
        flashStatus(`✓ 已保存术语库（${entries.length} 条）`);
      } catch (err: unknown) {
        flashStatus(`保存失败：${errMsg(err)}`, true);
      } finally {
        addGlossaryBtn.disabled = false;
      }
    });

    const csvFile = $input("glossaryCsvFile");
    $btn("importGlossaryCsvBtn").addEventListener("click", () => csvFile.click());
    csvFile.addEventListener("change", async () => {
      const f = csvFile.files?.[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) {
        flashStatus("CSV 文件超过 5 MB 限制", true);
        csvFile.value = "";
        return;
      }
      try {
        $input("newGlossaryName").value = f.name.replace(/\.[^.]+$/, "");
        $textarea("newGlossaryCsv").value = await f.text();
      } catch (err: unknown) {
        flashStatus(`读取 CSV 失败：${errMsg(err)}`, true);
      } finally {
        csvFile.value = "";
      }
    });
  }

  return { renderExperts, renderGlossaries, bindEvents };
}
