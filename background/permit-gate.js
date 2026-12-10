/**
 * Cross-tab per-service concurrency permit gate & minimum-interval rate limiter.
 * Automatically reclaims in-flight and queued slots when a tab navigates or closes.
 */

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
        queue: [],
      };
      this.buckets.set(id, bucket);
    } else {
      if (Number.isFinite(limit) && limit >= 1) bucket.limit = Math.floor(limit);
      if (Number.isFinite(minIntervalMs) && minIntervalMs >= 0) bucket.minIntervalMs = minIntervalMs;
    }
    return bucket;
  }

  async acquire(key, { limit = 4, minIntervalMs = 0, tabId = null, ownerId = null } = {}) {
    const bucket = this._getBucket(key, limit, minIntervalMs);
    const resolvedOwner = ownerId || `own_${this.nextOwnerSeq++}`;

    if (bucket.inFlight >= bucket.limit) {
      await new Promise((resolve, reject) => {
        bucket.queue.push({ resolve, reject, tabId, ownerId: resolvedOwner });
      });
    } else {
      bucket.inFlight += 1;
      bucket.activeOwners.set(resolvedOwner, { tabId, acquiredAt: Date.now() });
    }

    // Respect per-service minimum dispatch interval
    if (bucket.minIntervalMs > 0) {
      const now = Date.now();
      const waitMs = Math.max(0, bucket.lastDispatchAt + bucket.minIntervalMs - now);
      bucket.lastDispatchAt = now + waitMs;
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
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
    while (bucket.inFlight < bucket.limit && bucket.queue.length > 0) {
      const next = bucket.queue.shift();
      bucket.inFlight += 1;
      bucket.activeOwners.set(next.ownerId, { tabId: next.tabId, acquiredAt: Date.now() });
      next.resolve();
    }
  }

  releaseTab(tabId) {
    if (!Number.isInteger(tabId)) return;
    for (const bucket of this.buckets.values()) {
      const remaining = [];
      for (const item of bucket.queue) {
        if (item.tabId === tabId) {
          item.reject(new Error("Tab closed or navigated while waiting for permit"));
        } else {
          remaining.push(item);
        }
      }
      bucket.queue = remaining;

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
      waiting: b.queue.length,
    }));
  }
}
