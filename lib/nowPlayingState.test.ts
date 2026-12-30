import { describe, expect, it, vi } from "vitest";
import {
  INITIAL_NOW_PLAYING,
  MAX_FAILED_POLLS,
  dropStale,
  nextFailureCount,
  MAX_TEXT_LENGTH,
  NOW_PLAYING_ENDPOINT,
  POLL_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  isLive,
  nextNowPlaying,
  parseNowPlaying,
  requestNowPlaying,
  spotifyAccessibleName,
  toSpotifyTrack,
} from "@/lib/nowPlayingState";
import type { PollOutcome } from "@/lib/nowPlayingState";
import { PHONE_SPOTIFY_PLACEHOLDER } from "@/lib/phoneData";
import type { NowPlayingResponse } from "@/types/spotify";

const ART = "https://i.scdn.co/image/ab67616d00001e02bbbb";
const TRACK_URL = "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC";

function track(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: "Song", artist: "Artist One, Artist Two", albumArtUrl: ART, trackUrl: TRACK_URL, ...overrides };
}

function body(status: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { status, track: track(overrides) };
}

function playing(title = "Song"): NowPlayingResponse {
  return { status: "playing", track: { title, artist: "A", albumArtUrl: ART, trackUrl: TRACK_URL } };
}

const ok = (response: NowPlayingResponse): PollOutcome => ({ ok: true, response });
const bad: PollOutcome = { ok: false, reason: "x" };

describe("constants", () => {
  it("polls every 30 seconds and gives a request 10 seconds", () => {
    expect(POLL_INTERVAL_MS).toBe(30_000);
    expect(REQUEST_TIMEOUT_MS).toBe(10_000);
    expect(NOW_PLAYING_ENDPOINT).toBe("/api/spotify/now-playing");
  });
});

describe("parseNowPlaying: valid", () => {
  it.each(["playing", "last-played"] as const)("accepts %s", (status) => {
    expect(parseNowPlaying(body(status))).toEqual({
      ok: true,
      response: { status, track: track() },
    });
  });

  it("accepts unavailable without a track", () => {
    expect(parseNowPlaying({ status: "unavailable" })).toEqual({ ok: true, response: { status: "unavailable" } });
  });

  it("accepts text of exactly the maximum length", () => {
    const long = "a".repeat(MAX_TEXT_LENGTH);
    expect(parseNowPlaying(body("playing", { title: long, artist: long })).ok).toBe(true);
  });

  it("drops unknown fields instead of passing them through", () => {
    const result = parseNowPlaying({ status: "playing", extra: 1, track: track({ evil: "<script>" }) });
    expect(result).toEqual({ ok: true, response: { status: "playing", track: track() } });
  });
});

describe("parseNowPlaying: server/browser agreement on text length", () => {
  // The server limits text to 200 code points, so the browser must count the same way.
  it("accepts a title of 150 emoji, which is within the 200 code point server limit", () => {
    const title = "\u{1F3B5}".repeat(150);
    expect(parseNowPlaying(body("playing", { title })).ok).toBe(true);
  });
});

describe("parseNowPlaying: malformed", () => {
  const malformed: [string, unknown][] = [
    ["null", null],
    ["a string", "playing"],
    ["a number", 1],
    ["an array", []],
    ["an empty object", {}],
    ["an unknown status", { status: "paused" }],
    ["a non-string status", { status: 1 }],
    ["playing without a track", { status: "playing" }],
    ["a null track", { status: "playing", track: null }],
    ["an array track", { status: "last-played", track: [] }],
    ["a string track", { status: "playing", track: "x" }],
    ["unavailable with a track", { status: "unavailable", track: track() }],
    ["unavailable with a null track", { status: "unavailable", track: null }],
  ];
  it.each(malformed)("rejects %s", (_name, value) => {
    expect(parseNowPlaying(value).ok).toBe(false);
  });

  it.each(["title", "artist", "albumArtUrl", "trackUrl"])("rejects a track missing %s", (field) => {
    const t = track();
    delete t[field];
    expect(parseNowPlaying({ status: "playing", track: t }).ok).toBe(false);
  });

  it.each(["title", "artist", "albumArtUrl", "trackUrl"])("rejects a non-string %s", (field) => {
    for (const value of [1, null, {}, ["x"], true]) {
      expect(parseNowPlaying(body("playing", { [field]: value })).ok).toBe(false);
    }
  });

  it.each(["title", "artist"])("rejects empty, blank and over-long %s", (field) => {
    expect(parseNowPlaying(body("playing", { [field]: "" })).ok).toBe(false);
    expect(parseNowPlaying(body("playing", { [field]: "   " })).ok).toBe(false);
    expect(parseNowPlaying(body("playing", { [field]: "a".repeat(MAX_TEXT_LENGTH + 1) })).ok).toBe(false);
  });

  it("reports a reason", () => {
    expect(parseNowPlaying({ status: "nope" })).toEqual({ ok: false, reason: "unknown status" });
  });
});

describe("parseNowPlaying: URLs", () => {
  const hostileTrackUrls = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//open.spotify.com/track/abc",
    "/track/abc",
    "open.spotify.com/track/abc",
    "http://open.spotify.com/track/abc",
    "https://evil.com/track/abc",
    "https://open.spotify.com.evil.com/track/abc",
    "https://evil.com/open.spotify.com/track/abc",
    "https://open.spotify.com@evil.com/track/abc",
    "https://user:pw@open.spotify.com/track/abc",
    "https://evil.com#@open.spotify.com/track/abc",
    "https://open.spotify.com:8443/track/abc",
    "https://open.spotify.com/track/abc?x=1",
    "https://open.spotify.com/track/abc#frag",
    "https://open.spotify.com/album/abc",
    "https://open.spotify.com/track/",
    "https://open.spotify.com/track/abc/../../x",
    "https://open.spotify.com/track/abc def",
    " https://open.spotify.com/track/abc",
    "https://open.spotify.com/track/abc\n",
    "https://open.spotify.com/track/abc\u0000",
    "https://open.spotify.com/track/é",
    "https://open.spotify.com\\@evil.com/track/abc",
    "https://spotify.com/track/abc",
    "",
  ];
  it.each(hostileTrackUrls)("rejects trackUrl %j", (url) => {
    expect(parseNowPlaying(body("playing", { trackUrl: url })).ok).toBe(false);
  });

  const hostileArtUrls = [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "http://i.scdn.co/image/abc",
    "https://evil.com/image/abc",
    "https://i.scdn.co.evil.com/image/abc",
    "https://i.scdn.co@evil.com/image/abc",
    "https://user:pw@i.scdn.co/image/abc",
    "https://i.scdn.co:444/image/abc",
    "https://i.scdn.co/other/abc",
    "https://i.scdn.co/image/",
    "https://i.scdn.co/image/abc?x=1",
    "https://i.scdn.co/image/abc#x",
    "https://i.scdn.co/image/a b",
    "https://i.scdn.co/image/abc\"onerror=\"x",
    "https://open.spotify.com/image/abc",
    "https://scdn.co/image/abc",
    "",
  ];
  it.each(hostileArtUrls)("rejects albumArtUrl %j", (url) => {
    expect(parseNowPlaying(body("last-played", { albumArtUrl: url })).ok).toBe(false);
  });

  it("does not accept the art host for the track link or the reverse", () => {
    expect(parseNowPlaying(body("playing", { trackUrl: ART })).ok).toBe(false);
    expect(parseNowPlaying(body("playing", { albumArtUrl: TRACK_URL })).ok).toBe(false);
  });
});

describe("nextNowPlaying", () => {
  it("starts unavailable", () => {
    expect(INITIAL_NOW_PLAYING).toEqual({ status: "unavailable" });
  });

  it("replaces the value on a valid response", () => {
    expect(nextNowPlaying(INITIAL_NOW_PLAYING, ok(playing("A")))).toEqual(playing("A"));
  });

  it("keeps the last good value when a poll fails", () => {
    const current = playing("A");
    expect(nextNowPlaying(current, bad)).toBe(current);
  });

  it("keeps the last good value when the data is malformed", () => {
    const current = playing("A");
    expect(nextNowPlaying(current, parseNowPlaying({ status: "playing", track: { title: "x" } }))).toBe(current);
  });

  it("moves to unavailable only when the server says so", () => {
    const current = playing("A");
    expect(nextNowPlaying(current, ok({ status: "unavailable" }))).toEqual({ status: "unavailable" });
  });

  it("returns the same object for an unchanged response, to skip a render", () => {
    const current = playing("A");
    expect(nextNowPlaying(current, ok(playing("A")))).toBe(current);
    const idle: NowPlayingResponse = { status: "unavailable" };
    expect(nextNowPlaying(idle, ok({ status: "unavailable" }))).toBe(idle);
  });

  it("treats a change of status alone as a change", () => {
    const current = playing("A");
    const next: NowPlayingResponse = {
      status: "last-played",
      track: { title: "A", artist: "A", albumArtUrl: ART, trackUrl: TRACK_URL },
    };
    expect(nextNowPlaying(current, ok(next))).toBe(next);
  });

  it("runs through success, failure, malformed and unavailable in order", () => {
    const steps: [PollOutcome, NowPlayingResponse][] = [
      [bad, { status: "unavailable" }],
      [ok(playing("A")), playing("A")],
      [bad, playing("A")],
      [parseNowPlaying("garbage"), playing("A")],
      [ok(playing("B")), playing("B")],
      [bad, playing("B")],
      [ok({ status: "unavailable" }), { status: "unavailable" }],
      [bad, { status: "unavailable" }],
      [ok(playing("C")), playing("C")],
    ];
    let state = INITIAL_NOW_PLAYING;
    for (const [outcome, expected] of steps) {
      state = nextNowPlaying(state, outcome);
      expect(state).toEqual(expected);
    }
  });
});

describe("requestNowPlaying", () => {
  const signal = new AbortController().signal;
  const reply = (init: Response | Error) =>
    vi.fn(async () => {
      if (init instanceof Error) throw init;
      return init;
    }) as unknown as typeof fetch;

  it("returns a validated response", async () => {
    const res = new Response(JSON.stringify(body("playing")), { status: 200 });
    const outcome = await requestNowPlaying(signal, reply(res));
    expect(outcome.ok).toBe(true);
  });

  it("calls the same-origin endpoint without caching", async () => {
    const fetchImpl = reply(new Response(JSON.stringify({ status: "unavailable" })));
    await requestNowPlaying(signal, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(NOW_PLAYING_ENDPOINT, expect.objectContaining({ signal, cache: "no-store" }));
  });

  it("fails on an HTTP error without throwing", async () => {
    expect(await requestNowPlaying(signal, reply(new Response("oops", { status: 500 })))).toEqual({
      ok: false,
      reason: "HTTP 500",
    });
  });

  it("fails on a body that is not JSON", async () => {
    const outcome = await requestNowPlaying(signal, reply(new Response("<html>", { status: 200 })));
    expect(outcome.ok).toBe(false);
  });

  it("fails on malformed JSON data", async () => {
    const outcome = await requestNowPlaying(signal, reply(new Response(JSON.stringify({ status: "playing" }))));
    expect(outcome.ok).toBe(false);
  });

  it("fails on a network error and on an abort", async () => {
    expect((await requestNowPlaying(signal, reply(new TypeError("Failed to fetch")))).ok).toBe(false);
    const abort = new DOMException("aborted", "AbortError");
    expect(await requestNowPlaying(signal, reply(abort as unknown as Error))).toEqual({
      ok: false,
      reason: "AbortError: aborted",
    });
  });
});

describe("toSpotifyTrack and isLive", () => {
  it("uses the placeholder for unavailable", () => {
    expect(toSpotifyTrack({ status: "unavailable" }, PHONE_SPOTIFY_PLACEHOLDER)).toBe(PHONE_SPOTIFY_PLACEHOLDER);
    expect(isLive(PHONE_SPOTIFY_PLACEHOLDER)).toBe(false);
  });

  it("maps a live response with art and link", () => {
    const view = toSpotifyTrack(playing("A"), PHONE_SPOTIFY_PLACEHOLDER);
    expect(view).toEqual({ title: "A", artists: ["A"], artUrl: ART, url: TRACK_URL, status: "playing" });
    expect(isLive(view)).toBe(true);
  });
});

describe("spotifyAccessibleName", () => {
  it("names the playing state", () => {
    const view = { title: "Song", artists: ["A", "B"], url: TRACK_URL, artUrl: ART, status: "playing" as const };
    expect(spotifyAccessibleName(view)).toBe("Now playing: Song by A, B, opens in Spotify");
  });

  it("names the last-played state", () => {
    const view = { title: "Song", artists: ["A"], url: TRACK_URL, artUrl: ART, status: "last-played" as const };
    expect(spotifyAccessibleName(view)).toBe("Last played: Song by A, opens in Spotify");
  });

  it("names the unavailable state without claiming anything is playing", () => {
    expect(spotifyAccessibleName(PHONE_SPOTIFY_PLACEHOLDER)).toBe("Spotify, currently unavailable");
  });

  it("keeps the full strings, not a truncated form", () => {
    const long = "x".repeat(MAX_TEXT_LENGTH);
    const view = toSpotifyTrack(
      { status: "playing", track: { title: long, artist: long, albumArtUrl: ART, trackUrl: TRACK_URL } },
      PHONE_SPOTIFY_PLACEHOLDER,
    );
    expect(spotifyAccessibleName(view)).toContain(long + " by " + long);
  });
});

describe("giving up on a stale track", () => {
  const live: NowPlayingResponse = {
    status: "playing",
    track: {
      title: "A",
      artist: "B",
      albumArtUrl: "https://i.scdn.co/image/abc",
      trackUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
    },
  };
  const failure: PollOutcome = { ok: false, reason: "HTTP 500" };
  const success: PollOutcome = { ok: true, response: live };

  it("counts failed polls in a row and resets on any good poll", () => {
    expect(nextFailureCount(0, failure)).toBe(1);
    expect(nextFailureCount(2, failure)).toBe(3);
    expect(nextFailureCount(2, success)).toBe(0);
  });

  it("keeps the track while failures are below the limit", () => {
    expect(dropStale(live, 0)).toBe(live);
    expect(dropStale(live, MAX_FAILED_POLLS - 1)).toBe(live);
  });

  it("drops to unavailable once the limit is reached", () => {
    expect(dropStale(live, MAX_FAILED_POLLS)).toEqual({ status: "unavailable" });
    expect(dropStale(live, MAX_FAILED_POLLS + 5)).toEqual({ status: "unavailable" });
  });

  it("leaves an already unavailable state untouched", () => {
    const idle: NowPlayingResponse = { status: "unavailable" };
    expect(dropStale(idle, MAX_FAILED_POLLS)).toBe(idle);
  });

  it("shows a track again as soon as a poll succeeds after giving up", () => {
    let state: NowPlayingResponse = live;
    let failures = 0;
    for (const outcome of [failure, failure, failure, success]) {
      failures = nextFailureCount(failures, outcome);
      state = dropStale(nextNowPlaying(state, outcome), failures);
    }
    expect(state).toEqual(live);
    expect(failures).toBe(0);
  });
});
