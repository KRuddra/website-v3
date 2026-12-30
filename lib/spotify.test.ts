import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NowPlayingResponse } from "@/types/spotify";

const CLIENT_ID = "fake-client-id-AAA111";
const CLIENT_SECRET = "fake-client-secret-BBB222";
const REFRESH_TOKEN = "fake-refresh-token-CCC333";
const ACCESS_TOKEN = "fake-access-token-DDD444";
const ROTATED_TOKEN = "fake-rotated-token-EEE555";
const SECOND_ACCESS_TOKEN = "fake-access-token-second";
const BASIC_B64 = btoa(`${CLIENT_ID}:${CLIENT_SECRET}`);
const LEAK_MARKERS = ["UPSTREAM-BODY-LEAK", "SECRET-ERROR-DESCRIPTION"];
// The base64 form matters: a header echoed into an error or log would not contain the raw secret.
const SECRETS = [
  CLIENT_ID,
  CLIENT_SECRET,
  REFRESH_TOKEN,
  ACCESS_TOKEN,
  ROTATED_TOKEN,
  SECOND_ACCESS_TOKEN,
  BASIC_B64,
  ...LEAK_MARKERS,
];

const TRACK_ID = "4uLU6hMCjMI75M1A2tKUQC";
const ART_640 = "https://i.scdn.co/image/ab67616d0000b273aaaa";
const ART_300 = "https://i.scdn.co/image/ab67616d00001e02bbbb";
const ART_64 = "https://i.scdn.co/image/ab67616d00004851cccc";

type Responder = (init: RequestInit) => Response | Promise<Response>;
type Responders = Responder | Responder[];

interface Routes {
  token?: Responders;
  current?: Responders;
  recent?: Responders;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

const noContent = (): Response => new Response(null, { status: 204 });
const tokenOk = (extra: Record<string, unknown> = {}): Response =>
  json({ access_token: ACCESS_TOKEN, token_type: "Bearer", expires_in: 3600, ...extra });

function rawTrack(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "track",
    name: "Song",
    is_local: false,
    artists: [{ name: "A" }, { name: "B" }],
    album: {
      images: [
        { url: ART_640, width: 640, height: 640 },
        { url: ART_300, width: 300, height: 300 },
        { url: ART_64, width: 64, height: 64 },
      ],
    },
    external_urls: { spotify: `https://open.spotify.com/track/${TRACK_ID}` },
    ...overrides,
  };
}

const currentBody = (item: unknown, isPlaying = true, type = "track"): unknown => ({
  is_playing: isPlaying,
  currently_playing_type: type,
  item,
});
const playing = (): Response => json(currentBody(rawTrack()));
const recentBody = (track: unknown): unknown => ({ items: [{ track, played_at: "2026-01-01T00:00:00Z" }] });
const recentOk = (): Response => json(recentBody(rawTrack({ name: "Old Song" })));

const EXPECTED_TRACK = {
  title: "Song",
  artist: "A, B",
  albumArtUrl: ART_300,
  trackUrl: `https://open.spotify.com/track/${TRACK_ID}`,
};

/** A responder that never answers but rejects when the request is aborted. */
const hang: Responder = (init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });

/** Answers after `ms` of (fake) time, or rejects if aborted first. */
function after(ms: number, make: () => Response): Responder {
  return (init) =>
    new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(make()), ms);
      init.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
}

function endpointOf(url: string): "token" | "current" | "recent" {
  if (url.includes("/api/token")) return "token";
  if (url.includes("currently-playing")) return "current";
  if (url.includes("recently-played")) return "recent";
  throw new Error(`Unexpected fetch: ${url}`);
}

function mockFetch(routes: Routes = {}) {
  const defaults: Required<Routes> = { token: () => tokenOk(), current: playing, recent: recentOk };
  const used: Record<string, number> = {};
  const fn = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const endpoint = endpointOf(String(input));
    const configured = routes[endpoint] ?? defaults[endpoint];
    const list = Array.isArray(configured) ? configured : [configured];
    const index = Math.min(used[endpoint] ?? 0, list.length - 1);
    used[endpoint] = (used[endpoint] ?? 0) + 1;
    const responder = list[index];
    if (!responder) throw new Error("no responder");
    return responder(init);
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const sequence = (fetchMock: ReturnType<typeof mockFetch>): string[] =>
  fetchMock.mock.calls.map(([url]) => endpointOf(String(url)));

type Spotify = typeof import("@/lib/spotify");
type Result = Awaited<ReturnType<Spotify["getNowPlaying"]>>;

let spotify: Spotify;
let results: Result[];
let warn: ReturnType<typeof vi.spyOn>;
let info: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;
let log: ReturnType<typeof vi.spyOn>;
let debug: ReturnType<typeof vi.spyOn>;

async function get(): Promise<Result> {
  const result = await spotify.getNowPlaying();
  results.push(result);
  return result;
}

const cc = (result: Result): string => result.cacheControl;
const sMaxAge = (result: Result): number => Number(/s-maxage=(\d+)/.exec(result.cacheControl)?.[1]);

function setEnv(): void {
  vi.stubEnv("SPOTIFY_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("SPOTIFY_CLIENT_SECRET", CLIENT_SECRET);
  vi.stubEnv("SPOTIFY_REFRESH_TOKEN", REFRESH_TOKEN);
}

/** Everything an argument could reveal: Error name, message, stack and cause, not just String(arg). */
function renderArg(arg: unknown): string {
  if (arg instanceof Error) {
    return [arg.name, arg.message, arg.stack ?? "", arg.cause === undefined ? "" : renderArg(arg.cause)].join("\n");
  }
  if (typeof arg === "string") return arg;
  try {
    return JSON.stringify(arg) ?? String(arg);
  } catch {
    return String(arg);
  }
}

function loggedText(): string {
  const spies = [warn, info, error, log, debug];
  return spies.map((spy) => spy.mock.calls.map((args: unknown[]) => args.map(renderArg).join(" ")).join("\n")).join("\n");
}

function expectNoSecrets(...values: unknown[]): void {
  const haystack = `${values.map(renderArg).join("\n")}\n${loggedText()}`;
  for (const secret of SECRETS) expect(haystack).not.toContain(secret);
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
  setEnv();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  info = vi.spyOn(console, "info").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  debug = vi.spyOn(console, "debug").mockImplementation(() => {});
  results = [];
  vi.resetModules();
  spotify = await import("@/lib/spotify");
});

afterEach(() => {
  // Privacy invariant for every test: no secret in a response or a log line.
  expectNoSecrets(JSON.stringify(results));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("when not configured", () => {
  it.each([
    ["unset", undefined],
    ["blank", "   "],
    ["containing a newline", "abc\ndef"],
    ["containing non-ASCII", "abcédef"],
    ["containing a zero-width space", "abc​def"],
  ])("makes no request when a credential is %s", async (_label, value) => {
    vi.stubEnv("SPOTIFY_REFRESH_TOKEN", value);
    const fetchMock = mockFetch();

    const result = await get();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=60");
  });

  it.each(["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"])("makes no request when %s is unset", async (name) => {
    vi.stubEnv(name, undefined);
    const fetchMock = mockFetch();
    const result = await get();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.body).toStrictEqual({ status: "unavailable" });
  });

  it("logs the absence only once", async () => {
    vi.stubEnv("SPOTIFY_REFRESH_TOKEN", undefined);
    mockFetch();
    await get();
    await get();
    await get();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("trims surrounding whitespace on valid credentials", async () => {
    vi.stubEnv("SPOTIFY_CLIENT_ID", `  ${CLIENT_ID}\n`);
    const fetchMock = mockFetch();
    await get();
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`);
  });
});

describe("token request", () => {
  it("posts a refresh_token grant with a Basic header and no Next cache hints", async () => {
    const fetchMock = mockFetch();
    await get();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://accounts.spotify.com/api/token");
    expect(init.method).toBe("POST");
    expect(init.headers).toStrictEqual({
      Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    });
    expect(init.body).toBe(new URLSearchParams({ grant_type: "refresh_token", refresh_token: REFRESH_TOKEN }).toString());
    expect(init.cache).toBe("no-store");
    expect(init).not.toHaveProperty("next");
  });

  it("sends the access token as a Bearer header to the player endpoints", async () => {
    const fetchMock = mockFetch();
    await get();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("https://api.spotify.com/v1/me/player/currently-playing");
    expect(init.headers).toStrictEqual({ Authorization: `Bearer ${ACCESS_TOKEN}` });
    expect(init.cache).toBe("no-store");
    expect(init).not.toHaveProperty("next");
  });

  it("requests exactly one recently-played item", async () => {
    const fetchMock = mockFetch({ current: noContent });
    await get();
    expect(String(fetchMock.mock.calls[2]?.[0])).toBe("https://api.spotify.com/v1/me/player/recently-played?limit=1");
  });

  it("reuses the token until 60 seconds before it expires", async () => {
    const fetchMock = mockFetch();
    await get();
    await vi.advanceTimersByTimeAsync(3539_000);
    await get();
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "current"]);

    // 3556s: past both the 15s result TTL and the 3540s token expiry.
    await vi.advanceTimersByTimeAsync(17_000);
    await get();
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "current", "token", "current"]);
  });

  it("clamps a tiny expires_in so the token still lives for the minimum, minus skew", async () => {
    const fetchMock = mockFetch({ token: () => tokenOk({ expires_in: 5 }) });
    await get();
    await vi.advanceTimersByTimeAsync(20_000);
    await get();
    expect(sequence(fetchMock).filter((e) => e === "token")).toHaveLength(2);
  });
});

describe("token failures", () => {
  const body = { error: "invalid_grant", error_description: "SECRET-ERROR-DESCRIPTION" };

  it("treats invalid_grant as sticky: unavailable, cached 300s, logged once", async () => {
    const fetchMock = mockFetch({ token: () => json(body, 400) });
    const first = await get();
    expect(first.body).toStrictEqual({ status: "unavailable" });
    expect(cc(first)).toBe("public, max-age=0, s-maxage=60");

    await vi.advanceTimersByTimeAsync(299_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Same failure again: still a single log line.
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["other 4xx", () => json({ error: "invalid_request" }, 400), 60],
    ["invalid_client", () => json({ error: "invalid_client" }, 401), 60],
    ["200 without access_token", () => json({ token_type: "Bearer" }), 60],
    ["malformed JSON", () => new Response("<html>UPSTREAM-BODY-LEAK</html>", { status: 200 }), 60],
    ["5xx", () => new Response("UPSTREAM-BODY-LEAK", { status: 503 }), 10],
  ])("negative-caches a token %s", async (_label, responder, seconds) => {
    const fetchMock = mockFetch({ token: responder });
    const first = await get();
    expect(first.body).toStrictEqual({ status: "unavailable" });
    expect(cc(first)).toBe("public, max-age=0, s-maxage=10");
    expect(sequence(fetchMock)).toStrictEqual(["token"]);

    await vi.advanceTimersByTimeAsync((seconds - 1) * 1000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("treats a network failure on the token call as a transient unavailable", async () => {
    mockFetch({
      token: () => {
        throw new TypeError(`connect failed for ${CLIENT_SECRET}`);
      },
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
  });

  it("treats a token 429 as a rate-limit pause", async () => {
    const fetchMock = mockFetch({ token: () => new Response("", { status: 429, headers: { "Retry-After": "20" } }) });
    const result = await get();
    expect(cc(result)).toBe("public, max-age=0, s-maxage=20");
    await vi.advanceTimersByTimeAsync(19_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("player mapping", () => {
  it("returns a playing track with the playing cache headers and no second call", async () => {
    const fetchMock = mockFetch();
    const result = await get();
    expect(result.body).toStrictEqual({ status: "playing", track: EXPECTED_TRACK });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=15, stale-while-revalidate=15");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);
  });

  it("returns a paused track as last-played without calling recently-played", async () => {
    const fetchMock = mockFetch({ current: () => json(currentBody(rawTrack(), false)) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "last-played", track: EXPECTED_TRACK });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=30, stale-while-revalidate=60");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);
  });

  it.each([
    ["204", noContent],
    ["a null item", () => json(currentBody(null))],
    ["an episode", () => json(currentBody(rawTrack({ type: "episode" }), true, "episode"))],
    ["an advert", () => json(currentBody(null, true, "ad"))],
    ["an unknown type", () => json(currentBody(null, true, "unknown"))],
  ])("falls back to recently played on %s", async (_label, responder) => {
    const fetchMock = mockFetch({ current: responder });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "last-played", track: { ...EXPECTED_TRACK, title: "Old Song" } });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=30, stale-while-revalidate=60");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "recent"]);
  });

  it("never exposes an episode even if its item looks like a track", async () => {
    mockFetch({
      current: () => json(currentBody(rawTrack(), true, "episode")),
      recent: () => json({ items: [] }),
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
  });

  it("returns unavailable when recently played is empty, cached 30s but advertised for 10s", async () => {
    const fetchMock = mockFetch({ current: noContent, recent: () => json({ items: [] }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");

    await vi.advanceTimersByTimeAsync(29_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(3);
  });

  it("returns unavailable when recently played returns 204", async () => {
    mockFetch({ current: noContent, recent: noContent });
    expect((await get()).body).toStrictEqual({ status: "unavailable" });
  });

  it("returns unavailable when recently played fails with a 5xx", async () => {
    mockFetch({ current: noContent, recent: () => new Response("UPSTREAM-BODY-LEAK", { status: 502 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
  });

  it("applies the 403 rule to recently played too", async () => {
    mockFetch({ current: noContent, recent: () => new Response("", { status: 403 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=60");
  });
});

describe("401 handling", () => {
  it("refreshes once and retries once, then succeeds", async () => {
    const fetchMock = mockFetch({
      token: [() => tokenOk(), () => tokenOk({ access_token: SECOND_ACCESS_TOKEN })],
      current: [() => new Response("UPSTREAM-BODY-LEAK", { status: 401 }), playing],
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "playing", track: EXPECTED_TRACK });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "token", "current"]);
    const retryInit = fetchMock.mock.calls[3]?.[1] as RequestInit;
    expect(retryInit.headers).toStrictEqual({ Authorization: `Bearer ${SECOND_ACCESS_TOKEN}` });
    const refreshInit = fetchMock.mock.calls[2]?.[1] as RequestInit;
    expect((refreshInit.headers as Record<string, string>).Authorization).toBe(`Basic ${BASIC_B64}`);
    expect(refreshInit.body).toBe(new URLSearchParams({ grant_type: "refresh_token", refresh_token: REFRESH_TOKEN }).toString());
  });

  it("gives unavailable after a second 401 on recently played, with one refresh only", async () => {
    const fetchMock = mockFetch({ current: noContent, recent: () => new Response("", { status: 401 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "recent", "token", "recent"]);
    await vi.advanceTimersByTimeAsync(59_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("does not retry when the refresh after a 401 itself fails", async () => {
    const fetchMock = mockFetch({
      token: [() => tokenOk(), () => new Response("", { status: 500 })],
      current: () => new Response("", { status: 401 }),
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "token"]);
  });

  it("gives unavailable after a second 401 and negative-caches it for 60s", async () => {
    const fetchMock = mockFetch({ current: () => new Response("", { status: 401 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "token", "current"]);

    await vi.advanceTimersByTimeAsync(59_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(4);
  });

  it("follows the same one-refresh rule for recently played", async () => {
    const fetchMock = mockFetch({
      current: noContent,
      recent: [() => new Response("", { status: 401 }), recentOk],
    });
    const result = await get();
    expect(result.body.status).toBe("last-played");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "recent", "token", "recent"]);
  });
});

describe("403", () => {
  it("is sticky: unavailable, 60s at the edge, no further calls for 300s", async () => {
    const fetchMock = mockFetch({ current: () => new Response("", { status: 403 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=60");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);

    await vi.advanceTimersByTimeAsync(299_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
  });
});

describe("429", () => {
  it.each([
    ["0", 5],
    ["3", 5],
    ["17", 17],
    ["9999", 60],
    ["abc", 30],
    ["", 30],
    ["Wed, 21 Oct 2026 07:28:00 GMT", 30],
    ["-4", 30],
  ])("clamps Retry-After %j to %i seconds and pauses all upstream calls", async (header, seconds) => {
    const headers: Record<string, string> = header === "" ? {} : { "Retry-After": header };
    const fetchMock = mockFetch({ current: () => new Response("UPSTREAM-BODY-LEAK", { status: 429, headers }) });

    const first = await get();
    expect(first.body).toStrictEqual({ status: "unavailable" });
    expect(cc(first)).toBe(`public, max-age=0, s-maxage=${seconds}`);
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);

    await vi.advanceTimersByTimeAsync((seconds - 1) * 1000);
    await get();
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
  });

  it("shrinks the advertised s-maxage as the pause runs down", async () => {
    mockFetch({ current: () => new Response("", { status: 429, headers: { "Retry-After": "40" } }) });
    await get();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sMaxAge(await get())).toBe(25);
  });

  it("does not call recently played after a 429 on currently-playing", async () => {
    const fetchMock = mockFetch({ current: () => new Response("", { status: 429 }) });
    await get();
    expect(sequence(fetchMock)).not.toContain("recent");
  });

  it("pauses after a 429 on recently played", async () => {
    const fetchMock = mockFetch({
      current: noContent,
      recent: () => new Response("", { status: 429, headers: { "Retry-After": "12" } }),
    });
    const result = await get();
    expect(cc(result)).toBe("public, max-age=0, s-maxage=12");
    await vi.advanceTimersByTimeAsync(11_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("transient failures", () => {
  it("maps a 5xx to unavailable for 10s without calling recently played", async () => {
    const fetchMock = mockFetch({ current: () => new Response("UPSTREAM-BODY-LEAK", { status: 500 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);

    await vi.advanceTimersByTimeAsync(9_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
  });

  it("maps a network error to unavailable and logs only a safe description", async () => {
    mockFetch({
      current: () => {
        throw new TypeError(`getaddrinfo failed for ${ACCESS_TOKEN}`);
      },
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(loggedText()).toContain("network error");
  });

  it("maps a non-JSON 200 to unavailable", async () => {
    mockFetch({ current: () => new Response("<html>UPSTREAM-BODY-LEAK</html>", { status: 200 }) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
  });
});

describe("timeouts", () => {
  it("aborts a hung call after 3 seconds and does not retry", async () => {
    const fetchMock = mockFetch({ current: hang });
    const pending = get();
    await vi.advanceTimersByTimeAsync(2_999);
    expect(results).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);
  });

  it("aborts a hung token call after 3 seconds", async () => {
    mockFetch({ token: hang });
    const pending = get();
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await pending).body).toStrictEqual({ status: "unavailable" });
  });

  it("cuts the whole chain off at the 6 second budget", async () => {
    // token 2.5s + currently-playing 2.5s leave 1s of budget for a call that hangs.
    const fetchMock = mockFetch({
      token: after(2_500, () => tokenOk()),
      current: after(2_500, noContent),
      recent: hang,
    });
    const pending = get();
    await vi.advanceTimersByTimeAsync(5_999);
    expect(results).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "recent"]);
  });

  it("refuses to start a call when the budget is already spent", async () => {
    const fetchMock = mockFetch({
      token: after(2_900, () => tokenOk()),
      current: [after(2_900, () => new Response("", { status: 401 })), hang],
    });
    const pending = get();
    // token 2.9s, current 2.9s (401), second token needs 2.9s more but only 0.2s remain.
    await vi.advanceTimersByTimeAsync(6_000);
    const result = await pending;
    expect(result.body).toStrictEqual({ status: "unavailable" });
    // Third call is the second token request, started with 0.2s left and cut off at the deadline.
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "token"]);
  });

  it("does not start a call at all once the budget is exactly spent", async () => {
    // The 401 answer arrives after the whole 6s budget has gone (clock jumps without firing timers).
    const fetchMock = mockFetch({
      current: () => {
        vi.setSystemTime(Date.now() + 6_000);
        return new Response("", { status: 401 });
      },
    });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
  });

  it("logs a timeout as a timeout, not as a network error, and caches it for 10s", async () => {
    const fetchMock = mockFetch({ token: hang });
    const pending = get();
    await vi.advanceTimersByTimeAsync(3_000);
    const result = await pending;
    expect(cc(result)).toBe("public, max-age=0, s-maxage=10");
    expect(loggedText()).toContain("timed out");
    await vi.advanceTimersByTimeAsync(9_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    void get();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("caching and de-duplication", () => {
  it("serves repeat requests inside the TTL without any fetch, then refetches", async () => {
    const fetchMock = mockFetch();
    const first = await get();
    const second = await get();
    expect(second.body).toStrictEqual(first.body);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(14_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("caches last-played for 30 seconds", async () => {
    const fetchMock = mockFetch({ current: () => json(currentBody(rawTrack(), false)) });
    await get();
    await vi.advanceTimersByTimeAsync(29_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_000);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("shares one upstream chain between ten simultaneous requests", async () => {
    const fetchMock = mockFetch({ current: after(100, playing) });
    const all = Promise.all(Array.from({ length: 10 }, () => get()));
    await vi.advanceTimersByTimeAsync(100);
    const settled = await all;
    expect(settled).toHaveLength(10);
    for (const r of settled) expect(r.body.status).toBe("playing");
    expect(sequence(fetchMock)).toStrictEqual(["token", "current"]);
  });

  it("clears the in-flight promise so later requests can fetch again", async () => {
    const fetchMock = mockFetch({ current: () => new Response("", { status: 500 }) });
    await get();
    await vi.advanceTimersByTimeAsync(11_000);
    await get();
    expect(sequence(fetchMock).filter((e) => e === "current")).toHaveLength(2);
  });

  it("ignores no input: the result is the same however it is called", async () => {
    mockFetch();
    const [a, b] = await Promise.all([get(), get()]);
    expect(a).toStrictEqual(b);
  });
});

describe("rotated refresh token", () => {
  it("uses the rotated token for the next refresh and never logs it", async () => {
    const fetchMock = mockFetch({
      token: [() => tokenOk({ refresh_token: ROTATED_TOKEN }), () => tokenOk()],
    });
    await get();
    await vi.advanceTimersByTimeAsync(3_600_000);
    await get();

    const secondBody = String((fetchMock.mock.calls.find((_c, i) => i > 1 && endpointOf(String(_c[0])) === "token")?.[1] as RequestInit).body);
    expect(new URLSearchParams(secondBody).get("refresh_token")).toBe(ROTATED_TOKEN);
    expect(warn).toHaveBeenCalledWith("[spotify] refresh token rotated; update SPOTIFY_REFRESH_TOKEN");
  });

  it("ignores a refresh_token identical to the current one", async () => {
    mockFetch({ token: () => tokenOk({ refresh_token: REFRESH_TOKEN }) });
    await get();
    expect(warn).not.toHaveBeenCalled();
  });

  it("degrades to sticky unavailable if the rotated token is later rejected", async () => {
    mockFetch({
      token: [
        () => tokenOk({ refresh_token: ROTATED_TOKEN }),
        () => json({ error: "invalid_grant", error_description: "SECRET-ERROR-DESCRIPTION" }, 400),
      ],
    });
    await get();
    await vi.advanceTimersByTimeAsync(3_600_000);
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect(cc(result)).toBe("public, max-age=0, s-maxage=60");
  });
});

describe("logging", () => {
  it("logs on state change only and reports recovery once", async () => {
    mockFetch({ current: [() => new Response("", { status: 500 }), () => new Response("", { status: 500 }), playing] });
    await get();
    await vi.advanceTimersByTimeAsync(11_000);
    await get();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "[spotify] now-playing failed:",
      "Spotify request to currently-playing failed with status 500",
    );

    await vi.advanceTimersByTimeAsync(11_000);
    await get();
    expect(info).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(16_000);
    await get();
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("logs again when the failure changes, but not while it repeats", async () => {
    mockFetch({ current: [() => new Response("", { status: 500 }), () => new Response("", { status: 403 })] });
    await get();
    await vi.advanceTimersByTimeAsync(11_000);
    await get();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenLastCalledWith(
      "[spotify] now-playing failed:",
      "Spotify request to currently-playing failed with status 403",
    );
  });

  it("does not log on a healthy poll", async () => {
    mockFetch();
    await get();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});

describe("integration of hostile data through the public entry point", () => {
  const hostile = [
    ["art host i.scdn.co.evil.com", { album: { images: [{ url: "https://i.scdn.co.evil.com/image/x", width: 300 }] } }],
    ["art over http", { album: { images: [{ url: "http://i.scdn.co/image/x", width: 300 }] } }],
    ["art with userinfo", { album: { images: [{ url: "https://u:p@i.scdn.co/image/x", width: 300 }] } }],
    ["art with a different path", { album: { images: [{ url: "https://i.scdn.co/other/x", width: 300 }] } }],
    ["a javascript: art url", { album: { images: [{ url: "javascript:alert(1)", width: 300 }] } }],
    ["a track link to another host", { external_urls: { spotify: "https://open.spotify.com.evil.com/track/" + TRACK_ID } }],
    ["a non-track link", { external_urls: { spotify: "https://open.spotify.com/album/" + TRACK_ID } }],
    ["a short id", { external_urls: { spotify: "https://open.spotify.com/track/short" } }],
    ["a local file", { is_local: true, external_urls: {} }],
  ] as const;

  it.each(hostile)("drops a currently-playing track with %s and falls back", async (_label, overrides) => {
    const fetchMock = mockFetch({ current: () => json(currentBody(rawTrack(overrides))) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "last-played", track: { ...EXPECTED_TRACK, title: "Old Song" } });
    expect(sequence(fetchMock)).toStrictEqual(["token", "current", "recent"]);
  });

  it.each(hostile)("returns unavailable for a last-played track with %s", async (_label, overrides) => {
    mockFetch({ current: noContent, recent: () => json(recentBody(rawTrack(overrides))) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expect("track" in result.body).toBe(false);
  });
});

describe("normaliseTrack", () => {
  const norm = (overrides: Record<string, unknown> = {}) => spotify.normaliseTrack(rawTrack(overrides));

  it("emits exactly the four fields and nothing from upstream", () => {
    const track = norm({ popularity: 99, uri: "spotify:track:x", preview_url: "https://evil" });
    expect(track).toStrictEqual(EXPECTED_TRACK);
  });

  it("joins artists in upstream order and drops empty names", () => {
    expect(norm({ artists: [{ name: "Z" }, { name: "  " }, { name: "A" }, {}, { name: "M" }] })?.artist).toBe("Z, A, M");
  });

  it("rejects a track with no usable artist or title", () => {
    expect(norm({ artists: [] })).toBeNull();
    expect(norm({ artists: [{ name: "" }] })).toBeNull();
    expect(norm({ artists: undefined })).toBeNull();
    expect(norm({ name: " ​ " })).toBeNull();
    expect(norm({ name: 5 })).toBeNull();
  });

  it("rejects non-track items and non-objects", () => {
    expect(norm({ type: "episode" })).toBeNull();
    expect(spotify.normaliseTrack(null)).toBeNull();
    expect(spotify.normaliseTrack("x")).toBeNull();
    expect(spotify.normaliseTrack([])).toBeNull();
  });

  it("strips control and zero-width characters and collapses whitespace", () => {
    const track = norm({ name: "  Hel​lo\u0007\n\t  Wor﻿ld‮  ", artists: [{ name: "A  B" }] });
    expect(track?.title).toBe("Hello World");
    expect(track?.artist).toBe("A B");
  });

  it("normalises to NFC", () => {
    expect(norm({ name: "Café" })?.title).toBe("Café");
  });

  it("truncates a 500 character title to 199 characters plus an ellipsis", () => {
    const title = norm({ name: "x".repeat(500) })?.title ?? "";
    expect(Array.from(title)).toHaveLength(200);
    expect(title.endsWith("…")).toBe(true);
  });

  it("counts code points, not UTF-16 units, when truncating", () => {
    const title = norm({ name: "\u{1F3B5}".repeat(200) })?.title ?? "";
    expect(title).toBe("\u{1F3B5}".repeat(200));
    expect(Array.from(norm({ name: "\u{1F3B5}".repeat(201) })?.title ?? "")).toHaveLength(200);
  });

  it("truncates the joined artist string", () => {
    const artist = norm({ artists: [{ name: "a".repeat(150) }, { name: "b".repeat(150) }] })?.artist ?? "";
    expect(Array.from(artist)).toHaveLength(200);
    expect(artist.endsWith("…")).toBe(true);
  });

  it("drops query and fragment from the track URL", () => {
    const url = `https://open.spotify.com/track/${TRACK_ID}?si=abc&utm=1#frag`;
    expect(norm({ external_urls: { spotify: url } })?.trackUrl).toBe(`https://open.spotify.com/track/${TRACK_ID}`);
  });

  it("rejects ports and credentials on the track URL", () => {
    expect(norm({ external_urls: { spotify: `https://open.spotify.com:444/track/${TRACK_ID}` } })).toBeNull();
    expect(norm({ external_urls: { spotify: `https://a@open.spotify.com/track/${TRACK_ID}` } })).toBeNull();
    expect(norm({ external_urls: { spotify: `https://open.spotify.com/track/${TRACK_ID}/extra` } })).toBeNull();
    expect(norm({ external_urls: { spotify: 42 } })).toBeNull();
  });

  it("rejects a local file even when every field otherwise looks valid", () => {
    expect(norm({ is_local: true })).toBeNull();
  });

  it("drops query and fragment from the art URL", () => {
    const url = `${ART_300}?token=abc#frag`;
    expect(norm({ album: { images: [{ url, width: 300 }] } })?.albumArtUrl).toBe(ART_300);
  });

  it.each([
    ["a port", "https://i.scdn.co:444/image/x"],
    ["credentials", "https://user:pw@i.scdn.co/image/x"],
    ["a sibling subdomain", "https://x.i.scdn.co/image/x"],
    ["a different CDN", "https://mosaic.scdn.co/image/x"],
    ["a protocol-relative url", "//i.scdn.co/image/x"],
    ["an encoded dot segment", "https://i.scdn.co/image/%2e%2e/evil"],
    ["a data url", "data:image/png;base64,AAAA"],
    ["an empty string", ""],
  ])("rejects an art URL with %s", (_label, url) => {
    expect(norm({ album: { images: [{ url, width: 300 }] } })).toBeNull();
  });

  it("rejects a track whose album or images are missing", () => {
    expect(norm({ album: undefined })).toBeNull();
    expect(norm({ album: { images: [] } })).toBeNull();
    expect(norm({ album: { images: "x" } })).toBeNull();
  });

  it("lowercases the host of an otherwise valid url instead of rejecting it", () => {
    expect(norm({ external_urls: { spotify: `HTTPS://OPEN.SPOTIFY.COM/track/${TRACK_ID}` } })?.trackUrl).toBe(
      `https://open.spotify.com/track/${TRACK_ID}`,
    );
  });

  it("normalises a decomposed title to NFC", () => {
    expect(norm({ name: "Cafe\u0301" })?.title).toBe("Caf\u00e9");
  });

  it("does not let dot segments escape the allowed art path", () => {
    expect(norm({ album: { images: [{ url: "https://i.scdn.co/image/../evil", width: 300 }] } })).toBeNull();
  });
});

describe("pickAlbumArtUrl", () => {
  const img = (url: string, width?: number) => ({ url, width });

  it("picks the smallest image that is at least 300px wide", () => {
    expect(spotify.pickAlbumArtUrl([img("a", 640), img("b", 300), img("c", 64)])).toBe("b");
    expect(spotify.pickAlbumArtUrl([img("c", 64), img("a", 640), img("b", 400)])).toBe("b");
  });

  it("falls back to the largest when none reaches 300px", () => {
    expect(spotify.pickAlbumArtUrl([img("a", 64), img("b", 200), img("c", 100)])).toBe("b");
  });

  it("uses array order for width-less images", () => {
    expect(spotify.pickAlbumArtUrl([img("first"), img("second")])).toBe("first");
  });

  it("ignores width-less entries when sized ones exist, and malformed entries", () => {
    expect(spotify.pickAlbumArtUrl([img("none"), img("b", 640), { width: 300 }, null, "x"])).toBe("b");
  });

  it("returns null without usable images", () => {
    expect(spotify.pickAlbumArtUrl([])).toBeNull();
    expect(spotify.pickAlbumArtUrl(undefined)).toBeNull();
  });
});

describe("SpotifyApiError and describeError", () => {
  it("builds a default message from status and label only", () => {
    const e = new spotify.SpotifyApiError(503, "token");
    expect(e.message).toBe("Spotify request to token failed with status 503");
    expect(e.name).toBe("SpotifyApiError");
    expect(e.status).toBe(503);
    expect(e.endpoint).toBe("token");
    expect(e.retryAfterSeconds).toBeUndefined();
  });

  it("carries retryAfterSeconds and reason", () => {
    const e = new spotify.SpotifyApiError(429, "currently-playing", undefined, { retryAfterSeconds: 9, reason: "timeout" });
    expect(e.retryAfterSeconds).toBe(9);
    expect(e.reason).toBe("timeout");
  });

  it("describes only safe information", () => {
    expect(spotify.describeError(new spotify.SpotifyApiError(500, "token"))).toContain("status 500");
    expect(spotify.describeError(new TypeError("leaks " + ACCESS_TOKEN))).toBe("TypeError");
    expect(spotify.describeError("leaks " + ACCESS_TOKEN)).toBe("Unknown error");
  });
});

describe("parseRetryAfter", () => {
  it.each([
    [null, 30],
    ["0", 5],
    ["3", 5],
    ["5", 5],
    ["59", 59],
    ["61", 60],
    [" 12 ", 12],
    ["1.5", 30],
    ["abc", 30],
  ])("maps %j to %i", (header, seconds) => {
    expect(spotify.parseRetryAfter(header)).toBe(seconds);
  });
});

describe("unavailable responses", () => {
  it("never carry a track key, even when upstream errors", async () => {
    mockFetch({ current: () => new Response("", { status: 500 }) });
    const body: NowPlayingResponse = (await get()).body;
    expect(Object.keys(body)).toStrictEqual(["status"]);
  });
});

describe("secret hygiene across failure paths", () => {
  // Every upstream body and every thrown error below embeds every secret, in raw and header form.
  const everything = SECRETS.join(" ");
  const echoed = `Authorization: Basic ${BASIC_B64} Bearer ${ACCESS_TOKEN} ${everything}`;
  const failing = (status: number, headers: Record<string, string> = {}): Responder => () =>
    new Response(JSON.stringify({ error: "invalid_request", error_description: everything, echoed }), { status, headers });
  const throwing = (make: () => unknown): Responder => () => {
    throw make();
  };

  const scenarios: Array<[string, Routes]> = [
    ["token invalid_grant", { token: () => json({ error: "invalid_grant", error_description: everything, echoed }, 400) }],
    ["token invalid_client", { token: () => json({ error: "invalid_client", error_description: everything }, 401) }],
    ["token 4xx", { token: failing(400) }],
    ["token 5xx", { token: failing(502) }],
    ["token 429", { token: failing(429, { "Retry-After": "7" }) }],
    ["token 200 without access_token", { token: () => json({ echoed, refresh_token: 42 }) }],
    ["token body that is not JSON", { token: () => new Response(echoed, { status: 200 }) }],
    ["token fetch throwing an Error that echoes the Authorization header", { token: throwing(() => new TypeError(echoed)) }],
    ["token fetch throwing an Error with a secret cause", { token: throwing(() => new Error("x", { cause: new Error(echoed) })) }],
    ["token fetch throwing a bare string", { token: throwing(() => echoed) }],
    ["token fetch throwing an object", { token: throwing(() => ({ message: echoed, headers: { Authorization: `Basic ${BASIC_B64}` } })) }],
    ["currently-playing fetch echoing the Bearer header", { current: throwing(() => new TypeError(`Invalid header Bearer ${ACCESS_TOKEN} ${echoed}`)) }],
    ["currently-playing 401 twice", { current: failing(401) }],
    ["currently-playing 403", { current: failing(403) }],
    ["currently-playing 429", { current: failing(429) }],
    ["currently-playing 5xx", { current: failing(500) }],
    ["currently-playing non-JSON", { current: () => new Response(echoed, { status: 200 }) }],
    ["currently-playing body read failing", { current: () => new Response(new ReadableStream({ start: (c) => c.error(new Error(echoed)) })) }],
    ["recently-played 401 twice", { current: noContent, recent: failing(401) }],
    ["recently-played 5xx", { current: noContent, recent: failing(503) }],
    ["recently-played fetch throwing", { current: noContent, recent: throwing(() => new Error(echoed)) }],
  ];

  it.each(scenarios)("keeps secrets out of the response and every console call: %s", async (_label, routes) => {
    mockFetch(routes);
    const result = await get();

    expect(result.body).toStrictEqual({ status: "unavailable" });
    expectNoSecrets(result);
    // Not vacuous: the failure was reported, just without the secrets.
    expect(warn.mock.calls.length + info.mock.calls.length).toBeGreaterThan(0);
  });

  it("does not echo the fields of a rejected track", async () => {
    mockFetch({ current: noContent, recent: () => json(recentBody(rawTrack({ name: echoed, external_urls: {} }))) });
    const result = await get();
    expect(result.body).toStrictEqual({ status: "unavailable" });
    expectNoSecrets(result);
  });

  it("never lets getNowPlaying reject, whatever fetch throws", async () => {
    mockFetch({ token: throwing(() => new TypeError(echoed)) });
    await expect(spotify.getNowPlaying()).resolves.toStrictEqual({
      body: { status: "unavailable" },
      cacheControl: "public, max-age=0, s-maxage=10",
    });
  });

  it("keeps a rotated refresh token out of logs when the next refresh fails", async () => {
    mockFetch({
      token: [() => tokenOk({ refresh_token: ROTATED_TOKEN }), throwing(() => new TypeError(`bad body refresh_token=${ROTATED_TOKEN}`))],
    });
    results.push(await get());
    await vi.advanceTimersByTimeAsync(3_600_000);
    results.push(await get());
    expectNoSecrets(results);
  });

  it("sends the secrets only where they belong: Basic header on the token call, Bearer on player calls", async () => {
    const fetchMock = mockFetch({ current: noContent });
    await get();
    const [token, current, recent] = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(JSON.stringify(token?.[1].headers)).toContain(BASIC_B64);
    for (const call of [current, recent]) {
      expect(call?.[0]).not.toMatch(/secret|token=|client/i);
      expect(JSON.stringify(call?.[1])).not.toContain(CLIENT_SECRET);
      expect(JSON.stringify(call?.[1])).not.toContain(REFRESH_TOKEN);
      expect(JSON.stringify(call?.[1])).not.toContain(BASIC_B64);
    }
  });
});

describe("server output is accepted by the browser-side validator", () => {
  it("round-trips a normal and a maximum-length ASCII track", async () => {
    const { parseNowPlaying } = await import("@/lib/nowPlayingState");
    for (const name of ["Song", "x".repeat(500)]) {
      const track = spotify.normaliseTrack(rawTrack({ name }));
      expect(parseNowPlaying({ status: "playing", track }).ok).toBe(true);
    }
  });
});
