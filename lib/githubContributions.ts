import { socialLinks } from "@/lib/data";
import { getGithubToken } from "@/lib/env";
import { GITHUB_GRID, githubCell } from "@/lib/phoneLayout";
import type { GithubCell, GithubCellLevel } from "@/types/phone";

const GRAPHQL_URL = "https://api.github.com/graphql";
const REQUEST_TIMEOUT_MS = 8000;
const USER_AGENT = "website-v2-github-widget";
const LOG_PREFIX = "[github]";

/** The login is only ever sent as this variable, never written into the query text. */
const QUERY = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
            weekday
          }
        }
      }
    }
  }
}`;

/** GitHub's username rules: 1-39 letters, digits or single hyphens, no hyphen at either end. */
const LOGIN_PATTERN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const GITHUB_HOSTS = ["github.com", "www.github.com"];

const LEVEL_BY_ENUM = new Map<string, GithubCellLevel>([
  ["NONE", "none"],
  ["FIRST_QUARTILE", "low"],
  ["SECOND_QUARTILE", "medium"],
  ["THIRD_QUARTILE", "high"],
  ["FOURTH_QUARTILE", "highest"],
]);

const MAX_DAYS_PER_WEEK = 7;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A failed GitHub exchange. `label` is a fixed phrase, so the message is always safe to log. */
export class GithubApiError extends Error {
  readonly status: number;
  readonly label: string;

  constructor(status: number, label: string) {
    super(`GitHub contributions: ${label} (status ${status})`);
    this.name = "GithubApiError";
    this.status = status;
    this.label = label;
  }
}

export interface GithubDay {
  /** ISO calendar date, `YYYY-MM-DD`. */
  date: string;
  count: number;
  level: GithubCellLevel;
  /** 0 is Sunday. */
  weekday: number;
}

export interface GithubWeek {
  /** One to seven days, in weekday order. */
  days: GithubDay[];
}

export interface GithubCalendar {
  /** Oldest first. */
  weeks: GithubWeek[];
}

export interface GithubView {
  cells: GithubCell[];
  /** Contributions over the displayed weeks. */
  total: number;
  /** Number of weeks displayed (17, or fewer for a young account). */
  weekCount: number;
  accessibleName: string;
}

// ---- Login ----

export function isValidLogin(value: string): boolean {
  return LOGIN_PATTERN.test(value);
}

/** The login in a `https://github.com/<login>` profile URL, or null when the URL is anything else. */
export function loginFromProfileUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !GITHUB_HOSTS.includes(parsed.hostname)) return null;
  const segments = parsed.pathname.split("/").filter((s) => s !== "");
  const [login] = segments;
  if (segments.length !== 1 || login === undefined || !isValidLogin(login)) return null;
  return login;
}

/** The site owner's login, from the GitHub link in `lib/data.ts`. */
export function configuredLogin(): string | null {
  const link = socialLinks.find((l) => l.label === "GitHub");
  return link ? loginFromProfileUrl(link.href) : null;
}

// ---- Parsing ----

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The weekday (0 is Sunday) of a real calendar date, or null when the string is not one. */
function weekdayOfIsoDate(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = ISO_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? date.getUTCDay() : null;
}

function parseDay(raw: unknown): GithubDay | null {
  if (!isRecord(raw)) return null;
  const { date, contributionCount, contributionLevel, weekday } = raw;
  const dateWeekday = weekdayOfIsoDate(date);
  if (dateWeekday === null || typeof date !== "string") return null;
  if (typeof contributionCount !== "number" || !Number.isSafeInteger(contributionCount)) return null;
  if (contributionCount < 0) return null;
  const level = typeof contributionLevel === "string" ? LEVEL_BY_ENUM.get(contributionLevel) : undefined;
  if (level === undefined) return null;
  if (typeof weekday !== "number" || !Number.isInteger(weekday)) return null;
  if (weekday < 0 || weekday >= MAX_DAYS_PER_WEEK || weekday !== dateWeekday) return null;
  return { date, count: contributionCount, level, weekday };
}

function parseWeek(raw: unknown): GithubWeek | null {
  if (!isRecord(raw) || !Array.isArray(raw.contributionDays)) return null;
  const rawDays: unknown[] = raw.contributionDays;
  if (rawDays.length < 1 || rawDays.length > MAX_DAYS_PER_WEEK) return null;
  const days: GithubDay[] = [];
  for (const rawDay of rawDays) {
    const day = parseDay(rawDay);
    const previous = days[days.length - 1];
    if (!day || (previous && day.weekday <= previous.weekday)) return null;
    days.push(day);
  }
  return { days };
}

function rawWeeks(json: unknown): unknown[] | null {
  if (!isRecord(json)) return null;
  // A GraphQL error can arrive with HTTP 200; whatever else is in the body, it is not trustworthy.
  if (json.errors !== undefined && json.errors !== null) return null;
  const { data } = json;
  if (!isRecord(data) || !isRecord(data.user)) return null;
  const { contributionsCollection } = data.user;
  if (!isRecord(contributionsCollection)) return null;
  const { contributionCalendar } = contributionsCollection;
  if (!isRecord(contributionCalendar) || !Array.isArray(contributionCalendar.weeks)) return null;
  return contributionCalendar.weeks;
}

/** Validates a GraphQL response strictly. Returns null for anything that is not a well-formed calendar. */
export function parseCalendar(json: unknown): GithubCalendar | null {
  const raw = rawWeeks(json);
  if (raw === null || raw.length === 0) return null;
  const weeks: GithubWeek[] = [];
  for (const rawWeek of raw) {
    const week = parseWeek(rawWeek);
    if (!week) return null;
    weeks.push(week);
  }
  return { weeks };
}

// ---- View ----

export const GITHUB_UNAVAILABLE_NAME =
  "GitHub contributions unavailable. Opens GitHub profile in a new tab.";

function plural(count: number, singular: string): string {
  return count === 1 ? `${count} ${singular}` : `${count} ${singular}s`;
}

export function githubAccessibleName(total: number, weekCount: number): string {
  const span = weekCount === 1 ? "week" : `${weekCount} weeks`;
  return `GitHub contributions: ${plural(total, "contribution")} in the last ${span}. Opens GitHub profile in a new tab.`;
}

function weekCells(week: GithubWeek, col: number): GithubCell[] {
  return week.days.map((day) => githubCell(day.weekday + 1, col, day.level));
}

/**
 * The newest 17 weeks as grid cells: a column per week (oldest left, right-aligned when
 * there are fewer), a row per weekday (Sunday on top). Days missing from the data get no cell.
 */
export function buildGithubView(calendar: GithubCalendar): GithubView {
  const shown = calendar.weeks.slice(-GITHUB_GRID.columns);
  const firstColumn = GITHUB_GRID.columns - shown.length + 1;
  const cells = shown.flatMap((week, i) => weekCells(week, firstColumn + i));
  const total = shown.reduce((sum, week) => sum + week.days.reduce((s, d) => s + d.count, 0), 0);
  return { cells, total, weekCount: shown.length, accessibleName: githubAccessibleName(total, shown.length) };
}

// ---- Fetching ----

/** What is safe to log about a failure: our own errors carry only a fixed label, anything else just its name. */
export function describeGithubError(reason: unknown): string {
  if (reason instanceof GithubApiError) return reason.message;
  if (reason instanceof Error) return reason.name;
  return "Unknown error";
}

function warn(message: string): void {
  console.warn(`${LOG_PREFIX} ${message}`);
}

/**
 * Rejects after `ms`. Needed on top of the fetch `signal`: Next does not pass the
 * signal through when it revalidates in the background.
 */
function timeoutAfter(ms: number, onTimeout: () => void): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new GithubApiError(0, "request timed out"));
    }, ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

async function exchange(token: string, login: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
    // Fresh on every visit: never served from Next's data cache.
    cache: "no-store",
    signal,
  });
  if (!res.ok) throw new GithubApiError(res.status, "request rejected");
  try {
    return (await res.json()) as unknown;
  } catch {
    throw new GithubApiError(res.status, "malformed JSON");
  }
}

/** The whole exchange, body included, under one deadline. */
async function exchangeWithin(token: string, login: string): Promise<unknown> {
  const controller = new AbortController();
  const deadline = timeoutAfter(REQUEST_TIMEOUT_MS, () => controller.abort());
  const pending = exchange(token, login, controller.signal);
  // If the deadline wins, `pending` rejects later (aborted); that must not become an unhandled rejection.
  pending.catch(() => undefined);
  try {
    return await Promise.race([pending, deadline.promise]);
  } finally {
    deadline.cancel();
  }
}

/**
 * The contribution calendar of `login` (default: the site owner), or null. Never throws:
 * with no token it makes no request; any failure logs one safe line and returns null.
 */
export async function fetchGithubCalendar(login: string | null = configuredLogin()): Promise<GithubCalendar | null> {
  const token = getGithubToken();
  if (!token) return null;
  if (login === null || !isValidLogin(login)) {
    warn("no valid GitHub login could be derived from the profile link");
    return null;
  }
  try {
    const calendar = parseCalendar(await exchangeWithin(token, login));
    if (!calendar) throw new GithubApiError(200, "unusable data");
    return calendar;
  } catch (error) {
    warn(`contributions unavailable: ${describeGithubError(error)}`);
    return null;
  }
}

/** What the widget shows, or null when there is no usable data. */
export async function loadGithubView(): Promise<GithubView | null> {
  const calendar = await fetchGithubCalendar();
  return calendar ? buildGithubView(calendar) : null;
}
