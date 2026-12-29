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
  let teardownFn = null;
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
          try { teardownFn?.(); } catch {}
          teardownFn = null;
          try { bc.close(); } catch {}
        }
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
      .then((destroy) => {
        if (typeof destroy === "function") {
          if (retired) {
            try { destroy(); } catch {}
          } else {
            teardownFn = destroy;
          }
        }
      })
      .catch(() => {});
  }

  function findFrameByWindow(root, sourceWin, visited = new Set()) {
    if (!root || visited.has(root)) return null;
    visited.add(root);
    try {
      for (const frame of root.querySelectorAll?.("iframe, frame") || []) {
        try {
          if (frame.contentWindow === sourceWin) return frame;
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

  function setupParentVisibilityReporter() {
    window.addEventListener(
      "message",
      (ev) => {
        if (retired) return;
        if (!ev.data || ev.data.type !== ASK_MSG || !ev.data.checkId || !ev.data.token) return;

        const targetEl = findFrameByWindow(document, ev.source);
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
      },
      { capture: true },
    );
  }

  function negotiateIframeVisibility() {
    const startHandshake = () => {
      if (retired) return;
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
    };

    try {
      const fe = window.frameElement;
      if (fe && (fe.clientWidth <= 1 || fe.clientHeight <= 1)) {
        // Give dynamically sized iframes a short grace window before aborting
        setTimeout(startHandshake, 180);
        return;
      }
    } catch {}
    startHandshake();
  }

  async function init() {
    const inIframe = isInIframe();
    if (!/^https?:$|^file:$/.test(location.protocol) && !(inIframe && location.protocol === "about:")) {
      return;
    }
    if (isBlockedUrl(location.href)) return;
    // Register parent visibility responder synchronously BEFORE async storage check so child iframes never miss ASK_MSG
    setupParentVisibilityReporter();
    if (await isUserBlocked(location.href)) return;

    if (inIframe) {
      negotiateIframeVisibility();
    } else {
      loadContentMain("top-frame");
    }
  }

  init();
})();
