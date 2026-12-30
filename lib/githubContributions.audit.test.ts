import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildGithubView,
  fetchGithubCalendar,
  githubAccessibleName,
  loadGithubView,
  parseCalendar,
  type GithubCalendar,
} from "@/lib/githubContributions";
import { GITHUB_GRID, WIDE_WIDGET_WIDTH, WIDGET_SIZE, githubCellPosition } from "@/lib/phoneLayout";

/**
 * Independent audit of the GitHub contribution feature: secret hygiene, request
 * shape, parsing strictness, grid building and timeouts. Complements githubContributions.test.ts.
 */

const TOKEN = "ghp_FAKEsecretTOKEN0123456789abcdefXYZ";
const LEVEL_ENUMS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"] as const;
const FIRST_SUNDAY = Date.UTC(2025, 0, 5);
const DAY_MS = 86_400_000;

const isoDate = (i: number) => new Date(FIRST_SUNDAY + i * DAY_MS).toISOString().slice(0, 10);

function rawDay(week: number, weekday: number, count = 1, level = "FIRST_QUARTILE") {
  return { date: isoDate(week * 7 + weekday), contributionCount: count, contributionLevel: level, weekday };
}
function rawWeek(week: number, weekdays: number[] = [0, 1, 2, 3, 4, 5, 6], count = 1, level = "FIRST_QUARTILE") {
  return { contributionDays: weekdays.map((d) => rawDay(week, d, count, level)) };
}
function rawWeeks(n: number) {
  return Array.from({ length: n }, (_, i) => rawWeek(i));
}
function body(weeks: unknown): Record<string, unknown> {
  return { data: { user: { contributionsCollection: { contributionCalendar: { weeks } } } } };
}
function cal(weeks: unknown[]): GithubCalendar {
  const parsed = parseCalendar(body(weeks));
  if (!parsed) throw new Error("test calendar must parse");
  return parsed;
}

function respond(status: number, json: () => Promise<unknown>, extra: Record<string, unknown> = {}): Response {
  return { ok: status >= 200 && status < 300, status, json, ...extra } as unknown as Response;
}
function mockFetch(handler: (url: string, init: RequestInit) => Promise<Response>) {
  const mock = vi.fn(handler);
  vi.stubGlobal("fetch", mock);
  return mock;
}
const mockJson = (status: number, payload: unknown) => mockFetch(async () => respond(status, async () => payload));

/** Everything printed, including Error name, message, stack and cause chains. */
function dump(arg: unknown, seen = new Set<unknown>()): string {
  if (seen.has(arg)) return "";
  seen.add(arg);
  const parts = [inspect(arg, { depth: null, showHidden: true, getters: true })];
  if (arg instanceof Error) {
    parts.push(arg.name, arg.message, arg.stack ?? "", dump((arg as { cause?: unknown }).cause, seen));
  }
  return parts.join("\n");
}

const METHODS = ["log", "info", "warn", "error", "debug", "trace"] as const;
let spies: Record<(typeof METHODS)[number], ReturnType<typeof vi.spyOn>>;
const consoleOutput = () =>
  METHODS.flatMap((m) => spies[m].mock.calls.flatMap((args: unknown[]) => args.map((a) => dump(a)))).join("\n");
const consoleCalls = () => METHODS.reduce((n, m) => n + spies[m].mock.calls.length, 0);

beforeEach(() => {
  vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", TOKEN);
  spies = Object.fromEntries(
    METHODS.map((m) => [m, vi.spyOn(console, m).mockImplementation(() => undefined)]),
  ) as typeof spies;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- secret hygiene

describe("secret hygiene: the token never reaches console, return values or errors", () => {
  const echo = `Authorization: bearer ${TOKEN}`;
  const causeErr = () => {
    const err = new TypeError(`fetch failed: headers ${JSON.stringify({ authorization: `bearer ${TOKEN}` })}`);
    (err as { cause?: unknown }).cause = new Error(`inner ${echo}`, { cause: { headers: { Authorization: echo } } });
    err.stack = `TypeError: ${echo}\n    at fetch`;
    return err;
  };

  const scenarios: Array<[string, () => void]> = [
    ["success", () => void mockJson(200, body(rawWeeks(17)))],
    ["success with extra fields echoing the token", () => void mockJson(200, { ...body(rawWeeks(2)), extensions: { echo: TOKEN } })],
    ...[400, 401, 403, 404, 429, 500, 502, 503].map((s): [string, () => void] => [
      `status ${s} with a body and statusText echoing the token`,
      () =>
        void mockFetch(async () =>
          respond(s, async () => ({ message: echo }), { statusText: echo, text: async () => echo }),
        ),
    ]),
    ["200 with GraphQL errors echoing the header", () => void mockJson(200, { errors: [{ message: echo }], data: null })],
    ["200 with errors, extensions and path echoing the token", () => void mockJson(200, { errors: [{ message: "x", extensions: { h: echo }, path: [TOKEN] }] })],
    ["thrown fetch (message and cause echo headers)", () => void mockFetch(async () => { throw causeErr(); })],
    ["thrown non-Error string", () => void mockFetch(async () => { throw echo; })],
    ["thrown plain object", () => void mockFetch(async () => { throw { headers: { Authorization: echo } }; })],
    ["malformed JSON", () => void mockFetch(async () => respond(200, async () => { throw new SyntaxError(`Unexpected ${echo}`); }))],
    ["body read throws an error with a cause", () => void mockFetch(async () => respond(200, async () => { throw causeErr(); }))],
    ["unusable data echoing the token", () => void mockJson(200, { data: { user: { login: TOKEN } } })],
  ];

  it.each(scenarios)("%s", async (_name, arrange) => {
    arrange();
    let result: unknown;
    let view: unknown;
    await expect((async () => { result = await fetchGithubCalendar("octocat"); })()).resolves.toBeUndefined();
    await expect((async () => { view = await loadGithubView(); })()).resolves.toBeUndefined();
    const everything = [JSON.stringify(result), JSON.stringify(view), consoleOutput()].join("\n");
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toContain("FAKEsecret");
    expect(everything).not.toMatch(/bearer/i);
  });

  it("a timeout leaks nothing and logs one line", async () => {
    vi.useFakeTimers();
    mockFetch(() => new Promise<Response>(() => undefined));
    const pending = fetchGithubCalendar("octocat");
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toBeNull();
    expect(consoleOutput()).not.toContain("FAKEsecret");
    expect(consoleCalls()).toBe(1);
  });

  it("logs at most one line per failed attempt and nothing on success", async () => {
    mockJson(200, body(rawWeeks(3)));
    await fetchGithubCalendar("octocat");
    expect(consoleCalls()).toBe(0);
    mockJson(500, {});
    await fetchGithubCalendar("octocat");
    expect(consoleCalls()).toBe(1);
  });

  it("sends the token only in the Authorization header, never in the body or URL", async () => {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    await fetchGithubCalendar("octocat");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain(TOKEN);
    expect(String(init.body)).not.toContain(TOKEN);
    const headers = init.headers as Record<string, string>;
    expect(Object.entries(headers).filter(([, v]) => v.includes(TOKEN))).toEqual([["Authorization", `bearer ${TOKEN}`]]);
  });

  it.each(["", "   ", "tok en", "tok​en", "tok\nen"])("makes zero fetch calls for an unusable token %j", async (token) => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", token);
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await fetchGithubCalendar("octocat")).toBeNull();
    expect(await loadGithubView()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("makes zero fetch calls when GITHUB_CONTRIBUTIONS_TOKEN is unset", async () => {
    vi.stubEnv("GITHUB_CONTRIBUTIONS_TOKEN", undefined);
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await loadGithubView()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- request correctness

describe("request correctness", () => {
  async function sent(login: string) {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    await fetchGithubCalendar(login);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { next?: unknown }];
    return { url, init, parsed: JSON.parse(String(init.body)) as { query: string; variables: { login: string } } };
  }

  it("sends exactly one POST with the exact headers, body keys and no caching", async () => {
    const { url, init, parsed } = await sent("octocat");
    expect(url).toBe("https://api.github.com/graphql");
    expect(init.method).toBe("POST");
    expect(Object.keys(init.headers as object).sort()).toEqual(["Accept", "Authorization", "Content-Type", "User-Agent"]);
    expect((init.headers as Record<string, string>).Authorization).toBe(`bearer ${TOKEN}`);
    expect(Object.keys(parsed).sort()).toEqual(["query", "variables"]);
    // Fetched fresh on every visit; a `revalidate` alongside `no-store` would conflict in Next.
    expect(init.cache).toBe("no-store");
    expect(init.next).toBeUndefined();
  });

  it("uses an identical query text for every login; the login lives only in variables", async () => {
    const a = await sent("octocat");
    const b = await sent("a-b-c-1");
    expect(a.parsed.query).toBe(b.parsed.query);
    expect(b.parsed.variables).toEqual({ login: "a-b-c-1" });
    expect(a.parsed.query).toMatch(/\$login: String!/);
    expect(a.parsed.query).not.toContain("${");
    expect(a.parsed.query).not.toContain("octocat");
    expect(a.parsed.query).not.toContain("a-b-c-1");
  });

  it.each([
    'a"b',
    "a{b}",
    "a\nb",
    "octocat\n",
    " octocat",
    "${login}",
    "a${1+1}b",
    "a\\b",
    "a'b",
    "ａbc",
    "a".repeat(40),
    "",
  ])("never sends the hostile login %j anywhere", async (hostile) => {
    const fetchMock = mockJson(200, body(rawWeeks(1)));
    expect(await fetchGithubCalendar(hostile)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleCalls()).toBe(1);
  });
});

// ---------------------------------------------------------------- parsing strictness

describe("parsing strictness", () => {
  const dayWith = (patch: Record<string, unknown>) => body([{ contributionDays: [{ ...rawDay(0, 0), ...patch }] }]);
  const WRONG_TYPES: unknown[] = [undefined, null, true, false, [], {}, "x", "", "0", "3"];

  describe.each([
    ["date", [20250105, ...WRONG_TYPES]],
    ["contributionCount", [...WRONG_TYPES]],
    ["contributionLevel", [0, 1, ...WRONG_TYPES]],
    ["weekday", [...WRONG_TYPES, 0.5, NaN]],
  ])("field %s", (field, values) => {
    it.each(values as unknown[])("rejects %j", (value) => {
      expect(parseCalendar(dayWith({ [field]: value }))).toBeNull();
    });
  });

  it.each<[string, unknown]>([
    ["root a number", 1],
    ["root true", true],
    ["data a string", { data: "x" }],
    ["user an array", { data: { user: [] } }],
    ["user a string", { data: { user: "x" } }],
    ["collection an array", { data: { user: { contributionsCollection: [] } } }],
    ["calendar an array", { data: { user: { contributionsCollection: { contributionCalendar: [] } } } }],
    ["calendar null", { data: { user: { contributionsCollection: { contributionCalendar: null } } } }],
    ["weeks a string", body("abc")],
    ["weeks null", body(null)],
    ["week an array", body([[]])],
    ["week a number", body([1])],
    ["week a string", body(["x"])],
    ["contributionDays an object", body([{ contributionDays: {} }])],
    ["contributionDays null", body([{ contributionDays: null }])],
    ["a day an array", body([{ contributionDays: [[]] }])],
    ["a day a string", body([{ contributionDays: ["x"] }])],
    ["errors false", { ...body(rawWeeks(1)), errors: false }],
    ["errors an empty string", { ...body(rawWeeks(1)), errors: "" }],
    ["errors 0", { ...body(rawWeeks(1)), errors: 0 }],
  ])("returns null when %s", (_l, json) => {
    expect(parseCalendar(json)).toBeNull();
  });

  it("tolerates (and drops) unknown extra fields; errors:null and errors:undefined count as no errors", () => {
    const day = { ...rawDay(0, 0), color: "#fff", extra: { a: 1 } };
    const json = {
      ...body([{ firstDay: "2025-01-05", contributionDays: [day] }]),
      extensions: { cost: 1 },
      errors: null,
    };
    const parsed = parseCalendar(json);
    expect(parsed).toEqual({ weeks: [{ days: [{ date: "2025-01-05", count: 1, level: "low", weekday: 0 }] }] });
    expect(Object.keys(parsed!.weeks[0]!.days[0]!)).toEqual(["date", "count", "level", "weekday"]);
    expect(parseCalendar({ ...body(rawWeeks(1)), errors: undefined })).not.toBeNull();
  });

  it("rejects 0 days and 8 days in a week, accepts 1 and 7", () => {
    expect(parseCalendar(body([{ contributionDays: [] }]))).toBeNull();
    const eight = [...rawWeek(0).contributionDays, { ...rawDay(1, 0), weekday: 7 }];
    expect(parseCalendar(body([{ contributionDays: eight }]))).toBeNull();
    expect(parseCalendar(body([rawWeek(0, [6])]))?.weeks[0]?.days).toHaveLength(1);
    expect(parseCalendar(body([rawWeek(0)]))?.weeks[0]?.days).toHaveLength(7);
  });

  it("rejects duplicate dates and out-of-order days inside a week", () => {
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 3), rawDay(0, 3)] }]))).toBeNull();
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 4), rawDay(0, 3)] }]))).toBeNull();
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 6), rawDay(0, 0)] }]))).toBeNull();
  });

  it("PINNED GAP: does not cross-check dates between weeks (duplicate or out-of-order weeks are accepted)", () => {
    expect(parseCalendar(body([rawWeek(3), rawWeek(3)]))).not.toBeNull();
    expect(parseCalendar(body([rawWeek(5), rawWeek(1)]))).not.toBeNull();
    // A Monday in a far-away week still "matches its weekday".
    expect(parseCalendar(body([{ contributionDays: [rawDay(0, 0), { ...rawDay(20, 1) }] }]))).not.toBeNull();
  });

  it.each(["2026-02-30", "2025-02-29", "2025-13-01", "2025-00-10", "2025-01-00", "2025-04-31", "0000-01-01", "2025-1-05", " 2025-01-05", "2025-01-05 ", "2025-01-05\n", "2025/01/05", "２０２５-01-05", "2025-01-05T00:00:00Z"])(
    "rejects the invalid date %j",
    (date) => {
      expect(parseCalendar(dayWith({ date }))).toBeNull();
    },
  );

  it("accepts a real leap day only when the weekday matches", () => {
    // 2024-02-29 was a Thursday.
    expect(parseCalendar(dayWith({ date: "2024-02-29", weekday: 4 }))).not.toBeNull();
    expect(parseCalendar(dayWith({ date: "2024-02-29", weekday: 3 }))).toBeNull();
  });

  it.each([0, 1, 2, 3, 4, 5, 6])("rejects every wrong weekday for a Sunday date (weekday %i)", (weekday) => {
    expect(parseCalendar(dayWith({ weekday }))?.weeks.length ?? 0).toBe(weekday === 0 ? 1 : 0);
  });

  it.each([-1, -0.5, 1.5, 1e21, 2 ** 53, Number.MAX_SAFE_INTEGER + 2, Infinity, -Infinity, NaN, "5", "1e3"])(
    "rejects the count %j",
    (count) => {
      expect(parseCalendar(dayWith({ contributionCount: count }))).toBeNull();
    },
  );

  it.each([0, 1, 12345, Number.MAX_SAFE_INTEGER])("accepts the count %j", (count) => {
    expect(parseCalendar(dayWith({ contributionCount: count }))?.weeks[0]?.days[0]?.count).toBe(count);
  });

  it.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "prototype", "", " NONE", "NONE ", "NONE\n", "none", "First_Quartile", "FIFTH_QUARTILE"])(
    "rejects the level %j",
    (level) => {
      expect(parseCalendar(dayWith({ contributionLevel: level }))).toBeNull();
    },
  );

  it("is not fooled by prototype-pollution-shaped JSON", () => {
    const json = JSON.parse(
      `{"__proto__":{"polluted":true},"data":{"__proto__":{"polluted":true},"user":{"constructor":{"prototype":{"polluted":true}},"contributionsCollection":{"contributionCalendar":{"weeks":[{"__proto__":{"polluted":true},"contributionDays":[{"__proto__":{"polluted":true},"date":"2025-01-05","contributionCount":1,"contributionLevel":"NONE","weekday":0}]}]}}}}}`,
    );
    const parsed = parseCalendar(json);
    expect(parsed?.weeks[0]?.days[0]).toEqual({ date: "2025-01-05", count: 1, level: "none", weekday: 0 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((parsed as unknown as Record<string, unknown>).polluted).toBeUndefined();
    // An own "__proto__" level key must not resolve either.
    const hostile = JSON.parse(
      `{"date":"2025-01-05","contributionCount":1,"contributionLevel":"__proto__","weekday":0}`,
    );
    expect(parseCalendar(body([{ contributionDays: [hostile] }]))).toBeNull();
  });
});

// ---------------------------------------------------------------- grid building

describe("grid building", () => {
  const levelCal = (n: number) =>
    cal(Array.from({ length: n }, (_, i) => rawWeek(i, undefined, i, LEVEL_ENUMS[i % 5])));

  it("shows exactly the last 17 of 53 weeks, oldest on the left, with each week's own level", () => {
    const view = buildGithubView(levelCal(53));
    expect(view.weekCount).toBe(17);
    const expectedLevels = ["none", "low", "medium", "high", "highest"];
    for (let col = 1; col <= 17; col++) {
      const sourceWeek = 36 + col - 1;
      expect(view.cells.find((c) => c.col === col && c.row === 3)?.level).toBe(expectedLevels[sourceWeek % 5]);
    }
    expect(view.total).toBe(Array.from({ length: 17 }, (_, i) => (36 + i) * 7).reduce((a, b) => a + b, 0));
  });

  it("shows 17 weeks as-is and 18 weeks drops only the oldest", () => {
    expect(buildGithubView(levelCal(17)).total).toBe(Array.from({ length: 17 }, (_, i) => i * 7).reduce((a, b) => a + b, 0));
    expect(buildGithubView(levelCal(18)).total).toBe(Array.from({ length: 17 }, (_, i) => (i + 1) * 7).reduce((a, b) => a + b, 0));
  });

  it.each([1, 2, 16])("right-aligns %i weeks: columns %i..17 only", (n) => {
    const view = buildGithubView(levelCal(n));
    const cols = [...new Set(view.cells.map((c) => c.col))].sort((a, b) => a - b);
    expect(cols).toEqual(Array.from({ length: n }, (_, i) => 17 - n + 1 + i));
    expect(view.weekCount).toBe(n);
  });

  it.each([1, 2, 3, 4, 5, 6])("a current week of %i day(s) leaves the later rows of the last column empty", (days) => {
    const weeks = [...Array.from({ length: 16 }, (_, i) => rawWeek(i)), rawWeek(16, Array.from({ length: days }, (_, d) => d), 100)];
    const view = buildGithubView(cal(weeks));
    expect(view.cells.filter((c) => c.col === 17).map((c) => c.row)).toEqual(Array.from({ length: days }, (_, d) => d + 1));
    expect(view.cells.filter((c) => c.col < 17)).toHaveLength(16 * 7);
    expect(view.total).toBe(16 * 7 + days * 100);
  });

  it.each([1, 3, 6])("a first week with only its last %i day(s) has cells only in the bottom rows", (days) => {
    const weekdays = Array.from({ length: days }, (_, d) => 7 - days + d);
    const view = buildGithubView(cal([rawWeek(0, weekdays), ...Array.from({ length: 16 }, (_, i) => rawWeek(i + 1))]));
    expect(view.cells.filter((c) => c.col === 1).map((c) => c.row)).toEqual(weekdays.map((d) => d + 1));
    expect(view.cells).toHaveLength(days + 16 * 7);
  });

  it.each([0, 1, 2, 3, 4, 5, 6])("weekday %i is row %i+1 (Sunday top, Saturday bottom)", (weekday) => {
    const view = buildGithubView(cal([rawWeek(0, [weekday])]));
    expect(view.cells).toHaveLength(1);
    expect(view.cells[0]).toMatchObject({ row: weekday + 1, col: 17 });
  });

  it("never places two cells at the same position and keeps every cell inside the widget", () => {
    for (const n of [1, 5, 17, 30, 53]) {
      const view = buildGithubView(levelCal(n));
      const positions = view.cells.map((c) => {
        const r = githubCellPosition(c.row, c.col);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(WIDE_WIDGET_WIDTH);
        expect(r.y + r.height).toBeLessThanOrEqual(WIDGET_SIZE.height);
        return `${r.x},${r.y}`;
      });
      expect(new Set(positions).size).toBe(view.cells.length);
    }
  });

  it("the total counts displayed days only, even when hidden or missing days are huge", () => {
    const weeks = [rawWeek(0, undefined, 1_000_000), ...Array.from({ length: 16 }, (_, i) => rawWeek(i + 1, undefined, 1)), rawWeek(17, [0, 1], 2)];
    expect(buildGithubView(cal(weeks)).total).toBe(15 * 7 + 7 + 2 * 2);
  });

  it("maps all five levels to five distinct colours", () => {
    const levels = ["none", "low", "medium", "high", "highest"] as const;
    expect(Object.keys(GITHUB_GRID.colors).sort()).toEqual([...levels].sort());
    const colours = levels.map((l) => GITHUB_GRID.colors[l]);
    expect(new Set(colours).size).toBe(5);
    for (const c of colours) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    const view = buildGithubView(cal([{ contributionDays: LEVEL_ENUMS.map((l, d) => rawDay(0, d, 0, l)) }]));
    expect(view.cells.map((c) => c.level)).toEqual([...levels]);
  });
});

// ---------------------------------------------------------------- accessible names

describe("accessible names", () => {
  it.each([
    [0, 17, "GitHub contributions: 0 contributions in the last 17 weeks. Opens GitHub profile in a new tab."],
    [1, 17, "GitHub contributions: 1 contribution in the last 17 weeks. Opens GitHub profile in a new tab."],
    [2, 17, "GitHub contributions: 2 contributions in the last 17 weeks. Opens GitHub profile in a new tab."],
    [1, 1, "GitHub contributions: 1 contribution in the last week. Opens GitHub profile in a new tab."],
    [0, 1, "GitHub contributions: 0 contributions in the last week. Opens GitHub profile in a new tab."],
    [5, 2, "GitHub contributions: 5 contributions in the last 2 weeks. Opens GitHub profile in a new tab."],
  ])("githubAccessibleName(%i, %i)", (total, weeks, expected) => {
    expect(githubAccessibleName(total, weeks)).toBe(expected);
  });

  it("the view's name matches its own total and week count", () => {
    expect(buildGithubView(cal([rawWeek(0, [0], 1)])).accessibleName).toBe(githubAccessibleName(1, 1));
    expect(buildGithubView(cal([rawWeek(0, [0], 0)])).accessibleName).toContain("0 contributions in the last week");
  });
});

// ---------------------------------------------------------------- timeout

describe("timeout", () => {
  const ignoreSignal = () => new Promise<Response>(() => undefined);

  it("does not give up before 8000 ms but does at 8000 ms (signal ignored)", async () => {
    vi.useFakeTimers();
    mockFetch(ignoreSignal);
    let settled = false;
    const pending = fetchGithubCalendar("octocat").then((r) => ((settled = true), r));
    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(consoleOutput()).toContain("timed out");
  });

  it("gives up when headers arrive but the body never finishes and the signal is ignored", async () => {
    vi.useFakeTimers();
    mockFetch(async () => respond(200, () => new Promise<unknown>(() => undefined)));
    const pending = fetchGithubCalendar("octocat");
    await vi.advanceTimersByTimeAsync(8000);
    expect(await pending).toBeNull();
    expect(consoleCalls()).toBe(1);
  });

  it("a slow-but-in-time body resolves normally and leaves no timer", async () => {
    vi.useFakeTimers();
    mockFetch(async () => respond(200, () => new Promise((res) => setTimeout(() => res(body(rawWeeks(2))), 7000))));
    const pending = fetchGithubCalendar("octocat");
    await vi.advanceTimersByTimeAsync(7000);
    expect((await pending)?.weeks).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a late rejection after the deadline is not an unhandled rejection", async () => {
    vi.useFakeTimers();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      mockFetch((_u, init) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error(`aborted ${TOKEN}`)))));
      const pending = fetchGithubCalendar("octocat");
      await vi.advanceTimersByTimeAsync(8000);
      expect(await pending).toBeNull();
      await vi.advanceTimersByTimeAsync(10);
      expect(unhandled).not.toHaveBeenCalled();
      expect(consoleOutput()).not.toContain(TOKEN);
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});
