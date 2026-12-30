import { sanitiseText } from "@/lib/sanitiseText";
import { formatStatusTime } from "@/lib/statusClock";
import type { WeatherData, WeatherHourView } from "@/types/phone";
import type {
  CurrentWeather,
  LocationSource,
  TemperatureUnit,
  WeatherGlyph,
  WeatherHour,
  WeatherHourly,
  WeatherLabel,
  WeatherResponse,
} from "@/types/weather";

/** Same-origin endpoint behind the Weather widget. */
export const WEATHER_ENDPOINT = "/api/weather";

/** Weather changes slowly: refresh this often while the tab is visible. */
export const REFRESH_INTERVAL_MS = 15 * 60_000;
/**
 * While no live weather has been shown, a failed attempt is retried sooner: after the
 * first, second and third failures in a row; later ones use `REFRESH_INTERVAL_MS`.
 */
export const RETRY_BACKOFF_MS: readonly number[] = [30_000, 60_000, 120_000];
/** A request that takes longer than this is abandoned and counted as a failed refresh. */
export const REQUEST_TIMEOUT_MS = 10_000;
/**
 * Refreshes in a row that gave no live weather (failed, malformed, or the server's
 * own "unavailable") after which shown weather is no longer trusted: about 45 minutes.
 */
export const MAX_FAILED_REFRESHES = 3;

/** Server contract: a city is at most this many characters (code points). */
export const MAX_CITY_LENGTH = 40;
/** Server contract: temperatures are whole degrees within this distance of zero. */
export const TEMPERATURE_LIMIT = 150;
const HOURLY_COUNT = 6;
const LAST_HOUR = 23;

const DEGREE = "°";
const NOW_LABEL = "Now";
const FALLBACK_LOCALE = "en-US";

// `Record` types make these sets exhaustive: adding a glyph or label to the type fails to compile here.
const GLYPHS: Record<WeatherGlyph, true> = {
  sun: true,
  moon: true,
  cloud: true,
  "partly-cloudy-day": true,
  "partly-cloudy-night": true,
  rain: true,
  snow: true,
  thunderstorm: true,
  fog: true,
};
const CONDITIONS: Record<WeatherLabel, true> = {
  Clear: true,
  "Mostly clear": true,
  "Partly cloudy": true,
  Cloudy: true,
  Fog: true,
  Drizzle: true,
  "Freezing drizzle": true,
  Rain: true,
  "Freezing rain": true,
  Snow: true,
  "Snow grains": true,
  Showers: true,
  "Snow showers": true,
  Thunderstorm: true,
  Weather: true,
};
const GLYPH_NAMES: ReadonlySet<string> = new Set(Object.keys(GLYPHS));
const CONDITION_NAMES: ReadonlySet<string> = new Set(Object.keys(CONDITIONS));

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** Result of one refresh: a validated response, or the reason nothing usable came back. */
export type WeatherOutcome = { ok: true; response: WeatherResponse } | { ok: false; reason: string };

function failed(reason: string): WeatherOutcome {
  return { ok: false, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when the object has exactly these own keys: nothing missing, nothing extra. */
function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}

function isTemperature(value: unknown): value is number {
  return Number.isInteger(value) && Math.abs(value as number) <= TEMPERATURE_LIMIT;
}

function isHour(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= LAST_HOUR;
}

function isGlyph(value: unknown): value is WeatherGlyph {
  return typeof value === "string" && GLYPH_NAMES.has(value);
}

function isCondition(value: unknown): value is WeatherLabel {
  return typeof value === "string" && CONDITION_NAMES.has(value);
}

function isUnit(value: unknown): value is TemperatureUnit {
  return value === "C" || value === "F";
}

function isSource(value: unknown): value is LocationSource {
  return value === "headers" || value === "default";
}

/**
 * A city the server could have sent: non-empty, within the length cap and already
 * clean (no control, zero-width or bidi characters, no stray whitespace).
 */
function isCity(value: unknown): value is string {
  if (typeof value !== "string" || value === "") return false;
  if (Array.from(value).length > MAX_CITY_LENGTH) return false;
  return sanitiseText(value) === value;
}

function parseLocation(value: unknown): { city: string; source: LocationSource } | string {
  if (!isRecord(value) || !hasExactKeys(value, ["city", "source"])) return "location has the wrong shape";
  const { city, source } = value;
  if (!isCity(city)) return "location.city is empty, too long or contains control characters";
  if (!isSource(source)) return "location.source is not allowed";
  return { city, source };
}

function parseCurrent(value: unknown): CurrentWeather | string {
  if (!isRecord(value) || !hasExactKeys(value, ["temperature", "condition", "glyph", "isDay"])) {
    return "current has the wrong shape";
  }
  const { temperature, condition, glyph, isDay } = value;
  if (!isTemperature(temperature)) return "current.temperature is not a sane whole number";
  if (!isCondition(condition)) return "current.condition is not an allowed label";
  if (!isGlyph(glyph)) return "current.glyph is not an allowed glyph";
  if (typeof isDay !== "boolean") return "current.isDay is not a boolean";
  return { temperature, condition, glyph, isDay };
}

function parseHour(value: unknown, index: number): WeatherHour | string {
  if (!isRecord(value) || !hasExactKeys(value, ["hour", "glyph", "temperature"])) {
    return `hourly[${index}] has the wrong shape`;
  }
  const { hour, glyph, temperature } = value;
  if (!isHour(hour)) return `hourly[${index}].hour is outside 0-23`;
  if (!isGlyph(glyph)) return `hourly[${index}].glyph is not an allowed glyph`;
  if (!isTemperature(temperature)) return `hourly[${index}].temperature is not a sane whole number`;
  return { hour, glyph, temperature };
}

function parseHourly(value: unknown): WeatherHourly | string {
  if (!Array.isArray(value) || value.length !== HOURLY_COUNT) return `hourly must have exactly ${HOURLY_COUNT} entries`;
  const hours: WeatherHour[] = [];
  for (const [index, entry] of value.entries()) {
    const hour = parseHour(entry, index);
    if (typeof hour === "string") return hour;
    hours.push(hour);
  }
  // The length was checked above, so this array is exactly the tuple.
  return hours as WeatherHourly;
}

function parseLive(value: Record<string, unknown>): WeatherOutcome {
  if (!hasExactKeys(value, ["status", "location", "unit", "current", "high", "low", "hourly"])) {
    return failed("live response has missing or extra keys");
  }
  const location = parseLocation(value.location);
  if (typeof location === "string") return failed(location);
  if (!isUnit(value.unit)) return failed("unit is not C or F");
  const current = parseCurrent(value.current);
  if (typeof current === "string") return failed(current);
  const { high, low } = value;
  if (!isTemperature(high)) return failed("high is not a sane whole number");
  if (!isTemperature(low)) return failed("low is not a sane whole number");
  const hourly = parseHourly(value.hourly);
  if (typeof hourly === "string") return failed(hourly);
  return { ok: true, response: { status: "live", location, unit: value.unit, current, high, low, hourly } };
}

/**
 * Validate an unknown JSON value as a `WeatherResponse`. Never throws. The result
 * is rebuilt field by field, so nothing unvalidated reaches the page.
 */
export function parseWeather(value: unknown): WeatherOutcome {
  if (!isRecord(value)) return failed("body is not an object");
  if (value.status === "unavailable") {
    if (!hasExactKeys(value, ["status"])) return failed("unavailable response must carry nothing else");
    return { ok: true, response: { status: "unavailable" } };
  }
  if (value.status !== "live") return failed("unknown status");
  return parseLive(value);
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/** Server-rendered and first client state: no weather yet. */
export const INITIAL_WEATHER: WeatherResponse = { status: "unavailable" };

function sameResponse(a: WeatherResponse, b: WeatherResponse): boolean {
  // Both come from `parseWeather`, which rebuilds keys in one fixed order.
  return JSON.stringify(a) === JSON.stringify(b);
}

/** True when the outcome carries live weather. */
function isLiveOutcome(outcome: WeatherOutcome): outcome is { ok: true; response: WeatherResponse & { status: "live" } } {
  return outcome.ok && outcome.response.status === "live";
}

/**
 * Next widget state after a refresh. Only live weather replaces what is shown: a
 * failed or malformed refresh, and the server's own "unavailable" (a brief upstream
 * outage, unlike Spotify where it is meaningful), keep the last good value. An
 * unchanged value returns the same object so React skips the render.
 */
export function nextWeather(current: WeatherResponse, outcome: WeatherOutcome): WeatherResponse {
  if (!isLiveOutcome(outcome)) return current;
  return sameResponse(current, outcome.response) ? current : outcome.response;
}

/** Running count of refreshes in a row that gave no live weather; live weather resets it. */
export function nextFailureCount(count: number, outcome: WeatherOutcome): number {
  return isLiveOutcome(outcome) ? 0 : count + 1;
}

/**
 * Stops the widget presenting old weather as current: after too many unusable
 * refreshes in a row the state drops back to "unavailable" (the dash placeholder).
 */
export function dropStale(current: WeatherResponse, failures: number): WeatherResponse {
  if (failures < MAX_FAILED_REFRESHES) return current;
  return current.status === "unavailable" ? current : INITIAL_WEATHER;
}

/**
 * What the widget needs beyond the response: whether any refresh has finished yet, so
 * "still loading" can be told apart from "tried and failed".
 */
export interface WeatherView {
  response: WeatherResponse;
  settled: boolean;
}

export const INITIAL_VIEW: WeatherView = { response: INITIAL_WEATHER, settled: false };

/** The view after a refresh finished with `response`; the same object when nothing changed. */
export function settleView(current: WeatherView, response: WeatherResponse): WeatherView {
  if (current.settled && current.response === response) return current;
  return { response, settled: true };
}

/**
 * Time between the start of one refresh and the next. With live weather shown it is
 * the normal interval. Without it (first load, or after giving up) failures are retried
 * on `RETRY_BACKOFF_MS`, so a visitor is not left on dashes for 15 minutes.
 * `failures` is the count of refreshes in a row that gave no live weather.
 */
export function refreshIntervalMs(liveShown: boolean, failures: number): number {
  if (liveShown) return REFRESH_INTERVAL_MS;
  return RETRY_BACKOFF_MS[failures - 1] ?? REFRESH_INTERVAL_MS;
}

/**
 * Milliseconds until the next refresh is due, given when the last one started:
 * 0 for the first one, and 0 when the tab was hidden past the interval (so it
 * refreshes the moment it is visible again). A clock that jumped back never waits
 * longer than one interval.
 */
export function msUntilRefresh(
  lastStartedAt: number | undefined,
  now: number,
  intervalMs: number = REFRESH_INTERVAL_MS,
): number {
  if (lastStartedAt === undefined) return 0;
  const remaining = lastStartedAt + intervalMs - now;
  return Math.min(intervalMs, Math.max(0, remaining));
}

/** Fetch and validate once. Never throws: every failure comes back as `{ ok: false }`. */
export async function requestWeather(
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<WeatherOutcome> {
  try {
    const res = await fetchImpl(WEATHER_ENDPOINT, {
      signal,
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return failed(`HTTP ${res.status}`);
    return parseWeather(await res.json());
  } catch (error) {
    return failed(error instanceof Error ? `${error.name}: ${error.message}` : "request failed");
  }
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

/** Whole degrees with a degree sign and no unit: "3°", "-12°". A hyphen-minus matches the range line. */
export function formatTemperature(value: number): string {
  return `${value}${DEGREE}`;
}

export function formatRange(high: number, low: number): string {
  return `H:${formatTemperature(high)} L:${formatTemperature(low)}`;
}

/** Screen readers say "minus 12", not "hyphen 12". */
function spoken(value: number): string {
  return value < 0 ? `minus ${-value}` : String(value);
}

const UNIT_NAMES: Record<TemperatureUnit, string> = { C: "Celsius", F: "Fahrenheit" };

/**
 * Accessible name of the live widget. The city is the full name; the visible text may
 * be cut. It never says "your location": the city may be the fallback one.
 */
export function weatherAccessibleName(
  city: string,
  temperature: number,
  unit: TemperatureUnit,
  condition: string,
  high: number,
  low: number,
): string {
  return `Weather in ${city}: ${spoken(temperature)} degrees ${UNIT_NAMES[unit]}, ${condition}. High ${spoken(high)}, low ${spoken(low)}.`;
}

/** 13:00 UTC: "1:00" in a 12-hour locale, "13:00" in a 24-hour one. */
const CLOCK_PROBE = new Date(Date.UTC(2026, 0, 15, 13));

/** Reuses the status clock's hour-cycle decision, so the strip and the clock always agree. */
function usesTwelveHourClock(locale: string | undefined): boolean {
  return !formatStatusTime(CLOCK_PROBE, locale, "UTC").startsWith("13");
}

function createHourFormat(locale: string | undefined, twelve: boolean): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = {
    hour: twelve ? "numeric" : "2-digit",
    hourCycle: twelve ? "h12" : "h23",
    numberingSystem: "latn",
    timeZone: "UTC",
  };
  for (const candidate of [locale, undefined, FALLBACK_LOCALE]) {
    try {
      return new Intl.DateTimeFormat(candidate, options);
    } catch (error) {
      // Only a bad locale string is expected; try the next candidate.
      if (!(error instanceof RangeError)) throw error;
    }
  }
  throw new RangeError("Intl.DateTimeFormat rejected every locale");
}

/** Hour plus day period ("5PM", "12AM"); in a 24-hour locale just the two-digit hour ("17", "00"). */
function formatHour(format: Intl.DateTimeFormat, hour: number): string {
  const parts = format.formatToParts(new Date(Date.UTC(2026, 0, 15, hour)));
  return parts
    .filter((part) => part.type === "hour" || part.type === "dayPeriod")
    .map((part) => part.value)
    .join("");
}

/** Plain two-digit hours, used only if `Intl` cannot format at all. */
function plainHourLabel(hour: number): string {
  return String(hour).padStart(2, "0");
}

/**
 * Labels of the hourly strip in the visitor's locale convention: "Now" first,
 * then for example "5PM" (12-hour locale) or "17" (24-hour locale). `hours` are
 * the local hours at the weather's location; the visitor's locale only decides
 * how they are written. Never throws.
 */
export function formatHourLabels(hours: readonly number[], locale?: string): string[] {
  try {
    const format = createHourFormat(locale, usesTwelveHourClock(locale));
    return hours.map((hour, index) => (index === 0 ? NOW_LABEL : formatHour(format, hour)));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return hours.map((hour, index) => (index === 0 ? NOW_LABEL : plainHourLabel(hour)));
  }
}

function toHourViews(hourly: WeatherHourly, locale: string | undefined): WeatherHourView[] {
  const labels = formatHourLabels(hourly.map((entry) => entry.hour), locale);
  return hourly.map((entry, index) => ({
    label: labels[index] ?? plainHourLabel(entry.hour),
    glyph: entry.glyph,
    temperature: formatTemperature(entry.temperature),
  }));
}

/** Accessible name of the placeholder state. */
export const PLACEHOLDER_ACCESSIBLE_NAME = "Weather, currently unavailable";

/** The location arrow claims "this is where you are": it is hidden when the city is the fallback. */
export function showsLocationArrow(source: LocationSource | null): boolean {
  return source !== "default";
}

/** Accessible name of the placeholder before any refresh has finished. */
export const LOADING_ACCESSIBLE_NAME = "Weather, loading";

/**
 * The widget's view of a response; `placeholder` is what an unavailable response shows.
 * `settled` is false until a refresh has finished: the placeholder then says "loading"
 * rather than "unavailable".
 */
export function toWeatherData(
  response: WeatherResponse,
  placeholder: WeatherData,
  locale?: string,
  settled = true,
): WeatherData {
  if (response.status === "unavailable") {
    return settled ? placeholder : { ...placeholder, accessibleName: LOADING_ACCESSIBLE_NAME };
  }
  const { location, current, high, low, hourly } = response;
  return {
    status: "live",
    isDay: current.isDay,
    city: location.city,
    source: location.source,
    temperature: formatTemperature(current.temperature),
    condition: current.condition,
    conditionGlyph: current.glyph,
    range: formatRange(high, low),
    hours: toHourViews(hourly, locale),
    accessibleName: weatherAccessibleName(location.city, current.temperature, response.unit, current.condition, high, low),
  };
}
