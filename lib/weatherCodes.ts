import type { WeatherGlyph, WeatherLabel } from "@/types/weather";

export interface WeatherDescription {
  glyph: WeatherGlyph;
  label: WeatherLabel;
}

interface CodeEntry {
  label: WeatherLabel;
  day: WeatherGlyph;
  night: WeatherGlyph;
}

const same = (label: WeatherLabel, glyph: WeatherGlyph): CodeEntry => ({ label, day: glyph, night: glyph });

const CLEAR: CodeEntry = { label: "Clear", day: "sun", night: "moon" };
const MOSTLY_CLEAR: CodeEntry = { label: "Mostly clear", day: "sun", night: "moon" };
const PARTLY_CLOUDY: CodeEntry = { label: "Partly cloudy", day: "partly-cloudy-day", night: "partly-cloudy-night" };

/** Every WMO code Open-Meteo documents (96 and 99 only come from hail-aware models). */
const WMO_TABLE: ReadonlyMap<number, CodeEntry> = new Map<number, CodeEntry>([
  [0, CLEAR],
  [1, MOSTLY_CLEAR],
  [2, PARTLY_CLOUDY],
  [3, same("Cloudy", "cloud")],
  ...[45, 48].map((c): [number, CodeEntry] => [c, same("Fog", "fog")]),
  ...[51, 53, 55].map((c): [number, CodeEntry] => [c, same("Drizzle", "rain")]),
  ...[56, 57].map((c): [number, CodeEntry] => [c, same("Freezing drizzle", "rain")]),
  ...[61, 63, 65].map((c): [number, CodeEntry] => [c, same("Rain", "rain")]),
  ...[66, 67].map((c): [number, CodeEntry] => [c, same("Freezing rain", "rain")]),
  ...[71, 73, 75].map((c): [number, CodeEntry] => [c, same("Snow", "snow")]),
  [77, same("Snow grains", "snow")],
  ...[80, 81, 82].map((c): [number, CodeEntry] => [c, same("Showers", "rain")]),
  ...[85, 86].map((c): [number, CodeEntry] => [c, same("Snow showers", "snow")]),
  ...[95, 96, 97, 99].map((c): [number, CodeEntry] => [c, same("Thunderstorm", "thunderstorm")]),
]);

export const KNOWN_WMO_CODES: readonly number[] = [...WMO_TABLE.keys()];

/** Result for an integer code this table does not know: neutral, never a false claim. */
export const UNKNOWN_WEATHER: WeatherDescription = { glyph: "cloud", label: "Weather" };

export function describeWeatherCode(code: number, isDay: boolean): WeatherDescription {
  const entry = WMO_TABLE.get(code);
  if (!entry) return UNKNOWN_WEATHER;
  return { glyph: isDay ? entry.day : entry.night, label: entry.label };
}
