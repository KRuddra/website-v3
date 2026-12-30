/**
 * In-memory rate limit for POST /api/claude/chat: a fixed 24 hour window per visitor and one for the
 * whole site. Pure apart from its own maps: the clock is passed in, so tests need no timers.
 *
 * Honest limits: the counters live in the memory of one server instance. On a serverless host each
 * cold start, and each parallel instance, has its own counters, so this is best-effort protection
 * against a runaway client, not a hard budget. The provider's own free-tier quota
 * is the real ceiling.
 */

export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const PER_VISITOR_LIMIT = 20;
export const TOTAL_LIMIT = 300;
export const MAX_TRACKED_VISITORS = 5_000;

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface ChatRateLimiter {
  /** Counts one request for `visitor` at `nowMs` when allowed. A refused request counts for nothing. */
  check(visitor: string, nowMs: number): RateDecision;
}

export interface RateLimitOptions {
  perVisitor?: number;
  total?: number;
  maxVisitors?: number;
  windowMs?: number;
}

interface Window {
  count: number;
  resetAt: number;
}

function refused(resetAt: number, nowMs: number): RateDecision {
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((resetAt - nowMs) / 1000)) };
}

/** The same limiter under a neutral name, for the guestbook (which passes its own limits). */
export type RateLimiter = ChatRateLimiter;

export function createChatRateLimiter(options: RateLimitOptions = {}): ChatRateLimiter {
  const perVisitor = options.perVisitor ?? PER_VISITOR_LIMIT;
  const total = options.total ?? TOTAL_LIMIT;
  const maxVisitors = options.maxVisitors ?? MAX_TRACKED_VISITORS;
  const windowMs = options.windowMs ?? WINDOW_MS;

  // Insertion order is start order, and every window has the same length, so the oldest entry
  // is always first and pruning only has to look at the front of the map.
  const visitors = new Map<string, Window>();
  let site: Window = { count: 0, resetAt: 0 };

  function pruneExpired(nowMs: number): void {
    for (const [key, window] of visitors) {
      if (window.resetAt > nowMs) return;
      visitors.delete(key);
    }
  }

  function currentSite(nowMs: number): Window {
    if (site.resetAt <= nowMs) site = { count: 0, resetAt: nowMs + windowMs };
    return site;
  }

  function check(visitor: string, nowMs: number): RateDecision {
    pruneExpired(nowMs);
    const siteWindow = currentSite(nowMs);
    const own = visitors.get(visitor);

    if (own && own.count >= perVisitor) return refused(own.resetAt, nowMs);
    if (siteWindow.count >= total) return refused(siteWindow.resetAt, nowMs);
    if (!own && visitors.size >= maxVisitors) {
      const oldest = visitors.values().next().value;
      return refused(oldest ? oldest.resetAt : nowMs + windowMs, nowMs);
    }

    if (own) own.count += 1;
    else visitors.set(visitor, { count: 1, resetAt: nowMs + windowMs });
    siteWindow.count += 1;
    return { allowed: true };
  }

  return { check };
}

/** The chat's limiter with every limit explicit; the guestbook uses this one. */
export const createRateLimiter: (options?: RateLimitOptions) => RateLimiter = createChatRateLimiter;
