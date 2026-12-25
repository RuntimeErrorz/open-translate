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
    "login.dingtalk.com",
    "open.weixin.qq.com",
  ];

  // Same-document duplicate-instance retirement handshake (scopes by document-level DOM marker so
  // sibling tabs on the same origin never retire each other, while stale extension reloads yield cleanly).
  let retired = false;
  const instanceId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const docEl = document.documentElement;
  if (docEl) docEl.dataset.bfGuardInstance = instanceId;
  try {
    const bc = new BroadcastChannel("open-translate-handshake");
    bc.addEventListener("message", (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === instanceId || msg.href !== location.href) return;
      if (msg.type === "ping") {
        // Only retire if this message came from a newer instance in the EXACT SAME document
        if (document.documentElement?.dataset?.bfGuardInstance === msg.sender) {
          retired = true;
          try { bc.close(); } catch {}
          return;
        }
        bc.postMessage({ type: "pong", sender: instanceId, href: location.href });
      }
    });
    bc.postMessage({ type: "ping", sender: instanceId, href: location.href });
    window.addEventListener("pagehide", () => {
      try { bc.close(); } catch {}
    }, { once: true });
  } catch {
    // Opaque origins or restricted frames may block BroadcastChannel
  }

  const isInIframe = () => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  };

  function isBlockedUrl(href) {
    try {
      const u = new URL(href);
      if (u.pathname.toLowerCase().includes("/cdn-cgi/challenge-platform/")) return true;
      const host = u.hostname.toLowerCase();
      return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
    } catch {
      return false;
    }
  }

  function matchUserBlock(href, patterns) {
    if (!Array.isArray(patterns) || !patterns.length) return false;
    let host = "";
    try {
      host = new URL(href).hostname.toLowerCase();
    } catch {
      return false;
    }
    const lowerHref = href.toLowerCase();
    return patterns.some((raw) => {
      const p = String(raw || "").trim().toLowerCase();
      if (!p) return false;
      if (p.startsWith("*.")) {
        const base = p.slice(2);
        return host === base || host.endsWith(`.${base}`);
      }
      if (p.includes("*")) {
        const re = new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
        return re.test(lowerHref) || re.test(host);
      }
      return host === p || host.endsWith(`.${p}`) || lowerHref.startsWith(p);
    });
  }

  async function isUserBlocked(href) {
    try {
      const storage = chrome?.storage?.local;
      if (!storage) return false;
      const data = await Promise.race([
        storage.get(CONFIG_KEY),
        new Promise((r) => setTimeout(() => r(null), 250)),
      ]);
      const cfg = data?.[CONFIG_KEY];
      if (cfg && cfg.enabled === false) return true;
      return matchUserBlock(href, cfg?.userBlockUrls);
    } catch {
      return false;
    }
  }

  let loaded = false;
  function loadContentMain(reason) {
    if (loaded || retired) return;
    if (document.documentElement?.dataset?.bfGuardInstance && document.documentElement.dataset.bfGuardInstance !== instanceId) {
      retired = true;
      return;
    }
    loaded = true;
    const url = chrome.runtime.getURL("content/main.js");
    import(url)
      .then((mod) => mod.runContentMain({ guardReason: reason }))
      .catch(() => {});
  }

  function setupParentVisibilityReporter() {
    window.addEventListener(
      "message",
      (ev) => {
        if (!ev.data || ev.data.type !== ASK_MSG || !ev.data.checkId || !ev.data.token) return;

        let targetEl = null;
        for (const frame of document.querySelectorAll("iframe, frame")) {
          try {
            if (frame.contentWindow === ev.source) {
              targetEl = frame;
              break;
            }
          } catch {
            // cross-origin access allowed for contentWindow identity
          }
        }
        if (!targetEl) return;

        try {
          ev.source.postMessage({ type: ACK_MSG, checkId: ev.data.checkId, token: ev.data.token }, "*");
        } catch {
          return;
        }

        const reply = (visible) => {
          try {
            ev.source.postMessage({ type: RES_MSG, checkId: ev.data.checkId, token: ev.data.token, visible }, "*");
          } catch {}
        };

        const checkGrace = () => {
          setTimeout(() => {
            if (!targetEl.isConnected) {
              reply(false);
              return;
            }
            const rect = targetEl.getBoundingClientRect();
            const cs = getComputedStyle(targetEl);
            const ok =
              cs.display !== "none" &&
              cs.visibility !== "hidden" &&
              (rect.width > 1 || rect.height > 1);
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
      },
      { capture: true },
    );
  }

  function negotiateIframeVisibility() {
    try {
      const fe = window.frameElement;
      if (fe && (fe.clientWidth <= 1 || fe.clientHeight <= 1)) {
        return;
      }
    } catch {}

    const checkId = Math.random().toString(36).slice(2);
    const token = Math.random().toString(36).slice(2);
    let settled = false;
    let ackTimer = null;
    let resTimer = null;

    const finish = (shouldLoad, reason) => {
      if (settled) return;
      settled = true;
      clearTimeout(ackTimer);
      clearTimeout(resTimer);
      window.removeEventListener("message", onMessage, { capture: true });
      if (shouldLoad) loadContentMain(reason);
    };

    const onMessage = (ev) => {
      if (ev.source !== window.parent) return;
      if (ev.data?.checkId !== checkId || ev.data?.token !== token) return;
      if (ev.data?.type === ACK_MSG) {
        clearTimeout(ackTimer);
        resTimer = setTimeout(() => finish(true, "iframe-result-timeout"), 4000);
      } else if (ev.data?.type === RES_MSG) {
        finish(Boolean(ev.data.visible), ev.data.visible ? "iframe-visible" : "iframe-invisible");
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
  }

  async function init() {
    if (!/^https?:$|^file:$/.test(location.protocol)) return;
    if (isBlockedUrl(location.href)) return;
    if (await isUserBlocked(location.href)) return;

    setupParentVisibilityReporter();
    if (isInIframe()) {
      negotiateIframeVisibility();
    } else {
      loadContentMain("top-frame");
    }
  }

  init();
})();
