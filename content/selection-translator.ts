/**
 * Selection Translation Engine (划词翻译):
 * - 4 trigger modes: "icon-hover" | "icon-click" | "direct" | "off"
 * - Single-word dictionary lookup card (phonetic, parts of speech, definitions & examples)
 * - Web Speech API TTS read-aloud with configurable voice map & autoRead option
 * - Isolated Shadow DOM card with language switcher, copy, retry, and site inclusion/exclusion
 */

import { LANGUAGES, matchUrlPattern } from "../shared/constants.ts";
import { t } from "../shared/i18n.ts";
import { detectLang } from "../shared/lang.ts";
import type { OpenTranslateConfig, TranslateBatchResult } from "../shared/types.ts";
import { createShadowHost, isExtensionEnabledOnPage, positionFloatingBox } from "./ui-utils.ts";

interface DictDefinition {
  definition?: string;
  example?: string;
}

interface DictPart {
  partOfSpeech?: string;
  definitions?: DictDefinition[];
}

interface DictLookupResult {
  translation?: string;
  phonetic?: string;
  parts?: DictPart[];
}

export type SelectionRpcFn = <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
export type ConfigGetter = () => Partial<OpenTranslateConfig> | null | undefined;

export function isSingleLookupWord(text: unknown): boolean {
  return /^[a-zA-Z][a-zA-Z'-]{0,36}$/.test(String(text || "").trim());
}

export class SelectionTranslator {
  rpcCall: SelectionRpcFn;
  getConfig: ConfigGetter;
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  iconBtn: HTMLButtonElement | null;
  card: HTMLElement | null;
  srcEl: HTMLElement | null;
  phoneticEl: HTMLElement | null;
  outEl: HTMLElement | null;
  dictEl: HTMLElement | null;
  metaEl: HTMLElement | null;
  langSel: HTMLSelectElement | null;
  currentText: string;
  currentAnchor: { left: number; right: number; top: number; bottom: number };
  selTimer: ReturnType<typeof setTimeout> | undefined;
  hoverOpenTimer: ReturnType<typeof setTimeout> | undefined;
  ttsTimer: ReturnType<typeof setTimeout> | undefined;
  eventsBound: boolean;
  _abortController: AbortController | null;
  _speaking: boolean;
  _activeUtterance: SpeechSynthesisUtterance | null;
  reqGen: number;

  constructor(rpcCall: SelectionRpcFn, getConfig: ConfigGetter) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.host = null;
    this.shadow = null;
    this.iconBtn = null;
    this.card = null;
    this.srcEl = null;
    this.phoneticEl = null;
    this.outEl = null;
    this.dictEl = null;
    this.metaEl = null;
    this.langSel = null;
    this.currentText = "";
    this.currentAnchor = { left: 0, right: 0, top: 0, bottom: 0 };
    this.selTimer = undefined;
    this.hoverOpenTimer = undefined;
    this.ttsTimer = undefined;
    this.eventsBound = false;
    this._abortController = null;
    this._speaking = false;
    this._activeUtterance = null;
    this.reqGen = 0;
  }

  mount(signal: AbortSignal | null = null): void {
    this._bindEvents(signal);
    if (window.innerWidth >= 120 && window.innerHeight >= 80) {
      this._ensureDomMounted();
    }
  }

  _ensureDomMounted(): boolean {
    if (this.host) return true;
    if (window.innerWidth < 120 || window.innerHeight < 80) return false;
    const { host, shadow } = createShadowHost({ id: "bf-selection-shadow-host" });
    this.host = host;
    this.shadow = shadow;

    const langOptions = LANGUAGES.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");

    this.shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
        .sel-icon {
          position: fixed;
          display: none;
          width: 26px;
          height: 26px;
          border-radius: 7px;
          border: 1px solid rgba(79, 70, 229, 0.28);
          background: #ffffff;
          color: #4f46e5;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          pointer-events: auto;
          box-shadow: 0 3px 10px rgba(15, 23, 42, 0.16);
          align-items: center;
          justify-content: center;
          padding: 0;
        }
        .sel-icon:hover { background: #eef2ff; transform: scale(1.06); }
        .sel-card {
          position: fixed;
          display: none;
          width: 360px;
          max-width: calc(100vw - 24px);
          background: #ffffff;
          color: #0f172a;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          box-shadow: 0 12px 36px rgba(15, 23, 42, 0.18);
          pointer-events: auto;
          overflow: hidden;
        }
        .card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          gap: 8px;
        }
        .card-title { font-size: 12.5px; font-weight: 600; color: #2558d4; }
        select {
          border: 1px solid #d5d4cd;
          border-radius: 6px;
          padding: 2px 6px;
          font-size: 12px;
          background: #fff;
          color: #18181b;
        }
        .head-btns { display: flex; align-items: center; gap: 2px; }
        .icon-btn {
          border: none;
          background: transparent;
          cursor: pointer;
          color: #606069;
          width: 24px;
          height: 24px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0;
          border-radius: 6px;
          transition: background-color 140ms ease, color 140ms ease;
        }
        .icon-btn:hover { background: #eaeae4; color: #18181b; }
        .card-body { padding: 11px 13px; max-height: 290px; overflow-y: auto; }
        .src-preview {
          font-size: 12px;
          color: #64748b;
          margin-bottom: 6px;
          line-height: 1.45;
          max-height: 60px;
          overflow: hidden;
          border-left: 2px solid #cbd5e1;
          padding-left: 8px;
        }
        .phonetic {
          font-size: 12px;
          color: #6366f1;
          margin-bottom: 6px;
          font-family: ui-monospace, SFMono-Regular, monospace;
        }
        .out-text {
          font-size: 14px;
          color: #0f172a;
          line-height: 1.6;
          white-space: pre-wrap;
          word-break: break-word;
          font-weight: 500;
        }
        .dict-parts {
          margin-top: 8px;
          padding-top: 8px;
          border-top: 1px dashed #e2e8f0;
          font-size: 12px;
          color: #334155;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .dict-pos {
          display: inline-block;
          font-size: 11px;
          font-weight: 700;
          color: #4f46e5;
          background: #eef2ff;
          border-radius: 4px;
          padding: 1px 5px;
          margin-right: 4px;
        }
        .dict-def { margin: 2px 0; line-height: 1.45; }
        .dict-ex { color: #64748b; font-style: italic; font-size: 11.5px; margin-left: 8px; }
        .card-foot {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 6px 12px 9px;
          font-size: 11px;
          color: #94a3b8;
        }
        .icon-btn svg {
          width: 14px;
          height: 14px;
          stroke: currentColor;
          fill: none;
          stroke-width: 1.9;
          stroke-linecap: round;
          stroke-linejoin: round;
          display: block;
        }
        @media (prefers-color-scheme: dark) {
          .sel-icon { background: #1e293b; color: #93c5fd; border-color: rgba(147, 197, 253, 0.35); }
          .sel-icon:hover { background: #334155; }
          .sel-card { background: #1e293b; color: #f8fafc; border-color: #334155; }
          .card-head { background: #0f172a; border-color: #334155; }
          .card-title { color: #93c5fd; }
          .icon-btn { color: #94a3b8; }
          .icon-btn:hover { background: #334155; color: #f8fafc; }
          .src-preview { color: #94a3b8; border-left-color: #475569; }
          .out-text { color: #f8fafc; }
          .dict-parts { border-color: #334155; color: #cbd5e1; }
          .dict-pos { background: rgba(99, 102, 241, 0.25); color: #c7d2fe; }
          .dict-ex { color: #94a3b8; }
          select { background: #1e293b; color: #e2e8f0; border-color: #475569; }
        }
      </style>
      <button class="sel-icon" id="selIcon" title="翻译选中内容">译</button>
      <div class="sel-card" id="selCard">
        <div class="card-head">
          <span class="card-title">划词翻译</span>
          <select id="selLang">${langOptions}</select>
          <div class="head-btns">
            <button class="icon-btn" id="selRead" title="朗读原文" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg></button>
            <button class="icon-btn" id="selRetry" title="重新翻译" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></button>
            <button class="icon-btn" id="selCopy" title="复制译文" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>
            <button class="icon-btn" id="selClose" title="关闭" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
          </div>
        </div>
        <div class="card-body">
          <div class="src-preview" id="selSrc"></div>
          <div class="phonetic" id="selPhonetic" style="display:none"></div>
          <div class="out-text" id="selOut"></div>
          <div class="dict-parts" id="selDict" style="display:none"></div>
        </div>
        <div class="card-foot">
          <span id="selMeta"></span>
        </div>
      </div>
    `;

    const iconBtn = this.shadow.getElementById("selIcon") as HTMLButtonElement;
    const card = this.shadow.getElementById("selCard") as HTMLElement;
    const srcEl = this.shadow.getElementById("selSrc") as HTMLElement;
    const phoneticEl = this.shadow.getElementById("selPhonetic") as HTMLElement;
    const outEl = this.shadow.getElementById("selOut") as HTMLElement;
    const dictEl = this.shadow.getElementById("selDict") as HTMLElement;
    const metaEl = this.shadow.getElementById("selMeta") as HTMLElement;
    const langSel = this.shadow.getElementById("selLang") as HTMLSelectElement;

    this.iconBtn = iconBtn;
    this.card = card;
    this.srcEl = srcEl;
    this.phoneticEl = phoneticEl;
    this.outEl = outEl;
    this.dictEl = dictEl;
    this.metaEl = metaEl;
    this.langSel = langSel;

    iconBtn.addEventListener("mousedown", (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    });
    iconBtn.addEventListener("click", (e: MouseEvent) => {
      e.stopPropagation();
      clearTimeout(this.hoverOpenTimer);
      iconBtn.style.display = "none";
      this.openCard(this.currentText, this.currentAnchor);
    });
    iconBtn.addEventListener("mouseenter", () => {
      const cfg = this.getConfig();
      const mode = this._resolveMode(cfg);
      if (mode !== "icon-hover") return;
      clearTimeout(this.hoverOpenTimer);
      this.hoverOpenTimer = setTimeout(() => {
        iconBtn.style.display = "none";
        this.openCard(this.currentText, this.currentAnchor);
      }, 160);
    });
    iconBtn.addEventListener("mouseleave", () => clearTimeout(this.hoverOpenTimer));

    card.addEventListener("mousedown", (e: MouseEvent) => e.stopPropagation());
    this.shadow.getElementById("selClose")?.addEventListener("click", () => this.hideAll());
    this.shadow.getElementById("selRetry")?.addEventListener("click", () => this._runTranslate(true));
    this.shadow.getElementById("selRead")?.addEventListener("click", () => this.speakCurrentText());
    this.shadow.getElementById("selCopy")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(outEl.textContent || "");
        metaEl.textContent = t("common.copied");
      } catch {
        metaEl.textContent = t("common.failed");
      }
    });
    langSel.addEventListener("change", () => this._runTranslate(false));

    document.documentElement.appendChild(this.host);
    return true;
  }

  _resolveMode(cfg: Partial<OpenTranslateConfig> | null | undefined): string {
    if (typeof cfg?.selectionTriggerMode === "string" && cfg.selectionTriggerMode) return cfg.selectionTriggerMode;
    if (cfg?.selectionMode === "icon") return "icon-click";
    if (typeof cfg?.selectionMode === "string" && cfg.selectionMode) return cfg.selectionMode;
    return cfg?.enableSelectionPopup ? "direct" : "icon-click";
  }

  _bindEvents(signal: AbortSignal | null = null): void {
    if (this.eventsBound) return;
    this.eventsBound = true;
    this._abortController = new AbortController();
    if (signal) {
      if (signal.aborted) {
        this._abortController.abort();
        this.eventsBound = false;
        return;
      }
      signal.addEventListener("abort", () => this._abortController?.abort(), { once: true });
    }
    const listenerOpts: AddEventListenerOptions = { signal: this._abortController.signal };

    document.addEventListener("mouseup", (ev: MouseEvent) => {
      if (this.host && ev.composedPath?.().some((n) => n === this.host)) return;
      const cfg = this.getConfig?.();
      if (!isExtensionEnabledOnPage(cfg)) return;
      const mode = this._resolveMode(cfg);
      if (mode === "off") return;
      const blockUrls = Array.isArray(cfg?.selectionBlockUrls) ? (cfg.selectionBlockUrls as string[]) : undefined;
      if (matchUrlPattern(location.href, blockUrls)) return;
      const sitePatterns = Array.isArray(cfg?.selectionSitePatterns) ? (cfg.selectionSitePatterns as string[]) : undefined;
      if (sitePatterns && sitePatterns.length > 0) {
        if (!matchUrlPattern(location.href, sitePatterns)) return;
      }

      clearTimeout(this.selTimer);
      this.selTimer = setTimeout(() => {
        if (!isExtensionEnabledOnPage(this.getConfig?.())) return;
        const composedTarget = ev.composedPath?.()?.[0] as Node | undefined;
        const targetRoot = composedTarget?.getRootNode?.() as (Document | ShadowRoot) | undefined;
        const rootSelection =
          targetRoot && typeof (targetRoot as unknown as { getSelection?: () => Selection | null }).getSelection === "function"
            ? (targetRoot as unknown as { getSelection: () => Selection | null }).getSelection()
            : null;
        const sel = (rootSelection && rootSelection.toString().trim() ? rootSelection : null) || window.getSelection();
        const text = sel?.toString().trim() || "";
        if (!text || text.length < 1 || text.length > 2000) {
          if (this.iconBtn) this.iconBtn.style.display = "none";
          return;
        }
        if (!this._ensureDomMounted()) return;
        this.currentText = text;
        let anchor = { left: ev.clientX, right: ev.clientX, top: ev.clientY, bottom: ev.clientY };
        try {
          if (sel && sel.rangeCount > 0) {
            const rect = sel.getRangeAt(0).getBoundingClientRect();
            if (rect && (rect.width > 0 || rect.height > 0)) {
              anchor = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
            }
          }
        } catch {}
        this.currentAnchor = anchor;

        if (mode === "direct") {
          this.openCard(text, anchor);
        } else if (this.card && this.iconBtn) {
          this.card.style.display = "none";
          this.iconBtn.style.left = `${Math.max(8, Math.min(window.innerWidth - 36, ev.clientX + 6))}px`;
          this.iconBtn.style.top = `${Math.max(8, Math.min(window.innerHeight - 36, ev.clientY + 10))}px`;
          this.iconBtn.style.display = "flex";
        }
      }, 120);
    }, listenerOpts);

    document.addEventListener("mousedown", (ev: MouseEvent) => {
      if (this.host && ev.composedPath?.().some((n) => n === this.host)) return;
      this.hideAll();
    }, listenerOpts);

    document.addEventListener("keydown", (ev: KeyboardEvent) => {
      if (ev.key === "Escape") this.hideAll();
    }, listenerOpts);
  }

  speakCurrentText({ autoTriggered = false }: { autoTriggered?: boolean } = {}): void {
    if (!this.currentText || typeof speechSynthesis === "undefined") return;
    if (autoTriggered && this.currentText.length > 400) return;
    try {
      clearTimeout(this.ttsTimer);
      speechSynthesis.cancel();
      try { speechSynthesis.resume(); } catch {}
      const utter = new SpeechSynthesisUtterance(this.currentText.slice(0, 1200));
      const cfg = this.getConfig();
      const preferredMap = (cfg?.selectionVoices as Record<string, string> | undefined) || {};
      const detected = isSingleLookupWord(this.currentText) ? "en" : detectLang(this.currentText);
      const langGuess = detected !== "auto" ? detected : (cfg?.sourceLanguage && cfg.sourceLanguage !== "auto" ? cfg.sourceLanguage : "en");
      utter.lang = langGuess;
      const desiredVoiceName = preferredMap[langGuess];
      if (desiredVoiceName) {
        const match = speechSynthesis.getVoices().find((v) => v.name === desiredVoiceName);
        if (match) utter.voice = match;
      }
      utter.onend = () => {
        this._speaking = false;
        if (this._activeUtterance === utter) this._activeUtterance = null;
      };
      utter.onerror = () => {
        this._speaking = false;
        if (this._activeUtterance === utter) this._activeUtterance = null;
      };
      this._activeUtterance = utter;
      this._speaking = true;
      // Small delay prevents Chromium's cancel()->speak() silent drop race
      this.ttsTimer = setTimeout(() => {
        try {
          speechSynthesis.speak(utter);
        } catch {
          this._speaking = false;
          if (this._activeUtterance === utter) this._activeUtterance = null;
        }
      }, 30);
    } catch {
      this._speaking = false;
      this._activeUtterance = null;
    }
  }

  _clampCardPosition(anchor = this.currentAnchor): void {
    if (!this.card || this.card.style.display === "none") return;
    positionFloatingBox(
      this.card,
      anchor,
      { margin: 12, gap: 14, prefer: "below", align: "left", fallbackWidth: 360, fallbackHeight: 240 },
    );
  }

  async openCard(
    text: string,
    anchorOrX: number | { left: number; right: number; top: number; bottom: number },
    y?: number,
  ): Promise<void> {
    if (!text) return;
    const cfg = this.getConfig?.();
    if (!isExtensionEnabledOnPage(cfg)) return;
    if (!this._ensureDomMounted() || !this.card) return;
    const anchor =
      typeof anchorOrX === "number"
        ? { left: anchorOrX, right: anchorOrX, top: y ?? 0, bottom: y ?? 0 }
        : anchorOrX;
    this.currentText = text;
    this.currentAnchor = anchor;
    if (this.langSel) {
      this.langSel.value = cfg?.targetLanguage || "zh-CN";
      if (!this.langSel.value) this.langSel.value = "zh-CN";
    }
    if (this.srcEl) this.srcEl.textContent = text;
    if (this.phoneticEl) this.phoneticEl.style.display = "none";
    if (this.dictEl) this.dictEl.style.display = "none";
    this.card.style.display = "block";
    this._clampCardPosition(anchor);
    if (cfg?.selectionAutoRead) this.speakCurrentText({ autoTriggered: true });
    await this._runTranslate(false);
  }

  async _runTranslate(skipCache: boolean): Promise<void> {
    const myGen = ++this.reqGen;
    const cfg = this.getConfig?.();
    const targetLang = this.langSel?.value || "zh-CN";
    if (this.outEl) this.outEl.textContent = t("selection.translating");
    if (this.metaEl) this.metaEl.textContent = "";
    if (this.phoneticEl) this.phoneticEl.style.display = "none";
    if (this.dictEl) this.dictEl.style.display = "none";

    try {
      if (cfg?.selectionDictionary !== false && isSingleLookupWord(this.currentText)) {
        const dict = await this.rpcCall<DictLookupResult>("lookupDictionary", {
          word: this.currentText,
          to: targetLang,
          skipCache,
        });
        if (myGen !== this.reqGen) return;
        const hasDictData = Boolean(
          (dict?.translation && dict.translation !== this.currentText) ||
            dict?.phonetic ||
            (Array.isArray(dict?.parts) && dict.parts.length > 0),
        );
        if (hasDictData) {
          if (this.outEl) this.outEl.textContent = dict?.translation || this.currentText;
          if (dict?.phonetic && this.phoneticEl) {
            this.phoneticEl.textContent = dict.phonetic;
            this.phoneticEl.style.display = "block";
          }
          if (Array.isArray(dict?.parts) && dict.parts.length > 0 && this.dictEl) {
            this.dictEl.textContent = "";
            for (const part of dict.parts) {
              const wrap = document.createElement("div");
              if (part.partOfSpeech) {
                const badge = document.createElement("span");
                badge.className = "dict-pos";
                badge.textContent = part.partOfSpeech;
                wrap.appendChild(badge);
              }
              for (const def of part.definitions || []) {
                if (def?.definition) {
                  const p = document.createElement("div");
                  p.className = "dict-def";
                  p.textContent = `• ${def.definition}`;
                  wrap.appendChild(p);
                }
                if (def?.example) {
                  const ex = document.createElement("div");
                  ex.className = "dict-ex";
                  ex.textContent = `"${def.example}"`;
                  wrap.appendChild(ex);
                }
              }
              this.dictEl.appendChild(wrap);
            }
            this.dictEl.style.display = "block";
          }
          if (this.metaEl) this.metaEl.textContent = t("selection.definition");
          this._clampCardPosition();
          return;
        }
      }

      const res = await this.rpcCall<TranslateBatchResult>("translateBatch", {
        texts: [this.currentText],
        scene: "selection",
        to: targetLang,
        pageUrl: location.href,
        skipCache,
      });
      if (myGen !== this.reqGen) return;
      if (this.outEl) this.outEl.textContent = res?.translations?.[0] || this.currentText;
      if (this.metaEl) this.metaEl.textContent = res?.providerId || "";
      this._clampCardPosition();
    } catch (err) {
      if (myGen !== this.reqGen) return;
      if (this.outEl) this.outEl.textContent = `${t("selection.failed")}：${err instanceof Error ? err.message : String(err)}`;
      this._clampCardPosition();
    }
  }

  hideAll(): void {
    this.reqGen += 1;
    clearTimeout(this.selTimer);
    clearTimeout(this.hoverOpenTimer);
    clearTimeout(this.ttsTimer);
    if (this._speaking) {
      this._speaking = false;
      this._activeUtterance = null;
      try {
        if (typeof speechSynthesis !== "undefined" && (speechSynthesis.speaking || speechSynthesis.pending)) {
          speechSynthesis.cancel();
        }
      } catch {}
    }
    if (this.iconBtn) this.iconBtn.style.display = "none";
    if (this.card) this.card.style.display = "none";
  }

  destroy(): void {
    this.hideAll();
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
    }
    this.shadow = null;
    this.iconBtn = null;
    this.card = null;
    this.srcEl = null;
    this.phoneticEl = null;
    this.outEl = null;
    this.dictEl = null;
    this.metaEl = null;
    this.langSel = null;
    this.eventsBound = false;
  }
}
