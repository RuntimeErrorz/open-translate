/**
 * Cross-tab per-service concurrency permit gate & adaptive 429 AIMD rate limiter.
 * Supports:
 * - Two-tier priority queues ("high" for interactive hover/selection/input vs "normal" for page batches)
 * - Shared 429 Retry-After cooldown + AIMD concurrency halving & smooth recovery across all tabs
 * - Instant AbortSignal cancellation while queued or waiting for pacing/cooldown
 * - Automatic reclamation of in-flight and queued slots when a tab navigates or closes
 */

function createAbortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error(typeof signal?.reason === "string" && signal.reason ? signal.reason : "Translation cancelled");
  err.name = "AbortError";
  return err;
}

function abortableWait(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

export class PermitGate {
  constructor() {
    this.buckets = new Map();
    this.nextOwnerSeq = 1;
  }

  _getBucket(key, limit = undefined, minIntervalMs = undefined) {
    const id = key || "default";
    let bucket = this.buckets.get(id);
    if (!bucket) {
      const maxLim = Math.max(1, Number(limit) || 4);
      bucket = {
        key: id,
        limit: maxLim,
        effectiveLimit: maxLim,
        minIntervalMs: Math.max(0, Number(minIntervalMs) || 0),
        cooldownUntil: 0,
        rateLimitHits: 0,
        successStreak: 0,
        inFlight: 0,
        lastDispatchAt: 0,
        activeOwners: new Map(),
        highQueue: [],
        queue: [],
      };
      this.buckets.set(id, bucket);
    } else {
      if (limit !== undefined && Number.isFinite(limit) && limit >= 1) {
        const nextMax = Math.floor(limit);
        bucket.limit = nextMax;
        if (bucket.effectiveLimit > nextMax || bucket.rateLimitHits === 0) {
          bucket.effectiveLimit = Math.min(bucket.effectiveLimit, nextMax);
          if (bucket.rateLimitHits === 0) bucket.effectiveLimit = nextMax;
        }
      }
      if (minIntervalMs !== undefined && Number.isFinite(minIntervalMs) && minIntervalMs >= 0) {
        bucket.minIntervalMs = minIntervalMs;
      }
    }
    return bucket;
  }

  /**
   * Called when a provider returns HTTP 429 / rate limit:
   * halves effective concurrency and enforces a shared cooldown across all tabs.
   */
  reportRateLimit(key, retryAfterMs = 0) {
    const bucket = this._getBucket(key);
    bucket.rateLimitHits += 1;
    bucket.successStreak = 0;
    bucket.effectiveLimit = Math.max(1, Math.floor(bucket.effectiveLimit / 2));

    const expBackoff = Math.min(15000, 1200 * Math.pow(2, Math.min(4, bucket.rateLimitHits - 1)));
    const parsedRetry = Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? Math.min(30000, retryAfterMs) : 0;
    const waitMs = Math.max(parsedRetry, expBackoff);
    bucket.cooldownUntil = Math.max(bucket.cooldownUntil, Date.now() + waitMs);
  }

  /**
   * Called on successful provider completion to smoothly ramp AIMD concurrency back to configured limit.
   */
  reportSuccess(key) {
    const bucket = this.buckets.get(key || "default");
    if (!bucket) return;
    bucket.successStreak += 1;
    if (bucket.effectiveLimit < bucket.limit && bucket.successStreak >= 3) {
      bucket.effectiveLimit = Math.min(bucket.limit, bucket.effectiveLimit + 1);
      bucket.successStreak = 0;
      if (bucket.effectiveLimit >= bucket.limit) {
        bucket.rateLimitHits = 0;
      }
      this._drain(bucket);
    } else if (bucket.effectiveLimit >= bucket.limit && bucket.rateLimitHits > 0 && bucket.successStreak >= 3) {
      bucket.rateLimitHits = 0;
    }
  }

  async acquire(key, { limit = 4, minIntervalMs = 0, tabId = null, ownerId = null, priority = "normal", signal = null } = {}) {
    if (signal?.aborted) throw createAbortError(signal);
    const bucket = this._getBucket(key, limit, minIntervalMs);
    const resolvedOwner = ownerId || `own_${this.nextOwnerSeq++}`;
    const targetQueue = priority === "high" ? bucket.highQueue : bucket.queue;

    if (bucket.inFlight >= bucket.effectiveLimit) {
      await new Promise((resolve, reject) => {
        const entry = { resolve, reject, tabId, ownerId: resolvedOwner, signal, onAbort: null };
        if (signal) {
          entry.onAbort = () => {
            const idx = targetQueue.indexOf(entry);
            if (idx >= 0) targetQueue.splice(idx, 1);
            reject(createAbortError(signal));
          };
          signal.addEventListener("abort", entry.onAbort, { once: true });
        }
        targetQueue.push(entry);
      });
    } else {
      bucket.inFlight += 1;
      bucket.activeOwners.set(resolvedOwner, { tabId, acquiredAt: Date.now() });
    }

    // Respect both per-service minimum dispatch interval and shared 429 cooldown.
    // Loop so any new 429 cooldown triggered while sleeping is also honored before dispatch.
    while (true) {
      if (signal?.aborted || !bucket.activeOwners.has(resolvedOwner)) {
        this.release(key, resolvedOwner);
        throw createAbortError(signal);
      }
      const now = Date.now();
      const intervalWait =
        bucket.minIntervalMs > 0 ? Math.max(0, bucket.lastDispatchAt + bucket.minIntervalMs - now) : 0;
      const cooldownWait = Math.max(0, bucket.cooldownUntil - now);
      const waitMs = Math.max(intervalWait, cooldownWait);
      if (waitMs <= 0) {
        if (bucket.minIntervalMs > 0) bucket.lastDispatchAt = now;
        break;
      }
      try {
        await abortableWait(waitMs, signal);
      } catch (err) {
        this.release(key, resolvedOwner);
        throw err;
      }
    }

    if (signal?.aborted || !bucket.activeOwners.has(resolvedOwner)) {
      this.release(key, resolvedOwner);
      throw createAbortError(signal);
    }

    return resolvedOwner;
  }

  release(key, ownerId) {
    const bucket = this.buckets.get(key || "default");
    if (!bucket) return;
    const existed = bucket.activeOwners.delete(ownerId);
    if (existed && bucket.inFlight > 0) {
      bucket.inFlight -= 1;
    }
    this._drain(bucket);
  }

  _drain(bucket) {
    while (bucket.inFlight < bucket.effectiveLimit && (bucket.highQueue.length > 0 || bucket.queue.length > 0)) {
      const next = bucket.highQueue.length > 0 ? bucket.highQueue.shift() : bucket.queue.shift();
      if (next.signal && next.onAbort) {
        next.signal.removeEventListener("abort", next.onAbort);
      }
      if (next.signal?.aborted) {
        next.reject(createAbortError(next.signal));
        continue;
      }
      bucket.inFlight += 1;
      bucket.activeOwners.set(next.ownerId, { tabId: next.tabId, acquiredAt: Date.now() });
      next.resolve();
    }
  }

  releaseTab(tabId) {
    if (!Number.isInteger(tabId)) return;
    const pruneQueue = (queue) => {
      const remaining = [];
      for (const item of queue) {
        if (item.tabId === tabId) {
          if (item.signal && item.onAbort) item.signal.removeEventListener("abort", item.onAbort);
          item.reject(new Error("Tab closed or navigated while waiting for permit"));
        } else {
          remaining.push(item);
        }
      }
      return remaining;
    };

    for (const bucket of this.buckets.values()) {
      bucket.highQueue = pruneQueue(bucket.highQueue);
      bucket.queue = pruneQueue(bucket.queue);

      let freed = 0;
      for (const [ownerId, meta] of bucket.activeOwners.entries()) {
        if (meta.tabId === tabId) {
          bucket.activeOwners.delete(ownerId);
          freed += 1;
        }
      }
      if (freed > 0) {
        bucket.inFlight = Math.max(0, bucket.inFlight - freed);
        this._drain(bucket);
      }
    }
  }

  snapshot() {
    const now = Date.now();
    return Array.from(this.buckets.values()).map((b) => ({
      key: b.key,
      limit: b.limit,
      effectiveLimit: b.effectiveLimit,
      inFlight: b.inFlight,
      waiting: b.highQueue.length + b.queue.length,
      highWaiting: b.highQueue.length,
      cooldownMs: Math.max(0, b.cooldownUntil - now),
    }));
  }
}
