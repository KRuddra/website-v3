import { getMonkeytypeApiKey } from "@/lib/env";
import type {
  TypingLeaderboardRank,
  TypingPersonalBest,
  TypingStats,
  TypingStreak,
  TypingTestDuration,
} from "@/types";

const BASE_URL = "https://api.monkeytype.com";
const REVALIDATE_SECONDS = 3600;
const REQUEST_TIMEOUT_MS = 5000;
const DURATIONS: TypingTestDuration[] = [15, 30, 60];

export const MONKEYTYPE_PROFILE_URL = "https://monkeytype.com/profile/Chrome0";
// Public identifier (not a secret), used to read the profile's leaderboard ranks.
export const MONKEYTYPE_UID = "G3OG75kHNxTzoPFxUdFCBMaHSqn1";

/** Durations Monkeytype keeps an all-time leaderboard for (there is no 30s board). */
export const LEADERBOARD_DURATIONS: readonly TypingTestDuration[] = [15, 60];

export function hasLeaderboard(seconds: TypingTestDuration): boolean {
  return LEADERBOARD_DURATIONS.includes(seconds);
}

export class MonkeytypeApiError extends Error {
  readonly status: number;
  readonly endpoint: string;

  constructor(status: number, endpoint: string, message?: string) {
    super(message ?? `Monkeytype request to ${endpoint} failed with status ${status}`);
    this.name = "MonkeytypeApiError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

interface ApiEnvelope<T> {
  message: string;
  data: T;
}

export interface RawPersonalBest {
  wpm: number;
  acc: number;
  raw: number;
  consistency: number;
  timestamp: number;
  language: string;
  punctuation: boolean;
  numbers: boolean;
}

// Monkeytype stores one personal best per test configuration. Only the
// standard setup counts here, so a punctuation or numbers run can't masquerade
// as the headline score.
export function isStandardTest(entry: RawPersonalBest): boolean {
  return entry.language === "english" && !entry.punctuation && !entry.numbers;
}

interface RawStats {
  completedTests: number;
  startedTests: number;
  timeTyping: number;
}

interface RawStreak {
  length: number;
  maxLength: number;
  lastResultTimestamp: number;
}

interface RawLeaderboardEntry {
  english?: { rank?: unknown; count?: unknown } | null;
}

// Every level may be absent or null depending on the profile's privacy settings.
interface RawProfile {
  allTimeLbs?: {
    time?: Partial<Record<string, RawLeaderboardEntry | null>> | null;
  } | null;
}

type LeaderboardRanks = Partial<Record<TypingTestDuration, TypingLeaderboardRank>>;

export async function request<T>(
  path: string,
  apiKey: string,
  revalidate: number = REVALIDATE_SECONDS,
): Promise<T> {
  // The explicit `revalidate` is what keeps these responses in Next's data cache even on a
  // `force-dynamic` page (as /phone is): do not add `cache: "no-store"` or a `fetchCache`
  // route option, or every page view becomes a Monkeytype request.
  // The timeout stops a hung upstream from holding a render open; it rejects with a TimeoutError.
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { Authorization: `ApeKey ${apiKey}` },
    next: { revalidate },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new MonkeytypeApiError(res.status, path);

  let body: ApiEnvelope<T>;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    throw new MonkeytypeApiError(
      res.status,
      path,
      `Monkeytype response from ${path} contained malformed JSON`,
    );
  }
  return body.data;
}

export function pickHighestWpm(entries: RawPersonalBest[]): RawPersonalBest | null {
  let best: RawPersonalBest | null = null;
  for (const entry of entries) {
    if (best === null || entry.wpm > best.wpm) best = entry;
  }
  return best;
}

async function getPersonalBest(
  seconds: TypingTestDuration,
  apiKey: string,
): Promise<TypingPersonalBest | null> {
  const path = `/users/personalBests?mode=time&mode2=${seconds}`;
  const entries = await request<RawPersonalBest[] | null>(path, apiKey);
  // `null` is how the API says "no personal best yet".
  if (entries === null) return null;
  if (!Array.isArray(entries)) {
    throw new MonkeytypeApiError(200, path, `Monkeytype response from ${path} was not a list`);
  }
  const best = pickHighestWpm(entries.filter(isStandardTest));
  if (!best) return null;
  return {
    seconds,
    wpm: best.wpm,
    accuracy: best.acc,
    raw: best.raw,
    consistency: best.consistency,
    achievedAt: best.timestamp,
    leaderboard: null,
  };
}

function getStats(apiKey: string): Promise<RawStats> {
  return request<RawStats>("/users/stats", apiKey);
}

async function getStreak(apiKey: string): Promise<TypingStreak> {
  const data = await request<RawStreak>("/users/streak", apiKey);
  return { current: data.length, longest: data.maxLength };
}

/** Returns a rank only when the raw board is sane; anything else counts as absent. */
export function parseLeaderboardRank(raw: unknown): TypingLeaderboardRank | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { rank, count } = raw as { rank?: unknown; count?: unknown };
  if (typeof rank !== "number" || typeof count !== "number") return null;
  if (!Number.isInteger(rank) || !Number.isInteger(count)) return null;
  if (rank < 1 || count < rank) return null;
  return { rank, totalEntrants: count };
}

async function getLeaderboardRanks(apiKey: string): Promise<LeaderboardRanks> {
  const data = await request<RawProfile | null>(
    `/users/${MONKEYTYPE_UID}/profile?isUid=true`,
    apiKey,
  );
  const ranks: LeaderboardRanks = {};
  for (const seconds of DURATIONS) {
    const board = parseLeaderboardRank(data?.allTimeLbs?.time?.[String(seconds)]?.english);
    if (board) ranks[seconds] = board;
  }
  return ranks;
}

/** Wraps a single promise so it settles instead of rejecting. */
export function settle<T>(promise: Promise<T>): Promise<PromiseSettledResult<T>> {
  return promise.then(
    (value) => ({ status: "fulfilled", value }) as const,
    (reason: unknown) => ({ status: "rejected", reason }) as const,
  );
}

function settledValue<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

/**
 * Safe-to-log description of a failure. Only our own errors are known to carry
 * no secrets in their message; for anything else (e.g. a fetch header error that
 * echoes the header value) just the error name is logged.
 */
export function describeError(reason: unknown): string {
  if (reason instanceof MonkeytypeApiError) return reason.message;
  if (reason instanceof Error) return reason.name;
  return "Unknown error";
}

function warnRejected(label: string, result: PromiseSettledResult<unknown>): void {
  if (result.status === "fulfilled") return;
  console.warn(`[monkeytype] ${label} failed:`, describeError(result.reason));
}

function firstApiError(results: PromiseSettledResult<unknown>[]): Error {
  for (const result of results) {
    if (result.status === "rejected" && result.reason instanceof MonkeytypeApiError) {
      return result.reason;
    }
  }
  return new MonkeytypeApiError(0, "*", "All Monkeytype requests failed");
}

export async function fetchTypingStats(): Promise<TypingStats | null> {
  const apiKey = getMonkeytypeApiKey();
  if (!apiKey) return null;

  const [pbResults, statsResult, streakResult, ranksResult] = await Promise.all([
    Promise.allSettled(DURATIONS.map((s) => getPersonalBest(s, apiKey))),
    settle(getStats(apiKey)),
    settle(getStreak(apiKey)),
    settle(getLeaderboardRanks(apiKey)),
  ]);

  DURATIONS.forEach((s, i) => {
    const result = pbResults[i];
    if (result) warnRejected(`personalBests ${s}s`, result);
  });
  warnRejected("stats", statsResult);
  warnRejected("streak", streakResult);
  warnRejected("leaderboard", ranksResult);

  // Ranks only decorate personal bests, so they don't count as "data" here:
  // if every real data call failed, the section has nothing to show.
  const dataResults: PromiseSettledResult<unknown>[] = [...pbResults, statsResult, streakResult];
  if (dataResults.every((r) => r.status === "rejected")) throw firstApiError(dataResults);

  const ranks = settledValue(ranksResult);
  const personalBests = pbResults
    .map(settledValue)
    .filter((pb): pb is TypingPersonalBest => pb !== null)
    .map((pb) => ({ ...pb, leaderboard: ranks?.[pb.seconds] ?? null }))
    .sort((a, b) => a.seconds - b.seconds);
  const stats = settledValue(statsResult);

  return {
    personalBests,
    completedTests: stats?.completedTests ?? null,
    startedTests: stats?.startedTests ?? null,
    timeTypingSeconds: stats?.timeTyping ?? null,
    streak: settledValue(streakResult),
    profileUrl: MONKEYTYPE_PROFILE_URL,
  };
}

export function formatWpm(n: number): string {
  return String(Math.round(n));
}

export function formatAccuracy(n: number): string {
  return `${n.toFixed(1)}%`;
}

export function formatTimeTyping(seconds: number): string {
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const hours = seconds / 3600;
  if (hours >= 100) return `${Math.round(hours)} h`;
  return `${hours.toFixed(1)} h`;
}

export function formatTestCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function formatRank(rank: number): string {
  return `#${rank.toLocaleString("en-US")}`;
}

const MIN_TOP_PERCENT = 0.1;

export function formatTopPercent(rank: number, totalEntrants: number): string {
  if (!Number.isFinite(rank) || !Number.isFinite(totalEntrants)) return "top 100.0%";
  if (totalEntrants <= 0 || rank > totalEntrants) return "top 100.0%";
  const percent = Math.max(MIN_TOP_PERCENT, (rank / totalEntrants) * 100);
  return `top ${percent.toFixed(1)}%`;
}

const achievedAtFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatAchievedAt(ms: number): string {
  return achievedAtFormatter.format(new Date(ms));
}
