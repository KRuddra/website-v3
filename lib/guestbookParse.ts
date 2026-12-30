import type { EntryDraft, GuestbookEntry, GuestbookList, PostResult, Stroke } from "@/types/guestbook";
import { GuestbookDraftError, isPenId, normalizeDraft, validateDraft } from "./guestbook";
import { readStrokeSize } from "./guestbookPens";

/** Raised when a client hands back something that is not a list of entries. */
export class GuestbookParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestbookParseError";
  }
}

/** Longest id or timestamp string accepted from a client. */
const ID_MAX = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStroke(value: unknown): Stroke | null {
  if (!isRecord(value) || !isPenId(value.pen) || !Array.isArray(value.points)) return null;
  const points: unknown[] = value.points;
  if (!points.every((p) => typeof p === "number")) return null;
  // Rows saved before sizes existed have none: they were drawn thin.
  const size = readStrokeSize(value.size);
  if (size === undefined) return null;
  return { pen: value.pen, size, points: points as number[] };
}

function parseStrokes(value: unknown): Stroke[] | null {
  if (!Array.isArray(value)) return null;
  const strokes: Stroke[] = [];
  for (const raw of value as unknown[]) {
    const stroke = parseStroke(raw);
    if (!stroke) return null;
    strokes.push(stroke);
  }
  return strokes;
}

/** A note is a string or null; anything else is not a note. `undefined` is "not given". */
function parseNote(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : undefined;
}

/** Strokes are a list of strokes or null. `undefined` means the value is the wrong shape. */
function parseDrawing(value: unknown): Stroke[] | null | undefined {
  if (value === null || value === undefined) return null;
  return parseStrokes(value) ?? undefined;
}

function isValidId(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value.length <= ID_MAX;
}

function isValidDate(value: unknown): value is string {
  return typeof value === "string" && value.length <= ID_MAX && !Number.isNaN(Date.parse(value));
}

/** Name, note and strokes must pass the same rules a draft does, before and after normalising. Null when they do not. */
function passesDraftRules(draft: EntryDraft): EntryDraft | null {
  try {
    validateDraft(draft);
    const clean = normalizeDraft(draft);
    validateDraft(clean);
    return clean;
  } catch (error) {
    if (error instanceof GuestbookDraftError) return null;
    throw error;
  }
}

/** One entry from an untrusted source, or null when any field is the wrong type or out of limits, or it has neither a note nor a drawing. */
export function parseEntry(value: unknown): GuestbookEntry | null {
  if (!isRecord(value)) return null;
  const { id, number, name, createdAt } = value;
  if (!isValidId(id) || !isValidDate(createdAt) || typeof name !== "string") return null;
  if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 0) return null;
  const note = parseNote(value.note);
  const strokes = parseDrawing(value.strokes);
  if (note === undefined || strokes === undefined) return null;
  const clean = passesDraftRules({ name, note: note ?? "", strokes: strokes ?? [] });
  if (!clean) return null;
  return {
    id,
    number,
    name: clean.name,
    createdAt,
    note: clean.note === "" ? null : clean.note,
    strokes: clean.strokes.length === 0 ? null : clean.strokes,
  };
}

/** A visible-entries count if it is a non-negative integer, otherwise `fallback`. */
export function parseTotal(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : fallback;
}

/** An untrusted `{ entries, total }`: the valid entries, and a total that falls back to how many of them there are. */
export function parseList(value: unknown): GuestbookList {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new GuestbookParseError("The guestbook list is not an object");
  const record = value as Record<string, unknown>;
  const entries = parseEntries(record.entries);
  return { entries, total: parseTotal(record.total, entries.length) };
}

/** The valid entries of an untrusted list, in order; invalid ones and repeated ids are dropped. */
export function parseEntries(value: unknown): GuestbookEntry[] {
  if (!Array.isArray(value)) throw new GuestbookParseError("The guestbook list is not an array");
  const seen = new Set<string>();
  const entries: GuestbookEntry[] = [];
  for (const raw of value as unknown[]) {
    const entry = parseEntry(raw);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
  }
  return entries;
}

/** A post result from an untrusted source: anything unrecognised, or a `posted` with a bad entry, is `failed`. */
export function parsePostResult(value: unknown): PostResult {
  if (!isRecord(value)) return { status: "failed" };
  switch (value.status) {
    case "rejected":
      return { status: "rejected" };
    case "rate_limited":
      return { status: "rate_limited" };
    case "already_signed":
      return { status: "already_signed" };
    case "posted": {
      const entry = parseEntry(value.entry);
      return entry ? { status: "posted", entry } : { status: "failed" };
    }
    default:
      return { status: "failed" };
  }
}
