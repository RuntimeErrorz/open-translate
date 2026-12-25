/**
 * Selection Translation Engine (划词翻译):
 * - 4 trigger modes: "icon-hover" | "icon-click" | "direct" | "off"
 * - Single-word dictionary lookup card (phonetic, parts of speech, definitions & examples)
 * - Web Speech API TTS read-aloud with configurable voice map & autoRead option
 * - Isolated Shadow DOM card with language switcher, copy, retry, and site inclusion/exclusion
 */

import { LANGUAGES, matchUrlPattern } from "../shared/constants.js";
import { t } from "../shared/i18n.js";
import { detectLang } from "../shared/lang.js";

export function isSingleLookupWord(text) {
  return /^[a-zA-Z][a-zA-Z'-]{0,36}$/.test(String(text || "").trim());
}

export class SelectionTranslator {
  constructor(rpcCall, getConfig) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.host = null;
    this.shadow = null;
    this.iconBtn = null;
    this.card = null;
    this.currentText = "";
    this.currentAnchor = { x: 0, y: 0 };
    this.selTimer = null;
    this.hoverOpenTimer = null;
    this.lastDictData = null;
    this.reqGen = 0;
  }

  mount() {
    if (this.host) return;
    if (window.innerWidth < 120 || window.innerHeight < 80) return;
    this.host = document.createElement("div");
    this.host.id = "bf-selection-shadow-host";
    this.host.setAttribute("translate", "no");
    this.host.style.cssText = "all: initial; position: fixed; z-index: 2147483647; pointer-events: none;";
    this.shadow = this.host.attachShadow({ mode: "open" });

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
          .sel-card { background: #1e293b; color: #f8fafc; border-color: #334155; }
          .card-head { background: #0f172a; border-color: #334155; }
          .out-text { color: #f8fafc; }
          .dict-parts { border-color: #334155; color: #cbd5e1; }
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

    this.iconBtn = this.shadow.getElementById("selIcon");
    this.card = this.shadow.getElementById("selCard");
    this.srcEl = this.shadow.getElementById("selSrc");
    this.phoneticEl = this.shadow.getElementById("selPhonetic");
    this.outEl = this.shadow.getElementById("selOut");
    this.dictEl = this.shadow.getElementById("selDict");
    this.metaEl = this.shadow.getElementById("selMeta");
    this.langSel = this.shadow.getElementById("selLang");

    this.iconBtn.addEventListener("mousedown", (e) => e.stopPropagation());
    this.iconBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      clearTimeout(this.hoverOpenTimer);
      this.iconBtn.style.display = "none";
      this.openCard(this.currentText, this.currentAnchor.x, this.currentAnchor.y);
    });
    this.iconBtn.addEventListener("mouseenter", () => {
      const cfg = this.getConfig();
      const mode = cfg?.selectionTriggerMode || cfg?.selectionMode || "icon-click";
      if (mode !== "icon-hover") return;
      clearTimeout(this.hoverOpenTimer);
      this.hoverOpenTimer = setTimeout(() => {
        this.iconBtn.style.display = "none";
        this.openCard(this.currentText, this.currentAnchor.x, this.currentAnchor.y);
      }, 160);
    });
    this.iconBtn.addEventListener("mouseleave", () => clearTimeout(this.hoverOpenTimer));

    this.card.addEventListener("mousedown", (e) => e.stopPropagation());
    this.shadow.getElementById("selClose").addEventListener("click", () => this.hideAll());
    this.shadow.getElementById("selRetry").addEventListener("click", () => this._runTranslate(true));
    this.shadow.getElementById("selRead").addEventListener("click", () => this.speakCurrentText());
    this.shadow.getElementById("selCopy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(this.outEl.textContent || "");
        this.metaEl.textContent = t("common.copied");
      } catch {
        this.metaEl.textContent = t("common.failed");
      }
    });
    this.langSel.addEventListener("change", () => this._runTranslate(false));

    document.documentElement.appendChild(this.host);
    this._bindEvents();
  }

  _resolveMode(cfg) {
    if (cfg?.selectionTriggerMode) return cfg.selectionTriggerMode;
    if (cfg?.selectionMode === "icon") return "icon-click";
    if (cfg?.selectionMode) return cfg.selectionMode;
    return cfg?.enableSelectionPopup ? "direct" : "icon-click";
  }

  _bindEvents() {
    document.addEventListener("mouseup", (ev) => {
      if (ev.composedPath?.().some((n) => n === this.host)) return;
      const cfg = this.getConfig();
      const mode = this._resolveMode(cfg);
      if (mode === "off") return;
      if (matchUrlPattern(location.href, cfg?.selectionBlockUrls)) return;
      if (Array.isArray(cfg?.selectionSitePatterns) && cfg.selectionSitePatterns.length > 0) {
        if (!matchUrlPattern(location.href, cfg.selectionSitePatterns)) return;
      }

      clearTimeout(this.selTimer);
      this.selTimer = setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().trim() || "";
        if (!text || text.length < 1 || text.length > 2000) {
          this.iconBtn.style.display = "none";
          return;
        }
        this.currentText = text;
        let anchorX = ev.clientX;
        let anchorY = ev.clientY;
        try {
          if (sel && sel.rangeCount > 0) {
            const rect = sel.getRangeAt(0).getBoundingClientRect();
            if (rect && (rect.width > 0 || rect.height > 0)) {
              anchorX = rect.left;
              anchorY = rect.bottom;
            }
          }
        } catch {}
        this.currentAnchor = { x: anchorX, y: anchorY };

        if (mode === "direct") {
          this.openCard(text, anchorX, anchorY);
        } else {
          this.card.style.display = "none";
          this.iconBtn.style.left = `${Math.max(8, Math.min(window.innerWidth - 36, ev.clientX + 6))}px`;
          this.iconBtn.style.top = `${Math.max(8, Math.min(window.innerHeight - 36, ev.clientY + 10))}px`;
          this.iconBtn.style.display = "flex";
        }
      }, 120);
    });

    document.addEventListener("mousedown", (ev) => {
      if (ev.composedPath?.().some((n) => n === this.host)) return;
      this.hideAll();
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") this.hideAll();
    });
  }

  speakCurrentText() {
    if (!this.currentText || typeof speechSynthesis === "undefined") return;
    try {
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(this.currentText);
      const cfg = this.getConfig();
      const preferredMap = cfg?.selectionVoices || {};
      const detected = isSingleLookupWord(this.currentText) ? "en" : detectLang(this.currentText);
      const langGuess = detected !== "auto" ? detected : (cfg?.sourceLanguage && cfg.sourceLanguage !== "auto" ? cfg.sourceLanguage : "en");
      utter.lang = langGuess;
      const desiredVoiceName = preferredMap[langGuess];
      if (desiredVoiceName) {
        const match = speechSynthesis.getVoices().find((v) => v.name === desiredVoiceName);
        if (match) utter.voice = match;
      }
      speechSynthesis.speak(utter);
    } catch {}
  }

  async openCard(text, x, y) {
    if (!this.card || !text) return;
    const cfg = this.getConfig();
    this.currentText = text;
    this.langSel.value = cfg?.targetLanguage || "zh-CN";
    this.srcEl.textContent = text;
    this.phoneticEl.style.display = "none";
    this.dictEl.style.display = "none";
    this.card.style.left = `${Math.max(12, Math.min(window.innerWidth - 376, x))}px`;
    this.card.style.top = `${Math.max(12, Math.min(window.innerHeight - 280, y + 14))}px`;
    this.card.style.display = "block";
    if (cfg?.selectionAutoRead) this.speakCurrentText();
    await this._runTranslate(false);
  }

  async _runTranslate(skipCache) {
    const myGen = ++this.reqGen;
    const cfg = this.getConfig();
    this.outEl.textContent = t("selection.translating");
    this.metaEl.textContent = "";
    this.phoneticEl.style.display = "none";
    this.dictEl.style.display = "none";

    try {
      if (cfg?.selectionDictionary !== false && isSingleLookupWord(this.currentText)) {
        const dict = await this.rpcCall("lookupDictionary", {
          word: this.currentText,
          to: this.langSel.value,
        });
        if (myGen !== this.reqGen) return;
        this.outEl.textContent = dict?.translation || this.currentText;
        if (dict?.phonetic) {
          this.phoneticEl.textContent = dict.phonetic;
          this.phoneticEl.style.display = "block";
        }
        if (Array.isArray(dict?.parts) && dict.parts.length > 0) {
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
              const p = document.createElement("div");
              p.className = "dict-def";
              p.textContent = `• ${def.definition}`;
              wrap.appendChild(p);
              if (def.example) {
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
        this.metaEl.textContent = t("selection.definition");
        return;
      }

      const res = await this.rpcCall("translateBatch", {
        texts: [this.currentText],
        scene: "selection",
        to: this.langSel.value,
        pageUrl: location.href,
        skipCache,
      });
      if (myGen !== this.reqGen) return;
      this.outEl.textContent = res?.translations?.[0] || this.currentText;
      this.metaEl.textContent = res?.providerId || "";
    } catch (err) {
      if (myGen !== this.reqGen) return;
      this.outEl.textContent = `${t("selection.failed")}：${err.message}`;
    }
  }

  hideAll() {
    this.reqGen += 1;
    clearTimeout(this.hoverOpenTimer);
    if (this.iconBtn) this.iconBtn.style.display = "none";
    if (this.card) this.card.style.display = "none";
  }
}
