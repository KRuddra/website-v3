import { describe, expect, it } from "vitest";
import { BJJ_ACADEMIES } from "@/lib/bjjAcademies";
import type { BjjAcademy } from "@/types/bjj";
import type { Note, NoteCategory } from "@/types/phone";
import {
  NOTES,
  NOTE_CATEGORIES,
  NotesDataError,
  academyToNote,
  findNote,
  groupNotes,
  isIsoDate,
  noteCountLabel,
} from "./notesData";

const cats: NoteCategory[] = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
];
const note = (id: string, categoryId: string): Note => ({
  id,
  title: id,
  categoryId,
  date: "Nov 2026",
  preview: "p",
  body: ["x"],
});

describe("notes data", () => {
  it("has the four categories in display order", () => {
    expect(NOTE_CATEGORIES.map((c) => c.name)).toEqual(["Projects", "BJJ", "Hobbies", "Experimentation"]);
  });

  it("places each launch note in its category", () => {
    expect(findNote("beyondsight")).toMatchObject({ title: "BeyondSight", categoryId: "projects", date: "Sep 2025" });
    expect(findNote("bjj-chesswood")).toMatchObject({ title: "Chesswood BJJ", categoryId: "bjj" });
    expect(findNote("ml")).toMatchObject({ title: "ML", categoryId: "experimentation" });
  });

  it("has unique slugs", () => {
    const ids = NOTES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only references known categories", () => {
    const known = new Set(NOTE_CATEGORIES.map((c) => c.id));
    for (const n of NOTES) expect(known.has(n.categoryId)).toBe(true);
  });

  it("has bodies that are non-empty arrays of plain strings with no HTML", () => {
    for (const n of NOTES) {
      expect(Array.isArray(n.body)).toBe(true);
      expect(n.body.length).toBeGreaterThan(0);
      for (const paragraph of n.body) {
        expect(typeof paragraph).toBe("string");
        expect(paragraph).not.toMatch(/<[^>]+>/);
      }
    }
  });

  it("has a title and preview for every note", () => {
    for (const n of NOTES) {
      expect(n.title.trim()).not.toBe("");
      expect(n.preview.trim()).not.toBe("");
    }
  });
});

describe("groupNotes", () => {
  it("groups the real data in category order", () => {
    const groups = groupNotes();
    expect(groups.map((g) => g.category.name)).toEqual(["Projects", "BJJ", "Experimentation"]);
    expect(groups.map((g) => g.notes.map((n) => n.title))).toEqual([
      ["BeyondSight"],
      ["Chesswood BJJ", "Lions MMA", "The Lab Jiu Jitsu", "Masterskya HQ"],
      ["ML"],
    ]);
  });

  it("orders by category, not by note order, and keeps note order within a category", () => {
    const groups = groupNotes([note("b1", "b"), note("a1", "a"), note("b2", "b")], cats);
    expect(groups.map((g) => g.notes.map((n) => n.id))).toEqual([["a1"], ["b1", "b2"]]);
  });

  it("leaves out categories with no notes", () => {
    expect(groupNotes([note("b1", "b")], cats).map((g) => g.category.id)).toEqual(["b"]);
  });

  it("returns no groups for no notes", () => {
    expect(groupNotes([], cats)).toEqual([]);
  });

  it("throws NotesDataError for an unknown category", () => {
    expect(() => groupNotes([note("x", "nope")], cats)).toThrow(NotesDataError);
    expect(() => groupNotes([note("x", "nope")], cats)).toThrow(/unknown category "nope"/);
  });

  it("throws NotesDataError for a duplicate slug", () => {
    expect(() => groupNotes([note("x", "a"), note("x", "b")], cats)).toThrow(NotesDataError);
    expect(() => groupNotes([note("x", "a"), note("x", "b")], cats)).toThrow(/Duplicate note slug "x"/);
  });

  it("names the error class", () => {
    expect(new NotesDataError("m").name).toBe("NotesDataError");
  });
});

describe("noteCountLabel", () => {
  it.each([
    [3, "3 Notes"],
    [1, "1 Note"],
    [0, "0 Notes"],
    [2, "2 Notes"],
  ])("%i -> %s", (count, label) => {
    expect(noteCountLabel(count)).toBe(label);
  });
});

describe("findNote", () => {
  it("finds a note by slug", () => {
    expect(findNote("bjj-chesswood")?.title).toBe("Chesswood BJJ");
  });

  it("returns undefined for an unknown slug", () => {
    expect(findNote("nope")).toBeUndefined();
    expect(findNote("")).toBeUndefined();
  });

  it("searches a supplied list", () => {
    expect(findNote("z", [note("z", "a")])?.id).toBe("z");
  });
});

describe("isIsoDate", () => {
  it("accepts YYYY-MM-DD", () => {
    expect(isIsoDate("2026-11-10")).toBe(true);
  });

  it.each(["Sep 2025", "", "2026-11-10T00:00", "2026-1-1", " 2026-11-10"])("rejects %j", (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

describe("academyToNote", () => {
  const academy: BjjAcademy = {
    id: "demo-gym",
    name: "Demo Gym",
    city: "Halifax",
    url: "https://example.com/",
    icon: "/phone/mybjj/demo.png",
  };

  it("derives slug, title, category and city preview", () => {
    expect(academyToNote(academy)).toMatchObject({
      id: "bjj-demo-gym",
      title: "Demo Gym",
      categoryId: "bjj",
      preview: "Halifax",
    });
  });

  it("has no date, not even an undefined-valued key", () => {
    const result = academyToNote(academy);
    expect(result.date).toBeUndefined();
    expect("date" in result).toBe(false);
  });

  it("appends Upcoming to the preview only when upcoming is true", () => {
    expect(academyToNote({ ...academy, upcoming: true }).preview).toBe("Halifax · Upcoming");
    expect(academyToNote({ ...academy, upcoming: false }).preview).toBe("Halifax");
    expect(academyToNote(academy).preview).not.toContain("Upcoming");
  });

  it("has a non-empty body of plain strings", () => {
    const { body } = academyToNote(academy);
    expect(body.length).toBeGreaterThan(0);
    for (const paragraph of body) {
      expect(typeof paragraph).toBe("string");
      expect(paragraph.trim()).not.toBe("");
    }
  });
});

describe("BJJ section stays in sync with BJJ_ACADEMIES", () => {
  const derivedSlugs = BJJ_ACADEMIES.map((a) => `bjj-${a.id}`);

  it("has exactly one note per academy, in the same order", () => {
    const bjjSlugs = NOTES.filter((n) => n.categoryId === "bjj").map((n) => n.id);
    expect(bjjSlugs).toEqual(derivedSlugs);
    for (const slug of derivedSlugs) expect(NOTES.filter((n) => n.id === slug)).toHaveLength(1);
  });

  it("matches each academy's name and preview", () => {
    BJJ_ACADEMIES.forEach((a) => {
      expect(findNote(`bjj-${a.id}`)).toEqual(academyToNote(a));
    });
  });

  it("makes the grouped BJJ section the same length as BJJ_ACADEMIES", () => {
    const group = groupNotes().find((g) => g.category.id === "bjj");
    expect(group?.notes).toHaveLength(BJJ_ACADEMIES.length);
    expect(group?.notes.map((n) => n.id)).toEqual(derivedSlugs);
  });

  it("has no note with the old hand-written slug \"bjj\"", () => {
    expect(findNote("bjj")).toBeUndefined();
    expect(NOTES.some((n) => n.id === "bjj")).toBe(false);
  });

  it("keeps every slug unique", () => {
    const ids = NOTES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives gym notes no date and written notes a date", () => {
    for (const n of NOTES) {
      if (n.categoryId === "bjj") expect(n.date).toBeUndefined();
    }
    expect(findNote("beyondsight")?.date).toBeDefined();
  });

  it("keeps Hobbies defined but hidden while it has no notes", () => {
    expect(NOTE_CATEGORIES.map((c) => c.id)).toContain("hobbies");
    expect(NOTES.some((n) => n.categoryId === "hobbies")).toBe(false);
    expect(groupNotes().map((g) => g.category.id)).not.toContain("hobbies");
  });

  it("orders the visible groups Projects, BJJ, Experimentation", () => {
    expect(groupNotes().map((g) => g.category.name)).toEqual(["Projects", "BJJ", "Experimentation"]);
  });

  it("throws NotesDataError when a hand-written slug collides with a derived one", () => {
    const first = BJJ_ACADEMIES[0] as BjjAcademy;
    const handWritten: Note = { ...note(`bjj-${first.id}`, "projects") };
    const notes = [handWritten, ...BJJ_ACADEMIES.map(academyToNote)];
    expect(() => groupNotes(notes)).toThrow(NotesDataError);
    expect(() => groupNotes(notes)).toThrow(new RegExp(`Duplicate note slug "bjj-${first.id}"`));
  });
});
