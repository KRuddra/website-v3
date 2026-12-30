import { MAX_TRACKED_VISITORS, WINDOW_MS } from "@/lib/chatRateLimit";

/**
 * One successful action per visitor per window (the guestbook: one published entry a day).
 * A visitor reserves the pass before the slow work. While the work runs the pass is "held"; the
 * caller then either gives it back (`release`, when nothing was stored) or marks it used (`markUsed`,
 * after a success). A refused or failed post can be retried, while two posts at once cannot both get through.
 *
 * Honest limits: like the rate limiter this lives in one server instance's memory, so it is
 * best-effort. A cold start or a second instance forgets who has posted.
 */
export interface DailyPass {
  /** Takes the visitor's pass for this window, or says why not. */
  reserve(visitor: string, nowMs: number): PassDecision;
  /** Gives the pass back after an attempt that definitely stored nothing. Does nothing to a pass already used. */
  release(visitor: string): void;
  /** Marks the held pass as used for the rest of the window, after a successful post. */
  markUsed(visitor: string): void;
}

/**
 * Why a reservation was refused:
 * - `held`: another request of the same visitor is still running;
 * - `used`: a post already succeeded in this window;
 * - `full`: the table of tracked visitors is full.
 */
export type PassRefusal = "held" | "used" | "full";

export type PassDecision = { allowed: true } | { allowed: false; reason: PassRefusal; retryAfterSeconds: number };

export interface DailyPassOptions {
  windowMs?: number;
  maxVisitors?: number;
}

interface Pass {
  resetAt: number;
  used: boolean;
}

function refused(reason: PassRefusal, resetAt: number, nowMs: number): PassDecision {
  return { allowed: false, reason, retryAfterSeconds: Math.max(1, Math.ceil((resetAt - nowMs) / 1000)) };
}

export function createDailyPass(options: DailyPassOptions = {}): DailyPass {
  const windowMs = options.windowMs ?? WINDOW_MS;
  const maxVisitors = options.maxVisitors ?? MAX_TRACKED_VISITORS;
  // Insertion order is start order and every window has the same length, so the oldest is first.
  // Marking a pass used changes the entry in place, so the order stays.
  const passes = new Map<string, Pass>();

  function pruneExpired(nowMs: number): void {
    for (const [visitor, pass] of passes) {
      if (pass.resetAt > nowMs) return;
      passes.delete(visitor);
    }
  }

  function reserve(visitor: string, nowMs: number): PassDecision {
    pruneExpired(nowMs);
    const existing = passes.get(visitor);
    if (existing) return refused(existing.used ? "used" : "held", existing.resetAt, nowMs);
    if (passes.size >= maxVisitors) {
      const oldest = passes.values().next().value;
      return refused("full", oldest?.resetAt ?? nowMs + windowMs, nowMs);
    }
    passes.set(visitor, { resetAt: nowMs + windowMs, used: false });
    return { allowed: true };
  }

  function release(visitor: string): void {
    if (passes.get(visitor)?.used === false) passes.delete(visitor);
  }

  function markUsed(visitor: string): void {
    const pass = passes.get(visitor);
    if (pass) pass.used = true;
  }

  return { reserve, release, markUsed };
}
