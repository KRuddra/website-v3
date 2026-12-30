import type { EntryDraft, GuestbookEntry, Stroke } from "@/types/guestbook";
import { BodyError, readJsonBody } from "./cappedBody";
import type { RateLimiter } from "./chatRateLimit";
import type { DailyPass, PassDecision } from "./dailyPass";
import { describeFailure, visitorOf } from "./claudeChatApi";
import { GuestbookDraftError, isPenId, normalizeDraft, validateDraft } from "./guestbook";
import { readStrokeSize } from "./guestbookPens";
import { showsInk } from "./guestbookRaster";
import type { Moderator } from "./guestbookModeration";
import { extractSigner } from "./guestbookSigner";
import { GuestbookStoreError } from "./guestbookStore";
import type { GuestbookStore } from "./guestbookStore";
import { lookupFor } from "./guestbookVisitor";
import { scrubGoogleKeys, scrubSecret, scrubSupabaseKeys } from "./scrubSecret";

/**
 * The largest legal drawing (3000 points, every coordinate at its widest, 200 strokes each with its pen and size,
 * a 40-character name) is about 36 KB of JSON, so 64 KB leaves well over half again.
 */
export const MAX_BODY_BYTES = 64 * 1024;
/** Vercel refuses responses over 4.5 MB; the list stops well short of that. */
export const MAX_LIST_RESPONSE_BYTES = 1_500_000;
/** Attempts per visitor per day, including refused and failed ones (each costs a moderation call). */
export const POSTS_PER_VISITOR = 5;
export const POSTS_TOTAL = 100;
/** Retry-After for a post refused because the same visitor's earlier post is still being processed. */
const HELD_RETRY_AFTER_SECONDS = 5;

/** Raised when the body does not have the shape of a draft. The message is for logs only. */
export class GuestbookRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuestbookRequestError";
  }
}

/** Where the entry is, as far as one request knows: "no" releases the pass, "yes" uses it up, "unknown" keeps it held. */
interface Progress {
  stored: "no" | "unknown" | "yes";
}

export interface GuestbookHandlerDeps {
  /** Undefined when Supabase is not configured. */
  store: GuestbookStore | undefined;
  /** Undefined when posting must stay off (no Gemini key, or GOOGLE_GENAI_DEBUG set). */
  moderate: Moderator | undefined;
  /** Why `moderate` is undefined; logged, never sent to the client. */
  moderationOffReason: string;
  /** Caps attempts, which each cost a moderation call. */
  limiter: RateLimiter;
  /** The in-flight lock; for a visitor with no database lookup ("local") it also remembers a stored post. */
  dailyPass: DailyPass;
  now: () => number;
  /** One scrubbed line per rejection or failure. */
  log: (line: string) => void;
  trustForwardedFor: boolean;
  /** Configured secret values, scrubbed from every log line on top of the key patterns. */
  secrets: readonly string[];
}

// ---- request shape ----

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseStroke(value: unknown): Stroke {
  if (!isRecord(value) || !isPenId(value.pen) || !Array.isArray(value.points)) throw new GuestbookRequestError("a stroke has the wrong shape");
  const points: unknown[] = value.points;
  if (!points.every((p) => typeof p === "number")) throw new GuestbookRequestError("a stroke has non-numeric points");
  // No size is an older client: thin, as strokes were before sizes.
  const size = readStrokeSize(value.size);
  if (size === undefined) throw new GuestbookRequestError("a stroke has an unknown size");
  return { pen: value.pen, size, points: points as number[] };
}

function parseNote(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new GuestbookRequestError("note must be a string");
  return value;
}

function parseStrokes(value: unknown): Stroke[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new GuestbookRequestError("strokes must be an array");
  return (value as unknown[]).map(parseStroke);
}

/** Shape check, then the shared normalise and validate: the same rules the form applies. Throws a request or draft error. */
export function parseDraftRequest(value: unknown): EntryDraft {
  if (!isRecord(value) || typeof value.name !== "string") throw new GuestbookRequestError("name must be a string");
  const draft = normalizeDraft({ name: value.name, note: parseNote(value.note), strokes: parseStrokes(value.strokes) });
  validateDraft(draft);
  return withoutWipedDrawing(draft);
}

/**
 * A drawing whose ink is all wiped by its own erasers shows nothing: it is treated as no drawing, as an
 * eraser-only one is (refused when there is no note, stored as none beside a note). The check is the moderator's
 * own raster, which leans towards leaving ink, so it only drops drawings that are clearly blank.
 */
function withoutWipedDrawing(draft: EntryDraft): EntryDraft {
  if (draft.strokes.length === 0 || showsInk(draft.strokes)) return draft;
  const blank = { ...draft, strokes: [] };
  validateDraft(blank);
  return blank;
}

// ---- responses ----

function json(body: Record<string, unknown>, status: number, extra: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra },
  });
}

function describeGuestbookFailure(error: unknown): string {
  if (error instanceof GuestbookStoreError) return `GuestbookStoreError ${error.message}`;
  return describeFailure(error);
}

const EMPTY_LIST_BYTES = Buffer.byteLength(JSON.stringify({ entries: [], total: Number.MAX_SAFE_INTEGER }));

/** Entries, in the order given (newest first), up to the point where the serialised response would pass `maxBytes`: the oldest are dropped. */
export function capEntriesBySize(entries: readonly GuestbookEntry[], maxBytes: number): GuestbookEntry[] {
  const kept: GuestbookEntry[] = [];
  let bytes = EMPTY_LIST_BYTES;
  for (const entry of entries) {
    // One more byte for the comma between entries.
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (bytes > maxBytes) break;
    kept.push(entry);
  }
  return kept;
}

/** The guestbook's two handlers with their collaborators injected, so tests never touch the network. */
export function createGuestbookHandlers(deps: GuestbookHandlerDeps): {
  get: (request: Request) => Promise<Response>;
  post: (request: Request) => Promise<Response>;
} {
  function scrub(line: string): string {
    const known = deps.secrets.reduce((text, secret) => scrubSecret(text, secret), line);
    return scrubSupabaseKeys(scrubGoogleKeys(known));
  }

  function fail(status: number, error: string, label: string, extra?: Record<string, string>): Response {
    deps.log(scrub(`[guestbook] ${status} ${label}`));
    return json({ error }, status, extra);
  }

  async function get(): Promise<Response> {
    if (!deps.store) return fail(503, "not_configured", "no database config");
    try {
      const { entries, total } = await deps.store.list();
      // The total counts every visible entry; only the entries sent are capped.
      return json({ entries: capEntriesBySize(entries, MAX_LIST_RESPONSE_BYTES), total }, 200);
    } catch (error) {
      return fail(502, "upstream", describeGuestbookFailure(error));
    }
  }

  async function readDraft(request: Request): Promise<EntryDraft | Response> {
    try {
      return parseDraftRequest(await readJsonBody(request, MAX_BODY_BYTES));
    } catch (error) {
      if (error instanceof BodyError || error instanceof GuestbookRequestError || error instanceof GuestbookDraftError) {
        return fail(400, "invalid_request", `${error.name} ${error.message}`);
      }
      throw error;
    }
  }

  async function moderated(moderate: Moderator, draft: EntryDraft): Promise<Response | null> {
    try {
      const verdict = await moderate(draft);
      return verdict.allow ? null : fail(422, "rejected", `rejected ${verdict.reason}`);
    } catch (error) {
      // Fail closed: nothing is stored unless the moderator clearly allowed it.
      return fail(502, "upstream", `moderation ${describeGuestbookFailure(error)}`);
    }
  }

  async function post(request: Request): Promise<Response> {
    const draft = await readDraft(request);
    if (draft instanceof Response) return draft;
    const { store, moderate } = deps;
    if (!store) return fail(503, "not_configured", "no database config");
    if (!moderate) return fail(503, "not_configured", deps.moderationOffReason);

    const visitor = visitorOf(request, deps.trustForwardedFor);
    const attempt = deps.limiter.check(visitor, deps.now());
    if (!attempt.allowed) return rateLimited(attempt.retryAfterSeconds, "too many attempts");
    const pass = deps.dailyPass.reserve(visitor, deps.now());
    if (!pass.allowed) return passRefusedResponse(pass);
    return postHoldingPass(store, moderate, draft, visitor, request);
  }

  /** Runs the work that holds the pass and settles the pass by what became of the entry, however the work ends. */
  async function postHoldingPass(
    store: GuestbookStore,
    moderate: Moderator,
    draft: EntryDraft,
    visitor: string,
    request: Request,
  ): Promise<Response> {
    const progress: Progress = { stored: "no" };
    try {
      return (await alreadySigned(store, visitor)) ?? (await publish(store, moderate, draft, request, progress));
    } catch (error) {
      // Nothing here is expected to throw; if it does the visitor still gets the usual no-store 502.
      return fail(502, "upstream", `unexpected ${describeGuestbookFailure(error)}`);
    } finally {
      settlePass(visitor, progress);
    }
  }

  function settlePass(visitor: string, progress: Progress): void {
    if (progress.stored === "no" || (progress.stored === "yes" && lookupFor(visitor))) {
      // A stored post of a visitor the database can look up is remembered by the table, which is the source of
      // truth: a deleted row must free them at once, so the pass is not kept.
      deps.dailyPass.release(visitor);
      return;
    }
    // "unknown" counts as stored: the insert may have committed, so a retry is told it has already signed
    // rather than letting a second copy through. A visitor with no database lookup ("local") has only this.
    deps.dailyPass.markUsed(visitor);
  }

  function passRefusedResponse(refusal: Extract<PassDecision, { allowed: false }>): Response {
    if (refusal.reason === "used") return alreadySignedResponse(refusal.retryAfterSeconds);
    if (refusal.reason === "held") return rateLimited(HELD_RETRY_AFTER_SECONDS, "post already in flight");
    return rateLimited(refusal.retryAfterSeconds, "pass table full");
  }

  /**
   * The one-post-per-person rule, checked against the stored entries (hidden ones count, however old) so it holds
   * across server instances and restarts, and a deleted row frees the visitor. The in-memory pass only stops two
   * posts sent at the same moment. Off Vercel there is no trustworthy address, so only the in-memory pass applies.
   */
  async function alreadySigned(store: GuestbookStore, visitor: string): Promise<Response | null> {
    if (!lookupFor(visitor)) return null;
    try {
      return (await store.hasSigned(visitor)) ? alreadySignedResponse() : null;
    } catch (error) {
      return fail(502, "upstream", describeGuestbookFailure(error));
    }
  }

  function rateLimited(retryAfterSeconds: number, why: string): Response {
    return fail(429, "rate_limited", why, { "Retry-After": String(retryAfterSeconds) });
  }

  /** The visitor already has an entry: the body says so. Retry-After only when waiting would help (the in-memory pass expires; a stored entry does not). */
  function alreadySignedResponse(retryAfterSeconds?: number): Response {
    deps.log(scrub("[guestbook] 429 already posted"));
    const extra: Record<string, string> = retryAfterSeconds === undefined ? {} : { "Retry-After": String(retryAfterSeconds) };
    return json({ error: "rate_limited", reason: "already_signed" }, 429, extra);
  }

  async function publish(store: GuestbookStore, moderate: Moderator, draft: EntryDraft, request: Request, progress: Progress): Promise<Response> {
    const refused = await moderated(moderate, draft);
    if (refused) return refused;
    const signer = extractSigner(request, deps.trustForwardedFor);
    // From here the row may exist, whatever happens, until the store says otherwise.
    progress.stored = "unknown";
    let entry: GuestbookEntry;
    try {
      entry = await store.insert(draft, signer);
    } catch (error) {
      // Only a store error that says the database refused the row proves nothing was stored.
      if (error instanceof GuestbookStoreError && error.stored === "no") progress.stored = "no";
      return fail(502, "upstream", describeGuestbookFailure(error));
    }
    progress.stored = "yes";
    return json({ entry }, 201);
  }

  return { get, post };
}
