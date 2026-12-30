import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GITHUB_UNAVAILABLE_NAME,
  GithubApiError,
  buildGithubView,
  configuredLogin,
  describeGithubError,
  fetchGithubCalendar,
  githubAccessibleName,
  loadGithubView,
  loginFromProfileUrl,
  parseCalendar,
  type GithubCalendar,
  type GithubDay,
} from "@/lib/githubContributions";
import { GITHUB_GRID, githubCellPosition } from "@/lib/phoneLayout";

const TOKEN = "github_pat_FAKE_secret_value_123";
const LOGIN = "octocat";
const LEVEL_ENUMS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"] as const;

interface RawDay {
  date: string;
  contributionCount: number;
  contributionLevel: string;
  weekday: number;
}

/** Sunday 2025-01-05 starts the first synthetic week. */
const FIRST_SUNDAY = Date.UTC(2025, 0, 5);
const DAY_MS = 86_400_000;

function isoDate(dayIndex: number): string {
  return new Date(FIRST_SUNDAY + dayIndex * DAY_MS).toISOString().slice(0, 10);
}

function rawDay(weekIndex: number, weekday: number, count = 1, level = "FIRST_QUARTILE"): RawDay {
  return { date: isoDate(weekIndex * 7 + weekday), contributionCount: count, contributionLevel: level, weekday };
}

function rawWeek(weekIndex: number, weekdays: number[] = [0, 1, 2, 3, 4, 5, 6]) {
  return { contributionDays: weekdays.map((d) => rawDay(weekIndex, d)) };
}

function rawWeeks(count: number, weekdays?: number[]) {
  return Array.from({ length: count }, (_, i) => rawWeek(i, weekdays));
}

function body(weeks: unknown): unknown {
  return { data: { user: { contributionsCollection: { contributionCalendar: { weeks } } } } };
}

function calendar(weeks: number, weekdays?: number[]): GithubCalendar {
  const parsed = parseCalendar(body(rawWeeks(weeks, weekdays)));
  if (!parsed) throw new Error("test calendar must parse");
  return parsed;
}

type FetchMock = ReturnType<typeof vi.fn>;

function respond(status: number, json: () => Promise<unknown>): Response {
  return { ok: status >= 200 && status < 300, status, json } as unknown as Response;
}

function mockFetch(handler: (url: string, init: RequestInit) => Promise<Response>): FetchMock {
  const mock = vi.fn(handler);
  vi.stubGlobal("fetch", mock);
  return mock;
}

function mockJson(status: number, payload: unknown): FetchMock {
  return mockFetch(async () => respond(status, async () => payload));
}

function allLogged(spies: ReturnType<typeof vi.spyOn>[]): string {
  return spies.flatMap((spy) => spy.mock.calls).map((args: unknown[]) => args.map((a) => String(a)).join(" ")).join("\n");
}

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", TOKEN);
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loginFromProfileUrl / configuredLogin", () => {
  it("derives the login from a profile URL", () => {
    expect(loginFromProfileUrl("https://github.com/kruddra")).toBe("kruddra");
    expect(loginFromProfileUrl("https://www.github.com/a-b/")).toBe("a-b");
  });

  it.each([
    "https://github.com/",
    "https://github.com/a/b",
    "https://gitlab.com/kruddra",
    "http://github.com/kruddra",
    "https://github.com.evil.test/kruddra",
    "https://github.com/-bad",
    "https://github.com/bad-",
    "https://github.com/ba--d",
    `https://github.com/${"a".repeat(40)}`,
    "https://github.com/a%22b",
    "not a url",
  ])("rejects %s", (url) => {
    expect(loginFromProfileUrl(url)).toBeNull();
  });

  it("accepts a 39-character login", () => {
    expect(loginFromProfileUrl(`https://github.com/${"a".repeat(39)}`)).toBe("a".repeat(39));
  });

  it("derives the site owner's login from lib/data", () => {
    expect(configuredLogin()).toBe("kruddra");
  });
});

describe("fetchGithubCalendar: request", () => {
  it("makes no request without a token", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "");
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("makes no request for a missing or invalid login, and logs one line", async () => {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await fetchGithubCalendar(null)).toBeNull();
    expect(await fetchGithubCalendar("-bad")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("POSTs to the GraphQL endpoint with bearer auth, a user agent and no caching", async () => {
    const fetchMock = mockJson(200, body(rawWeeks(2)));
    expect(await fetchGithubCalendar(LOGIN)).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { next?: { revalidate?: number } }];
    expect(url).toBe("https://api.github.com/graphql");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`bearer ${TOKEN}`);
    expect(headers["User-Agent"]).toBeTruthy();
    expect(headers["Content-Type"]).toBe("application/json");
    expect(init.cache).toBe("no-store");
    expect(init.next).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends the login as a GraphQL variable, not in the query text", async () => {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    await fetchGithubCalendar(LOGIN);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as { query: string; variables: { login: string } };
    expect(sent.variables).toEqual({ login: LOGIN });
    expect(sent.query).toContain("$login");
    expect(sent.query).not.toContain(LOGIN);
  });

  it.each([
    'x") { id } #',
    "a\" } mutation { deleteRepo",
    "octocat\n{ viewer { login } }",
    "{ __schema { types { name } } }",
  ])("never sends a hostile login (%j) at all", async (hostile) => {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await fetchGithubCalendar(hostile)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("fetchGithubCalendar: failures return null with one safe log line", () => {
  it.each([401, 403, 429, 500, 502, 503])("status %i", async (status) => {
    mockJson(status, { message: `secret body ${TOKEN}` });
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    const line = allLogged([warn]);
    expect(line).toContain(String(status));
    expect(line).not.toContain("secret body");
  });

  it("200 carrying GraphQL errors", async () => {
    mockJson(200, { errors: [{ message: "Bad credentials" }], data: null });
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(allLogged([warn])).not.toContain("Bad credentials");
  });

  it("200 with errors next to otherwise valid data is still rejected", async () => {
    mockJson(200, { ...(body(rawWeeks(1)) as object), errors: [{ message: "partial" }] });
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
  });

  it("unknown user (user: null)", async () => {
    mockJson(200, { data: { user: null } });
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("malformed JSON", async () => {
    mockFetch(async () =>
      respond(200, async () => {
        throw new SyntaxError(`Unexpected token ${TOKEN}`);
      }),
    );
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(allLogged([warn])).not.toContain("Unexpected token");
  });

  it("a thrown fetch whose message echoes the headers", async () => {
    mockFetch(async () => {
      throw new TypeError(`Headers: {"authorization":"bearer ${TOKEN}"}`);
    });
    expect(await fetchGithubCalendar(LOGIN)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(allLogged([warn])).toContain("TypeError");
  });

  it("never leaks the token through any console method or the return value", async () => {
    const scenarios: Array<() => FetchMock> = [
      () => mockJson(401, { message: TOKEN }),
      () => mockJson(200, { errors: [{ message: TOKEN }] }),
      () =>
        mockFetch(async () => {
          throw new Error(`bearer ${TOKEN}`);
        }),
      () => mockJson(200, body(rawWeeks(2))),
    ];
    for (const scenario of scenarios) {
      scenario();
      const result = await fetchGithubCalendar(LOGIN);
      expect(JSON.stringify(result)).not.toContain(TOKEN);
    }
    expect(allLogged([warn, error, log])).not.toContain(TOKEN);
    expect(allLogged([warn, error, log])).not.toContain("secret");
  });

  it("describeGithubError exposes only our fixed label or an error name", () => {
    expect(describeGithubError(new GithubApiError(403, "request rejected"))).toBe(
      "GitHub contributions: request rejected (status 403)",
    );
    expect(describeGithubError(new TypeError(TOKEN))).toBe("TypeError");
    expect(describeGithubError(TOKEN)).toBe("Unknown error");
  });

  it("GithubApiError carries status and label", () => {
    const err = new GithubApiError(429, "request rejected");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("GithubApiError");
    expect([err.status, err.label]).toEqual([429, "request rejected"]);
  });
});

describe("fetchGithubCalendar: timeout", () => {
  function honourSignal(init: RequestInit): Promise<never> {
    return new Promise<never>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });
  }

  it("gives up when the response never arrives", async () => {
    vi.useFakeTimers();
    const fetchMock = mockFetch((_url, init) => honourSignal(init));
    const pending = fetchGithubCalendar(LOGIN);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.signal?.aborted).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(allLogged([warn])).toContain("timed out");
  });

  it("covers the body: headers arrive but the body stalls", async () => {
    vi.useFakeTimers();
    mockFetch(async (_url, init) => respond(200, () => honourSignal(init)));
    const pending = fetchGithubCalendar(LOGIN);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("still times out when the signal is ignored (background revalidation)", async () => {
    vi.useFakeTimers();
    mockFetch(() => new Promise<Response>(() => undefined));
    const pending = fetchGithubCalendar(LOGIN);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toBeNull();
  });

  it("does not time out a response that arrives in time and leaves no timer behind", async () => {
    vi.useFakeTimers();
    mockJson(200, body(rawWeeks(1)));
    const result = await fetchGithubCalendar(LOGIN);
    expect(result).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("parseCalendar", () => {
  const valid = () => body(rawWeeks(3));

  it("parses a valid response", () => {
    const parsed = parseCalendar(valid());
    expect(parsed?.weeks).toHaveLength(3);
    expect(parsed?.weeks[0]?.days[0]).toEqual({ date: "2025-01-05", count: 1, level: "low", weekday: 0 });
  });

  it.each(LEVEL_ENUMS)("accepts level %s", (level) => {
    const json = body([{ contributionDays: [rawDay(0, 0, 2, level)] }]);
    expect(parseCalendar(json)).not.toBeNull();
  });

  it("maps the five enum values to five levels in order", () => {
    const days = LEVEL_ENUMS.map((level, i) => rawDay(0, i, 0, level));
    const parsed = parseCalendar(body([{ contributionDays: days }]));
    expect(parsed?.weeks[0]?.days.map((d) => d.level)).toEqual(["none", "low", "medium", "high", "highest"]);
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["a string", "x"],
    ["an array", []],
    ["no data", {}],
    ["data null", { data: null }],
    ["data as array", { data: [] }],
    ["user missing", { data: {} }],
    ["user null", { data: { user: null } }],
    ["no collection", { data: { user: {} } }],
    ["collection null", { data: { user: { contributionsCollection: null } } }],
    ["no calendar", { data: { user: { contributionsCollection: {} } } }],
    ["weeks missing", body(undefined)],
    ["weeks not an array", body({})],
    ["weeks empty", body([])],
    ["week null", body([null])],
    ["week without days", body([{}])],
    ["days not an array", body([{ contributionDays: "x" }])],
    ["a week with no days", body([{ contributionDays: [] }])],
    ["a week with 8 days", body([{ contributionDays: [...rawWeek(0).contributionDays, rawDay(1, 0)] }])],
    ["a day null", body([{ contributionDays: [null] }])],
    ["errors present", { ...(valid() as object), errors: [{ message: "x" }] }],
    ["errors present but empty", { ...(valid() as object), errors: [] }],
  ])("returns null for %s", (_label, json) => {
    expect(parseCalendar(json)).toBeNull();
  });

  const badDays: Array<[string, Partial<Record<keyof RawDay, unknown>>]> = [
    ["date missing", { date: undefined }],
    ["date not a string", { date: 20250105 }],
    ["date not ISO", { date: "01/05/2025" }],
    ["date with time", { date: "2025-01-05T00:00:00Z" }],
    ["date not real", { date: "2025-02-30" }],
    ["count negative", { contributionCount: -1 }],
    ["count fractional", { contributionCount: 1.5 }],
    ["count NaN", { contributionCount: NaN }],
    ["count Infinity", { contributionCount: Infinity }],
    ["count a string", { contributionCount: "3" }],
    ["count missing", { contributionCount: undefined }],
    ["unknown level", { contributionLevel: "FIFTH_QUARTILE" }],
    ["lowercase level", { contributionLevel: "none" }],
    ["level a number", { contributionLevel: 2 }],
    ["level inherited key", { contributionLevel: "constructor" }],
    ["weekday negative", { weekday: -1 }],
    ["weekday 7", { weekday: 7 }],
    ["weekday fractional", { weekday: 0.5 }],
    ["weekday a string", { weekday: "0" }],
    ["weekday not matching the date", { weekday: 3 }],
  ];

  it.each(badDays)("returns null when %s", (_label, patch) => {
    const day = { ...rawDay(0, 0), ...patch };
    expect(parseCalendar(body([{ contributionDays: [day] }]))).toBeNull();
  });

  it("returns null for repeated or unordered weekdays in a week", () => {
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 1), rawDay(0, 1)] }]))).toBeNull();
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 2), rawDay(0, 1)] }]))).toBeNull();
  });

  it("returns null if any single week among valid ones is bad", () => {
    const weeks = [...rawWeeks(2), { contributionDays: [{ ...rawDay(2, 0), contributionCount: -3 }] }];
    expect(parseCalendar(body(weeks))).toBeNull();
  });

  it("accepts zero counts and partial weeks of 1 to 7 days", () => {
    const weeks = [
      rawWeek(0, [3, 4, 5, 6]),
      { contributionDays: [rawDay(1, 0, 0, "NONE")] },
      rawWeek(2),
    ];
    expect(parseCalendar(body(weeks))?.weeks.map((w) => w.days.length)).toEqual([4, 1, 7]);
  });
});

describe("buildGithubView", () => {
  const at = (cells: ReturnType<typeof buildGithubView>["cells"], row: number, col: number) =>
    cells.find((c) => c.row === row && c.col === col);

  it("puts Sunday on row 1 and Saturday on row 7, one column per week", () => {
    const view = buildGithubView(calendar(17));
    expect(view.cells).toHaveLength(119);
    expect(at(view.cells, 1, 1)).toMatchObject({ level: "low", bigCorner: "top-left" });
    expect(at(view.cells, 7, 17)).toEqual({ row: 7, col: 17, level: "low" });
    for (const cell of view.cells) expect(() => githubCellPosition(cell.row, cell.col)).not.toThrow();
  });

  it("maps a known date to its cell (Sunday 2025-01-12 is week 2, row 1; Saturday 2025-01-18 row 7)", () => {
    const weeks = [rawWeek(0), rawWeek(1)];
    weeks[1]!.contributionDays[0] = rawDay(1, 0, 9, "FOURTH_QUARTILE");
    weeks[1]!.contributionDays[6] = rawDay(1, 6, 4, "SECOND_QUARTILE");
    const parsed = parseCalendar(body(weeks));
    expect(parsed?.weeks[1]?.days[0]?.date).toBe("2025-01-12");
    expect(parsed?.weeks[1]?.days[6]?.date).toBe("2025-01-18");
    const view = buildGithubView(parsed!);
    expect(at(view.cells, 1, 17)).toMatchObject({ level: "highest", bigCorner: "top-right" });
    expect(at(view.cells, 7, 17)).toMatchObject({ level: "medium" });
    expect(at(view.cells, 1, 16)).toMatchObject({ level: "low" });
  });

  it("right-aligns fewer than 17 weeks and leaves the left columns empty", () => {
    const view = buildGithubView(calendar(3));
    expect(view.weekCount).toBe(3);
    expect(view.cells).toHaveLength(21);
    expect(Math.min(...view.cells.map((c) => c.col))).toBe(15);
    expect(Math.max(...view.cells.map((c) => c.col))).toBe(17);
    expect(view.cells.some((c) => c.bigCorner === "top-left" || c.bigCorner === "bottom-left")).toBe(false);
    expect(at(view.cells, 1, 17)?.bigCorner).toBe("top-right");
  });

  it("keeps only the newest 17 of 53 weeks", () => {
    const parsed = parseCalendar(
      body(Array.from({ length: 53 }, (_, i) => ({ contributionDays: rawWeek(i).contributionDays.map((d) => ({ ...d, contributionCount: i })) }))),
    )!;
    const view = buildGithubView(parsed);
    expect(view.weekCount).toBe(17);
    expect(view.cells).toHaveLength(119);
    // weeks 36..52 are shown: 7 days each, count = week index.
    const expected = Array.from({ length: 17 }, (_, i) => (36 + i) * 7).reduce((a, b) => a + b, 0);
    expect(view.total).toBe(expected);
  });

  it("draws no cell for future days of the current week (week ends on Tuesday)", () => {
    const weeks = [...rawWeeks(16), rawWeek(16, [0, 1, 2])];
    const view = buildGithubView(parseCalendar(body(weeks))!);
    expect(view.cells).toHaveLength(16 * 7 + 3);
    expect(view.cells.filter((c) => c.col === 17).map((c) => c.row)).toEqual([1, 2, 3]);
    expect(at(view.cells, 1, 17)?.bigCorner).toBe("top-right");
    expect(at(view.cells, 7, 1)?.bigCorner).toBe("bottom-left");
  });

  it("draws no cell for the missing days of a short first week", () => {
    const weeks = [rawWeek(0, [4, 5, 6]), ...rawWeeks(16).map((_, i) => rawWeek(i + 1))];
    const view = buildGithubView(parseCalendar(body(weeks))!);
    expect(view.cells.filter((c) => c.col === 1).map((c) => c.row)).toEqual([5, 6, 7]);
    expect(at(view.cells, 1, 1)).toBeUndefined();
    expect(at(view.cells, 7, 1)?.bigCorner).toBe("bottom-left");
  });

  it("sums only the displayed weeks", () => {
    const view = buildGithubView(calendar(2));
    expect(view.total).toBe(14);
    expect(view.accessibleName).toBe(githubAccessibleName(14, 2));
  });

  it("emits unique cells in the grid", () => {
    const view = buildGithubView(calendar(17));
    expect(new Set(view.cells.map((c) => `${c.row},${c.col}`)).size).toBe(view.cells.length);
    expect(Math.max(...view.cells.map((c) => c.col))).toBeLessThanOrEqual(GITHUB_GRID.columns);
  });
});

describe("accessible names", () => {
  it("names the live widget with the total", () => {
    expect(githubAccessibleName(342, 17)).toBe(
      "GitHub contributions: 342 contributions in the last 17 weeks. Opens GitHub profile in a new tab.",
    );
  });

  it("uses the singular for exactly one contribution, and 0 stays plural", () => {
    expect(githubAccessibleName(1, 17)).toContain("1 contribution in");
    expect(githubAccessibleName(0, 17)).toContain("0 contributions in");
  });

  it("says unavailable, never zero, for the placeholder", () => {
    expect(GITHUB_UNAVAILABLE_NAME).toBe(
      "GitHub contributions unavailable. Opens GitHub profile in a new tab.",
    );
  });

  it("names the number of weeks actually shown", () => {
    expect(githubAccessibleName(5, 3)).toContain("in the last 3 weeks");
    expect(githubAccessibleName(5, 1)).toContain("in the last week.");
  });
});

describe("loadGithubView", () => {
  it("is null without a token and makes no request", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", "");
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await loadGithubView()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("queries the configured login and returns the view", async () => {
    const fetchMock = mockJson(200, body(rawWeeks(17)));
    const view = await loadGithubView();
    expect(view?.cells).toHaveLength(119);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body)).variables).toEqual({ login: "kruddra" });
  });

  it("is null on an error status", async () => {
    mockJson(401, {});
    expect(await loadGithubView()).toBeNull();
  });
});

describe("types", () => {
  it("GithubDay has the documented fields", () => {
    const day: GithubDay = { date: "2025-01-05", count: 0, level: "none", weekday: 0 };
    expect(Object.keys(day)).toEqual(["date", "count", "level", "weekday"]);
  });
});
