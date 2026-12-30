import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as route from "@/app/api/guestbook/route";

const GEMINI_KEY = "AIzaSyRouteTestKey_1234567890abcdefghijk";
const SB_URL = "https://abc.supabase.co";
const SB_KEY = "sb_secret_RouteTestKey123";

const ROW = {
  id: "11111111-1111-1111-1111-111111111111",
  number: 4,
  name: "Ada",
  note: "hi",
  strokes: null,
  created_at: "2026-12-01T10:00:00.5+00:00",
};

// The limiter lives at module scope, so each request gets its own address (VERCEL=1 makes it count).
let nextHost = 1;
const postRequest = (body: unknown = { name: "Ada", note: "hi" }): Request =>
  new Request("http://localhost/api/guestbook", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": `192.0.2.${nextHost++}` } });

function configure(): ReturnType<typeof vi.spyOn> {
  vi.stubEnv("GEMINI_API_KEY", GEMINI_KEY);
  vi.stubEnv("SUPABASE_URL", SB_URL);
  vi.stubEnv("SUPABASE_SECRET_KEY", SB_KEY);
  vi.stubEnv("GOOGLE_GENAI_DEBUG", undefined);
  vi.stubEnv("VERCEL", "1");
  return vi.spyOn(console, "warn").mockImplementation(() => {});
}

const verdict = (text: string): Response =>
  Response.json({ id: "i1", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] });

/** Routes each fetch to Gemini or Supabase by host, recording the calls. */
/** The already-signed lookup (`select=ip`, filtered on `ip`): answered with "nobody signed" unless a test says otherwise. */
const isSignersCall = (url: string): boolean => url.startsWith(SB_URL) && url.includes("select=ip");

function stubFetch(handlers: {
  gemini?: () => Promise<Response>;
  supabase?: (url: string, init?: RequestInit) => Promise<Response>;
  signers?: () => Promise<Response>;
}) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://generativelanguage.googleapis.com")) return handlers.gemini ? handlers.gemini() : Promise.reject(new Error("unexpected gemini call"));
    if (isSignersCall(url)) return handlers.signers ? handlers.signers() : Promise.resolve(Response.json([]));
    if (url.startsWith(SB_URL)) return handlers.supabase ? handlers.supabase(url, init) : Promise.reject(new Error("unexpected supabase call"));
    return Promise.reject(new Error(`unexpected fetch ${url}`));
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

const urlOf = (input: RequestInfo | URL): string => (input instanceof Request ? input.url : String(input));

/** Hosts called, in order, leaving out the already-signed lookup that precedes every post. */
const hosts = (mock: ReturnType<typeof stubFetch>): string[] =>
  mock.mock.calls.filter(([input]) => !isSignersCall(urlOf(input))).map(([input]) => new URL(urlOf(input)).host);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("guestbook route", () => {
  it("is dynamic and exports GET and POST", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(typeof route.GET).toBe("function");
    expect(typeof route.POST).toBe("function");
  });

  it("GET answers 503 without Supabase env and makes no call", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const mock = stubFetch({});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await route.GET(new Request("http://localhost/api/guestbook"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(mock).not.toHaveBeenCalled();
  });

  it("GET lists visible rows through Supabase, hidden excluded in the query, bad rows dropped", async () => {
    configure();
    // PostgREST reports the exact count of visible rows, beyond the limit, in Content-Range.
    const mock = stubFetch({
      supabase: () => Promise.resolve(Response.json([ROW, { ...ROW, id: "bad", note: null, strokes: null }], { headers: { "Content-Range": "0-1/257" } })),
    });
    const res = await route.GET(new Request("http://localhost/api/guestbook"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      entries: [{ id: ROW.id, number: 4, name: "Ada", createdAt: "2026-12-01T10:00:00.500Z", note: "hi", strokes: null }],
      total: 257,
    });
    const headers = new Headers((mock.mock.calls[0]![1] as RequestInit).headers);
    expect(headers.get("Prefer")).toContain("count=exact");
    const url = new URL(String(mock.mock.calls[0]![0] instanceof Request ? (mock.mock.calls[0]![0] as Request).url : mock.mock.calls[0]![0]));
    expect(url.pathname).toBe("/rest/v1/guestbook_entries");
    expect(url.searchParams.get("hidden")).toBe("eq.false");
    expect(url.searchParams.get("limit")).toBe("200");
    expect(url.searchParams.get("order")).toBe("created_at.desc");
    expect(url.searchParams.get("select")).not.toMatch(/ip|user_agent/);
  });

  it("GET returns a row with both a note and a drawing, and a drawing-only row, in the new shape", async () => {
    configure();
    const strokes = [{ pen: "red", size: 1, points: [1, 2, 30, 40] }];
    stubFetch({ supabase: () => Promise.resolve(Response.json([{ ...ROW, strokes }, { ...ROW, id: "d2", note: null, strokes }])) });
    const body = (await (await route.GET(new Request("http://localhost/api/guestbook"))).json()) as { entries: Array<Record<string, unknown>> };
    expect(body.entries).toEqual([
      expect.objectContaining({ id: ROW.id, note: "hi", strokes }),
      expect.objectContaining({ id: "d2", note: null, strokes }),
    ]);
    expect(body.entries[0]).not.toHaveProperty("body");
  });

  it("GET falls back to the number of entries when the database sends no count", async () => {
    configure();
    stubFetch({ supabase: () => Promise.resolve(Response.json([ROW])) });
    const res = await route.GET(new Request("http://localhost/api/guestbook"));
    expect(await res.json()).toMatchObject({ total: 1 });
  });

  it("GET answers 502 on a database error", async () => {
    const warn = configure();
    stubFetch({ supabase: () => Promise.resolve(Response.json({ code: "42501", message: "secret detail" }, { status: 401 })) });
    const res = await route.GET(new Request("http://localhost/api/guestbook"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("secret detail");
  });

  it("POST moderates once with Gemini, then inserts, and answers 201 without signer info", async () => {
    configure();
    const mock = stubFetch({
      gemini: () => Promise.resolve(verdict('{"allow":true,"reason":"ok"}')),
      supabase: (_url, init) => {
        expect(String(init?.body)).toContain('"ip":"203.0.113.9"');
        expect(String(init?.body)).not.toContain('"kind"');
        return Promise.resolve(Response.json(ROW, { status: 201 }));
      },
    });
    vi.stubEnv("VERCEL", "1");
    const res = await route.POST(
      new Request("http://localhost/api/guestbook", {
        method: "POST",
        body: JSON.stringify({ name: "Ada", note: "hi" }),
        headers: { "x-forwarded-for": "203.0.113.9", "user-agent": "UA/9" },
      }),
    );
    expect(res.status).toBe(201);
    const text = await res.text();
    expect(text).not.toMatch(/203\.0\.113\.9|UA\/9/);
    expect(JSON.parse(text).entry.number).toBe(4);
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com", "abc.supabase.co"]);
    // Nothing about the signer reaches Google. The SDK calls fetch(new Request(...)), so the body is read from the Request.
    const geminiCall = mock.mock.calls.find(([input]) => urlOf(input).startsWith("https://generativelanguage"))!;
    expect(geminiCall[0]).toBeInstanceOf(Request);
    const sent = await (geminiCall[0] as Request).clone().text();
    expect(sent).toContain("Ada");
    expect(sent).toContain("hi");
    expect(sent).toContain("VISITOR CONTENT START");
    expect(sent).not.toMatch(/203\.0\.113\.9|UA\/9/);
  });

  it("POST aborts a Supabase insert that never answers after 4 s and answers 502", async () => {
    vi.useFakeTimers();
    const warn = configure();
    const mock = stubFetch({
      gemini: () => Promise.resolve(verdict('{"allow":true,"reason":"ok"}')),
      supabase: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    });
    const pending = route.POST(postRequest());
    let status: number | undefined;
    void pending.then((res) => {
      status = res.status;
    });
    await vi.advanceTimersByTimeAsync(3_999);
    expect(status).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(status).toBe(502);
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com", "abc.supabase.co"]);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain(SB_KEY);
  });

  it("GET aborts a Supabase list that never answers after 4 s and answers 502", async () => {
    vi.useFakeTimers();
    configure();
    stubFetch({
      supabase: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    });
    const pending = route.GET(new Request("http://localhost/api/guestbook"));
    await vi.advanceTimersByTimeAsync(4_000);
    const res = await pending;
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
  });

  it("POST answers 422 and stores nothing when the verdict refuses", async () => {
    configure();
    const mock = stubFetch({ gemini: () => Promise.resolve(verdict('{"allow":false,"reason":"hate"}')) });
    const res = await route.POST(postRequest());
    expect(res.status).toBe(422);
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com"]);
  });

  it.each([429, 500])("POST answers 502 with one Gemini fetch and no insert when Gemini returns %i", async (status) => {
    const warn = configure();
    const mock = stubFetch({ gemini: () => Promise.resolve(Response.json({ error: { status: "RESOURCE_EXHAUSTED" } }, { status })) });
    const res = await route.POST(postRequest());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com"]);
    expect(String(warn.mock.calls[0]?.[0])).not.toMatch(/AIza|RESOURCE_EXHAUSTED/);
  });

  it("POST answers 502 at 20 seconds when Gemini never answers, and stores nothing", async () => {
    vi.useFakeTimers();
    configure();
    const mock = stubFetch({ gemini: () => new Promise<Response>(() => {}) });
    const pending = route.POST(postRequest());
    let status: number | undefined;
    void pending.then((res) => {
      status = res.status;
    });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(status).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(status).toBe(502);
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("POST answers 502 on an unparsable verdict", async () => {
    configure();
    const mock = stubFetch({ gemini: () => Promise.resolve(verdict("Sure, that looks fine!")) });
    expect((await route.POST(postRequest())).status).toBe(502);
    expect(hosts(mock)).toEqual(["generativelanguage.googleapis.com"]);
  });

  it("POST answers 400 for a bad body with no call, even unconfigured", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    const mock = stubFetch({});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await route.POST(postRequest({ name: 1 }))).status).toBe(400);
    expect(mock).not.toHaveBeenCalled();
  });

  it.each([
    ["no Gemini key", () => vi.stubEnv("GEMINI_API_KEY", "")],
    ["no Supabase URL", () => vi.stubEnv("SUPABASE_URL", "")],
    ["no Supabase key", () => vi.stubEnv("SUPABASE_SECRET_KEY", "")],
    ["GOOGLE_GENAI_DEBUG set", () => vi.stubEnv("GOOGLE_GENAI_DEBUG", "1")],
  ])("POST answers 503 and makes no call with %s", async (_label, breakIt) => {
    configure();
    breakIt();
    const mock = stubFetch({});
    const res = await route.POST(postRequest());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(mock).not.toHaveBeenCalled();
  });

  it("POST answers 429 to a visitor's second post, with no Gemini call for it", async () => {
    configure();
    vi.stubEnv("VERCEL", "1");
    // Once the first post is stored the table has a row for this address, as the real one would.
    let stored = false;
    const mock = stubFetch({
      gemini: () => Promise.resolve(verdict('{"allow":true,"reason":"ok"}')),
      supabase: () => {
        stored = true;
        return Promise.resolve(Response.json(ROW, { status: 201 }));
      },
      signers: () => Promise.resolve(Response.json(stored ? [{ ip: "198.51.100.77" }] : [])),
    });
    const send = (): Promise<Response> =>
      route.POST(new Request("http://localhost/api/guestbook", { method: "POST", body: JSON.stringify({ name: "A", note: "x" }), headers: { "x-forwarded-for": "198.51.100.77" } }));
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await send()).status);
    expect(statuses).toEqual([201, 429, 429]);
    // The lookup, the moderation call and the insert for the first post; only the lookup for each of the others.
    expect(mock).toHaveBeenCalledTimes(5);
  });

  it("POST answers 429 without Retry-After when the database has a row for this address, however old or hidden, with no Gemini call or insert", async () => {
    configure();
    const mock = stubFetch({ signers: () => Promise.resolve(Response.json([{ ip: "198.51.100.200" }])) });
    const res = await route.POST(
      new Request("http://localhost/api/guestbook", { method: "POST", body: JSON.stringify({ name: "A", note: "x" }), headers: { "x-forwarded-for": "198.51.100.200" } }),
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    expect(res.headers.get("Retry-After")).toBeNull();
    expect(hosts(mock)).toEqual([]);
    expect(mock).toHaveBeenCalledTimes(1);
    const lookup = new URL(urlOf(mock.mock.calls[0]![0]));
    expect(lookup.searchParams.get("ip")).toBe("ilike.%198.51.100.200%");
    expect(lookup.search).not.toMatch(/created_at=gte|hidden|kind/);
  });

  it("POST lets a visitor post again once their row is gone from the table", async () => {
    configure();
    stubFetch({
      gemini: () => Promise.resolve(verdict('{"allow":true,"reason":"ok"}')),
      supabase: () => Promise.resolve(Response.json(ROW, { status: 201 })),
      signers: () => Promise.resolve(Response.json([])),
    });
    const send = (): Promise<Response> =>
      route.POST(new Request("http://localhost/api/guestbook", { method: "POST", body: JSON.stringify({ name: "A", note: "x" }), headers: { "x-forwarded-for": "198.51.100.90" } }));
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(201);
  });

  it("POST answers 502 and makes no Gemini call when the already-signed lookup fails", async () => {
    configure();
    const mock = stubFetch({ signers: () => Promise.resolve(Response.json({ code: "42501", message: "detail" }, { status: 401 })) });
    expect((await route.POST(postRequest())).status).toBe(502);
    expect(hosts(mock)).toEqual([]);
  });
});

describe("route construction", () => {
  it("reads no process.env directly and only the shared Gemini module builds the client", () => {
    const src = readFileSync("app/api/guestbook/route.ts", "utf8");
    expect(src).not.toContain("process.env");
    expect(src).not.toContain("GoogleGenAI");
  });

  it("keeps the daily cron on GET /api/guestbook", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: Array<{ path: string; schedule: string }> };
    expect(config.crons).toEqual([{ path: "/api/guestbook", schedule: "0 6 * * *" }]);
  });
});
