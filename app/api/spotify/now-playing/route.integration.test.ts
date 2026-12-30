import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Unlike route.test.ts this runs the real lib/spotify.ts behind the handler, with only
// fetch mocked, so the headers asserted here are the ones a client would actually receive.

const CLIENT_SECRET = "fake-client-secret-BBB222";
const REFRESH_TOKEN = "fake-refresh-token-CCC333";
const ACCESS_TOKEN = "fake-access-token-DDD444";
const TRACK_URL = "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC";
const ART = "https://i.scdn.co/image/ab67616d00001e02bbbb";

const RAW_TRACK = {
  type: "track",
  name: "Song",
  is_local: false,
  artists: [{ name: "A" }],
  album: { images: [{ url: ART, width: 300 }] },
  external_urls: { spotify: TRACK_URL },
};
const TRACK = { title: "Song", artist: "A", albumArtUrl: ART, trackUrl: TRACK_URL };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

interface Upstream {
  token?: () => Response;
  current?: () => Response;
  recent?: () => Response;
}

function mockUpstream(u: Upstream = {}) {
  const fn = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("/api/token")) return (u.token ?? (() => json({ access_token: ACCESS_TOKEN, expires_in: 3600 })))();
    if (url.includes("currently-playing")) {
      return (u.current ?? (() => json({ is_playing: true, currently_playing_type: "track", item: RAW_TRACK })))();
    }
    return (u.recent ?? (() => json({ items: [{ track: RAW_TRACK }] })))();
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

type Route = typeof import("@/app/api/spotify/now-playing/route");
let route: Route;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
  vi.stubEnv("SPOTIFY_CLIENT_ID", "fake-client-id-AAA111");
  vi.stubEnv("SPOTIFY_CLIENT_SECRET", CLIENT_SECRET);
  vi.stubEnv("SPOTIFY_REFRESH_TOKEN", REFRESH_TOKEN);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.resetModules();
  route = await import("@/app/api/spotify/now-playing/route");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const cases: Array<[string, Upstream | "unconfigured", unknown, string]> = [
  ["playing", {}, { status: "playing", track: TRACK }, "public, max-age=0, s-maxage=15, stale-while-revalidate=15"],
  [
    "paused (last-played)",
    { current: () => json({ is_playing: false, currently_playing_type: "track", item: RAW_TRACK }) },
    { status: "last-played", track: TRACK },
    "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
  ],
  [
    "recently-played fallback",
    { current: () => new Response(null, { status: 204 }) },
    { status: "last-played", track: TRACK },
    "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
  ],
  [
    "nothing at all",
    { current: () => new Response(null, { status: 204 }), recent: () => json({ items: [] }) },
    { status: "unavailable" },
    "public, max-age=0, s-maxage=10",
  ],
  ["upstream 5xx", { current: () => new Response("boom", { status: 500 }) }, { status: "unavailable" }, "public, max-age=0, s-maxage=10"],
  ["403 (sticky)", { current: () => new Response("", { status: 403 }) }, { status: "unavailable" }, "public, max-age=0, s-maxage=60"],
  [
    "invalid_grant (sticky)",
    { token: () => json({ error: "invalid_grant", error_description: ACCESS_TOKEN }, 400) },
    { status: "unavailable" },
    "public, max-age=0, s-maxage=60",
  ],
  [
    "429 with Retry-After 20",
    { current: () => new Response("", { status: 429, headers: { "Retry-After": "20" } }) },
    { status: "unavailable" },
    "public, max-age=0, s-maxage=20",
  ],
  ["not configured", "unconfigured", { status: "unavailable" }, "public, max-age=0, s-maxage=60"],
];

describe("GET /api/spotify/now-playing end to end (fetch mocked)", () => {
  it.each(cases)("%s: 200, body, Cache-Control and security headers", async (_label, upstream, body, cacheControl) => {
    if (upstream === "unconfigured") vi.stubEnv("SPOTIFY_REFRESH_TOKEN", undefined);
    const fetchMock = mockUpstream(upstream === "unconfigured" ? {} : upstream);

    const res = await route.GET();
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toStrictEqual(body);
    expect(res.headers.get("Cache-Control")).toBe(cacheControl);
    expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect([...res.headers.keys()].filter((h) => h.startsWith("access-control-"))).toStrictEqual([]);
    for (const secret of [CLIENT_SECRET, REFRESH_TOKEN, ACCESS_TOKEN]) expect(text).not.toContain(secret);
    if (upstream === "unconfigured") expect(fetchMock).not.toHaveBeenCalled();
  });

  it("serves a second request inside the TTL from memory", async () => {
    const fetchMock = mockUpstream();
    await route.GET();
    const calls = fetchMock.mock.calls.length;
    const res = await route.GET();
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(res.headers.get("Cache-Control")).toMatch(/^public, max-age=0, s-maxage=15, stale-while-revalidate=15$/);
  });

  it("shrinks s-maxage of a 429 as the pause runs down", async () => {
    mockUpstream({ current: () => new Response("", { status: 429, headers: { "Retry-After": "40" } }) });
    await route.GET();
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await route.GET()).headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=25");
  });
});
