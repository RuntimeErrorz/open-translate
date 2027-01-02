/**
 * Two-stage Content Guard (runs at document_start, all_frames: true).
 * Avoids loading the full translation engine inside hidden/tracker/blocked iframes
 * by performing a cross-frame visibility handshake with the parent frame first,
 * and deduplicating multiple extension injections in the same frame via a Service Worker registry.
 */
(() => {
  if (globalThis.__bfGuardInitialized) return;
  globalThis.__bfGuardInitialized = true;

  const PREFIX = "bilingualFlow";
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
    "login.dingtalk.com",
    "open.weixin.qq.com",
  ];

  const genToken = () =>
    typeof crypto?.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;

  let retired = false;
  let teardownFn = null as (() => void) | null;
  let parentMsgHandler: ((ev: MessageEvent) => void) | null = null;
  let runtimeRetireHandler:
    | ((
        msg: { namespace?: string; action?: string; activeInstanceId?: string } | null | undefined,
        sender: chrome.runtime.MessageSender,
      ) => boolean | void)
    | null = null;
  const instanceId = genToken();

  function retireGuard(): void {
    if (retired) return;
    retired = true;
    if (parentMsgHandler) {
      window.removeEventListener("message", parentMsgHandler, { capture: true });
      parentMsgHandler = null;
    }
    if (runtimeRetireHandler) {
      try {
        chrome.runtime?.onMessage?.removeListener?.(runtimeRetireHandler);
      } catch {}
      runtimeRetireHandler = null;
    }
    try {
      teardownFn?.();
    } catch {}
    teardownFn = null;
  }

  function setupSwRetireListener(): void {
    if (runtimeRetireHandler || !chrome?.runtime?.onMessage?.addListener) return;
    runtimeRetireHandler = (msg, sender) => {
      if (retired) return false;
      if (chrome.runtime?.id && sender?.id !== chrome.runtime.id) return false;
      if (msg?.namespace !== PREFIX || msg?.action !== "retireGuardInstance") return false;
      if (typeof msg.activeInstanceId === "string" && msg.activeInstanceId && msg.activeInstanceId !== instanceId) {
        retireGuard();
      }
      return false;
    };
    chrome.runtime.onMessage.addListener(runtimeRetireHandler);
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

  /**
   * Register this guard instance with the Service Worker over the extension-private
   * `chrome.runtime` channel (immune to host-page BroadcastChannel/DOM spoofing) and
   * check user site-block policy without requiring direct `chrome.storage.local` access.
   */
  async function registerWithServiceWorker(href: string): Promise<{ blocked: boolean }> {
    if (!chrome?.runtime?.id || typeof chrome.runtime.sendMessage !== "function") {
      return { blocked: false };
    }
    return new Promise<{ blocked: boolean }>((resolve) => {
      let settled = false;
      const done = (blocked: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ blocked });
      };
      const timer = setTimeout(() => done(false), 300);
      try {
        chrome.runtime.sendMessage(
          {
            namespace: PREFIX,
            method: "registerGuardInstance",
            data: { instanceId, pageUrl: href },
          },
          (resp?: { ok?: boolean; value?: { blocked?: boolean } }) => {
            if (chrome.runtime.lastError || !resp?.ok) {
              done(false);
              return;
            }
            done(Boolean(resp.value?.blocked));
          },
        );
      } catch {
        done(false);
      }
    });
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
      if (!ev.source || ev.source === window || typeof (ev.source as Window).postMessage !== "function") return;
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
          clearTimeout(resTimer);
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
    // Register parent visibility responder & SW retire listener synchronously BEFORE async SW check
    setupParentVisibilityReporter();
    setupSwRetireListener();
    const reg = await registerWithServiceWorker(location.href);
    if (retired || reg.blocked) {
      retireGuard();
      return;
    }

    if (inIframe) {
      negotiateIframeVisibility();
    } else {
      loadContentMain("top-frame");
    }
  }

  init();
})();
