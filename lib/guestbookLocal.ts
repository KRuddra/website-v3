import type { EntryDraft, GuestbookClient, GuestbookEntry, GuestbookList, PostResult } from "@/types/guestbook";
import { GuestbookDraftError, normalizeDraft, validateDraft } from "./guestbook";

interface LocalGuestbookOptions {
  now: () => Date;
  makeId: () => string;
}

function prepare(draft: EntryDraft): EntryDraft | null {
  try {
    const clean = normalizeDraft(draft);
    validateDraft(clean);
    return clean;
  } catch (error) {
    if (error instanceof GuestbookDraftError) return null;
    throw error;
  }
}

/**
 * In-memory guestbook: the stand-in until the backend stage swaps in a client that talks to the
 * server. Starts empty and forgets everything on reload.
 */
export function createLocalGuestbook({ now, makeId }: LocalGuestbookOptions): GuestbookClient {
  const entries: GuestbookEntry[] = [];
  return {
    async list(): Promise<GuestbookList> {
      return { entries: [...entries].reverse(), total: entries.length };
    },
    async post(draft: EntryDraft): Promise<PostResult> {
      const clean = prepare(draft);
      if (!clean) return { status: "failed" };
      const entry: GuestbookEntry = {
        id: makeId(),
        number: entries.length + 1,
        name: clean.name,
        createdAt: now().toISOString(),
        note: clean.note === "" ? null : clean.note,
        strokes: clean.strokes.length === 0 ? null : clean.strokes,
      };
      entries.push(entry);
      return { status: "posted", entry };
    },
  };
}
