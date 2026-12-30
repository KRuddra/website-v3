import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as route from "@/app/api/claude/chat/route";

const request = (): Request =>
  new Request("http://localhost/api/claude/chat", {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", text: "hi" }] }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/claude/chat route", () => {
  it("is dynamic and exports only POST as a handler", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(typeof route.POST).toBe("function");
    expect("GET" in route).toBe(false);
  });

  it("answers 503 not_configured with no key, without any network call", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await route.POST(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("answers 400 for a bad body before anything else", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await route.POST(new Request("http://localhost/api/claude/chat", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });
});

describe("route client construction", () => {
  const src = readFileSync("lib/geminiInteractions.ts", "utf8");

  it("pins the Gemini base URL so GOOGLE_GEMINI_BASE_URL cannot redirect the key", () => {
    expect(src).toContain('"https://generativelanguage.googleapis.com"');
    expect(src).toContain("baseUrl: GEMINI_BASE_URL");
    expect(src).toContain("vertexai: false");
  });
});

describe("route behaviour with fetch stubbed", () => {
  const KEY = "AIzaSyRouteTestKey_1234567890abcdefghijk";

  function stubFetch(impl: () => Promise<Response>) {
    const fetchMock = vi.fn(impl);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  function configure(): ReturnType<typeof vi.spyOn> {
    vi.stubEnv("GEMINI_API_KEY", KEY);
    vi.stubEnv("GOOGLE_GENAI_DEBUG", undefined);
    vi.stubEnv("VERCEL", "");
    return vi.spyOn(console, "warn").mockImplementation(() => {});
  }

  const upstream = (status: number): Promise<Response> =>
    Promise.resolve(
      new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "x" } }), {
        status,
        headers: { "content-type": "application/json", "retry-after": "30" },
      }),
    );

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([429, 500])("makes exactly one fetch and answers 502 when upstream returns %i", async (status) => {
    const warn = configure();
    const fetchMock = stubFetch(() => upstream(status));
    const res = await route.POST(request());
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toMatch(/AIza|RESOURCE_EXHAUSTED/);
  });

  it("answers 502 at 20 seconds when fetch never resolves, with one fetch", async () => {
    vi.useFakeTimers();
    configure();
    const fetchMock = stubFetch(() => new Promise<Response>(() => {}));
    const pending = route.POST(request());
    let status: number | undefined;
    void pending.then((res) => {
      status = res.status;
    });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(status).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(status).toBe(502);
    expect((await pending).headers.get("Cache-Control")).toBe("no-store");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["1", ""])("answers 503 with no client and no fetch when GOOGLE_GENAI_DEBUG is %j", async (value) => {
    const warn = configure();
    vi.stubEnv("GOOGLE_GENAI_DEBUG", value);
    const fetchMock = stubFetch(() => upstream(200));
    const res = await route.POST(request());
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("GOOGLE_GENAI_DEBUG");
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(KEY);
  });

  it("checks GOOGLE_GENAI_DEBUG on every request", async () => {
    configure();
    const fetchMock = stubFetch(() => upstream(500));
    expect((await route.POST(request())).status).toBe(502);
    vi.stubEnv("GOOGLE_GENAI_DEBUG", "1");
    expect((await route.POST(request())).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
