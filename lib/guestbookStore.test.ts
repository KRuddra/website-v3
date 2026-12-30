import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GEMINI_TIMEOUT_MS } from "./geminiInteractions";
import { REQUEST_TIMEOUT_MS } from "./guestbookRemote";
import { createSupabaseStore, createTimedFetch, GuestbookStoreError, LIST_LIMIT, PUBLIC_COLUMNS, rowToCandidate, CANDIDATES_LIMIT, SUPABASE_TIMEOUT_MS } from "./guestbookStore";
import type { GuestbookSigner } from "./guestbookSigner";

type Result = { data: unknown; error: { code?: string } | null; count?: number | null };

/** Records the query chain; awaiting the chain answers with `result`, as the real builder does. */
function fakeClient(result: Result) {
  const calls: Array<[string, unknown[]]> = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["from", "select", "eq", "ilike", "or", "order", "insert", "limit", "single", "retry"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return chain;
    };
  }
  chain.then = (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject);
  return { client: chain as unknown as SupabaseClient, calls };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: "a1",
  number: 7,
  name: "Ada",
  note: "hello",
  strokes: null,
  created_at: "2026-12-01T10:00:00.123456+00:00",
  ...over,
});

const signer: GuestbookSigner = { ip: "1.2.3.4", country: "CA", region: "ON", city: "Waterloo", userAgent: "UA", referer: null, acceptLanguage: "en" };

describe("list", () => {
  it("queries visible rows, newest first, capped at LIST_LIMIT, public columns only, with an exact count and no retries", async () => {
    const { client, calls } = fakeClient({ data: [], error: null, count: 0 });
    await createSupabaseStore(client).list();
    expect(calls).toEqual([
      ["from", ["guestbook_entries"]],
      ["select", [PUBLIC_COLUMNS, { count: "exact" }]],
      ["eq", ["hidden", false]],
      ["order", ["created_at", { ascending: false }]],
      ["limit", [LIST_LIMIT]],
      ["retry", [false]],
    ]);
    expect(PUBLIC_COLUMNS).not.toMatch(/ip|user_agent|referer|country|city|region|accept|hidden/);
  });

  it("maps rows to entries with an ISO date and drops bad rows", async () => {
    const drawing = row({ id: "d1", number: 8, note: null, strokes: [{ pen: "red", size: 1, points: [1, 2] }] });
    const bad = [row({ id: "b1", note: 5 }), row({ id: "b2", note: null }), row({ id: "b3", number: "x" }), row({ id: "b4", note: null, strokes: [{ pen: "teal", size: 1, points: [1, 2] }] }), null, 5];
    const { client } = fakeClient({ data: [row(), ...bad, drawing], error: null });
    const { entries } = await createSupabaseStore(client).list();
    expect(entries.map((e) => e.id)).toEqual(["a1", "d1"]);
    expect(entries[0]).toEqual({ id: "a1", number: 7, name: "Ada", createdAt: "2026-12-01T10:00:00.123Z", note: "hello", strokes: null });
    expect(entries[1]).toMatchObject({ note: null, strokes: [{ pen: "red", size: 1, points: [1, 2] }] });
  });

  it("accepts a row that holds both a note and a drawing, and skips a row that holds neither", async () => {
    const strokes = [{ pen: "red", size: 1, points: [1, 2] }];
    const { client } = fakeClient({ data: [row({ id: "both", strokes }), row({ id: "none", note: null, strokes: null })], error: null });
    const { entries } = await createSupabaseStore(client).list();
    expect(entries).toEqual([expect.objectContaining({ id: "both", note: "hello", strokes })]);
  });

  it("reads a row saved before sizes existed as thin, and a row with sizes and the eraser as saved", async () => {
    const old = row({ id: "old", note: null, strokes: [{ pen: "red", points: [1, 2, 30, 40] }] });
    const sized = row({ id: "new", note: null, strokes: [{ pen: "purple", size: 3, points: [1, 2] }, { pen: "eraser", size: 2, points: [1, 2, 30, 40] }] });
    const { client } = fakeClient({ data: [old, sized], error: null });
    const { entries } = await createSupabaseStore(client).list();
    expect(entries[0]!.strokes).toEqual([{ pen: "red", size: 1, points: [1, 2, 30, 40] }]);
    expect(entries[1]!.strokes).toEqual([
      { pen: "purple", size: 3, points: [1, 2] },
      { pen: "eraser", size: 2, points: [1, 2, 30, 40] },
    ]);
  });

  it("does not select a kind column", () => {
    expect(PUBLIC_COLUMNS.split(", ")).toEqual(["id", "number", "name", "note", "strokes", "created_at"]);
  });

  it("returns the exact count as the total, which can exceed the rows returned", async () => {
    const { client } = fakeClient({ data: [row()], error: null, count: 412 });
    expect(await createSupabaseStore(client).list()).toMatchObject({ total: 412, entries: [{ id: "a1" }] });
  });

  it.each([["null", null], ["undefined", undefined], ["negative", -1], ["fractional", 1.5]])("uses the number of entries when the count is %s", async (_label, count) => {
    const { client } = fakeClient({ data: [row(), row({ id: "a2" })], error: null, count: count as number | null });
    expect((await createSupabaseStore(client).list()).total).toBe(2);
  });

  it("throws a store error on a database error, without row content, and says nothing was stored", async () => {
    const { client } = fakeClient({ data: null, error: { code: "42501" } });
    const error = await createSupabaseStore(client).list().catch((e: unknown) => e);
    expect(error).toEqual(new GuestbookStoreError("list failed 42501", "no"));
    expect((error as GuestbookStoreError).stored).toBe("no");
    // A read that was aborted wrote nothing either.
    const aborted = fakeClient({ data: null, error: { code: "" } });
    expect(await createSupabaseStore(aborted.client).list().catch((e: unknown) => e)).toMatchObject({ stored: "no" });
  });

  it("throws when data is not an array", async () => {
    const { client } = fakeClient({ data: {}, error: null });
    await expect(createSupabaseStore(client).list()).rejects.toThrow(GuestbookStoreError);
  });
});

describe("insert", () => {
  it("inserts the draft with the signer, selects the public columns and returns the mapped row", async () => {
    const { client, calls } = fakeClient({ data: row(), error: null });
    const entry = await createSupabaseStore(client).insert({ name: "Ada", note: "hello", strokes: [] }, signer);
    expect(entry.number).toBe(7);
    expect(calls.map(([n]) => n)).toEqual(["from", "insert", "select", "single"]);
    expect(calls[1]![1][0]).toEqual({
      name: "Ada", note: "hello", strokes: null,
      ip: "1.2.3.4", country: "CA", region: "ON", city: "Waterloo", user_agent: "UA", referer: null, accept_language: "en",
    });
    expect(calls[2]![1]).toEqual([PUBLIC_COLUMNS]);
  });

  it("stores a drawing's strokes and a null note, with no kind", async () => {
    const strokes = [{ pen: "blue" as const, size: 1 as const, points: [1, 2] }];
    const { client, calls } = fakeClient({ data: row({ note: null, strokes }), error: null });
    await createSupabaseStore(client).insert({ name: "Ada", note: "", strokes }, signer);
    expect(calls[1]![1][0]).toMatchObject({ note: null, strokes });
    expect(calls[1]![1][0]).not.toHaveProperty("kind");
  });

  it("stores sizes and eraser strokes inside the same jsonb, with no new column", async () => {
    const strokes = [{ pen: "orange" as const, size: 3 as const, points: [1, 2] }, { pen: "eraser" as const, size: 1 as const, points: [1, 2, 9, 9] }];
    const { client, calls } = fakeClient({ data: row({ note: null, strokes }), error: null });
    await createSupabaseStore(client).insert({ name: "Ada", note: "", strokes }, signer);
    expect(Object.keys(calls[1]![1][0] as Record<string, unknown>).sort()).toEqual(
      ["accept_language", "city", "country", "ip", "name", "note", "referer", "region", "strokes", "user_agent"],
    );
    expect(calls[1]![1][0]).toMatchObject({ strokes });
  });

  it("stores no drawing (null) for an empty strokes list", async () => {
    const { client, calls } = fakeClient({ data: row({ strokes: null }), error: null });
    await createSupabaseStore(client).insert({ name: "Ada", note: "hello", strokes: [] }, signer);
    expect(calls[1]![1][0]).toMatchObject({ note: "hello", strokes: null });
  });

  it("stores a note and a drawing together, with no kind", async () => {
    const strokes = [{ pen: "blue" as const, size: 1 as const, points: [1, 2] }];
    const { client, calls } = fakeClient({ data: row({ strokes }), error: null });
    const entry = await createSupabaseStore(client).insert({ name: "Ada", note: "hello", strokes }, signer);
    expect(calls[1]![1][0]).toMatchObject({ note: "hello", strokes });
    expect(calls[1]![1][0]).not.toHaveProperty("kind");
    expect(entry).toMatchObject({ note: "hello", strokes });
  });

  const draft = { name: "A", note: "x", strokes: [] };
  const insertError = (result: Result) => createSupabaseStore(fakeClient(result).client).insert(draft, signer).catch((e: unknown) => e as GuestbookStoreError);

  it("says the row was not stored when the database reported an error code", async () => {
    const error = await insertError({ data: null, error: { code: "23514" } });
    expect(error).toBeInstanceOf(GuestbookStoreError);
    expect(error).toMatchObject({ message: "insert failed 23514", stored: "no" });
    expect(await insertError({ data: null, error: { code: "PGRST301" } })).toMatchObject({ stored: "no" });
  });

  it("says it is unknown whether the row was stored on an abort, timeout or network error (no code)", async () => {
    // postgrest-js reports an aborted or failed fetch with an empty code.
    expect(await insertError({ data: null, error: { code: "" } })).toMatchObject({ message: "insert failed", stored: "unknown" });
    expect(await insertError({ data: null, error: {} })).toMatchObject({ stored: "unknown" });
  });

  it("says it is unknown whether the row was stored when the answer is unreadable", async () => {
    expect(await insertError({ data: { id: "" }, error: null })).toMatchObject({ message: "insert returned an unreadable row", stored: "unknown" });
  });
});

describe("hasSigned", () => {
  it("looks an IPv4 address up with one ILIKE on ip: no time window, no hidden filter, newest first, capped, no retries", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    await createSupabaseStore(client).hasSigned("1.2.3.4");
    expect(calls).toEqual([
      ["from", ["guestbook_entries"]],
      ["select", ["ip"]],
      ["ilike", ["ip", "%1.2.3.4%"]],
      ["order", ["created_at", { ascending: false }]],
      ["limit", [CANDIDATES_LIMIT]],
      ["retry", [false]],
    ]);
    expect(CANDIDATES_LIMIT).toBe(1000);
    expect(calls.some(([name, args]) => name === "gte" || args.includes("hidden") || args.includes("created_at") && name !== "order")).toBe(false);
  });

  it("normalises the address first: a mapped, bracketed or ported spelling looks up the plain IPv4", async () => {
    for (const spelling of ["::ffff:1.2.3.4", "[::ffff:1.2.3.4]", "1.2.3.4:8080", "[1.2.3.4]"]) {
      const { client, calls } = fakeClient({ data: [], error: null });
      await createSupabaseStore(client).hasSigned(spelling);
      expect(calls).toContainEqual(["ilike", ["ip", "%1.2.3.4%"]]);
    }
  });

  it("answers true for a stored row of the same address, in any spelling, and false for one that only contains it", async () => {
    const answer = (ips: string[]) => createSupabaseStore(fakeClient({ data: ips.map((ip) => ({ ip })), error: null }).client).hasSigned("1.2.3.4");
    expect(await answer(["1.2.3.4"])).toBe(true);
    expect(await answer(["9.9.9.9", "::ffff:1.2.3.4"])).toBe(true);
    expect(await answer(["[::FFFF:1.2.3.4]:443"])).toBe(true);
    expect(await answer(["11.2.3.45", "1.2.3.40"])).toBe(false);
    expect(await answer([])).toBe(false);
  });

  it("looks an IPv6 address up by the first hextet, with leading-zero and bracket spellings, case-insensitively", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    await createSupabaseStore(client).hasSigned("2001:db8:1:2:aaaa::1");
    expect(calls.map(([name]) => name)).toEqual(["from", "select", "or", "order", "limit", "retry"]);
    expect(calls[2]).toEqual(["or", ['ip.ilike."2001:%",ip.ilike."[2001:%"']]);
  });

  it("pads a short first hextet with up to three zeros, so 0db8: is found for db8", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    await createSupabaseStore(client).hasSigned("db8:0:0:1::5");
    expect(calls[2]).toEqual([
      "or",
      ['ip.ilike."db8:%",ip.ilike."[db8:%",ip.ilike."0db8:%",ip.ilike."[0db8:%"'],
    ]);
  });

  it("also fetches addresses that start with :: when the first hextet is 0", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    await createSupabaseStore(client).hasSigned("::1");
    const filter = (calls[2]![1] as string[])[0]!;
    expect(filter.split(",")).toEqual([
      'ip.ilike."0:%"', 'ip.ilike."[0:%"', 'ip.ilike."00:%"', 'ip.ilike."[00:%"', 'ip.ilike."000:%"', 'ip.ilike."[000:%"', 'ip.ilike."0000:%"', 'ip.ilike."[0000:%"', 'ip.ilike.":%"', 'ip.ilike."[:%"',
    ]);
  });

  it("confirms IPv6 candidates by /64 in code: same /64 in any spelling counts, another /64 does not", async () => {
    const answer = (ips: string[]) => createSupabaseStore(fakeClient({ data: ips.map((ip) => ({ ip })), error: null }).client).hasSigned("2001:db8:1:2:bbbb::9");
    expect(await answer(["2001:DB8:1:2:aaaa::1"])).toBe(true);
    expect(await answer(["2001:0db8:0001:0002::"])).toBe(true);
    expect(await answer(["[2001:db8:1:2::7]:443"])).toBe(true);
    expect(await answer(["2001:db8:1:3::1", "2001:db8:1:20::1"])).toBe(false);
  });

  it("matches a stored :: address against a visitor whose key starts with a 0 hextet", async () => {
    const answer = (ips: string[]) => createSupabaseStore(fakeClient({ data: ips.map((ip) => ({ ip })), error: null }).client).hasSigned("::7");
    expect(await answer(["::1"])).toBe(true);
    expect(await answer(["0:0:0:0:5::"])).toBe(true);
    expect(await answer(["::5:6:7:8"])).toBe(true);
    expect(await answer(["0:0:0:1::"])).toBe(false);
  });

  it("refuses, without any query, a value that is not a valid IP", async () => {
    for (const bad of ["local", "", "%", "1.2.3.4' or 1=1", "999.1.1.1", "a_b:c::", "not-an-ip"]) {
      const { client, calls } = fakeClient({ data: [], error: null });
      await expect(createSupabaseStore(client).hasSigned(bad)).rejects.toBeInstanceOf(GuestbookStoreError);
      expect(calls).toEqual([]);
    }
  });

  it("throws a store error that says nothing was stored when the query fails or answers badly", async () => {
    const failed = fakeClient({ data: null, error: { code: "" } });
    expect(await createSupabaseStore(failed.client).hasSigned("1.2.3.4").catch((e: unknown) => e)).toMatchObject({ stored: "no" });
    const odd = fakeClient({ data: {}, error: null });
    await expect(createSupabaseStore(odd.client).hasSigned("1.2.3.4")).rejects.toBeInstanceOf(GuestbookStoreError);
  });

  it("ignores rows with no usable ip", async () => {
    const { client } = fakeClient({ data: [{ ip: null }, {}, null, 5, { ip: 7 }], error: null });
    expect(await createSupabaseStore(client).hasSigned("1.2.3.4")).toBe(false);
  });
});

describe("rowToCandidate", () => {
  it("passes a non-object on as null", () => {
    expect(rowToCandidate("x")).toBeNull();
  });
});

describe("Supabase timeout", () => {
  afterEach(() => vi.useRealTimers());

  /** A fetch that never answers but honours its signal. */
  const hanging = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }),
  );

  it("lists at most 200", () => {
    expect(LIST_LIMIT).toBe(200);
  });

  it("keeps moderation plus the two database calls under the browser's abort", () => {
    expect(SUPABASE_TIMEOUT_MS).toBe(4_000);
    // The already-signed lookup, the moderation call, then the insert: each database call is one fetch (see the next tests).
    expect(GEMINI_TIMEOUT_MS + 2 * SUPABASE_TIMEOUT_MS).toBeLessThan(REQUEST_TIMEOUT_MS);
  });

  describe("with the real postgrest client, a 503 is not retried", () => {
    const unavailable = () => vi.fn(() => Promise.resolve(new Response("{}", { status: 503, headers: { "Retry-After": "0" } })));
    const realClient = (fetchStub: typeof fetch) =>
      createClient("https://x.supabase.co", "sb_secret_test", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchStub } });

    it("makes one fetch for hasSigned (IPv4 and IPv6) and one for list, so the 4 s abort bounds each whole query", async () => {
      const stub = unavailable();
      const store = createSupabaseStore(realClient(stub as unknown as typeof fetch));
      await expect(store.hasSigned("1.2.3.4")).rejects.toBeInstanceOf(GuestbookStoreError);
      expect(stub).toHaveBeenCalledTimes(1);
      await expect(store.hasSigned("2001:db8:1:2::1")).rejects.toBeInstanceOf(GuestbookStoreError);
      expect(stub).toHaveBeenCalledTimes(2);
      await expect(store.list()).rejects.toBeInstanceOf(GuestbookStoreError);
      expect(stub).toHaveBeenCalledTimes(3);
    });

    it("sends the PostgREST filters as written: ip=ilike for IPv4, ip.ilike entries in one or=(...) for IPv6, no hidden and no time filter", async () => {
      const stub = vi.fn(() => Promise.resolve(Response.json([])));
      const store = createSupabaseStore(realClient(stub as unknown as typeof fetch));
      await store.hasSigned("1.2.3.4");
      await store.hasSigned("2001:db8:1:2::1");
      const urls = stub.mock.calls.map((call) => new URL(String((call as unknown[])[0])));
      expect(urls[0]!.searchParams.get("ip")).toBe("ilike.%1.2.3.4%");
      expect(urls[0]!.searchParams.get("select")).toBe("ip");
      expect(urls[1]!.searchParams.get("or")).toBe('(ip.ilike."2001:%",ip.ilike."[2001:%")');
      for (const url of urls) {
        expect(url.searchParams.get("order")).toBe("created_at.desc");
        expect(url.searchParams.get("limit")).toBe("1000");
        expect(url.search).not.toMatch(/hidden|gte|lte|created_at=/);
      }
    });

    it("control: the same query without .retry(false) is retried by the library, which is what this guards against", async () => {
      const stub = unavailable();
      await realClient(stub as unknown as typeof fetch).from("guestbook_entries").select("id").limit(1);
      expect(stub.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it("aborts a request that never answers after 4 s", async () => {
    vi.useFakeTimers();
    const timed = createTimedFetch(SUPABASE_TIMEOUT_MS, hanging);
    const outcome = timed("https://x.supabase.co/rest/v1/t").then(
      () => "answered",
      (error: unknown) => (error instanceof DOMException ? error.name : "other"),
    );
    await vi.advanceTimersByTimeAsync(3_999);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toBe("AbortError");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts a body that stalls after the headers", async () => {
    vi.useFakeTimers();
    const stalled = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    });
    const outcome = createTimedFetch(4_000, stalled)("https://x.supabase.co/rest/v1/t").then(
      () => "answered",
      () => "aborted",
    );
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await outcome).toBe("aborted");
  });

  it("also aborts when the caller's own signal aborts, and clears its timer on success", async () => {
    vi.useFakeTimers();
    const own = new AbortController();
    const outcome = createTimedFetch(4_000, hanging)("https://x/", { signal: own.signal }).then(
      () => "answered",
      () => "aborted",
    );
    own.abort();
    expect(await outcome).toBe("aborted");
    const ok = createTimedFetch(4_000, vi.fn(() => Promise.resolve(Response.json({ a: 1 }))));
    expect(await (await ok("https://x/")).json()).toEqual({ a: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("returns the response whole: status, headers and body, and a null-body status as such", async () => {
    const copy = await createTimedFetch(4_000, vi.fn(() => Promise.resolve(Response.json([1, 2], { status: 201, headers: { "x-k": "v" } }))))("https://x/");
    expect(copy.status).toBe(201);
    expect(copy.headers.get("x-k")).toBe("v");
    expect(await copy.json()).toEqual([1, 2]);
    const none = await createTimedFetch(4_000, vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))))("https://x/");
    expect(none.status).toBe(204);
  });
});
