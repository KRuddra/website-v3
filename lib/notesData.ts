import { BJJ_ACADEMIES } from "@/lib/bjjAcademies";
import type { BjjAcademy } from "@/types/bjj";
import type { Note, NoteCategory, NoteGroup } from "@/types/phone";

/** Raised when the notes data is inconsistent: an unknown category or a repeated slug. */
export class NotesDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotesDataError";
  }
}

/** Section headers of the Notes list, in display order. Edit here to add a category. */
export const NOTE_CATEGORIES: readonly NoteCategory[] = [
  { id: "projects", name: "Projects" },
  { id: "bjj", name: "BJJ" },
  { id: "hobbies", name: "Hobbies" },
  { id: "experimentation", name: "Experimentation" },
];

const PLACEHOLDER_PREVIEW = "Post coming soon";
const PLACEHOLDER_BODY = ["Post coming soon."];

/** The hand-written posts. Edit here to add one; `groupNotes` places it under its category. */
const WRITTEN_NOTES: readonly Note[] = [
  {
    id: "beyondsight",
    title: "BeyondSight",
    categoryId: "projects",
    date: "Sep 2025",
    preview: PLACEHOLDER_PREVIEW,
    body: PLACEHOLDER_BODY,
  },
  {
    id: "ml",
    title: "ML",
    categoryId: "experimentation",
    date: "Nov 2026",
    preview: PLACEHOLDER_PREVIEW,
    body: PLACEHOLDER_BODY,
  },
];

/** The BJJ-section note for one gym: no date, and the city (plus "Upcoming") as its preview. */
export function academyToNote(academy: BjjAcademy): Note {
  return {
    id: `bjj-${academy.id}`,
    title: academy.name,
    categoryId: "bjj",
    preview: academy.upcoming ? `${academy.city} · Upcoming` : academy.city,
    body: PLACEHOLDER_BODY,
  };
}

/** Every note: the hand-written posts, then one per myBJJ academy. */
export const NOTES: readonly Note[] = [...WRITTEN_NOTES, ...BJJ_ACADEMIES.map(academyToNote)];

function assertUniqueSlugs(notes: readonly Note[]): void {
  const seen = new Set<string>();
  for (const note of notes) {
    if (seen.has(note.id)) throw new NotesDataError(`Duplicate note slug "${note.id}"`);
    seen.add(note.id);
  }
}

function assertKnownCategories(notes: readonly Note[], categories: readonly NoteCategory[]): void {
  const known = new Set(categories.map((category) => category.id));
  for (const note of notes) {
    if (!known.has(note.categoryId)) {
      throw new NotesDataError(`Note "${note.id}" has unknown category "${note.categoryId}"`);
    }
  }
}

/**
 * Notes grouped by category, in category order and then note order. Categories
 * with no notes are left out. Throws `NotesDataError` for an unknown category
 * or a duplicate slug.
 */
export function groupNotes(
  notes: readonly Note[] = NOTES,
  categories: readonly NoteCategory[] = NOTE_CATEGORIES,
): NoteGroup[] {
  assertUniqueSlugs(notes);
  assertKnownCategories(notes, categories);
  return categories
    .map((category) => ({ category, notes: notes.filter((note) => note.categoryId === category.id) }))
    .filter((group) => group.notes.length > 0);
}

/** The note with this slug, or `undefined`. */
export function findNote(slug: string, notes: readonly Note[] = NOTES): Note | undefined {
  return notes.find((note) => note.id === slug);
}

/** "3 Notes", or "1 Note". */
export function noteCountLabel(count: number): string {
  return `${count} ${count === 1 ? "Note" : "Notes"}`;
}

/** True for a date string like "2026-11-10", which can be a `<time dateTime>`. */
export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}
