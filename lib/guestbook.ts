import type { EntryDraft, Stroke } from "@/types/guestbook";
import {
  ANONYMOUS_NAME,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MAX_POINTS_PER_DRAWING,
  MAX_POINTS_PER_STROKE,
  MAX_STROKES,
  NAME_MAX,
  NOTE_MAX,
} from "./guestbookLimits";
import { isPenId, isStrokeSize } from "./guestbookPens";
import { hasInk, thinStroke } from "./guestbookStrokes";

export { isPenId } from "./guestbookPens";

/** Raised when a draft breaks a guestbook rule. */
export class GuestbookDraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestbookDraftError";
  }
}

/** Cut to `max` characters without splitting a surrogate pair. */
function cut(text: string, max: number): string {
  return Array.from(text).slice(0, max).join("");
}

/**
 * Control and format characters, except the newline and the two joiners: emoji sequences (families,
 * flags, skin tones) and scripts such as Persian need U+200D and U+200C to render correctly.
 * `\p{Cs}` with the `u` flag matches only a lone surrogate (a valid pair is one code point), and Postgres
 * refuses text that holds one, so it goes too.
 */
const INVISIBLE = /(?![\n\u200C\u200D])[\p{Cc}\p{Cf}\p{Cs}]/gu;

/** False for text that is empty or made only of joiners, which would show as a blank. */
function hasVisibleText(text: string): boolean {
  return text.replace(/[\u200C\u200D]/g, "").trim() !== "";
}

export function normalizeName(raw: string): string {
  // Control and format characters (bidi overrides, zero-width marks) can reorder the signature or blank the name.
  const clean = raw.replace(/\s+/g, " ").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  const cutName = cut(clean, NAME_MAX).trim();
  return hasVisibleText(cutName) ? cutName : ANONYMOUS_NAME;
}

export function normalizeNote(raw: string): string {
  const unified = raw.replace(/\r\n?/g, "\n");
  const clean = unified.replace(INVISIBLE, "");
  const note = cut(clean.trim().replace(/\n{3,}/g, "\n\n"), NOTE_MAX).trim();
  return hasVisibleText(note) ? note : "";
}

/** Each stroke thinned. A drawing of nothing but eraser strokes shows nothing, so it is no drawing. */
function normalizeStrokes(strokes: Stroke[]): Stroke[] {
  return hasInk(strokes) ? strokes.map(thinStroke) : [];
}

/** Name, note and strokes normalised. A note with no visible text becomes "", and a drawing with no ink becomes none. */
export function normalizeDraft(draft: EntryDraft): EntryDraft {
  return { name: normalizeName(draft.name), note: normalizeNote(draft.note), strokes: normalizeStrokes(draft.strokes) };
}

function validateStroke(stroke: Stroke): void {
  if (!isPenId(stroke.pen)) throw new GuestbookDraftError(`Unknown pen "${String(stroke.pen)}"`);
  if (!isStrokeSize(stroke.size)) throw new GuestbookDraftError(`Unknown stroke size "${String(stroke.size)}"`);
  const { points } = stroke;
  if (points.length < 2 || points.length % 2 !== 0) throw new GuestbookDraftError("A stroke needs whole x, y pairs");
  if (points.length / 2 > MAX_POINTS_PER_STROKE) throw new GuestbookDraftError("A stroke has too many points");
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    if (!Number.isInteger(x) || !Number.isInteger(y)) throw new GuestbookDraftError("Points must be integers");
    if (x === undefined || y === undefined || x < 0 || x > CANVAS_WIDTH || y < 0 || y > CANVAS_HEIGHT) {
      throw new GuestbookDraftError("A point is outside the canvas");
    }
  }
}

/** An empty list is no drawing, which is fine here: whether the draft has anything at all is checked apart. */
function validateDrawing(strokes: Stroke[]): void {
  if (strokes.length > MAX_STROKES) throw new GuestbookDraftError("A drawing has too many strokes");
  let total = 0;
  for (const stroke of strokes) {
    validateStroke(stroke);
    total += stroke.points.length / 2;
  }
  if (total > MAX_POINTS_PER_DRAWING) throw new GuestbookDraftError("A drawing has too many points");
}

function validateNote(note: string): void {
  if (Array.from(note).length > NOTE_MAX) throw new GuestbookDraftError("A note is too long");
}

/** Throws `GuestbookDraftError` unless the draft can be posted. Run it on a normalised draft. */
export function validateDraft(draft: EntryDraft): void {
  if (Array.from(draft.name).length > NAME_MAX) throw new GuestbookDraftError("The name is too long");
  validateNote(draft.note);
  validateDrawing(draft.strokes);
  if (draft.note === "" && draft.strokes.length === 0) throw new GuestbookDraftError("A post needs a note or a drawing");
}
