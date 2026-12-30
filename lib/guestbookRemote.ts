import type { EntryDraft, GuestbookClient, GuestbookEntry, GuestbookList, PostResult } from "@/types/guestbook";
import { parseEntry, parseTotal } from "./guestbookParse";

export const REQUEST_TIMEOUT_MS = 30_000;
const ENDPOINT = "/api/guestbook";

type FetchLike = typeof fetch;

/** Raised when the list request fails or answers with something that is not a list. */
export class GuestbookLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestbookLoadError";
  }
}

/** Runs one request with a 30 s abort (`REQUEST_TIMEOUT_MS`); the timer is always cleared. */
async function withAbort<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function fieldOf(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null && name in body ? (body as Record<string, unknown>)[name] : undefined;
}

function postedResult(body: unknown): PostResult {
  const entry = typeof body === "object" && body !== null && "entry" in body ? parseEntry(body.entry) : null;
  return entry ? { status: "posted", entry } : { status: "failed" };
}

/** A 429 whose body names the reason "already_signed" is the one-post-per-person limit; any other 429 is the general one. */
function rateLimitedResult(body: unknown): PostResult {
  const reason = typeof body === "object" && body !== null && "reason" in body ? body.reason : undefined;
  return reason === "already_signed" ? { status: "already_signed" } : { status: "rate_limited" };
}

async function resultOf(response: Response): Promise<PostResult> {
  if (response.status === 201) return postedResult(await readJson(response));
  if (response.status === 422) return { status: "rejected" };
  if (response.status === 429) return rateLimitedResult(await readJson(response));
  return { status: "failed" };
}

/** The guestbook over HTTP. `list` rejects on any problem; `post` never rejects. */
export function createRemoteGuestbook(fetchImpl: FetchLike = (input, init) => fetch(input, init)): GuestbookClient {
  async function list(): Promise<GuestbookList> {
    // The body is read inside the timed section too: a stalled body is aborted like a stalled request.
    const body = await withAbort(async (signal) => {
      const response = await fetchImpl(ENDPOINT, { signal, cache: "no-store" });
      if (response.status !== 200) throw new GuestbookLoadError(`list answered ${response.status}`);
      return readJson(response);
    });
    const entries = fieldOf(body, "entries");
    if (!Array.isArray(entries)) throw new GuestbookLoadError("list body has no entries array");
    // The hook parses and drops bad entries and checks the total again; a bad total is the number of entries here.
    return { entries: entries as GuestbookEntry[], total: parseTotal(fieldOf(body, "total"), entries.length) };
  }

  async function post(draft: EntryDraft): Promise<PostResult> {
    try {
      return await withAbort(async (signal) => {
        const response = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
          signal,
        });
        return resultOf(response);
      });
    } catch {
      // A network error or the abort: the UI shows its generic "failed" state, which is what the contract asks for.
      return { status: "failed" };
    }
  }

  return { list, post };
}
