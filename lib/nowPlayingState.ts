import type { SpotifyTrack } from "@/types/phone";
import type { NowPlayingResponse, NowPlayingTrack } from "@/types/spotify";

/** Same-origin endpoint behind the Spotify widget. */
export const NOW_PLAYING_ENDPOINT = "/api/spotify/now-playing";

/** Time between polls while the tab is visible. */
export const POLL_INTERVAL_MS = 30_000;
/** A request that takes longer than this is abandoned and counted as a failed poll. */
export const REQUEST_TIMEOUT_MS = 10_000;

/** Server contract: title and artist are at most this long. */
export const MAX_TEXT_LENGTH = 200;

const ART_HOST = "i.scdn.co";
const TRACK_HOST = "open.spotify.com";
const ART_PATH = /^\/image\/[A-Za-z0-9_-]+$/;
const TRACK_PATH = /^\/track\/[A-Za-z0-9]+$/;
/** Visible ASCII only: no whitespace, control characters or non-ASCII in a URL we put in href or src. */
const PLAIN_URL = /^[\x21-\x7e]+$/;


/** Result of one poll: a validated response, or the reason nothing usable came back. */
export type PollOutcome = { ok: true; response: NowPlayingResponse } | { ok: false; reason: string };

function failed(reason: string): PollOutcome {
  return { ok: false, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Length in characters as a reader counts them: an emoji is one, not two. */
function codePointLength(value: string): number {
  return Array.from(value).length;
}

function isText(value: unknown): value is string {
  return (
    typeof value === "string" && value.trim() !== "" && codePointLength(value) <= MAX_TEXT_LENGTH
  );
}

/** True only for `https://<host><path>` with the exact host, no credentials, port, query or hash. */
function isAllowedUrl(value: unknown, host: string, path: RegExp): value is string {
  if (typeof value !== "string" || !PLAIN_URL.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false; // not a URL at all; the caller reports it as malformed
  }
  if (url.protocol !== "https:" || url.hostname !== host) return false;
  if (url.username !== "" || url.password !== "" || url.port !== "") return false;
  if (url.search !== "" || url.hash !== "") return false;
  return path.test(url.pathname) && value === `https://${host}${url.pathname}`;
}

function parseTrack(value: unknown): NowPlayingTrack | string {
  if (!isRecord(value)) return "track is not an object";
  const { title, artist, albumArtUrl, trackUrl } = value;
  if (!isText(title)) return "track.title is missing, empty or too long";
  if (!isText(artist)) return "track.artist is missing, empty or too long";
  if (!isAllowedUrl(albumArtUrl, ART_HOST, ART_PATH)) return "track.albumArtUrl is not an allowed URL";
  if (!isAllowedUrl(trackUrl, TRACK_HOST, TRACK_PATH)) return "track.trackUrl is not an allowed URL";
  return { title, artist, albumArtUrl, trackUrl };
}

/**
 * Validate an unknown JSON value as a `NowPlayingResponse`. Never throws. The
 * result is rebuilt field by field, so nothing unvalidated reaches the page.
 */
export function parseNowPlaying(value: unknown): PollOutcome {
  if (!isRecord(value)) return failed("body is not an object");
  const { status } = value;
  if (status === "unavailable") {
    if ("track" in value) return failed("unavailable response must not carry a track");
    return { ok: true, response: { status: "unavailable" } };
  }
  if (status !== "playing" && status !== "last-played") return failed("unknown status");
  const track = parseTrack(value.track);
  if (typeof track === "string") return failed(track);
  return { ok: true, response: { status, track } };
}

function sameResponse(a: NowPlayingResponse, b: NowPlayingResponse): boolean {
  if (a.status === "unavailable" || b.status === "unavailable") return a.status === b.status;
  return (
    a.status === b.status &&
    a.track.title === b.track.title &&
    a.track.artist === b.track.artist &&
    a.track.albumArtUrl === b.track.albumArtUrl &&
    a.track.trackUrl === b.track.trackUrl
  );
}

export const INITIAL_NOW_PLAYING: NowPlayingResponse = { status: "unavailable" };

/**
 * Next widget state after a poll. A failed or malformed poll keeps the last good
 * value; only a valid response (including the server's own "unavailable")
 * replaces it. An unchanged value returns the same object so React skips the render.
 */
export function nextNowPlaying(current: NowPlayingResponse, outcome: PollOutcome): NowPlayingResponse {
  if (!outcome.ok) return current;
  return sameResponse(current, outcome.response) ? current : outcome.response;
}

/** Failed polls in a row after which a shown track is no longer trusted (about 90 seconds). */
export const MAX_FAILED_POLLS = 3;

/** Running count of failed polls in a row; any good poll resets it. */
export function nextFailureCount(count: number, outcome: PollOutcome): number {
  return outcome.ok ? 0 : count + 1;
}

/**
 * Stops the widget claiming a song is playing when it can no longer check:
 * after too many failed polls in a row the state drops to "unavailable".
 */
export function dropStale(current: NowPlayingResponse, failures: number): NowPlayingResponse {
  if (failures < MAX_FAILED_POLLS) return current;
  return current.status === "unavailable" ? current : INITIAL_NOW_PLAYING;
}

/** Fetch and validate once. Never throws: every failure comes back as `{ ok: false }`. */
export async function requestNowPlaying(
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<PollOutcome> {
  try {
    const res = await fetchImpl(NOW_PLAYING_ENDPOINT, {
      signal,
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return failed(`HTTP ${res.status}`);
    return parseNowPlaying(await res.json());
  } catch (error) {
    return failed(error instanceof Error ? `${error.name}: ${error.message}` : "request failed");
  }
}

/** The widget's view of a response; `fallback` supplies the unavailable text. */
export function toSpotifyTrack(response: NowPlayingResponse, fallback: SpotifyTrack): SpotifyTrack {
  if (response.status === "unavailable") return fallback;
  const { title, artist, albumArtUrl, trackUrl } = response.track;
  return { title, artists: [artist], artUrl: albumArtUrl, url: trackUrl, status: response.status };
}

export function joinArtists(artists: readonly string[]): string {
  return artists.join(", ");
}

/** Accessible name of the widget; the full strings, since the visible text is truncated. */
export function spotifyAccessibleName(track: SpotifyTrack): string {
  if (track.status === "unavailable") return "Spotify, currently unavailable";
  const lead = track.status === "playing" ? "Now playing" : "Last played";
  return `${lead}: ${track.title} by ${joinArtists(track.artists)}, opens in Spotify`;
}

/** True when the widget should be a link: a live status with a usable URL. */
export function isLive(track: SpotifyTrack): track is SpotifyTrack & { url: string } {
  return track.status !== "unavailable" && typeof track.url === "string";
}
