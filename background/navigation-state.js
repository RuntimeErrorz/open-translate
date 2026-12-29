/**
 * Per-Tab & Same-Site Navigation Continuity Store (Service Worker).
 * Surpasses official 1.36.5_0 `enableAutoTranslateByReferrer` by combining:
 * 1. Same-tab same-main-domain continuation (survives Referrer-Policy: no-referrer / strict-origin / JS redirects)
 * 2. Opener-tab same-main-domain continuation (survives target="_blank" with rel="noopener noreferrer")
 * 3. Referrer-based same-main-domain continuation (matches exact URL, hashless URL, or strict-origin root)
 * 4. Optional `tempTranslateDomainMinutes` temporary domain window
 * 5. `chrome.storage.session` persistence so MV3 Service Worker suspension never drops Page 1 -> Page 2 state.
 */

import { isSameMainDomain, matchUrlPattern } from "../shared/site-rules-core.js";

const SESSION_KEY = "bilingualFlowNavContinuity";
const SAME_TAB_TTL_MS = 4 * 60 * 60 * 1000;
const REFERRER_TTL_MS = 30 * 60 * 1000;
const MAX_STORED_TABS = 128;

function stripHash(url) {
  return String(url || "").split("#")[0];
}

function originWithSlash(url) {
  try {
    return `${new URL(url).origin}/`;
  } catch {
    return "";
  }
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export class NavigationContinuityStore {
  constructor({ sessionStorage = globalThis.chrome?.storage?.session || null, nowFn = () => Date.now() } = {}) {
    this.sessionStorage = sessionStorage;
    this.nowFn = nowFn;
    this.tabFrameStates = new Map();
    this.tabPendingContinuation = new Map();
    this.lastTranslatedNav = null;
    this.tempDomainExpiries = new Map();
    this._hydrated = false;
    this._hydratePromise = null;
  }

  async ensureHydrated() {
    if (this._hydrated) return;
    if (this._hydratePromise) return this._hydratePromise;
    if (!this.sessionStorage?.get) {
      this._hydrated = true;
      return;
    }
    this._hydratePromise = this.sessionStorage
      .get(SESSION_KEY)
      .then((data) => {
        const snap = data?.[SESSION_KEY];
        if (snap && typeof snap === "object") {
          for (const [k, v] of Object.entries(snap.tabFrameStates || {})) {
            const id = Number(k);
            if (Number.isFinite(id) && !this.tabFrameStates.has(id)) this.tabFrameStates.set(id, v);
          }
          for (const [k, v] of Object.entries(snap.tabPendingContinuation || {})) {
            const id = Number(k);
            if (Number.isFinite(id) && !this.tabPendingContinuation.has(id)) {
              this.tabPendingContinuation.set(id, v);
            }
          }
          if (!this.lastTranslatedNav && snap.lastTranslatedNav) {
            this.lastTranslatedNav = snap.lastTranslatedNav;
          }
          const now = this.nowFn();
          for (const [host, exp] of Object.entries(snap.tempDomainExpiries || {})) {
            if (typeof exp === "number" && exp > now && !this.tempDomainExpiries.has(host)) {
              this.tempDomainExpiries.set(host, exp);
            }
          }
        }
        this._hydrated = true;
      })
      .catch(() => {
        this._hydrated = true;
      });
    return this._hydratePromise;
  }

  _persist() {
    if (!this.sessionStorage?.set) return;
    const now = this.nowFn();
    for (const [host, exp] of this.tempDomainExpiries.entries()) {
      if (exp <= now) this.tempDomainExpiries.delete(host);
    }
    const trimMap = (map) => {
      if (map.size > MAX_STORED_TABS) {
        const kept = Array.from(map.entries())
          .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
          .slice(0, MAX_STORED_TABS);
        map.clear();
        for (const [k, v] of kept) map.set(k, v);
      }
      return Object.fromEntries(map.entries());
    };
    if (this.tempDomainExpiries.size > MAX_STORED_TABS) {
      const kept = Array.from(this.tempDomainExpiries.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_STORED_TABS);
      this.tempDomainExpiries.clear();
      for (const [k, v] of kept) this.tempDomainExpiries.set(k, v);
    }
    const payload = {
      tabFrameStates: trimMap(this.tabFrameStates),
      tabPendingContinuation: trimMap(this.tabPendingContinuation),
      lastTranslatedNav: this.lastTranslatedNav,
      tempDomainExpiries: Object.fromEntries(this.tempDomainExpiries.entries()),
    };
    Promise.resolve(this.sessionStorage.set({ [SESSION_KEY]: payload })).catch(() => {});
  }

  getTabState(tabId) {
    if (tabId == null) return null;
    return this.tabFrameStates.get(tabId) || null;
  }

  recordTopFrameState(tabId, data = {}, { tempTranslateDomainMinutes = 0 } = {}) {
    if (tabId == null) return null;
    const now = this.nowFn();
    const prev = this.tabFrameStates.get(tabId) || {};
    const next = {
      ...prev,
      ...(data && typeof data === "object" ? data : {}),
      generation: Number(prev.generation || 0) + 1,
      updatedAt: now,
    };
    this.tabFrameStates.set(tabId, next);

    const activeUrl = next.url || prev.url || "";
    if (data?.active === true && activeUrl) {
      this.tabPendingContinuation.delete(tabId);
      this.lastTranslatedNav = {
        tabId,
        url: activeUrl,
        mode: next.mode,
        area: next.area,
        mask: next.mask,
        updatedAt: now,
      };
      const mins = Number(tempTranslateDomainMinutes) || 0;
      const host = hostnameOf(activeUrl);
      if (mins > 0 && host) {
        this.tempDomainExpiries.set(host, now + mins * 60 * 1000);
      }
    } else if (data?.active === false) {
      this.tabPendingContinuation.delete(tabId);
      if (
        this.lastTranslatedNav &&
        (this.lastTranslatedNav.tabId === tabId ||
          (activeUrl && isSameMainDomain(this.lastTranslatedNav.url, activeUrl)))
      ) {
        this.lastTranslatedNav = null;
      }
      const host = hostnameOf(activeUrl);
      if (host) this.tempDomainExpiries.delete(host);
    }

    this._persist();
    return next;
  }

  onTabLoading(tabId) {
    if (tabId == null) return;
    const prev = this.tabFrameStates.get(tabId);
    if (prev?.active === true && prev.url) {
      this.tabPendingContinuation.set(tabId, {
        ...prev,
        savedAt: this.nowFn(),
      });
    } else if (prev?.active === false) {
      this.tabPendingContinuation.delete(tabId);
    }
    this.tabFrameStates.delete(tabId);
    this._persist();
  }

  onTabRemoved(tabId) {
    if (tabId == null) return;
    this.tabFrameStates.delete(tabId);
    this.tabPendingContinuation.delete(tabId);
    this._persist();
  }

  resolveContinuation({
    tabId = null,
    openerTabId = null,
    pageUrl = "",
    referrer = "",
    navigationType = "navigate",
    config = null,
    siteRule = null,
  } = {}) {
    const pending = tabId != null ? this.tabPendingContinuation.get(tabId) || null : null;
    if (tabId != null && pending) {
      this.tabPendingContinuation.delete(tabId);
    }

    const now = this.nowFn();
    if (!pageUrl || config?.enabled === false) {
      if (pending) this._persist();
      return null;
    }
    if (matchUrlPattern(pageUrl, config?.userBlockUrls)) {
      if (pending) this._persist();
      return null;
    }

    // Explicit page reload resets translation to original (matching official 1.36.5_0),
    // unless permanent autoTranslateDomains / alwaysTranslateLangs apply in content/main.js.
    if (navigationType === "reload") {
      if (this.lastTranslatedNav && (this.lastTranslatedNav.tabId === tabId || stripHash(this.lastTranslatedNav.url) === stripHash(pageUrl))) {
        this.lastTranslatedNav = null;
      }
      this._persist();
      return null;
    }

    // Optional temporary domain auto-translate window (tempTranslateDomainMinutes)
    const host = hostnameOf(pageUrl);
    if (host && Number(config?.tempTranslateDomainMinutes) > 0) {
      const exp = this.tempDomainExpiries.get(host);
      if (exp && exp > now) {
        if (pending) this._persist();
        return { active: true, reason: "temp-domain" };
      }
      if (exp) this.tempDomainExpiries.delete(host);
    }

    if (config?.autoTranslateSameSite === false || siteRule?.enableAutoTranslateByReferrer === false) {
      if (pending) this._persist();
      return null;
    }

    // 1. Same-tab same-main-domain continuation (works even when Referrer-Policy strips document.referrer)
    if (
      pending?.active === true &&
      pending.url &&
      now - (pending.updatedAt || pending.savedAt || 0) <= SAME_TAB_TTL_MS &&
      isSameMainDomain(pending.url, pageUrl)
    ) {
      this._persist();
      return {
        active: true,
        mode: pending.mode,
        area: pending.area,
        mask: pending.mask,
        reason: "same-tab",
      };
    }

    // 2. New tab opened from an actively translated same-site tab (works even with rel="noopener noreferrer")
    if (openerTabId != null) {
      const opener = this.tabFrameStates.get(openerTabId);
      if (
        opener?.active === true &&
        opener.url &&
        now - (opener.updatedAt || 0) <= SAME_TAB_TTL_MS &&
        isSameMainDomain(opener.url, pageUrl)
      ) {
        if (pending) this._persist();
        return {
          active: true,
          mode: opener.mode,
          area: opener.area,
          mask: opener.mask,
          reason: "opener-tab",
        };
      }
    }

    // 3. Referrer-based same-main-domain continuation (matches exact URL, hashless URL, or strict-origin root)
    if (
      referrer &&
      this.lastTranslatedNav?.url &&
      now - (this.lastTranslatedNav.updatedAt || 0) <= REFERRER_TTL_MS &&
      isSameMainDomain(pageUrl, referrer)
    ) {
      const lastUrl = this.lastTranslatedNav.url;
      const refMatches =
        referrer === lastUrl ||
        stripHash(referrer) === stripHash(lastUrl) ||
        originWithSlash(lastUrl) === referrer;
      if (refMatches) {
        if (pending) this._persist();
        return {
          active: true,
          mode: this.lastTranslatedNav.mode,
          area: this.lastTranslatedNav.area,
          mask: this.lastTranslatedNav.mask,
          reason: "referrer",
        };
      }
    }

    if (pending) this._persist();
    return null;
  }
}
