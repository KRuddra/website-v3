import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NowPlayingResult } from "@/lib/spotify";

const getNowPlaying = vi.hoisted(() => vi.fn<() => Promise<NowPlayingResult>>());

vi.mock("@/lib/spotify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/spotify")>();
  return { ...actual, getNowPlaying };
});

import * as route from "@/app/api/spotify/now-playing/route";

const TRACK = {
  title: "Song",
  artist: "A, B",
  albumArtUrl: "https://i.scdn.co/image/abc",
  trackUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  getNowPlaying.mockReset();
  vi.restoreAllMocks();
});

describe("GET /api/spotify/now-playing", () => {
  it("returns 200 JSON with the contract headers", async () => {
    getNowPlaying.mockResolvedValue({
      body: { status: "playing", track: TRACK },
      cacheControl: "public, max-age=0, s-maxage=15, stale-while-revalidate=15",
    });

    const res = await route.GET();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=15, stale-while-revalidate=15");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await res.json()).toStrictEqual({ status: "playing", track: TRACK });
  });

  it("emits no CORS headers", async () => {
    getNowPlaying.mockResolvedValue({ body: { status: "unavailable" }, cacheControl: "public, max-age=0, s-maxage=10" });
    const res = await route.GET();
    const corsHeaders = [...res.headers.keys()].filter((name) => name.toLowerCase().startsWith("access-control-"));
    expect(corsHeaders).toStrictEqual([]);
  });

  it("still returns unavailable with 200 when the module throws unexpectedly", async () => {
    getNowPlaying.mockRejectedValue(new Error("boom with fake-secret-value"));

    const res = await route.GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=0, s-maxage=10");
    // Errors must be scanned by name, message, stack and cause: JSON.stringify(new Error(..)) is "{}".
    const logged = vi
      .mocked(console.warn)
      .mock.calls.flat()
      .map((arg) => (arg instanceof Error ? `${arg.name} ${arg.message} ${arg.stack ?? ""}` : String(arg)))
      .join("\n");
    expect(logged).not.toContain("fake-secret-value");
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});

describe("route module shape", () => {
  it("exports GET only, so Next answers other methods with 405", () => {
    const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].filter((m) => m in route);
    expect(methods).toStrictEqual(["GET"]);
  });

  it("opts out of static prerendering and the Next data cache", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(route).not.toHaveProperty("revalidate");
  });
});
