/**
 * Cross-tab per-service concurrency permit gate & adaptive 429 AIMD rate limiter.
 * Supports two-tier priority queues with fairness, shared Retry-After cooldowns,
 * atomic pacing reservation, AbortSignal cancellation, and tab-lifecycle reclamation.
 */

const MAX_CONSECUTIVE_HIGH_DISPATCHES = 3;

export interface OwnerMeta {
  tabId: number | null;
  acquiredAt: number;
  abortWait: (() => void) | null;
}

interface QueueEntry {
  resolve: () => void;
  reject: (err: Error) => void;
  tabId: number | null;
  ownerId: string;
  signal: AbortSignal | null;
  onAbort: (() => void) | null;
}

interface PermitBucket {
  key: string;
  limit: number;
  effectiveLimit: number;
  minIntervalMs: number;
  cooldownUntil: number;
  rateLimitHits: number;
  successStreak: number;
  inFlight: number;
  lastDispatchAt: number;
  consecutiveHighDispatches: number;
  activeOwners: Map<string, OwnerMeta>;
  highQueue: QueueEntry[];
  queue: QueueEntry[];
}

export interface AcquireOptions {
  limit?: number;
  minIntervalMs?: number;
  tabId?: number | null;
  ownerId?: string | null;
  priority?: "high" | "normal";
  signal?: AbortSignal | null;
}

export interface PermitBucketSnapshot {
  key: string;
  limit: number;
  effectiveLimit: number;
  inFlight: number;
  waiting: number;
  highWaiting: number;
  cooldownMs: number;
}

function createAbortError(signal?: AbortSignal | null): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error(
    typeof signal?.reason === "string" && signal.reason ? signal.reason : "Translation cancelled",
  );
  err.name = "AbortError";
  return err;
}

function abortableWait(ms: number, signal?: AbortSignal | null, ownerMeta: OwnerMeta | null = null): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", onAbort);
      if (ownerMeta && ownerMeta.abortWait === onOwnerAbort) {
        ownerMeta.abortWait = null;
      }
    };
    const onAbort = () => {
      cleanup();
      reject(createAbortError(signal));
    };
    const onOwnerAbort = () => {
      cleanup();
      const err = new Error("Tab closed or navigated while waiting for permit");
      err.name = "AbortError";
      reject(err);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    if (ownerMeta) ownerMeta.abortWait = onOwnerAbort;
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

export class PermitGate {
  buckets: Map<string, PermitBucket>;
  nextOwnerSeq: number;

  constructor() {
    this.buckets = new Map();
    this.nextOwnerSeq = 1;
  }

  _getBucket(key?: string, limit?: number, minIntervalMs?: number): PermitBucket {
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
        consecutiveHighDispatches: 0,
        activeOwners: new Map(),
        highQueue: [],
        queue: [],
      };
      this.buckets.set(id, bucket);
    } else {
      if (limit !== undefined && Number.isFinite(limit) && limit >= 1) {
        const nextMax = Math.floor(limit);
        const prevEffective = bucket.effectiveLimit;
        bucket.limit = nextMax;
        if (bucket.effectiveLimit > nextMax || bucket.rateLimitHits === 0) {
          bucket.effectiveLimit = Math.min(bucket.effectiveLimit, nextMax);
          if (bucket.rateLimitHits === 0) bucket.effectiveLimit = nextMax;
        }
        if (bucket.effectiveLimit > prevEffective && (bucket.highQueue.length > 0 || bucket.queue.length > 0)) {
          this._drain(bucket);
        }
      }
      if (minIntervalMs !== undefined && Number.isFinite(minIntervalMs) && minIntervalMs >= 0) {
        bucket.minIntervalMs = minIntervalMs;
      }
    }
    return bucket;
  }

  reportRateLimit(key: string, retryAfterMs = 0): void {
    const bucket = this._getBucket(key);
    bucket.rateLimitHits += 1;
    bucket.successStreak = 0;
    bucket.effectiveLimit = Math.max(1, Math.floor(bucket.effectiveLimit / 2));

    const expBackoff = Math.min(15000, 1200 * Math.pow(2, Math.min(4, bucket.rateLimitHits - 1)));
    const parsedRetry = Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? Math.min(30000, retryAfterMs) : 0;
    const waitMs = Math.max(parsedRetry, expBackoff);
    bucket.cooldownUntil = Math.max(bucket.cooldownUntil, Date.now() + waitMs);
  }

  reportSuccess(key: string): void {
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

  async acquire(
    key: string,
    { limit = 4, minIntervalMs = 0, tabId = null, ownerId = null, priority = "normal", signal = null }: AcquireOptions = {},
  ): Promise<string> {
    if (signal?.aborted) throw createAbortError(signal);
    const bucket = this._getBucket(key, limit, minIntervalMs);
    const resolvedOwner = ownerId && !bucket.activeOwners.has(ownerId) ? ownerId : `own_${this.nextOwnerSeq++}`;
    const targetQueue = priority === "high" ? bucket.highQueue : bucket.queue;

    if (bucket.inFlight >= bucket.effectiveLimit || bucket.highQueue.length > 0 || bucket.queue.length > 0) {
      await new Promise<void>((resolve, reject) => {
        const entry: QueueEntry = { resolve, reject, tabId, ownerId: resolvedOwner, signal, onAbort: null };
        if (signal) {
          entry.onAbort = () => {
            const idx = targetQueue.indexOf(entry);
            if (idx >= 0) targetQueue.splice(idx, 1);
            reject(createAbortError(signal));
          };
          signal.addEventListener("abort", entry.onAbort, { once: true });
        }
        targetQueue.push(entry);
        this._drain(bucket);
      });
    } else {
      bucket.inFlight += 1;
      bucket.activeOwners.set(resolvedOwner, { tabId, acquiredAt: Date.now(), abortWait: null });
    }

    while (true) {
      const ownerMeta = bucket.activeOwners.get(resolvedOwner);
      if (signal?.aborted || !ownerMeta) {
        this.release(key, resolvedOwner);
        throw createAbortError(signal);
      }
      const now = Date.now();
      const cooldownWait = Math.max(0, bucket.cooldownUntil - now);
      if (cooldownWait > 0) {
        try {
          await abortableWait(cooldownWait, signal, ownerMeta);
        } catch (err) {
          this.release(key, resolvedOwner);
          throw err;
        }
        continue;
      }
      if (bucket.minIntervalMs > 0) {
        const prevDispatchAt = bucket.lastDispatchAt;
        const nextSlotAt = Math.max(now, prevDispatchAt + bucket.minIntervalMs);
        bucket.lastDispatchAt = nextSlotAt;
        const slotWait = nextSlotAt - now;
        if (slotWait > 0) {
          try {
            await abortableWait(slotWait, signal, ownerMeta);
          } catch (err) {
            if (bucket.lastDispatchAt === nextSlotAt) {
              bucket.lastDispatchAt = prevDispatchAt;
            }
            this.release(key, resolvedOwner);
            throw err;
          }
          if (bucket.cooldownUntil > Date.now()) continue;
        }
      }
      break;
    }

    if (signal?.aborted || !bucket.activeOwners.has(resolvedOwner)) {
      this.release(key, resolvedOwner);
      throw createAbortError(signal);
    }

    return resolvedOwner;
  }

  release(key: string, ownerId: string): void {
    const bucket = this.buckets.get(key || "default");
    if (!bucket) return;
    const meta = bucket.activeOwners.get(ownerId);
    const existed = bucket.activeOwners.delete(ownerId);
    if (meta?.abortWait) {
      try {
        meta.abortWait();
      } catch {}
    }
    if (existed && bucket.inFlight > 0) {
      bucket.inFlight -= 1;
    }
    this._drain(bucket);
  }

  _drain(bucket: PermitBucket): void {
    while (bucket.inFlight < bucket.effectiveLimit && (bucket.highQueue.length > 0 || bucket.queue.length > 0)) {
      let next: QueueEntry | undefined;
      let fromHigh = false;
      if (
        bucket.highQueue.length > 0 &&
        (bucket.queue.length === 0 || bucket.consecutiveHighDispatches < MAX_CONSECUTIVE_HIGH_DISPATCHES)
      ) {
        next = bucket.highQueue.shift();
        fromHigh = true;
      } else if (bucket.queue.length > 0) {
        next = bucket.queue.shift();
        fromHigh = false;
      } else {
        next = bucket.highQueue.shift();
        fromHigh = true;
      }
      if (!next) break;
      if (next.signal && next.onAbort) {
        next.signal.removeEventListener("abort", next.onAbort);
      }
      if (next.signal?.aborted) {
        next.reject(createAbortError(next.signal));
        continue;
      }
      bucket.consecutiveHighDispatches = fromHigh ? bucket.consecutiveHighDispatches + 1 : 0;
      bucket.inFlight += 1;
      bucket.activeOwners.set(next.ownerId, { tabId: next.tabId, acquiredAt: Date.now(), abortWait: null });
      next.resolve();
    }
  }

  releaseTab(tabId: number | null | undefined): void {
    if (typeof tabId !== "number" || !Number.isInteger(tabId)) return;
    const pruneQueue = (queue: QueueEntry[]): QueueEntry[] => {
      const remaining: QueueEntry[] = [];
      for (const item of queue) {
        if (item.tabId === tabId) {
          if (item.signal && item.onAbort) item.signal.removeEventListener("abort", item.onAbort);
          item.reject(Object.assign(new Error("Tab closed or navigated while waiting for permit"), { name: "AbortError" }));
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
          if (meta.abortWait) {
            try {
              meta.abortWait();
            } catch {}
          }
          freed += 1;
        }
      }
      if (freed > 0) {
        bucket.inFlight = Math.max(0, bucket.inFlight - freed);
        this._drain(bucket);
      }
    }
  }

  snapshot(): PermitBucketSnapshot[] {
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
