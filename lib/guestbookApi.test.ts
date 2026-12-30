import { createDailyPass } from "./dailyPass";
import type { DailyPass } from "./dailyPass";
import { describe, expect, it, vi } from "vitest";
import type { EntryDraft, GuestbookEntry } from "@/types/guestbook";
import { createRateLimiter } from "./chatRateLimit";
import type { RateLimiter } from "./chatRateLimit";
import { ChatTimeoutError, visitorKey } from "./claudeChatApi";
import { capEntriesBySize, createGuestbookHandlers, MAX_BODY_BYTES, MAX_LIST_RESPONSE_BYTES } from "./guestbookApi";
import { CANVAS_HEIGHT, CANVAS_WIDTH, MAX_POINTS_PER_DRAWING, MAX_POINTS_PER_STROKE, MAX_STROKES, NAME_MAX } from "./guestbookLimits";
import type { GuestbookHandlerDeps } from "./guestbookApi";
import type { Moderator } from "./guestbookModeration";
import { GuestbookStoreError } from "./guestbookStore";
import type { GuestbookStore } from "./guestbookStore";
import type { GuestbookSigner } from "./guestbookSigner";

const ENTRY: GuestbookEntry = { id: "e1", number: 1, name: "Ada", createdAt: "2026-12-01T00:00:00.000Z", note: "hi", strokes: null };
const SECRET = "sb_secret_SuperSecretValue123";

function setup(over: Partial<GuestbookHandlerDeps> = {}) {
  // The fake table: `rows` holds the stored `ip` text of each row, so a test can add a row (hidden or old: the
  // real lookup has no filter on either) or delete one, and `hasSigned` answers as the real store does.
  const rows: Array<string | null> = [];
  const insert = vi.fn<(d: EntryDraft, s: GuestbookSigner) => Promise<GuestbookEntry>>(async (_draft, signer) => {
    rows.push(signer.ip);
    return ENTRY;
  });
  const list = vi.fn<GuestbookStore["list"]>(async () => ({ entries: [ENTRY], total: 1 }));
  const hasSigned = vi.fn<GuestbookStore["hasSigned"]>(async (ip) => rows.some((stored) => stored !== null && visitorKey(stored) === visitorKey(ip)));
  const store: GuestbookStore = { list, insert, hasSigned };
  const moderate = vi.fn<Moderator>(async () => ({ allow: true, reason: "ok" }));
  const check = vi.fn<RateLimiter["check"]>(() => ({ allowed: true }));
  const logs: string[] = [];
  const deps: GuestbookHandlerDeps = {
    store,
    moderate,
    moderationOffReason: "no Gemini API key",
    limiter: { check },
    dailyPass: createDailyPass(),
    now: () => 1_000,
    log: (l) => logs.push(l),
    trustForwardedFor: true,
    secrets: [SECRET],
    ...over,
  };
  return { ...createGuestbookHandlers(deps), insert, list, hasSigned, rows, moderate, check, logs };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return new Request("http://localhost/api/guestbook", { method: "POST", body: raw, headers: { "x-forwarded-for": "203.0.113.9", ...headers } });
}

const getRequest = (): Request => new Request("http://localhost/api/guestbook");
const STROKES = [{ pen: "red", size: 1, points: [1, 2, 30, 40] }];
const note = { name: "Ada", note: "hi" };
const drawing = { name: "Ada", strokes: STROKES };
const both = { name: "Ada", note: "hi", strokes: STROKES };

describe("POST statuses", () => {
  it("201 with the entry, no-store", async () => {
    const { post: handle } = setup();
    const res = await handle(post(note));
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ entry: ENTRY });
  });

  it("accepts a note alone, a drawing alone, and both, moderating and storing one draft each", async () => {
    const { post: handle, moderate, insert } = setup();
    expect((await handle(post(note, { "x-forwarded-for": "1.1.1.1" }))).status).toBe(201);
    expect((await handle(post(drawing, { "x-forwarded-for": "1.1.1.2" }))).status).toBe(201);
    expect((await handle(post(both, { "x-forwarded-for": "1.1.1.3" }))).status).toBe(201);
    const drafts = [
      { name: "Ada", note: "hi", strokes: [] },
      { name: "Ada", note: "", strokes: STROKES },
      { name: "Ada", note: "hi", strokes: STROKES },
    ];
    expect(moderate.mock.calls.map((c) => c[0])).toEqual(drafts);
    expect(insert.mock.calls.map((c) => c[0])).toEqual(drafts);
  });

  it("treats a stroke with no size, as an older client sends it, as size 1", async () => {
    const { post: handle, moderate, insert } = setup();
    expect((await handle(post({ name: "Ada", strokes: [{ pen: "red", points: [1, 2, 30, 40] }] }))).status).toBe(201);
    const expected = { name: "Ada", note: "", strokes: [{ pen: "red", size: 1, points: [1, 2, 30, 40] }] };
    expect(moderate.mock.calls[0]![0]).toEqual(expected);
    expect(insert.mock.calls[0]![0]).toEqual(expected);
  });

  it("keeps the size and the eraser through to moderation and the store", async () => {
    const { post: handle, moderate, insert } = setup();
    const strokes = [
      { pen: "purple", size: 3, points: [1, 2, 30, 40] },
      { pen: "eraser", size: 2, points: [5, 5, 60, 60] },
    ];
    expect((await handle(post({ name: "Ada", strokes }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0].strokes).toEqual(strokes);
    expect(insert.mock.calls[0]![0].strokes).toEqual(strokes);
  });

  it("stores no drawing, and moderates none, for eraser strokes beside a note", async () => {
    const { post: handle, moderate, insert } = setup();
    const strokes = [{ pen: "eraser", size: 1, points: [1, 2, 30, 40] }];
    expect((await handle(post({ name: "Ada", note: "hi", strokes }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0]).toEqual({ name: "Ada", note: "hi", strokes: [] });
    expect(insert.mock.calls[0]![0]).toEqual({ name: "Ada", note: "hi", strokes: [] });
  });

  it("treats a drawing whose ink is entirely wiped by its own eraser as no drawing, beside a note", async () => {
    const { post: handle, moderate, insert } = setup();
    const strokes = [
      { pen: "black", size: 1, points: [300, 300, 400, 300] },
      { pen: "eraser", size: 3, points: [250, 300, 300, 300, 400, 300, 450, 300] },
    ];
    expect((await handle(post({ name: "Ada", note: "hi", strokes }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0]).toEqual({ name: "Ada", note: "hi", strokes: [] });
    expect(insert.mock.calls[0]![0]).toEqual({ name: "Ada", note: "hi", strokes: [] });
  });

  it("accepts a null note or null strokes, and ignores unknown fields", async () => {
    const { post: handle, insert } = setup();
    expect((await handle(post({ name: "Ada", note: null, strokes: STROKES, kind: "drawing", body: { kind: "note" }, extra: 1 }))).status).toBe(201);
    expect(insert.mock.calls[0]![0]).toEqual({ name: "Ada", note: "", strokes: STROKES });
    expect((await handle(post({ name: "Ada", note: "hi", strokes: null }, { "x-forwarded-for": "9.9.9.9" }))).status).toBe(201);
  });

  it("treats a whitespace-only or invisible-only note beside a drawing as absent, not an error", async () => {
    const { post: handle, moderate, insert } = setup();
    expect((await handle(post({ name: "Ada", note: "  \n \u200B\u200D ", strokes: STROKES }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0].note).toBe("");
    expect(insert.mock.calls[0]![0]).toEqual({ name: "Ada", note: "", strokes: STROKES });
  });

  it("answers 201 with the entry carrying both note and strokes, either of which may be null", async () => {
    const { post: handle, insert } = setup();
    insert.mockResolvedValueOnce({ ...ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: [1, 2] }] });
    const body = (await (await handle(post(drawing))).json()) as { entry: Record<string, unknown> };
    expect(body.entry).toHaveProperty("note", null);
    expect(body.entry).toHaveProperty("strokes");
    expect(body.entry).not.toHaveProperty("body");
    expect(body.entry).not.toHaveProperty("kind");
  });

  it.each([
    ["not JSON", "{nope"],
    ["empty", ""],
    ["array", []],
    ["no name", { note: "hi" }],
    ["name not a string", { name: 5, note: "hi" }],
    ["neither note nor strokes", { name: "A" }],
    ["null note and null strokes", { name: "A", note: null, strokes: null }],
    ["empty note and no strokes", { name: "A", note: "", strokes: [] }],
    ["whitespace-only note", { name: "A", note: "  \n " }],
    ["invisible-only note", { name: "A", note: "\u200B\u200D" }],
    ["note not a string", { name: "A", note: 5 }],
    ["strokes not an array", { name: "A", strokes: {} }],
    ["bad pen", { name: "A", strokes: [{ pen: "teal", size: 1, points: [1, 2] }] }],
    ["an unknown size", { name: "A", strokes: [{ pen: "red", size: 4, points: [1, 2] }] }],
    ["a size of zero", { name: "A", strokes: [{ pen: "red", size: 0, points: [1, 2] }] }],
    ["a string size", { name: "A", strokes: [{ pen: "red", size: "2", points: [1, 2] }] }],
    ["a null size", { name: "A", strokes: [{ pen: "red", size: null, points: [1, 2] }] }],
    ["eraser strokes alone and no note", { name: "A", strokes: [{ pen: "eraser", size: 2, points: [1, 2, 30, 40] }] }],
    [
      "ink entirely wiped by its eraser and no note",
      {
        name: "A",
        strokes: [
          { pen: "black", size: 1, points: [300, 300, 400, 300] },
          { pen: "eraser", size: 3, points: [250, 300, 300, 300, 400, 300, 450, 300] },
        ],
      },
    ],
    ["odd points", { name: "A", strokes: [{ pen: "red", size: 1, points: [1, 2, 3] }] }],
    ["point off canvas", { name: "A", strokes: [{ pen: "red", size: 1, points: [1, 2000] }] }],
    ["float point", { name: "A", strokes: [{ pen: "red", size: 1, points: [1.5, 2] }] }],
    ["string point", { name: "A", strokes: [{ pen: "red", size: 1, points: ["1", 2] }] }],
    ["a bad stroke beside a good note", { name: "A", note: "hi", strokes: [{ pen: "teal", size: 1, points: [1, 2] }] }],
    ["the old body shape alone", { name: "A", body: { kind: "note", text: "hi" } }],
  ])("400 for %s, before anything else", async (_label, body) => {
    const { post: handle, check, moderate, insert } = setup({ store: undefined, moderate: undefined });
    const res = await handle(post(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request" });
    expect(check).not.toHaveBeenCalled();
    expect(moderate).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("400 for a body over 64 KB, by header and by stream", async () => {
    const { post: handle, check } = setup();
    const big = JSON.stringify({ name: "A", note: "x".repeat(MAX_BODY_BYTES) });
    expect((await handle(post(big))).status).toBe(400);
    expect((await handle(post(big, { "content-length": String(MAX_BODY_BYTES + 1) }))).status).toBe(400);
    expect(check).not.toHaveBeenCalled();
  });

  it("normalises the draft before moderation and storage", async () => {
    const { post: handle, moderate, insert } = setup();
    await handle(post({ name: "  ‮Ada  ", note: "  hi\r\n\r\n\r\n\r\nthere " }));
    const expected = { name: "Ada", note: "hi\n\nthere", strokes: [] };
    expect(moderate).toHaveBeenCalledWith(expected);
    expect(insert.mock.calls[0]![0]).toEqual(expected);
  });

  it("cuts an over-long note to 280 characters, as normalizeDraft does, rather than refusing it", async () => {
    const { post: handle, moderate } = setup();
    expect((await handle(post({ name: "A", note: "x".repeat(400) }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0].note).toBe("x".repeat(280));
  });

  it("422 when moderation refuses, with no insert", async () => {
    const { post: handle, insert, logs } = setup({ moderate: async () => ({ allow: false, reason: "hate" }) });
    const res = await handle(post(note));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "rejected" });
    expect(insert).not.toHaveBeenCalled();
    expect(logs).toEqual(["[guestbook] 422 rejected hate"]);
  });

  it("429 with Retry-After, no moderation and no insert", async () => {
    const { post: handle, moderate, insert } = setup({ limiter: { check: () => ({ allowed: false, retryAfterSeconds: 77 }) } });
    const res = await handle(post(note));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("77");
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(moderate).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("503 without a store, making no call and spending no quota", async () => {
    const { post: handle, moderate, check } = setup({ store: undefined });
    const res = await handle(post(note));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(moderate).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
  });

  it("503 without a moderator, logging why, with no insert and no quota spent", async () => {
    const { post: handle, insert, check, logs } = setup({ moderate: undefined, moderationOffReason: "posting disabled because GOOGLE_GENAI_DEBUG is set" });
    expect((await handle(post(note))).status).toBe(503);
    expect(insert).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    expect(logs[0]).toContain("GOOGLE_GENAI_DEBUG");
  });

  it("502 when the database fails", async () => {
    const { post: handle, insert, logs } = setup();
    insert.mockRejectedValue(new GuestbookStoreError("insert failed 42501", "no"));
    const res = await handle(post(note));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(logs).toEqual(["[guestbook] 502 GuestbookStoreError insert failed 42501"]);
  });
});

describe("POST fails closed", () => {
  class Upstream extends Error {
    status = 429;
  }
  it.each([
    ["Gemini 429", () => Promise.reject(new Upstream("quota"))],
    ["a timeout", () => Promise.reject(new ChatTimeoutError("no answer within 20000 ms"))],
    ["junk", () => Promise.reject(new Error("verdict is not JSON"))],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("502 and nothing stored on %s", async (_label, fn) => {
    const { post: handle, insert, logs } = setup({ moderate: fn });
    const res = await handle(post(note));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(insert).not.toHaveBeenCalled();
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toContain("quota");
  });
});

describe("signer info", () => {
  it("is extracted, passed to the store and never in a response", async () => {
    const { post: handle, insert } = setup();
    const res = await handle(
      post(note, { "x-vercel-ip-country": "CA", "x-vercel-ip-city": "Waterloo", "user-agent": "UA/1", "accept-language": "en", referer: "https://x.test/" }),
    );
    expect(insert.mock.calls[0]![1]).toEqual({
      ip: "203.0.113.9", country: "CA", region: null, city: "Waterloo", userAgent: "UA/1", referer: "https://x.test/", acceptLanguage: "en",
    });
    expect(await res.text()).not.toMatch(/203\.0\.113\.9|UA\/1|Waterloo/);
  });

  it("truncates long values to 500 characters", async () => {
    const { post: handle, insert } = setup();
    await handle(post(note, { "user-agent": "a".repeat(3000) }));
    expect(insert.mock.calls[0]![1].userAgent).toHaveLength(500);
  });

  it("keys the rate limit by the visitor, with IPv6 by /64", async () => {
    const { post: handle, check } = setup();
    await handle(post(note, { "x-forwarded-for": "2001:db8:1:2:3:4:5:6" }));
    expect(check).toHaveBeenCalledWith("2001:db8:1:2::/64", 1_000);
  });

  it("is never sent to the moderator", async () => {
    const { post: handle, moderate } = setup();
    await handle(post(note, { "user-agent": "UA/1" }));
    expect(JSON.stringify(moderate.mock.calls)).not.toMatch(/203\.0\.113\.9|UA\/1/);
  });
});

describe("rate limit with the real limiter", () => {
  it("allows 5 refused attempts per visitor, then stops calling the moderator", async () => {
    const moderate = vi.fn<Moderator>(async () => ({ allow: false, reason: "profanity" }));
    const { post: handle } = setup({ moderate, limiter: createRateLimiter({ perVisitor: 5, total: 100 }) });
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await handle(post(note))).status);
    expect(statuses).toEqual([422, 422, 422, 422, 422, 429]);
    expect(moderate).toHaveBeenCalledTimes(5);
  });

  it("an invalid body does not spend quota", async () => {
    const { post: handle } = setup({ limiter: createRateLimiter({ perVisitor: 1, total: 100 }) });
    await handle(post("{nope"));
    expect((await handle(post(note))).status).toBe(201);
  });
});

describe("GET", () => {
  it("200 with the entries, no-store", async () => {
    const { get, list } = setup();
    const res = await get(getRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ entries: [ENTRY], total: 1 });
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("is not rate limited and needs no moderator", async () => {
    const { get, check } = setup({ moderate: undefined });
    for (let i = 0; i < 10; i++) expect((await get(getRequest())).status).toBe(200);
    expect(check).not.toHaveBeenCalled();
  });

  it("503 without a store and 502 on a database error", async () => {
    const res = await setup({ store: undefined }).get(getRequest());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    const failing = setup();
    failing.list.mockRejectedValue(new GuestbookStoreError("list failed", "no"));
    const bad = await failing.get(getRequest());
    expect(bad.status).toBe(502);
    expect(await bad.json()).toEqual({ error: "upstream" });
  });
});

describe("log scrubbing", () => {
  it("removes configured secrets and key patterns", async () => {
    const { post: handle, logs } = setup({
      moderate: async () => {
        throw new GuestbookStoreError(`${SECRET} AIzaSyTestSecret_1234567890abcdefghijklmn`, "no");
      },
    });
    await handle(post(note));
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toMatch(/SuperSecret|AIza/);
  });
});

describe("body cap", () => {
  /** The widest legal drawing: every coordinate at its longest, as many strokes as allowed, the longest pen name, the longest name. */
  function widestDrawing(): unknown {
    const perStroke = Math.floor(MAX_POINTS_PER_DRAWING / MAX_STROKES);
    const strokes = Array.from({ length: MAX_STROKES }, () => ({ pen: "black", size: 1, points: Array.from({ length: perStroke * 2 }, (_, i) => (i % 2 === 0 ? CANVAS_WIDTH : CANVAS_HEIGHT) - (i % 4 < 2 ? 0 : 4)) }));
    return { name: "é".repeat(NAME_MAX), note: "n".repeat(280), strokes };
  }

  it("fits the widest legal drawing and a full note with nearly double to spare", () => {
    const bytes = Buffer.byteLength(JSON.stringify(widestDrawing()));
    expect(bytes).toBeLessThan(MAX_BODY_BYTES * 0.55);
    expect(MAX_BODY_BYTES).toBe(64 * 1024);
  });

  it("accepts a maximum drawing and a stroke of the largest legal length", async () => {
    const { post: handle, moderate } = setup({ dailyPass: { reserve: () => ({ allowed: true }), release: () => undefined, markUsed: () => undefined } });
    expect((await handle(post(widestDrawing()))).status).toBe(201);
    const long = { name: "A", strokes: [{ pen: "red", size: 1, points: Array.from({ length: MAX_POINTS_PER_STROKE }, (_, n) => (n % 2 === 0 ? [0, 0] : [900, 700])).flat() }] };
    // A second address: the first one now has an entry.
    expect((await handle(post(long, { "x-forwarded-for": "203.0.113.10" }))).status).toBe(201);
    expect(moderate).toHaveBeenCalledTimes(2);
  });

  it("thins before validating: a dense stroke is accepted and a really long legal one is not", async () => {
    const { post: handle, moderate } = setup();
    const dense = Array.from({ length: 4000 }, (_, i) => [100 + Math.floor(i / 8), 100]).flat();
    expect((await handle(post({ name: "A", strokes: [{ pen: "red", size: 1, points: dense }] }))).status).toBe(201);
    expect(moderate.mock.calls[0]![0].strokes[0]!.points.length / 2).toBeLessThan(MAX_POINTS_PER_STROKE);
    const tooMany = Array.from({ length: MAX_POINTS_PER_STROKE + 1 }, (_, i) => [(i % 2) * 400, Math.floor(i / 2) % 700]).flat();
    expect((await handle(post({ name: "A", strokes: [{ pen: "red", size: 1, points: tooMany }] }))).status).toBe(400);
  });

  it("moderates and stores the thinned strokes, not the raw ones", async () => {
    const { post: handle, moderate, insert } = setup();
    await handle(post({ name: "A", strokes: [{ pen: "red", size: 1, points: [10, 10, 11, 10, 20, 10] }] }));
    const expected = { name: "A", note: "", strokes: [{ pen: "red", size: 1, points: [10, 10, 20, 10] }] };
    expect(moderate).toHaveBeenCalledWith(expected);
    expect(insert.mock.calls[0]![0]).toEqual(expected);
  });

  it("strips lone surrogates, so Postgres never sees them, and moderates the clean text", async () => {
    const { post: handle, moderate, insert } = setup();
    await handle(post({ name: "Ada\uD800", note: "hi\uDC00" }));
    expect(moderate).toHaveBeenCalledWith({ name: "Ada", note: "hi", strokes: [] });
    expect(insert.mock.calls[0]![0].name.isWellFormed()).toBe(true);
  });
});

describe("GET size cap", () => {
  const entryOf = (i: number, bytes: number): GuestbookEntry => ({ id: `e${i}`, number: i, name: "A", createdAt: "2026-12-01T00:00:00.000Z", note: "x".repeat(bytes), strokes: null });

  it("stops adding entries once the response would pass the limit, keeping the newest", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entryOf(10 - i, 400));
    const one = Buffer.byteLength(JSON.stringify(entries[0])) + 1;
    const kept = capEntriesBySize(entries, Buffer.byteLength(JSON.stringify({ entries: [], total: Number.MAX_SAFE_INTEGER })) + one * 3);
    expect(kept.map((e) => e.id)).toEqual(["e10", "e9", "e8"]);
    expect(capEntriesBySize(entries, 1_000_000)).toHaveLength(10);
    expect(capEntriesBySize(entries, 5)).toEqual([]);
  });

  it("serialises to no more than the limit", async () => {
    const big = Array.from({ length: 50 }, (_, i) => entryOf(50 - i, 280));
    const kept = capEntriesBySize(big, 4000);
    expect(Buffer.byteLength(JSON.stringify({ entries: kept }))).toBeLessThanOrEqual(4000);
    expect(kept.length).toBeLessThan(50);
  });

  it("answers GET with a body under 1.5 MB even when the store returns a great deal more", async () => {
    // Drawings of about 100 KB each, as the old limits allowed.
    const bigDrawing = (i: number): GuestbookEntry => ({
      id: `d${i}`,
      number: 100 - i,
      name: "A",
      createdAt: "2026-12-01T00:00:00.000Z",
      note: null,
      strokes: [{ pen: "red", size: 1, points: Array.from({ length: 20_000 }, () => 1000) }],
    });
    const { get, list } = setup();
    list.mockResolvedValue({ entries: Array.from({ length: 50 }, (_, i) => bigDrawing(i)), total: 777 });
    const text = await (await get(getRequest())).text();
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(MAX_LIST_RESPONSE_BYTES);
    const { entries, total } = JSON.parse(text) as { entries: GuestbookEntry[]; total: number };
    // The cap trims the entries sent, never the count of what is on the wall.
    expect(total).toBe(777);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.length).toBeLessThan(50);
    expect(entries[0]!.id).toBe("d0");
  });
});

describe("one published post per visitor", () => {
  function postFrom(ip: string): Request {
    return new Request("http://localhost/api/guestbook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ name: "Ada", note: "hello" }),
    });
  }

  it("refuses a second post from the same visitor with 429 and makes no moderation call", async () => {
    const { post: handle, moderate, insert } = setup();
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
    const second = await handle(postFrom("1.1.1.1"));
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    // The table refused it: there is no time to wait for.
    expect(second.headers.get("Retry-After")).toBeNull();
    expect(moderate).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("still lets a different visitor post", async () => {
    const { post: handle } = setup();
    await handle(postFrom("1.1.1.1"));
    expect((await handle(postFrom("2.2.2.2"))).status).toBe(201);
  });

  it("a refused post does not use up the post: the visitor can change it and post", async () => {
    const moderate = vi.fn<Moderator>(async () => ({ allow: false, reason: "profanity" }));
    const { post: handle } = setup({ moderate });
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(422);
    moderate.mockResolvedValueOnce({ allow: true, reason: "ok" });
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
  });

  it("a refused insert does not use up the post", async () => {
    const { post: handle, insert } = setup();
    insert.mockRejectedValueOnce(new GuestbookStoreError("insert failed 23514", "no"));
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(502);
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
  });

  it("two posts at once from one visitor publish only one", async () => {
    const { post: handle, insert } = setup();
    const statuses = (await Promise.all([handle(postFrom("1.1.1.1")), handle(postFrom("1.1.1.1"))])).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 429]);
    expect(insert).toHaveBeenCalledTimes(1);
  });
});

describe("one post per person, enforced against the stored entries", () => {
  function postFrom(ip: string): Request {
    return new Request("http://localhost/api/guestbook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ name: "Ada", note: "hello" }),
    });
  }
  const HOUR = 3_600_000;

  async function expectRefused(res: Response): Promise<void> {
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    // A stored entry never expires, so there is no time to wait for.
    expect(res.headers.get("Retry-After")).toBeNull();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  }

  it("refuses an IPv4 address that has a row, without moderating or inserting, and without Retry-After", async () => {
    const { post: handle, rows, hasSigned, moderate, insert } = setup();
    rows.push("1.1.1.1");
    await expectRefused(await handle(postFrom("1.1.1.1")));
    expect(hasSigned).toHaveBeenCalledWith("1.1.1.1");
    expect(moderate).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("lets a different address post", async () => {
    const { post: handle, rows } = setup();
    rows.push("1.1.1.1");
    expect((await handle(postFrom("2.2.2.2"))).status).toBe(201);
  });

  it.each(["::ffff:1.1.1.1", "[::ffff:1.1.1.1]", "::FFFF:1.1.1.1", "1.1.1.1:443", "[1.1.1.1]"])("counts the stored spelling %s as the same visitor as 1.1.1.1", async (stored) => {
    const { post: handle, rows } = setup();
    rows.push(stored);
    await expectRefused(await handle(postFrom("1.1.1.1")));
  });

  it("counts a visitor arriving as a mapped or bracketed address as the same visitor as the plain stored one", async () => {
    for (const arriving of ["::ffff:1.1.1.1", "[::ffff:1.1.1.1]"]) {
      const { post: handle, rows } = setup();
      rows.push("1.1.1.1");
      await expectRefused(await handle(postFrom(arriving)));
    }
  });

  it("does not confuse 1.1.1.1 with an address that only contains it", async () => {
    const { post: handle, rows } = setup();
    rows.push("11.1.1.10");
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
  });

  it("matches IPv6 addresses by their /64: same /64 refused, another allowed", async () => {
    const { post: handle, rows } = setup();
    rows.push("2001:db8:1:2:aaaa::1");
    await expectRefused(await handle(postFrom("2001:db8:1:2:bbbb::9")));
    expect((await handle(postFrom("2001:db8:1:3::9"))).status).toBe(201);
  });

  it("matches a stored address written with :: compression or upper-case hex", async () => {
    for (const stored of ["2001:db8::", "2001:DB8:0:0:ABCD::1", "[2001:DB8::1]:443"]) {
      const { post: handle, rows } = setup();
      rows.push(stored);
      await expectRefused(await handle(postFrom("2001:0db8:0:0:1:2:3:4")));
    }
  });

  it("a hidden row still blocks, and so does a row older than 24 hours (the lookup has neither filter)", async () => {
    // The fake table has no notion of hidden or age, exactly like the lookup: a row is a row.
    const { post: handle, rows, hasSigned, insert } = setup({ now: () => 400 * 24 * HOUR });
    rows.push("1.1.1.1");
    await expectRefused(await handle(postFrom("1.1.1.1")));
    expect(hasSigned).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
  });

  it("after the first stored post the database, not the pass, holds the limit: a deleted row frees the visitor at once", async () => {
    const spy = spyPass();
    const { post: handle, rows, insert } = setup({ dailyPass: spy.pass });
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
    expect(spy.release).toHaveBeenCalledTimes(1);
    expect(spy.markUsed).not.toHaveBeenCalled();
    await expectRefused(await handle(postFrom("1.1.1.1")));
    rows.length = 0;
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it("fails closed with 502 when the check cannot be made, releases the pass and stores nothing", async () => {
    const spy = spyPass();
    const { post: handle, hasSigned, moderate, insert } = setup({ dailyPass: spy.pass });
    hasSigned.mockRejectedValueOnce(new GuestbookStoreError("signed lookup failed", "no"));
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(502);
    expect(spy.release).toHaveBeenCalledTimes(1);
    expect(moderate).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
  });

  it("skips the database check when the address is not trusted (off Vercel)", async () => {
    const { post: handle, hasSigned } = setup({ trustForwardedFor: false });
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
    expect(hasSigned).not.toHaveBeenCalled();
  });

  it("the local visitor (no database lookup) is still limited, in memory, and keeps its pass", async () => {
    const spy = spyPass();
    const { post: handle, insert } = setup({ trustForwardedFor: false, dailyPass: spy.pass });
    expect((await handle(postFrom("1.1.1.1"))).status).toBe(201);
    expect(spy.markUsed).toHaveBeenCalledTimes(1);
    expect(spy.release).not.toHaveBeenCalled();
    const second = await handle(postFrom("1.1.1.1"));
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("never queries the table for a key that is not a valid IP", async () => {
    const { post: handle, hasSigned } = setup();
    expect((await handle(postFrom("not-an-ip"))).status).toBe(201);
    expect(hasSigned).not.toHaveBeenCalled();
  });
});

describe("the limit is one post whatever it contains", () => {
  const postBody = (ip: string, body: unknown): Request =>
    new Request("http://localhost/api/guestbook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    });
  const contents = [
    ["a note", note],
    ["a drawing", drawing],
    ["a note and a drawing", both],
  ] as const;

  it.each(contents)("refuses any second post after %s with the already_signed reason, without moderating", async (_label, first) => {
    for (const [, second] of contents) {
      const { post: handle, moderate, insert } = setup();
      expect((await handle(postBody("1.1.1.1", first))).status).toBe(201);
      const res = await handle(postBody("1.1.1.1", second));
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
      expect(res.headers.get("Retry-After")).toBeNull();
      expect(moderate).toHaveBeenCalledTimes(1);
      expect(insert).toHaveBeenCalledTimes(1);
    }
  });

  it("a refused post gives the pass back, so the visitor can change it and post", async () => {
    const moderate = vi.fn<Moderator>(async () => ({ allow: false, reason: "hate" }));
    const { post: handle } = setup({ moderate });
    expect((await handle(postBody("1.1.1.1", both))).status).toBe(422);
    moderate.mockResolvedValue({ allow: true, reason: "ok" });
    expect((await handle(postBody("1.1.1.1", note))).status).toBe(201);
  });

  it("keys the pass on the visitor only", async () => {
    const reserve = vi.fn<DailyPass["reserve"]>(() => ({ allowed: true }));
    const { post: handle } = setup({ dailyPass: { reserve, release: () => undefined, markUsed: () => undefined } });
    await handle(postBody("1.1.1.1", both));
    await handle(postBody("1.1.1.1", note));
    const keys = reserve.mock.calls.map((c) => c[0]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).not.toMatch(/note|drawing/);
  });

  it.each(contents)("database check: a stored post blocks %s, whatever the stored post held", async (_label, attempt) => {
    const { post: handle, rows, insert, moderate } = setup();
    rows.push("1.1.1.1");
    const blocked = await handle(postBody("1.1.1.1", attempt));
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    expect(blocked.headers.get("Retry-After")).toBeNull();
    expect(insert).not.toHaveBeenCalled();
    expect(moderate).not.toHaveBeenCalled();
  });

  it("the attempts limiter still counts every attempt and answers without the reason", async () => {
    const { post: handle, check } = setup();
    await handle(postBody("1.1.1.1", note));
    await handle(postBody("1.1.1.1", drawing));
    expect(check).toHaveBeenCalledTimes(2);
    const { post: limited } = setup({ limiter: { check: () => ({ allowed: false, retryAfterSeconds: 5 }) } });
    const res = await limited(postBody("1.1.1.1", drawing));
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(res.headers.get("Retry-After")).toBe("5");
  });
});

/** A pass that records what the handler does with it. */
function spyPass() {
  const real = createDailyPass();
  const reserve = vi.fn<DailyPass["reserve"]>((visitor, now) => real.reserve(visitor, now));
  const release = vi.fn<DailyPass["release"]>((visitor) => real.release(visitor));
  const markUsed = vi.fn<DailyPass["markUsed"]>((visitor) => real.markUsed(visitor));
  return { pass: { reserve, release, markUsed } satisfies DailyPass, reserve, release, markUsed };
}

describe("the pass is released only when the entry was definitely not stored", () => {
  async function postTwice(setupResult: ReturnType<typeof setup>) {
    const first = await setupResult.post(post(note));
    const second = await setupResult.post(post(note));
    return { first, second };
  }

  it("counts the pass as used when the insert times out or the network fails (stored unknown), and answers 502", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.insert.mockRejectedValue(new GuestbookStoreError("insert failed", "unknown"));
    const { first, second } = await postTwice(result);
    expect(first.status).toBe(502);
    expect(first.headers.get("Cache-Control")).toBe("no-store");
    expect(await first.json()).toEqual({ error: "upstream" });
    expect(spy.release).not.toHaveBeenCalled();
    // The retry never reaches moderation or the database: the first insert may have been committed.
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    expect(spy.markUsed).toHaveBeenCalledTimes(1);
    expect(result.insert).toHaveBeenCalledTimes(1);
    expect(result.moderate).toHaveBeenCalledTimes(1);
  });

  it("keeps the pass held when the insert answers with an unreadable row", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.insert.mockRejectedValue(new GuestbookStoreError("insert returned an unreadable row", "unknown"));
    expect((await result.post(post(note))).status).toBe(502);
    expect(spy.release).not.toHaveBeenCalled();
  });

  it("keeps the pass held when the insert throws something that is not a store error", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.insert.mockRejectedValue(new TypeError("boom"));
    expect((await result.post(post(note))).status).toBe(502);
    expect(spy.release).not.toHaveBeenCalled();
  });

  it("releases the pass when the database refused the row (an error code), so the visitor can retry", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.insert.mockRejectedValueOnce(new GuestbookStoreError("insert failed 23514", "no"));
    const { first, second } = await postTwice(result);
    expect(first.status).toBe(502);
    // Once for the refused row, once more for the second post, which is stored and so released to the table.
    expect(spy.release).toHaveBeenCalledTimes(2);
    expect(second.status).toBe(201);
  });

  it("releases the pass when moderation refuses or fails", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.moderate.mockResolvedValueOnce({ allow: false, reason: "hate" });
    result.moderate.mockRejectedValueOnce(new ChatTimeoutError("slow"));
    expect((await result.post(post(note))).status).toBe(422);
    expect((await result.post(post(note))).status).toBe(502);
    expect(spy.release).toHaveBeenCalledTimes(2);
    expect((await result.post(post(note))).status).toBe(201);
  });

  it("releases the pass when the stored-entries check answers 429 or 502", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.hasSigned.mockResolvedValueOnce(true);
    result.hasSigned.mockRejectedValueOnce(new GuestbookStoreError("signed lookup failed", "no"));
    expect((await result.post(post(note))).status).toBe(429);
    expect((await result.post(post(note))).status).toBe(502);
    expect(spy.release).toHaveBeenCalledTimes(2);
    expect(result.insert).not.toHaveBeenCalled();
  });

  it("after a success releases the pass of a visitor the database can look up: the table is the source of truth", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    expect((await result.post(post(note))).status).toBe(201);
    expect(spy.release).toHaveBeenCalledTimes(1);
    expect(spy.markUsed).not.toHaveBeenCalled();
  });

  it("after a success marks the pass used for the local visitor, who has no database lookup", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass, trustForwardedFor: false });
    expect((await result.post(post(note))).status).toBe(201);
    expect(spy.markUsed).toHaveBeenCalledTimes(1);
    expect(spy.release).not.toHaveBeenCalled();
  });
});

describe("an unexpected throw while the pass is held", () => {
  it("before the insert starts becomes a no-store 502 and gives the pass back", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.hasSigned.mockImplementationOnce(() => {
      throw new RangeError("sync throw inside the lookup");
    });
    const res = await result.post(post(note));
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "upstream" });
    expect(spy.release).toHaveBeenCalledTimes(1);
    expect(result.insert).not.toHaveBeenCalled();
    expect((await result.post(post(note))).status).toBe(201);
  });

  it("after the insert started keeps the pass held and is still a 502", async () => {
    const spy = spyPass();
    const result = setup({ dailyPass: spy.pass });
    result.insert.mockImplementation(() => {
      throw new RangeError("sync throw inside the store");
    });
    const res = await result.post(post(note));
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(spy.release).not.toHaveBeenCalled();
  });

  it("a log line that throws while refusing still ends as a 502 and gives the pass back", async () => {
    const spy = spyPass();
    let first = true;
    const result = setup({
      dailyPass: spy.pass,
      moderate: async () => ({ allow: false, reason: "hate" }),
      log: () => {
        if (first) {
          first = false;
          throw new Error("log broke");
        }
      },
    });
    expect((await result.post(post(note))).status).toBe(502);
    expect(spy.release).toHaveBeenCalledTimes(1);
  });
});

describe("why a pass was refused", () => {
  it("held: the same visitor's earlier post is still running: plain 429 with Retry-After 5", async () => {
    let finish: (v: Awaited<ReturnType<Moderator>>) => void = () => undefined;
    const result = setup({ moderate: () => new Promise((resolve) => (finish = resolve)) });
    const running = result.post(post(note));
    await Promise.resolve();
    const second = await result.post(post(note));
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBe("5");
    expect(await second.json()).toEqual({ error: "rate_limited" });
    expect(second.headers.get("Cache-Control")).toBe("no-store");
    finish({ allow: true, reason: "ok" });
    expect((await running).status).toBe(201);
  });

  it("used: the in-memory pass after a success (local visitor): 429 already_signed with the time left", async () => {
    const result = setup({ trustForwardedFor: false });
    expect((await result.post(post(note))).status).toBe(201);
    const second = await result.post(post(note));
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "rate_limited", reason: "already_signed" });
    expect(second.headers.get("Retry-After")).toBe("86400");
  });

  it("full: the table is full: plain 429 with the time until the oldest pass expires", async () => {
    const result = setup({ dailyPass: createDailyPass({ maxVisitors: 1 }) });
    // A stored-unknown outcome keeps the pass, so the one slot stays taken.
    result.insert.mockRejectedValueOnce(new GuestbookStoreError("insert failed", "unknown"));
    expect((await result.post(post(note, { "x-forwarded-for": "198.51.100.1" }))).status).toBe(502);
    const other = await result.post(post(note, { "x-forwarded-for": "198.51.100.2" }));
    expect(other.status).toBe(429);
    expect(await other.json()).toEqual({ error: "rate_limited" });
    expect(other.headers.get("Retry-After")).toBe("86400");
  });
});
