import { afterEach, describe, expect, it, vi } from "vitest";
import type { EntryDraft } from "@/types/guestbook";
import { createRemoteGuestbook, REQUEST_TIMEOUT_MS } from "./guestbookRemote";

const ENTRY = { id: "e1", number: 1, name: "Ada", createdAt: "2026-12-01T00:00:00.000Z", note: "hi", strokes: null };
const draft: EntryDraft = { name: "Ada", note: "hi", strokes: [] };
const reply = (status: number, body: unknown): Promise<Response> => Promise.resolve(Response.json(body, { status }));

afterEach(() => vi.useRealTimers());

describe("list timing", () => {
  it("aborts a body that stalls after the headers, inside the 30 s window", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    });
    const pending = createRemoteGuestbook(fetchMock as unknown as typeof fetch).list();
    const settled = pending.then(
      () => "resolved",
      (error: unknown) => (error instanceof Error ? error.name : "error"),
    );
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    // readJson maps the aborted read to null, which list reports as a missing array.
    expect(await settled).toBe("GuestbookLoadError");
  });

  it("clears its timer once the list is read", async () => {
    vi.useFakeTimers();
    await createRemoteGuestbook(vi.fn(() => reply(200, { entries: [] }))).list();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("list", () => {
  it("GETs /api/guestbook and returns the raw entries with the server's total", async () => {
    const fetchMock = vi.fn(() => reply(200, { entries: [ENTRY, { junk: true }], total: 340 }));
    expect(await createRemoteGuestbook(fetchMock).list()).toEqual({ entries: [ENTRY, { junk: true }], total: 340 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/guestbook");
    expect(init.method).toBeUndefined();
  });

  it.each([
    ["missing", undefined],
    ["negative", -3],
    ["fractional", 1.5],
    ["a string", "7"],
    ["null", null],
  ])("uses the number of entries when the total is %s", async (_label, total) => {
    const fetchMock = vi.fn(() => reply(200, { entries: [ENTRY, ENTRY], total }));
    expect(await createRemoteGuestbook(fetchMock).list()).toMatchObject({ total: 2 });
  });

  it("accepts a total of zero", async () => {
    expect(await createRemoteGuestbook(vi.fn(() => reply(200, { entries: [], total: 0 }))).list()).toEqual({ entries: [], total: 0 });
  });

  it.each([
    ["503", () => reply(503, { error: "not_configured" })],
    ["502", () => reply(502, { error: "upstream" })],
    ["no entries key", () => reply(200, {})],
    ["entries not an array", () => reply(200, { entries: "x" })],
    ["not JSON", () => Promise.resolve(new Response("<html>", { status: 200 }))],
    ["network error", () => Promise.reject(new TypeError("offline"))],
  ])("rejects on %s", async (_label, impl) => {
    await expect(createRemoteGuestbook(vi.fn(impl)).list()).rejects.toThrow();
  });

  it("aborts after 30 seconds", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    const pending = createRemoteGuestbook(fetchMock as unknown as typeof fetch).list();
    const caught = pending.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await caught).toBeInstanceOf(DOMException);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("post", () => {
  it("POSTs the draft as JSON and maps 201 to posted", async () => {
    const fetchMock = vi.fn(() => reply(201, { entry: ENTRY }));
    const result = await createRemoteGuestbook(fetchMock).post(draft);
    expect(result).toEqual({ status: "posted", entry: ENTRY });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/guestbook");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify(draft));
  });

  it.each([
    [422, "rejected"],
    [429, "rate_limited"],
    [400, "failed"],
    [500, "failed"],
    [502, "failed"],
    [503, "failed"],
    [200, "failed"],
  ])("maps %i to %s", async (status, expected) => {
    const result = await createRemoteGuestbook(vi.fn(() => reply(status, { error: "x" }))).post(draft);
    expect(result).toEqual({ status: expected });
  });

  it("maps a 429 whose body says already_signed to already_signed, and any other 429 to rate_limited", async () => {
    const post = (body: unknown) => createRemoteGuestbook(vi.fn(() => reply(429, body))).post(draft);
    expect(await post({ error: "rate_limited", reason: "already_signed" })).toEqual({ status: "already_signed" });
    expect(await post({ error: "rate_limited" })).toEqual({ status: "rate_limited" });
    expect(await post({ error: "rate_limited", reason: "other" })).toEqual({ status: "rate_limited" });
    expect(await post(null)).toEqual({ status: "rate_limited" });
    const notJson = vi.fn(() => Promise.resolve(new Response("slow down", { status: 429 })));
    expect(await createRemoteGuestbook(notJson).post(draft)).toEqual({ status: "rate_limited" });
  });

  it("treats a 201 with a bad entry or a bad body as failed", async () => {
    expect(await createRemoteGuestbook(vi.fn(() => reply(201, { entry: { id: "" } }))).post(draft)).toEqual({ status: "failed" });
    expect(await createRemoteGuestbook(vi.fn(() => Promise.resolve(new Response("x", { status: 201 })))).post(draft)).toEqual({ status: "failed" });
  });

  it("maps a network error to failed", async () => {
    expect(await createRemoteGuestbook(vi.fn(() => Promise.reject(new TypeError("offline")))).post(draft)).toEqual({ status: "failed" });
  });

  it("aborts after 30 seconds and answers failed", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    const pending = createRemoteGuestbook(fetchMock as unknown as typeof fetch).post(draft);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await pending).toEqual({ status: "failed" });
  });
});

describe("default fetch", () => {
  it("uses the global fetch at call time", async () => {
    const fetchMock = vi.fn(() => reply(200, { entries: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const client = createRemoteGuestbook();
    await client.list();
    vi.unstubAllGlobals();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
