import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherResponse } from "@/types/weather";

const getWeather = vi.hoisted(() => vi.fn<(request: Request) => Promise<WeatherResponse>>());

vi.mock("@/lib/weather", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/weather")>();
  return { ...actual, getWeather };
});

import * as route from "@/app/api/weather/route";

const LIVE: WeatherResponse = {
  status: "live",
  location: { city: "Tokyo", source: "headers" },
  unit: "C",
  current: { temperature: 12, condition: "Clear", glyph: "moon", isDay: false },
  high: 15,
  low: 8,
  hourly: [
    { hour: 21, glyph: "moon", temperature: 12 },
    { hour: 22, glyph: "moon", temperature: 11 },
    { hour: 23, glyph: "moon", temperature: 11 },
    { hour: 0, glyph: "cloud", temperature: 10 },
    { hour: 1, glyph: "cloud", temperature: 10 },
    { hour: 2, glyph: "cloud", temperature: 9 },
  ],
};

const request = (): Request => new Request("http://localhost/api/weather");

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  getWeather.mockReset();
  vi.restoreAllMocks();
});

describe("GET /api/weather", () => {
  it("returns 200 JSON with private caching and security headers for a live body", async () => {
    getWeather.mockResolvedValue(LIVE);

    const res = await route.GET(request());

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.has("Vary")).toBe(false);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await res.json()).toStrictEqual(LIVE);
  });

  it("returns 200 with private, no-store for unavailable", async () => {
    getWeather.mockResolvedValue({ status: "unavailable" });
    const res = await route.GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
  });

  it("emits no CORS or Set-Cookie headers and never a public cache directive", async () => {
    for (const body of [LIVE, { status: "unavailable" } as const]) {
      getWeather.mockResolvedValue(body);
      const res = await route.GET(request());
      const names = [...res.headers.keys()].map((n) => n.toLowerCase());
      expect(names.filter((n) => n.startsWith("access-control-"))).toStrictEqual([]);
      expect(names).not.toContain("set-cookie");
      expect(res.headers.get("Cache-Control")).toMatch(/^private, no-store$/);
      expect(res.headers.get("Cache-Control")).not.toMatch(/public|s-maxage/);
    }
  });

  it("passes the incoming request through to getWeather", async () => {
    getWeather.mockResolvedValue(LIVE);
    const incoming = request();
    await route.GET(incoming);
    expect(getWeather).toHaveBeenCalledWith(incoming);
  });

  it("still returns unavailable with 200 when the module throws unexpectedly", async () => {
    getWeather.mockRejectedValue(new Error("boom with fake-secret-value"));

    const res = await route.GET(request());

    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({ status: "unavailable" });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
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

// ---------------------------------------------------------------------------
// Audit additions
// ---------------------------------------------------------------------------

describe("response headers for every body the handler can return", () => {
  const BODIES: Array<[string, () => void, string]> = [
    ["live", () => getWeather.mockResolvedValue(LIVE), "private, no-store"],
    ["unavailable", () => getWeather.mockResolvedValue({ status: "unavailable" }), "private, no-store"],
    ["thrown error", () => getWeather.mockRejectedValue(new Error("boom")), "private, no-store"],
    ["thrown non-error", () => getWeather.mockRejectedValue("boom"), "private, no-store"],
  ];

  it.each(BODIES)("%s: private only, no shared-cache directive, no CORS, no cookie, and the fixed security headers", async (_label, arrange, cacheControl) => {
    arrange();
    const hostile = new Request("http://localhost/api/weather?city=Evil", {
      headers: { origin: "https://evil.example", cookie: "session=abc", "access-control-request-method": "GET", "x-vercel-ip-city": "Tokyo" },
    });
    const res = await route.GET(hostile);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(cacheControl);
    for (const directive of ["public", "s-maxage", "stale-while-revalidate", "immutable", "proxy-revalidate"]) {
      expect(res.headers.get("Cache-Control")).not.toContain(directive);
    }
    const names = [...res.headers.keys()].map((n) => n.toLowerCase());
    expect(names.filter((n) => n.startsWith("access-control-"))).toStrictEqual([]);
    expect(names).not.toContain("set-cookie");
    expect(names).not.toContain("etag");
    expect(names).not.toContain("location");
    expect(res.headers.has("Vary")).toBe(false);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
  });

  it("every header it sets is on a short allow-list, so nothing else can slip in", async () => {
    getWeather.mockResolvedValue(LIVE);
    const res = await route.GET(request());
    expect([...res.headers.keys()].sort()).toStrictEqual(["cache-control", "content-type", "x-content-type-options", "x-robots-tag"]);
  });

  it("sets no Vary header: browsers never send the geolocation headers, so it would promise nothing", async () => {
    getWeather.mockResolvedValue(LIVE);
    expect((await route.GET(request())).headers.has("Vary")).toBe(false);
  });

  it("a body that is not live, whatever else it carries, is never stored", async () => {
    getWeather.mockResolvedValue({ status: "unavailable", extra: "x" } as unknown as WeatherResponse);
    expect((await route.GET(request())).headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("logs only a fixed prefix and the error name when the module throws, never the message", async () => {
    getWeather.mockRejectedValue(new TypeError("Tokyo 35.6762 x-vercel-ip-city"));
    await route.GET(request());
    expect(vi.mocked(console.warn).mock.calls).toStrictEqual([["[weather] route failed:", "TypeError"]]);
  });

  it("a thrown string is logged as an unknown error, never echoed", async () => {
    getWeather.mockRejectedValue("Tokyo 35.6762");
    await route.GET(request());
    expect(vi.mocked(console.warn).mock.calls).toStrictEqual([["[weather] route failed:", "Unknown error"]]);
  });

  it("the live body is returned exactly as the module built it: no extra keys appear", async () => {
    getWeather.mockResolvedValue(LIVE);
    const body = await (await route.GET(request())).json();
    expect(Object.keys(body).sort()).toStrictEqual(["current", "high", "hourly", "location", "low", "status", "unit"]);
  });
});
