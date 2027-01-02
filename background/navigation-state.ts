/**
 * Per-Tab & Same-Site Navigation Continuity Store (Service Worker).
 * Combines same-tab, opener-tab, referrer, and temporary domain window continuation
 * with serialized `chrome.storage.session` persistence across MV3 SW suspension.
 */

import { isSameMainDomain, matchUrlPattern } from "../shared/site-rules-core.ts";
import type { ArticleContext, OpenTranslateConfig, SiteRule, TranslationArea, TranslationMode } from "../shared/types.ts";

const SESSION_KEY = "bilingualFlowNavContinuity";
const SAME_TAB_TTL_MS = 4 * 60 * 60 * 1000;
const REFERRER_TTL_MS = 30 * 60 * 1000;
const MAX_STORED_TABS = 128;

export interface TabFrameState {
  active?: boolean;
  mode?: TranslationMode;
  area?: TranslationArea;
  mask?: boolean;
  url?: string;
  articleContext?: ArticleContext | null;
  generation?: number;
  updatedAt?: number;
  savedAt?: number;
}

export interface ContinuationDecision {
  active: true;
  mode?: TranslationMode;
  area?: TranslationArea;
  mask?: boolean;
  reason: "temp-domain" | "same-tab" | "opener-tab" | "referrer";
}

interface SessionStorageLike {
  get?: (key: string) => Promise<Record<string, unknown>>;
  set?: (items: Record<string, unknown>) => Promise<void>;
}

interface PersistedSnapshot {
  tabFrameStates?: Record<string, TabFrameState>;
  tabPendingContinuation?: Record<string, TabFrameState>;
  lastTranslatedNav?: (TabFrameState & { tabId: number; url: string }) | null;
  tempDomainExpiries?: Record<string, number>;
}

function stripHash(url: unknown): string {
  return String(url || "").split("#")[0];
}

function originWithSlash(url: string): string {
  try {
    return `${new URL(url).origin}/`;
  } catch {
    return "";
  }
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export class NavigationContinuityStore {
  sessionStorage: SessionStorageLike | null;
  nowFn: () => number;
  tabFrameStates: Map<number, TabFrameState>;
  tabPendingContinuation: Map<number, TabFrameState>;
  lastTranslatedNav: (TabFrameState & { tabId: number; url: string }) | null;
  tempDomainExpiries: Map<string, number>;
  _hydrated: boolean;
  _hydratePromise: Promise<void> | null;
  _persistChain: Promise<void>;
  _persistPending: boolean;

  constructor({
    sessionStorage = (globalThis.chrome?.storage?.session as SessionStorageLike | undefined) || null,
    nowFn = () => Date.now(),
  }: { sessionStorage?: SessionStorageLike | null; nowFn?: () => number } = {}) {
    this.sessionStorage = sessionStorage;
    this.nowFn = nowFn;
    this.tabFrameStates = new Map();
    this.tabPendingContinuation = new Map();
    this.lastTranslatedNav = null;
    this.tempDomainExpiries = new Map();
    this._hydrated = false;
    this._hydratePromise = null;
    this._persistChain = Promise.resolve();
    this._persistPending = false;
  }

  async ensureHydrated(): Promise<void> {
    if (this._hydrated) return;
    if (this._hydratePromise) return this._hydratePromise;
    if (!this.sessionStorage?.get) {
      this._hydrated = true;
      return;
    }
    this._hydratePromise = (async () => {
      try {
        await Promise.resolve();
        const data = await this.sessionStorage!.get!(SESSION_KEY);
        const snap = data?.[SESSION_KEY] as PersistedSnapshot | undefined;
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
      } catch {
        // Transient storage read error: keep _hydrated = false so subsequent calls can retry
      } finally {
        this._hydratePromise = null;
      }
    })();
    return this._hydratePromise;
  }

  _buildSnapshot(): PersistedSnapshot {
    const now = this.nowFn();
    for (const [host, exp] of this.tempDomainExpiries.entries()) {
      if (exp <= now) this.tempDomainExpiries.delete(host);
    }
    const trimMap = (map: Map<number, TabFrameState>): Record<string, TabFrameState> => {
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
    return {
      tabFrameStates: trimMap(this.tabFrameStates),
      tabPendingContinuation: trimMap(this.tabPendingContinuation),
      lastTranslatedNav: this.lastTranslatedNav,
      tempDomainExpiries: Object.fromEntries(this.tempDomainExpiries.entries()),
    };
  }

  _persist(): void {
    if (!this.sessionStorage?.set) return;
    if (this._persistPending) return;
    this._persistPending = true;
    const flush = async () => {
      this._persistPending = false;
      const payload = this._buildSnapshot();
      await this.sessionStorage!.set!({ [SESSION_KEY]: payload });
    };
    this._persistChain = this._persistChain.then(flush, flush).catch(() => {});
  }

  getTabState(tabId: number | null | undefined): TabFrameState | null {
    if (tabId == null) return null;
    return this.tabFrameStates.get(tabId) || null;
  }

  recordTopFrameState(
    tabId: number | null | undefined,
    data: TabFrameState = {},
    { tempTranslateDomainMinutes = 0 }: { tempTranslateDomainMinutes?: number } = {},
  ): TabFrameState | null {
    if (tabId == null) return null;
    const now = this.nowFn();
    const prev = this.tabFrameStates.get(tabId) || {};
    const next: TabFrameState = {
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

  onTabLoading(tabId: number | null | undefined): void {
    if (tabId == null) return;
    const prev = this.tabFrameStates.get(tabId);
    let mutated = false;
    if (prev?.active === true && prev.url) {
      const { articleContext: _ignored, ...lite } = prev;
      this.tabPendingContinuation.set(tabId, {
        ...lite,
        savedAt: this.nowFn(),
      });
      mutated = true;
    } else if (prev?.active === false) {
      if (this.tabPendingContinuation.delete(tabId)) mutated = true;
    }
    if (this.tabFrameStates.delete(tabId)) mutated = true;
    if (mutated) this._persist();
  }

  onTabRemoved(tabId: number | null | undefined): void {
    if (tabId == null) return;
    const removedState = this.tabFrameStates.delete(tabId);
    const removedPending = this.tabPendingContinuation.delete(tabId);
    if (removedState || removedPending) this._persist();
  }

  resolveContinuation({
    tabId = null,
    openerTabId = null,
    pageUrl = "",
    referrer = "",
    navigationType = "navigate",
    config = null,
    siteRule = null,
  }: {
    tabId?: number | null;
    openerTabId?: number | null;
    pageUrl?: string;
    referrer?: string;
    navigationType?: string;
    config?: Partial<OpenTranslateConfig> | null;
    siteRule?: SiteRule | null;
  } = {}): ContinuationDecision | null {
    const pending = tabId != null ? this.tabPendingContinuation.get(tabId) || null : null;
    if (tabId != null && pending) {
      this.tabPendingContinuation.delete(tabId);
    }

    const now = this.nowFn();
    if (!pageUrl || config?.enabled === false) {
      if (pending) this._persist();
      return null;
    }
    if (matchUrlPattern(pageUrl, config?.userBlockUrls as string[] | undefined)) {
      if (pending) this._persist();
      return null;
    }

    if (navigationType === "reload") {
      let cleared = Boolean(pending);
      if (
        this.lastTranslatedNav &&
        (this.lastTranslatedNav.tabId === tabId || stripHash(this.lastTranslatedNav.url) === stripHash(pageUrl))
      ) {
        this.lastTranslatedNav = null;
        cleared = true;
      }
      if (cleared) this._persist();
      return null;
    }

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
