import { getSpotifyCredentials, isPrintableAscii } from "@/lib/env";
import { sanitiseText } from "@/lib/sanitiseText";
import type { SpotifyCredentials } from "@/lib/env";
import type { NowPlayingResponse, NowPlayingTrack } from "@/types/spotify";

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const CURRENTLY_PLAYING_URL = "https://api.spotify.com/v1/me/player/currently-playing";
const RECENTLY_PLAYED_URL = "https://api.spotify.com/v1/me/player/recently-played?limit=1";

const PER_CALL_TIMEOUT_MS = 3000;
const TOTAL_BUDGET_MS = 6000;

const TOKEN_SKEW_SECONDS = 60;
const TOKEN_MIN_LIFETIME_SECONDS = 60;
const TOKEN_MAX_LIFETIME_SECONDS = 3600;
const DEFAULT_TOKEN_LIFETIME_SECONDS = 3600;

const RETRY_AFTER_MIN_SECONDS = 5;
const RETRY_AFTER_MAX_SECONDS = 60;
const RETRY_AFTER_DEFAULT_SECONDS = 30;

const MAX_TEXT_CODE_POINTS = 200;
const PREFERRED_ART_WIDTH = 300;

// Cache lifetimes (seconds) for the in-memory result cache.
const TTL_PLAYING = 15;
const TTL_LAST_PLAYED = 30;
const TTL_TRANSIENT = 10;
const TTL_BAD_REQUEST = 60;
const TTL_STICKY = 300;

export type SpotifyFailure = "invalid_grant" | "invalid_client" | "timeout" | "network" | "malformed";

export class SpotifyApiError extends Error {
  readonly status: number;
  readonly endpoint: string;
  readonly retryAfterSeconds?: number;
  readonly reason?: SpotifyFailure;

  constructor(
    status: number,
    endpoint: string,
    message?: string,
    extra?: { retryAfterSeconds?: number; reason?: SpotifyFailure },
  ) {
    super(message ?? `Spotify request to ${endpoint} failed with status ${status}`);
    this.name = "SpotifyApiError";
    this.status = status;
    this.endpoint = endpoint;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
    this.reason = extra?.reason;
  }
}

/**
 * Safe-to-log description of a failure. Only our own errors are known to carry
 * no secrets in their message; for anything else just the error name is logged.
 */
export function describeError(reason: unknown): string {
  if (reason instanceof SpotifyApiError) return reason.message;
  if (reason instanceof Error) return reason.name;
  return "Unknown error";
}

// ---------------------------------------------------------------------------
// Normalisation and URL validation (pure)
// ---------------------------------------------------------------------------

const TRACK_PATH = /^\/track\/[A-Za-z0-9]{22}$/;

/** Caps at 200 code points: 199 plus an ellipsis when longer. */
export function truncateText(text: string): string {
  const points = Array.from(text);
  if (points.length <= MAX_TEXT_CODE_POINTS) return text;
  return `${points.slice(0, MAX_TEXT_CODE_POINTS - 1).join("")}…`;
}

function cleanLabel(raw: unknown): string {
  return typeof raw === "string" ? sanitiseText(raw) : "";
}

function parseUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  try {
    return new URL(raw);
  } catch {
    // An unparsable URL is simply not valid; the caller drops the track.
    return null;
  }
}

function isPlainHttps(url: URL, hostname: string): boolean {
  return (
    url.protocol === "https:" &&
    url.hostname === hostname &&
    url.username === "" &&
    url.password === "" &&
    url.port === ""
  );
}

/** Returns origin + pathname of a genuine Spotify CDN image URL, else null. */
export function validateAlbumArtUrl(raw: unknown): string | null {
  const url = parseUrl(raw);
  if (!url || !isPlainHttps(url, "i.scdn.co")) return null;
  if (!url.pathname.startsWith("/image/")) return null;
  return `${url.origin}${url.pathname}`;
}

/** Returns origin + pathname of a Spotify track URL, else null. */
export function validateTrackUrl(raw: unknown): string | null {
  const url = parseUrl(raw);
  if (!url || !isPlainHttps(url, "open.spotify.com")) return null;
  if (!TRACK_PATH.test(url.pathname)) return null;
  return `${url.origin}${url.pathname}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface RawImage {
  url: string;
  width?: number;
}

function toImages(raw: unknown): RawImage[] {
  if (!Array.isArray(raw)) return [];
  const images: RawImage[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.url !== "string") continue;
    const width = typeof entry.width === "number" && Number.isFinite(entry.width) ? entry.width : undefined;
    images.push({ url: entry.url, width });
  }
  return images;
}

/** Smallest image at least 300px wide, else the largest; width-less lists use array order. */
export function pickAlbumArtUrl(rawImages: unknown): string | null {
  const images = toImages(rawImages);
  const sized = images.filter((i): i is RawImage & { width: number } => i.width !== undefined);
  if (sized.length === 0) return images[0]?.url ?? null;

  const bigEnough = sized.filter((i) => i.width >= PREFERRED_ART_WIDTH);
  const pool = bigEnough.length > 0 ? bigEnough : sized;
  const pick = pool.reduce((best, i) => {
    const better = bigEnough.length > 0 ? i.width < best.width : i.width > best.width;
    return better ? i : best;
  });
  return pick.url;
}

function joinArtists(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  const names = raw
    .map((artist) => (isRecord(artist) ? cleanLabel(artist.name) : ""))
    .filter((name) => name !== "");
  return truncateText(names.join(", "));
}

/** Builds a track field by field; any failed rule invalidates the whole track. */
export function normaliseTrack(raw: unknown): NowPlayingTrack | null {
  if (!isRecord(raw) || raw.type !== "track" || raw.is_local === true) return null;

  const title = truncateText(cleanLabel(raw.name));
  const artist = joinArtists(raw.artists);
  if (title === "" || artist === "") return null;

  const album = isRecord(raw.album) ? raw.album : null;
  const albumArtUrl = validateAlbumArtUrl(pickAlbumArtUrl(album?.images));
  if (!albumArtUrl) return null;

  const externalUrls = isRecord(raw.external_urls) ? raw.external_urls : null;
  const trackUrl = validateTrackUrl(externalUrls?.spotify);
  if (!trackUrl) return null;

  return { title, artist, albumArtUrl, trackUrl };
}

// ---------------------------------------------------------------------------
// Outcomes and cache policy
// ---------------------------------------------------------------------------

type EdgeCache = { sMaxAge: number; staleWhileRevalidate?: number } | "remaining";

interface Outcome {
  body: NowPlayingResponse;
  /** How long this outcome is kept in the in-memory cache. */
  ttlSeconds: number;
  /** What the CDN/shared cache may do with it. */
  edge: EdgeCache;
}

interface CacheEntry {
  outcome: Outcome;
  expiresAt: number;
}

export interface NowPlayingResult {
  body: NowPlayingResponse;
  cacheControl: string;
}

const UNAVAILABLE: NowPlayingResponse = { status: "unavailable" };

const EDGE_PLAYING: EdgeCache = { sMaxAge: 15, staleWhileRevalidate: 15 };
const EDGE_LAST_PLAYED: EdgeCache = { sMaxAge: 30, staleWhileRevalidate: 60 };
const EDGE_TRANSIENT: EdgeCache = { sMaxAge: 10 };
const EDGE_STICKY: EdgeCache = { sMaxAge: 60 };

function trackOutcome(status: "playing" | "last-played", track: NowPlayingTrack): Outcome {
  if (status === "playing") {
    return { body: { status, track }, ttlSeconds: TTL_PLAYING, edge: EDGE_PLAYING };
  }
  return { body: { status, track }, ttlSeconds: TTL_LAST_PLAYED, edge: EDGE_LAST_PLAYED };
}

function nothingToShowOutcome(): Outcome {
  return { body: UNAVAILABLE, ttlSeconds: TTL_LAST_PLAYED, edge: EDGE_TRANSIENT };
}

function formatCacheControl(edge: EdgeCache, remainingSeconds: number): string {
  if (edge === "remaining") {
    return `public, max-age=0, s-maxage=${Math.max(1, Math.ceil(remainingSeconds))}`;
  }
  const base = `public, max-age=0, s-maxage=${edge.sMaxAge}`;
  if (edge.staleWhileRevalidate === undefined) return base;
  return `${base}, stale-while-revalidate=${edge.staleWhileRevalidate}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Seconds to pause after a 429; a missing, non-numeric or HTTP-date header uses the default. */
export function parseRetryAfter(header: string | null): number {
  const trimmed = header?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return RETRY_AFTER_DEFAULT_SECONDS;
  return clamp(Number(trimmed), RETRY_AFTER_MIN_SECONDS, RETRY_AFTER_MAX_SECONDS);
}

function isTokenClientError(error: SpotifyApiError): boolean {
  if (error.endpoint !== "token") return false;
  return (error.status >= 400 && error.status < 500) || error.reason === "malformed";
}

function outcomeFromError(error: unknown): Outcome {
  if (!(error instanceof SpotifyApiError)) {
    return { body: UNAVAILABLE, ttlSeconds: TTL_TRANSIENT, edge: EDGE_TRANSIENT };
  }
  if (error.status === 429) {
    const seconds = error.retryAfterSeconds ?? RETRY_AFTER_DEFAULT_SECONDS;
    return { body: UNAVAILABLE, ttlSeconds: seconds, edge: "remaining" };
  }
  if (error.reason === "invalid_grant" || error.status === 403) {
    return { body: UNAVAILABLE, ttlSeconds: TTL_STICKY, edge: EDGE_STICKY };
  }
  if (isTokenClientError(error) || error.status === 401) {
    return { body: UNAVAILABLE, ttlSeconds: TTL_BAD_REQUEST, edge: EDGE_TRANSIENT };
  }
  return { body: UNAVAILABLE, ttlSeconds: TTL_TRANSIENT, edge: EDGE_TRANSIENT };
}

// ---------------------------------------------------------------------------
// Transport: deadline, per-call timeout, JSON reading
// ---------------------------------------------------------------------------

interface Deadline {
  signal: AbortSignal;
  remainingMs(): number;
  dispose(): void;
}

// AbortController + setTimeout (rather than AbortSignal.timeout) keeps the
// budget on the same timers everything else uses.
function createDeadline(totalMs: number): Deadline {
  const controller = new AbortController();
  const startedAt = Date.now();
  const timer = setTimeout(() => controller.abort(), totalMs);
  return {
    signal: controller.signal,
    remainingMs: () => totalMs - (Date.now() - startedAt),
    dispose: () => clearTimeout(timer),
  };
}

interface ApiResult {
  status: number;
  retryAfter: string | null;
  /** Parsed JSON, or undefined when the body was empty or not JSON. */
  body: unknown;
}

async function readJson(res: Response): Promise<unknown> {
  if (res.status === 204) return undefined;
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Not JSON: callers decide whether that matters for this status.
    return undefined;
  }
}

function transportError(endpoint: string, signal: AbortSignal): SpotifyApiError {
  if (signal.aborted) {
    return new SpotifyApiError(0, endpoint, `Spotify request to ${endpoint} timed out`, {
      reason: "timeout",
    });
  }
  return new SpotifyApiError(0, endpoint, `Spotify request to ${endpoint} failed (network error)`, {
    reason: "network",
  });
}

async function requestJson(
  endpoint: string,
  url: string,
  init: RequestInit,
  deadline: Deadline,
): Promise<ApiResult> {
  const remaining = deadline.remainingMs();
  if (remaining <= 0) {
    throw new SpotifyApiError(0, endpoint, `Spotify request to ${endpoint} timed out`, {
      reason: "timeout",
    });
  }

  const perCall = new AbortController();
  const timer = setTimeout(() => perCall.abort(), Math.min(PER_CALL_TIMEOUT_MS, remaining));
  const signal = AbortSignal.any([deadline.signal, perCall.signal]);
  try {
    const res = await fetch(url, { ...init, signal, cache: "no-store" });
    return {
      status: res.status,
      retryAfter: res.headers.get("retry-after"),
      body: await readJson(res),
    };
  } catch {
    // Whatever fetch threw may echo request details, so it is replaced, not wrapped.
    throw transportError(endpoint, signal);
  } finally {
    clearTimeout(timer);
  }
}

function assertSuccess(endpoint: string, result: ApiResult): ApiResult {
  if (result.status >= 200 && result.status < 300) return result;
  if (result.status === 429) {
    throw new SpotifyApiError(429, endpoint, undefined, {
      retryAfterSeconds: parseRetryAfter(result.retryAfter),
    });
  }
  throw new SpotifyApiError(result.status, endpoint);
}

// ---------------------------------------------------------------------------
// Access token
// ---------------------------------------------------------------------------

interface CachedToken {
  value: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;
let tokenRefresh: Promise<string> | null = null;
// A refresh token Spotify rotated to; supersedes the env value on this instance.
let rotatedRefreshToken: string | undefined;

function tokenFailureReason(result: ApiResult): SpotifyFailure | undefined {
  if (result.status !== 400 && result.status !== 401) return undefined;
  if (!isRecord(result.body)) return undefined;
  // Only whitelisted values are kept; error_description is never read.
  if (result.body.error === "invalid_grant") return "invalid_grant";
  if (result.body.error === "invalid_client") return "invalid_client";
  return undefined;
}

function assertTokenSuccess(result: ApiResult): ApiResult {
  const reason = tokenFailureReason(result);
  if (reason) throw new SpotifyApiError(result.status, "token", undefined, { reason });
  return assertSuccess("token", result);
}

function malformedToken(): SpotifyApiError {
  return new SpotifyApiError(0, "token", "Spotify token response was malformed", {
    reason: "malformed",
  });
}

function readAccessToken(body: unknown): string {
  if (!isRecord(body)) throw malformedToken();
  const token = body.access_token;
  if (typeof token !== "string" || token === "" || !isPrintableAscii(token)) throw malformedToken();
  return token;
}

function rememberRotation(body: unknown, current: string): void {
  if (!isRecord(body)) return;
  const next = body.refresh_token;
  if (typeof next !== "string" || next === "" || next === current || !isPrintableAscii(next)) return;
  rotatedRefreshToken = next;
  console.warn("[spotify] refresh token rotated; update SPOTIFY_REFRESH_TOKEN");
}

function tokenLifetimeSeconds(body: unknown): number {
  const raw = isRecord(body) ? body.expires_in : undefined;
  const seconds = typeof raw === "number" && Number.isFinite(raw) ? raw : DEFAULT_TOKEN_LIFETIME_SECONDS;
  return clamp(seconds, TOKEN_MIN_LIFETIME_SECONDS, TOKEN_MAX_LIFETIME_SECONDS);
}

async function requestNewToken(creds: SpotifyCredentials, deadline: Deadline): Promise<string> {
  const refreshToken = rotatedRefreshToken ?? creds.refreshToken;
  const basic = btoa(`${creds.clientId}:${creds.clientSecret}`);
  const result = assertTokenSuccess(
    await requestJson(
      "token",
      TOKEN_URL,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }).toString(),
      },
      deadline,
    ),
  );

  const value = readAccessToken(result.body);
  rememberRotation(result.body, refreshToken);
  const lifetimeMs = (tokenLifetimeSeconds(result.body) - TOKEN_SKEW_SECONDS) * 1000;
  cachedToken = { value, expiresAt: Date.now() + lifetimeMs };
  return value;
}

function getAccessToken(creds: SpotifyCredentials, deadline: Deadline): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return Promise.resolve(cachedToken.value);
  if (tokenRefresh) return tokenRefresh;

  const refresh = requestNewToken(creds, deadline).finally(() => {
    if (tokenRefresh === refresh) tokenRefresh = null;
  });
  tokenRefresh = refresh;
  return refresh;
}

/** Drops the cached token only if it is the one that was rejected. */
function invalidateToken(rejected: string): void {
  if (cachedToken?.value === rejected) cachedToken = null;
}

// ---------------------------------------------------------------------------
// Player endpoints
// ---------------------------------------------------------------------------

async function authorisedGetOnce(
  endpoint: string,
  url: string,
  token: string,
  deadline: Deadline,
): Promise<ApiResult> {
  return requestJson(endpoint, url, { headers: { Authorization: `Bearer ${token}` } }, deadline);
}

/** GET with a bearer token; a 401 triggers exactly one refresh and one retry. */
async function authorisedGet(
  endpoint: string,
  url: string,
  creds: SpotifyCredentials,
  deadline: Deadline,
): Promise<ApiResult> {
  const token = await getAccessToken(creds, deadline);
  const first = await authorisedGetOnce(endpoint, url, token, deadline);
  if (first.status !== 401) return assertSuccess(endpoint, first);

  invalidateToken(token);
  const fresh = await getAccessToken(creds, deadline);
  return assertSuccess(endpoint, await authorisedGetOnce(endpoint, url, fresh, deadline));
}

function malformedBody(endpoint: string): SpotifyApiError {
  return new SpotifyApiError(0, endpoint, `Spotify response from ${endpoint} was malformed`, {
    reason: "malformed",
  });
}

/** Null means "nothing usable here, fall back to recently played". */
async function fetchCurrentlyPlaying(
  creds: SpotifyCredentials,
  deadline: Deadline,
): Promise<Outcome | null> {
  const result = await authorisedGet("currently-playing", CURRENTLY_PLAYING_URL, creds, deadline);
  if (result.status === 204) return null;
  if (!isRecord(result.body)) throw malformedBody("currently-playing");

  const body = result.body;
  if (body.currently_playing_type !== "track") return null;
  const track = normaliseTrack(body.item);
  if (!track) return null;
  return trackOutcome(body.is_playing === true ? "playing" : "last-played", track);
}

async function fetchRecentlyPlayed(creds: SpotifyCredentials, deadline: Deadline): Promise<Outcome> {
  const result = await authorisedGet("recently-played", RECENTLY_PLAYED_URL, creds, deadline);
  if (result.status === 204) return nothingToShowOutcome();
  if (!isRecord(result.body)) throw malformedBody("recently-played");

  const items = result.body.items;
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  const track = isRecord(first) ? normaliseTrack(first.track) : null;
  if (!track) return nothingToShowOutcome();
  return trackOutcome("last-played", track);
}

async function fetchOutcome(creds: SpotifyCredentials, deadline: Deadline): Promise<Outcome> {
  const current = await fetchCurrentlyPlaying(creds, deadline);
  if (current) return current;
  return fetchRecentlyPlayed(creds, deadline);
}

// ---------------------------------------------------------------------------
// Health logging: one line per state change, never per poll
// ---------------------------------------------------------------------------

let failureKey: string | null = null;
let loggedNotConfigured = false;

function failureKeyOf(error: unknown): string {
  if (!(error instanceof SpotifyApiError)) return "unexpected";
  return `${error.endpoint}:${error.status}:${error.reason ?? ""}`;
}

function recordFailure(error: unknown): void {
  const key = failureKeyOf(error);
  if (key === failureKey) return;
  failureKey = key;
  console.warn("[spotify] now-playing failed:", describeError(error));
}

function recordSuccess(): void {
  if (failureKey === null) return;
  failureKey = null;
  console.info("[spotify] now-playing recovered");
}

function logNotConfiguredOnce(): void {
  if (loggedNotConfigured) return;
  loggedNotConfigured = true;
  console.info("[spotify] credentials not configured; now-playing is unavailable");
}

// ---------------------------------------------------------------------------
// Public entry point: result cache + in-flight de-duplication
// ---------------------------------------------------------------------------

let cache: CacheEntry | null = null;
let inFlight: Promise<CacheEntry> | null = null;

function store(outcome: Outcome): CacheEntry {
  const entry: CacheEntry = { outcome, expiresAt: Date.now() + outcome.ttlSeconds * 1000 };
  cache = entry;
  return entry;
}

/** Never rejects: every failure becomes an `unavailable` outcome with its own TTL. */
async function refreshOutcome(creds: SpotifyCredentials): Promise<CacheEntry> {
  const deadline = createDeadline(TOTAL_BUDGET_MS);
  try {
    const outcome = await fetchOutcome(creds, deadline);
    recordSuccess();
    return store(outcome);
  } catch (error) {
    recordFailure(error);
    return store(outcomeFromError(error));
  } finally {
    deadline.dispose();
  }
}

function toResult(entry: CacheEntry): NowPlayingResult {
  const remainingSeconds = (entry.expiresAt - Date.now()) / 1000;
  return {
    body: entry.outcome.body,
    cacheControl: formatCacheControl(entry.outcome.edge, remainingSeconds),
  };
}

function notConfiguredResult(): NowPlayingResult {
  logNotConfiguredOnce();
  return { body: UNAVAILABLE, cacheControl: formatCacheControl(EDGE_STICKY, 60) };
}

export async function getNowPlaying(): Promise<NowPlayingResult> {
  const creds = getSpotifyCredentials();
  if (!creds) return notConfiguredResult();

  if (cache && cache.expiresAt > Date.now()) return toResult(cache);

  if (!inFlight) {
    const pending = refreshOutcome(creds).finally(() => {
      if (inFlight === pending) inFlight = null;
    });
    inFlight = pending;
  }
  return toResult(await inFlight);
}
