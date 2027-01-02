/**
 * Content Script Shortcut Matcher & Keyboard Chord Router.
 * Extracted from `content/main.ts` to keep `runContentMain` concise and modular.
 */

import { DEFAULT_LOCAL_SHORTCUTS } from "../shared/constants.ts";
import type { OpenTranslateConfig } from "../shared/types.ts";
import { getDeepActiveElement, isEditableElement, isExtensionEnabledOnPage } from "./ui-utils.ts";

export interface ShortcutEventLike {
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
  code?: string;
  key?: string;
}

export function matchesShortcut(ev: ShortcutEventLike | null | undefined, comboStr: unknown): boolean {
  if (!comboStr || !ev) return false;
  const parts = String(comboStr)
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return false;
  const needCtrl = parts.includes("ctrl") || parts.includes("control");
  const needAlt = parts.includes("alt") || parts.includes("option");
  const needShift = parts.includes("shift");
  const needMeta = parts.includes("meta") || parts.includes("cmd") || parts.includes("command");
  if (
    Boolean(ev.ctrlKey) !== needCtrl ||
    Boolean(ev.altKey) !== needAlt ||
    Boolean(ev.shiftKey) !== needShift ||
    Boolean(ev.metaKey) !== needMeta
  ) {
    return false;
  }

  const modNames = new Set(["ctrl", "control", "alt", "option", "shift", "meta", "cmd", "command"]);
  const keyPart = parts.find((p) => !modNames.has(p));
  if (!keyPart) {
    return false;
  }

  const code = String(ev.code || "").toLowerCase();
  const key = String(ev.key || "").toLowerCase();
  if (keyPart === "space") {
    return code === "space" || key === " ";
  }
  if (keyPart === "plus") {
    return key === "+" || code === "numpadadd";
  }
  if (keyPart.length === 1 && /^[a-z]$/.test(keyPart)) {
    return code === `key${keyPart}` || key === keyPart;
  }
  if (keyPart.length === 1 && /^[0-9]$/.test(keyPart)) {
    return code === `digit${keyPart}` || key === keyPart;
  }
  return key === keyPart || code === keyPart;
}

export function shortcutAllowedInInput(combo: unknown): boolean {
  if (!combo) return false;
  const lower = String(combo).toLowerCase();
  // Require Ctrl or Meta when focused inside an editable field (avoid hijacking typing or macOS Option dead-keys)
  return lower.includes("ctrl") || lower.includes("control") || lower.includes("meta") || lower.includes("cmd");
}

const MOD_KEY_TO_FLAG: Record<string, "altKey" | "ctrlKey" | "shiftKey" | "metaKey"> = {
  Alt: "altKey",
  Control: "ctrlKey",
  Shift: "shiftKey",
  Meta: "metaKey",
};
const ALL_MODIFIER_FLAGS: ReadonlyArray<"altKey" | "ctrlKey" | "shiftKey" | "metaKey"> = [
  "altKey",
  "ctrlKey",
  "shiftKey",
  "metaKey",
];

export interface ShortcutRouterDeps {
  signal: AbortSignal;
  getConfig: () => OpenTranslateConfig;
  guardDuplicateShortcut: (name: string) => boolean;
  onTranslateInputBox: () => void;
  onTogglePage: () => void;
  onToggleMode: () => void;
  onToggleArea: () => void;
  onToggleMask: () => void;
  onImmediateEnd: () => void;
  onToggleHoverDirect: () => void;
  onStartScreenshotArea: () => void;
  onToggleSidePanel: () => void;
  onSearchBilingual: () => void;
  onHoverModifierTap: () => void;
}

export function bindShortcutRouter(deps: ShortcutRouterDeps): { resetChordState: () => void } {
  const { signal, getConfig, guardDuplicateShortcut } = deps;
  let modifierChordUsed = false;

  const getHoverModFlag = (): "altKey" | "ctrlKey" | "shiftKey" | "metaKey" => {
    const cfg = getConfig();
    const modKey = typeof cfg.hoverModifierKey === "string" && cfg.hoverModifierKey ? cfg.hoverModifierKey : "Alt";
    return MOD_KEY_TO_FLAG[modKey] || "altKey";
  };

  const isOtherModifierDown = (
    ev: KeyboardEvent,
    modFlag: "altKey" | "ctrlKey" | "shiftKey" | "metaKey",
  ): boolean => ALL_MODIFIER_FLAGS.some((flag) => flag !== modFlag && Boolean(ev[flag]));

  document.addEventListener(
    "pointerdown",
    (ev: PointerEvent) => {
      const modFlag = getHoverModFlag();
      if (ev[modFlag]) modifierChordUsed = true;
    },
    { passive: true, signal },
  );

  document.addEventListener(
    "keydown",
    (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.keyCode === 229 || ev.repeat) return;
      const config = getConfig();
      if (!isExtensionEnabledOnPage(config)) return;
      const modKey = typeof config.hoverModifierKey === "string" && config.hoverModifierKey ? config.hoverModifierKey : "Alt";
      const modFlag = getHoverModFlag();
      if (ev.key === modKey) {
        modifierChordUsed = isOtherModifierDown(ev, modFlag);
      }

      const sc = { ...DEFAULT_LOCAL_SHORTCUTS, ...((config.localShortcuts as Record<string, string>) || {}) };
      const inEditable = isEditableElement(getDeepActiveElement());

      if (matchesShortcut(ev, sc.translateInputBox) && inEditable) {
        ev.preventDefault();
        if (ev[modFlag]) modifierChordUsed = true;
        if (guardDuplicateShortcut("translateInputBox")) deps.onTranslateInputBox();
        return;
      }

      const dispatchIfMatched = (combo: string | undefined, guardKey: string, handler: () => void): boolean => {
        if (!matchesShortcut(ev, combo)) return false;
        if (inEditable && !shortcutAllowedInInput(combo)) return false;
        ev.preventDefault();
        if (ev[modFlag]) modifierChordUsed = true;
        if (guardDuplicateShortcut(guardKey)) handler();
        return true;
      };

      if (dispatchIfMatched(sc.toggleTranslatePage, "toggleTranslatePage", deps.onTogglePage)) return;
      if (dispatchIfMatched(sc.toggleTranslationMode, "toggleTranslationMode", deps.onToggleMode)) return;
      if (dispatchIfMatched(sc.toggleTranslationArea, "toggleTranslationArea", deps.onToggleArea)) return;
      if (dispatchIfMatched(sc.toggleTranslationMask, "toggleTranslationMask", deps.onToggleMask)) return;
      if (dispatchIfMatched(sc.toggleImmediateEnd, "immediateTranslateToEnd", deps.onImmediateEnd)) return;
      if (dispatchIfMatched(sc.toggleHoverDirect, "toggleHoverDirect", deps.onToggleHoverDirect)) return;
      if (dispatchIfMatched(sc.screenshotAreaTranslate, "startScreenshotArea", deps.onStartScreenshotArea)) return;
      if (dispatchIfMatched(sc.toggleSidePanel, "toggleSidePanel", deps.onToggleSidePanel)) return;
      if (dispatchIfMatched(sc.searchBilingual, "searchBilingual", deps.onSearchBilingual)) return;

      if (ev[modFlag] && (ev.key !== modKey || isOtherModifierDown(ev, modFlag))) {
        modifierChordUsed = true;
      }
    },
    { signal },
  );

  document.addEventListener(
    "keyup",
    (ev: KeyboardEvent) => {
      const config = getConfig();
      const modKey = typeof config.hoverModifierKey === "string" && config.hoverModifierKey ? config.hoverModifierKey : "Alt";
      if (ev.key !== modKey) return;
      if (modifierChordUsed) {
        modifierChordUsed = false;
        return;
      }
      deps.onHoverModifierTap();
    },
    { signal },
  );

  return {
    resetChordState(): void {
      modifierChordUsed = false;
    },
  };
}
