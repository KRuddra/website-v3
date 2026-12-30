import { describe, expect, it, vi } from "vitest";
import { PHONE_WEATHER } from "@/lib/phoneData";
import {
  INITIAL_VIEW,
  INITIAL_WEATHER,
  LOADING_ACCESSIBLE_NAME,
  RETRY_BACKOFF_MS,
  MAX_CITY_LENGTH,
  MAX_FAILED_REFRESHES,
  REFRESH_INTERVAL_MS,
  TEMPERATURE_LIMIT,
  WEATHER_ENDPOINT,
  dropStale,
  formatHourLabels,
  formatRange,
  formatTemperature,
  msUntilRefresh,
  nextFailureCount,
  nextWeather,
  refreshIntervalMs,
  settleView,
  showsLocationArrow,
  parseWeather,
  requestWeather,
  toWeatherData,
  weatherAccessibleName,
} from "@/lib/weatherState";
import type { WeatherOutcome } from "@/lib/weatherState";
import type { WeatherGlyph, WeatherResponse } from "@/types/weather";

type Live = Extract<WeatherResponse, { status: "live" }>;

function live(over: Partial<Live> = {}): Live {
  return {
    status: "live",
    location: { city: "Waterloo", source: "default" },
    unit: "C",
    current: { temperature: 3, condition: "Partly cloudy", glyph: "partly-cloudy-day", isDay: true },
    high: 11,
    low: -2,
    hourly: [
      { hour: 16, glyph: "partly-cloudy-day", temperature: 3 },
      { hour: 17, glyph: "cloud", temperature: 2 },
      { hour: 18, glyph: "cloud", temperature: 1 },
      { hour: 19, glyph: "moon", temperature: 0 },
      { hour: 20, glyph: "moon", temperature: -1 },
      { hour: 21, glyph: "moon", temperature: -1 },
    ],
    ...over,
  };
}

/** A fresh plain-JSON copy, so a test can break one field without touching the shared fixture. */
/** Loose JSON the tests are free to break. */
type Body = { [key: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

function json(response: WeatherResponse = live()): Body {
  return JSON.parse(JSON.stringify(response));
}

const ok = (response: WeatherResponse): WeatherOutcome => ({ ok: true, response });
const bad: WeatherOutcome = { ok: false, reason: "HTTP 500" };

describe("parseWeather: valid bodies", () => {
  it("accepts a live response and rebuilds it field for field", () => {
    expect(parseWeather(json())).toEqual(ok(live()));
  });

  it("accepts unavailable", () => {
    expect(parseWeather({ status: "unavailable" })).toEqual(ok({ status: "unavailable" }));
  });

  it("accepts both units, both sources, every glyph and every condition", () => {
    const glyphs: WeatherGlyph[] = ["sun", "moon", "cloud", "partly-cloudy-day", "partly-cloudy-night", "rain", "snow", "thunderstorm", "fog"];
    for (const glyph of glyphs) {
      const body = json();
      body.current.glyph = glyph;
      body.hourly[2].glyph = glyph;
      expect(parseWeather(body).ok, glyph).toBe(true);
    }
    const conditions = ["Clear", "Mostly clear", "Partly cloudy", "Cloudy", "Fog", "Drizzle", "Freezing drizzle", "Rain", "Freezing rain", "Snow", "Snow grains", "Showers", "Snow showers", "Thunderstorm", "Weather"];
    for (const condition of conditions) {
      const body = json();
      body.current.condition = condition;
      expect(parseWeather(body).ok, condition).toBe(true);
    }
    const body = json();
    body.unit = "F";
    body.location.source = "headers";
    expect(parseWeather(body).ok).toBe(true);
  });

  it("accepts the boundaries: hours 0 and 23, temperatures at the limit, a city of the maximum length", () => {
    const body = json();
    body.hourly[0].hour = 23;
    body.hourly[1].hour = 0;
    body.current.temperature = TEMPERATURE_LIMIT;
    body.low = -TEMPERATURE_LIMIT;
    body.location.city = "a".repeat(MAX_CITY_LENGTH);
    expect(parseWeather(body).ok).toBe(true);
  });

  it("accepts a city with spaces, accents and non-Latin letters", () => {
    for (const city of ["Thiruvananthapuram", "São Paulo", "Zürich", "東京", "St. John's"]) {
      const body = json();
      body.location.city = city;
      expect(parseWeather(body), city).toEqual(ok(live({ location: { city, source: "default" } })));
    }
  });

  it("drops nothing it validated and carries nothing it did not (the result is rebuilt)", () => {
    const outcome = parseWeather(json());
    expect(outcome.ok && outcome.response).not.toBe(json());
    expect(JSON.stringify(outcome)).toBe(JSON.stringify(ok(live())));
  });
});

describe("parseWeather: malformed bodies", () => {
  it.each([
    ["null", null],
    ["a string", "live"],
    ["a number", 3],
    ["an array", []],
    ["an empty object", {}],
    ["a wrong status", { status: "ok" }],
    ["a status of another case", { status: "Live" }],
    ["a missing status", { ...json(), status: undefined }],
    ["unavailable with extra keys", { status: "unavailable", current: {} }],
  ])("rejects %s", (_name, body) => {
    expect(parseWeather(body).ok).toBe(false);
  });

  const breakers: Array<[string, (b: Body) => void]> = [
    ["a missing location", (b) => delete b.location],
    ["a missing unit", (b) => delete b.unit],
    ["a missing current", (b) => delete b.current],
    ["a missing high", (b) => delete b.high],
    ["a missing low", (b) => delete b.low],
    ["a missing hourly", (b) => delete b.hourly],
    ["an extra top-level key", (b) => (b.latitude = 43.5)],
    ["an extra location key", (b) => (b.location.latitude = 43.5)],
    ["an extra current key", (b) => (b.current.feelsLike = 1)],
    ["an extra hourly key", (b) => (b.hourly[0].precipitation = 0)],
    ["a missing location.city", (b) => delete b.location.city],
    ["a missing hourly glyph", (b) => delete b.hourly[3].glyph],
    ["a missing current.isDay", (b) => delete b.current.isDay],
    ["a location that is not an object", (b) => (b.location = "Waterloo")],
    ["a current that is an array", (b) => (b.current = [])],
    ["an hourly entry that is null", (b) => (b.hourly[1] = null)],
    ["an unknown unit", (b) => (b.unit = "K")],
    ["a lower-case unit", (b) => (b.unit = "c")],
    ["an unknown source", (b) => (b.location.source = "gps")],
    ["a string temperature", (b) => (b.current.temperature = "3")],
    ["a fractional temperature", (b) => (b.current.temperature = 3.5)],
    ["a NaN-like temperature (null from JSON)", (b) => (b.current.temperature = null)],
    ["an absurd temperature", (b) => (b.current.temperature = TEMPERATURE_LIMIT + 1)],
    ["an absurdly low temperature", (b) => (b.current.temperature = -(TEMPERATURE_LIMIT + 1))],
    ["a fractional high", (b) => (b.high = 11.2)],
    ["an absurd low", (b) => (b.low = -1000)],
    ["an absurd hourly temperature", (b) => (b.hourly[5].temperature = 9999)],
    ["a fractional hourly temperature", (b) => (b.hourly[0].temperature = 0.1)],
    ["a non-boolean isDay", (b) => (b.current.isDay = 1)],
    ["an hour of 24", (b) => (b.hourly[0].hour = 24)],
    ["a negative hour", (b) => (b.hourly[0].hour = -1)],
    ["a fractional hour", (b) => (b.hourly[0].hour = 1.5)],
    ["a string hour", (b) => (b.hourly[0].hour = "16")],
    ["an unknown current glyph", (b) => (b.current.glyph = "tornado")],
    ["an unknown hourly glyph", (b) => (b.hourly[2].glyph = "hail")],
    ["a glyph from the prototype chain", (b) => (b.current.glyph = "constructor")],
    ["a non-string glyph", (b) => (b.current.glyph = 7)],
    ["an unknown condition", (b) => (b.current.condition = "Sunny with a chance of meatballs")],
    ["a condition in the wrong case", (b) => (b.current.condition = "cloudy")],
    ["a condition from the prototype chain", (b) => (b.current.condition = "toString")],
    ["five hourly entries", (b) => b.hourly.pop()],
    ["seven hourly entries", (b) => b.hourly.push({ ...b.hourly[0] })],
    ["an empty hourly", (b) => (b.hourly = [])],
    ["an hourly that is an object", (b) => (b.hourly = { ...b.hourly })],
    ["an empty city", (b) => (b.location.city = "")],
    ["a blank city", (b) => (b.location.city = "   ")],
    ["an over-long city", (b) => (b.location.city = "a".repeat(MAX_CITY_LENGTH + 1))],
    ["a numeric city", (b) => (b.location.city = 42)],
    ["a city with a newline", (b) => (b.location.city = "Water\nloo")],
    ["a city with a tab", (b) => (b.location.city = "Water\tloo")],
    ["a city with a NUL", (b) => (b.location.city = "Water\u0000loo")],
    ["a city with an escape character", (b) => (b.location.city = "Water\u001bloo")],
    ["a city with a C1 control", (b) => (b.location.city = "Water\u0085loo")],
    ["a city with a zero-width space", (b) => (b.location.city = "Water​loo")],
    ["a city with a right-to-left override", (b) => (b.location.city = "Water‮loo")],
    ["a city with leading whitespace", (b) => (b.location.city = " Waterloo")],
    ["a city with a double space", (b) => (b.location.city = "Water  loo")],
  ];

  it.each(breakers)("rejects %s", (_name, apply) => {
    const body = json();
    apply(body);
    const outcome = parseWeather(body);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.reason).not.toBe("");
  });

  it("never throws, whatever the value", () => {
    for (const value of [undefined, null, NaN, () => 1, Symbol("x"), BigInt(10), new Date(), { status: "live", location: null }]) {
      expect(() => parseWeather(value)).not.toThrow();
    }
  });

  it("measures the city in characters, not UTF-16 units (an emoji is one)", () => {
    const body = json();
    body.location.city = "\u{1F3D4}".repeat(MAX_CITY_LENGTH);
    expect(parseWeather(body).ok).toBe(true);
  });
});

describe("state reducer", () => {
  const a = live();
  const b = live({ high: 20 });

  it("starts unavailable", () => {
    expect(INITIAL_WEATHER).toEqual({ status: "unavailable" });
  });

  it("takes live weather and replaces it with newer live weather", () => {
    expect(nextWeather(INITIAL_WEATHER, ok(a))).toEqual(a);
    expect(nextWeather(a, ok(b))).toEqual(b);
  });

  it("returns the same object when nothing changed, so React skips the render", () => {
    expect(nextWeather(a, ok(live()))).toBe(a);
    expect(nextWeather(INITIAL_WEATHER, ok({ status: "unavailable" }))).toBe(INITIAL_WEATHER);
  });

  it("keeps the last good weather after a failed or malformed refresh", () => {
    expect(nextWeather(a, bad)).toBe(a);
    expect(nextWeather(a, { ok: false, reason: "body is not an object" })).toBe(a);
  });

  it("keeps the last good weather when the server says unavailable (a brief upstream outage)", () => {
    expect(nextWeather(a, ok({ status: "unavailable" }))).toBe(a);
  });

  it("counts refreshes in a row without live weather, and any live weather resets the count", () => {
    expect(nextFailureCount(0, bad)).toBe(1);
    expect(nextFailureCount(1, bad)).toBe(2);
    expect(nextFailureCount(2, ok({ status: "unavailable" }))).toBe(3);
    expect(nextFailureCount(2, ok(a))).toBe(0);
  });

  it("gives up after several failures in a row, not before", () => {
    expect(MAX_FAILED_REFRESHES).toBe(3);
    expect(dropStale(a, MAX_FAILED_REFRESHES - 1)).toBe(a);
    expect(dropStale(a, MAX_FAILED_REFRESHES)).toBe(INITIAL_WEATHER);
    expect(dropStale(INITIAL_WEATHER, 10)).toBe(INITIAL_WEATHER);
  });

  it("plays a sequence: live, three failures, recovery", () => {
    const outcomes: WeatherOutcome[] = [ok(a), bad, bad, bad, ok(b), bad, ok({ status: "unavailable" }), bad];
    let state: WeatherResponse = INITIAL_WEATHER;
    let failures = 0;
    const seen: string[] = [];
    for (const outcome of outcomes) {
      failures = nextFailureCount(failures, outcome);
      state = dropStale(nextWeather(state, outcome), failures);
      seen.push(state.status === "live" ? `live:${state.high}` : "unavailable");
    }
    expect(seen).toEqual(["live:11", "live:11", "live:11", "unavailable", "live:20", "live:20", "live:20", "unavailable"]);
  });
});

describe("refresh timing", () => {
  it("refreshes about every 15 minutes", () => {
    expect(REFRESH_INTERVAL_MS).toBe(15 * 60_000);
  });

  it("is due at once the first time", () => {
    expect(msUntilRefresh(undefined, 1_000_000)).toBe(0);
  });

  it("waits out the rest of the interval", () => {
    expect(msUntilRefresh(1_000_000, 1_000_000)).toBe(REFRESH_INTERVAL_MS);
    expect(msUntilRefresh(1_000_000, 1_000_000 + 60_000)).toBe(REFRESH_INTERVAL_MS - 60_000);
  });

  it("is due at once after the tab was hidden for longer than the interval", () => {
    expect(msUntilRefresh(1_000_000, 1_000_000 + REFRESH_INTERVAL_MS)).toBe(0);
    expect(msUntilRefresh(1_000_000, 1_000_000 + REFRESH_INTERVAL_MS + 1)).toBe(0);
    expect(msUntilRefresh(1_000_000, 1_000_000 + 10 * REFRESH_INTERVAL_MS)).toBe(0);
  });

  it("does not refresh again when the tab was hidden for less than the interval", () => {
    expect(msUntilRefresh(1_000_000, 1_000_000 + REFRESH_INTERVAL_MS - 1)).toBe(1);
  });

  it("never waits longer than one interval if the clock jumped back", () => {
    expect(msUntilRefresh(5_000_000, 1_000_000)).toBe(REFRESH_INTERVAL_MS);
  });
});

describe("requestWeather", () => {
  const signal = new AbortController().signal;
  const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("fetches the same-origin endpoint without caching and validates the body", async () => {
    const fetchImpl = reply(live());
    expect(await requestWeather(signal, fetchImpl)).toEqual(ok(live()));
    expect(fetchImpl).toHaveBeenCalledWith(WEATHER_ENDPOINT, expect.objectContaining({ signal, cache: "no-store", credentials: "same-origin" }));
  });

  it("reports an HTTP error", async () => {
    expect(await requestWeather(signal, reply({}, 500))).toEqual({ ok: false, reason: "HTTP 500" });
  });

  it("reports a malformed body", async () => {
    const outcome = await requestWeather(signal, reply({ status: "live" }));
    expect(outcome.ok).toBe(false);
  });

  it("reports a body that is not JSON", async () => {
    const outcome = await requestWeather(signal, vi.fn(async () => new Response("<html>", { status: 200 })));
    expect(outcome.ok).toBe(false);
  });

  it("reports a network error and an abort without throwing", async () => {
    const network = await requestWeather(signal, vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(network).toEqual({ ok: false, reason: "TypeError: Failed to fetch" });
    const aborted = await requestWeather(signal, vi.fn(async () => Promise.reject(new DOMException("aborted", "AbortError"))));
    expect(aborted.ok).toBe(false);
    const odd = await requestWeather(signal, vi.fn(async () => Promise.reject("boom")));
    expect(odd).toEqual({ ok: false, reason: "request failed" });
  });
});

describe("formatTemperature and formatRange", () => {
  it("writes whole degrees with a degree sign and no unit", () => {
    expect(formatTemperature(3)).toBe("3°");
    expect(formatTemperature(0)).toBe("0°");
    expect(formatTemperature(-12)).toBe("-12°");
    expect(formatTemperature(104)).toBe("104°");
    expect(formatTemperature(-104)).toBe("-104°");
  });

  it("writes the high/low line with a single space", () => {
    expect(formatRange(11, -2)).toBe("H:11° L:-2°");
    expect(formatRange(104, -12)).toBe("H:104° L:-12°");
  });
});

describe("formatHourLabels", () => {
  const evening = [16, 17, 18, 19, 20, 21];
  const crossing = [22, 23, 0, 1, 2, 3];

  it("starts with Now whatever the hour or locale", () => {
    expect(formatHourLabels(evening, "en-US")[0]).toBe("Now");
    expect(formatHourLabels(evening, "en-GB")[0]).toBe("Now");
    expect(formatHourLabels(crossing, "de-DE")[0]).toBe("Now");
  });

  it("writes 12-hour locales as hour and day period", () => {
    expect(formatHourLabels(evening, "en-US")).toEqual(["Now", "5PM", "6PM", "7PM", "8PM", "9PM"]);
  });

  it("writes 24-hour locales as two digits", () => {
    expect(formatHourLabels(evening, "en-GB")).toEqual(["Now", "17", "18", "19", "20", "21"]);
    expect(formatHourLabels(evening, "de-DE")).toEqual(["Now", "17", "18", "19", "20", "21"]);
  });

  it("crosses midnight in a 12-hour locale: 11PM, 12AM, 1AM", () => {
    expect(formatHourLabels([22, 23, 0, 1, 2, 3], "en-US")).toEqual(["Now", "11PM", "12AM", "1AM", "2AM", "3AM"]);
  });

  it("crosses midnight in a 24-hour locale: 23, 00, 01", () => {
    expect(formatHourLabels([22, 23, 0, 1, 2, 3], "en-GB")).toEqual(["Now", "23", "00", "01", "02", "03"]);
    expect(formatHourLabels([22, 23, 0, 1, 2, 3], "de-DE")).toEqual(["Now", "23", "00", "01", "02", "03"]);
  });

  it("writes noon and midnight by the convention", () => {
    expect(formatHourLabels([10, 11, 12, 13, 0, 9], "en-US")).toEqual(["Now", "11AM", "12PM", "1PM", "12AM", "9AM"]);
  });

  it("uses ASCII digits even for a locale with other numerals", () => {
    for (const label of formatHourLabels(evening, "ar-EG").slice(1)) expect(label).toMatch(/[0-9]/);
  });

  it("falls back to the default locale for an invalid one, without throwing", () => {
    expect(() => formatHourLabels(evening, "not a locale!!")).not.toThrow();
    expect(formatHourLabels(evening, "not a locale!!")).toHaveLength(6);
    expect(formatHourLabels(evening, "")[0]).toBe("Now");
  });

  it("has no spaces, so a label stays one short token", () => {
    for (const locale of ["en-US", "en-AU", "ko-KR", "hi-IN"]) {
      for (const label of formatHourLabels(crossing, locale)) expect(label, locale).not.toMatch(/\s/);
    }
  });
});

describe("weatherAccessibleName", () => {
  it("names the place, temperature, condition, high and low", () => {
    expect(weatherAccessibleName("Waterloo", 3, "C", "Partly cloudy", 11, 2)).toBe(
      "Weather in Waterloo: 3 degrees Celsius, Partly cloudy. High 11, low 2.",
    );
  });

  it("says minus for negative numbers", () => {
    expect(weatherAccessibleName("Waterloo", -4, "C", "Snow", 1, -12)).toBe("Weather in Waterloo: minus 4 degrees Celsius, Snow. High 1, low minus 12.");
  });

  it("speaks zero as 0", () => {
    expect(weatherAccessibleName("Waterloo", 0, "C", "Fog", 0, 0)).toBe("Weather in Waterloo: 0 degrees Celsius, Fog. High 0, low 0.");
  });
});

describe("toWeatherData", () => {
  it("shows the placeholder, untouched, for an unavailable response", () => {
    expect(toWeatherData({ status: "unavailable" }, PHONE_WEATHER, "en-US")).toBe(PHONE_WEATHER);
  });

  it("builds every display string for a live Celsius response", () => {
    const data = toWeatherData(live(), PHONE_WEATHER, "en-US");
    expect(data).toEqual({
      status: "live",
      isDay: true,
      city: "Waterloo",
      source: "default",
      temperature: "3°",
      condition: "Partly cloudy",
      conditionGlyph: "partly-cloudy-day",
      range: "H:11° L:-2°",
      hours: [
        { label: "Now", glyph: "partly-cloudy-day", temperature: "3°" },
        { label: "5PM", glyph: "cloud", temperature: "2°" },
        { label: "6PM", glyph: "cloud", temperature: "1°" },
        { label: "7PM", glyph: "moon", temperature: "0°" },
        { label: "8PM", glyph: "moon", temperature: "-1°" },
        { label: "9PM", glyph: "moon", temperature: "-1°" },
      ],
      accessibleName: "Weather in Waterloo: 3 degrees Celsius, Partly cloudy. High 11, low minus 2.",
    });
  });

  it("shows a Fahrenheit response in the same plain form, with three-digit and negative values", () => {
    const response = live({
      unit: "F",
      current: { temperature: 104, condition: "Freezing drizzle", glyph: "fog", isDay: false },
      high: 104,
      low: -12,
    });
    const data = toWeatherData(response, PHONE_WEATHER, "en-US");
    expect(data.isDay).toBe(false);
    expect(data.temperature).toBe("104°");
    expect(data.range).toBe("H:104° L:-12°");
    expect(data.condition).toBe("Freezing drizzle");
    expect(data.accessibleName).toBe("Weather in Waterloo: 104 degrees Fahrenheit, Freezing drizzle. High 104, low minus 12.");
  });

  it("shows a negative Celsius temperature", () => {
    const data = toWeatherData(live({ current: { temperature: -27, condition: "Snow", glyph: "snow", isDay: true } }), PHONE_WEATHER, "en-GB");
    expect(data.temperature).toBe("-27°");
  });

  it("passes a long city through intact: truncation is CSS, and the accessible name keeps the whole name", () => {
    const city = "Thiruvananthapuram";
    const data = toWeatherData(live({ location: { city, source: "headers" } }), PHONE_WEATHER, "en-US");
    expect(data.city).toBe(city);
    expect(data.accessibleName).toContain(`Weather in ${city}:`);
    const longest = "A".repeat(MAX_CITY_LENGTH);
    expect(toWeatherData(live({ location: { city: longest, source: "headers" } }), PHONE_WEATHER).city).toBe(longest);
  });

  it("writes the hourly labels in the visitor's convention", () => {
    const hourly = live().hourly.map((h, i) => ({ ...h, hour: [22, 23, 0, 1, 2, 3][i] ?? 0 })) as Live["hourly"];
    const twelve = toWeatherData(live({ hourly }), PHONE_WEATHER, "en-US").hours.map((h) => h.label);
    const twentyFour = toWeatherData(live({ hourly }), PHONE_WEATHER, "de-DE").hours.map((h) => h.label);
    expect(twelve).toEqual(["Now", "11PM", "12AM", "1AM", "2AM", "3AM"]);
    expect(twentyFour).toEqual(["Now", "23", "00", "01", "02", "03"]);
  });

  it("keeps six hours, one per strip column", () => {
    expect(toWeatherData(live(), PHONE_WEATHER, "en-US").hours).toHaveLength(6);
  });
});

// ===========================================================================
// Audit additions
// ===========================================================================

describe("parseWeather: further malformed shapes", () => {
  const reject = (apply: (b: Body) => void) => {
    const body = json();
    apply(body);
    return parseWeather(body).ok;
  };

  it.each([
    ["temperature Infinity", (b: Body) => (b.current.temperature = Infinity)],
    ["temperature -Infinity", (b: Body) => (b.current.temperature = -Infinity)],
    ["temperature NaN", (b: Body) => (b.current.temperature = NaN)],
    ["temperature as BigInt", (b: Body) => (b.current.temperature = BigInt(3))],
    ["temperature as boolean", (b: Body) => (b.current.temperature = true)],
    ["temperature as array", (b: Body) => (b.current.temperature = [3])],
    ["high as a numeric string", (b: Body) => (b.high = "11")],
    ["low as null", (b: Body) => (b.low = null)],
    ["high above the limit by one", (b: Body) => (b.high = TEMPERATURE_LIMIT + 1)],
    ["low below the limit by one", (b: Body) => (b.low = -TEMPERATURE_LIMIT - 1)],
    ["hourly temperature NaN", (b: Body) => (b.hourly[3].temperature = NaN)],
    ["hourly hour NaN", (b: Body) => (b.hourly[3].hour = NaN)],
    ["hourly hour Infinity", (b: Body) => (b.hourly[3].hour = Infinity)],
    ["hourly hour as null", (b: Body) => (b.hourly[3].hour = null)],
    ["hourly glyph as null", (b: Body) => (b.hourly[3].glyph = null)],
    ["hourly entry as a number", (b: Body) => (b.hourly[3] = 5)],
    ["hourly entry as an array", (b: Body) => (b.hourly[3] = [])],
    ["hourly as sparse holes", (b: Body) => (b.hourly = new Array(6))],
    ["hourly as a string of length 6", (b: Body) => (b.hourly = "abcdef")],
    ["city with a non-breaking space", (b: Body) => (b.location.city = "Water loo")],
    ["city in decomposed (NFD) form", (b: Body) => (b.location.city = "Café")],
    ["city with a soft hyphen", (b: Body) => (b.location.city = "Water­loo")],
    ["city with a BOM", (b: Body) => (b.location.city = "﻿Waterloo")],
    ["city with a bidi isolate", (b: Body) => (b.location.city = "⁦Waterloo⁩")],
    ["city with a word joiner", (b: Body) => (b.location.city = "Water⁠loo")],
    ["city with a trailing space", (b: Body) => (b.location.city = "Waterloo ")],
    ["city with a line separator", (b: Body) => (b.location.city = "Water loo")],
    ["city as an object", (b: Body) => (b.location.city = { toString: () => "Waterloo" })],
    ["city as an array", (b: Body) => (b.location.city = ["Waterloo"])],
    ["source as null", (b: Body) => (b.location.source = null)],
    ["unit as null", (b: Body) => (b.unit = null)],
    ["status with trailing space", (b: Body) => (b.status = "live ")],
    ["a coordinate smuggled in as the city's sibling", (b: Body) => (b.location.coordinates = [1, 2])],
    ["a timezone key", (b: Body) => (b.timezone = "America/Toronto")],
    ["a country key", (b: Body) => (b.country = "CA")],
    ["an upstream style extra on hourly", (b: Body) => (b.hourly[2].is_day = 1)],
  ])("rejects %s", (_name, apply) => {
    expect(reject(apply)).toBe(false);
  });

  it("rejects a __proto__ key that JSON.parse creates as an own property", () => {
    expect(parseWeather(JSON.parse('{"status":"unavailable","__proto__":{"x":1}}')).ok).toBe(false);
    const live = JSON.stringify(json()).replace('"status":"live"', '"status":"live","__proto__":{"x":1}');
    expect(parseWeather(JSON.parse(live)).ok).toBe(false);
  });

  it("rejects an unavailable response that carries any live field, however harmless", () => {
    for (const extra of [{ location: { city: "X", source: "default" } }, { city: "Waterloo" }, { reason: "x" }, { unit: "C" }]) {
      expect(parseWeather({ status: "unavailable", ...extra }).ok).toBe(false);
    }
  });

  it("gives a reason that never repeats the offending value", () => {
    const body = json();
    body.location.city = "LEAK-9\u0000";
    const outcome = parseWeather(body);
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.reason).not.toContain("LEAK-9");
    const hostile = json();
    hostile.current.condition = "<img src=x onerror=LEAK-9>";
    const second = parseWeather(hostile);
    expect(second.ok ? "" : second.reason).not.toContain("LEAK-9");
  });

  it("accepts a city of the maximum length made of astral letters and a three-digit negative temperature", () => {
    const body = json();
    body.location.city = "\u{20BB7}".repeat(MAX_CITY_LENGTH);
    body.current.temperature = -104;
    expect(parseWeather(body).ok).toBe(true);
    body.location.city = "\u{20BB7}".repeat(MAX_CITY_LENGTH + 1);
    expect(parseWeather(body).ok).toBe(false);
  });

  it("accepts -0 as a temperature (JSON can carry it) and shows it as 0", () => {
    const body = json();
    body.current.temperature = -0;
    expect(parseWeather(body).ok).toBe(true);
    expect(formatTemperature(-0)).toBe("0°");
  });

  it("does not copy a prototype-polluted or inherited field into the result", () => {
    const body = json();
    const inherited = Object.create({ city: "Inherited", source: "headers" });
    body.location = inherited;
    expect(parseWeather(body).ok).toBe(false);
  });
});

describe("state reducer: what the visitor sees changes with the visitor", () => {
  const base = live();

  it.each([
    ["city (a VPN switch)", live({ location: { city: "Tokyo", source: "headers" } })],
    ["source", live({ location: { city: "Waterloo", source: "headers" } })],
    ["unit", live({ unit: "F" })],
    ["headline", live({ current: { temperature: 4, condition: "Partly cloudy", glyph: "partly-cloudy-day", isDay: true } })],
    ["day or night", live({ current: { temperature: 3, condition: "Partly cloudy", glyph: "partly-cloudy-day", isDay: false } })],
    ["low", live({ low: -3 })],
  ])("replaces the shown weather when only the %s changed", (_what, next) => {
    expect(nextWeather(base, ok(next))).toBe(next);
  });

  it("an unchanged response keeps the old object even when it is a different instance", () => {
    expect(nextWeather(base, ok(JSON.parse(JSON.stringify(base))))).toBe(base);
  });
});

describe("give-up rule", () => {
  const good = live();
  const unavailable: WeatherOutcome = ok({ status: "unavailable" });

  function run(outcomes: WeatherOutcome[]): string[] {
    let state: WeatherResponse = INITIAL_WEATHER;
    let failures = 0;
    return outcomes.map((outcome) => {
      failures = nextFailureCount(failures, outcome);
      state = dropStale(nextWeather(state, outcome), failures);
      return state.status === "live" ? "live" : "unavailable";
    });
  }

  it("holds live weather through two failures and drops it on the third", () => {
    expect(run([ok(good), bad, bad, bad])).toStrictEqual(["live", "live", "live", "unavailable"]);
  });

  it("counts malformed, HTTP errors and the server's unavailable alike", () => {
    expect(run([ok(good), bad, { ok: false, reason: "body is not an object" }, unavailable])).toStrictEqual(["live", "live", "live", "unavailable"]);
  });

  it("a live refresh in between resets the count", () => {
    expect(run([ok(good), bad, bad, ok(good), bad, bad])).toStrictEqual(["live", "live", "live", "live", "live", "live"]);
    expect(run([ok(good), bad, bad, ok(good), bad, bad, bad])).toStrictEqual(["live", "live", "live", "live", "live", "live", "unavailable"]);
  });

  it("recovers on the very next live refresh after giving up", () => {
    expect(run([ok(good), bad, bad, bad, bad, bad, ok(good)])).toStrictEqual(["live", "live", "live", "unavailable", "unavailable", "unavailable", "live"]);
  });

  it("stays on the placeholder, never fabricating live weather, with only failures", () => {
    expect(run([bad, bad, bad, bad])).toStrictEqual(["unavailable", "unavailable", "unavailable", "unavailable"]);
  });

  it("dropStale gives back the same state below the threshold and for zero failures", () => {
    expect(dropStale(good, 0)).toBe(good);
    expect(dropStale(good, 1)).toBe(good);
    expect(dropStale(good, MAX_FAILED_REFRESHES + 5)).toBe(INITIAL_WEATHER);
  });

  it("nextFailureCount never goes negative and keeps counting past the threshold", () => {
    expect(nextFailureCount(0, ok(good))).toBe(0);
    expect(nextFailureCount(MAX_FAILED_REFRESHES, bad)).toBe(MAX_FAILED_REFRESHES + 1);
  });
});

describe("requestWeather: hostile responses", () => {
  const signal = new AbortController().signal;

  it("reports 3xx, 4xx and 5xx statuses as failures without reading the body", async () => {
    for (const status of [301, 401, 404, 429, 500, 503]) {
      const json = vi.fn(async () => ({}));
      const fetchImpl = vi.fn(async () => ({ ok: false, status, json }) as unknown as Response);
      expect(await requestWeather(signal, fetchImpl)).toEqual({ ok: false, reason: `HTTP ${status}` });
      expect(json).not.toHaveBeenCalled();
    }
  });

  it("rejects a 200 whose body leaks a field, and keeps the previous weather via nextWeather", async () => {
    const leaky = { ...json(), latitude: 43.5 };
    const outcome = await requestWeather(signal, vi.fn(async () => new Response(JSON.stringify(leaky))));
    expect(outcome.ok).toBe(false);
    const previous = live();
    expect(nextWeather(previous, outcome)).toBe(previous);
  });

  it("treats a body cut off mid-way and an empty body as failures, not exceptions", async () => {
    for (const text of ["", "{", '{"status":"live"', "null", "[]", '"live"']) {
      const outcome = await requestWeather(signal, vi.fn(async () => new Response(text)));
      expect(outcome.ok, text).toBe(false);
    }
  });

  it("an already-aborted signal is a failure, not a throw", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
      return new Response("{}");
    });
    const outcome = await requestWeather(controller.signal, fetchImpl as unknown as typeof fetch);
    expect(outcome).toEqual({ ok: false, reason: "AbortError: aborted" });
  });

  it("sends no cookies cross-origin and asks for JSON only", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}"));
    await requestWeather(signal, fetchImpl);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBe("same-origin");
    expect(init.cache).toBe("no-store");
    expect(init.headers).toEqual({ Accept: "application/json" });
    expect(init.method).toBeUndefined();
    expect(init.body).toBeUndefined();
  });
});

describe("hour labels across locales and midnight", () => {
  const ALL_DAY = Array.from({ length: 24 }, (_, i) => i);

  it("12-hour: all 24 hours, with 12AM for midnight and 12PM for noon", () => {
    const labels = formatHourLabels([0, ...ALL_DAY.slice(1)], "en-US");
    expect(labels).toEqual([
      "Now", "1AM", "2AM", "3AM", "4AM", "5AM", "6AM", "7AM", "8AM", "9AM", "10AM", "11AM",
      "12PM", "1PM", "2PM", "3PM", "4PM", "5PM", "6PM", "7PM", "8PM", "9PM", "10PM", "11PM",
    ]);
    expect(formatHourLabels([5, 0, 12], "en-US")).toEqual(["Now", "12AM", "12PM"]);
  });

  it("24-hour: all 24 hours as two digits, 00 for midnight and never 24", () => {
    const labels = formatHourLabels([0, ...ALL_DAY.slice(1)], "en-GB");
    expect(labels).toEqual(["Now", ...ALL_DAY.slice(1).map((h) => String(h).padStart(2, "0"))]);
    expect(formatHourLabels([22, 0], "fr-FR")).toEqual(["Now", "00"]);
    expect(formatHourLabels([22, 0], "ja-JP")).toEqual(["Now", "00"]);
  });

  it("crosses midnight in both conventions with the strip order preserved", () => {
    expect(formatHourLabels([23, 0, 1, 2, 3, 4], "en-US")).toEqual(["Now", "12AM", "1AM", "2AM", "3AM", "4AM"]);
    expect(formatHourLabels([23, 0, 1, 2, 3, 4], "en-GB")).toEqual(["Now", "00", "01", "02", "03", "04"]);
  });

  it("explicit hour-cycle extensions are honoured and never produce 0AM or 24", () => {
    expect(formatHourLabels([9, 0, 12, 17], "en-US-u-hc-h23")).toEqual(["Now", "00", "12", "17"]);
    expect(formatHourLabels([9, 0, 12, 17], "en-US-u-hc-h24")).toEqual(["Now", "00", "12", "17"]);
    const twelve = formatHourLabels([9, 0, 12, 17], "en-GB-u-hc-h12");
    expect(twelve[1]).toMatch(/^12/);
    expect(twelve[3]).toMatch(/^5/);
    const h11 = formatHourLabels([9, 0, 12, 17], "ja-JP-u-hc-h11");
    for (const label of h11.slice(1)) expect(label).not.toMatch(/(^|\D)0(\D|$)/);
  });

  it("always writes ASCII digits, for every numbering-system locale and an explicit non-Latin extension", () => {
    for (const locale of ["ar-EG", "fa-IR", "bn-BD", "mr-IN", "ne-NP", "my-MM", "ar-SA", "en-US-u-nu-arab", "th-TH-u-nu-thai", "hi-IN-u-nu-deva"]) {
      for (const label of formatHourLabels([22, 23, 0, 1, 2, 3], locale).slice(1)) {
        expect(label, locale).toMatch(/[0-9]/);
        expect(label, locale).not.toMatch(/[٠-٩۰-۹०-९০-৯๐-๙၀-၉]/);
      }
    }
  });

  it.each(["", " ", "not a locale!!", "en_US", "123", "x", "en-", "-", "a".repeat(200), "en-US-u-hc-zz", "zz-ZZ"])(
    "locale %j never throws and still gives six labels starting with Now",
    (locale) => {
      expect(() => formatHourLabels([16, 17, 18, 19, 20, 21], locale)).not.toThrow();
      const labels = formatHourLabels([16, 17, 18, 19, 20, 21], locale);
      expect(labels).toHaveLength(6);
      expect(labels[0]).toBe("Now");
      for (const label of labels.slice(1)) expect(label).not.toBe("");
    },
  );

  it("does not depend on the machine's time zone: the hours are the weather location's own", () => {
    // The labels come from UTC arithmetic, so a 16 stays 16 whatever zone the visitor is in.
    expect(formatHourLabels([16, 17], "en-US")).toEqual(["Now", "5PM"]);
    expect(formatHourLabels([16, 17], "en-GB")).toEqual(["Now", "17"]);
  });

  it("an empty list gives an empty list", () => {
    expect(formatHourLabels([], "en-US")).toEqual([]);
  });
});

describe("temperature text for extremes", () => {
  it.each([
    [0, "0°"], [-0, "0°"], [1, "1°"], [-1, "-1°"], [99, "99°"], [100, "100°"], [-100, "-100°"], [150, "150°"], [-150, "-150°"],
  ])("formatTemperature(%s) is %s", (value, text) => {
    expect(formatTemperature(value)).toBe(text);
  });

  it("the range line keeps three-digit and negative values on one line with single spaces", () => {
    expect(formatRange(-100, -150)).toBe("H:-100° L:-150°");
    expect(formatRange(0, -0)).toBe("H:0° L:0°");
  });

  it("speaks three-digit and negative values", () => {
    expect(weatherAccessibleName("Dubai", 104, "C", "Clear", 110, 90)).toBe("Weather in Dubai: 104 degrees Celsius, Clear. High 110, low 90.");
    expect(weatherAccessibleName("Vostok", -104, "C", "Clear", -100, -120)).toBe("Weather in Vostok: minus 104 degrees Celsius, Clear. High minus 100, low minus 120.");
    expect(weatherAccessibleName("X", -0, "C", "Fog", -0, -0)).toBe("Weather in X: 0 degrees Celsius, Fog. High 0, low 0.");
  });
});

describe("toWeatherData: whole conversion", () => {
  it("never uses the visitor's time zone: the same input gives the same strings", () => {
    const first = toWeatherData(live(), PHONE_WEATHER, "en-US");
    const second = toWeatherData(live(), PHONE_WEATHER, "en-US");
    expect(second).toEqual(first);
  });

  it("keeps hour order and shows the glyph of each hour", () => {
    const data = toWeatherData(live(), PHONE_WEATHER, "en-GB");
    expect(data.hours.map((h) => h.label)).toEqual(["Now", "17", "18", "19", "20", "21"]);
    expect(data.hours.map((h) => h.glyph)).toEqual(["partly-cloudy-day", "cloud", "cloud", "moon", "moon", "moon"]);
    expect(data.hours.map((h) => h.temperature)).toEqual(["3°", "2°", "1°", "0°", "-1°", "-1°"]);
  });

  it("does not let an unavailable response carry the previous city", () => {
    expect(toWeatherData({ status: "unavailable" }, PHONE_WEATHER, "en-US").city).toBe(PHONE_WEATHER.city);
  });
});

describe("accessible name: unit and location claims", () => {
  it("says the unit in words", () => {
    expect(weatherAccessibleName("Waterloo", 3, "C", "Fog", 5, 1)).toContain("3 degrees Celsius,");
    expect(weatherAccessibleName("Austin", 98, "F", "Clear", 101, 80)).toContain("98 degrees Fahrenheit,");
  });

  it("never says 'your location', whatever the source", () => {
    for (const source of ["headers", "default"] as const) {
      const data = toWeatherData(live({ location: { city: "Waterloo", source } }), PHONE_WEATHER, "en-US");
      expect(data.accessibleName.toLowerCase()).not.toContain("your location");
    }
  });

  it("names Fahrenheit for a Fahrenheit response through the whole model", () => {
    const data = toWeatherData(live({ unit: "F" }), PHONE_WEATHER, "en-US");
    expect(data.accessibleName).toBe("Weather in Waterloo: 3 degrees Fahrenheit, Partly cloudy. High 11, low minus 2.");
  });
});

describe("toWeatherData: source and loading", () => {
  it("carries the source of the city into the model", () => {
    expect(toWeatherData(live({ location: { city: "Tokyo", source: "headers" } }), PHONE_WEATHER, "en-US").source).toBe("headers");
    expect(toWeatherData(live({ location: { city: "Waterloo", source: "default" } }), PHONE_WEATHER, "en-US").source).toBe("default");
  });

  it("has no source in the placeholder", () => {
    expect(PHONE_WEATHER.source).toBeNull();
  });

  it("says loading before any refresh has finished", () => {
    const data = toWeatherData({ status: "unavailable" }, PHONE_WEATHER, "en-US", false);
    expect(data.accessibleName).toBe("Weather, loading");
    expect(data.accessibleName).toBe(LOADING_ACCESSIBLE_NAME);
    expect(data.city).toBe(PHONE_WEATHER.city);
    expect(data.status).toBe("placeholder");
  });

  it("says currently unavailable once a refresh has finished without live weather", () => {
    expect(toWeatherData({ status: "unavailable" }, PHONE_WEATHER, "en-US", true).accessibleName).toBe("Weather, currently unavailable");
    expect(LOADING_ACCESSIBLE_NAME).not.toBe(PHONE_WEATHER.accessibleName);
  });

  it("is live whenever there is live weather, settled or not", () => {
    expect(toWeatherData(live(), PHONE_WEATHER, "en-US", false).status).toBe("live");
  });
});

describe("settleView", () => {
  it("starts unsettled", () => {
    expect(INITIAL_VIEW).toStrictEqual({ response: INITIAL_WEATHER, settled: false });
  });

  it("settles after the first refresh even when it gave nothing", () => {
    expect(settleView(INITIAL_VIEW, INITIAL_WEATHER)).toStrictEqual({ response: INITIAL_WEATHER, settled: true });
  });

  it("returns the same object when nothing changed, so React skips the render", () => {
    const settled = settleView(INITIAL_VIEW, INITIAL_WEATHER);
    expect(settleView(settled, INITIAL_WEATHER)).toBe(settled);
    const withLive = settleView(settled, live());
    expect(withLive.response.status).toBe("live");
    expect(settleView(withLive, withLive.response)).toBe(withLive);
  });
});

describe("refreshIntervalMs: retry backoff until live weather is shown", () => {
  it("retries after 30s, 60s, 120s, then the normal 15 minutes", () => {
    expect([1, 2, 3, 4, 5, 20].map((failures) => refreshIntervalMs(false, failures))).toStrictEqual([
      30_000, 60_000, 120_000, REFRESH_INTERVAL_MS, REFRESH_INTERVAL_MS, REFRESH_INTERVAL_MS,
    ]);
    expect(RETRY_BACKOFF_MS).toStrictEqual([30_000, 60_000, 120_000]);
  });

  it("keeps the 15-minute cadence once live weather is shown", () => {
    for (const failures of [0, 1, 2]) expect(refreshIntervalMs(true, failures)).toBe(REFRESH_INTERVAL_MS);
  });

  it("uses the normal interval before any attempt has failed", () => {
    expect(refreshIntervalMs(false, 0)).toBe(REFRESH_INTERVAL_MS);
  });

  it("drives msUntilRefresh: a first-load failure is due again after 30 seconds", () => {
    const interval = refreshIntervalMs(false, 1);
    expect(msUntilRefresh(1_000_000, 1_000_000, interval)).toBe(30_000);
    expect(msUntilRefresh(1_000_000, 1_000_000 + 29_999, interval)).toBe(1);
    expect(msUntilRefresh(1_000_000, 1_000_000 + 30_000, interval)).toBe(0);
    expect(msUntilRefresh(5_000_000, 1_000_000, interval)).toBe(30_000);
  });
});

describe("showsLocationArrow", () => {
  it("is hidden for the fallback city and shown otherwise", () => {
    expect(showsLocationArrow("default")).toBe(false);
    expect(showsLocationArrow("headers")).toBe(true);
    expect(showsLocationArrow(null)).toBe(true);
  });

  it("follows the source of a live response through the model", () => {
    const fallback = toWeatherData(live({ location: { city: "Waterloo", source: "default" } }), PHONE_WEATHER, "en-US");
    const visitor = toWeatherData(live({ location: { city: "Tokyo", source: "headers" } }), PHONE_WEATHER, "en-US");
    expect(showsLocationArrow(fallback.source)).toBe(false);
    expect(showsLocationArrow(visitor.source)).toBe(true);
  });
});
