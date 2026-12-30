import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LEADERBOARD_DURATIONS,
  MONKEYTYPE_UID,
  MonkeytypeApiError,
  describeError,
  fetchTypingStats,
  formatAccuracy,
  formatAchievedAt,
  formatRank,
  formatTestCount,
  formatTimeTyping,
  formatTopPercent,
  formatWpm,
  hasLeaderboard,
  parseLeaderboardRank,
} from "@/lib/monkeytype";

const API_KEY = "test-key";

const PB_ENTRY = {
  wpm: 134.38,
  acc: 98.44,
  raw: 140.98,
  consistency: 87.22,
  timestamp: 1783380873396,
  language: "english",
  punctuation: false,
  numbers: false,
  difficulty: "normal",
  lazyMode: false,
};
const STATS = { completedTests: 733, startedTests: 2610, timeTyping: 17132.65 };
const STREAK = { length: 1, maxLength: 12, lastResultTimestamp: 1792599161000 };

const PROFILE = {
  name: "Chrome0",
  allTimeLbs: {
    time: {
      "15": { english: { rank: 21159, count: 535574 } },
      "60": { english: { rank: 18783, count: 527621 } },
    },
  },
};

type Responder = () => Partial<Response>;

function ok(data: unknown): Responder {
  return () => ({ ok: true, status: 200, json: async () => ({ message: "ok", data }) });
}
function failing(status: number): Responder {
  return () => ({ ok: false, status, json: async () => ({ message: "error" }) });
}
function malformedJson(): Responder {
  return () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError("Unexpected token");
    },
  });
}

/** Builds a fetch mock keyed on URL; later overrides replace the defaults. */
function mockFetch(overrides: Record<string, Responder> = {}) {
  const routes: Record<string, Responder> = {
    "/users/personalBests?mode=time&mode2=15": ok([{ ...PB_ENTRY, wpm: 150 }]),
    "/users/personalBests?mode=time&mode2=30": ok([{ ...PB_ENTRY, wpm: 140 }]),
    "/users/personalBests?mode=time&mode2=60": ok([PB_ENTRY]),
    "/users/stats": ok(STATS),
    "/users/streak": ok(STREAK),
    "/profile?isUid=true": ok(PROFILE),
    ...overrides,
  };
  const fn = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const url = String(input);
    const key = Object.keys(routes).find((path) => url.endsWith(path));
    if (!key) throw new Error(`Unexpected fetch: ${url}`);
    return routes[key]!() as Response;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("fetchTypingStats", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv("MONKEYTYPE_API_KEY", API_KEY);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("without an API key", () => {
    it("returns null and makes no requests when the key is unset", async () => {
      vi.stubEnv("MONKEYTYPE_API_KEY", undefined);
      const fetchMock = mockFetch();

      await expect(fetchTypingStats()).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns null and makes no requests when the key is blank", async () => {
      vi.stubEnv("MONKEYTYPE_API_KEY", "   ");
      const fetchMock = mockFetch();

      await expect(fetchTypingStats()).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("treats a key with a control character inside it as absent so it is never sent", async () => {
      // A newline in a header value makes fetch throw an error that echoes the
      // value back; refusing the key up front keeps it out of any log line.
      vi.stubEnv("MONKEYTYPE_API_KEY", "sec\nret");
      const fetchMock = mockFetch();

      await expect(fetchTypingStats()).resolves.toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("happy path", () => {
    it("calls all six endpoints with the ApeKey header and revalidate option", async () => {
      const fetchMock = mockFetch();

      await fetchTypingStats();

      expect(fetchMock).toHaveBeenCalledTimes(6);
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls).toEqual(
        expect.arrayContaining([
          "https://api.monkeytype.com/users/personalBests?mode=time&mode2=15",
          "https://api.monkeytype.com/users/personalBests?mode=time&mode2=30",
          "https://api.monkeytype.com/users/personalBests?mode=time&mode2=60",
          "https://api.monkeytype.com/users/stats",
          "https://api.monkeytype.com/users/streak",
          "https://api.monkeytype.com/users/G3OG75kHNxTzoPFxUdFCBMaHSqn1/profile?isUid=true",
        ]),
      );
      expect(urls.some((url) => url.includes(`/users/${MONKEYTYPE_UID}/profile?isUid=true`))).toBe(true);
      for (const [, init] of fetchMock.mock.calls) {
        const options = init as RequestInit & { next?: { revalidate?: number } };
        expect(options.headers).toEqual({ Authorization: `ApeKey ${API_KEY}` });
        expect(options.next?.revalidate).toBe(3600);
      }
    });

    it("maps the responses into a sorted TypingStats object", async () => {
      mockFetch();

      const result = await fetchTypingStats();

      expect(result).toEqual({
        personalBests: [
          { seconds: 15, wpm: 150, accuracy: 98.44, raw: 140.98, consistency: 87.22, achievedAt: 1783380873396, leaderboard: { rank: 21159, totalEntrants: 535574 } },
          { seconds: 30, wpm: 140, accuracy: 98.44, raw: 140.98, consistency: 87.22, achievedAt: 1783380873396, leaderboard: null },
          { seconds: 60, wpm: 134.38, accuracy: 98.44, raw: 140.98, consistency: 87.22, achievedAt: 1783380873396, leaderboard: { rank: 18783, totalEntrants: 527621 } },
        ],
        completedTests: 733,
        startedTests: 2610,
        timeTypingSeconds: 17132.65,
        streak: { current: 1, longest: 12 },
        profileUrl: "https://monkeytype.com/profile/Chrome0",
      });
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe("personal best selection", () => {
    it("omits a duration whose personal best array is empty, without warning", async () => {
      mockFetch({ "/users/personalBests?mode=time&mode2=60": ok([]) });

      const result = await fetchTypingStats();

      expect(result?.personalBests.map((pb) => pb.seconds)).toEqual([15, 30]);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("treats a null personal best body as no personal best yet, without warning", async () => {
      mockFetch({ "/users/personalBests?mode=time&mode2=60": ok(null) });

      const result = await fetchTypingStats();

      expect(result?.personalBests.map((pb) => pb.seconds)).toEqual([15, 30]);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("ignores non-standard runs (other language, punctuation, numbers) when picking the best", async () => {
      mockFetch({
        "/users/personalBests?mode=time&mode2=60": ok([
          { ...PB_ENTRY, wpm: 190, language: "english_1k" },
          { ...PB_ENTRY, wpm: 180, punctuation: true },
          { ...PB_ENTRY, wpm: 170, numbers: true },
          { ...PB_ENTRY, wpm: 134 },
        ]),
      });

      const result = await fetchTypingStats();
      const pb60 = result?.personalBests.find((pb) => pb.seconds === 60);

      expect(pb60?.wpm).toBe(134);
    });

    it("omits a duration whose only personal bests are non-standard runs", async () => {
      mockFetch({
        "/users/personalBests?mode=time&mode2=60": ok([{ ...PB_ENTRY, punctuation: true }]),
      });

      const result = await fetchTypingStats();

      expect(result?.personalBests.map((pb) => pb.seconds)).toEqual([15, 30]);
    });

    it("picks the entry with the highest wpm when several are returned", async () => {
      mockFetch({
        "/users/personalBests?mode=time&mode2=60": ok([
          { ...PB_ENTRY, wpm: 120, acc: 90 },
          { ...PB_ENTRY, wpm: 160, acc: 97 },
          { ...PB_ENTRY, wpm: 130, acc: 99 },
        ]),
      });

      const result = await fetchTypingStats();
      const pb60 = result?.personalBests.find((pb) => pb.seconds === 60);

      expect(pb60?.wpm).toBe(160);
      expect(pb60?.accuracy).toBe(97);
    });
  });

  describe("partial failures", () => {
    it("returns a null streak and warns once when only the streak endpoint fails", async () => {
      mockFetch({ "/users/streak": failing(500) });

      const result = await fetchTypingStats();

      expect(result?.streak).toBeNull();
      expect(result?.personalBests).toHaveLength(3);
      expect(result?.completedTests).toBe(733);
      expect(result?.startedTests).toBe(2610);
      expect(result?.timeTypingSeconds).toBe(17132.65);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = warnSpy.mock.calls[0]!.map(String).join(" ");
      expect(logged).toContain("streak");
      expect(logged).not.toContain(API_KEY);
    });

    it("omits only the failing personal best and keeps the rest", async () => {
      mockFetch({ "/users/personalBests?mode=time&mode2=30": failing(503) });

      const result = await fetchTypingStats();

      expect(result?.personalBests.map((pb) => pb.seconds)).toEqual([15, 60]);
      expect(result?.streak).toEqual({ current: 1, longest: 12 });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it("nulls stats fields and warns when /users/stats returns malformed JSON", async () => {
      mockFetch({ "/users/stats": malformedJson() });

      const result = await fetchTypingStats();

      expect(result?.completedTests).toBeNull();
      expect(result?.startedTests).toBeNull();
      expect(result?.timeTypingSeconds).toBeNull();
      expect(result?.personalBests).toHaveLength(3);
      expect(result?.streak).toEqual({ current: 1, longest: 12 });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = warnSpy.mock.calls[0]!.map(String).join(" ");
      expect(logged).toContain("stats");
      expect(logged).not.toContain(API_KEY);
    });
  });

  describe("total failure", () => {
    it("rejects with a MonkeytypeApiError carrying the status when every endpoint returns 401", async () => {
      mockFetch({
        "/users/personalBests?mode=time&mode2=15": failing(401),
        "/users/personalBests?mode=time&mode2=30": failing(401),
        "/users/personalBests?mode=time&mode2=60": failing(401),
        "/users/stats": failing(401),
        "/users/streak": failing(401),
        "/profile?isUid=true": failing(401),
      });

      const error = await fetchTypingStats().then(
        () => null,
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(MonkeytypeApiError);
      const apiError = error as MonkeytypeApiError;
      expect(apiError.status).toBe(401);
      expect(apiError.name).toBe("MonkeytypeApiError");
      expect(apiError.endpoint).toContain("/users/");
      expect(apiError.message).not.toContain(API_KEY);
    });

    it("rejects with a status-0 MonkeytypeApiError when every fetch throws a network error", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new TypeError("fetch failed");
        }),
      );

      const error = await fetchTypingStats().then(
        () => null,
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(MonkeytypeApiError);
      expect((error as MonkeytypeApiError).status).toBe(0);
      // Each of the six failures is reported by error name only, never by message.
      expect(warnSpy).toHaveBeenCalledTimes(6);
      for (const call of warnSpy.mock.calls) {
        expect(call.join(" ")).toContain("TypeError");
        expect(call.join(" ")).not.toContain("fetch failed");
      }
    });

    it("degrades a 429 on one endpoint to a partial result", async () => {
      mockFetch({ "/users/stats": failing(429) });

      const result = await fetchTypingStats();

      expect(result?.completedTests).toBeNull();
      expect(result?.personalBests).toHaveLength(3);
      expect(result?.streak).toEqual({ current: 1, longest: 12 });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.join(" "))).toContain("429");
    });
  });

  describe("total failure with a live profile", () => {
    it("still rejects when every data endpoint fails but the profile call succeeds", async () => {
      mockFetch({
        "/users/personalBests?mode=time&mode2=15": failing(500),
        "/users/personalBests?mode=time&mode2=30": failing(500),
        "/users/personalBests?mode=time&mode2=60": failing(500),
        "/users/stats": failing(500),
        "/users/streak": failing(500),
      });

      const error = await fetchTypingStats().then(
        () => null,
        (e: unknown) => e,
      );

      // Ranks only decorate personal bests, so they can't carry the section alone.
      expect(error).toBeInstanceOf(MonkeytypeApiError);
      expect((error as MonkeytypeApiError).status).toBe(500);
    });
  });

  describe("leaderboard ranks", () => {
    const PROFILE_PATH = "/profile?isUid=true";

    it("attaches a 30s board if Monkeytype ever publishes one", async () => {
      mockFetch({
        [PROFILE_PATH]: ok({
          allTimeLbs: { time: { "30": { english: { rank: 42, count: 1000 } } } },
        }),
      });

      const result = await fetchTypingStats();
      const pb30 = result?.personalBests.find((pb) => pb.seconds === 30);

      expect(pb30?.leaderboard).toEqual({ rank: 42, totalEntrants: 1000 });
    });
    const PB_60_ONLY_RANK = { rank: 18783, totalEntrants: 527621 };

    function expectAllLeaderboardsNull(result: Awaited<ReturnType<typeof fetchTypingStats>>) {
      expect(result).not.toBeNull();
      expect(result?.personalBests).toHaveLength(3);
      for (const pb of result?.personalBests ?? []) {
        expect(pb.leaderboard).toBeNull();
      }
    }

    it.each([
      [500, "a server error"],
      [404, "a hidden profile"],
    ])("nulls every leaderboard and warns once when the profile returns %s (%s)", async (status) => {
      mockFetch({ [PROFILE_PATH]: failing(status) });

      const result = await fetchTypingStats();

      expectAllLeaderboardsNull(result);
      expect(result?.streak).toEqual({ current: 1, longest: 12 });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = warnSpy.mock.calls[0]!.map(String).join(" ");
      expect(logged).toContain("leaderboard");
      expect(logged).not.toContain("API_KEY");
    });

    it.each([
      ["no allTimeLbs", { name: "Chrome0" }],
      ["allTimeLbs null", { allTimeLbs: null }],
      ["time null", { allTimeLbs: { time: null } }],
      ["a null body", null],
    ])("nulls every leaderboard without warning when the profile has %s", async (_label, data) => {
      mockFetch({ [PROFILE_PATH]: ok(data) });

      const result = await fetchTypingStats();

      expectAllLeaderboardsNull(result);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it("attaches ranks only to the boards present in the profile", async () => {
      mockFetch({
        [PROFILE_PATH]: ok({ allTimeLbs: { time: { "60": { english: { rank: 18783, count: 527621 } } } } }),
      });

      const result = await fetchTypingStats();
      const byDuration = Object.fromEntries((result?.personalBests ?? []).map((pb) => [pb.seconds, pb.leaderboard]));

      expect(byDuration).toEqual({ 15: null, 30: null, 60: PB_60_ONLY_RANK });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it.each([
      ["a string rank", { rank: "21159", count: 535574 }],
      ["a zero rank", { rank: 0, count: 10 }],
      ["a rank above the entrant count", { rank: 11, count: 10 }],
      ["a NaN rank", { rank: Number.NaN, count: 5 }],
    ])("nulls only the affected board when 15s has %s", async (_label, english) => {
      mockFetch({
        [PROFILE_PATH]: ok({
          allTimeLbs: {
            time: {
              "15": { english },
              "60": { english: { rank: 18783, count: 527621 } },
            },
          },
        }),
      });

      const result = await fetchTypingStats();
      const pb15 = result?.personalBests.find((pb) => pb.seconds === 15);
      const pb60 = result?.personalBests.find((pb) => pb.seconds === 60);

      expect(pb15?.leaderboard).toBeNull();
      expect(pb60?.leaderboard).toEqual(PB_60_ONLY_RANK);
    });

    it("never creates a personal best card from a rank alone", async () => {
      mockFetch({ "/users/personalBests?mode=time&mode2=60": ok([]) });

      const result = await fetchTypingStats();

      expect(result?.personalBests.map((pb) => pb.seconds)).toEqual([15, 30]);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});

describe("describeError", () => {
  it("returns the full message for our own errors", () => {
    expect(describeError(new MonkeytypeApiError(500, "/users/stats"))).toContain("/users/stats");
  });

  it("returns only the name for foreign errors, so header values can never leak", () => {
    const leaky = new TypeError('Headers.append: "ApeKey sec\nret" is an invalid header value.');
    expect(describeError(leaky)).toBe("TypeError");
  });

  it("handles non-Error rejections", () => {
    expect(describeError("boom")).toBe("Unknown error");
  });
});

describe("formatters", () => {
  it.each([
    [134.38, "134"],
    [146.5, "147"],
  ])("formatWpm(%s) rounds to %s", (input, expected) => {
    expect(formatWpm(input)).toBe(expected);
  });

  it.each([
    [100, "100.0%"],
    [96.6, "96.6%"],
  ])("formatAccuracy(%s) renders %s", (input, expected) => {
    expect(formatAccuracy(input)).toBe(expected);
  });

  it.each([
    [0, "0 min"],
    [1799, "30 min"],
    [3600, "1.0 h"],
    [17132.65, "4.8 h"],
    [360000, "100 h"],
  ])("formatTimeTyping(%s) renders %s", (input, expected) => {
    expect(formatTimeTyping(input)).toBe(expected);
  });

  it.each([
    [21159, "#21,159"],
    [1, "#1"],
  ])("formatRank(%s) renders %s", (input, expected) => {
    expect(formatRank(input)).toBe(expected);
  });

  it.each([
    [21159, 535574, "top 4.0%"],
    [18783, 527621, "top 3.6%"],
    [1, 500000, "top 0.1%"],
    [1, 1, "top 100.0%"],
    [5, 0, "top 100.0%"],
    [11, 10, "top 100.0%"],
  ])("formatTopPercent(%s, %s) renders %s", (rank, total, expected) => {
    expect(formatTopPercent(rank, total)).toBe(expected);
  });

  it("formatTopPercent never renders NaN", () => {
    expect(formatTopPercent(Number.NaN, 100)).toBe("top 100.0%");
    expect(formatTopPercent(5, Number.NaN)).toBe("top 100.0%");
    expect(formatTopPercent(5, Number.POSITIVE_INFINITY)).toBe("top 100.0%");
  });
});

describe("hasLeaderboard", () => {
  it("matches the durations Monkeytype keeps an all-time board for", () => {
    expect(LEADERBOARD_DURATIONS).toEqual([15, 60]);
    expect(hasLeaderboard(15)).toBe(true);
    expect(hasLeaderboard(30)).toBe(false);
    expect(hasLeaderboard(60)).toBe(true);
  });

  it("formatTestCount adds thousands separators", () => {
    expect(formatTestCount(1234)).toBe("1,234");
  });

  it("formatAchievedAt renders the UTC month and year", () => {
    // new Date(1783380873396).toUTCString() === "Mon, 06 Jul 2026 23:34:33 GMT"
    expect(formatAchievedAt(1783380873396)).toBe("Jul 2026");
  });
});

describe("parseLeaderboardRank", () => {
  it("maps a valid board to rank and totalEntrants", () => {
    expect(parseLeaderboardRank({ rank: 21159, count: 535574 })).toEqual({
      rank: 21159,
      totalEntrants: 535574,
    });
  });

  it("accepts last place, where rank equals count", () => {
    expect(parseLeaderboardRank({ rank: 10, count: 10 })).toEqual({ rank: 10, totalEntrants: 10 });
  });

  it("rejects fractional ranks and counts", () => {
    expect(parseLeaderboardRank({ rank: 3.5, count: 100 })).toBeNull();
    expect(parseLeaderboardRank({ rank: 3, count: 100.5 })).toBeNull();
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a string", "rank"],
    ["an empty object", {}],
    ["a string rank", { rank: "5", count: 10 }],
    ["a string count", { rank: 5, count: "10" }],
    ["a missing count", { rank: 5 }],
    ["a rank below 1", { rank: 0, count: 10 }],
    ["a negative rank", { rank: -3, count: 10 }],
    ["a count below the rank", { rank: 11, count: 10 }],
    ["an infinite count", { rank: 5, count: Infinity }],
    ["an infinite rank", { rank: Infinity, count: Infinity }],
    ["a NaN count", { rank: 5, count: Number.NaN }],
  ])("returns null for %s", (_label, raw) => {
    expect(parseLeaderboardRank(raw)).toBeNull();
  });
});
