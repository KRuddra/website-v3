import { LANYARD_REST_BASE, LanyardError, parseLanyardResponse, toPresenceView } from "@/lib/lanyard";
import type { DiscordPresence } from "@/types/discord";

/** Time between polls while polling is the transport (the socket is down) and the tab is visible. */
export const POLL_INTERVAL_MS = 30_000;
/** A request that takes longer than this is abandoned and counted as a failed poll. */
export const REQUEST_TIMEOUT_MS = 10_000;
/** Failed polls in a row after which shown data is no longer trusted (about 90 seconds of polling). */
export const MAX_FAILED_POLLS = 3;

/**
 * Loading and unreachable look the same: no status is claimed, nothing live is shown.
 * Server-rendered and first client state.
 */
export const UNKNOWN_PRESENCE: DiscordPresence = {
  status: "unknown",
  platforms: { desktop: false, mobile: false, web: false },
  badges: [],
  fetchedAt: 0,
};

/** Result of one fetch or push: a validated view, or the reason nothing usable came back. */
export type PresenceOutcome = { ok: true; presence: DiscordPresence } | { ok: false; reason: string };

export function failed(reason: string): PresenceOutcome {
  return { ok: false, reason };
}

export function describeFailure(error: unknown): string {
  if (error instanceof LanyardError) return error.message;
  return error instanceof Error ? `${error.name}: ${error.message}` : "request failed";
}

export function presenceUrl(userId: string): string {
  return `${LANYARD_REST_BASE}/${userId}`;
}

const warned = new Set<string>();

/**
 * Log the optional parts Lanyard sent malformed (and we dropped), once per distinct
 * message and only in development, so a bad field is findable without filling the console.
 */
export function reportWarnings(warnings: readonly string[]): void {
  if (process.env.NODE_ENV !== "development") return;
  for (const warning of warnings) {
    if (warned.has(warning)) continue;
    warned.add(warning);
    console.warn(`[discord] lanyard data: ${warning}`);
  }
}

/** Fetch and validate once. Never throws: every failure comes back as `{ ok: false }`. */
export async function requestPresence(
  userId: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<PresenceOutcome> {
  try {
    const res = await fetchImpl(presenceUrl(userId), {
      signal,
      cache: "no-store",
      credentials: "omit",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return failed(`HTTP ${res.status}`);
    const data = parseLanyardResponse(await res.json());
    reportWarnings(data.warnings);
    return { ok: true, presence: toPresenceView(data, now()) };
  } catch (error) {
    return failed(describeFailure(error));
  }
}

function samePresence(a: DiscordPresence, b: DiscordPresence): boolean {
  const { fetchedAt: _a, ...restA } = a;
  const { fetchedAt: _b, ...restB } = b;
  void _a;
  void _b;
  return JSON.stringify(restA) === JSON.stringify(restB);
}

/**
 * Next screen state after a fetch or push. A failed one keeps the last good value;
 * only a valid one replaces it. An unchanged value returns the same object so React
 * skips the render.
 */
export function nextPresence(current: DiscordPresence, outcome: PresenceOutcome): DiscordPresence {
  if (!outcome.ok) return current;
  return samePresence(current, outcome.presence) ? current : outcome.presence;
}

/** Running count of failures in a row; any good result resets it. */
export function nextFailureCount(count: number, outcome: PresenceOutcome): number {
  return outcome.ok ? 0 : count + 1;
}

/** After too many failures in a row the screen stops claiming a status it can no longer check. */
export function dropStale(current: DiscordPresence, failures: number): DiscordPresence {
  if (failures < MAX_FAILED_POLLS) return current;
  return current.status === "unknown" ? current : UNKNOWN_PRESENCE;
}
