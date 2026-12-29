/**
 * Lightweight opt-in debug logger honoring `config.debug` (#debugMode in Options).
 * Zero overhead when disabled.
 */

export function debugLog(
  configOrEnabled: boolean | { debug?: boolean } | null | undefined,
  scope: string,
  ...args: unknown[]
): void {
  const enabled = typeof configOrEnabled === "boolean" ? configOrEnabled : Boolean(configOrEnabled?.debug);
  if (!enabled) return;
  try {
    console.debug(`[OpenTranslate:${scope}]`, ...args);
  } catch {}
}
