import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/__fixtures__/openMeteoWaterloo.json";

// Runs the real lib/weather.ts behind the handler with only fetch mocked, so the headers and
// bodies asserted here are what a client would actually receive.

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Route = typeof import("@/app/api/weather/route");
let route: Route;

function mockFetch(responder: (url: string, init: RequestInit) => Response | Promise<Response> = () => json(fixture)) {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => responder(String(input), init ?? {}));
  vi.stubGlobal("fetch", fn);
  return fn;
}

const request = (headers: Record<string, string> = {}): Request =>
  new Request("http://localhost/api/weather", { headers });

const TOKYO = {
  "x-vercel-ip-city": "Tokyo",
  "x-vercel-ip-latitude": "35.6762",
  "x-vercel-ip-longitude": "139.6503",
  "x-vercel-ip-country": "JP",
};
const LOS_ANGELES = {
  "x-vercel-ip-city": "Los%20Angeles",
  "x-vercel-ip-latitude": "34.0522",
  "x-vercel-ip-longitude": "-118.2437",
  "x-vercel-ip-country": "US",
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-23T21:34:00Z"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  for (const name of ["log", "error", "debug"] as const) vi.spyOn(console, name).mockImplementation(() => {});
  vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "1");
  vi.resetModules();
  route = await import("@/app/api/weather/route");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function assertHeaders(res: Response, cacheControl: string): void {
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe(cacheControl);
  expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
  expect([...res.headers.keys()].filter((h) => h.startsWith("access-control-"))).toStrictEqual([]);
  expect(res.headers.has("set-cookie")).toBe(false);
  expect(res.headers.get("Cache-Control")).not.toMatch(/public|s-maxage/);
  expect(res.headers.has("Vary")).toBe(false);
}

function consoleText(): string {
  return (["warn", "info", "log", "error", "debug"] as const)
    .flatMap((name) => vi.mocked(console[name]).mock.calls.flat())
    .map(String)
    .join("\n")
    .toLowerCase();
}

describe("GET /api/weather end to end (fetch mocked)", () => {
  it("serves the default Waterloo answer with no headers", async () => {
    mockFetch();
    const res = await route.GET(request());
    assertHeaders(res, "private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      status: "live",
      location: { city: "Waterloo", source: "default" },
      unit: "C",
    });
    expect(body.hourly).toHaveLength(6);
  });

  it("serves different cities and units to different visitors", async () => {
    mockFetch();
    const tokyo = await (await route.GET(request(TOKYO))).json();
    const la = await (await route.GET(request(LOS_ANGELES))).json();
    expect(tokyo).toMatchObject({ location: { city: "Tokyo", source: "headers" }, unit: "C" });
    expect(la).toMatchObject({ location: { city: "Los Angeles", source: "headers" }, unit: "F" });
  });

  it.each([
    ["upstream 500", () => new Response("boom", { status: 500 })],
    ["upstream 429", () => new Response("", { status: 429, headers: { "Retry-After": "20" } })],
    ["upstream 400", () => json({ error: true, reason: "bad" }, 400)],
    ["malformed JSON", () => new Response("{", { status: 200 })],
    ["network error", () => { throw new TypeError("fetch failed"); }],
  ])("%s: 200 unavailable, private cache, no extra keys", async (_label, responder) => {
    mockFetch(responder);
    const res = await route.GET(request(TOKYO));
    assertHeaders(res, "private, no-store");
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
  });

  it("returns unavailable when the request times out", async () => {
    mockFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const pending = route.GET(request());
    await vi.advanceTimersByTimeAsync(3000);
    const res = await pending;
    assertHeaders(res, "private, no-store");
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
  });

  it("never reflects hostile header values in the body, headers or logs", async () => {
    const fetchMock = mockFetch();
    const res = await route.GET(
      request({ ...TOKYO, "x-vercel-ip-city": "<script>alert(1)</script>%E0%A4%A", "x-vercel-ip-latitude": "999" }),
    );
    const text = await res.text();
    const everything = `${text}\n${[...res.headers].join("\n")}`;
    expect(JSON.parse(text)).toMatchObject({ location: { city: "Waterloo", source: "default" } });
    expect(everything).not.toContain("script");
    expect(everything).not.toContain("999");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("999");
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("script");
  });

  it("serves a second request inside the TTL from memory", async () => {
    const fetchMock = mockFetch();
    await route.GET(request(TOKYO));
    await route.GET(request(TOKYO));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Audit additions
// ---------------------------------------------------------------------------

describe("privacy through the HTTP handler", () => {
  const KITCHENER = { ...TOKYO, "x-vercel-ip-city": "Kitchener", "x-vercel-ip-latitude": "43.46", "x-vercel-ip-longitude": "-80.52", "x-vercel-ip-country": "CA" };
  const DETROIT = { ...KITCHENER, "x-vercel-ip-city": "Detroit", "x-vercel-ip-country": "US" };

  it("concurrent visitors in one rounded cell share one upstream call but never a city", async () => {
    let release: (res: Response) => void = () => {};
    const fetchMock = mockFetch(() => new Promise<Response>((resolve) => { release = resolve; }));
    const calls = [route.GET(request(KITCHENER)), route.GET(request()), route.GET(request({ ...KITCHENER, "x-vercel-ip-city": "Cambridge" }))];
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(json(fixture));
    const bodies = await Promise.all((await Promise.all(calls)).map((r) => r.json()));
    expect(bodies.map((b) => b.location)).toStrictEqual([
      { city: "Kitchener", source: "headers" },
      { city: "Waterloo", source: "default" },
      { city: "Cambridge", source: "headers" },
    ]);
  });

  it("a Fahrenheit and a Celsius visitor at the same coordinates get their own unit and numbers", async () => {
    const fetchMock = mockFetch((url) =>
      json({ ...fixture, current: { ...fixture.current, temperature_2m: url.includes("fahrenheit") ? 70.4 : 21.4 } }),
    );
    const [us, ca] = await Promise.all([route.GET(request(DETROIT)), route.GET(request(KITCHENER))]);
    const [usBody, caBody] = [await us.json(), await ca.json()];
    expect([usBody.unit, usBody.current.temperature, usBody.location.city]).toStrictEqual(["F", 70, "Detroit"]);
    expect([caBody.unit, caBody.current.temperature, caBody.location.city]).toStrictEqual(["C", 21, "Kitchener"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const again = await (await route.GET(request(KITCHENER))).json();
    expect([again.unit, again.current.temperature]).toStrictEqual(["C", 21]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a cache hit for another visitor never carries the first visitor's city", async () => {
    mockFetch();
    await route.GET(request(KITCHENER));
    const text = await (await route.GET(request({ ...KITCHENER, "x-vercel-ip-city": "Guelph" }))).text();
    expect(text).toContain("Guelph");
    expect(text).not.toContain("Kitchener");
  });

  it.each([
    ["US", { ...TOKYO, "x-vercel-ip-city": "New%20York", "x-vercel-ip-latitude": "40.7128", "x-vercel-ip-longitude": "-74.0060", "x-vercel-ip-country": "US" }],
    ["JP", TOKYO],
    ["default", {}],
  ])("%s: the body and headers contain no coordinates, country or timezone", async (_label, headers) => {
    mockFetch(() => json({ ...fixture, latitude: 40.710335, longitude: -73.99307, timezone: "America/New_York", utc_offset_seconds: -18000, country_code: "US" }));
    const res = await route.GET(request(headers));
    const everything = `${await res.text()}\n${[...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n")}`;
    for (const leak of ["latitude=", "\"latitude", "\"longitude", "timezone", "America/", "Asia/", "40.7", "-74", "35.6", "139.6", "\"US\"", "\"JP\"", "country", "offset"]) {
      expect(everything, leak).not.toContain(leak);
    }
  });

  it("the query string, request body and cookies change nothing", async () => {
    const fetchMock = mockFetch();
    const res = await route.GET(
      new Request("http://localhost/api/weather?latitude=1&longitude=2&city=Evil&country=US", {
        method: "POST",
        body: '{"city":"Evil"}',
        headers: { cookie: "city=Evil", origin: "https://evil.example" },
      }),
    );
    expect(await res.json()).toMatchObject({ location: { city: "Waterloo", source: "default" }, unit: "C" });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://api.open-meteo.com/v1/forecast?latitude=43.5&longitude=-80.5&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&temperature_unit=celsius&timezone=auto&forecast_days=2",
    );
    assertHeaders(res, "private, no-store");
  });
});

describe("handler logging never contains header-derived text", () => {
  const MARKED = {
    "x-vercel-ip-city": "Zxqville%20%C3%9Cnique",
    "x-vercel-ip-latitude": "12.3456",
    "x-vercel-ip-longitude": "-65.4321",
    "x-vercel-ip-country": "kz",
  };
  const FORBIDDEN = ["zxqville", "ünique", "%c3", "12.3", "65.4", "kz", "x-vercel", "latitude", "longitude", "open-meteo.com", "http"];

  it.each([
    ["500", () => new Response("Zxqville 12.3456", { status: 500 })],
    ["429", () => new Response("", { status: 429, headers: { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" } })],
    ["400", () => json({ error: true, reason: "latitude 12.3456 Zxqville" }, 400)],
    ["malformed", () => json({ current: "Zxqville" })],
    ["network", () => { throw new TypeError("fetch failed https://api.open-meteo.com/v1/forecast?latitude=12.3&longitude=-65.4"); }],
  ])("%s: nothing derived from the headers reaches console", async (_label, responder) => {
    mockFetch(responder);
    const res = await route.GET(request(MARKED));
    assertHeaders(res, "private, no-store");
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
    const logs = consoleText();
    for (const forbidden of FORBIDDEN) expect(logs, forbidden).not.toContain(forbidden);
  });

  it("the success path logs nothing", async () => {
    mockFetch();
    await route.GET(request(MARKED));
    expect(consoleText()).toBe("");
  });
});

describe("headers on every upstream outcome, with a visitor's own headers", () => {
  it.each([
    ["live", () => json(fixture), "private, no-store"],
    ["500", () => new Response("", { status: 500 }), "private, no-store"],
    ["503", () => new Response("", { status: 503 }), "private, no-store"],
    ["400", () => json({ error: true, reason: "x" }, 400), "private, no-store"],
    ["404", () => new Response("", { status: 404 }), "private, no-store"],
    ["429", () => new Response("", { status: 429 }), "private, no-store"],
    ["error flag", () => json({ error: true, reason: "x" }), "private, no-store"],
    ["wrong shape", () => json({}), "private, no-store"],
    ["not JSON", () => new Response("nope"), "private, no-store"],
    ["network", () => { throw new TypeError("fetch failed"); }, "private, no-store"],
  ])("%s", async (_label, responder, cacheControl) => {
    mockFetch(responder);
    const res = await route.GET(
      new Request("http://localhost/api/weather", { headers: { ...TOKYO, origin: "https://evil.example", cookie: "a=b" } }),
    );
    assertHeaders(res, cacheControl);
  });

  it("a cache hit and the pause both keep the private headers", async () => {
    const fetchMock = mockFetch();
    await route.GET(request(TOKYO));
    assertHeaders(await route.GET(request(TOKYO)), "private, no-store");
    fetchMock.mockImplementation(async () => new Response("", { status: 429, headers: { "Retry-After": "30" } }));
    assertHeaders(await route.GET(request(LOS_ANGELES)), "private, no-store");
    assertHeaders(await route.GET(request(TOKYO)), "private, no-store");
    assertHeaders(await route.GET(request(LOS_ANGELES)), "private, no-store");
  });
});

describe("geolocation header trust through the route", () => {
  it("serves the default city and ignores forged headers when not on Vercel", async () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    vi.stubEnv("VERCEL", "");
    const fetchMock = mockFetch();
    const res = await route.GET(request(TOKYO));
    const body = await res.json();
    expect(body.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(fetchMock.mock.calls[0][0]).toContain("latitude=43.5&longitude=-80.5");
    assertHeaders(res, "private, no-store");
  });

  it("serves the visitor's city on Vercel", async () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    vi.stubEnv("VERCEL", "1");
    mockFetch();
    const body = await (await route.GET(request(TOKYO))).json();
    expect(body.location).toStrictEqual({ city: "Tokyo", source: "headers" });
  });
});
