import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/__fixtures__/openMeteoWaterloo.json";
import type { WeatherResponse } from "@/types/weather";

type Weather = typeof import("@/lib/weather");
let weather: Weather;

const NOW = new Date("2026-11-23T21:34:00Z");

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

interface Body {
  current: Record<string, unknown>;
  hourly: Record<string, unknown[]>;
  daily: Record<string, unknown[]>;
  [key: string]: unknown;
}

function body(mutate?: (b: Body) => void): Body {
  const copy = structuredClone(fixture) as unknown as Body;
  mutate?.(copy);
  return copy;
}

type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

function mockFetch(responder: Responder = () => json(body())) {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => responder(String(input), init ?? {}));
  vi.stubGlobal("fetch", fn);
  return fn;
}

const hang: Responder = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });

const VISITOR = {
  "x-vercel-ip-city": "Tokyo",
  "x-vercel-ip-latitude": "35.6762",
  "x-vercel-ip-longitude": "139.6503",
  "x-vercel-ip-country": "JP",
};

function req(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/weather", { headers });
}

function at(lat: string, lon: string, country = "JP", city = "Somewhere"): Request {
  return req({
    "x-vercel-ip-city": city,
    "x-vercel-ip-latitude": lat,
    "x-vercel-ip-longitude": lon,
    "x-vercel-ip-country": country,
  });
}

// Fills the cache with hundreds of keys, far more than the upstream budget allows in a burst.
function bulk(request: Request): Promise<WeatherResponse> {
  weather.resetUpstreamBudget();
  return weather.getWeather(request);
}

function live(result: WeatherResponse) {
  if (result.status !== "live") throw new Error("expected a live response");
  return result;
}

function loggedText(): string {
  const spies = [console.warn, console.info, console.log, console.error, console.debug];
  return spies
    .flatMap((spy) => vi.mocked(spy).mock.calls.flat())
    .map((arg) => (arg instanceof Error ? `${arg.name} ${arg.message} ${arg.stack ?? ""}` : String(arg)))
    .join("\n");
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  for (const name of ["warn", "info", "log", "error", "debug"] as const) {
    vi.spyOn(console, name).mockImplementation(() => {});
  }
  // Header-driven cases run with the development override on; "geo header trust" turns it off.
  vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "1");
  vi.resetModules();
  weather = await import("@/lib/weather");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("location handling", () => {
  it("uses Waterloo, source default and Celsius with no headers", async () => {
    const fetchMock = mockFetch();
    const result = live(await weather.getWeather(req()));
    expect(result.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(result.unit).toBe("C");
    expect(fetchMock.mock.calls[0][0]).toContain("latitude=43.5&longitude=-80.5");
  });

  it("uses the visitor's city with source headers", async () => {
    mockFetch();
    const result = live(await weather.getWeather(req(VISITOR)));
    expect(result.location).toStrictEqual({ city: "Tokyo", source: "headers" });
  });

  it("falls back to the whole default when a single header is invalid", async () => {
    const fetchMock = mockFetch();
    const result = live(await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-country": "JPN" })));
    expect(result.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(fetchMock.mock.calls[0][0]).toContain("latitude=43.5&longitude=-80.5");
  });

  it("returns partial headers as the default", async () => {
    mockFetch();
    const result = live(await weather.getWeather(req({ "x-vercel-ip-city": "Tokyo" })));
    expect(result.location.city).toBe("Waterloo");
  });

  it("does not return coordinates, country or timezone", async () => {
    mockFetch();
    const text = JSON.stringify(await weather.getWeather(req(VISITOR)));
    for (const leak of ["35.", "139.", "JP", "latitude", "longitude", "timezone", "Asia", "Toronto"]) {
      expect(text).not.toContain(leak);
    }
  });
});

describe("hostile headers", () => {
  const HOSTILE: Array<[string, Record<string, string>]> = [
    ["script city", { "x-vercel-ip-city": "%3Cscript%3Ealert(1)%3C%2Fscript%3E" }],
    ["raw script city", { "x-vercel-ip-city": "<script>alert(1)</script>" }],
    ["bad percent escape", { "x-vercel-ip-city": "%E0%A4%A" }],
    ["over-long city", { "x-vercel-ip-city": "z".repeat(5000) }],
    ["latitude 999", { "x-vercel-ip-latitude": "999" }],
    ["non-numeric longitude", { "x-vercel-ip-longitude": "evil&latitude=1" }],
    ["url-injection latitude", { "x-vercel-ip-latitude": "1&hourly=x" }],
    ["lower-case country", { "x-vercel-ip-country": "u1" }],
    ["3-letter country", { "x-vercel-ip-country": "USA" }],
    ["scientific notation", { "x-vercel-ip-latitude": "1e1" }],
  ];

  it.each(HOSTILE)("%s: default location, never throws, nothing reflected or logged", async (_label, bad) => {
    const fetchMock = mockFetch();
    const result = await weather.getWeather(req({ ...VISITOR, ...bad }));
    const text = JSON.stringify(result);

    expect(live(result).location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(fetchMock.mock.calls[0][0]).toBe(weather.buildForecastUrl(43.5, -80.5, "C"));
    for (const value of Object.values(bad)) expect(text).not.toContain(value);
    expect(text).not.toContain("script");
    expect(loggedText()).not.toContain("script");
  });

  it("a control or bidi character is stripped, so the city is the clean one", async () => {
    mockFetch();
    const result = live(await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-city": "To%00ky%E2%80%AEo" })));
    expect(result.location.city).toBe("Tokyo");
  });
});

describe("upstream URL", () => {
  it("contains only rounded coordinates", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(at("43.4643", "-80.5204", "CA"));
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("latitude=43.5&longitude=-80.5");
    expect(url).not.toContain("43.4643");
    expect(url).not.toContain("80.5204");
  });

  it("rounds -0.04 to 0 in the URL", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(at("-0.04", "10.04"));
    expect(String(fetchMock.mock.calls[0][0])).toContain("latitude=0&longitude=10");
  });

  it("sends only the documented parameters and never the city or country", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(at("35.6762", "139.6503", "JP", "Tokyo"));
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect([...url.searchParams.keys()].sort()).toStrictEqual(
      ["current", "daily", "forecast_days", "hourly", "latitude", "longitude", "temperature_unit", "timezone"].sort(),
    );
    expect(url.searchParams.get("timezone")).toBe("auto");
    expect(url.searchParams.get("forecast_days")).toBe("2");
    expect(url.search).not.toContain("Tokyo");
    expect(url.search).not.toContain("JP");
  });

  it("sends no body, cookies or custom headers", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req({ ...VISITOR, cookie: "a=b", "user-agent": "x", "x-forwarded-for": "9.9.9.9" }));
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
    expect(init.cache).toBe("no-store");
  });
});

describe("units", () => {
  it("has the contract's Fahrenheit set", () => {
    expect([...weather.FAHRENHEIT_COUNTRIES].sort()).toStrictEqual(
      ["US", "BS", "BZ", "KY", "LR", "PW", "FM", "MH", "PR", "GU", "VI", "AS", "MP", "UM"].sort(),
    );
  });

  it.each([
    ["US", "F", "fahrenheit"],
    ["PR", "F", "fahrenheit"],
    ["us", "F", "fahrenheit"],
    ["CA", "C", "celsius"],
    ["GB", "C", "celsius"],
    ["JP", "C", "celsius"],
  ])("country %s uses %s", async (country, unit, upstream) => {
    const fetchMock = mockFetch();
    const result = live(await weather.getWeather(at("40.7", "-74", country)));
    expect(result.unit).toBe(unit);
    expect(String(fetchMock.mock.calls[0][0])).toContain(`temperature_unit=${upstream}`);
  });
});

describe("normalisation", () => {
  it("maps the recorded Waterloo response", async () => {
    mockFetch();
    const result = live(await weather.getWeather(req()));
    expect(result).toStrictEqual({
      status: "live",
      location: { city: "Waterloo", source: "default" },
      unit: "C",
      current: { temperature: 3, condition: "Partly cloudy", glyph: "partly-cloudy-day", isDay: true },
      high: 11,
      low: -2,
      hourly: [
        { hour: 16, glyph: "partly-cloudy-day", temperature: 3 },
        expect.objectContaining({ hour: 17 }),
        expect.objectContaining({ hour: 18 }),
        expect.objectContaining({ hour: 19 }),
        expect.objectContaining({ hour: 20 }),
        expect.objectContaining({ hour: 21 }),
      ],
    });
    expect(result.hourly).toHaveLength(6);
    for (const h of result.hourly) {
      expect(Number.isInteger(h.temperature)).toBe(true);
      expect(Object.keys(h).sort()).toStrictEqual(["glyph", "hour", "temperature"]);
    }
  });

  it("returns exactly the contract keys and no upstream extras", async () => {
    mockFetch(() => json({ ...body(), evil: "<script>", elevation: 332, timezone: "America/Toronto" }));
    const result = live(await weather.getWeather(req()));
    expect(Object.keys(result).sort()).toStrictEqual(["current", "high", "hourly", "location", "low", "status", "unit"]);
    expect(Object.keys(result.current).sort()).toStrictEqual(["condition", "glyph", "isDay", "temperature"]);
    expect(JSON.stringify(result)).not.toContain("script");
  });

  it("makes hourly[0] equal the headline, using the current block", async () => {
    mockFetch(() => json(body((b) => { b.current.temperature_2m = 7.6; b.current.weather_code = 61; })));
    const result = live(await weather.getWeather(req()));
    expect(result.current.temperature).toBe(8);
    expect(result.hourly[0]).toStrictEqual({ hour: 16, glyph: result.current.glyph, temperature: 8 });
  });

  it("rounds to integers and never returns -0", async () => {
    mockFetch(() =>
      json(body((b) => {
        b.current.temperature_2m = -0.2;
        b.daily.temperature_2m_max[0] = -0.4;
        b.daily.temperature_2m_min[0] = -1.5;
      })),
    );
    const result = live(await weather.getWeather(req()));
    expect(Object.is(result.current.temperature, 0)).toBe(true);
    expect(Object.is(result.high, 0)).toBe(true);
    expect(result.low).toBe(-1);
  });

  it("uses each hour's own is_day for its glyph", async () => {
    mockFetch(() =>
      json(body((b) => {
        for (const i of [17, 18]) b.hourly.weather_code[i] = 0;
        b.hourly.is_day[17] = 1;
        b.hourly.is_day[18] = 0;
      })),
    );
    const result = live(await weather.getWeather(req()));
    expect(result.hourly[1].glyph).toBe("sun");
    expect(result.hourly[2].glyph).toBe("moon");
  });

  it("reports an unknown integer code as the neutral Weather label", async () => {
    mockFetch(() => json(body((b) => { b.current.weather_code = 123; })));
    const result = live(await weather.getWeather(req()));
    expect(result.current).toMatchObject({ condition: "Weather", glyph: "cloud" });
  });

  it("uses a night glyph and isDay false after dark", async () => {
    mockFetch(() => json(body((b) => { b.current.is_day = 0; b.current.weather_code = 0; })));
    const result = live(await weather.getWeather(req()));
    expect(result.current).toMatchObject({ glyph: "moon", isDay: false, condition: "Clear" });
  });
});

describe("hourly selection", () => {
  const setCurrent = (time: string) => (b: Body) => { b.current.time = time; };

  it("starts at hour 16 for 16:30", async () => {
    mockFetch();
    expect(live(await weather.getWeather(req())).hourly.map((h) => h.hour)).toStrictEqual([16, 17, 18, 19, 20, 21]);
  });

  it("crosses midnight at 23:15", async () => {
    mockFetch(() => json(body(setCurrent("2026-11-23T23:15"))));
    expect(live(await weather.getWeather(req())).hourly.map((h) => h.hour)).toStrictEqual([23, 0, 1, 2, 3, 4]);
  });

  it("starts at hour 0 for 00:00 and uses that day's high and low", async () => {
    mockFetch(() => json(body(setCurrent("2026-11-24T00:00"))));
    const result = live(await weather.getWeather(req()));
    expect(result.hourly.map((h) => h.hour)).toStrictEqual([0, 1, 2, 3, 4, 5]);
    expect(result.high).toBe(1);
    expect(result.low).toBe(-5);
  });

  it("takes high and low from the matching date only", async () => {
    mockFetch(() => json(body(setCurrent("2026-11-23T10:05"))));
    const result = live(await weather.getWeather(req()));
    expect([result.high, result.low]).toStrictEqual([11, -2]);
  });

  it.each([
    ["current hour missing from the series", (b: Body) => { b.current.time = "2026-12-25T10:00"; }],
    ["not enough slots after the current hour", (b: Body) => { b.current.time = "2026-11-24T20:00"; }],
    ["daily date missing", (b: Body) => { b.daily.time = ["2030-01-01", "2030-01-02"]; }],
    ["malformed current.time", (b: Body) => { b.current.time = "yesterday"; }],
    ["current.time not a string", (b: Body) => { b.current.time = 1700000000; }],
    ["hourly time not on the hour", (b: Body) => { b.hourly.time[18] = "2026-11-23T18:30"; }],
    ["hourly time not a string", (b: Body) => { b.hourly.time[18] = null; }],
  ])("is unavailable when %s", async (_label, mutate) => {
    mockFetch(() => json(body(mutate)));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
  });
});

describe("malformed upstream bodies", () => {
  const CASES: Array<[string, (b: Body) => void]> = [
    ["null temperature in a used slot", (b) => { b.hourly.temperature_2m[19] = null; }],
    ["string temperature in a used slot", (b) => { b.hourly.temperature_2m[19] = "5"; }],
    ["null code in a used slot", (b) => { b.hourly.weather_code[19] = null; }],
    ["float code in a used slot", (b) => { b.hourly.weather_code[19] = 3.5; }],
    ["is_day of 2", (b) => { b.hourly.is_day[19] = 2; }],
    ["is_day true (boolean)", (b) => { b.current.is_day = true; }],
    ["null current code", (b) => { b.current.weather_code = null; }],
    ["float current code", (b) => { b.current.weather_code = 2.5; }],
    ["string current code", (b) => { b.current.weather_code = "2"; }],
    ["current temperature NaN-like string", (b) => { b.current.temperature_2m = "NaN"; }],
    ["current temperature out of range", (b) => { b.current.temperature_2m = 500; }],
    ["daily max out of range", (b) => { b.daily.temperature_2m_max[0] = -999; }],
    ["daily max null", (b) => { b.daily.temperature_2m_max[0] = null; }],
    ["daily min missing", (b) => { delete b.daily.temperature_2m_min; }],
    ["missing current block", (b) => { delete (b as Record<string, unknown>).current; }],
    ["current not an object", (b) => { (b as Record<string, unknown>).current = "x"; }],
    ["missing hourly block", (b) => { delete (b as Record<string, unknown>).hourly; }],
    ["hourly arrays of unequal length", (b) => { b.hourly.temperature_2m.pop(); }],
    ["code array shorter", (b) => { b.hourly.weather_code.length = 10; }],
    ["is_day array longer", (b) => { b.hourly.is_day.push(1); }],
    ["hourly time not an array", (b) => { (b.hourly as Record<string, unknown>).time = "x"; }],
    ["missing daily block", (b) => { delete (b as Record<string, unknown>).daily; }],
    ["error flag with 200", (b) => { b.error = true; b.reason = "UPSTREAM-REASON-LEAK"; }],
  ];

  it.each(CASES)("%s gives unavailable", async (_label, mutate) => {
    mockFetch(() => json(body(mutate)));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(loggedText()).not.toContain("UPSTREAM-REASON-LEAK");
  });

  it.each([
    ["an array", []],
    ["null", null],
    ["a string", "hello"],
    ["a number", 7],
  ])("%s as the whole body gives unavailable", async (_label, value) => {
    mockFetch(() => json(value));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
  });

  it("treats non-JSON as unavailable", async () => {
    mockFetch(() => new Response("<html>oops</html>", { status: 200 }));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(loggedText()).toContain("malformed");
    expect(loggedText()).not.toContain("oops");
  });

  it("ignores an unread slot (index of the current hour) being null since 'now' uses the current block", async () => {
    mockFetch(() => json(body((b) => { b.hourly.temperature_2m[16] = null; })));
    expect((await weather.getWeather(req())).status).toBe("live");
  });
});

describe("upstream failures", () => {
  const unavailable = { status: "unavailable" };

  it("maps 400 with an error body to unavailable and never logs the reason", async () => {
    mockFetch(() => json({ error: true, reason: "UPSTREAM-REASON-LEAK latitude" }, 400));
    expect(await weather.getWeather(req())).toStrictEqual(unavailable);
    expect(loggedText()).toContain("400");
    expect(loggedText()).not.toContain("UPSTREAM-REASON-LEAK");
  });

  it("maps another 4xx to unavailable", async () => {
    mockFetch(() => new Response("", { status: 404 }));
    expect(await weather.getWeather(req())).toStrictEqual(unavailable);
  });

  it.each([500, 502, 503])("maps %i to unavailable", async (status) => {
    mockFetch(() => new Response("boom", { status }));
    expect(await weather.getWeather(req())).toStrictEqual(unavailable);
  });

  it("maps a network error to unavailable without logging the URL or coordinates", async () => {
    mockFetch(() => {
      throw new TypeError("fetch failed https://api.open-meteo.com/v1/forecast?latitude=35.7&longitude=139.7");
    });
    expect(await weather.getWeather(at("35.6762", "139.6503", "JP", "Tokyo"))).toStrictEqual(unavailable);
    const logs = loggedText();
    expect(logs).toContain("network");
    for (const secret of ["open-meteo", "35.7", "139.7", "Tokyo", "latitude"]) expect(logs).not.toContain(secret);
  });

  it("aborts at 3 seconds and reports unavailable", async () => {
    const fetchMock = mockFetch(hang);
    const pending = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(2999);
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
    expect(await pending).toStrictEqual(unavailable);
    expect(loggedText()).toContain("timed out");
  });

  it("does not retry within a request", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never throws even if the pipeline throws something unexpected", async () => {
    mockFetch(() => ({ ok: true, status: 200, json: () => { throw new RangeError("secret-detail"); } }) as unknown as Response);
    expect(await weather.getWeather(req())).toStrictEqual(unavailable);
    expect(loggedText()).not.toContain("secret-detail");
  });

  it("logs once per state change, not per request", async () => {
    mockFetch(() => new Response("", { status: 500 }));
    for (let i = 0; i < 3; i += 1) {
      await weather.getWeather(req());
      await vi.advanceTimersByTimeAsync(11_000);
    }
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe("rate limiting (429)", () => {
  async function trip(retryAfter?: string) {
    const fetchMock = mockFetch(() =>
      new Response("", { status: 429, headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter } }),
    );
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    return fetchMock;
  }

  it.each([
    ["0", 5],
    ["3", 5],
    ["20", 20],
    ["9999", 60],
    ["abc", 30],
    [undefined, 30],
  ])("Retry-After %s pauses every key for %i seconds then resumes", async (header, seconds) => {
    const fetchMock = await trip(header);

    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
    // A different key is paused too.
    expect(await weather.getWeather(at("35.6", "139.6"))).toStrictEqual({ status: "unavailable" });
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockImplementation(async () => json(body()));
    await vi.advanceTimersByTimeAsync(1);
    expect((await weather.getWeather(req())).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still serves live cache entries during a pause", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    fetchMock.mockImplementation(async () => new Response("", { status: 429 }));
    await weather.getWeather(at("35.6", "139.6"));
    expect((await weather.getWeather(req())).status).toBe("live");
  });
});

describe("cache", () => {
  it("serves a second call within 300 seconds without fetching", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(299_000);
    expect((await weather.getWeather(req())).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refetches after the TTL", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(300_000);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keys on rounded coordinates and unit, ignoring city and country", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(at("35.61", "139.62", "JP", "Alpha"));
    await weather.getWeather(at("35.64", "139.58", "KR", "Beta"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await weather.getWeather(at("35.61", "139.62", "US", "Gamma"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await weather.getWeather(at("35.9", "139.62", "JP", "Delta"));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never gives one visitor another visitor's city, even in the same cell", async () => {
    mockFetch();
    const first = live(await weather.getWeather(at("35.61", "139.62", "JP", "Alpha")));
    const second = live(await weather.getWeather(at("35.64", "139.58", "JP", "Beta")));
    const anon = live(await weather.getWeather(req()));
    expect(first.location.city).toBe("Alpha");
    expect(second.location.city).toBe("Beta");
    expect(anon.location).toStrictEqual({ city: "Waterloo", source: "default" });
  });

  it("gives two visitors in different places different results", async () => {
    mockFetch((url) => {
      const tokyo = url.includes("latitude=35.7");
      return json(body((b) => { b.current.temperature_2m = tokyo ? 12.2 : 24.4; b.current.is_day = tokyo ? 0 : 1; }));
    });
    const tokyo = live(await weather.getWeather(at("35.6762", "139.6503", "JP", "Tokyo")));
    const la = live(await weather.getWeather(at("34.0522", "-118.2437", "US", "Los Angeles")));
    expect(tokyo.location.city).toBe("Tokyo");
    expect(la.location.city).toBe("Los Angeles");
    expect([tokyo.unit, la.unit]).toStrictEqual(["C", "F"]);
    expect([tokyo.current.temperature, la.current.temperature]).toStrictEqual([12, 24]);
    expect([tokyo.current.isDay, la.current.isDay]).toStrictEqual([false, true]);
  });

  it("is bounded: inserting more than the cap keeps the size at the cap and evicts the oldest", async () => {
    const fetchMock = mockFetch();
    const cap = weather.MAX_CACHE_ENTRIES;
    for (let i = 0; i < cap + 1; i += 1) await bulk(at(String(i % 90), String(Math.floor(i / 90)), "JP"));
    expect(fetchMock).toHaveBeenCalledTimes(cap + 1);
    expect(weather.weatherCacheSize()).toBe(cap);

    fetchMock.mockClear();
    await bulk(at(String(cap % 90), String(Math.floor(cap / 90)), "JP")); // newest: still cached
    expect(fetchMock).not.toHaveBeenCalled();
    // The first insert was the default key ((0, 0) is rejected, so i = 0 resolves to Waterloo): evicted.
    await bulk(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(weather.weatherCacheSize()).toBe(cap);
  });

  it("sweeps expired entries before evicting live ones", async () => {
    const cap = weather.MAX_CACHE_ENTRIES;
    // Failures expire after 10s; fill the cache with them, then add live entries.
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    for (let i = 0; i < cap; i += 1) await bulk(at(String(i % 90), String(Math.floor(i / 90) + 1), "JP"));
    expect(weather.weatherCacheSize()).toBe(cap);

    await vi.advanceTimersByTimeAsync(11_000);
    fetchMock.mockImplementation(async () => json(body()));
    await bulk(req());
    expect(weather.weatherCacheSize()).toBe(1);
  });

  it("de-duplicates concurrent requests per key", async () => {
    let release: (res: Response) => void = () => {};
    const fetchMock = mockFetch(() => new Promise<Response>((resolve) => { release = resolve; }));
    const calls = Array.from({ length: 10 }, (_, i) => weather.getWeather(at("35.6", "139.6", "JP", `City${i}`)));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    release(json(body()));
    const results = (await Promise.all(calls)).map(live);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.location.city)).toStrictEqual(Array.from({ length: 10 }, (_, i) => `City${i}`));
  });

  it("does not de-duplicate across different keys", async () => {
    const fetchMock = mockFetch(hang);
    void weather.getWeather(at("35.6", "139.6"));
    void weather.getWeather(at("10.2", "20.4"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
  });

  it("clears the in-flight entry after a failure so the next call retries later", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(10_000);
    fetchMock.mockImplementation(async () => json(body()));
    expect((await weather.getWeather(req())).status).toBe("live");
  });

  it.each([
    ["5xx / network", () => new Response("", { status: 503 }), 10],
    ["malformed", () => json({ nope: true }), 30],
    ["400", () => json({ error: true, reason: "x" }, 400), 60],
    ["other 4xx", () => new Response("", { status: 404 }), 60],
  ])("remembers a %s failure for exactly %i seconds", async (_label, make, seconds) => {
    const fetchMock = mockFetch(make);
    await weather.getWeather(req());
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never serves a degraded result as live", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    await weather.getWeather(req());
    fetchMock.mockImplementation(async () => json(body()));
    expect((await weather.getWeather(req())).status).toBe("unavailable");
  });
});

describe("cache-control helper", () => {
  it("is private and never stored, for every status", () => {
    expect(weather.CACHE_CONTROL).toBe("private, no-store");
  });
});

describe("WeatherApiError", () => {
  it("carries status, reason and a safe default message", () => {
    const error = new weather.WeatherApiError(429, undefined, { reason: "rate_limited", retryAfterSeconds: 9 });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("WeatherApiError");
    expect(error.message).toBe("Open-Meteo request failed with status 429");
    expect([error.status, error.reason, error.retryAfterSeconds]).toStrictEqual([429, "rate_limited", 9]);
  });

  it("describeError reveals only our own messages", () => {
    expect(weather.describeError(new weather.WeatherApiError(500))).toBe("Open-Meteo request failed with status 500");
    expect(weather.describeError(new TypeError("https://secret?latitude=1"))).toBe("TypeError");
    expect(weather.describeError("x")).toBe("Unknown error");
  });
});

describe("privacy of logs", () => {
  it("never passes headers, city or coordinates to console on any failure path", async () => {
    const request = at("35.6762", "139.6503", "JP", "Tokyo");
    const failures: Responder[] = [
      () => new Response("", { status: 500 }),
      () => json({ error: true, reason: "latitude 35.6762 Tokyo" }, 400),
      () => new Response("", { status: 429 }),
      () => json({ error: true, reason: "35.6762" }),
      () => new Response("not json 35.6762", { status: 200 }),
      () => { throw new TypeError("fetch failed https://api.open-meteo.com/v1/forecast?latitude=35.7"); },
    ];
    for (const failure of failures) {
      vi.resetModules();
      weather = await import("@/lib/weather");
      mockFetch(failure);
      await weather.getWeather(request);
    }
    const logs = loggedText();
    expect(logs).not.toBe("");
    for (const secret of ["Tokyo", "35.6", "35.7", "139.6", "139.7", "latitude", "open-meteo", "x-vercel", "JP"]) {
      expect(logs).not.toContain(secret);
    }
  });

  it("never logs anything on the success path", async () => {
    mockFetch();
    await weather.getWeather(req(VISITOR));
    expect(loggedText()).toBe("");
  });
});

// ===========================================================================
// Audit additions
// ===========================================================================

/** Every one of these must be absent from anything a visitor or a log can see. */
const MARKERS = {
  encodedCity: "Zxqville%20%C3%9Cnique",
  decodedCity: "Zxqville Ünique",
  latitude: "12.3456",
  longitude: "-65.4321",
  country: "kz",
};
const markerRequest = () =>
  req({
    "x-vercel-ip-city": MARKERS.encodedCity,
    "x-vercel-ip-latitude": MARKERS.latitude,
    "x-vercel-ip-longitude": MARKERS.longitude,
    "x-vercel-ip-country": MARKERS.country,
  });
const FORBIDDEN_IN_LOGS = [
  "zxqville",
  "ünique",
  "%c3%9c",
  "12.3",
  "65.4",
  "12.34",
  "65.43",
  "kz",
  "x-vercel",
  "latitude",
  "longitude",
  "api.open-meteo.com",
  "http",
  "?",
];

function allConsoleArgs(): unknown[] {
  return (["warn", "info", "log", "error", "debug"] as const).flatMap((name) => vi.mocked(console[name]).mock.calls.flat());
}

const GLYPH_SET = new Set(["sun", "moon", "cloud", "partly-cloudy-day", "partly-cloudy-night", "rain", "snow", "thunderstorm", "fog"]);
const LABEL_SET = new Set([
  "Clear", "Mostly clear", "Partly cloudy", "Cloudy", "Fog", "Drizzle", "Freezing drizzle", "Rain",
  "Freezing rain", "Snow", "Snow grains", "Showers", "Snow showers", "Thunderstorm", "Weather",
]);

/** The n-th distinct whole-degree cell: lat 0..79, lon from 1 (so never exactly 0, 0). */
const cell = (i: number, country = "JP", city = `City${i}`) => at(String(i % 80), String(Math.floor(i / 80) + 1), country, city);

/** Body whose temperature depends on the unit asked for, so unit mix-ups show in the numbers. */
const byUnit: Responder = (url) =>
  json(body((b) => {
    const f = url.includes("temperature_unit=fahrenheit");
    b.current.temperature_2m = f ? 70.4 : 21.4;
    b.daily.temperature_2m_max[0] = f ? 80.2 : 26.8;
    b.daily.temperature_2m_min[0] = f ? 60.1 : 15.6;
  }));

describe("privacy isolation between visitors", () => {
  it("two visitors who round to the same coordinates each get only their own city", async () => {
    const fetchMock = mockFetch();
    const alice = live(await weather.getWeather(at("35.61", "139.62", "JP", "Alice%20Town")));
    const bob = live(await weather.getWeather(at("35.64", "139.58", "JP", "Bobville")));
    const alice2 = live(await weather.getWeather(at("35.61", "139.62", "JP", "Alice%20Town")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(alice.location.city).toBe("Alice Town");
    expect(bob.location.city).toBe("Bobville");
    expect(alice2.location.city).toBe("Alice Town");
    expect(JSON.stringify(bob)).not.toContain("Alice");
    expect(JSON.stringify(alice2)).not.toContain("Bob");
  });

  it("a visitor who rounds into the default cell never gets Waterloo, and the default never gets their city", async () => {
    const fetchMock = mockFetch();
    const kitchener = live(await weather.getWeather(at("43.46", "-80.52", "CA", "Kitchener")));
    const anon = live(await weather.getWeather(req()));
    const kitchener2 = live(await weather.getWeather(at("43.46", "-80.52", "CA", "Kitchener")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(kitchener.location).toStrictEqual({ city: "Kitchener", source: "headers" });
    expect(anon.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(kitchener2.location).toStrictEqual({ city: "Kitchener", source: "headers" });
  });

  it("concurrent visitors share ONE upstream call but each gets their own city and source", async () => {
    let release: (res: Response) => void = () => {};
    const fetchMock = mockFetch(() => new Promise<Response>((resolve) => { release = resolve; }));
    const calls = [
      weather.getWeather(at("43.46", "-80.52", "CA", "Kitchener")),
      weather.getWeather(req()),
      weather.getWeather(at("43.54", "-80.46", "CA", "Guelph")),
      weather.getWeather(at("43.5", "-80.5", "CA", "Waterloo")),
    ];
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(json(body()));
    const results = (await Promise.all(calls)).map(live);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.location)).toStrictEqual([
      { city: "Kitchener", source: "headers" },
      { city: "Waterloo", source: "default" },
      { city: "Guelph", source: "headers" },
      { city: "Waterloo", source: "headers" },
    ]);
  });

  it("a Fahrenheit and a Celsius visitor at the same coordinates never share unit, numbers or city, in flight or cached", async () => {
    const fetchMock = mockFetch(byUnit);
    const first = await Promise.all([
      weather.getWeather(at("43.46", "-80.52", "US", "Detroit")),
      weather.getWeather(at("43.46", "-80.52", "CA", "Kitchener")),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [us, ca] = first.map(live);
    expect([us.unit, us.current.temperature, us.high, us.low, us.location.city]).toStrictEqual(["F", 70, 80, 60, "Detroit"]);
    expect([ca.unit, ca.current.temperature, ca.high, ca.low, ca.location.city]).toStrictEqual(["C", 21, 27, 16, "Kitchener"]);

    // Again, now from the cache, in the opposite order and with other cities.
    const cachedCa = live(await weather.getWeather(at("43.46", "-80.52", "CA", "Cambridge")));
    const cachedUs = live(await weather.getWeather(at("43.46", "-80.52", "US", "Buffalo")));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect([cachedCa.unit, cachedCa.current.temperature, cachedCa.location.city]).toStrictEqual(["C", 21, "Cambridge"]);
    expect([cachedUs.unit, cachedUs.current.temperature, cachedUs.location.city]).toStrictEqual(["F", 70, "Buffalo"]);
  });

  it("asks upstream for the unit of the country, not of whoever filled the cache first", async () => {
    const fetchMock = mockFetch(byUnit);
    await weather.getWeather(at("43.46", "-80.52", "CA", "Kitchener"));
    await weather.getWeather(at("43.46", "-80.52", "PR", "Ponce"));
    const units = fetchMock.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("temperature_unit"));
    expect(units).toStrictEqual(["celsius", "fahrenheit"]);
  });

  it("a cached entry never carries the city of the visitor who filled it", async () => {
    mockFetch();
    await weather.getWeather(markerRequest());
    const other = await weather.getWeather(at("12.3", "-65.4", "KZ", "Someone%20Else"));
    const text = JSON.stringify(other).toLowerCase();
    expect(live(other).location.city).toBe("Someone Else");
    expect(text).not.toContain("zxqville");
    expect(text).not.toContain("ünique");
  });

  it("a cached entry served to a visitor with bad headers is labelled Waterloo/default, never the filler's city", async () => {
    mockFetch();
    await weather.getWeather(markerRequest());
    const anon = live(await weather.getWeather(req({ "x-vercel-ip-city": "Nobody" })));
    expect(anon.location).toStrictEqual({ city: "Waterloo", source: "default" });
  });

  it("responses do not share a mutable location object", async () => {
    mockFetch();
    const a = live(await weather.getWeather(at("35.6", "139.6", "JP", "Alpha")));
    const b = live(await weather.getWeather(at("35.6", "139.6", "JP", "Beta")));
    expect(a.location).not.toBe(b.location);
    expect(a.current).not.toBe(b.current);
  });

  it.each([
    ["US visitor", at("40.7128", "-74.0060", "US", "New%20York")],
    ["JP visitor", at("35.6762", "139.6503", "JP", "Tokyo")],
    ["PR visitor", at("18.2208", "-66.5901", "PR", "San%20Juan")],
    ["default", req()],
  ])("%s: the body never contains coordinates, country or timezone, even when upstream sends them", async (_label, request) => {
    mockFetch(() =>
      json({
        ...body(),
        latitude: 40.710335,
        longitude: -73.99307,
        timezone: "America/New_York",
        timezone_abbreviation: "GMT-5",
        utc_offset_seconds: -18000,
        elevation: 32.4,
        country_code: "US",
        country: "United States",
        generationtime_ms: 0.0123,
      }),
    );
    const text = JSON.stringify(await weather.getWeather(request));
    for (const leak of [
      "latitude", "longitude", "timezone", "country", "offset", "elevation", "generationtime",
      "40.7", "-74", "73.99", "35.6", "139.6", "66.5", "18.2", "America/", "Asia/", "GMT",
      "\"US\"", "\"JP\"", "\"PR\"", "\"CA\"", "United States",
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("returns exactly the location keys city and source", async () => {
    mockFetch();
    const result = live(await weather.getWeather(markerRequest()));
    expect(Object.keys(result.location).sort()).toStrictEqual(["city", "source"]);
  });
});

describe("nothing derived from headers reaches console.*", () => {
  const SECRET_REASON = "UPSTREAM-REASON-LEAK";
  const leakyBody = `${MARKERS.decodedCity} ${MARKERS.latitude} ${MARKERS.longitude} ${SECRET_REASON}`;

  const FAILURES: Array<[string, Responder, number?]> = [
    ["500", () => new Response(leakyBody, { status: 500 })],
    ["502", () => new Response(leakyBody, { status: 502 })],
    ["400 with a reason", () => json({ error: true, reason: leakyBody }, 400)],
    ["404", () => new Response(leakyBody, { status: 404 })],
    ["429", () => new Response(leakyBody, { status: 429, headers: { "Retry-After": "7" } })],
    ["429 with an HTTP-date", () => new Response("", { status: 429, headers: { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" } })],
    ["200 error flag", () => json({ error: true, reason: leakyBody })],
    ["200 wrong shape", () => json({ current: leakyBody })],
    ["200 not JSON", () => new Response(leakyBody, { status: 200 })],
    ["fetch throws an Error echoing the URL", (url) => { throw new TypeError(`fetch failed ${url} ${leakyBody}`); }],
    ["fetch throws an Error with a cause", (url) => { throw new Error("outer", { cause: new Error(`inner ${url}`) }); }],
    ["fetch throws a string", (url) => { throw `boom ${url} ${leakyBody}`; }],
    ["json() throws an Error echoing the data", () => ({ ok: true, status: 200, headers: new Headers(), json: () => { throw new SyntaxError(leakyBody); } }) as unknown as Response],
    ["timeout", hang, 3000],
  ];

  it.each(FAILURES)("failure path %s logs no header-derived text and only strings", async (_label, responder, advance) => {
    mockFetch(responder);
    const pending = weather.getWeather(markerRequest());
    if (advance) await vi.advanceTimersByTimeAsync(advance);
    expect(await pending).toStrictEqual({ status: "unavailable" });

    const args = allConsoleArgs();
    for (const arg of args) expect(typeof arg).toBe("string");
    const logs = args.join("\n").toLowerCase();
    for (const forbidden of [...FORBIDDEN_IN_LOGS, SECRET_REASON.toLowerCase()]) expect(logs, forbidden).not.toContain(forbidden);
  });

  it("an unexpected throw while reading the request logs only an error name", async () => {
    mockFetch();
    const hostile = {
      get headers(): Headers {
        throw new RangeError(`${MARKERS.decodedCity} ${MARKERS.latitude}`);
      },
    } as unknown as Request;
    expect(await weather.getWeather(hostile)).toStrictEqual({ status: "unavailable" });
    expect(allConsoleArgs().join("\n")).toBe("[weather] request failed:\nRangeError");
  });

  it("a hostile header whose value reaches parsing still logs nothing", async () => {
    mockFetch(() => new Response("", { status: 500 }));
    await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-city": "%3Cscript%3E%E0%A4%A", "x-vercel-ip-latitude": "NaN" }));
    const logs = allConsoleArgs().join("\n").toLowerCase();
    for (const forbidden of ["script", "nan", "tokyo", "139", "x-vercel"]) expect(logs, forbidden).not.toContain(forbidden);
  });

  it("success logs nothing at all, including for a visitor with every header", async () => {
    mockFetch();
    await weather.getWeather(markerRequest());
    expect(allConsoleArgs()).toStrictEqual([]);
  });

  it("a recovery after failure logs nothing new", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    await weather.getWeather(markerRequest());
    const before = allConsoleArgs().length;
    await vi.advanceTimersByTimeAsync(10_000);
    fetchMock.mockImplementation(async () => json(body()));
    expect((await weather.getWeather(markerRequest())).status).toBe("live");
    expect(allConsoleArgs()).toHaveLength(before);
  });
});

describe("upstream URL, exactly", () => {
  const EXPECTED_VARS = "temperature_2m,weather_code,is_day";
  const expectedUrl = (lat: string, lon: string, unit: "celsius" | "fahrenheit") =>
    "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${lat}&longitude=${lon}` +
    `&current=${EXPECTED_VARS}&hourly=${EXPECTED_VARS}` +
    "&daily=temperature_2m_max,temperature_2m_min" +
    `&temperature_unit=${unit}&timezone=auto&forecast_days=2`;

  it.each([
    ["Tokyo", at("35.6762", "139.6503", "JP", "Tokyo"), "35.7", "139.7", "celsius"],
    ["New York", at("40.7128", "-74.0060", "US", "New%20York"), "40.7", "-74", "fahrenheit"],
    ["Sydney (south, east)", at("-33.8688", "151.2093", "AU", "Sydney"), "-33.9", "151.2", "celsius"],
    ["a point rounding to -0", at("-0.04", "10.04", "GB", "Nowhere"), "0", "10", "celsius"],
    ["the pole and the antimeridian", at("90", "-180", "RU", "Pole"), "90", "-180", "celsius"],
    ["max precision", at("12.3456789012", "-65.4321098765", "KY", "Georgetown"), "12.3", "-65.4", "fahrenheit"],
    ["no headers", req(), "43.5", "-80.5", "celsius"],
  ])("%s calls exactly the expected URL and nothing else", async (_label, request, lat, lon, unit) => {
    const fetchMock = mockFetch();
    await weather.getWeather(request);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(expectedUrl(lat, lon, unit as "celsius" | "fahrenheit"));
    expect(Object.keys(init).sort()).toStrictEqual(["cache", "signal"]);
    expect(init.cache).toBe("no-store");
  });

  it("carries no city, country, header text, cookie or unrounded number in any form", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(markerRequest());
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toBe(expectedUrl("12.3", "-65.4", "celsius"));
    for (const forbidden of ["Zxq", "zxq", "nique", "KZ", "kz", "12.34", "65.43", "%C3", "x-vercel"]) expect(url).not.toContain(forbidden);
  });

  it.each([
    ["x-vercel-ip-city", ["", "<script>", "%E0%A4%A", "%C0%AF", "a".repeat(300), "1234"]],
    ["x-vercel-ip-latitude", ["", "NaN", "Infinity", "1e400", "0x10", "43.5abc", "91", "-90.1", "1&hourly=x", "43.5\u0000"]],
    ["x-vercel-ip-longitude", ["", "NaN", "Infinity", "1e400", "0x10", "-80.5abc", "181", "-180.1", "evil&latitude=1"]],
    ["x-vercel-ip-country", ["", "usa", "1s", "U", "u-"]],
  ])("a hostile %s always produces the default request", async (header, values) => {
    for (const value of values) {
      vi.resetModules();
      weather = await import("@/lib/weather");
      const fetchMock = mockFetch();
      // Build the Request through a Headers stand-in only when the platform would accept the value.
      let request: Request;
      try {
        request = req({ ...VISITOR, [header]: value });
      } catch {
        continue; // not a legal header value: it can never reach the handler
      }
      const result = await weather.getWeather(request);
      expect(live(result).location, `${header}=${JSON.stringify(value)}`).toStrictEqual({ city: "Waterloo", source: "default" });
      expect(String(fetchMock.mock.calls[0][0])).toBe(expectedUrl("43.5", "-80.5", "celsius"));
    }
  });

  it("ignores a query string, a body and cookies on the incoming request", async () => {
    const fetchMock = mockFetch();
    const request = new Request("http://localhost/api/weather?latitude=1&longitude=2&city=Evil&unit=F", {
      method: "POST",
      body: JSON.stringify({ latitude: 5, city: "Evil" }),
      headers: { cookie: "city=Evil; lat=7", "content-type": "application/json" },
    });
    const result = live(await weather.getWeather(request));
    expect(result.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(String(fetchMock.mock.calls[0][0])).toBe(expectedUrl("43.5", "-80.5", "celsius"));
  });

  it("ignores the timezone header completely", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-timezone": "Pacific/Kiritimati" }));
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("Kiritimati");
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("timezone")).toBe("auto");
  });
});

describe("header hostility through the whole pipeline", () => {
  it("never throws for any single bad header and always answers live with a complete default", async () => {
    mockFetch();
    const bad: Array<[string, string]> = [
      ["x-vercel-ip-city", "%E0%A4%A"],
      ["x-vercel-ip-city", "%C0%AF"],
      ["x-vercel-ip-city", "%E2%80%AE"],
      ["x-vercel-ip-city", "%00%00"],
      ["x-vercel-ip-latitude", "1e400"],
      ["x-vercel-ip-latitude", "-0x1"],
      ["x-vercel-ip-longitude", "180.01"],
      ["x-vercel-ip-country", "usa"],
    ];
    for (const [name, value] of bad) {
      const result = live(await weather.getWeather(req({ ...VISITOR, [name]: value })));
      expect(result.location, `${name}=${value}`).toStrictEqual({ city: "Waterloo", source: "default" });
      expect(result.unit).toBe("C");
    }
  });

  it("a city made only of controls and bidi marks falls back to the full default (Waterloo with the DEFAULT coordinates)", async () => {
    const fetchMock = mockFetch();
    const result = live(await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-city": "%E2%80%AE%00%E2%80%8B" })));
    expect(result.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("latitude=43.5&longitude=-80.5");
  });

  it("a markup-looking city is rejected rather than stripped into a different valid name", async () => {
    mockFetch();
    const result = live(await weather.getWeather(req({ ...VISITOR, "x-vercel-ip-city": "%3Cb%3ETokyo%3C%2Fb%3E" })));
    expect(result.location.source).toBe("default");
  });

  it("accepts the exact coordinate boundaries and the unit for them", async () => {
    const fetchMock = mockFetch();
    const south = live(await weather.getWeather(at("-90", "180", "AS", "Station")));
    expect(south.unit).toBe("F");
    expect(String(fetchMock.mock.calls[0][0])).toContain("latitude=-90&longitude=180&");
  });
});

describe("cache size and lifetime", () => {
  it("never exceeds the cap while inserting more than twice the cap, evicting the oldest first", async () => {
    const fetchMock = mockFetch();
    const cap = weather.MAX_CACHE_ENTRIES;
    const total = cap * 2 + 37;
    for (let i = 0; i < total; i += 1) {
      await bulk(cell(i));
      expect(weather.weatherCacheSize()).toBeLessThanOrEqual(cap);
    }
    expect(fetchMock).toHaveBeenCalledTimes(total);
    expect(weather.weatherCacheSize()).toBe(cap);

    // The newest `cap` are all still served from memory.
    fetchMock.mockClear();
    for (let i = total - cap; i < total; i += 1) await bulk(cell(i));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(weather.weatherCacheSize()).toBe(cap);

    // The ones before them are gone: the last evicted, and the very first.
    await bulk(cell(total - cap - 1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await bulk(cell(0));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(weather.weatherCacheSize()).toBe(cap);
  });

  it("evicts exactly the oldest entry when one more than the cap arrives", async () => {
    const fetchMock = mockFetch();
    const cap = weather.MAX_CACHE_ENTRIES;
    for (let i = 0; i <= cap; i += 1) await bulk(cell(i));
    fetchMock.mockClear();
    await bulk(cell(1)); // second oldest survives
    expect(fetchMock).not.toHaveBeenCalled();
    await bulk(cell(0)); // the oldest does not
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bounds remembered failures too", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 500 }));
    const cap = weather.MAX_CACHE_ENTRIES;
    const total = cap + 60;
    for (let i = 0; i < total; i += 1) await bulk(cell(i));
    expect(weather.weatherCacheSize()).toBe(cap);
    fetchMock.mockClear();
    expect(await bulk(cell(total - 1))).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
    await bulk(cell(0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a refreshed entry moves to the newest position, so it outlives older ones", async () => {
    const fetchMock = mockFetch();
    const cap = weather.MAX_CACHE_ENTRIES;
    await bulk(cell(0));
    await vi.advanceTimersByTimeAsync(100_000);
    for (let i = 1; i < cap - 1; i += 1) await bulk(cell(i)); // one slot below the cap
    await vi.advanceTimersByTimeAsync(201_000); // cell(0) is 301 s old: expired; the rest are 201 s old
    expect(weather.weatherCacheSize()).toBe(cap - 1);
    await bulk(cell(0)); // refetched into a free slot: must now be the NEWEST write
    await bulk(cell(cap - 1)); // fills the cache
    expect(weather.weatherCacheSize()).toBe(cap);
    await bulk(cell(cap)); // one over: the oldest write must go
    expect(weather.weatherCacheSize()).toBe(cap);
    fetchMock.mockClear();
    await bulk(cell(0));
    expect(fetchMock).not.toHaveBeenCalled(); // kept
    await bulk(cell(1));
    expect(fetchMock).toHaveBeenCalledTimes(1); // the oldest write went
  });

  it("serves a live entry for 299.999 s and refetches at exactly 300 s", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(299_999);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("an expired live entry is never served when the refetch fails", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(300_000);
    fetchMock.mockImplementation(async () => new Response("", { status: 500 }));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
  });

  const FAILURE_TTLS: Array<[string, Responder, number]> = [
    ["network error", () => { throw new TypeError("fetch failed"); }, 10],
    ["500", () => new Response("", { status: 500 }), 10],
    ["502", () => new Response("", { status: 502 }), 10],
    ["non-JSON body", () => new Response("<html>", { status: 200 }), 30],
    ["200 with the error flag", () => json({ error: true, reason: "x" }), 30],
    ["200 with a wrong shape", () => json({ current: {} }), 30],
    ["400", () => json({ error: true, reason: "x" }, 400), 60],
    ["401", () => new Response("", { status: 401 }), 60],
    ["403", () => new Response("", { status: 403 }), 60],
    ["404", () => new Response("", { status: 404 }), 60],
    ["499", () => new Response("", { status: 499 }), 60],
  ];

  it.each(FAILURE_TTLS)("%s is remembered for exactly its lifetime of %i s", async (_label, responder, seconds) => {
    const fetchMock = mockFetch(responder);
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a timeout is remembered for 10 s, counted from when it failed", async () => {
    const fetchMock = mockFetch(hang);
    const first = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(3000);
    expect(await first).toStrictEqual({ status: "unavailable" });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    const second = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    await second;
  });

  it("remembers a failure per key, so one failing cell does not block another", async () => {
    const fetchMock = mockFetch((url) => (url.includes("latitude=10&") ? new Response("", { status: 500 }) : json(body())));
    expect((await weather.getWeather(at("10", "20"))).status).toBe("unavailable");
    expect((await weather.getWeather(at("11", "20"))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("one request's failure is not cached under another unit's key", async () => {
    const fetchMock = mockFetch((url) => (url.includes("fahrenheit") ? new Response("", { status: 500 }) : json(body())));
    expect((await weather.getWeather(at("40", "-75", "US"))).status).toBe("unavailable");
    expect((await weather.getWeather(at("40", "-75", "CA"))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("global 429 pause", () => {
  it("serves live cached entries during the pause, refuses other keys without fetching, and resumes on time", async () => {
    const fetchMock = mockFetch();
    expect((await weather.getWeather(req())).status).toBe("live"); // cached, 300 s
    fetchMock.mockImplementation(async () => new Response("", { status: 429, headers: { "Retry-After": "20" } }));
    expect((await weather.getWeather(at("35.6", "139.6"))).status).toBe("unavailable"); // trips the pause at t=0
    fetchMock.mockClear();

    await vi.advanceTimersByTimeAsync(19_999);
    expect((await weather.getWeather(req())).status).toBe("live"); // still served
    expect((await weather.getWeather(at("1", "1"))).status).toBe("unavailable");
    expect((await weather.getWeather(at("35.6", "139.6"))).status).toBe("unavailable");
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockImplementation(async () => json(body()));
    await vi.advanceTimersByTimeAsync(1);
    expect((await weather.getWeather(at("1", "1"))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not serve an entry that expired during the pause", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(290_000);
    fetchMock.mockImplementation(async () => new Response("", { status: 429, headers: { "Retry-After": "60" } }));
    await weather.getWeather(at("35.6", "139.6"));
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(10_000); // the default entry is now 300 s old
    expect((await weather.getWeather(req())).status).toBe("unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not remember the 429 as a per-key failure: the same key is fetched again once the pause ends", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 429, headers: { "Retry-After": "5" } }));
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(5_000);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a second 429 after the pause ends starts a fresh pause", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 429, headers: { "Retry-After": "10" } }));
    await weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(10_000);
    await weather.getWeather(req());
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(9_999);
    await weather.getWeather(req());
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("requests already waiting on an in-flight call still get that call's answer", async () => {
    let release: (res: Response) => void = () => {};
    mockFetch(() => new Promise<Response>((resolve) => { release = resolve; }));
    const first = weather.getWeather(req());
    const second = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(0);
    release(new Response("", { status: 429, headers: { "Retry-After": "9" } }));
    expect(await first).toStrictEqual({ status: "unavailable" });
    expect(await second).toStrictEqual({ status: "unavailable" });
  });
});

describe("Retry-After parsing", () => {
  it.each([
    [null, 30],
    ["", 30],
    ["   ", 30],
    ["abc", 30],
    ["Wed, 21 Oct 2026 07:28:00 GMT", 30],
    ["2026-11-23T21:35:00Z", 30],
    ["-5", 30],
    ["+20", 30],
    ["5.5", 30],
    ["1e3", 30],
    ["0x10", 30],
    ["NaN", 30],
    ["Infinity", 30],
    ["20 seconds", 30],
    ["２０", 30], // fullwidth digits
    ["0", 5],
    ["1", 5],
    ["4", 5],
    ["5", 5],
    ["6", 6],
    ["30", 30],
    ["59", 59],
    ["60", 60],
    ["61", 60],
    ["9999", 60],
    ["99999999999999999999999", 60],
    [" 20 ", 20],
    ["007", 7],
  ])("Retry-After %j pauses for %i s", (header, seconds) => {
    expect(weather.parseRetryAfter(header)).toBe(seconds);
  });

  it("applies the clamp through a real 429 with an HTTP-date header (30 s default)", async () => {
    const fetchMock = mockFetch(() => new Response("", { status: 429, headers: { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" } }));
    await weather.getWeather(req());
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(29_999);
    await weather.getWeather(req());
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(req());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("normaliseForecast: codes", () => {
  const norm = (mutate?: (b: Body) => void) => weather.normaliseForecast(body(mutate));
  const DOCUMENTED = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 97, 99];

  it.each(DOCUMENTED)("code %i gives an allowed glyph and a vocabulary label for day and night, in the headline and the strip", (code) => {
    for (const isDay of [0, 1]) {
      const forecast = norm((b) => {
        b.current.weather_code = code;
        b.current.is_day = isDay;
        for (const i of [17, 18, 19, 20, 21]) {
          b.hourly.weather_code[i] = code;
          b.hourly.is_day[i] = isDay;
        }
      });
      expect(GLYPH_SET.has(forecast.current.glyph)).toBe(true);
      expect(LABEL_SET.has(forecast.current.condition)).toBe(true);
      expect(forecast.current.condition).not.toBe("");
      expect(forecast.current.condition).not.toBe("Weather");
      expect(forecast.current.isDay).toBe(isDay === 1);
      for (const hour of forecast.hourly) expect(GLYPH_SET.has(hour.glyph)).toBe(true);
      expect(forecast.hourly[3].glyph).toBe(forecast.current.glyph);
    }
  });

  it.each([-1, 4, 44, 100, 123, 9999, -9999])("unknown integer code %i is live with the neutral label", (code) => {
    const forecast = norm((b) => { b.current.weather_code = code; b.hourly.weather_code[19] = code; });
    expect(forecast.current).toMatchObject({ condition: "Weather", glyph: "cloud" });
    expect(forecast.hourly[2].glyph).toBe("cloud");
  });

  it.each([1.5, 0.1, -0.5, NaN, Infinity, -Infinity, "3", "", null, undefined, true, [3], { code: 3 }])("non-integer or non-numeric code %j is malformed", (code) => {
    expect(() => norm((b) => { b.current.weather_code = code; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.hourly.weather_code[19] = code; })).toThrow(weather.WeatherApiError);
  });

  it("an unused hourly slot may hold anything, because only slots 17-21 are read", () => {
    expect(() => norm((b) => { b.hourly.weather_code[3] = "junk"; b.hourly.temperature_2m[40] = null; })).not.toThrow();
  });

  it.each([2, -1, "1", true, null, 0.5])("is_day %j is malformed", (value) => {
    expect(() => norm((b) => { b.current.is_day = value; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.hourly.is_day[20] = value; })).toThrow(weather.WeatherApiError);
  });
});

describe("normaliseForecast: hourly selection", () => {
  const norm = (mutate?: (b: Body) => void) => weather.normaliseForecast(body(mutate));
  const hours = (f: ReturnType<typeof norm>) => f.hourly.map((h) => h.hour);

  /** Replaces the whole hourly series with `times`, keeping every array the same length. */
  function withTimes(times: string[], current: string) {
    return (b: Body) => {
      b.hourly.time = times;
      for (const key of ["temperature_2m", "weather_code", "is_day"]) {
        const source = b.hourly[key];
        b.hourly[key] = times.map((_, i) => source[i % source.length]);
      }
      b.current.time = current;
      b.daily.time = [current.slice(0, 10)];
      b.daily.temperature_2m_max = [10];
      b.daily.temperature_2m_min = [0];
    };
  }

  it.each([
    ["2026-11-23T16:00", [16, 17, 18, 19, 20, 21]],
    ["2026-11-23T16:01", [16, 17, 18, 19, 20, 21]],
    ["2026-11-23T16:59", [16, 17, 18, 19, 20, 21]],
    ["2026-11-23T23:00", [23, 0, 1, 2, 3, 4]],
    ["2026-11-23T23:59", [23, 0, 1, 2, 3, 4]],
    ["2026-11-23T22:30", [22, 23, 0, 1, 2, 3]],
    ["2026-11-23T00:00", [0, 1, 2, 3, 4, 5]],
    ["2026-11-24T00:15", [0, 1, 2, 3, 4, 5]],
    ["2026-11-24T18:45", [18, 19, 20, 21, 22, 23]],
  ])("current %s gives hours %j", (current, expected) => {
    expect(hours(norm((b) => { b.current.time = current; }))).toStrictEqual(expected);
  });

  it("takes the first strip entry from the current block even when the hourly slot disagrees", () => {
    const f = norm((b) => {
      b.current.temperature_2m = 9.4;
      b.current.weather_code = 71;
      b.hourly.temperature_2m[16] = -40;
      b.hourly.weather_code[16] = 95;
    });
    expect(f.hourly[0]).toStrictEqual({ hour: 16, glyph: "snow", temperature: 9 });
  });

  it("takes strip entries 1-5 from slots 17-21 of the series, not from index 0 or the current slot", () => {
    const f = norm((b) => { b.hourly.temperature_2m = b.hourly.temperature_2m.map((_: unknown, i: number) => i); });
    expect(f.hourly.slice(1).map((h) => h.temperature)).toStrictEqual([17, 18, 19, 20, 21]);
    const crossing = norm((b) => {
      b.hourly.temperature_2m = b.hourly.temperature_2m.map((_: unknown, i: number) => i);
      b.current.time = "2026-11-23T23:30";
    });
    expect(crossing.hourly.slice(1).map((h) => h.temperature)).toStrictEqual([24, 25, 26, 27, 28]);
  });

  it("is live when exactly five slots follow the current hour and unavailable with four", () => {
    expect(() => norm((b) => { b.current.time = "2026-11-24T18:00"; })).not.toThrow();
    expect(() => norm((b) => { b.current.time = "2026-11-24T19:00"; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.current.time = "2026-11-24T23:00"; })).toThrow(weather.WeatherApiError);
  });

  it("is unavailable when the series was cut short so fewer than six slots remain", () => {
    const cut = (length: number) => (b: Body) => {
      for (const key of ["time", "temperature_2m", "weather_code", "is_day"]) b.hourly[key].length = length;
    };
    expect(() => norm(cut(22))).not.toThrow(); // slots 16..21 exist: exactly six
    expect(() => norm(cut(21))).toThrow(weather.WeatherApiError); // slot 21 is missing
    expect(() => norm(cut(17))).toThrow(weather.WeatherApiError);
    expect(() => norm(cut(16))).toThrow(weather.WeatherApiError); // the current hour itself is gone
    expect(() => norm(cut(0))).toThrow(weather.WeatherApiError);
  });

  it("is unavailable when the current hour is absent from the series", () => {
    expect(() => norm((b) => { b.current.time = "2026-11-25T10:00"; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.current.time = "2025-11-23T16:00"; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.hourly.time.splice(16, 1); b.hourly.temperature_2m.splice(16, 1); b.hourly.weather_code.splice(16, 1); b.hourly.is_day.splice(16, 1); })).toThrow(weather.WeatherApiError);
  });

  it.each([
    "2026-11-23T16:30:15",
    "2026-11-23 16:30",
    "2026-11-23T16:30Z",
    "2026-11-23T16:30+01:00",
    "2026-11-23T1:30",
    "2026-11-23",
    "",
    "16:30",
    "2026-11-23T16:30\n",
    "2026-11-23T16:30junk",
  ])("rejects the odd current.time %j", (current) => {
    expect(() => norm((b) => { b.current.time = current; })).toThrow(weather.WeatherApiError);
  });

  it("rejects an hourly timestamp with an hour above 23 or off the hour", () => {
    expect(() => norm((b) => { b.hourly.time[18] = "2026-11-23T24:00"; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.hourly.time[18] = "2026-11-23T18:15"; })).toThrow(weather.WeatherApiError);
    expect(() => norm((b) => { b.hourly.time[18] = "2026-11-23T18:00:00"; })).toThrow(weather.WeatherApiError);
  });

  describe("daylight saving shapes in the series", () => {
    const day = (date: string, from = 0, to = 24) =>
      Array.from({ length: to - from }, (_, i) => `${date}T${String(from + i).padStart(2, "0")}:00`);

    it("a repeated hour (fall back): uses the first match and reports the series' own hours, without throwing", () => {
      const times = [...day("2026-11-01", 0, 2), "2026-11-01T01:00", ...day("2026-11-01", 2, 24), ...day("2026-11-02")];
      const f = norm(withTimes(times, "2026-11-01T01:30"));
      expect(hours(f)).toStrictEqual([1, 1, 2, 3, 4, 5]);
      const later = norm(withTimes(times, "2026-11-01T03:30"));
      expect(hours(later)).toStrictEqual([3, 4, 5, 6, 7, 8]);
    });

    it("a skipped hour (spring forward): the strip jumps over it, and a current time inside it is unavailable", () => {
      const times = [...day("2026-03-08", 0, 2), ...day("2026-03-08", 3, 24), ...day("2026-03-09")];
      expect(hours(norm(withTimes(times, "2026-03-08T01:30")))).toStrictEqual([1, 3, 4, 5, 6, 7]);
      expect(() => norm(withTimes(times, "2026-03-08T02:30"))).toThrow(weather.WeatherApiError);
    });

    it("a 47-slot short day with the start near the end is unavailable rather than wrong", () => {
      const times = [...day("2026-03-08", 0, 2), ...day("2026-03-08", 3, 24), ...day("2026-03-09")];
      expect(times).toHaveLength(47);
      expect(hours(norm(withTimes(times, "2026-03-09T18:00")))).toStrictEqual([18, 19, 20, 21, 22, 23]);
      expect(() => norm(withTimes(times, "2026-03-09T19:00"))).toThrow(weather.WeatherApiError);
    });
  });

  it.each([
    ["time longer by one", (b: Body) => { b.hourly.time.push("2026-11-25T00:00"); }],
    ["time shorter by one", (b: Body) => { b.hourly.time.pop(); }],
    ["temperature longer", (b: Body) => { b.hourly.temperature_2m.push(1); }],
    ["temperature shorter", (b: Body) => { b.hourly.temperature_2m.pop(); }],
    ["code shorter", (b: Body) => { b.hourly.weather_code.pop(); }],
    ["code longer", (b: Body) => { b.hourly.weather_code.push(0); }],
    ["is_day shorter", (b: Body) => { b.hourly.is_day.pop(); }],
    ["is_day longer", (b: Body) => { b.hourly.is_day.push(0); }],
    ["a missing is_day array", (b: Body) => { delete b.hourly.is_day; }],
    ["a missing code array", (b: Body) => { delete b.hourly.weather_code; }],
    ["a missing temperature array", (b: Body) => { delete b.hourly.temperature_2m; }],
    ["a missing time array", (b: Body) => { delete b.hourly.time; }],
    ["an object for an array", (b: Body) => { (b.hourly as Record<string, unknown>).weather_code = { 0: 1 }; }],
    ["daily max empty", (b: Body) => { b.daily.temperature_2m_max = []; }],
    ["daily min empty", (b: Body) => { b.daily.temperature_2m_min = []; }],
    ["daily time empty", (b: Body) => { b.daily.time = []; }],
    ["daily max too short for today's index", (b: Body) => { b.daily.time = ["2026-11-22", "2026-11-23"]; b.daily.temperature_2m_max = [1]; }],
    ["daily max missing", (b: Body) => { delete b.daily.temperature_2m_max; }],
  ])("%s is unavailable", (_label, mutate) => {
    expect(() => norm(mutate)).toThrow(weather.WeatherApiError);
  });

  it("uses the high and low of the day that matches current.time, not index 0", () => {
    const f = norm((b) => {
      b.daily.time = ["2026-11-22", "2026-11-23", "2026-11-24"];
      b.daily.temperature_2m_max = [99, 12.4, 98];
      b.daily.temperature_2m_min = [-99, -3.4, -98];
    });
    expect([f.high, f.low]).toStrictEqual([12, -3]);
  });
});

describe("normaliseForecast: temperatures", () => {
  const norm = (mutate?: (b: Body) => void) => weather.normaliseForecast(body(mutate));
  const setAll = (value: unknown) => [
    (b: Body) => { b.current.temperature_2m = value; },
    (b: Body) => { b.hourly.temperature_2m[19] = value; },
    (b: Body) => { b.daily.temperature_2m_max[0] = value; },
    (b: Body) => { b.daily.temperature_2m_min[0] = value; },
  ];

  it.each([null, undefined, "5", "NaN", "", true, [5], { v: 5 }, NaN, Infinity, -Infinity, 1e308, -1e308, 1e21, 150.0001, -150.0001, 151, -151, 1000])(
    "temperature %j is malformed wherever it is read",
    (value) => {
      for (const mutate of setAll(value)) expect(() => norm(mutate)).toThrow(weather.WeatherApiError);
    },
  );

  it("accepts exactly -150 and 150 and rounds them", () => {
    for (const value of [150, -150]) {
      for (const mutate of setAll(value)) expect(() => norm(mutate)).not.toThrow();
    }
    expect(norm((b) => { b.current.temperature_2m = 150; }).current.temperature).toBe(150);
    expect(norm((b) => { b.current.temperature_2m = -150; }).current.temperature).toBe(-150);
  });

  it.each([
    [0.5, 1], [1.5, 2], [2.5, 3], [2.4999, 2], [3.3, 3], [149.5, 150],
    [-0.5, 0], [-0.49, 0], [-0.51, -1], [-1.5, -1], [-2.5, -2], [-2.6, -3], [-149.5, -149], [-40, -40], [0, 0], [-0, 0],
  ])("%s rounds to %s everywhere, never -0", (value, expected) => {
    const f = norm((b) => {
      b.current.temperature_2m = value;
      b.hourly.temperature_2m[17] = value;
      b.hourly.temperature_2m[21] = value;
      b.daily.temperature_2m_max[0] = value;
      b.daily.temperature_2m_min[0] = value;
    });
    const all = [f.current.temperature, f.high, f.low, f.hourly[0].temperature, f.hourly[1].temperature, f.hourly[5].temperature];
    for (const t of all) {
      expect(t).toBe(expected);
      expect(Object.is(t, -0)).toBe(false);
      expect(Number.isInteger(t)).toBe(true);
    }
  });

  it("reads Infinity written as 1e999 in real JSON text as malformed, not as live", async () => {
    const text = JSON.stringify(body((b) => { b.current.temperature_2m = "__X__"; })).replace('"__X__"', "1e999");
    mockFetch(() => new Response(text, { status: 200 }));
    expect(await weather.getWeather(req())).toStrictEqual({ status: "unavailable" });
  });

  it("the headline high and low are not forced to bracket the current temperature (they are reported as sent)", () => {
    const f = norm((b) => { b.current.temperature_2m = 30; b.daily.temperature_2m_max[0] = 5; b.daily.temperature_2m_min[0] = 1; });
    expect([f.current.temperature, f.high, f.low]).toStrictEqual([30, 5, 1]);
  });

  it("builds a fresh object each time, so spreading upstream extras into the body cannot add keys", () => {
    const f = norm((b) => { (b.current as Record<string, unknown>).evil = "<script>"; (b.hourly as Record<string, unknown>).evil = [1]; (b.daily as Record<string, unknown>).evil = [1]; });
    expect(Object.keys(f).sort()).toStrictEqual(["current", "high", "hourly", "low"]);
    expect(Object.keys(f.current).sort()).toStrictEqual(["condition", "glyph", "isDay", "temperature"]);
    for (const hour of f.hourly) expect(Object.keys(hour).sort()).toStrictEqual(["glyph", "hour", "temperature"]);
  });
});

describe("upstream budget", () => {
  const capacity = () => weather.UPSTREAM_BUDGET_CAPACITY;

  it("lets the first N distinct keys fetch and refuses the next without calling upstream", async () => {
    const fetchMock = mockFetch();
    for (let i = 0; i < capacity(); i += 1) expect((await weather.getWeather(cell(i))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(capacity());

    expect(await weather.getWeather(cell(capacity()))).toStrictEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(capacity());
  });

  it("stores no negative entry for a refused key, so it is fetched once tokens return", async () => {
    const fetchMock = mockFetch();
    for (let i = 0; i < capacity(); i += 1) await weather.getWeather(cell(i));
    await weather.getWeather(cell(capacity()));
    expect(weather.weatherCacheSize()).toBe(capacity());

    await vi.advanceTimersByTimeAsync(1000);
    expect((await weather.getWeather(cell(capacity()))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(capacity() + 1);
  });

  it("still serves cached live keys when the budget is empty", async () => {
    const fetchMock = mockFetch();
    for (let i = 0; i < capacity(); i += 1) await weather.getWeather(cell(i));
    expect((await weather.getWeather(cell(0))).status).toBe("live");
    expect((await weather.getWeather(cell(capacity() - 1))).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(capacity());
  });

  it("refills steadily with time: one token per second, none early", async () => {
    const fetchMock = mockFetch();
    for (let i = 0; i < capacity(); i += 1) await weather.getWeather(cell(i));

    await vi.advanceTimersByTimeAsync(999);
    await weather.getWeather(cell(100));
    expect(fetchMock).toHaveBeenCalledTimes(capacity());

    await vi.advanceTimersByTimeAsync(1);
    await weather.getWeather(cell(100));
    expect(fetchMock).toHaveBeenCalledTimes(capacity() + 1);

    await weather.getWeather(cell(101));
    expect(fetchMock).toHaveBeenCalledTimes(capacity() + 1);
  });

  it("never refills past its capacity, however long it idles", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(cell(0));
    await vi.advanceTimersByTimeAsync(3_600_000);
    for (let i = 1; i <= capacity() + 5; i += 1) await weather.getWeather(cell(i));
    expect(fetchMock).toHaveBeenCalledTimes(1 + capacity());
  });

  it("charges a burst on one key a single token", async () => {
    let release: (res: Response) => void = () => {};
    const fetchMock = mockFetch(() => new Promise<Response>((resolve) => { release = resolve; }));
    const burst = Array.from({ length: 20 }, () => weather.getWeather(cell(0)));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(json(body()));
    await Promise.all(burst);

    fetchMock.mockImplementation(async () => json(body()));
    for (let i = 1; i < capacity(); i += 1) await weather.getWeather(cell(i));
    expect(fetchMock).toHaveBeenCalledTimes(capacity()); // 1 + (capacity - 1): the burst cost one token
    await weather.getWeather(cell(capacity()));
    expect(fetchMock).toHaveBeenCalledTimes(capacity());
  });

  it("logs the exhaustion once, with no location data", async () => {
    mockFetch();
    for (let i = 0; i < capacity() + 3; i += 1) await weather.getWeather(cell(i));
    const budgetLogs = vi.mocked(console.warn).mock.calls.filter((call) => String(call.at(-1)).includes("budget"));
    expect(budgetLogs).toHaveLength(1);
    expect(loggedText()).not.toContain("City");
  });
});

describe("geolocation header trust", () => {
  it("ignores the headers when not on Vercel and the override is off", async () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    vi.stubEnv("VERCEL", "");
    const fetchMock = mockFetch();
    const result = live(await weather.getWeather(req(VISITOR)));
    expect(result.location).toStrictEqual({ city: "Waterloo", source: "default" });
    expect(fetchMock.mock.calls[0][0]).toBe(weather.buildForecastUrl(43.5, -80.5, "C"));
  });

  it("forged headers cannot spread requests across upstream keys when untrusted", async () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    const fetchMock = mockFetch();
    for (let i = 0; i < 30; i += 1) await weather.getWeather(cell(i));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("honours the headers on Vercel", async () => {
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "");
    vi.stubEnv("VERCEL", "1");
    mockFetch();
    expect(live(await weather.getWeather(req(VISITOR))).location).toStrictEqual({ city: "Tokyo", source: "headers" });
  });

  it("honours the headers with the development override", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WEATHER_TRUST_GEO_HEADERS", "1");
    mockFetch();
    expect(live(await weather.getWeather(req(VISITOR))).location.source).toBe("headers");
  });
});

describe("timeout covers the response body", () => {
  const stalledBody: Responder = () =>
    new Response(new ReadableStream({ start() {} }), { status: 200, headers: { "Content-Type": "application/json" } });

  it("gives up at 3 seconds when the body never closes", async () => {
    mockFetch(stalledBody);
    const pending = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(2999);
    let settled = false;
    void pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toStrictEqual({ status: "unavailable" });
    expect(loggedText()).toContain("timed out");
  });

  it("clears the in-flight entry, so later requests for the key do not hang", async () => {
    const fetchMock = mockFetch(stalledBody);
    const first = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(3000);
    expect(await first).toStrictEqual({ status: "unavailable" });

    await vi.advanceTimersByTimeAsync(10_000); // past the 10 s failure memory
    fetchMock.mockImplementation(async () => json(body()));
    expect((await weather.getWeather(req())).status).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("expired entries do not linger", () => {
  it("drops an expired entry when it is read, without the cache filling", async () => {
    const fetchMock = mockFetch();
    await weather.getWeather(req());
    expect(weather.weatherCacheSize()).toBe(1);
    await vi.advanceTimersByTimeAsync(300_000);

    fetchMock.mockImplementation(async (url, init) => hang(String(url), init ?? {}));
    const pending = weather.getWeather(req());
    await vi.advanceTimersByTimeAsync(0);
    expect(weather.weatherCacheSize()).toBe(0);
    await vi.advanceTimersByTimeAsync(3000);
    await pending;
  });

  it("sweeps expired entries on each store, long before the cap", async () => {
    mockFetch();
    await weather.getWeather(cell(0));
    await weather.getWeather(cell(1));
    expect(weather.weatherCacheSize()).toBe(2);
    await vi.advanceTimersByTimeAsync(300_000);

    await weather.getWeather(cell(2));
    expect(weather.weatherCacheSize()).toBe(1);
  });
});
