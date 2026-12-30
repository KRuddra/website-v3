import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAY_MS, rawActivity, rawLastTest, rawProfile, utcMidnight } from "@/lib/__fixtures__/monkeytypeUpstream";
import {
  ACTIVITY_DAYS,
  fetchMonkeytypeApp,
  parseActivity,
  parseLastTest,
  parseLeaderboards,
  parseName,
  parsePersonalBestBucket,
  parsePersonalBests,
  parseProfile,
  parseSeries,
  parseStats,
  xpToLevel,
} from "@/lib/monkeytypeApp";
import { MONKEYTYPE_PROFILE_URL, MONKEYTYPE_UID } from "@/lib/monkeytype";
import type { MonkeytypeAppData } from "@/types/monkeytypeApp";

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
const API_KEY = "ape-key-SECRET123";

describe("xpToLevel", () => {
  it.each([
    [0, 1, 0, 100],
    [100, 2, 0, 149],
    [249, 3, 0, 198],
    [253198, 101, 648 / 5000, 5000],
  ])("xp %d", (xp, level, progress, span) => {
    const info = xpToLevel(xp);
    expect(info.level).toBe(level);
    expect(info.levelProgress).toBeCloseTo(progress, 6);
    expect(info.xpForNextLevel).toBe(span);
  });

  it("matches the live account: level 101, about 12.96% through", () => {
    expect(xpToLevel(253198).levelProgress).toBeCloseTo(0.1296, 4);
  });

  it("stays in the lower level one xp before a level-up and steps up exactly at it", () => {
    expect(xpToLevel(99).level).toBe(1);
    expect(xpToLevel(99).levelProgress).toBeCloseTo(0.99, 6);
    expect(xpToLevel(100).level).toBe(2);
    expect(xpToLevel(248).level).toBe(2);
    expect(xpToLevel(249).level).toBe(3);
  });

  it("agrees with the cumulative-xp formula at every level boundary up to level 400", () => {
    for (let level = 2; level <= 400; level += 1) {
      const needed = (49 * level ** 2 + 53 * level - 102) / 2;
      expect(xpToLevel(needed).level, `level ${level} at ${needed}`).toBe(level);
      expect(xpToLevel(needed).levelProgress).toBe(0);
      expect(xpToLevel(needed - 1).level, `level ${level - 1} at ${needed - 1}`).toBe(level - 1);
    }
  });

  it.each([-5, -1e9, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "treats %s as zero xp",
    (xp) => {
      expect(xpToLevel(xp)).toEqual({ level: 1, levelProgress: 0, xpForNextLevel: 100 });
    },
  );

  it("always reports progress within 0..1", () => {
    for (let xp = 0; xp <= 400_000; xp += 37) {
      const { levelProgress } = xpToLevel(xp);
      expect(levelProgress).toBeGreaterThanOrEqual(0);
      expect(levelProgress).toBeLessThanOrEqual(1);
    }
  });
});

describe("parseName", () => {
  it("strips invisibles and rejects empties", () => {
    expect(parseName("Ch‮rome​0")).toBe("Chrome0");
    expect(parseName("​ ")).toBeNull();
    expect(parseName(5)).toBeNull();
  });

  it("caps very long names at 32 characters", () => {
    expect(parseName("a".repeat(500))).toBe("a".repeat(32));
  });

  it("caps by code point so an emoji is never split", () => {
    const name = parseName("😀".repeat(40));
    expect(name).toBe("😀".repeat(32));
  });

  it("turns control characters and newlines into nothing or a space", () => {
    expect(parseName("a\u0000b\u0007c")).toBe("abc");
    expect(parseName("line1\nline2")).toBe("line1 line2");
  });

  it("keeps HTML-looking text as literal text for React to escape", () => {
    expect(parseName("<img src=x onerror=alert(1)>")).toBe("<img src=x onerror=alert(1)>");
  });

  it.each([null, undefined, {}, [], true, ""])("rejects %j", (value) => {
    expect(parseName(value)).toBeNull();
  });

  it("trims after capping so a space at the cut does not leave trailing whitespace", () => {
    const name = parseName(`${"a".repeat(31)} bbbb`);
    expect(name).toBe("a".repeat(31));
  });
});

describe("parseProfile", () => {
  const base = () => rawProfile(NOW);

  it("builds the whitelisted profile from a real-shaped body", () => {
    expect(parseProfile(base(), NOW)).toEqual({
      name: "Chrome0",
      joinedAt: 1743197253229,
      xp: 253198,
      level: 101,
      levelProgress: expect.closeTo(0.1296, 4),
      xpForNextLevel: 5000,
      currentStreak: 1,
      bestStreak: 12,
    });
  });

  it.each([null, undefined, "x", 5, [], []])("rejects a non-object body %j", (body) => {
    expect(parseProfile(body, NOW)).toBeNull();
  });

  it("requires a usable name", () => {
    expect(parseProfile({ ...base(), name: undefined }, NOW)).toBeNull();
    expect(parseProfile({ ...base(), name: "​" }, NOW)).toBeNull();
    expect(parseProfile({ ...base(), name: 12 }, NOW)).toBeNull();
  });

  it.each([undefined, -1, Number.NaN, Number.POSITIVE_INFINITY, "100", 1e9 + 1, null])(
    "requires xp to be a finite number in range (got %s)",
    (xp) => {
      expect(parseProfile({ ...base(), xp }, NOW)).toBeNull();
    },
  );

  it("drops a join date that is in the future, before 2017, or the wrong type", () => {
    expect(parseProfile({ ...base(), addedAt: NOW + 2 * DAY_MS }, NOW)?.joinedAt).toBeNull();
    expect(parseProfile({ ...base(), addedAt: 1e9 }, NOW)?.joinedAt).toBeNull();
    expect(parseProfile({ ...base(), addedAt: "1743197253229" }, NOW)?.joinedAt).toBeNull();
    expect(parseProfile({ ...base(), addedAt: undefined }, NOW)?.joinedAt).toBeNull();
  });

  it("accepts a join date up to one day ahead (clock skew)", () => {
    expect(parseProfile({ ...base(), addedAt: NOW + DAY_MS }, NOW)?.joinedAt).toBe(NOW + DAY_MS);
  });

  it.each([-1, 1.5, Number.NaN, 10_001, "3", null])("rejects streak %s", (streak) => {
    const parsed = parseProfile({ ...base(), streak, maxStreak: streak }, NOW);
    expect(parsed?.currentStreak).toBeNull();
    expect(parsed?.bestStreak).toBeNull();
  });

  it("keeps a profile when streak fields are absent", () => {
    const body = base();
    delete body.streak;
    delete body.maxStreak;
    expect(parseProfile(body, NOW)).toMatchObject({ currentStreak: null, bestStreak: null });
  });

  it("never carries identifiers or unlisted fields into the profile", () => {
    const keys = Object.keys(parseProfile(base(), NOW) ?? {});
    expect(keys.sort()).toEqual(
      ["bestStreak", "currentStreak", "joinedAt", "level", "levelProgress", "name", "xp", "xpForNextLevel"].sort(),
    );
  });
});

describe("parseStats", () => {
  it("reads the typing totals", () => {
    expect(parseStats(rawProfile(NOW))).toEqual({ started: 2716, completed: 753, timeTypingSeconds: 17792.28 });
  });

  it("is null when typingStats is missing or not an object", () => {
    expect(parseStats({})).toBeNull();
    expect(parseStats({ typingStats: [] })).toBeNull();
    expect(parseStats(null)).toBeNull();
  });

  it.each([
    [{ startedTests: -1, completedTests: 1, timeTyping: 1 }],
    [{ startedTests: 1.5, completedTests: 1, timeTyping: 1 }],
    [{ startedTests: Number.NaN, completedTests: 1, timeTyping: 1 }],
    [{ startedTests: 1, completedTests: Number.POSITIVE_INFINITY, timeTyping: 1 }],
    [{ startedTests: 1, completedTests: 1, timeTyping: -1 }],
    [{ startedTests: 1, completedTests: 1, timeTyping: "5" }],
    [{ startedTests: 1, completedTests: 1 }],
    [{ startedTests: 1e8 + 1, completedTests: 1, timeTyping: 1 }],
  ])("is null for invalid totals %j", (typingStats) => {
    expect(parseStats({ typingStats })).toBeNull();
  });

  it("accepts zero everything", () => {
    expect(parseStats({ typingStats: { startedTests: 0, completedTests: 0, timeTyping: 0 } })).toEqual({
      started: 0,
      completed: 0,
      timeTypingSeconds: 0,
    });
  });
});

describe("personal bests", () => {
  const entry = (overrides: Record<string, unknown> = {}) => ({
    wpm: 100,
    acc: 95,
    raw: 105,
    consistency: 80,
    timestamp: NOW - DAY_MS,
    language: "english",
    punctuation: false,
    numbers: false,
    ...overrides,
  });

  it("picks the highest-wpm standard entry", () => {
    const bucket = [entry({ wpm: 100 }), entry({ wpm: 130, acc: 90 }), entry({ wpm: 120 })];
    expect(parsePersonalBestBucket(bucket, NOW)).toEqual({
      wpm: 130,
      accuracy: 90,
      raw: 105,
      consistency: 80,
      achievedAt: NOW - DAY_MS,
    });
  });

  it("ignores non-english, punctuation and numbers entries even when faster", () => {
    const bucket = [
      entry({ wpm: 100 }),
      entry({ wpm: 300, language: "german" }),
      entry({ wpm: 250, punctuation: true }),
      entry({ wpm: 200, numbers: true }),
    ];
    expect(parsePersonalBestBucket(bucket, NOW)?.wpm).toBe(100);
  });

  it("is null when only non-standard entries exist, or the bucket is empty or absent", () => {
    expect(parsePersonalBestBucket([entry({ punctuation: true })], NOW)).toBeNull();
    expect(parsePersonalBestBucket([], NOW)).toBeNull();
    expect(parsePersonalBestBucket(undefined, NOW)).toBeNull();
    expect(parsePersonalBestBucket(null, NOW)).toBeNull();
    expect(parsePersonalBestBucket({}, NOW)).toBeNull();
  });

  it("keeps the first of two equal-wpm entries", () => {
    const bucket = [entry({ wpm: 120, acc: 91 }), entry({ wpm: 120, acc: 99 })];
    expect(parsePersonalBestBucket(bucket, NOW)?.accuracy).toBe(91);
  });

  it.each([
    ["wpm negative", { wpm: -1 }],
    ["wpm over 400", { wpm: 401 }],
    ["wpm NaN", { wpm: Number.NaN }],
    ["wpm Infinity", { wpm: Number.POSITIVE_INFINITY }],
    ["accuracy over 100", { acc: 100.5 }],
    ["accuracy negative", { acc: -1 }],
    ["consistency over 100", { consistency: 101 }],
    ["raw as string", { raw: "100" }],
    ["future timestamp", { timestamp: NOW + 5 * DAY_MS }],
    ["missing timestamp", { timestamp: undefined }],
    ["missing language", { language: undefined }],
    ["punctuation not boolean", { punctuation: "false" }],
    ["numbers missing", { numbers: undefined }],
  ])("drops an entry with %s without losing a valid sibling", (_label, overrides) => {
    const bucket = [entry({ wpm: 90 }), entry({ wpm: 399, ...overrides })];
    expect(parsePersonalBestBucket(bucket, NOW)?.wpm).toBe(90);
  });

  it("skips entries that are not objects", () => {
    expect(parsePersonalBestBucket([null, 5, "x", [], entry({ wpm: 77 })], NOW)?.wpm).toBe(77);
  });

  it("ignores missing difficulty and lazyMode", () => {
    expect(parsePersonalBestBucket([entry()], NOW)).not.toBeNull();
  });

  it("returns every bucket, with explicit nulls for missing ones (no 120s key)", () => {
    const bests = parsePersonalBests(rawProfile(NOW), NOW);
    expect(bests).not.toBeNull();
    expect(Object.keys(bests!.time)).toEqual(["15", "30", "60", "120"]);
    expect(Object.keys(bests!.words)).toEqual(["10", "25", "50", "100"]);
    expect(bests!.time["120"]).toBeNull();
    expect(bests!.time["15"]).toMatchObject({ wpm: 161.6, accuracy: 100 });
    expect(bests!.words["10"]?.wpm).toBe(203.81);
  });

  it("is null when the profile has no personalBests object (privacy)", () => {
    expect(parsePersonalBests({}, NOW)).toBeNull();
    expect(parsePersonalBests({ personalBests: [] }, NOW)).toBeNull();
    expect(parsePersonalBests({ personalBests: "x" }, NOW)).toBeNull();
    expect(parsePersonalBests(null, NOW)).toBeNull();
  });

  it("gives all-null buckets when personalBests is empty or time/words are malformed", () => {
    const bests = parsePersonalBests({ personalBests: { time: "oops", words: [] } }, NOW);
    expect(Object.values(bests!.time)).toEqual([null, null, null, null]);
    expect(Object.values(bests!.words)).toEqual([null, null, null, null]);
  });
});

describe("parseLeaderboards", () => {
  it("reads english ranks for 15 and 60", () => {
    expect(parseLeaderboards(rawProfile(NOW))).toEqual({
      "15": { rank: 19867, total: 545480 },
      "60": { rank: 18752, total: 537178 },
    });
  });

  it("is null without allTimeLbs", () => {
    expect(parseLeaderboards({})).toBeNull();
    expect(parseLeaderboards({ allTimeLbs: "x" })).toBeNull();
    expect(parseLeaderboards(undefined)).toBeNull();
  });

  it("gives null for a board that is absent, not english, or insane", () => {
    const lbs = {
      allTimeLbs: {
        time: {
          "15": { german: { rank: 1, count: 10 } },
          "60": { english: { rank: 11, count: 10 } },
        },
      },
    };
    expect(parseLeaderboards(lbs)).toEqual({ "15": null, "60": null });
    expect(parseLeaderboards({ allTimeLbs: {} })).toEqual({ "15": null, "60": null });
    expect(parseLeaderboards({ allTimeLbs: { time: { "15": { english: { rank: 0, count: 5 } } } } })).toEqual({
      "15": null,
      "60": null,
    });
  });
});

describe("parseActivity", () => {
  const lastDay = utcMidnight(NOW);
  const days = (fill: number | null = null) => Array.from({ length: ACTIVITY_DAYS }, () => fill);

  it("keeps null days, normalises 0 to null and totals the counts", () => {
    const testsByDays = days();
    testsByDays[0] = 3;
    testsByDays[10] = 0;
    testsByDays[371] = 7;
    const parsed = parseActivity({ lastDay, testsByDays }, NOW);
    expect(parsed?.total).toBe(10);
    expect(parsed?.days).toHaveLength(ACTIVITY_DAYS);
    expect(parsed?.days[10]).toBeNull();
    expect(parsed?.days[0]).toBe(3);
    expect(parsed?.lastDay).toBe(lastDay);
  });

  it.each([0, 1, 371, 373, 1000])("rejects %d entries (no padding or truncation)", (length) => {
    expect(parseActivity({ lastDay, testsByDays: Array.from({ length }, () => 1) }, NOW)).toBeNull();
  });

  it("rejects a lastDay that is not UTC midnight, not an integer, in the future or ancient", () => {
    expect(parseActivity({ lastDay: lastDay + 1, testsByDays: days() }, NOW)).toBeNull();
    expect(parseActivity({ lastDay: lastDay + 0.5, testsByDays: days() }, NOW)).toBeNull();
    expect(parseActivity({ lastDay: lastDay + 3 * DAY_MS, testsByDays: days() }, NOW)).toBeNull();
    expect(parseActivity({ lastDay: 0, testsByDays: days() }, NOW)).toBeNull();
    expect(parseActivity({ lastDay: "x", testsByDays: days() }, NOW)).toBeNull();
    expect(parseActivity({ testsByDays: days() }, NOW)).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN, 10_001, "4", {}, undefined])(
    "rejects the whole payload when an entry is %j",
    (bad) => {
      const testsByDays: unknown[] = days();
      testsByDays[100] = bad;
      expect(parseActivity({ lastDay, testsByDays }, NOW)).toBeNull();
    },
  );

  it("rejects non-object bodies and non-array day lists", () => {
    expect(parseActivity(null, NOW)).toBeNull();
    expect(parseActivity([], NOW)).toBeNull();
    expect(parseActivity({ lastDay, testsByDays: "x" }, NOW)).toBeNull();
  });
});

describe("parseSeries", () => {
  it("accepts equal-length arrays and returns copies of the values", () => {
    expect(parseSeries({ wpm: [1, 2], burst: [3, 4], err: [0, 1] })).toEqual({ wpm: [1, 2], burst: [3, 4], err: [0, 1] });
  });

  it("accepts exactly 600 points and rejects 601", () => {
    const make = (n: number) => ({ wpm: Array(n).fill(1), burst: Array(n).fill(1), err: Array(n).fill(0) });
    expect(parseSeries(make(600))?.wpm).toHaveLength(600);
    expect(parseSeries(make(601))).toBeNull();
  });

  it("accepts empty arrays", () => {
    expect(parseSeries({ wpm: [], burst: [], err: [] })).toEqual({ wpm: [], burst: [], err: [] });
  });

  it("rejects mismatched lengths", () => {
    expect(parseSeries({ wpm: [1, 2], burst: [1], err: [0, 0] })).toBeNull();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 2001, "5", null, undefined])(
    "rejects a wpm entry of %s",
    (bad) => {
      expect(parseSeries({ wpm: [1, bad], burst: [1, 1], err: [0, 0] })).toBeNull();
    },
  );

  it("caps errors at 1000 per second", () => {
    expect(parseSeries({ wpm: [1], burst: [1], err: [1000] })).not.toBeNull();
    expect(parseSeries({ wpm: [1], burst: [1], err: [1001] })).toBeNull();
  });

  it("rejects missing or non-object input", () => {
    expect(parseSeries(undefined)).toBeNull();
    expect(parseSeries({ wpm: [1], burst: [1] })).toBeNull();
    expect(parseSeries([])).toBeNull();
  });
});

describe("parseLastTest", () => {
  const base = () => rawLastTest(NOW);

  it("builds the whitelisted last test", () => {
    const parsed = parseLastTest(base(), NOW);
    expect(parsed).toMatchObject({
      mode: "time",
      mode2: "15",
      wpm: 147.9,
      raw: 153.5,
      accuracy: 96.35,
      consistency: 85.4,
      chars: { correct: 185, incorrect: 6, extra: 1, missed: 0 },
      durationSeconds: 15.01,
      timestamp: NOW - 2 * 3600_000,
    });
    expect(parsed?.series?.wpm).toHaveLength(15);
    expect(Object.keys(parsed ?? {}).sort()).toEqual(
      ["accuracy", "chars", "consistency", "durationSeconds", "mode", "mode2", "raw", "series", "timestamp", "wpm"].sort(),
    );
  });

  it("accepts a numeric mode2", () => {
    expect(parseLastTest({ ...base(), mode2: 60 }, NOW)?.mode2).toBe("60");
  });

  it.each([
    ["mode with spaces and punctuation", { mode: "Time!" }],
    ["empty mode", { mode: "" }],
    ["very long mode2", { mode2: "a".repeat(17) }],
    ["HTML-looking mode", { mode: "<b>" }],
    ["non-string mode", { mode: 5 }],
    ["missing mode2", { mode2: undefined }],
    ["wpm over 400", { wpm: 401 }],
    ["wpm NaN", { wpm: Number.NaN }],
    ["rawWpm negative", { rawWpm: -1 }],
    ["accuracy over 100", { acc: 100.01 }],
    ["duration over two hours", { testDuration: 7201 }],
    ["future timestamp", { timestamp: NOW + 2 * DAY_MS }],
    ["missing timestamp", { timestamp: undefined }],
  ])("is null for %s", (_label, overrides) => {
    expect(parseLastTest({ ...base(), ...overrides }, NOW)).toBeNull();
  });

  it("degrades optional parts without dropping the test", () => {
    const parsed = parseLastTest(
      { ...base(), consistency: 101, charStats: [1, 2, 3], chartData: { wpm: [1], burst: [], err: [] } },
      NOW,
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.consistency).toBeNull();
    expect(parsed?.chars).toBeNull();
    expect(parsed?.series).toBeNull();
  });

  it("treats absent optional fields as null", () => {
    const body = base();
    delete body.consistency;
    delete body.charStats;
    delete body.chartData;
    expect(parseLastTest(body, NOW)).toMatchObject({ consistency: null, chars: null, series: null });
  });

  it.each([[[1, 2, 3, -1]], [[1, 2, 3, 1.5]], [[1, 2, 3, "4"]], [[1, 2, 3, 4, 5]], ["1,2,3,4"]])(
    "rejects charStats %j",
    (charStats) => {
      expect(parseLastTest({ ...base(), charStats }, NOW)?.chars).toBeNull();
    },
  );

  it("is null for non-objects", () => {
    expect(parseLastTest(null, NOW)).toBeNull();
    expect(parseLastTest([], NOW)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// fetchMonkeytypeApp
// ---------------------------------------------------------------------------

type Responder = () => Partial<Response> | Promise<Partial<Response>>;

const okBody =
  (data: unknown): Responder =>
  () => ({ ok: true, status: 200, json: async () => ({ message: "ok", data }) });
const failing =
  (status: number): Responder =>
  () => ({ ok: false, status, json: async () => ({ message: "error" }) });
const badJson: Responder = () => ({
  ok: true,
  status: 200,
  json: async () => {
    throw new SyntaxError("Unexpected token");
  },
});
const throwing =
  (error: unknown): Responder =>
  () => {
    throw error;
  };

type Route = "profile" | "activity" | "last";

function routeOf(url: string): Route | "unexpected" {
  if (url.endsWith(`/users/${MONKEYTYPE_UID}/profile?isUid=true`)) return "profile";
  if (url.endsWith("/users/currentTestActivity")) return "activity";
  if (url.endsWith("/results/last")) return "last";
  return "unexpected";
}

function stubFetch(overrides: Partial<Record<Route, Responder>> = {}) {
  const routes: Record<Route, Responder> = {
    profile: okBody(rawProfile(Date.now())),
    activity: okBody(rawActivity(Date.now())),
    last: okBody(rawLastTest(Date.now())),
    ...overrides,
  };
  const fn = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const route = routeOf(String(input));
    if (route === "unexpected") throw new Error(`Unexpected fetch: ${String(input)}`);
    return (await routes[route]()) as Response;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function callFor(fn: ReturnType<typeof stubFetch>, route: Route) {
  const call = fn.mock.calls.find(([input]) => routeOf(String(input)) === route);
  if (!call) throw new Error(`no ${route} call`);
  return call;
}

/** Every key path in a value, to assert on keys at any depth. */
function walk(value: unknown, visit: (key: string, v: unknown) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  for (const [key, v] of Object.entries(value)) {
    visit(key, v);
    walk(v, visit);
  }
}

function okData(data: MonkeytypeAppData) {
  if (data.status !== "ok") throw new Error(`expected ok, got ${data.status}/${data.reason}`);
  return data;
}

describe("fetchMonkeytypeApp", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.stubEnv("MONKEYTYPE_API_KEY", API_KEY);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("without a key", () => {
    it.each([
      ["unset", undefined],
      ["empty", ""],
      ["blank", "   "],
      ["non-ascii", "key\u200b"],
    ])("is unavailable/no-key with zero requests and no log when the key is %s", async (_label, value) => {
      vi.stubEnv("MONKEYTYPE_API_KEY", value);
      const fetchMock = stubFetch();
      expect(await fetchMonkeytypeApp()).toEqual({ status: "unavailable", reason: "no-key" });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe("happy path", () => {
    it("returns every section", async () => {
      stubFetch();
      const data = okData(await fetchMonkeytypeApp());
      expect(data.profile.name).toBe("Chrome0");
      expect(data.profile.level).toBe(101);
      expect(data.stats).toEqual({ started: 2716, completed: 753, timeTypingSeconds: 17792.28 });
      expect(data.personalBests?.time["15"]?.wpm).toBe(161.6);
      expect(data.personalBests?.time["120"]).toBeNull();
      expect(data.leaderboards?.["15"]).toEqual({ rank: 19867, total: 545480 });
      expect(data.activity?.days).toHaveLength(ACTIVITY_DAYS);
      expect(data.activity?.lastDay).toBe(utcMidnight(NOW));
      expect(data.lastTest?.wpm).toBe(147.9);
      expect(data.profileUrl).toBe(MONKEYTYPE_PROFILE_URL);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("makes exactly three requests, to the three expected paths, never /results itself", async () => {
      const fetchMock = stubFetch();
      await fetchMonkeytypeApp();
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls).toHaveLength(3);
      expect(urls.map((u) => new URL(u).pathname + new URL(u).search).sort()).toEqual(
        [`/users/${MONKEYTYPE_UID}/profile?isUid=true`, "/users/currentTestActivity", "/results/last"].sort(),
      );
      for (const url of urls) {
        expect(new URL(url).host).toBe("api.monkeytype.com");
        expect(new URL(url).pathname).not.toBe("/results");
      }
    });

    it("sends the ApeKey header and the planned revalidate on every request", async () => {
      const fetchMock = stubFetch();
      await fetchMonkeytypeApp();
      const expected: Record<Route, number> = { profile: 3600, activity: 3600, last: 1800 };
      for (const route of ["profile", "activity", "last"] as const) {
        const [, init] = callFor(fetchMock, route);
        expect(init?.headers).toEqual({ Authorization: `ApeKey ${API_KEY}` });
        expect((init as { next?: { revalidate?: number } }).next).toEqual({ revalidate: expected[route] });
      }
    });
  });

  describe("profile failures", () => {
    it.each([
      ["500", failing(500)],
      ["429", failing(429)],
      ["401", failing(401)],
      ["malformed JSON", badJson],
      ["null data", okBody(null)],
      ["no name", okBody({ ...rawProfile(NOW), name: undefined })],
      ["no xp", okBody({ ...rawProfile(NOW), xp: undefined })],
      ["a list instead of an object", okBody([])],
    ])("is unavailable/upstream on %s", async (_label, responder) => {
      stubFetch({ profile: responder });
      expect(await fetchMonkeytypeApp()).toEqual({ status: "unavailable", reason: "upstream" });
      expect(warnSpy).toHaveBeenCalled();
    });

    it("is unavailable/upstream when all three calls fail", async () => {
      stubFetch({ profile: failing(403), activity: failing(403), last: failing(403) });
      expect(await fetchMonkeytypeApp()).toEqual({ status: "unavailable", reason: "upstream" });
    });

    it("omits stats, bests and leaderboards when the profile lacks them", async () => {
      const body = rawProfile(NOW);
      delete body.typingStats;
      delete body.personalBests;
      delete body.allTimeLbs;
      stubFetch({ profile: okBody(body) });
      const data = okData(await fetchMonkeytypeApp());
      expect(data).toMatchObject({ stats: null, personalBests: null, leaderboards: null });
      expect(data.activity).not.toBeNull();
      expect(data.lastTest).not.toBeNull();
    });
  });

  describe("section failures", () => {
    it.each([
      ["500", failing(500)],
      ["429", failing(429)],
      ["malformed JSON", badJson],
      ["wrong length", okBody({ lastDay: utcMidnight(NOW), testsByDays: [1, 2, 3] })],
      ["fetch throwing", throwing(new TypeError("network down"))],
    ])("sets activity to null on %s and keeps the rest", async (_label, responder) => {
      stubFetch({ activity: responder });
      const data = okData(await fetchMonkeytypeApp());
      expect(data.activity).toBeNull();
      expect(data.profile.name).toBe("Chrome0");
      expect(data.stats).not.toBeNull();
      expect(data.personalBests).not.toBeNull();
      expect(data.leaderboards).not.toBeNull();
      expect(data.lastTest).not.toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["500", failing(500)],
      ["429", failing(429)],
      ["malformed JSON", badJson],
      ["null data (no result yet)", okBody(null)],
      ["invalid mode", okBody({ ...rawLastTest(NOW), mode: "NOT VALID" })],
      ["fetch throwing", throwing(new TypeError("network down"))],
    ])("sets lastTest to null on %s and keeps the rest", async (_label, responder) => {
      stubFetch({ last: responder });
      const data = okData(await fetchMonkeytypeApp());
      expect(data.lastTest).toBeNull();
      expect(data.activity).not.toBeNull();
      expect(data.stats).not.toBeNull();
    });
  });

  describe("robustness", () => {
    it("never rejects, even when every fetch throws", async () => {
      stubFetch({
        profile: throwing(new Error("boom")),
        activity: throwing("a string, not an Error"),
        last: throwing(null),
      });
      await expect(fetchMonkeytypeApp()).resolves.toEqual({ status: "unavailable", reason: "upstream" });
    });

    it("never rejects when fetch itself is missing or throws synchronously", async () => {
      vi.stubGlobal("fetch", () => {
        throw new TypeError("sync failure");
      });
      await expect(fetchMonkeytypeApp()).resolves.toEqual({ status: "unavailable", reason: "upstream" });
    });

    it("survives a JSON round trip unchanged", async () => {
      stubFetch();
      const data = await fetchMonkeytypeApp();
      expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    });

    it("survives a JSON round trip with every optional piece degraded", async () => {
      stubFetch({ activity: failing(500), last: okBody({ ...rawLastTest(NOW), consistency: undefined, charStats: undefined, chartData: undefined }) });
      const data = await fetchMonkeytypeApp();
      expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    });

    it("never contains identifiers or raw key-stat fields, at any depth", async () => {
      stubFetch();
      const data = await fetchMonkeytypeApp();
      const forbidden = new Set(["uid", "_id", "keySpacingStats", "keyDurationStats", "discordId", "keyConsistency", "inventory", "isPremium", "allTimeLbs", "message", "restartCount", "incompleteTestSeconds"]);
      walk(data, (key) => expect(forbidden.has(key), `forbidden key "${key}"`).toBe(false));
      const text = JSON.stringify(data);
      expect(text).not.toContain("SECRET-UID-VALUE");
      expect(text).not.toContain("SECRET-OBJECT-ID");
      expect(text).not.toContain("SECRET-DISCORD");
      expect(text).not.toContain(MONKEYTYPE_UID);
    });

    it("never has a key whose value is undefined", async () => {
      stubFetch({ last: okBody({ ...rawLastTest(NOW), consistency: undefined, charStats: undefined, chartData: undefined }) });
      const data = await fetchMonkeytypeApp();
      let checked = 0;
      walk(data, (key, value) => {
        checked += 1;
        expect(value, `key "${key}"`).not.toBeUndefined();
      });
      expect(checked).toBeGreaterThan(20);
    });

    it("never leaks the key into the result or the logs", async () => {
      const leaky = new TypeError(`Headers: invalid value Authorization: ApeKey ${API_KEY}`);
      for (const fetchSetup of [
        () => stubFetch(),
        () => stubFetch({ activity: throwing(leaky), last: throwing(leaky) }),
        () => stubFetch({ profile: throwing(leaky) }),
        () => stubFetch({ profile: failing(500), activity: badJson }),
      ]) {
        warnSpy.mockClear();
        fetchSetup();
        const data = await fetchMonkeytypeApp();
        expect(JSON.stringify(data)).not.toContain(API_KEY);
        expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(API_KEY);
        expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("ApeKey");
      }
    });

    it("logs only a label and a safe description, never bodies", async () => {
      stubFetch({ activity: okBody({ lastDay: 1, testsByDays: ["SECRET-BODY-TEXT"] }) });
      await fetchMonkeytypeApp();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const [first, second] = warnSpy.mock.calls[0] as [string, string];
      expect(first).toBe("[monkeytype] app activity failed:");
      expect(second).not.toContain("SECRET-BODY-TEXT");
    });

    it("sanitises a hostile profile name end to end", async () => {
      stubFetch({ profile: okBody({ ...rawProfile(NOW), name: `​${"<script>".repeat(10)}` }) });
      const data = okData(await fetchMonkeytypeApp());
      expect(Array.from(data.profile.name).length).toBeLessThanOrEqual(32);
      expect(data.profile.name).not.toContain("​");
    });
  });
});
