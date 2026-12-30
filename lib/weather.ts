import { shouldTrustGeoHeaders } from "@/lib/env";
import { DEFAULT_LOCATION, parseVisitorLocation } from "@/lib/geo";
import { describeWeatherCode } from "@/lib/weatherCodes";
import type {
  Forecast,
  TemperatureUnit,
  VisitorLocation,
  WeatherHour,
  WeatherHourly,
  WeatherResponse,
} from "@/types/weather";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const TIMEOUT_MS = 3000;

const RETRY_AFTER_MIN_SECONDS = 5;
const RETRY_AFTER_MAX_SECONDS = 60;
const RETRY_AFTER_DEFAULT_SECONDS = 30;

const TEMPERATURE_MIN = -150;
const TEMPERATURE_MAX = 150;
const HOURLY_COUNT = 6;

// Cache lifetimes in seconds.
const TTL_LIVE = 300;
const TTL_MALFORMED = 30;
const TTL_CLIENT_ERROR = 60;
const TTL_TRANSIENT = 10;

export const MAX_CACHE_ENTRIES = 200;

/**
 * Upstream budget (abuse protection): a token bucket per server instance. Every
 * upstream call costs one token; the bucket holds at most `UPSTREAM_BUDGET_CAPACITY`
 * and refills steadily at `UPSTREAM_BUDGET_PER_MINUTE`. It caps what a client that
 * forges location headers can spend of the free Open-Meteo quota, whatever it sends.
 */
export const UPSTREAM_BUDGET_CAPACITY = 60;
export const UPSTREAM_BUDGET_PER_MINUTE = 60;
const MS_PER_MINUTE = 60_000;

/**
 * The response is per visitor (it depends on request headers), so it is never stored
 * by any cache. The server cache above is what saves upstream calls, not the browser.
 */
export const CACHE_CONTROL = "private, no-store";

/** Countries that use Fahrenheit. */
export const FAHRENHEIT_COUNTRIES: ReadonlySet<string> = new Set([
  "US", "BS", "BZ", "KY", "LR", "PW", "FM", "MH", "PR", "GU", "VI", "AS", "MP", "UM",
]);

export function unitForCountry(country: string): TemperatureUnit {
  return FAHRENHEIT_COUNTRIES.has(country) ? "F" : "C";
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type WeatherFailure = "timeout" | "network" | "malformed" | "rate_limited" | "budget_exhausted";

export class WeatherApiError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly reason?: WeatherFailure;

  constructor(
    status: number,
    message?: string,
    extra?: { retryAfterSeconds?: number; reason?: WeatherFailure },
  ) {
    super(message ?? `Open-Meteo request failed with status ${status}`);
    this.name = "WeatherApiError";
    this.status = status;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
    this.reason = extra?.reason;
  }
}

/** Safe-to-log description. Our own messages hold only a status or label, never a URL or body. */
export function describeError(reason: unknown): string {
  if (reason instanceof WeatherApiError) return reason.message;
  if (reason instanceof Error) return reason.name;
  return "Unknown error";
}

function malformed(): WeatherApiError {
  return new WeatherApiError(0, "Open-Meteo response was malformed", { reason: "malformed" });
}

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

/** Only rounded coordinates and the unit are ever sent upstream. */
export function buildForecastUrl(latitude: number, longitude: number, unit: TemperatureUnit): string {
  const vars = "temperature_2m,weather_code,is_day";
  const params = [
    `latitude=${latitude}`,
    `longitude=${longitude}`,
    `current=${vars}`,
    `hourly=${vars}`,
    "daily=temperature_2m_max,temperature_2m_min",
    `temperature_unit=${unit === "F" ? "fahrenheit" : "celsius"}`,
    "timezone=auto",
    "forecast_days=2",
  ];
  return `${FORECAST_URL}?${params.join("&")}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Seconds to pause after a 429; a missing or non-numeric header uses the default. */
export function parseRetryAfter(header: string | null): number {
  const trimmed = header?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return RETRY_AFTER_DEFAULT_SECONDS;
  return clamp(Number(trimmed), RETRY_AFTER_MIN_SECONDS, RETRY_AFTER_MAX_SECONDS);
}

/**
 * Rejects as soon as the signal aborts, even if `work` never settles (a body stream
 * that stalls). The signal tears down a real `fetch`, but this does not rely on it.
 */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new DOMException("aborted", "AbortError"));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

function timedOut(): WeatherApiError {
  return new WeatherApiError(0, "Open-Meteo request timed out", { reason: "timeout" });
}

async function requestUpstream(url: string, signal: AbortSignal): Promise<Response> {
  try {
    return await fetch(url, { signal, cache: "no-store" });
  } catch {
    // Whatever fetch threw may echo the URL (which holds coordinates), so it is replaced, not wrapped.
    if (signal.aborted) throw timedOut();
    throw new WeatherApiError(0, "Open-Meteo request failed (network error)", { reason: "network" });
  }
}

async function readJson(res: Response, signal: AbortSignal): Promise<unknown> {
  try {
    return await raceAbort(res.json() as Promise<unknown>, signal);
  } catch {
    if (signal.aborted) throw timedOut();
    // Not JSON (or cut off mid-body): treated as a malformed upstream answer.
    throw malformed();
  }
}

// AbortController + setTimeout (rather than AbortSignal.timeout) keeps the timeout on
// the same timers the tests can fake, as in the Spotify module. One timer covers the
// headers and the body together, so a stalled body cannot hold a request open.
async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await requestUpstream(url, controller.signal);
    assertSuccess(res);
    return await readJson(res, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Error bodies are never read: they are ours to blame or the upstream's, not worth echoing. */
function assertSuccess(res: Response): void {
  if (res.ok) return;
  if (res.status === 429) {
    throw new WeatherApiError(429, undefined, {
      reason: "rate_limited",
      retryAfterSeconds: parseRetryAfter(res.headers.get("retry-after")),
    });
  }
  throw new WeatherApiError(res.status);
}

// ---------------------------------------------------------------------------
// Validation and normalisation (pure)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw malformed();
  return value;
}

function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw malformed();
  return value;
}

function readTemperature(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw malformed();
  if (value < TEMPERATURE_MIN || value > TEMPERATURE_MAX) throw malformed();
  return value;
}

function readCode(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) throw malformed();
  return value;
}

function readIsDay(value: unknown): boolean {
  if (value !== 0 && value !== 1) throw malformed();
  return value === 1;
}

function readString(value: unknown): string {
  if (typeof value !== "string") throw malformed();
  return value;
}

/** Whole degrees; -0 becomes 0. */
function toWhole(value: number): number {
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

const CURRENT_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const HOUR_SLOT = /^\d{4}-\d{2}-\d{2}T(\d{2}):00$/;

function readHour(time: unknown): number {
  const match = HOUR_SLOT.exec(readString(time));
  if (!match) throw malformed();
  const hour = Number(match[1]);
  if (hour > 23) throw malformed();
  return hour;
}

interface HourlySeries {
  time: unknown[];
  temperature: unknown[];
  code: unknown[];
  isDay: unknown[];
}

function readHourlySeries(raw: unknown): HourlySeries {
  const hourly = readRecord(raw);
  const series: HourlySeries = {
    time: readArray(hourly.time),
    temperature: readArray(hourly.temperature_2m),
    code: readArray(hourly.weather_code),
    isDay: readArray(hourly.is_day),
  };
  const length = series.time.length;
  if (series.temperature.length !== length || series.code.length !== length || series.isDay.length !== length) {
    throw malformed();
  }
  return series;
}

function readSlot(series: HourlySeries, index: number): WeatherHour {
  const isDay = readIsDay(series.isDay[index]);
  return {
    hour: readHour(series.time[index]),
    glyph: describeWeatherCode(readCode(series.code[index]), isDay).glyph,
    temperature: toWhole(readTemperature(series.temperature[index])),
  };
}

function normaliseCurrent(raw: unknown): { time: string; current: Forecast["current"] } {
  const block = readRecord(raw);
  const time = readString(block.time);
  if (!CURRENT_TIME.test(time)) throw malformed();
  const isDay = readIsDay(block.is_day);
  const description = describeWeatherCode(readCode(block.weather_code), isDay);
  return {
    time,
    current: {
      temperature: toWhole(readTemperature(block.temperature_2m)),
      condition: description.label,
      glyph: description.glyph,
      isDay,
    },
  };
}

function normaliseHourly(raw: unknown, currentTime: string, now: Forecast["current"]): WeatherHourly {
  const series = readHourlySeries(raw);
  const start = series.time.indexOf(`${currentTime.slice(0, 13)}:00`);
  if (start === -1 || start + HOURLY_COUNT - 1 >= series.time.length) throw malformed();

  // "Now" is the headline reading, so the two can never disagree.
  const first: WeatherHour = { hour: readHour(series.time[start]), glyph: now.glyph, temperature: now.temperature };
  return [
    first,
    readSlot(series, start + 1),
    readSlot(series, start + 2),
    readSlot(series, start + 3),
    readSlot(series, start + 4),
    readSlot(series, start + 5),
  ];
}

function normaliseRange(raw: unknown, currentTime: string): { high: number; low: number } {
  const daily = readRecord(raw);
  const day = readArray(daily.time).indexOf(currentTime.slice(0, 10));
  if (day === -1) throw malformed();
  return {
    high: toWhole(readTemperature(readArray(daily.temperature_2m_max)[day])),
    low: toWhole(readTemperature(readArray(daily.temperature_2m_min)[day])),
  };
}

/** Builds the forecast field by field; any failed rule makes the whole answer malformed. */
export function normaliseForecast(raw: unknown): Forecast {
  const body = readRecord(raw);
  if (body.error === true) throw malformed();

  const { time, current } = normaliseCurrent(body.current);
  const hourly = normaliseHourly(body.hourly, time, current);
  const { high, low } = normaliseRange(body.daily, time);
  return { current, high, low, hourly };
}

function toLiveResponse(location: VisitorLocation, unit: TemperatureUnit, forecast: Forecast): WeatherResponse {
  return {
    status: "live",
    location: { city: location.city, source: location.source },
    unit,
    current: { ...forecast.current },
    high: forecast.high,
    low: forecast.low,
    // Copied so no response shares an array with the cached forecast.
    hourly: structuredClone(forecast.hourly),
  };
}

// ---------------------------------------------------------------------------
// Cache: bounded, keyed by rounded coordinates + unit, with in-flight de-duplication.
// It holds only the location-independent forecast, so the city label of one visitor
// can never be served to another visitor who falls in the same rounded cell.
// ---------------------------------------------------------------------------

/** A cached result. `forecast` is null for a remembered failure. */
interface CacheEntry {
  forecast: Forecast | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<Forecast | null>>();
let pausedUntil = 0;
let budgetTokens = UPSTREAM_BUDGET_CAPACITY;
let budgetUpdatedAt: number | null = null;

/** Number of entries held; exported for tests and diagnostics. */
export function weatherCacheSize(): number {
  return cache.size;
}

/** Refills the bucket for the time elapsed, then takes one token; false when none is left. */
function takeUpstreamToken(now: number): boolean {
  const elapsed = budgetUpdatedAt === null ? 0 : Math.max(0, now - budgetUpdatedAt);
  budgetTokens = Math.min(
    UPSTREAM_BUDGET_CAPACITY,
    budgetTokens + (elapsed / MS_PER_MINUTE) * UPSTREAM_BUDGET_PER_MINUTE,
  );
  budgetUpdatedAt = now;
  if (budgetTokens < 1) return false;
  budgetTokens -= 1;
  return true;
}

/** Gives the bucket its full capacity back; exported for tests and diagnostics. */
export function resetUpstreamBudget(): void {
  budgetTokens = UPSTREAM_BUDGET_CAPACITY;
  budgetUpdatedAt = null;
}

function cacheKey(latitude: number, longitude: number, unit: TemperatureUnit): string {
  return `${latitude},${longitude},${unit}`;
}

function sweepExpired(now: number): void {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
}

function store(key: string, forecast: Forecast | null, ttlSeconds: number): void {
  const now = Date.now();
  // Delete first so a rewrite moves the key to the newest position.
  cache.delete(key);
  // Every store sweeps, so expired entries do not linger until the cache fills.
  sweepExpired(now);
  // Map iterates in insertion order, so the first key is the oldest write.
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  cache.set(key, { forecast, expiresAt: now + ttlSeconds * 1000 });
}

function readCache(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry;
}

// ---------------------------------------------------------------------------
// Health logging: one line per state change, never per request, never identifying
// ---------------------------------------------------------------------------

let failureKey: string | null = null;

function recordFailure(error: unknown): void {
  const key = error instanceof WeatherApiError ? `${error.status}:${error.reason ?? ""}` : "unexpected";
  if (key === failureKey) return;
  failureKey = key;
  console.warn("[weather] forecast failed:", describeError(error));
}

function recordSuccess(): void {
  failureKey = null;
}

function failureTtlSeconds(error: unknown): number {
  if (!(error instanceof WeatherApiError)) return TTL_TRANSIENT;
  if (error.reason === "malformed") return TTL_MALFORMED;
  if (error.status >= 400 && error.status < 500) return TTL_CLIENT_ERROR;
  return TTL_TRANSIENT;
}

function handleFailure(key: string, error: unknown): null {
  recordFailure(error);
  if (error instanceof WeatherApiError && error.status === 429) {
    pausedUntil = Date.now() + (error.retryAfterSeconds ?? RETRY_AFTER_DEFAULT_SECONDS) * 1000;
    return null;
  }
  store(key, null, failureTtlSeconds(error));
  return null;
}

async function fetchForecast(
  key: string,
  latitude: number,
  longitude: number,
  unit: TemperatureUnit,
): Promise<Forecast | null> {
  try {
    const forecast = normaliseForecast(await fetchJson(buildForecastUrl(latitude, longitude, unit)));
    recordSuccess();
    store(key, forecast, TTL_LIVE);
    return forecast;
  } catch (error) {
    return handleFailure(key, error);
  }
}

function getForecast(latitude: number, longitude: number, unit: TemperatureUnit): Promise<Forecast | null> {
  const key = cacheKey(latitude, longitude, unit);
  const cached = readCache(key);
  if (cached) return Promise.resolve(cached.forecast);

  const pending = inFlight.get(key);
  if (pending) return pending;
  // A 429 pauses every key; nothing is fetched until it ends.
  const now = Date.now();
  if (now < pausedUntil) return Promise.resolve(null);
  // Out of budget: no call and no negative entry, so the key is tried again once tokens return.
  if (!takeUpstreamToken(now)) {
    recordFailure(new WeatherApiError(0, "Open-Meteo upstream budget exhausted", { reason: "budget_exhausted" }));
    return Promise.resolve(null);
  }

  const request = fetchForecast(key, latitude, longitude, unit).finally(() => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  });
  inFlight.set(key, request);
  return request;
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/** Never rejects: every failure becomes `{ status: "unavailable" }`. */
export async function getWeather(request: Request): Promise<WeatherResponse> {
  try {
    // Off Vercel nobody sets these headers, so a client could forge any place: ignore them.
    const visitor = shouldTrustGeoHeaders() ? parseVisitorLocation(request.headers) : null;
    const location = visitor ?? DEFAULT_LOCATION;
    const unit = unitForCountry(location.country);
    const forecast = await getForecast(location.latitude, location.longitude, unit);
    if (!forecast) return { status: "unavailable" };
    return toLiveResponse(location, unit, forecast);
  } catch (error) {
    console.warn("[weather] request failed:", describeError(error));
    return { status: "unavailable" };
  }
}
