/**
 * Zero-Code Visual Site Rule Studio v2 (lazy-loaded on demand via dynamic import).
 * Built atop `RulePickerOverlay` (`content/rule-picker-overlay.ts`) and `dom-inspector.ts`:
 * - Tab 1 (`inspect`): Live hover highlight + element diagnosis + exact Rule Provenance badge
 *   (`matchedRuleSource`), parent/child traversal, editable selector with live match count,
 *   4 one-click actions, AND Dry-Run Live Diff Preview (green = newly translated, red = newly excluded)
 *   before writing to storage.
 * - Tab 2 (`trace`): Active Rule Provenance Trace Tree (`general` -> `builtin` -> `remote` -> `custom`)
 *   with specificity scores, matched patterns, and field contribution winners.
 * - Tab 3 (`json`): Current-site Rule JSON export, live validation (`validateSiteRules`), dry-run diff preview,
 *   and host-scoped SW import (`importCustomSiteRuleForSite`).
 */

import { diagnoseElement, generateRuleSelector, simulateRuleDiff } from "./dom-walker.ts";
import type { DiagnoseElementConfig, ElementDiagnosisResult, RuleDiffSimulationResult } from "./dom-inspector.ts";
import { t } from "../shared/i18n.ts";
import { mergeSiteRules, validateSiteRules } from "../shared/site-rules-core.ts";
import type {
  MergedSiteRuleResult,
  OpenTranslateConfig,
  SiteRule,
  SiteRuleLayer,
  SiteRuleTrace,
  TranslationArea,
} from "../shared/types.ts";
import {
  RULE_PICKER_HOST_ID,
  RulePickerOverlay,
  queryMatchesSafely,
  statusStyle,
} from "./rule-picker-overlay.ts";

export { RULE_PICKER_HOST_ID };
export type ElementDiagnosis = ElementDiagnosisResult;

export interface RulePickerOptions {
  getConfig?: () => Partial<OpenTranslateConfig> | null | undefined;
  getSiteRule?: () => SiteRule | null | undefined;
  getSiteRuleWithTrace?: () => MergedSiteRuleResult | null | undefined;
  getEffectiveArea?: () => TranslationArea | string;
  rpcCall?: <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
  onRuleChanged?: () => Promise<void> | void;
  onToast?: (msg: string) => void;
}

type StudioTab = "inspect" | "trace" | "json";

interface UndoEntry {
  fields: string[];
  selector: string;
}

interface PendingDryRunPreview {
  label: string;
  actionField?: string;
  extraFields?: string[];
  selector?: string;
  importRule?: SiteRule;
  diff: RuleDiffSimulationResult;
}

const SKIP_CHILD_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

function layerLabel(layer: SiteRuleLayer): string {
  switch (layer) {
    case "custom": return t("rulePicker.layerCustom");
    case "remote": return t("rulePicker.layerRemote");
    case "builtin": return t("rulePicker.layerBuiltin");
    default: return t("rulePicker.layerGeneral");
  }
}

export class RulePicker {
  getConfig: () => Partial<OpenTranslateConfig> | null | undefined;
  getSiteRule: () => SiteRule | null | undefined;
  getSiteRuleWithTrace: (() => MergedSiteRuleResult | null | undefined) | null;
  getEffectiveArea: () => TranslationArea | string;
  rpcCall: <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
  onRuleChanged: () => Promise<void> | void;
  onToast: (msg: string) => void;
  overlay: RulePickerOverlay;
  active: boolean;
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  abortController: AbortController | null;
  hoveredEl: Element | null;
  lockedEl: Element | null;
  currentDiagnosis: ElementDiagnosis | null;
  activeTab: StudioTab;
  pendingPreview: PendingDryRunPreview | null;
  jsonDraft: string | null;
  undoStack: UndoEntry[];
  lastActionField: string;
  _repositionRaf: number | null;
  _hoverRaf: number | null;
  _sessionGen: number;
  busy: boolean;

  constructor({
    getConfig = () => ({}),
    getSiteRule = () => null,
    getSiteRuleWithTrace,
    getEffectiveArea = () => "all",
    rpcCall = async <T = unknown>() => ({}) as T,
    onRuleChanged = async () => {},
    onToast = () => {},
  }: RulePickerOptions = {}) {
    this.getConfig = getConfig;
    this.getSiteRule = getSiteRule;
    this.getSiteRuleWithTrace = typeof getSiteRuleWithTrace === "function" ? getSiteRuleWithTrace : null;
    this.getEffectiveArea = getEffectiveArea;
    this.rpcCall = rpcCall;
    this.onRuleChanged = onRuleChanged;
    this.onToast = onToast;

    this.overlay = new RulePickerOverlay();
    this.active = false;
    this.host = null;
    this.shadow = null;
    this.abortController = null;
    this.hoveredEl = null;
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this.activeTab = "inspect";
    this.pendingPreview = null;
    this.jsonDraft = null;
    this.undoStack = [];
    this.lastActionField = "additionalExcludeSelectors";
    this._repositionRaf = null;
    this._hoverRaf = null;
    this._sessionGen = 0;
    this.busy = false;
  }

  _resolveRuleAndTrace(): { rule: SiteRule | null; trace: SiteRuleTrace | null } {
    if (this.getSiteRuleWithTrace) {
      const res = this.getSiteRuleWithTrace();
      if (res) return { rule: res.rule || null, trace: res.trace || null };
    }
    return { rule: this.getSiteRule() || null, trace: null };
  }

  _getQueryRoot(el: Element | null = this.lockedEl): Document | ShadowRoot {
    const rn = el?.getRootNode?.();
    return rn && typeof (rn as ShadowRoot).querySelectorAll === "function" ? (rn as Document | ShadowRoot) : document;
  }

  start(): void {
    if (this.active) {
      this._unlockSelection();
      return;
    }
    this._sessionGen += 1;
    this.active = true;
    this.activeTab = "inspect";
    this.pendingPreview = null;
    this.jsonDraft = null;
    this.abortController = new AbortController();
    const { host, shadow } = this.overlay.mount();
    this.host = host;
    this.shadow = shadow;
    this._bindGlobalEvents();
    this._renderPanel();
  }

  stop(): void {
    this.destroy();
  }

  destroy(): void {
    this._sessionGen += 1;
    this.active = false;
    if (this._repositionRaf) {
      cancelAnimationFrame(this._repositionRaf);
      this._repositionRaf = null;
    }
    if (this._hoverRaf) {
      cancelAnimationFrame(this._hoverRaf);
      this._hoverRaf = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.overlay.destroy();
    this.host = null;
    this.shadow = null;
    this.hoveredEl = null;
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this.pendingPreview = null;
    this.jsonDraft = null;
    this.undoStack = [];
    this.lastActionField = "additionalExcludeSelectors";
    this.busy = false;
  }

  _bindGlobalEvents(): void {
    const controller = this.abortController;
    if (!controller) return;
    const sig: AddEventListenerOptions = { signal: controller.signal, capture: true };

    let pendingHoverEl: Element | null = null;
    let pendingHoverX = 16;
    let pendingHoverY = 16;
    document.addEventListener(
      "pointermove",
      (ev: PointerEvent) => {
        if (!this.active || this.lockedEl || this.activeTab !== "inspect") return;
        if (this.overlay.isInsideOwnHost(ev)) {
          pendingHoverEl = null;
          this.overlay.hideHoverOverlay();
          return;
        }
        const el = this.overlay.pickElementFromEvent(ev);
        if (!el || el === this.hoveredEl) return;
        pendingHoverEl = el;
        pendingHoverX = ev.clientX;
        pendingHoverY = ev.clientY;
        if (this._hoverRaf) return;
        this._hoverRaf = requestAnimationFrame(() => {
          this._hoverRaf = null;
          if (!this.active || this.lockedEl || !pendingHoverEl || !pendingHoverEl.isConnected) return;
          if (pendingHoverEl === this.hoveredEl) return;
          this.hoveredEl = pendingHoverEl;
          this._updateHoverVisual(pendingHoverEl, pendingHoverX, pendingHoverY);
        });
      },
      sig,
    );

    for (const evtName of ["pointerdown", "mousedown", "pointerup", "mouseup"] as const) {
      document.addEventListener(
        evtName,
        (ev: Event) => {
          if (!this.active) return;
          if (this.overlay.isInsideOwnHost(ev)) return;
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation?.();
        },
        sig,
      );
    }

    document.addEventListener(
      "click",
      (ev: MouseEvent) => {
        if (!this.active) return;
        if (this.overlay.isInsideOwnHost(ev)) return;
        const el = this.overlay.pickElementFromEvent(ev);
        if (!el) return;
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation?.();
        this.activeTab = "inspect";
        this.lockElement(el);
      },
      sig,
    );

    const scheduleReposition = (): void => {
      if (!this.active || this._repositionRaf) return;
      this._repositionRaf = requestAnimationFrame(() => {
        this._repositionRaf = null;
        if (!this.active) return;
        if (this.pendingPreview) {
          this.overlay.renderDiffOutlines(
            this.pendingPreview.diff.newlyTranslated,
            this.pendingPreview.diff.newlyExcluded,
          );
        }
        if (this.lockedEl) {
          if (!this.lockedEl.isConnected) {
            this._unlockSelection();
            return;
          }
          const st = statusStyle(this.currentDiagnosis?.status);
          this.overlay.positionBox(this.lockedEl, st.color);
          const selInput = this.shadow?.getElementById("rpSelectorInput") as HTMLInputElement | null;
          const sel = selInput ? selInput.value : this.currentDiagnosis?.suggestedSelector;
          const { valid, elements } = queryMatchesSafely(sel, this._getQueryRoot(this.lockedEl));
          this.overlay.renderMatchOutlines(valid ? elements : [], this.lockedEl);
        } else if (this.hoveredEl) {
          if (!this.hoveredEl.isConnected) {
            this.hoveredEl = null;
            this.overlay.hideHoverOverlay();
          } else {
            const st = statusStyle(this.currentDiagnosis?.status);
            this.overlay.positionBox(this.hoveredEl, st.color);
          }
        }
      });
    };
    window.addEventListener("scroll", scheduleReposition, { capture: true, passive: true, signal: controller.signal });
    window.addEventListener("resize", scheduleReposition, { passive: true, signal: controller.signal });

    document.addEventListener(
      "keydown",
      (ev: KeyboardEvent) => {
        if (!this.active) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this.stop();
        }
      },
      sig,
    );
  }

  _updateHoverVisual(el: Element, cx = 16, cy = 16): void {
    const { rule, trace } = this._resolveRuleAndTrace();
    const diag = diagnoseElement(el, rule, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
      translationArea: this.getEffectiveArea(),
      trace,
    });
    this.currentDiagnosis = diag;
    const st = statusStyle(diag.status);
    this.overlay.positionBox(el, st.color);
    const srcLabel = diag.matchedRuleSource
      ? `${diag.matchedRuleSource.ruleId} [${layerLabel(diag.matchedRuleSource.layer)}]`
      : null;
    this.overlay.updateBadge(diag.status, diag.suggestedSelector || diag.tagName, cx, cy, srcLabel);
  }

  lockElement(el: Element): void {
    if (!el || el.nodeType !== 1) return;
    this.lockedEl = el;
    this.hoveredEl = el;
    this.jsonDraft = null;
    this._clearPreviewState(false);
    const { rule, trace } = this._resolveRuleAndTrace();
    const diag = diagnoseElement(el, rule, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
      translationArea: this.getEffectiveArea(),
      trace,
    });
    this.currentDiagnosis = diag;
    const st = statusStyle(diag.status);
    this.overlay.positionBox(el, st.color);
    this.overlay.hideBadge();
    this._renderPanel();
    const { elements } = queryMatchesSafely(diag.suggestedSelector, this._getQueryRoot(el));
    this.overlay.renderMatchOutlines(elements, el);
  }

  _unlockSelection(): void {
    this.lockedEl = null;
    this.currentDiagnosis = null;
    this._clearPreviewState(false);
    this.overlay.hideHoverOverlay();
    this.overlay.renderMatchOutlines([], null);
    this._renderPanel();
  }

  _clearPreviewState(rerender = true): void {
    this.pendingPreview = null;
    this.overlay.clearDiffOutlines();
    if (rerender) this._renderPanel();
  }

  _setStatusMsg(msg: string, isErr = false): void {
    const el = this.shadow?.getElementById("rpStatusMsg");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("err", Boolean(isErr));
  }

  _previewActionDiff(field: string, selector: string, extraFields: string[] = []): RuleDiffSimulationResult | null {
    const trimmed = String(selector || "").trim();
    const queryRoot = this._getQueryRoot();
    const { valid } = queryMatchesSafely(trimmed, queryRoot);
    if (!trimmed || !valid) {
      this._setStatusMsg("CSS 选择器语法无效，无法预览", true);
      return null;
    }
    const { rule } = this._resolveRuleAndTrace();
    const patchRule: SiteRule = { [field]: [trimmed] };
    for (const ef of extraFields) patchRule[ef] = [trimmed];
    const candidateRule = mergeSiteRules(rule ? { ...rule } : {}, patchRule);
    const diff = simulateRuleDiff(
      queryRoot,
      rule,
      candidateRule,
      (this.getConfig() as DiagnoseElementConfig | null) || undefined,
      { translationArea: this.getEffectiveArea(), maxElements: 400 },
    );
    this.pendingPreview = {
      label: `${field}: ${trimmed}`,
      actionField: field,
      extraFields,
      selector: trimmed,
      diff,
    };
    this.overlay.renderDiffOutlines(diff.newlyTranslated, diff.newlyExcluded);
    this._renderPanel();
    return diff;
  }

  _previewImportedRuleDiff(rawRule: SiteRule): RuleDiffSimulationResult {
    const queryRoot = this._getQueryRoot();
    const { rule } = this._resolveRuleAndTrace();
    const candidateRule = mergeSiteRules(rule ? { ...rule } : {}, rawRule);
    const diff = simulateRuleDiff(
      queryRoot,
      rule,
      candidateRule,
      (this.getConfig() as DiagnoseElementConfig | null) || undefined,
      { translationArea: this.getEffectiveArea(), maxElements: 400 },
    );
    this.pendingPreview = {
      label: rawRule.id || `import-${location.hostname || "site"}`,
      importRule: rawRule,
      diff,
    };
    this.overlay.renderDiffOutlines(diff.newlyTranslated, diff.newlyExcluded);
    this._renderPanel();
    return diff;
  }

  async _applyRuleAction(field: string, selector: string, extraFields: string[] = []): Promise<void> {
    if (this.busy || !this.active) return;
    const trimmed = String(selector || "").trim();
    const { valid } = queryMatchesSafely(trimmed, this._getQueryRoot());
    if (!trimmed || !valid) {
      this._setStatusMsg("CSS 选择器语法无效，无法保存", true);
      return;
    }
    const myGen = this._sessionGen;
    this.busy = true;
    const fields = [field, ...extraFields];
    const succeeded: string[] = [];
    try {
      for (const f of fields) {
        await this.rpcCall("upsertCustomSiteRule", {
          field: f,
          selector: trimmed,
          pageUrl: location.href,
        });
        succeeded.push(f);
      }
      if (!this.active || myGen !== this._sessionGen) return;
      if (succeeded.length) {
        this.undoStack.push({ fields: succeeded, selector: trimmed });
        this.lastActionField = field;
      }
      this._clearPreviewState(false);
      await this.onRuleChanged();
      if (!this.active || myGen !== this._sessionGen) return;
      if (this.lockedEl?.isConnected) {
        const { rule, trace } = this._resolveRuleAndTrace();
        this.currentDiagnosis = diagnoseElement(this.lockedEl, rule, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
          translationArea: this.getEffectiveArea(),
          trace,
        });
        const st = statusStyle(this.currentDiagnosis.status);
        this.overlay.positionBox(this.lockedEl, st.color);
        const { elements } = queryMatchesSafely(trimmed, this._getQueryRoot(this.lockedEl));
        this.overlay.renderMatchOutlines(elements, this.lockedEl);
      }
      this._renderPanel();
      this._setStatusMsg(`已保存 ${field}: ${trimmed}`);
      this.onToast?.(`已更新站点规则 (${trimmed})`);
    } catch (err) {
      if (succeeded.length) {
        this.undoStack.push({ fields: succeeded, selector: trimmed });
        this.lastActionField = succeeded[0];
      }
      if (!this.active || myGen !== this._sessionGen) return;
      this._setStatusMsg((err instanceof Error ? err.message : String(err)) || "保存规则失败", true);
    } finally {
      if (myGen === this._sessionGen) this.busy = false;
    }
  }

  async _importSiteRuleJson(rawText: string): Promise<boolean> {
    if (this.busy || !this.active) return false;
    const val = validateSiteRules(rawText);
    if (!val.ok) {
      this._setStatusMsg(t("rulePicker.importInvalid", { error: val.errors.join("; ") }), true);
      return false;
    }
    let parsed: SiteRule | SiteRule[];
    try {
      parsed = JSON.parse(rawText) as SiteRule | SiteRule[];
    } catch (err) {
      this._setStatusMsg(t("rulePicker.importInvalid", { error: err instanceof Error ? err.message : String(err) }), true);
      return false;
    }
    const ruleObj = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!ruleObj || typeof ruleObj !== "object" || Array.isArray(ruleObj)) {
      this._setStatusMsg(t("rulePicker.importInvalid", { error: "JSON must be a SiteRule object" }), true);
      return false;
    }
    const myGen = this._sessionGen;
    this.busy = true;
    try {
      await this.rpcCall("importCustomSiteRuleForSite", {
        rule: ruleObj,
        pageUrl: location.href,
      });
      if (!this.active || myGen !== this._sessionGen) return false;
      this.jsonDraft = null;
      this._clearPreviewState(false);
      await this.onRuleChanged();
      if (!this.active || myGen !== this._sessionGen) return false;
      this._renderPanel();
      this._setStatusMsg(t("rulePicker.importSuccess"));
      this.onToast?.(t("rulePicker.importSuccess"));
      return true;
    } catch (err) {
      if (!this.active || myGen !== this._sessionGen) return false;
      this._setStatusMsg((err instanceof Error ? err.message : String(err)) || t("common.saveFailed"), true);
      return false;
    } finally {
      if (myGen === this._sessionGen) this.busy = false;
    }
  }

  async _undoLastAction(): Promise<void> {
    if (this.busy || !this.active || !this.undoStack.length) return;
    const last = this.undoStack.pop();
    if (!last) return;
    const myGen = this._sessionGen;
    this.busy = true;
    try {
      for (const f of last.fields) {
        await this.rpcCall("upsertCustomSiteRule", {
          field: f,
          selector: last.selector,
          remove: true,
          pageUrl: location.href,
        });
      }
      if (!this.active || myGen !== this._sessionGen) return;
      this._clearPreviewState(false);
      await this.onRuleChanged();
      if (!this.active || myGen !== this._sessionGen) return;
      if (this.lockedEl?.isConnected) {
        const { rule, trace } = this._resolveRuleAndTrace();
        this.currentDiagnosis = diagnoseElement(this.lockedEl, rule, (this.getConfig() as DiagnoseElementConfig | null) || undefined, {
          translationArea: this.getEffectiveArea(),
          trace,
        });
        const st = statusStyle(this.currentDiagnosis.status);
        this.overlay.positionBox(this.lockedEl, st.color);
        const { elements } = queryMatchesSafely(this.currentDiagnosis.suggestedSelector, this._getQueryRoot(this.lockedEl));
        this.overlay.renderMatchOutlines(elements, this.lockedEl);
      }
      this._renderPanel();
      this._setStatusMsg(`已撤销: ${last.selector}`);
    } catch (err) {
      this.undoStack.push(last);
      if (!this.active || myGen !== this._sessionGen) return;
      this._setStatusMsg((err instanceof Error ? err.message : String(err)) || "撤销失败", true);
    } finally {
      if (myGen === this._sessionGen) this.busy = false;
    }
  }

  _buildCopyJson(selector = ""): string {
    const host = location.hostname || "example.com";
    const s = String(selector || "").trim() || generateRuleSelector(this.lockedEl);
    if (!s) {
      const customRules = this.getConfig()?.customSiteRules || [];
      const existing = customRules.find((r) => r?.id === `picker-${host}`);
      if (existing) return JSON.stringify(existing, null, 2);
    }
    const field = this.lastActionField || "additionalExcludeSelectors";
    return JSON.stringify(
      {
        id: `picker-${host}`,
        matches: [host],
        [field]: s ? [s] : [],
      },
      null,
      2,
    );
  }

  _renderDiffBanner(container: HTMLElement): void {
    const prev = this.pendingPreview;
    if (!prev) return;
    const added = prev.diff.newlyTranslated.length;
    const removed = prev.diff.newlyExcluded.length;
    const banner = document.createElement("div");
    banner.id = "rpDiffBanner";
    banner.className = `diff-banner${removed > 0 ? " has-removals" : ""}`;
    const summary = document.createElement("div");
    summary.textContent = added === 0 && removed === 0
      ? t("rulePicker.diffNoChange")
      : t("rulePicker.diffSummary", { added, removed });
    const actions = document.createElement("div");
    actions.className = "diff-actions";

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.id = "rpConfirmPreviewBtn";
    confirmBtn.className = "btn btn-ok";
    confirmBtn.textContent = t("rulePicker.confirmApply");
    confirmBtn.addEventListener("click", async () => {
      if (prev.importRule) {
        await this._importSiteRuleJson(JSON.stringify(prev.importRule));
      } else if (prev.actionField && prev.selector) {
        await this._applyRuleAction(prev.actionField, prev.selector, prev.extraFields || []);
      }
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.id = "rpClearPreviewBtn";
    clearBtn.className = "btn";
    clearBtn.textContent = t("rulePicker.clearPreview");
    clearBtn.addEventListener("click", () => this._clearPreviewState(true));

    actions.append(confirmBtn, clearBtn);
    banner.append(summary, actions);
    container.appendChild(banner);
  }

  _renderInspectTab(panel: HTMLElement): void {
    if (!this.lockedEl || !this.currentDiagnosis) {
      const hint = document.createElement("div");
      hint.className = "hint";
      hint.textContent = t("rulePicker.hoverHint");
      panel.appendChild(hint);
      return;
    }

    const diag = this.currentDiagnosis;
    const st = statusStyle(diag.status);

    const diagCard = document.createElement("div");
    diagCard.className = "diag-card";
    const diagRow = document.createElement("div");
    diagRow.className = "diag-row";
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = st.label;
    pill.style.color = st.color;
    pill.style.background = st.bg;
    const tagInfo = document.createElement("span");
    tagInfo.className = "meta-tag";
    tagInfo.textContent = `<${diag.tagName}> · ${diag.effectiveArea}`;
    diagRow.append(pill, tagInfo);

    const reasonEl = document.createElement("div");
    reasonEl.className = "diag-reason";
    reasonEl.textContent = diag.reason;
    diagCard.append(diagRow, reasonEl);

    if (diag.matchedRuleSource) {
      const srcEl = document.createElement("div");
      srcEl.className = "diag-source";
      srcEl.id = "rpRuleSource";
      srcEl.textContent = `${t("rulePicker.sourceRule")}: ${diag.matchedRuleSource.ruleId} [${layerLabel(diag.matchedRuleSource.layer)}] · ${diag.matchedRuleSource.field}`;
      diagCard.appendChild(srcEl);
    }
    if (diag.matchedSelector) {
      const matched = document.createElement("div");
      matched.className = "diag-matched";
      matched.textContent = `命中: ${diag.matchedSelector}`;
      diagCard.appendChild(matched);
    }
    if (diag.sampleText) {
      const sample = document.createElement("div");
      sample.className = "diag-sample";
      sample.textContent = `“${diag.sampleText}”`;
      diagCard.appendChild(sample);
    }
    panel.appendChild(diagCard);

    // Parent / Child / Repick navigation
    const navBar = document.createElement("div");
    navBar.className = "nav-bar";

    const parentBtn = document.createElement("button");
    parentBtn.type = "button";
    parentBtn.className = "btn";
    parentBtn.id = "rpParentBtn";
    parentBtn.textContent = `↑ ${t("rulePicker.parent")}`;
    let parentTarget: Element | null = this.lockedEl.parentElement;
    if (!parentTarget) {
      const rn = this.lockedEl.getRootNode?.();
      if (rn && "host" in rn && (rn as ShadowRoot).host && (rn as ShadowRoot).host !== this.host) {
        parentTarget = (rn as ShadowRoot).host;
      }
    }
    if (parentTarget && (parentTarget.tagName === "BODY" || parentTarget.tagName === "HTML")) {
      parentTarget = null;
    }
    parentBtn.disabled = !parentTarget;
    parentBtn.addEventListener("click", () => {
      if (parentTarget) this.lockElement(parentTarget);
    });

    const childTarget = Array.from(this.lockedEl.children || []).find(
      (c) =>
        !c.classList?.contains("bf-translate-wrapper") &&
        !SKIP_CHILD_TAGS.has(String(c.tagName || "").toUpperCase()),
    );
    const childBtn = document.createElement("button");
    childBtn.type = "button";
    childBtn.className = "btn";
    childBtn.id = "rpChildBtn";
    childBtn.textContent = `↓ ${t("rulePicker.child")}`;
    childBtn.disabled = !childTarget;
    childBtn.addEventListener("click", () => {
      if (childTarget) this.lockElement(childTarget);
    });

    const repickBtn = document.createElement("button");
    repickBtn.type = "button";
    repickBtn.className = "btn";
    repickBtn.id = "rpRepickBtn";
    repickBtn.textContent = "重新拾取";
    repickBtn.addEventListener("click", () => this._unlockSelection());

    navBar.append(parentBtn, childBtn, repickBtn);
    panel.appendChild(navBar);

    // Editable selector input with live match counter
    const selRow = document.createElement("div");
    selRow.className = "sel-row";
    const selHead = document.createElement("div");
    selHead.className = "sel-head";
    const selLbl = document.createElement("span");
    selLbl.textContent = "目标 CSS 选择器";
    const matchCountEl = document.createElement("span");
    matchCountEl.id = "rpMatchCount";
    matchCountEl.textContent = `匹配 ${diag.matchCount} 个元素`;
    selHead.append(selLbl, matchCountEl);

    const selInput = document.createElement("input");
    selInput.type = "text";
    selInput.id = "rpSelectorInput";
    selInput.className = "sel-input";
    selInput.value = diag.suggestedSelector || diag.tagName;
    selInput.addEventListener("input", () => {
      const { valid, elements } = queryMatchesSafely(selInput.value, this._getQueryRoot());
      selInput.classList.toggle("invalid", !valid);
      matchCountEl.textContent = valid ? `匹配 ${elements.length} 个元素` : "选择器语法无效";
      this.overlay.renderMatchOutlines(valid ? elements : [], this.lockedEl);
    });
    selRow.append(selHead, selInput);
    panel.appendChild(selRow);

    // 4 one-click declarative rule actions
    const actionsGrid = document.createElement("div");
    actionsGrid.className = "actions-grid";
    const needsSkipIgnore =
      diag.status === "excluded_by_rule" ||
      diag.status === "excluded_notranslate" ||
      diag.status === "stay_original";

    const btnExclude = document.createElement("button");
    btnExclude.type = "button";
    btnExclude.id = "rpExcludeBtn";
    btnExclude.className = "btn btn-danger";
    btnExclude.textContent = `✕ ${t("rulePicker.exclude")}`;
    btnExclude.addEventListener("click", () =>
      this._applyRuleAction("additionalExcludeSelectors", selInput.value),
    );

    const btnStay = document.createElement("button");
    btnStay.type = "button";
    btnStay.id = "rpStayOriginalBtn";
    btnStay.className = "btn btn-warn";
    btnStay.textContent = `◇ ${t("rulePicker.stayOriginal")}`;
    btnStay.addEventListener("click", () =>
      this._applyRuleAction("additionalStayOriginalSelectors", selInput.value),
    );

    const btnInclude = document.createElement("button");
    btnInclude.type = "button";
    btnInclude.id = "rpIncludeBtn";
    btnInclude.className = "btn btn-ok";
    btnInclude.textContent = `✓ ${t("rulePicker.forceInclude")}`;
    btnInclude.addEventListener("click", () =>
      this._applyRuleAction(
        "additionalSelectors",
        selInput.value,
        needsSkipIgnore ? ["skipIgnoreSelectors"] : [],
      ),
    );

    const btnAtomic = document.createElement("button");
    btnAtomic.type = "button";
    btnAtomic.id = "rpAtomicBtn";
    btnAtomic.className = "btn btn-info";
    btnAtomic.textContent = `▢ ${t("rulePicker.atomicBlock")}`;
    btnAtomic.addEventListener("click", () =>
      this._applyRuleAction("additionalAtomicBlockSelectors", selInput.value),
    );

    actionsGrid.append(btnExclude, btnStay, btnInclude, btnAtomic);
    panel.appendChild(actionsGrid);

    // Dry-Run Live Diff Preview Bar
    const previewBar = document.createElement("div");
    previewBar.className = "preview-bar";
    const previewSelect = document.createElement("select");
    previewSelect.id = "rpPreviewActionSel";
    previewSelect.className = "preview-select";
    const previewOptions = [
      { value: "additionalExcludeSelectors", label: t("rulePicker.exclude") },
      { value: "additionalStayOriginalSelectors", label: t("rulePicker.stayOriginal") },
      { value: "additionalSelectors", label: t("rulePicker.forceInclude") },
      { value: "additionalAtomicBlockSelectors", label: t("rulePicker.atomicBlock") },
    ];
    const defaultAction = diag.eligible ? "additionalExcludeSelectors" : "additionalSelectors";
    for (const opt of previewOptions) {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === defaultAction) o.selected = true;
      previewSelect.appendChild(o);
    }
    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.id = "rpPreviewDiffBtn";
    previewBtn.className = "btn btn-info";
    previewBtn.textContent = t("rulePicker.previewDiff");
    previewBtn.addEventListener("click", () => {
      const field = previewSelect.value;
      const extra = field === "additionalSelectors" && needsSkipIgnore ? ["skipIgnoreSelectors"] : [];
      this._previewActionDiff(field, selInput.value, extra);
    });
    previewBar.append(previewSelect, previewBtn);
    panel.appendChild(previewBar);

    this._renderDiffBanner(panel);

    const statusMsg = document.createElement("div");
    statusMsg.id = "rpStatusMsg";
    statusMsg.className = "status-msg";
    panel.appendChild(statusMsg);

    const footer = document.createElement("div");
    footer.className = "footer";

    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.id = "rpUndoBtn";
    undoBtn.className = "btn";
    undoBtn.textContent = `↩ ${t("rulePicker.undo")}`;
    undoBtn.disabled = this.undoStack.length === 0;
    undoBtn.addEventListener("click", () => this._undoLastAction());

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.id = "rpCopyJsonBtn";
    copyBtn.className = "btn";
    copyBtn.textContent = t("rulePicker.copyJson");
    copyBtn.addEventListener("click", async () => {
      const snippet = this._buildCopyJson(selInput.value);
      try {
        await navigator.clipboard.writeText(snippet);
        this._setStatusMsg("已复制规则 JSON 到剪贴板");
      } catch {
        this._setStatusMsg("复制失败，请手动复制", true);
      }
    });

    footer.append(undoBtn, copyBtn);
    panel.appendChild(footer);
  }

  _renderTraceTab(panel: HTMLElement): void {
    const { trace } = this._resolveRuleAndTrace();
    const matched = trace?.matchedRules || [];

    const title = document.createElement("div");
    title.className = "sel-head";
    title.textContent = t("rulePicker.activeChain", { count: matched.length });
    panel.appendChild(title);

    if (!matched.length) {
      const empty = document.createElement("div");
      empty.className = "hint";
      empty.textContent = t("rulePicker.noTrace");
      panel.appendChild(empty);
      return;
    }

    const list = document.createElement("div");
    list.className = "trace-list";
    list.id = "rpTraceList";
    for (const item of matched) {
      const card = document.createElement("div");
      card.className = "trace-item";
      const head = document.createElement("div");
      head.className = "trace-head";
      const idEl = document.createElement("span");
      idEl.className = "trace-id";
      idEl.textContent = item.id;
      const badge = document.createElement("span");
      badge.className = `trace-layer layer-${item.layer}`;
      badge.textContent = `${layerLabel(item.layer)} · #${item.specificity}`;
      head.append(idEl, badge);

      const meta = document.createElement("div");
      meta.className = "trace-meta";
      const fieldPreview = item.fields.slice(0, 6).join(", ") + (item.fields.length > 6 ? ` (+${item.fields.length - 6})` : "");
      meta.textContent = `${item.matchedBy} → ${fieldPreview || "(base)"}`;
      card.append(head, meta);
      list.appendChild(card);
    }
    panel.appendChild(list);
  }

  _renderJsonTab(panel: HTMLElement): void {
    const area = document.createElement("textarea");
    area.id = "rpImportJsonInput";
    area.className = "json-area";
    area.placeholder = t("rulePicker.importPlaceholder");
    area.value = this.jsonDraft ?? this._buildCopyJson(this.currentDiagnosis?.suggestedSelector || "");
    area.addEventListener("input", () => {
      this.jsonDraft = area.value;
    });
    panel.appendChild(area);

    const row = document.createElement("div");
    row.className = "actions-grid";
    row.style.marginTop = "8px";

    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.id = "rpJsonPreviewBtn";
    previewBtn.className = "btn btn-info";
    previewBtn.textContent = t("rulePicker.previewDiff");
    previewBtn.addEventListener("click", () => {
      this.jsonDraft = area.value;
      const val = validateSiteRules(area.value);
      area.classList.toggle("invalid", !val.ok);
      if (!val.ok) {
        this._setStatusMsg(t("rulePicker.importInvalid", { error: val.errors.join("; ") }), true);
        return;
      }
      const parsed = JSON.parse(area.value) as SiteRule | SiteRule[];
      const ruleObj = Array.isArray(parsed) ? parsed[0] : parsed;
      if (ruleObj) this._previewImportedRuleDiff(ruleObj);
    });

    const importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.id = "rpImportJsonBtn";
    importBtn.className = "btn btn-ok";
    importBtn.textContent = t("rulePicker.importJson");
    importBtn.addEventListener("click", () => {
      void this._importSiteRuleJson(area.value);
    });

    row.append(previewBtn, importBtn);
    panel.appendChild(row);

    this._renderDiffBanner(panel);

    const statusMsg = document.createElement("div");
    statusMsg.id = "rpStatusMsg";
    statusMsg.className = "status-msg";
    panel.appendChild(statusMsg);

    const footer = document.createElement("div");
    footer.className = "footer";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.id = "rpCopyJsonBtn";
    copyBtn.className = "btn";
    copyBtn.textContent = t("rulePicker.copyJson");
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(area.value);
        this._setStatusMsg(t("common.copied"));
      } catch {
        this._setStatusMsg(t("common.failed"), true);
      }
    });
    footer.appendChild(copyBtn);
    panel.appendChild(footer);
  }

  _renderPanel(): void {
    const panel = this.overlay.getPanel();
    if (!panel) return;
    const { rule } = this._resolveRuleAndTrace();
    const ruleId = rule?.id || "general";
    panel.textContent = "";

    const header = document.createElement("div");
    header.className = "header";
    const titleWrap = document.createElement("div");
    titleWrap.style.cssText = "display:flex;align-items:center;gap:6px;min-width:0;";
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = t("rulePicker.title");
    const ruleTag = document.createElement("span");
    ruleTag.className = "meta-tag";
    ruleTag.textContent = ruleId;
    titleWrap.append(title, ruleTag);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon-close";
    closeBtn.id = "rpCloseBtn";
    closeBtn.textContent = `${t("rulePicker.exit")} (Esc)`;
    closeBtn.addEventListener("click", () => this.stop());
    header.append(titleWrap, closeBtn);
    panel.appendChild(header);

    const tabBar = document.createElement("div");
    tabBar.className = "tab-bar";
    tabBar.setAttribute("role", "tablist");
    const tabs: Array<{ id: StudioTab; label: string }> = [
      { id: "inspect", label: t("rulePicker.tabInspect") },
      { id: "trace", label: t("rulePicker.tabTrace") },
      { id: "json", label: t("rulePicker.tabJson") },
    ];
    for (const tab of tabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tab-btn${this.activeTab === tab.id ? " active" : ""}`;
      btn.id = `rpTab-${tab.id}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(this.activeTab === tab.id));
      btn.textContent = tab.label;
      btn.addEventListener("click", () => {
        if (this.activeTab === tab.id) return;
        this.activeTab = tab.id;
        this._renderPanel();
      });
      tabBar.appendChild(btn);
    }
    panel.appendChild(tabBar);

    if (this.activeTab === "trace") {
      this._renderTraceTab(panel);
    } else if (this.activeTab === "json") {
      this._renderJsonTab(panel);
    } else {
      this._renderInspectTab(panel);
    }
  }
}
