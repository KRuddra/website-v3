import { describe, expect, it } from "vitest";
import type { EntryDraft, Stroke } from "@/types/guestbook";
import { GuestbookDraftError, normalizeDraft, normalizeName, normalizeNote, validateDraft } from "./guestbook";
import { MAX_POINTS_PER_DRAWING, MAX_POINTS_PER_STROKE, MAX_STROKES, NAME_MAX, NOTE_MAX } from "./guestbookLimits";

const stroke = (points: number[] = [10, 10, 50, 50]): Stroke => ({ pen: "black", size: 1, points });
const drawing = (strokes: Stroke[]): EntryDraft => ({ name: "A", note: "", strokes });
const note = (text: string): EntryDraft => ({ name: "A", note: text, strokes: [] });
const both = (text: string, strokes: Stroke[]): EntryDraft => ({ name: "A", note: text, strokes });

describe("limits", () => {
  it("are the specified numbers", () => {
    expect([NAME_MAX, NOTE_MAX, MAX_STROKES, MAX_POINTS_PER_STROKE, MAX_POINTS_PER_DRAWING]).toEqual([40, 280, 200, 1500, 3000]);
  });
});

describe("normalizeName", () => {
  it("trims, collapses whitespace and strips control characters", () => {
    expect(normalizeName("  Ada \t  Love\u0007lace \n")).toBe("Ada Lovelace");
  });

  it("cuts to 40 characters", () => {
    expect(normalizeName("x".repeat(60))).toBe("x".repeat(40));
  });

  it("falls back to Anonymous when empty", () => {
    expect(normalizeName("   \u0000 ")).toBe("Anonymous");
    expect(normalizeName("")).toBe("Anonymous");
  });
});

describe("normalizeNote", () => {
  it("trims and strips control characters but keeps newlines", () => {
    expect(normalizeNote("  hi\u0007 there\nnext  ")).toBe("hi there\nnext");
  });

  it("collapses three or more newlines to two", () => {
    expect(normalizeNote("a\n\n\n\n\nb")).toBe("a\n\nb");
  });

  it("turns CRLF into newlines", () => {
    expect(normalizeNote("a\r\nb")).toBe("a\nb");
  });

  it("cuts to 280 characters", () => {
    expect(normalizeNote("y".repeat(400))).toHaveLength(280);
  });
});

describe("validateDraft", () => {
  it("accepts a note alone, a drawing alone and both", () => {
    expect(() => validateDraft(note("hello"))).not.toThrow();
    expect(() => validateDraft(drawing([stroke()]))).not.toThrow();
    expect(() => validateDraft(both("hello", [stroke()]))).not.toThrow();
  });

  it("rejects a draft with neither a note nor a drawing", () => {
    expect(() => validateDraft(note(""))).toThrow(GuestbookDraftError);
    expect(() => validateDraft(normalizeDraft(note("   \u200B ")))).toThrow(GuestbookDraftError);
  });

  it("treats an invisible-only note next to a drawing as absent, not as an error", () => {
    const clean = normalizeDraft(both("  \u200B\u200D \n", [stroke()]));
    expect(clean.note).toBe("");
    expect(() => validateDraft(clean)).not.toThrow();
  });

  it("rejects a note over the limit", () => {
    expect(() => validateDraft(note("z".repeat(281)))).toThrow(GuestbookDraftError);
  });

  it("rejects a note over the limit even when a drawing comes with it", () => {
    expect(() => validateDraft(both("z".repeat(281), [stroke()]))).toThrow(GuestbookDraftError);
  });

  it("rejects a bad stroke even when a note comes with it", () => {
    expect(() => validateDraft(both("hi", [stroke([1001, 5])]))).toThrow(GuestbookDraftError);
  });

  it("rejects too many strokes", () => {
    expect(() => validateDraft(drawing(Array.from({ length: MAX_STROKES + 1 }, () => stroke())))).toThrow(GuestbookDraftError);
  });

  it("rejects a stroke with too many points", () => {
    const points = Array.from({ length: (MAX_POINTS_PER_STROKE + 1) * 2 }, () => 5);
    expect(() => validateDraft(drawing([stroke(points)]))).toThrow(GuestbookDraftError);
  });

  it("rejects too many points in all", () => {
    const full = stroke(Array.from({ length: MAX_POINTS_PER_STROKE * 2 }, () => 5));
    expect(() => validateDraft(drawing(Array.from({ length: 7 }, () => full)))).toThrow(GuestbookDraftError);
  });

  it("rejects points outside the canvas, non-integers and odd lengths", () => {
    expect(() => validateDraft(drawing([stroke([1001, 5])]))).toThrow(GuestbookDraftError);
    expect(() => validateDraft(drawing([stroke([5, 751])]))).toThrow(GuestbookDraftError);
    expect(() => validateDraft(drawing([stroke([-1, 5])]))).toThrow(GuestbookDraftError);
    expect(() => validateDraft(drawing([stroke([1.5, 5])]))).toThrow(GuestbookDraftError);
    expect(() => validateDraft(drawing([stroke([1, 2, 3])]))).toThrow(GuestbookDraftError);
  });

  it("rejects an unknown pen", () => {
    const bad = { pen: "teal", size: 1, points: [1, 1] } as unknown as Stroke;
    expect(() => validateDraft(drawing([bad]))).toThrow(GuestbookDraftError);
  });

  it("accepts sizes 1, 2 and 3 and every pen, the eraser included", () => {
    for (const size of [1, 2, 3] as const) expect(() => validateDraft(drawing([{ ...stroke(), size }]))).not.toThrow();
    for (const pen of ["black", "grey", "red", "orange", "yellow", "green", "blue", "purple", "eraser"] as const) {
      expect(() => validateDraft(drawing([{ ...stroke(), pen }]))).not.toThrow();
    }
  });

  it.each([0, 4, 1.5, "2", null, undefined, Number.NaN])("rejects the unknown size %s", (size) => {
    const bad = { ...stroke(), size } as unknown as Stroke;
    expect(() => validateDraft(drawing([bad]))).toThrow(GuestbookDraftError);
  });

  it("rejects a name over the limit", () => {
    expect(() => validateDraft({ name: "n".repeat(41), note: "hi", strokes: [] })).toThrow(GuestbookDraftError);
  });
});

describe("format characters", () => {
  it("strips bidi overrides and zero-width characters from a name", () => {
    expect(normalizeName("Ada\u202E Lovelace\u200B")).toBe("Ada Lovelace");
    expect(normalizeName("a\u200Bb\u2066c\uFEFF")).toBe("abc");
  });

  it("does not leave a double space where a format character sat between spaces", () => {
    expect(normalizeName("a \u200B b")).toBe("a b");
  });

  it("falls back to Anonymous when only format characters are left", () => {
    expect(normalizeName("\u200B\u200E\u202E")).toBe("Anonymous");
  });

  it("strips them from a note too, keeping newlines", () => {
    expect(normalizeNote("hi\u202E the\u200Bre\nnext")).toBe("hi there\nnext");
    expect(normalizeNote("\u200B\u200B")).toBe("");
  });

  describe("joiners", () => {
    it("keeps the joiners emoji and Persian need", () => {
      expect(normalizeName("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}")).toBe("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}");
      expect(normalizeNote("\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645")).toBe("\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645");
    });

    it("treats text made only of joiners as blank", () => {
      expect(normalizeName("\u200D\u200C")).toBe("Anonymous");
      expect(normalizeNote("\u200D\u200D")).toBe("");
    });
  });
});

describe("lone surrogates", () => {
  it("strips them from the name and the note but keeps valid emoji pairs", () => {
    expect(normalizeName("Ada\uD800 \uDC00B")).toBe("Ada B");
    expect(normalizeName("Zoe 😀")).toBe("Zoe 😀");
    expect(normalizeNote("hi \uD83D there \uDE00 😀👨\u200D👩")).toBe("hi  there  😀👨\u200D👩");
  });

  it("leaves text that Postgres accepts: well formed", () => {
    const { name, note } = normalizeDraft({ name: "\uD800x", note: "a\uDFFFb", strokes: [] });
    expect(name.isWellFormed()).toBe(true);
    expect(note.isWellFormed()).toBe(true);
    expect(name).toBe("x");
  });

  it("makes a name of only a lone surrogate Anonymous", () => {
    expect(normalizeName("\uD800")).toBe("Anonymous");
  });
});

describe("normalizeDraft thinning", () => {
  it("thins every stroke before validation, so a dense stroke over the cap becomes legal", () => {
    const dense: number[] = [];
    for (let i = 0; i < MAX_POINTS_PER_STROKE * 2; i++) dense.push(100 + Math.floor(i / 4), 100);
    const raw = drawing([{ pen: "red", size: 1, points: dense }]);
    expect(() => validateDraft(raw)).toThrow(GuestbookDraftError);
    const clean = normalizeDraft(raw);
    expect(() => validateDraft(clean)).not.toThrow();
    const thinned = clean.strokes[0]!;
    expect(thinned.points.length / 2).toBeLessThan(MAX_POINTS_PER_STROKE);
  });

  it("keeps single-point dots", () => {
    const clean = normalizeDraft(drawing([{ pen: "red", size: 1, points: [9, 9] }]));
    expect(clean.strokes).toEqual([{ pen: "red", size: 1, points: [9, 9] }]);
  });
});

describe("a drawing of eraser strokes alone", () => {
  const eraser = (): Stroke => ({ pen: "eraser", size: 2, points: [10, 10, 50, 50] });

  it("is no drawing: normalised away, so with no note the draft is refused", () => {
    const draft = normalizeDraft(drawing([eraser(), eraser()]));
    expect(draft.strokes).toEqual([]);
    expect(() => validateDraft(draft)).toThrow(GuestbookDraftError);
  });

  it("leaves a note alone, with no drawing", () => {
    const draft = normalizeDraft(both("hi", [eraser()]));
    expect(draft).toEqual({ name: "A", note: "hi", strokes: [] });
    expect(() => validateDraft(draft)).not.toThrow();
  });

  it("keeps every stroke, erasers included, once there is ink", () => {
    const strokes = [stroke(), eraser()];
    expect(normalizeDraft(drawing(strokes)).strokes).toEqual(strokes);
  });
});
