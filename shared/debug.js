/**
 * Lightweight opt-in debug logger honoring `config.debug` (#debugMode in Options).
 * Zero overhead when disabled.
 */

export function debugLog(configOrEnabled, scope, ...args) {
  const enabled = typeof configOrEnabled === "boolean" ? configOrEnabled : Boolean(configOrEnabled?.debug);
  if (!enabled) return;
  try {
    console.debug(`[OpenTranslate:${scope}]`, ...args);
  } catch {}
}
