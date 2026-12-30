import { describe, expect, it } from "vitest";
import type { EntryDraft } from "@/types/guestbook";
import { createLocalGuestbook } from "./guestbookLocal";

function make() {
  let id = 0;
  return createLocalGuestbook({ now: () => new Date("2026-11-20T10:00:00.000Z"), makeId: () => `id-${++id}` });
}

const note = (text: string, name = "Ada"): EntryDraft => ({ name, note: text, strokes: [] });
const STROKES = [{ pen: "red" as const, size: 1 as const, points: [10, 10, 40, 40] }];

describe("createLocalGuestbook", () => {
  it("starts empty", async () => {
    expect(await make().list()).toEqual({ entries: [], total: 0 });
  });

  it("numbers entries by count and lists newest first", async () => {
    const client = make();
    const first = await client.post(note("one"));
    const second = await client.post(note("two"));
    expect(first).toMatchObject({ status: "posted", entry: { number: 1, id: "id-1", createdAt: "2026-11-20T10:00:00.000Z" } });
    expect(second).toMatchObject({ status: "posted", entry: { number: 2 } });
    const list = await client.list();
    expect(list.entries.map((e) => e.number)).toEqual([2, 1]);
    expect(list.total).toBe(2);
  });

  it("normalises the draft", async () => {
    const result = await make().post(note("  hi  ", "   "));
    expect(result).toMatchObject({ status: "posted", entry: { name: "Anonymous", note: "hi", strokes: null } });
  });

  it("stores a drawing alone, and a note with a drawing, with the missing part null", async () => {
    const client = make();
    expect(await client.post({ name: "A", note: "", strokes: STROKES })).toMatchObject({ entry: { note: null, strokes: STROKES } });
    expect(await client.post({ name: "A", note: "hi", strokes: STROKES })).toMatchObject({ entry: { note: "hi", strokes: STROKES } });
  });

  it("stores a whitespace-only note next to a drawing as a null note", async () => {
    const result = await make().post({ name: "A", note: " \u200B\n ", strokes: STROKES });
    expect(result).toMatchObject({ status: "posted", entry: { note: null, strokes: STROKES } });
  });

  it("returns failed for an invalid draft and stores nothing", async () => {
    const client = make();
    expect(await client.post(note("   "))).toEqual({ status: "failed" });
    expect(await client.post({ name: "A", note: "", strokes: [] })).toEqual({ status: "failed" });
    expect(await client.list()).toEqual({ entries: [], total: 0 });
  });
});
