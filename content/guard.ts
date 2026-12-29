/**
 * Two-stage Content Guard (runs at document_start, all_frames: true).
 * Avoids loading the full translation engine inside hidden/tracker/blocked iframes
 * by performing a cross-frame visibility handshake with the parent frame first,
 * and deduplicating multiple extension injections in the same frame via BroadcastChannel.
 */
(() => {
  if (globalThis.__bfGuardInitialized) return;
  globalThis.__bfGuardInitialized = true;

  const PREFIX = "bilingualFlow";
  const CONFIG_KEY = "bilingualFlowConfig";
  const ASK_MSG = `${PREFIX}#ask#iframe-visibility`;
  const ACK_MSG = `${PREFIX}#ack#iframe-visibility`;
  const RES_MSG = `${PREFIX}#res#iframe-visibility`;

  const BLOCKED_DOMAINS = [
    "doubleclick.net",
    "googlesyndication.com",
    "adnxs.com",
    "criteo.com",
    "taboola.com",
    "outbrain.com",
    "pubmatic.com",
    "openx.net",
    "rubiconproject.com",
    "amazon-adsystem.com",
    "js.stripe.com",
    "imasdk.googleapis.com",
  ];

  const genToken = () =>
    typeof crypto?.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;

  let retired = false;
  let teardownFn = null as (() => void) | null;
  let parentMsgHandler: ((ev: MessageEvent) => void) | null = null;
  let handshakeChannel: BroadcastChannel | null = null;
  const instanceId = genToken();

  function retireGuard(): void {
    if (retired) return;
    retired = true;
    if (parentMsgHandler) {
      window.removeEventListener("message", parentMsgHandler, { capture: true });
      parentMsgHandler = null;
    }
    try {
      teardownFn?.();
    } catch {}
    teardownFn = null;
    try {
      handshakeChannel?.close();
    } catch {}
    handshakeChannel = null;
  }

  function setupInstanceHandshake(): void {
    const docEl = document.documentElement;
    if (docEl) {
      try {
        docEl.dataset.bfGuardInstance = instanceId;
      } catch {}
    }
    try {
      const extId = chrome?.runtime?.id || "default";
      const bc = new BroadcastChannel(`open-translate-hs:${extId}`);
      handshakeChannel = bc;
      bc.addEventListener("message", (ev: MessageEvent) => {
        const msg = ev.data as { sender?: string; href?: string; extId?: string; type?: string } | null;
        if (!msg || msg.sender === instanceId || msg.href !== location.href || msg.extId !== extId) return;
        if (msg.type === "ping") {
          // Retire ONLY when a verified extension reload on the exact same document writes its instanceId
          if (document.documentElement?.dataset?.bfGuardInstance === msg.sender) {
            retireGuard();
          }
        }
      });
      bc.postMessage({ type: "ping", sender: instanceId, href: location.href, extId });
      window.addEventListener(
        "pagehide",
        (ev: PageTransitionEvent) => {
          if (!ev?.persisted) {
            try {
              bc.close();
            } catch {}
          }
        },
        { once: true },
      );
    } catch {
      // Opaque origins or restricted frames may block BroadcastChannel
    }
  }

  const isInIframe = (): boolean => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  };

  function isBlockedUrl(href: string): boolean {
    try {
      const u = new URL(href);
      if (u.pathname.toLowerCase().includes("/cdn-cgi/challenge-platform/")) return true;
      const host = u.hostname.toLowerCase();
      return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
    } catch {
      return false;
    }
  }

  function matchWildcardLinear(text: string, pattern: string): boolean {
    let si = 0;
    let pi = 0;
    let starIdx = -1;
    let matchIdx = 0;
    while (si < text.length) {
      if (pi < pattern.length && pattern[pi] === "*") {
        while (pi < pattern.length && pattern[pi] === "*") pi += 1;
        starIdx = pi - 1;
        matchIdx = si;
      } else if (pi < pattern.length && pattern[pi] === text[si]) {
        si += 1;
        pi += 1;
      } else if (starIdx !== -1) {
        pi = starIdx + 1;
        matchIdx += 1;
        si = matchIdx;
      } else {
        return false;
      }
    }
    while (pi < pattern.length && pattern[pi] === "*") pi += 1;
    return pi === pattern.length;
  }

  function matchUserBlock(href: string, patterns: unknown): boolean {
    if (!Array.isArray(patterns) || !patterns.length) return false;
    let host = "";
    let hostPath = "";
    try {
      const u = new URL(href);
      host = u.hostname.toLowerCase();
      hostPath = `${host}${u.pathname.toLowerCase()}`;
    } catch {
      return false;
    }
    const lowerHref = href.toLowerCase();
    return patterns.some((raw) => {
      const p = String(raw || "").trim().toLowerCase().replace(/\/+$/, "");
      if (!p) return false;
      if (p.startsWith("*.")) {
        const base = p.slice(2);
        return host === base || host.endsWith(`.${base}`);
      }
      if (p.includes("*")) {
        return matchWildcardLinear(lowerHref, p) || matchWildcardLinear(host, p);
      }
      if (p.includes("/") && !p.includes("://")) {
        return hostPath === p || hostPath.startsWith(`${p}/`);
      }
      return host === p || host.endsWith(`.${p}`) || lowerHref.startsWith(p);
    });
  }

  async function isUserBlocked(href: string): Promise<boolean> {
    try {
      const storage = chrome?.storage?.local;
      if (!storage) return false;
      const data = await Promise.race<Record<string, unknown> | null>([
        storage.get(CONFIG_KEY) as Promise<Record<string, unknown>>,
        new Promise<null>((r) => setTimeout(() => r(null), 250)),
      ]);
      const cfg = data?.[CONFIG_KEY] as { enabled?: boolean; userBlockUrls?: unknown } | undefined;
      if (cfg && cfg.enabled === false) return true;
      return matchUserBlock(href, cfg?.userBlockUrls);
    } catch {
      return false;
    }
  }

  let loaded = false;
  function loadContentMain(reason: string): void {
    if (loaded || retired) return;
    loaded = true;
    const url = chrome.runtime.getURL("content/main.js");
    import(url)
      .then((mod: { runContentMain: (opts?: { guardReason?: string }) => Promise<(() => void) | void> }) =>
        mod.runContentMain({ guardReason: reason }),
      )
      .then((destroy) => {
        if (typeof destroy === "function") {
          if (retired) {
            try {
              destroy();
            } catch {}
          } else {
            teardownFn = destroy;
          }
        }
      })
      .catch(() => {
        loaded = false;
      });
  }

  function findFrameByWindow(
    root: Document | ShadowRoot | null | undefined,
    sourceWin: MessageEventSource,
    visited: Set<Document | ShadowRoot> = new Set(),
  ): HTMLElement | null {
    if (!root || visited.has(root)) return null;
    visited.add(root);
    try {
      for (const frame of root.querySelectorAll?.("iframe, frame") || []) {
        try {
          if ((frame as HTMLIFrameElement).contentWindow === sourceWin) return frame as HTMLElement;
        } catch {}
      }
      for (const el of root.querySelectorAll?.("*") || []) {
        if (el.shadowRoot) {
          const hit = findFrameByWindow(el.shadowRoot, sourceWin, visited);
          if (hit) return hit;
        }
      }
    } catch {}
    return null;
  }

  function setupParentVisibilityReporter(): void {
    if (parentMsgHandler) return;
    const sourceCooldown = new WeakMap<object, number>();
    parentMsgHandler = (ev: MessageEvent) => {
      if (retired) return;
      const data = ev.data as { type?: string; checkId?: string; token?: string } | null;
      if (!data || data.type !== ASK_MSG || !data.checkId || !data.token) return;
      if (!ev.source || typeof (ev.source as Window).postMessage !== "function") return;
      const srcWin = ev.source as Window;

      // Rate-limit per child WindowProxy to prevent DoS spam from untrusted cross-origin iframes
      const now = Date.now();
      const lastAsk = sourceCooldown.get(ev.source) || 0;
      if (now - lastAsk < 300) return;
      sourceCooldown.set(ev.source, now);

      const targetEl = findFrameByWindow(document, ev.source);
      if (!targetEl) return;

      const targetOrigin = ev.origin && ev.origin !== "null" ? ev.origin : "*";
      try {
        srcWin.postMessage({ type: ACK_MSG, checkId: data.checkId, token: data.token }, targetOrigin);
      } catch {
        return;
      }

      const reply = (visible: boolean): void => {
        try {
          srcWin.postMessage({ type: RES_MSG, checkId: data.checkId, token: data.token, visible }, targetOrigin);
        } catch {}
      };

      const checkGrace = (): void => {
        setTimeout(() => {
          if (retired || !targetEl.isConnected) {
            reply(false);
            return;
          }
          if (typeof targetEl.checkVisibility === "function") {
            try {
              if (!targetEl.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
                reply(false);
                return;
              }
            } catch {}
          }
          const rect = targetEl.getBoundingClientRect();
          const cs = getComputedStyle(targetEl);
          const ok =
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            cs.visibility !== "collapse" &&
            parseFloat(cs.opacity || "1") > 0 &&
            rect.width > 1 &&
            rect.height > 1;
          reply(ok);
        }, 150);
      };

      if (targetEl.clientWidth <= 1 || targetEl.clientHeight <= 1) {
        checkGrace();
        return;
      }

      if (typeof IntersectionObserver !== "undefined") {
        const io = new IntersectionObserver(
          (entries) => {
            io.disconnect();
            const entry = entries[0];
            if (entry && (entry.isIntersecting || entry.intersectionRatio > 0)) {
              reply(true);
            } else {
              checkGrace();
            }
          },
          { threshold: [0, 0.01] },
        );
        io.observe(targetEl);
      } else {
        reply(true);
      }
    };
    window.addEventListener("message", parentMsgHandler, { capture: true });
  }

  function negotiateIframeVisibility(): void {
    const startHandshake = (): void => {
      if (retired) return;
      try {
        const fe = window.frameElement;
        if (fe && (fe.clientWidth <= 1 || fe.clientHeight <= 1)) {
          return;
        }
      } catch {}

      const checkId = genToken();
      const token = genToken();
      let settled = false;
      let ackTimer: ReturnType<typeof setTimeout> | undefined;
      let resTimer: ReturnType<typeof setTimeout> | undefined;

      const finish = (shouldLoad: boolean, reason: string): void => {
        if (settled) return;
        settled = true;
        clearTimeout(ackTimer);
        clearTimeout(resTimer);
        window.removeEventListener("message", onMessage, { capture: true });
        if (shouldLoad) loadContentMain(reason);
      };

      const onMessage = (ev: MessageEvent): void => {
        if (ev.source !== window.parent) return;
        const data = ev.data as { checkId?: string; token?: string; type?: string; visible?: boolean } | null;
        if (data?.checkId !== checkId || data?.token !== token) return;
        if (data?.type === ACK_MSG) {
          clearTimeout(ackTimer);
          resTimer = setTimeout(() => finish(true, "iframe-result-timeout"), 4000);
        } else if (data?.type === RES_MSG) {
          finish(Boolean(data.visible), data.visible ? "iframe-visible" : "iframe-invisible");
        }
      };

      window.addEventListener("message", onMessage, { capture: true });
      ackTimer = setTimeout(() => finish(true, "iframe-ack-timeout"), 1800);

      setTimeout(() => {
        try {
          window.parent.postMessage({ type: ASK_MSG, checkId, token }, "*");
        } catch {
          finish(true, "iframe-postmessage-failed");
        }
      }, 50);
    };

    try {
      const fe = window.frameElement;
      if (fe && (fe.clientWidth <= 1 || fe.clientHeight <= 1)) {
        setTimeout(startHandshake, 180);
        return;
      }
    } catch {}
    startHandshake();
  }

  async function init(): Promise<void> {
    const inIframe = isInIframe();
    if (!/^https?:$|^file:$/.test(location.protocol) && !(inIframe && location.protocol === "about:")) {
      return;
    }
    if (isBlockedUrl(location.href)) return;
    // Register parent visibility responder synchronously BEFORE async storage check so child iframes never miss ASK_MSG
    setupParentVisibilityReporter();
    if (await isUserBlocked(location.href)) {
      retireGuard();
      return;
    }
    setupInstanceHandshake();

    if (inIframe) {
      negotiateIframeVisibility();
    } else {
      loadContentMain("top-frame");
    }
  }

  init();
})();
