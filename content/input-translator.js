/**
 * Input Box Translation Engine (输入框翻译):
 * - Independent target language (`inputTargetLanguage`, default "en") + floating quick target bar
 * - Auto En <-> Zh reverse detection (`enableEnToZhInputTargetLang`)
 * - Leading prefix `//你好` (`inputStartingKey`) + Enter OR `/ja 你好` alias command
 * - Trailing triple-space within 350ms (`enableTripleSpaceInput`) OR shortcut (`Alt+U`)
 * - Long-text confirmation banner (> `inputConfirmLength`, default 200 chars), busy lock & Esc cancel
 * - React/ContentEditable compatible insertion via execCommand("insertText") with native fallback
 */

import { INPUT_LANGUAGE_ALIASES, LANGUAGES, matchUrlPattern } from "../shared/constants.js";
import { t } from "../shared/i18n.js";
import { isAlreadyTargetLanguage } from "./dom-walker.js";

/**
 * Parse prefix commands:
 * 1) `// 你好` or `//你好` (`inputStartingKey`, default "//") -> uses configured inputTargetLanguage
 * 2) `/ja 你好` or `/法语 Hello` (`inputStartingTriggerKey`, default "/") -> resolves INPUT_LANGUAGE_ALIASES
 */
export function parseInputCommand(rawText, config) {
  const trimmed = String(rawText || "").trim();
  const startingKey = config?.inputStartingKey || "//";
  const aliasTrigger = config?.inputStartingTriggerKey || "/";

  if (startingKey && trimmed.startsWith(startingKey)) {
    const body = trimmed.slice(startingKey.length).trim();
    if (body) {
      return resolveTargetAndBody(body, config, null);
    }
  }

  if (aliasTrigger && trimmed.startsWith(aliasTrigger)) {
    const rest = trimmed.slice(aliasTrigger.length);
    const spaceIdx = rest.search(/\s+/);
    if (spaceIdx > 0) {
      const token = rest.slice(0, spaceIdx).trim().toLowerCase();
      const body = rest.slice(spaceIdx).trim();
      if (body) {
        for (const [langCode, aliases] of Object.entries(INPUT_LANGUAGE_ALIASES)) {
          if (langCode.toLowerCase() === token || aliases.some((a) => a.toLowerCase() === token)) {
            return { targetLang: langCode, cleanText: body };
          }
        }
      }
    }
  }

  return resolveTargetAndBody(trimmed, config, null);
}

function resolveTargetAndBody(cleanText, config, forcedLang) {
  let targetLang = forcedLang || config?.inputTargetLanguage || "en";
  if (
    !forcedLang &&
    config?.enableEnToZhInputTargetLang !== false &&
    targetLang === "en" &&
    isAlreadyTargetLanguage(cleanText, "en")
  ) {
    targetLang = "zh-CN";
  }
  return { targetLang, cleanText };
}

export class InputBoxTranslator {
  constructor(rpcCall, getConfig, onError) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.onError = onError || (() => {});
    this.spaceTimestamps = [];
    this.lastNonSpaceAt = 0;
    this.busy = false;
    this.activeReqId = 0;
    this.barHost = null;
    this.barShadow = null;
    this.activeTargetEl = null;
    this.pendingConfirmResolve = null;
    this._restoreBusyVisual = null;
  }

  isEnabled(cfg = this.getConfig()) {
    return Boolean(
      cfg &&
      cfg.enabled !== false &&
      cfg.enableInputTranslation !== false &&
      !matchUrlPattern(location.href, cfg.inputBlockUrls)
    );
  }

  _getDeepActiveElement() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  syncConfig() {
    const cfg = this.getConfig();
    const activeEl = this._getDeepActiveElement();
    if (!this.isEnabled(cfg) || cfg?.inputShowTargetBar === false) {
      if (this.barHost) this.barHost.style.display = "none";
      this._resolveConfirm(false);
    } else if (this.activeTargetEl?.isConnected && activeEl && this._isEditable(activeEl)) {
      this._positionBar(activeEl);
    }
  }

  bind(signal = null) {
    this._mountTargetBar();
    const listenerOpts = signal ? { signal } : undefined;

    document.addEventListener("focusin", (ev) => {
      if (!this.isEnabled()) {
        if (this.barHost) this.barHost.style.display = "none";
        return;
      }
      const pathTarget = ev.composedPath?.()?.[0];
      if (pathTarget && (pathTarget === this.barHost || this.barHost?.contains?.(pathTarget) || this.barShadow?.contains?.(pathTarget))) {
        return;
      }
      const rawEl = pathTarget instanceof Element ? pathTarget : ev.target;
      const el = this._normalizeEditable(rawEl);
      if (el) {
        this._mountTargetBar();
        this.spaceTimestamps = [];
        this._positionBar(el);
      }
    }, listenerOpts);

    document.addEventListener("focusout", () => {
      setTimeout(() => {
        const ae = this._getDeepActiveElement();
        if (
          document.activeElement === this.barHost ||
          this.barHost?.contains?.(ae) ||
          this.barShadow?.contains?.(ae)
        ) {
          return;
        }
        if (!ae || !this._isEditable(ae)) {
          if (this.pendingConfirmResolve) this._resolveConfirm(false);
          if (this.barHost) {
            this.barHost.style.display = "none";
          }
        }
      }, 150);
    }, listenerOpts);

    document.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      const cfg = this.getConfig();
      if (!this.isEnabled(cfg)) return;

      if (ev.key === "Escape" && (this.busy || this.pendingConfirmResolve)) {
        this.activeReqId += 1;
        this.busy = false;
        this._restoreBusyVisual?.();
        this._resolveConfirm(false);
        return;
      }

      const pathEl = ev.composedPath?.()?.[0];
      const el =
        this._normalizeEditable(pathEl instanceof Element ? pathEl : null) ||
        this._normalizeEditable(this._getDeepActiveElement());
      if (!el) return;
      const inputMode = cfg?.inputMode || "both";

      // Prefix `// content` OR `/alias content` + Enter trigger
      if (
        (inputMode === "prefix" || inputMode === "both") &&
        ev.key === "Enter" &&
        !ev.shiftKey &&
        !ev.ctrlKey &&
        !ev.metaKey &&
        !ev.altKey
      ) {
        const raw = this._readValue(el).trim();
        const startKey = cfg?.inputStartingKey || "//";
        const aliasTrigger = cfg?.inputStartingTriggerKey || "/";
        const inCodeEditor = Boolean(el.closest?.(".cm-content, .monaco-editor, pre, code"));
        const isStartPrefix = !inCodeEditor && Boolean(startKey && raw.startsWith(startKey) && raw.length > startKey.length);
        let isAliasPrefix = false;
        if (!isStartPrefix && aliasTrigger && raw.startsWith(aliasTrigger)) {
          const rest = raw.slice(aliasTrigger.length);
          const sp = rest.search(/\s+/);
          if (sp > 0 && rest.slice(sp).trim()) {
            const tok = rest.slice(0, sp).trim().toLowerCase();
            isAliasPrefix = Object.entries(INPUT_LANGUAGE_ALIASES).some(
              ([code, aliases]) => code.toLowerCase() === tok || aliases.some((a) => a.toLowerCase() === tok),
            );
          }
        }
        if (isStartPrefix || isAliasPrefix) {
          ev.preventDefault();
          ev.stopPropagation();
          this.translateActiveInput(el);
          return;
        }
      }

      // Trailing triple-space trigger
      if (!cfg?.enableTripleSpaceInput || (inputMode !== "trailing" && inputMode !== "both")) return;
      if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (ev.key !== " ") {
        this.spaceTimestamps = [];
        this.lastNonSpaceAt = Date.now();
        return;
      }

      const times = Math.max(2, Number(cfg.inputTrailingTriggerTimes) || 3);
      const now = Date.now();
      this.spaceTimestamps = this.spaceTimestamps.filter((ts) => now - ts < 380);
      this.spaceTimestamps.push(now);
      if (this.spaceTimestamps.length >= times) {
        this.spaceTimestamps = [];
        ev.preventDefault();
        this.translateActiveInput(el);
      }
    }, listenerOpts);
  }

  destroy() {
    this.activeReqId += 1;
    this.busy = false;
    this._restoreBusyVisual?.();
    this._resolveConfirm(false);
    if (this.barHost) {
      this.barHost.remove();
      this.barHost = null;
    }
    this.barShadow = null;
    this.activeTargetEl = null;
  }

  _mountTargetBar() {
    if (this.barHost) return;
    if (window.innerWidth < 140 || window.innerHeight < 60) return;
    this.barHost = document.createElement("div");
    this.barHost.id = "bf-input-bar-host";
    this.barHost.setAttribute("translate", "no");
    this.barHost.style.cssText =
      "all: initial; position: fixed; z-index: 2147483647; display: none; pointer-events: auto;";
    this.barShadow = this.barHost.attachShadow({ mode: "open" });

    const opts = LANGUAGES.map((l) => `<option value="${l.code}">${l.label}</option>`).join("");
    this.barShadow.innerHTML = `
      <style>
        .bar {
          display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px;
          border-radius: 8px; background: #ffffff; color: #334155;
          border: 1px solid #cbd5e1; box-shadow: 0 4px 12px rgba(15,23,42,0.12);
          font: 11.5px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        select { font-size: 11px; border: 1px solid #e2e8f0; border-radius: 5px; padding: 1px 4px; background: #f8fafc; }
        button {
          border: none; border-radius: 5px; padding: 2px 7px; font-size: 11px; font-weight: 600;
          cursor: pointer; background: #eef2ff; color: #4f46e5;
        }
        button:hover { background: #e0e7ff; }
        .confirm { display: none; gap: 5px; align-items: center; color: #b45309; }
      </style>
      <div class="bar">
        <select id="inLang" title="输入框译文目标语言">${opts}</select>
        <button id="inGo" title="翻译输入框 (Alt+U)">译</button>
        <div class="confirm" id="inConfirmWrap">
          <span id="inConfirmMsg"></span>
          <button id="inConfirmYes">确认</button>
          <button id="inConfirmNo">取消</button>
        </div>
      </div>
    `;

    const sel = this.barShadow.getElementById("inLang");
    sel.value = this.getConfig()?.inputTargetLanguage || "en";
    sel.addEventListener("change", () => {
      this.rpcCall("saveConfig", { inputTargetLanguage: sel.value }).catch(() => {});
    });
    this.barShadow.getElementById("inGo").addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (this.activeTargetEl) this.translateActiveInput(this.activeTargetEl);
    });
    this.barShadow.getElementById("inConfirmYes").addEventListener("click", () => this._resolveConfirm(true));
    this.barShadow.getElementById("inConfirmNo").addEventListener("click", () => this._resolveConfirm(false));

    (document.documentElement || document.body).appendChild(this.barHost);
  }

  _positionBar(el) {
    const cfg = this.getConfig();
    if (!this.isEnabled(cfg) || cfg?.inputShowTargetBar === false) {
      if (this.barHost) this.barHost.style.display = "none";
      return;
    }
    this.activeTargetEl = el;
    if (!this.barHost) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 16) return;
    const sel = this.barShadow.getElementById("inLang");
    if (sel) sel.value = cfg?.inputTargetLanguage || "en";
    this.barHost.style.left = `${Math.max(8, Math.min(window.innerWidth - 220, rect.right - 170))}px`;
    this.barHost.style.top = `${Math.max(6, rect.top - 30)}px`;
    this.barHost.style.display = "block";
  }

  _askConfirmLong(count, targetEl = null) {
    if (!this.barShadow || !this.barHost) return Promise.resolve(true);
    if (targetEl?.getBoundingClientRect) {
      const rect = targetEl.getBoundingClientRect();
      this.barHost.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, rect.right - 220))}px`;
      this.barHost.style.top = `${Math.max(6, rect.top - 34)}px`;
    }
    this.barHost.style.display = "block";
    const wrap = this.barShadow.getElementById("inConfirmWrap");
    const msg = this.barShadow.getElementById("inConfirmMsg");
    msg.textContent = t("input.confirmLong", { count });
    wrap.style.display = "inline-flex";
    return new Promise((resolve) => {
      this.pendingConfirmResolve = (ok) => {
        wrap.style.display = "none";
        this.pendingConfirmResolve = null;
        if (this.getConfig()?.inputShowTargetBar === false && this.barHost) {
          this.barHost.style.display = "none";
        }
        resolve(ok);
      };
    });
  }

  _resolveConfirm(ok) {
    if (this.pendingConfirmResolve) this.pendingConfirmResolve(ok);
  }

  _normalizeEditable(el) {
    if (!this._isEditable(el)) return null;
    let cur = el;
    // Walk up to the contenteditable host root so nested <span>/<p> children aren't corrupted individually
    if (cur.isContentEditable) {
      while (cur.parentElement?.isContentEditable) {
        cur = cur.parentElement;
      }
    }
    return cur;
  }

  _isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.disabled || el.readOnly) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      const tp = (el.type || "text").toLowerCase();
      return ["text", "search", ""].includes(tp);
    }
    return false;
  }

  _readValue(el) {
    const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    return isInput ? el.value || "" : el.innerText || "";
  }

  _setNativeInputValue(el, finalValue) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, finalValue);
    else el.value = finalValue;
    try {
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: finalValue }));
    } catch {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  _writeValue(el, finalValue) {
    const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    el.focus();
    try {
      if (isInput) {
        el.select();
        if (document.execCommand?.("insertText", false, finalValue)) {
          return;
        }
        this._setNativeInputValue(el, finalValue);
      } else {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rootNode = el.getRootNode?.();
        const sel = rootNode?.getSelection?.() || window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        if (!document.execCommand?.("insertText", false, finalValue)) {
          el.innerText = finalValue;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    } catch {
      if (isInput) {
        this._setNativeInputValue(el, finalValue);
      } else {
        el.innerText = finalValue;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }

  async translateActiveInput(targetEl = null) {
    if (this.busy || this.pendingConfirmResolve) return;
    const cfg = this.getConfig();
    if (!this.isEnabled(cfg)) return;
    const el = this._normalizeEditable(targetEl || this._getDeepActiveElement());
    if (!el) return;

    const raw = this._readValue(el).trim();
    if (!raw) return;

    const { targetLang, cleanText } = parseInputCommand(raw, cfg);
    if (!cleanText) return;

    const rawLimit = Number(cfg?.inputConfirmLength);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 200;
    if (limit > 0 && cleanText.length > limit && typeof document !== "undefined") {
      const confirmed = await this._askConfirmLong(cleanText.length, el);
      if (!confirmed) return;
    }

    const reqId = ++this.activeReqId;
    this.busy = true;
    const prevAriaBusy = el.getAttribute?.("aria-busy");
    const prevOpacity = el.style?.opacity || "";
    let restoredVisual = false;
    const restoreVisual = () => {
      if (restoredVisual) return;
      restoredVisual = true;
      if (prevAriaBusy === null || prevAriaBusy === undefined) el.removeAttribute?.("aria-busy");
      else el.setAttribute?.("aria-busy", prevAriaBusy);
      if (el.style) el.style.opacity = prevOpacity;
      if (this._restoreBusyVisual === restoreVisual) this._restoreBusyVisual = null;
    };
    this._restoreBusyVisual = restoreVisual;
    try {
      el.setAttribute?.("aria-busy", "true");
      if (el.style) el.style.opacity = "0.65";
      const res = await this.rpcCall("translateBatch", {
        texts: [cleanText],
        scene: "inputBox",
        to: targetLang,
        pageUrl: location.href,
      });
      if (reqId !== this.activeReqId || !this.busy) return; // cancelled via Esc or superseded
      const translated = res?.translations?.[0];
      if (!translated) return;

      const finalValue =
        cfg?.inputTranslationMode === "dual" ? `${cleanText}\n${translated}` : translated;
      this._writeValue(el, finalValue);
    } catch (err) {
      if (reqId === this.activeReqId) {
        this.onError(`输入框翻译失败：${err.message}`);
      }
    } finally {
      restoreVisual();
      if (reqId === this.activeReqId) {
        this.busy = false;
      }
    }
  }
}
