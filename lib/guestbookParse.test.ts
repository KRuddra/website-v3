import { describe, expect, it } from "vitest";
import { BOTH_ENTRY, DRAWING_ENTRY, NOTE_ENTRY } from "./__fixtures__/guestbookEntries";
import { GuestbookParseError, parseEntries, parseEntry, parsePostResult } from "./guestbookParse";

const clone = (value: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(value)) as Record<string, unknown>;

describe("parseEntry", () => {
  it("accepts valid notes, drawings and entries with both unchanged", () => {
    expect(parseEntry(clone(BOTH_ENTRY))).toEqual(BOTH_ENTRY);
    expect(parseEntry(clone(NOTE_ENTRY))).toEqual(NOTE_ENTRY);
    expect(parseEntry(clone(DRAWING_ENTRY))).toEqual(DRAWING_ENTRY);
  });

  it.each([
    ["null", null],
    ["a string", "entry"],
    ["an array", []],
    ["a missing id", { ...NOTE_ENTRY, id: undefined }],
    ["an empty id", { ...NOTE_ENTRY, id: "" }],
    ["a numeric id", { ...NOTE_ENTRY, id: 4 }],
    ["a fractional number", { ...NOTE_ENTRY, number: 1.5 }],
    ["a negative number", { ...NOTE_ENTRY, number: -1 }],
    ["a string number", { ...NOTE_ENTRY, number: "2" }],
    ["a non-string name", { ...NOTE_ENTRY, name: 5 }],
    ["a bad date", { ...NOTE_ENTRY, createdAt: "not a date" }],
    ["neither a note nor strokes", { ...NOTE_ENTRY, note: null, strokes: null }],
    ["fields that are both missing", { ...NOTE_ENTRY, note: undefined, strokes: undefined }],
    ["a note that is not a string", { ...NOTE_ENTRY, note: 5 }],
    ["strokes that are not an array", { ...NOTE_ENTRY, strokes: {} }],
    ["an unknown pen", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "teal", size: 1, points: [1, 1] }] }],
    ["points that are not numbers", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: ["1", "2"] }] }],
    ["an odd point count", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: [1, 2, 3] }] }],
    ["NaN points", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: [Number.NaN, 2, 3, 4] }] }],
    ["Infinity points", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: [Infinity, 2, 3, 4] }] }],
    ["points outside the canvas", { ...NOTE_ENTRY, note: null, strokes: [{ pen: "red", size: 1, points: [5000, 2, 3, 4] }] }],
    ["an empty strokes list and no note", { ...NOTE_ENTRY, note: null, strokes: [] }],
    ["a bad stroke next to a good note", { ...NOTE_ENTRY, strokes: [{ pen: "teal", size: 1, points: [1, 1] }] }],
    ["a name over 40 characters", { ...NOTE_ENTRY, name: "x".repeat(41) }],
    ["a note over 280 characters", { ...NOTE_ENTRY, note: "x".repeat(281) }],
    ["a blank note and no strokes", { ...NOTE_ENTRY, note: "  \u200B " }],
  ])("rejects %s", (_label, value) => {
    expect(parseEntry(value)).toBeNull();
  });

  it("rejects a drawing with too many strokes or points", () => {
    const many = Array.from({ length: 201 }, () => ({ pen: "red", size: 1, points: [1, 1] }));
    expect(parseEntry({ ...NOTE_ENTRY, note: null, strokes: many })).toBeNull();
    const long = { pen: "red", size: 1, points: Array.from({ length: 4002 }, (_, i) => (i % 2 === 0 ? 1 : 2)) };
    expect(parseEntry({ ...NOTE_ENTRY, note: null, strokes: [long] })).toBeNull();
  });

  it("cleans format characters out of the name and note", () => {
    const entry = parseEntry({ ...NOTE_ENTRY, name: "Ada\u202E", note: "hi\u200B" });
    expect(entry?.name).toBe("Ada");
    expect(entry?.note).toBe("hi");
  });

  it("turns a blank note beside a drawing into a null note", () => {
    const entry = parseEntry({ ...DRAWING_ENTRY, note: "  \u200B " });
    expect(entry?.note).toBeNull();
    expect(entry?.strokes).toEqual(DRAWING_ENTRY.strokes);
  });

  it("treats an empty strokes list beside a note as no drawing", () => {
    expect(parseEntry({ ...NOTE_ENTRY, strokes: [] })).toEqual(NOTE_ENTRY);
  });

  it("gives a name of only format characters the Anonymous fallback", () => {
    expect(parseEntry({ ...NOTE_ENTRY, name: "\u200B\u200B" })?.name).toBe("Anonymous");
  });
});

describe("parseEntry strokes: sizes and the eraser", () => {
  const withStroke = (stroke: unknown, extra: Record<string, unknown> = { note: null }) => ({ ...NOTE_ENTRY, ...extra, strokes: [stroke] });

  it("treats a stroke with no size, as saved before sizes existed, as size 1", () => {
    const entry = parseEntry(withStroke({ pen: "red", points: [1, 1, 20, 20] }));
    expect(entry?.strokes).toEqual([{ pen: "red", size: 1, points: [1, 1, 20, 20] }]);
  });

  it("keeps the sizes 1, 2 and 3 as they are", () => {
    for (const size of [1, 2, 3]) expect(parseEntry(withStroke({ pen: "blue", size, points: [1, 1] }))?.strokes?.[0]?.size).toBe(size);
  });

  it.each([0, 4, "1", null, 2.5])("rejects the size %s", (size) => {
    expect(parseEntry(withStroke({ pen: "red", size, points: [1, 1] }))).toBeNull();
  });

  it("accepts the new colours, and the eraser beside ink", () => {
    for (const pen of ["grey", "orange", "yellow", "green", "purple"]) {
      expect(parseEntry(withStroke({ pen, size: 2, points: [1, 1] }))?.strokes?.[0]?.pen).toBe(pen);
    }
    const entry = parseEntry({ ...NOTE_ENTRY, note: null, strokes: [{ pen: "black", size: 2, points: [1, 1, 50, 50] }, { pen: "eraser", size: 2, points: [1, 1, 50, 50] }] });
    expect(entry?.strokes?.map((s) => s.pen)).toEqual(["black", "eraser"]);
  });

  it("drops an entry whose drawing is eraser strokes alone, when it has no note", () => {
    expect(parseEntry(withStroke({ pen: "eraser", size: 3, points: [1, 1, 40, 40] }))).toBeNull();
  });

  it("keeps the note and shows no drawing when the drawing is eraser strokes alone", () => {
    const entry = parseEntry(withStroke({ pen: "eraser", size: 3, points: [1, 1, 40, 40] }, { note: "hi" }));
    expect(entry?.note).toBe("hi");
    expect(entry?.strokes).toBeNull();
  });
});

describe("parseEntries", () => {
  it("keeps the valid entries in order and drops the rest", () => {
    const list = [clone(NOTE_ENTRY), { id: "bad", note: 4 }, clone(DRAWING_ENTRY), 7];
    expect(parseEntries(list).map((e) => e.id)).toEqual([NOTE_ENTRY.id, DRAWING_ENTRY.id]);
  });

  it("drops a repeated id", () => {
    expect(parseEntries([clone(NOTE_ENTRY), clone(NOTE_ENTRY)])).toHaveLength(1);
  });

  it("throws a GuestbookParseError when it is not a list", () => {
    expect(() => parseEntries({ entries: [] })).toThrow(GuestbookParseError);
    expect(() => parseEntries(null)).toThrow(GuestbookParseError);
  });
});

describe("parsePostResult", () => {
  it("passes the known statuses through", () => {
    expect(parsePostResult({ status: "rejected" })).toEqual({ status: "rejected" });
    expect(parsePostResult({ status: "rate_limited" })).toEqual({ status: "rate_limited" });
    expect(parsePostResult({ status: "already_signed" })).toEqual({ status: "already_signed" });
    expect(parsePostResult({ status: "failed" })).toEqual({ status: "failed" });
    expect(parsePostResult({ status: "posted", entry: clone(NOTE_ENTRY) })).toEqual({ status: "posted", entry: NOTE_ENTRY });
  });

  it("turns a posted result with an invalid entry into failed", () => {
    expect(parsePostResult({ status: "posted", entry: { id: "x" } })).toEqual({ status: "failed" });
    expect(parsePostResult({ status: "posted" })).toEqual({ status: "failed" });
  });

  it("turns anything unrecognised into failed", () => {
    expect(parsePostResult(undefined)).toEqual({ status: "failed" });
    expect(parsePostResult({ status: "banana" })).toEqual({ status: "failed" });
  });
});
