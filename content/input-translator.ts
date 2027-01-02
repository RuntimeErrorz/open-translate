/**
 * Input Box Translation Engine (输入框翻译):
 * - Independent target language (`inputTargetLanguage`, default "en") + floating quick target bar
 * - Auto En <-> Zh reverse detection (`enableEnToZhInputTargetLang`)
 * - Leading prefix `//你好` (`inputStartingKey`) + Enter OR `/ja 你好` alias command
 * - Trailing triple-space within 350ms (`enableTripleSpaceInput`) OR shortcut (`Alt+U`)
 * - Long-text confirmation banner (> `inputConfirmLength`, default 200 chars), busy lock & Esc cancel
 * - React/ContentEditable compatible insertion via execCommand("insertText") with native fallback
 */

import { INPUT_LANGUAGE_ALIASES, LANGUAGES, matchUrlPattern } from "../shared/constants.ts";
import { t } from "../shared/i18n.ts";
import type { OpenTranslateConfig, TranslateBatchResult } from "../shared/types.ts";
import { isAlreadyTargetLanguage } from "./dom-walker.ts";
import {
  createShadowHost,
  getDeepActiveElement,
  isEditableElement,
  isExtensionEnabledOnPage,
  positionFloatingBox,
} from "./ui-utils.ts";

export type InputRpcFn = <T = unknown>(method: string, data?: Record<string, unknown>) => Promise<T>;
export type InputConfigGetter = () => Partial<OpenTranslateConfig> | null | undefined;

/**
 * Parse prefix commands:
 * 1) `// 你好` or `//你好` (`inputStartingKey`, default "//") -> uses configured inputTargetLanguage
 * 2) `/ja 你好` or `/法语 Hello` (`inputStartingTriggerKey`, default "/") -> resolves INPUT_LANGUAGE_ALIASES
 */
export function parseInputCommand(
  rawText: unknown,
  config: Partial<OpenTranslateConfig> | null | undefined,
): { targetLang: string; cleanText: string } {
  const trimmed = String(rawText || "").trim();
  const startingKey = typeof config?.inputStartingKey === "string" ? config.inputStartingKey : "//";
  const aliasTrigger = typeof config?.inputStartingTriggerKey === "string" ? config.inputStartingTriggerKey : "/";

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

function resolveTargetAndBody(
  cleanText: string,
  config: Partial<OpenTranslateConfig> | null | undefined,
  forcedLang: string | null,
): { targetLang: string; cleanText: string } {
  let targetLang =
    forcedLang ||
    (typeof config?.inputTargetLanguage === "string" && config.inputTargetLanguage ? config.inputTargetLanguage : "en");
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
  rpcCall: InputRpcFn;
  getConfig: InputConfigGetter;
  onError: (message: string) => void;
  spaceTimestamps: number[];
  busy: boolean;
  activeReqId: number;
  barHost: HTMLDivElement | null;
  barShadow: ShadowRoot | null;
  activeTargetEl: HTMLElement | null;
  pendingConfirmResolve: ((ok: boolean) => void) | null;
  _restoreBusyVisual: (() => void) | null;
  focusOutTimer: ReturnType<typeof setTimeout> | undefined;
  bound: boolean;
  _abortController: AbortController | null;
  _scrollRaf: number | null;
  _lastUndo: { el: HTMLElement; prevValue: string; appliedValue: string; at: number } | null;

  constructor(rpcCall: InputRpcFn, getConfig: InputConfigGetter, onError?: (message: string) => void) {
    this.rpcCall = rpcCall;
    this.getConfig = getConfig;
    this.onError = onError || (() => {});
    this.spaceTimestamps = [];
    this.busy = false;
    this.activeReqId = 0;
    this.barHost = null;
    this.barShadow = null;
    this.activeTargetEl = null;
    this.pendingConfirmResolve = null;
    this._restoreBusyVisual = null;
    this.focusOutTimer = undefined;
    this.bound = false;
    this._abortController = null;
    this._scrollRaf = null;
    this._lastUndo = null;
  }

  isEnabled(cfg = this.getConfig()): boolean {
    const blockUrls = Array.isArray(cfg?.inputBlockUrls) ? (cfg.inputBlockUrls as string[]) : undefined;
    return Boolean(
      isExtensionEnabledOnPage(cfg) &&
      cfg?.enableInputTranslation !== false &&
      !matchUrlPattern(location.href, blockUrls)
    );
  }

  _getDeepActiveElement(): Element | null {
    return getDeepActiveElement();
  }

  syncConfig(): void {
    const cfg = this.getConfig();
    const sel = this.barShadow?.getElementById("inLang") as HTMLSelectElement | null;
    if (sel) sel.value = typeof cfg?.inputTargetLanguage === "string" && cfg.inputTargetLanguage ? cfg.inputTargetLanguage : "en";
    const activeEl = this._getDeepActiveElement();
    if (!this.isEnabled(cfg) || cfg?.inputShowTargetBar === false) {
      if (this.barHost) this.barHost.style.display = "none";
      this._resolveConfirm(false);
    } else if (this.activeTargetEl?.isConnected && activeEl && this._isEditable(activeEl)) {
      this._positionBar(activeEl as HTMLElement);
    }
  }

  bind(signal: AbortSignal | null = null): void {
    if (this.bound) return;
    this.bound = true;
    this._abortController = new AbortController();
    if (signal) {
      if (signal.aborted) {
        this._abortController.abort();
        this._abortController = null;
        this.bound = false;
        return;
      }
      signal.addEventListener("abort", () => {
        this._abortController?.abort();
        this._abortController = null;
        this.bound = false;
      }, { once: true });
    }
    this._mountTargetBar();
    const listenerOpts: AddEventListenerOptions = { signal: this._abortController.signal };

    document.addEventListener("focusin", (ev: FocusEvent) => {
      clearTimeout(this.focusOutTimer);
      this.focusOutTimer = undefined;
      if (!this.isEnabled()) {
        if (this.barHost) this.barHost.style.display = "none";
        return;
      }
      const pathTarget = ev.composedPath?.()?.[0];
      if (
        pathTarget &&
        (pathTarget === this.barHost ||
          (pathTarget instanceof Node && (this.barHost?.contains?.(pathTarget) || this.barShadow?.contains?.(pathTarget))))
      ) {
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
      clearTimeout(this.focusOutTimer);
      this.focusOutTimer = setTimeout(() => {
        this.focusOutTimer = undefined;
        const ae = this._getDeepActiveElement();
        if (
          document.activeElement === this.barHost ||
          (ae && (this.barHost?.contains?.(ae) || this.barShadow?.contains?.(ae)))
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

    const onViewportChange = (): void => {
      if (!this.barHost || this.barHost.style.display === "none") return;
      if (this._scrollRaf) return;
      this._scrollRaf = requestAnimationFrame(() => {
        this._scrollRaf = null;
        if (!this.barHost || this.barHost.style.display === "none") return;
        const target = this.activeTargetEl;
        if (!target || !target.isConnected) {
          this._resolveConfirm(false);
          this.barHost.style.display = "none";
          return;
        }
        const rect = target.getBoundingClientRect();
        const vh = window.innerHeight || 768;
        const vw = window.innerWidth || 1024;
        if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw || rect.width < 80 || rect.height < 16) {
          if (!this.pendingConfirmResolve) this.barHost.style.display = "none";
          return;
        }
        this._placeBarForRect(rect);
      });
    };
    window.addEventListener("scroll", onViewportChange, { capture: true, passive: true, signal: this._abortController.signal });
    window.addEventListener("resize", onViewportChange, { passive: true, signal: this._abortController.signal });

    document.addEventListener("keydown", (ev: KeyboardEvent) => {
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

      // Undo recovery: if user hits Ctrl/Cmd+Z right after a fallback replacement, restore exact prior text cleanly
      if (
        (ev.ctrlKey || ev.metaKey) &&
        !ev.altKey &&
        !ev.shiftKey &&
        typeof ev.key === "string" &&
        ev.key.toLowerCase() === "z" &&
        this._lastUndo &&
        this._lastUndo.el === el &&
        Date.now() - this._lastUndo.at < 30_000 &&
        this._readValue(el).trim() === this._lastUndo.appliedValue.trim()
      ) {
        const snap = this._lastUndo;
        this._lastUndo = null;
        ev.preventDefault();
        ev.stopPropagation();
        this._writeValue(el, snap.prevValue);
        return;
      }
      const inputMode = (typeof cfg?.inputMode === "string" && cfg.inputMode) || "both";
      const inCodeEditor = Boolean(el.closest?.(".cm-content, .monaco-editor, pre, code"));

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
        const startKey = typeof cfg?.inputStartingKey === "string" && cfg.inputStartingKey ? cfg.inputStartingKey : "//";
        const aliasTrigger =
          typeof cfg?.inputStartingTriggerKey === "string" && cfg.inputStartingTriggerKey ? cfg.inputStartingTriggerKey : "/";
        const isStartPrefix = !inCodeEditor && Boolean(startKey && raw.startsWith(startKey) && raw.length > startKey.length);
        let isAliasPrefix = false;
        if (!inCodeEditor && !isStartPrefix && aliasTrigger && raw.startsWith(aliasTrigger)) {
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
      if (inCodeEditor || !cfg?.enableTripleSpaceInput || (inputMode !== "trailing" && inputMode !== "both")) return;
      if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
      if (ev.key !== " ") {
        this.spaceTimestamps = [];
        return;
      }

      const times = Math.max(2, Number(cfg.inputTrailingTriggerTimes) || 3);
      const now = Date.now();
      this.spaceTimestamps = this.spaceTimestamps.filter((ts) => now - ts < 380);
      this.spaceTimestamps.push(now);
      if (this.spaceTimestamps.length >= times) {
        this.spaceTimestamps = [];
        if (!this._readValue(el).trim()) return;
        ev.preventDefault();
        this.translateActiveInput(el);
      }
    }, { capture: true, signal: this._abortController.signal });
  }

  destroy(): void {
    this.activeReqId += 1;
    this.busy = false;
    clearTimeout(this.focusOutTimer);
    this.focusOutTimer = undefined;
    if (this._scrollRaf) {
      cancelAnimationFrame(this._scrollRaf);
      this._scrollRaf = null;
    }
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    this.bound = false;
    this._restoreBusyVisual?.();
    this._resolveConfirm(false);
    if (this.barHost) {
      this.barHost.remove();
      this.barHost = null;
    }
    this.barShadow = null;
    this.activeTargetEl = null;
    this._lastUndo = null;
  }

  _mountTargetBar(): void {
    if (this.barHost) return;
    if (window.innerWidth < 140 || window.innerHeight < 60) return;
    const { host, shadow } = createShadowHost({
      id: "bf-input-bar-host",
      pointerEvents: "auto",
      extraCss: "display: none;",
    });
    this.barHost = host;
    this.barShadow = shadow;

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

    const sel = this.barShadow.getElementById("inLang") as HTMLSelectElement;
    const cfgLang = this.getConfig()?.inputTargetLanguage;
    sel.value = typeof cfgLang === "string" && cfgLang ? cfgLang : "en";
    sel.addEventListener("change", () => {
      this.rpcCall("saveConfig", { inputTargetLanguage: sel.value }).catch(() => {});
    });
    this.barShadow.getElementById("inGo")?.addEventListener("mousedown", (e: MouseEvent) => {
      e.preventDefault();
      if (this.activeTargetEl) this.translateActiveInput(this.activeTargetEl);
    });
    const confirmYes = this.barShadow.getElementById("inConfirmYes") as HTMLButtonElement;
    const confirmNo = this.barShadow.getElementById("inConfirmNo") as HTMLButtonElement;
    confirmYes.addEventListener("mousedown", (e: MouseEvent) => e.preventDefault());
    confirmNo.addEventListener("mousedown", (e: MouseEvent) => e.preventDefault());
    confirmYes.addEventListener("click", () => this._resolveConfirm(true));
    confirmNo.addEventListener("click", () => this._resolveConfirm(false));

    (document.documentElement || document.body).appendChild(this.barHost);
  }

  _placeBarForRect(rect: DOMRect): void {
    if (!this.barHost || !rect) return;
    positionFloatingBox(this.barHost, rect, {
      margin: 6,
      gap: 4,
      prefer: rect.top < 38 ? "below" : "above",
      align: "right",
      fallbackWidth: 180,
      fallbackHeight: 28,
    });
  }

  _positionBar(el: HTMLElement): void {
    const cfg = this.getConfig();
    if (!this.isEnabled(cfg) || cfg?.inputShowTargetBar === false) {
      if (this.barHost) this.barHost.style.display = "none";
      return;
    }
    this.activeTargetEl = el;
    if (!this.barHost) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 16) return;
    const sel = this.barShadow?.getElementById("inLang") as HTMLSelectElement | null;
    if (sel) sel.value = typeof cfg?.inputTargetLanguage === "string" && cfg.inputTargetLanguage ? cfg.inputTargetLanguage : "en";
    this.barHost.style.display = "block";
    this._placeBarForRect(rect);
  }

  _askConfirmLong(count: number, targetEl: HTMLElement | null = null): Promise<boolean> {
    if (!this.barShadow || !this.barHost || !this.barHost.isConnected) return Promise.resolve(true);
    const wrap = this.barShadow.getElementById("inConfirmWrap") as HTMLElement;
    const msg = this.barShadow.getElementById("inConfirmMsg") as HTMLElement;
    msg.textContent = t("input.confirmLong", { count });
    wrap.style.display = "inline-flex";
    this.barHost.style.display = "block";
    if (targetEl?.getBoundingClientRect) {
      this._placeBarForRect(targetEl.getBoundingClientRect());
    }
    return new Promise<boolean>((resolve) => {
      this.pendingConfirmResolve = (ok: boolean) => {
        wrap.style.display = "none";
        this.pendingConfirmResolve = null;
        if (this.getConfig()?.inputShowTargetBar === false && this.barHost) {
          this.barHost.style.display = "none";
        }
        resolve(ok);
      };
    });
  }

  _resolveConfirm(ok: boolean): void {
    if (this.pendingConfirmResolve) this.pendingConfirmResolve(ok);
  }

  _normalizeEditable(el: unknown): HTMLElement | null {
    if (!this._isEditable(el)) return null;
    let cur = el as HTMLElement;
    // Walk up to the contenteditable host root so nested <span>/<p> children aren't corrupted individually
    if (cur.isContentEditable) {
      while (cur.parentElement?.isContentEditable) {
        cur = cur.parentElement;
      }
    }
    return cur;
  }

  _isEditable(el: unknown): boolean {
    if (!isEditableElement(el)) return false;
    const elem = el as { tagName?: string; type?: string };
    if (String(elem.tagName || "").toUpperCase() === "INPUT") {
      const tp = (elem.type || "text").toLowerCase();
      return ["text", "search", ""].includes(tp);
    }
    return true;
  }

  _readValue(el: HTMLElement): string {
    const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    return isInput ? (el as HTMLInputElement | HTMLTextAreaElement).value || "" : el.innerText || "";
  }

  _setNativeInputValue(el: HTMLInputElement | HTMLTextAreaElement, finalValue: string): void {
    const proto =
      el.tagName === "TEXTAREA"
        ? (typeof HTMLTextAreaElement !== "undefined" ? HTMLTextAreaElement.prototype : null)
        : (typeof HTMLInputElement !== "undefined" ? HTMLInputElement.prototype : null);
    const setter = proto ? Object.getOwnPropertyDescriptor(proto, "value")?.set : undefined;
    if (setter) setter.call(el, finalValue);
    else el.value = finalValue;
    try {
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: finalValue }));
    } catch {
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  _writeValue(
    el: HTMLElement,
    finalValue: string,
    selectionBounds: { start: number; end: number } | null = null,
  ): void {
    const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    const beforeNormalized = this._readValue(el).trim();
    const targetNormalized = finalValue.trim();
    el.focus();
    try {
      if (isInput) {
        const inputEl = el as HTMLInputElement | HTMLTextAreaElement;
        if (
          selectionBounds &&
          typeof inputEl.setSelectionRange === "function" &&
          selectionBounds.end > selectionBounds.start
        ) {
          inputEl.setSelectionRange(selectionBounds.start, selectionBounds.end);
          if (document.execCommand?.("insertText", false, finalValue)) {
            return;
          }
          const full = inputEl.value || "";
          const spliced = `${full.slice(0, selectionBounds.start)}${finalValue}${full.slice(selectionBounds.end)}`;
          this._setNativeInputValue(inputEl, spliced);
          try {
            const caret = selectionBounds.start + finalValue.length;
            inputEl.setSelectionRange(caret, caret);
          } catch {}
          return;
        }
        inputEl.select();
        if (document.execCommand?.("insertText", false, finalValue)) {
          return;
        }
        this._setNativeInputValue(inputEl, finalValue);
      } else {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rootNode = el.getRootNode?.() as { getSelection?: () => Selection | null } | undefined;
        const sel = rootNode?.getSelection?.() || window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
        }

        const didMutate = (): boolean => {
          const cur = this._readValue(el).trim();
          return cur === targetNormalized || (cur !== beforeNormalized && cur.includes(targetNormalized.slice(0, 24)));
        };

        // 1. Modern rich editors (Lexical, Draft.js, Slate, ProseMirror/TipTap) intercept ClipboardEvent("paste")
        //    to update their internal document model cleanly across multi-line text.
        if (typeof ClipboardEvent === "function" && typeof DataTransfer === "function") {
          try {
            const dt = new DataTransfer();
            dt.setData("text/plain", finalValue);
            const pasteEv = new ClipboardEvent("paste", {
              bubbles: true,
              cancelable: true,
              clipboardData: dt,
            });
            const handledByEditor = !el.dispatchEvent(pasteEv);
            if (handledByEditor && didMutate()) return;
          } catch {}
        }

        // 2. Synthetic beforeinput (insertFromPaste -> insertReplacementText) for ProseMirror / Lexical / Draft.js
        for (const inputType of ["insertFromPaste", "insertReplacementText"] as const) {
          try {
            const beforeEv = new InputEvent("beforeinput", {
              bubbles: true,
              cancelable: true,
              inputType,
              data: finalValue,
            });
            const handled = !el.dispatchEvent(beforeEv);
            if (handled && didMutate()) return;
          } catch {}
        }

        // 3. Standard execCommand("insertText") works natively on simple contenteditable & Slate/Quill
        if (document.execCommand?.("insertText", false, finalValue) && didMutate()) {
          return;
        }

        // 4. Direct innerText + InputEvent fallback
        el.innerText = finalValue;
        try {
          el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: finalValue }));
        } catch {
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    } catch {
      if (isInput) {
        this._setNativeInputValue(el as HTMLInputElement | HTMLTextAreaElement, finalValue);
      } else {
        el.innerText = finalValue;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }

  async translateActiveInput(targetEl: Element | null = null): Promise<void> {
    if (this.busy || this.pendingConfirmResolve) return;
    const cfg = this.getConfig();
    if (!this.isEnabled(cfg)) return;
    const el = this._normalizeEditable(targetEl || this._getDeepActiveElement());
    if (!el) return;

    const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
    const inputEl = el as HTMLInputElement | HTMLTextAreaElement;
    const fullInitialValue = this._readValue(el);
    let selectionBounds: { start: number; end: number } | null = null;
    let rawSource = fullInitialValue;
    if (
      isInput &&
      typeof inputEl.selectionStart === "number" &&
      typeof inputEl.selectionEnd === "number" &&
      inputEl.selectionEnd > inputEl.selectionStart
    ) {
      const selectedSlice = fullInitialValue.slice(inputEl.selectionStart, inputEl.selectionEnd);
      if (selectedSlice.trim() && selectedSlice.trim() !== fullInitialValue.trim()) {
        selectionBounds = { start: inputEl.selectionStart, end: inputEl.selectionEnd };
        rawSource = selectedSlice;
      }
    }

    const raw = rawSource.trim();
    if (!raw) return;

    const barLang = (this.barShadow?.getElementById("inLang") as HTMLSelectElement | null)?.value;
    const effectiveCfg = barLang ? { ...cfg, inputTargetLanguage: barLang } : cfg;
    const { targetLang, cleanText } = parseInputCommand(raw, effectiveCfg);
    if (!cleanText) return;

    const rawLimit = Number(cfg?.inputConfirmLength);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 200;
    if (limit > 0 && cleanText.length > limit && typeof document !== "undefined") {
      const confirmed = await this._askConfirmLong(cleanText.length, el);
      if (!confirmed) return;
      if (!el.isConnected || inputEl.disabled || inputEl.readOnly || this._readValue(el) !== fullInitialValue) return;
    }

    const initialSnapshot = this._readValue(el);
    if (!initialSnapshot.trim()) return;

    const reqId = ++this.activeReqId;
    this.busy = true;
    const prevAriaBusy = el.getAttribute?.("aria-busy");
    const prevOpacity = el.style?.opacity || "";
    let restoredVisual = false;
    const restoreVisual = (): void => {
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
      const res = await this.rpcCall<TranslateBatchResult>("translateBatch", {
        texts: [cleanText],
        scene: "inputBox",
        to: targetLang,
        pageUrl: location.href,
      });
      if (reqId !== this.activeReqId || !this.busy) return; // cancelled via Esc or superseded
      if (!el.isConnected || inputEl.disabled || inputEl.readOnly || this._readValue(el) !== initialSnapshot) {
        return; // user edited or detached input while translating; abort cleanly without clobbering
      }
      const translated = res?.translations?.[0];
      if (!translated) return;

      const finalValue =
        cfg?.inputTranslationMode === "dual" ? `${cleanText}\n${translated}` : translated;
      this._writeValue(el, finalValue, selectionBounds);
      this._lastUndo = {
        el,
        prevValue: initialSnapshot,
        appliedValue: this._readValue(el),
        at: Date.now(),
      };
    } catch (err) {
      if (reqId === this.activeReqId) {
        this.onError(`输入框翻译失败：${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      restoreVisual();
      if (reqId === this.activeReqId) {
        this.busy = false;
      }
    }
  }
}
