import { getMonkeytypeApiKey } from "@/lib/env";
import {
  MONKEYTYPE_PROFILE_URL,
  MONKEYTYPE_UID,
  MonkeytypeApiError,
  describeError,
  isStandardTest,
  parseLeaderboardRank,
  pickHighestWpm,
  request,
  settle,
  type RawPersonalBest,
} from "@/lib/monkeytype";
import { sanitiseText } from "@/lib/sanitiseText";
import type {
  AppActivity,
  AppLastTest,
  AppLeaderboardRank,
  AppLeaderboards,
  AppPb,
  AppPersonalBests,
  AppProfile,
  AppStats,
  MonkeytypeAppData,
  PbTimeMode2,
  PbWordsMode2,
} from "@/types/monkeytypeApp";

const PROFILE_PATH = `/users/${MONKEYTYPE_UID}/profile?isUid=true`;
const ACTIVITY_PATH = "/users/currentTestActivity";
const LAST_TEST_PATH = "/results/last";
const PROFILE_REVALIDATE_SECONDS = 3600;
const ACTIVITY_REVALIDATE_SECONDS = 3600;
const LAST_TEST_REVALIDATE_SECONDS = 1800;

const MIN_TIMESTAMP_MS = 1.5e12; // 2017
const DAY_MS = 86_400_000;
const MAX_NAME_LENGTH = 32;
export const ACTIVITY_DAYS = 372;
const MAX_SERIES_LENGTH = 600;
const MODE_PATTERN = /^[a-z0-9_-]{1,16}$/;

const TIME_BUCKETS: readonly PbTimeMode2[] = ["15", "30", "60", "120"];
const WORDS_BUCKETS: readonly PbWordsMode2[] = ["10", "25", "50", "100"];

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A finite number within [min, max], otherwise null. */
function num(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value >= min && value <= max ? value : null;
}

function int(value: unknown, min: number, max: number): number | null {
  const n = num(value, min, max);
  return n !== null && Number.isInteger(n) ? n : null;
}

/** Millisecond timestamp between 2017 and one day from `now`. */
function timestamp(value: unknown, now: number): number | null {
  return num(value, MIN_TIMESTAMP_MS, now + DAY_MS);
}

// ---------------------------------------------------------------------------
// XP to level
// ---------------------------------------------------------------------------

export interface LevelInfo {
  level: number;
  /** 0..1 through the current level. */
  levelProgress: number;
  /** XP span of the current level. */
  xpForNextLevel: number;
}

// Verified against monkeytypegame/monkeytype (master), frontend/src/ts/utils/levels.ts:
// getLevelFromTotalXp, getLevelMaxXp, getTotalXpToReachLevel and getXpDetails.
function levelFromTotalXp(xp: number): number {
  return Math.floor((Math.sqrt(392 * xp + 22801) - 53) / 98);
}

function levelMaxXp(level: number): number {
  return 49 * (level - 1) + 100;
}

function totalXpToReachLevel(level: number): number {
  return (49 * level ** 2 + 53 * level - 102) / 2;
}

export function xpToLevel(xp: number): LevelInfo {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  const level = levelFromTotalXp(safeXp);
  const span = levelMaxXp(level);
  const progress = (safeXp - totalXpToReachLevel(level)) / span;
  return { level, levelProgress: Math.min(1, Math.max(0, progress)), xpForNextLevel: span };
}

// ---------------------------------------------------------------------------
// Parsers (pure; unknown in, validated section or null out)
// ---------------------------------------------------------------------------

/** Cleans a user-generated name for layout and spoofing; null when nothing is left. */
export function parseName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = Array.from(sanitiseText(raw)).slice(0, MAX_NAME_LENGTH).join("").trim();
  return cleaned === "" ? null : cleaned;
}

/** Identity and progression. Name and xp are required: without them there is no profile. */
export function parseProfile(raw: unknown, now: number): AppProfile | null {
  if (!isRecord(raw)) return null;
  const name = parseName(raw.name);
  const xp = num(raw.xp, 0, 1e9);
  if (name === null || xp === null) return null;
  return {
    name,
    joinedAt: timestamp(raw.addedAt, now),
    xp,
    ...xpToLevel(xp),
    currentStreak: int(raw.streak, 0, 10_000),
    bestStreak: int(raw.maxStreak, 0, 10_000),
  };
}

export function parseStats(raw: unknown): AppStats | null {
  if (!isRecord(raw) || !isRecord(raw.typingStats)) return null;
  const { startedTests, completedTests, timeTyping } = raw.typingStats;
  const started = int(startedTests, 0, 1e8);
  const completed = int(completedTests, 0, 1e8);
  const timeTypingSeconds = num(timeTyping, 0, 1e9);
  if (started === null || completed === null || timeTypingSeconds === null) return null;
  return { started, completed, timeTypingSeconds };
}

/** A single personal-best entry with every number validated; null when any is unusable. */
export function parsePersonalBestEntry(raw: unknown, now: number): RawPersonalBest | null {
  if (!isRecord(raw)) return null;
  const wpm = num(raw.wpm, 0, 400);
  const acc = num(raw.acc, 0, 100);
  const rawWpm = num(raw.raw, 0, 400);
  const consistency = num(raw.consistency, 0, 100);
  const ts = timestamp(raw.timestamp, now);
  if (wpm === null || acc === null || rawWpm === null || consistency === null || ts === null) {
    return null;
  }
  if (typeof raw.language !== "string") return null;
  if (typeof raw.punctuation !== "boolean" || typeof raw.numbers !== "boolean") return null;
  return {
    wpm,
    acc,
    raw: rawWpm,
    consistency,
    timestamp: ts,
    language: raw.language,
    punctuation: raw.punctuation,
    numbers: raw.numbers,
  };
}

/** Highest standard-test (english, no punctuation, no numbers) entry of a bucket, or null. */
export function parsePersonalBestBucket(raw: unknown, now: number): AppPb | null {
  if (!Array.isArray(raw)) return null;
  const valid = raw
    .map((entry) => parsePersonalBestEntry(entry, now))
    .filter((entry): entry is RawPersonalBest => entry !== null);
  const best = pickHighestWpm(valid.filter(isStandardTest));
  if (!best) return null;
  return {
    wpm: best.wpm,
    accuracy: best.acc,
    raw: best.raw,
    consistency: best.consistency,
    achievedAt: best.timestamp,
  };
}

function bucketRecord<K extends string>(
  keys: readonly K[],
  source: unknown,
  now: number,
): Record<K, AppPb | null> {
  const group = isRecord(source) ? source : {};
  const out = {} as Record<K, AppPb | null>;
  for (const key of keys) out[key] = parsePersonalBestBucket(group[key], now);
  return out;
}

/** Takes a profile body; null when the profile has no personalBests object (privacy). */
export function parsePersonalBests(raw: unknown, now: number): AppPersonalBests | null {
  if (!isRecord(raw) || !isRecord(raw.personalBests)) return null;
  return {
    time: bucketRecord(TIME_BUCKETS, raw.personalBests.time, now),
    words: bucketRecord(WORDS_BUCKETS, raw.personalBests.words, now),
  };
}

function toAppRank(raw: unknown): AppLeaderboardRank | null {
  const rank = parseLeaderboardRank(raw);
  return rank ? { rank: rank.rank, total: rank.totalEntrants } : null;
}

/** Takes a profile body; null when it carries no allTimeLbs object. */
export function parseLeaderboards(raw: unknown): AppLeaderboards | null {
  if (!isRecord(raw) || !isRecord(raw.allTimeLbs)) return null;
  const time = isRecord(raw.allTimeLbs.time) ? raw.allTimeLbs.time : {};
  const english = (key: string): unknown => {
    const board = time[key];
    return isRecord(board) ? board.english : undefined;
  };
  return { "15": toAppRank(english("15")), "60": toAppRank(english("60")) };
}

export function parseActivity(raw: unknown, now: number): AppActivity | null {
  if (!isRecord(raw)) return null;
  const lastDay = int(raw.lastDay, MIN_TIMESTAMP_MS, now + DAY_MS);
  if (lastDay === null || lastDay % DAY_MS !== 0) return null;
  const source = raw.testsByDays;
  if (!Array.isArray(source) || source.length !== ACTIVITY_DAYS) return null;

  const days: (number | null)[] = [];
  let total = 0;
  for (const entry of source as unknown[]) {
    if (entry === null) {
      days.push(null);
      continue;
    }
    const count = int(entry, 0, 10_000);
    if (count === null) return null;
    days.push(count === 0 ? null : count);
    total += count;
  }
  return { lastDay, days, total };
}

function parseMode(value: unknown): string | null {
  return typeof value === "string" && MODE_PATTERN.test(value) ? value : null;
}

function parseChars(raw: unknown): AppLastTest["chars"] {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const [correct, incorrect, extra, missed] = (raw as unknown[]).map((v) => int(v, 0, 1e6));
  if (correct === null || incorrect === null || extra === null || missed === null) return null;
  if (correct === undefined || incorrect === undefined) return null;
  if (extra === undefined || missed === undefined) return null;
  return { correct, incorrect, extra, missed };
}

function parseSeriesArray(raw: unknown, max: number): number[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_SERIES_LENGTH) return null;
  const out: number[] = [];
  for (const v of raw as unknown[]) {
    const n = num(v, 0, max);
    if (n === null) return null;
    out.push(n);
  }
  return out;
}

export function parseSeries(raw: unknown): AppLastTest["series"] {
  if (!isRecord(raw)) return null;
  const wpm = parseSeriesArray(raw.wpm, 2000);
  const burst = parseSeriesArray(raw.burst, 2000);
  const err = parseSeriesArray(raw.err, 1000);
  if (wpm === null || burst === null || err === null) return null;
  if (wpm.length !== burst.length || wpm.length !== err.length) return null;
  return { wpm, burst, err };
}

export function parseLastTest(raw: unknown, now: number): AppLastTest | null {
  if (!isRecord(raw)) return null;
  const mode = parseMode(raw.mode);
  const mode2 = parseMode(typeof raw.mode2 === "number" ? String(raw.mode2) : raw.mode2);
  const wpm = num(raw.wpm, 0, 400);
  const rawWpm = num(raw.rawWpm, 0, 400);
  const accuracy = num(raw.acc, 0, 100);
  const durationSeconds = num(raw.testDuration, 0, 7200);
  const ts = timestamp(raw.timestamp, now);
  if (mode === null || mode2 === null || wpm === null || rawWpm === null) return null;
  if (accuracy === null || durationSeconds === null || ts === null) return null;
  return {
    mode,
    mode2,
    wpm,
    raw: rawWpm,
    accuracy,
    consistency: num(raw.consistency, 0, 100),
    chars: parseChars(raw.charStats),
    durationSeconds,
    timestamp: ts,
    series: parseSeries(raw.chartData),
  };
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

function warnFailed(label: string, reason: unknown): void {
  console.warn(`[monkeytype] app ${label} failed:`, describeError(reason));
}

function malformed(path: string): MonkeytypeApiError {
  return new MonkeytypeApiError(200, path, `Monkeytype response from ${path} malformed`);
}

/** Runs the parser on a settled result; a rejection or a null parse is logged and yields null. */
function sectionFrom<T>(
  label: string,
  path: string,
  result: PromiseSettledResult<unknown>,
  parse: (raw: unknown) => T | null,
): T | null {
  if (result.status === "rejected") {
    warnFailed(label, result.reason);
    return null;
  }
  const parsed = parse(result.value);
  if (parsed === null) warnFailed(label, malformed(path));
  return parsed;
}

/** Never rejects: failures become `unavailable` or null sections. */
export async function fetchMonkeytypeApp(): Promise<MonkeytypeAppData> {
  const apiKey = getMonkeytypeApiKey();
  if (!apiKey) return { status: "unavailable", reason: "no-key" };
  const now = Date.now();

  const [profileResult, activityResult, lastResult] = await Promise.all([
    settle(request<unknown>(PROFILE_PATH, apiKey, PROFILE_REVALIDATE_SECONDS)),
    settle(request<unknown>(ACTIVITY_PATH, apiKey, ACTIVITY_REVALIDATE_SECONDS)),
    settle(request<unknown>(LAST_TEST_PATH, apiKey, LAST_TEST_REVALIDATE_SECONDS)),
  ]);

  const profile = sectionFrom("profile", PROFILE_PATH, profileResult, (raw) =>
    parseProfile(raw, now),
  );
  if (profile === null || profileResult.status === "rejected") {
    return { status: "unavailable", reason: "upstream" };
  }
  const body = profileResult.value;

  return {
    status: "ok",
    profile,
    stats: parseStats(body),
    personalBests: parsePersonalBests(body, now),
    leaderboards: parseLeaderboards(body),
    activity: sectionFrom("activity", ACTIVITY_PATH, activityResult, (raw) =>
      parseActivity(raw, now),
    ),
    lastTest: sectionFrom("last test", LAST_TEST_PATH, lastResult, (raw) =>
      parseLastTest(raw, now),
    ),
    profileUrl: MONKEYTYPE_PROFILE_URL,
  };
}
