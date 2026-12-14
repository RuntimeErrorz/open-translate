/**
 * Cross-tab per-service concurrency permit gate & minimum-interval rate limiter.
 * Supports:
 * - Two-tier priority queues ("high" for interactive hover/selection/input vs "normal" for page batches)
 * - Instant AbortSignal cancellation while queued or waiting for minIntervalMs pacing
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

  _getBucket(key, limit = 4, minIntervalMs = 0) {
    const id = key || "default";
    let bucket = this.buckets.get(id);
    if (!bucket) {
      bucket = {
        key: id,
        limit: Math.max(1, Number(limit) || 4),
        minIntervalMs: Math.max(0, Number(minIntervalMs) || 0),
        inFlight: 0,
        lastDispatchAt: 0,
        activeOwners: new Map(),
        highQueue: [],
        queue: [],
      };
      this.buckets.set(id, bucket);
    } else {
      if (Number.isFinite(limit) && limit >= 1) bucket.limit = Math.floor(limit);
      if (Number.isFinite(minIntervalMs) && minIntervalMs >= 0) bucket.minIntervalMs = minIntervalMs;
    }
    return bucket;
  }

  async acquire(key, { limit = 4, minIntervalMs = 0, tabId = null, ownerId = null, priority = "normal", signal = null } = {}) {
    if (signal?.aborted) throw createAbortError(signal);
    const bucket = this._getBucket(key, limit, minIntervalMs);
    const resolvedOwner = ownerId || `own_${this.nextOwnerSeq++}`;
    const targetQueue = priority === "high" ? bucket.highQueue : bucket.queue;

    if (bucket.inFlight >= bucket.limit) {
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

    // Respect per-service minimum dispatch interval (abortable, releasing slot cleanly if cancelled)
    if (bucket.minIntervalMs > 0) {
      const now = Date.now();
      const waitMs = Math.max(0, bucket.lastDispatchAt + bucket.minIntervalMs - now);
      bucket.lastDispatchAt = now + waitMs;
      if (waitMs > 0) {
        try {
          await abortableWait(waitMs, signal);
        } catch (err) {
          this.release(key, resolvedOwner);
          throw err;
        }
      }
    }

    if (signal?.aborted) {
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
    while (bucket.inFlight < bucket.limit && (bucket.highQueue.length > 0 || bucket.queue.length > 0)) {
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
    return Array.from(this.buckets.values()).map((b) => ({
      key: b.key,
      limit: b.limit,
      inFlight: b.inFlight,
      waiting: b.highQueue.length + b.queue.length,
      highWaiting: b.highQueue.length,
    }));
  }
}
