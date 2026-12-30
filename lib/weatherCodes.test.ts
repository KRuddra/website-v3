import { describe, expect, it } from "vitest";
import { describeWeatherCode, KNOWN_WMO_CODES, UNKNOWN_WEATHER } from "@/lib/weatherCodes";
import type { WeatherGlyph, WeatherLabel } from "@/types/weather";

const DOCUMENTED = [
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 97, 99,
];

const GLYPHS: readonly WeatherGlyph[] = [
  "sun",
  "moon",
  "cloud",
  "partly-cloudy-day",
  "partly-cloudy-night",
  "rain",
  "snow",
  "thunderstorm",
  "fog",
];

const LABELS: readonly WeatherLabel[] = [
  "Clear",
  "Mostly clear",
  "Partly cloudy",
  "Cloudy",
  "Fog",
  "Drizzle",
  "Freezing drizzle",
  "Rain",
  "Freezing rain",
  "Snow",
  "Snow grains",
  "Showers",
  "Snow showers",
  "Thunderstorm",
  "Weather",
];

describe("WMO table", () => {
  it("covers exactly the documented codes", () => {
    expect([...KNOWN_WMO_CODES].sort((a, b) => a - b)).toStrictEqual(DOCUMENTED);
  });

  it.each(DOCUMENTED)("code %i maps to an allowed glyph and a vocabulary label, day and night", (code) => {
    for (const isDay of [true, false]) {
      const { glyph, label } = describeWeatherCode(code, isDay);
      expect(GLYPHS).toContain(glyph);
      expect(LABELS).toContain(label);
      expect(label).not.toBe("");
      expect(label).not.toBe(UNKNOWN_WEATHER.label);
    }
  });

  it.each([
    [0, true, "sun", "Clear"],
    [0, false, "moon", "Clear"],
    [1, true, "sun", "Mostly clear"],
    [1, false, "moon", "Mostly clear"],
    [2, true, "partly-cloudy-day", "Partly cloudy"],
    [2, false, "partly-cloudy-night", "Partly cloudy"],
    [3, true, "cloud", "Cloudy"],
    [3, false, "cloud", "Cloudy"],
    [45, false, "fog", "Fog"],
    [48, true, "fog", "Fog"],
    [53, true, "rain", "Drizzle"],
    [57, true, "rain", "Freezing drizzle"],
    [63, false, "rain", "Rain"],
    [67, false, "rain", "Freezing rain"],
    [73, true, "snow", "Snow"],
    [77, true, "snow", "Snow grains"],
    [81, true, "rain", "Showers"],
    [86, false, "snow", "Snow showers"],
    [95, true, "thunderstorm", "Thunderstorm"],
    [99, false, "thunderstorm", "Thunderstorm"],
  ])("code %i (day %s) is %s / %s", (code, isDay, glyph, label) => {
    expect(describeWeatherCode(code, isDay)).toStrictEqual({ glyph, label });
  });

  it.each([123, 4, -1, 100, 94])("unknown integer %i gives the neutral result", (code) => {
    expect(describeWeatherCode(code, true)).toStrictEqual({ glyph: "cloud", label: "Weather" });
    expect(describeWeatherCode(code, false)).toStrictEqual(UNKNOWN_WEATHER);
  });
});

// ---------------------------------------------------------------------------
// Audit additions: the contract's mapping table, row by row, day and night.
// ---------------------------------------------------------------------------

describe("contract table, every documented code", () => {
  // [codes, day glyph, night glyph, label] straight from the contract (section 4).
  const ROWS: Array<[number[], WeatherGlyph, WeatherGlyph, WeatherLabel]> = [
    [[0], "sun", "moon", "Clear"],
    [[1], "sun", "moon", "Mostly clear"],
    [[2], "partly-cloudy-day", "partly-cloudy-night", "Partly cloudy"],
    [[3], "cloud", "cloud", "Cloudy"],
    [[45, 48], "fog", "fog", "Fog"],
    [[51, 53, 55], "rain", "rain", "Drizzle"],
    [[56, 57], "rain", "rain", "Freezing drizzle"],
    [[61, 63, 65], "rain", "rain", "Rain"],
    [[66, 67], "rain", "rain", "Freezing rain"],
    [[71, 73, 75], "snow", "snow", "Snow"],
    [[77], "snow", "snow", "Snow grains"],
    [[80, 81, 82], "rain", "rain", "Showers"],
    [[85, 86], "snow", "snow", "Snow showers"],
    [[95, 96, 97, 99], "thunderstorm", "thunderstorm", "Thunderstorm"],
  ];
  const CASES = ROWS.flatMap(([codes, day, night, label]) => codes.map((code) => [code, day, night, label] as const));

  it("lists every documented code exactly once", () => {
    expect(CASES.map(([code]) => code).sort((a, b) => a - b)).toStrictEqual(DOCUMENTED);
  });

  it.each(CASES)("code %i is %s by day, %s by night, labelled %s", (code, day, night, label) => {
    expect(describeWeatherCode(code, true)).toStrictEqual({ glyph: day, label });
    expect(describeWeatherCode(code, false)).toStrictEqual({ glyph: night, label });
  });

  it("only the clear and partly cloudy codes differ between day and night", () => {
    const differing = DOCUMENTED.filter((code) => describeWeatherCode(code, true).glyph !== describeWeatherCode(code, false).glyph);
    expect(differing).toStrictEqual([0, 1, 2]);
  });
});

describe("codes the table does not know", () => {
  it.each([-1, -45, 4, 10, 44, 46, 100, 1000, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])(
    "integer %i is the neutral Weather/cloud by day and night",
    (code) => {
      expect(describeWeatherCode(code, true)).toStrictEqual(UNKNOWN_WEATHER);
      expect(describeWeatherCode(code, false)).toStrictEqual(UNKNOWN_WEATHER);
    },
  );

  it.each([0.5, 1.5, 2.0000001, 44.99, 3.14, NaN, Infinity, -Infinity])("non-integer %s never matches a real code", (code) => {
    expect(describeWeatherCode(code, true)).toStrictEqual(UNKNOWN_WEATHER);
  });

  it("does not coerce non-numeric input to a known code", () => {
    // The type forbids these; the table must still not be fooled by JavaScript coercion.
    for (const value of ["3", "03", " 3", "0", "", null, undefined, true, false, [3], { valueOf: () => 3 }, "constructor", "__proto__"]) {
      expect(describeWeatherCode(value as unknown as number, true), String(value)).toStrictEqual(UNKNOWN_WEATHER);
    }
  });

  it("returns a fresh object for a known code, so a caller cannot corrupt the table", () => {
    const first = describeWeatherCode(0, true);
    first.label = "Rain" as WeatherLabel;
    expect(describeWeatherCode(0, true).label).toBe("Clear");
  });
});
