// Pure presentation helpers for the Monkeytype phone app. No clock access: callers pass `now`.

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Time typing the way Monkeytype shows it: hh:mm:ss (hours may exceed two digits). */
export function formatClockDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(safe % 60)}`;
}

function ordinalSuffix(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return "th";
  switch (n % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

/** 19867 -> "19,867th". */
export function formatOrdinalRank(rank: number): string {
  const n = Math.max(0, Math.floor(rank));
  return `${n.toLocaleString("en-US")}${ordinalSuffix(n)}`;
}

const RELATIVE_UNITS: ReadonlyArray<readonly [string, number]> = [
  ["year", 365 * 86_400],
  ["month", 30 * 86_400],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "just now", "5 minutes ago", "1 day ago". Future timestamps count as "just now". */
export function formatRelativeTime(timestampMs: number, now: number): string {
  const seconds = Math.floor((now - timestampMs) / 1000);
  if (!Number.isFinite(seconds) || seconds < 60) return "just now";
  for (const [unit, size] of RELATIVE_UNITS) {
    if (seconds < size) continue;
    const count = Math.floor(seconds / size);
    return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  }
  return "just now";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "28 Mar 2025" in UTC. */
export function formatJoinDate(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ""} ${date.getUTCFullYear()}`;
}

// ---------------------------------------------------------------------------
// Heatmap
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

export interface HeatmapCell {
  /** UTC midnight of the cell's day, milliseconds since epoch. */
  dateMs: number;
  /** null when no tests were taken. */
  count: number | null;
}

/** A week column has 7 slots; null pads days outside the data range. */
export type HeatmapWeek = (HeatmapCell | null)[];

/**
 * Splits daily values (oldest first, the last one falling on `lastDayMs`) into week columns.
 * The final column ends on `lastDayMs`'s weekday and is padded with nulls after it; the first
 * is padded before the first day. `firstDayOfWeek` is 0 (Sunday) or 1 (Monday).
 */
export function splitIntoWeeks(
  days: ReadonlyArray<number | null>,
  lastDayMs: number,
  firstDayOfWeek: 0 | 1 = 0,
): HeatmapWeek[] {
  if (days.length === 0) return [];
  const firstDayMs = lastDayMs - (days.length - 1) * DAY_MS;
  const leading = (new Date(firstDayMs).getUTCDay() - firstDayOfWeek + 7) % 7;
  const weeks: HeatmapWeek[] = [];
  days.forEach((count, i) => {
    const slot = (leading + i) % 7;
    // The first day opens a column even when it falls mid-week; later columns open on slot 0.
    if (slot === 0 || i === 0) weeks.push(new Array<HeatmapCell | null>(7).fill(null));
    const week = weeks[weeks.length - 1];
    if (week) week[slot] = { dateMs: firstDayMs + i * DAY_MS, count };
  });
  return weeks;
}

/** Day counts at which the heatmap steps up: 1-4, 5-9, 10-19, then 20 or more tests. */
export const HEATMAP_STEP_STARTS: readonly [number, number, number, number] = [1, 5, 10, 20];

/** 0 (no tests) .. 4 (20 or more) using the fixed steps of the design, not the data's own range. */
export function heatmapStep(count: number | null): 0 | 1 | 2 | 3 | 4 {
  if (count === null || !(count >= HEATMAP_STEP_STARTS[0])) return 0;
  if (count >= HEATMAP_STEP_STARTS[3]) return 4;
  if (count >= HEATMAP_STEP_STARTS[2]) return 3;
  if (count >= HEATMAP_STEP_STARTS[1]) return 2;
  return 1;
}

/** "96%": whole percent, as the app shows accuracy in its cards. */
export function formatWholePercent(n: number): string {
  return `${Math.round(Number.isFinite(n) ? n : 0)}%`;
}

/** "1 day", "12 days"; "-" when unknown. */
export function formatStreakDays(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "-";
  const n = Math.max(0, Math.floor(days));
  return `${n} ${n === 1 ? "day" : "days"}`;
}

const MIN_LEADERBOARD_PERCENT = 0.01;

/** "top 3.64%" (two decimals, like the site). null when rank or total make no sense. */
export function formatLeaderboardPercent(rank: number, total: number): string | null {
  if (!Number.isFinite(rank) || !Number.isFinite(total)) return null;
  if (rank < 1 || total <= 0 || rank > total) return null;
  return `top ${Math.max(MIN_LEADERBOARD_PERCENT, (rank / total) * 100).toFixed(2)}%`;
}

/** XP earned inside the current level, and the level's span. null when the span is unknown. */
export function levelXp(levelProgress: number, xpForNextLevel: number): { current: number; total: number } | null {
  if (!(xpForNextLevel > 0) || !Number.isFinite(levelProgress)) return null;
  const total = Math.round(xpForNextLevel);
  const current = Math.min(total, Math.max(0, Math.round(levelProgress * total)));
  return { current, total };
}

/** "648 / 5,000 xp". */
export function formatXpCaption(current: number, total: number): string {
  return `${current.toLocaleString("en-US")} / ${total.toLocaleString("en-US")} xp`;
}

/** The time of the last test: relative once `now` is known, otherwise the absolute date (the same on server and client). */
export function formatLastTestTime(timestampMs: number, now: number | null): string {
  if (now === null) return formatJoinDate(timestampMs);
  return formatRelativeTime(timestampMs, now);
}
