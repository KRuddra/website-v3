import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EntryDraft, GuestbookEntry, GuestbookList } from "@/types/guestbook";
import { visitorKey } from "./claudeChatApi";
import { parseEntries, parseEntry, parseTotal } from "./guestbookParse";
import type { GuestbookSigner } from "./guestbookSigner";
import { escapeLike, ipv6Patterns, lookupFor, quoteFilterValue } from "./guestbookVisitor";
import type { SignerLookup } from "./guestbookVisitor";

export const TABLE = "guestbook_entries";
/** Public columns only: the signer's columns are never selected. */
export const PUBLIC_COLUMNS = "id, number, name, note, strokes, created_at";
export const LIST_LIMIT = 200;
/**
 * Every Supabase fetch is aborted after this long, headers and body. Each query makes exactly one fetch (the
 * client's own GET retries are switched off with `.retry(false)`), so the server's worst case is a 20 s
 * moderation call plus two database calls (the already-signed check and the insert), which must stay under the browser's 30 s abort (`REQUEST_TIMEOUT_MS`).
 */
export const SUPABASE_TIMEOUT_MS = 4_000;

/** Whether the row of a failed write is in the table: "no" only when the database itself refused it. */
export type StoredState = "no" | "unknown";

/**
 * Raised when the database fails or hands back something unusable. The message never holds row content.
 * `stored` matters for an insert: a timeout or an unreadable answer may still have been committed ("unknown").
 */
export class GuestbookStoreError extends Error {
  constructor(
    message: string,
    readonly stored: StoredState,
  ) {
    super(message);
    this.name = "GuestbookStoreError";
  }
}

export interface GuestbookStore {
  /** Visible entries, newest first, at most `LIST_LIMIT`, and the exact number of visible entries. */
  list(): Promise<GuestbookList>;
  insert(draft: EntryDraft, signer: GuestbookSigner): Promise<GuestbookEntry>;
  /**
   * Whether any entry in the table, hidden or not, however old, belongs to the same visitor as `ip` (same
   * `visitorKey`: the IPv4 address, or the IPv6 /64). Throws a store error if `ip` is not a valid IP, or the query fails.
   */
  hasSigned(ip: string): Promise<boolean>;
}

/** Most candidate rows one lookup reads; the answer is confirmed in code, so this only bounds the response. */
export const CANDIDATES_LIMIT = 1000;

function ipOf(row: unknown): string | null {
  return isRecord(row) && typeof row.ip === "string" ? row.ip : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toIso(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

/** A database row in the shape `parseEntry` checks. Anything odd is passed on as is, so the parser drops it. */
export function rowToCandidate(row: unknown): unknown {
  if (!isRecord(row)) return null;
  return { id: row.id, number: row.number, name: row.name, createdAt: toIso(row.created_at), note: row.note, strokes: row.strokes };
}

/** An error the database itself reported carries a PostgREST or Postgres code; an abort or a network failure has none. */
function hasDatabaseCode(error: { code?: string } | null): boolean {
  return typeof error?.code === "string" && error.code !== "";
}

function messageOf(label: string, error: { code?: string } | null): string {
  const code = error?.code && /^[A-Za-z0-9_]{1,12}$/.test(error.code) ? ` ${error.code}` : "";
  return `${label}${code}`;
}

/** A failed read: nothing was written, whatever the error. */
function readFailure(label: string, error: { code?: string } | null): GuestbookStoreError {
  return new GuestbookStoreError(messageOf(label, error), "no");
}

/** A failed insert: "no" only when the database itself refused the row (an error code); an abort or network error may still have committed it. */
function insertFailure(error: { code?: string } | null): GuestbookStoreError {
  return new GuestbookStoreError(messageOf("insert failed", error), hasDatabaseCode(error) ? "no" : "unknown");
}

function insertRow(draft: EntryDraft, signer: GuestbookSigner): Record<string, unknown> {
  return {
    name: draft.name,
    note: draft.note === "" ? null : draft.note,
    strokes: draft.strokes.length === 0 ? null : draft.strokes,
    ip: signer.ip,
    country: signer.country,
    region: signer.region,
    city: signer.city,
    user_agent: signer.userAgent,
    referer: signer.referer,
    accept_language: signer.acceptLanguage,
  };
}

type FetchLike = typeof fetch;

/** Statuses a Response cannot be built with a body for. */
const NULL_BODY_STATUSES: readonly number[] = [101, 204, 205, 304];

function signalsOf(input: RequestInfo | URL, init: RequestInit | undefined): AbortSignal[] {
  const signals: AbortSignal[] = [];
  if (input instanceof Request) signals.push(input.signal);
  if (init?.signal) signals.push(init.signal);
  return signals;
}

/** The response with its body already read, so a stalled body is caught by the same timer. */
async function bufferedCopy(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  // The body is already decoded and whole: these two would describe the wire form.
  headers.delete("content-encoding");
  headers.delete("content-length");
  const body = NULL_BODY_STATUSES.includes(response.status) ? null : await response.arrayBuffer();
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * A fetch that aborts after `timeoutMs`, whatever signal the caller already passed (either one aborts it).
 * The abort surfaces as a fetch error, which the Supabase client reports as an error result: the store turns
 * that into `GuestbookStoreError`, and the handlers into 502.
 */
export function createTimedFetch(timeoutMs: number, baseFetch: FetchLike = (input, init) => fetch(input, init)): FetchLike {
  return async (input, init) => {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    try {
      const signal = AbortSignal.any([timeout.signal, ...signalsOf(input, init)]);
      return await bufferedCopy(await baseFetch(input, { ...init, signal }));
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createSupabaseStore(client: SupabaseClient): GuestbookStore {
  async function list(): Promise<GuestbookList> {
    // `count: "exact"` returns the number of visible rows in the same request, ignoring the limit.
    const { data, error, count } = await client
      .from(TABLE)
      .select(PUBLIC_COLUMNS, { count: "exact" })
      .eq("hidden", false)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT)
      .retry(false);
    if (error) throw readFailure("list failed", error);
    if (!Array.isArray(data)) throw new GuestbookStoreError("list returned no rows array", "no");
    const entries = parseEntries((data as unknown[]).map(rowToCandidate));
    return { entries, total: parseTotal(count, entries.length) };
  }

  async function insert(draft: EntryDraft, signer: GuestbookSigner): Promise<GuestbookEntry> {
    const { data, error } = await client.from(TABLE).insert(insertRow(draft, signer)).select(PUBLIC_COLUMNS).single();
    if (error) throw insertFailure(error);
    const entry = parseEntry(rowToCandidate(data));
    // The database answered, so the row is very likely there: the caller must not assume it is not.
    if (!entry) throw new GuestbookStoreError("insert returned an unreadable row", "unknown");
    return entry;
  }

  /** The `ip` filter that narrows the table to rows that may be the visitor's; never to rows that surely are. */
  function candidatesQuery(lookup: SignerLookup) {
    const base = client.from(TABLE).select("ip");
    // Stored text is whatever the header said (`::ffff:` form, brackets, a port), so an IPv4 address is matched inside the text.
    if (lookup.kind === "ipv4") return base.ilike("ip", `%${escapeLike(lookup.address)}%`);
    const patterns = ipv6Patterns(lookup.firstHextet).map((pattern) => `ip.ilike.${quoteFilterValue(pattern)}`);
    return base.or(patterns.join(","));
  }

  async function hasSigned(ip: string): Promise<boolean> {
    const key = visitorKey(ip);
    const lookup = lookupFor(key);
    if (!lookup) throw new GuestbookStoreError("lookup needs a valid IP address", "no");
    // No filter on `hidden` and none on time: any row of this visitor counts, wherever it is.
    const { data, error } = await candidatesQuery(lookup).order("created_at", { ascending: false }).limit(CANDIDATES_LIMIT).retry(false);
    if (error) throw readFailure("signed lookup failed", error);
    if (!Array.isArray(data)) throw new GuestbookStoreError("signed lookup returned no rows array", "no");
    return (data as unknown[]).some((row) => {
      const stored = ipOf(row);
      return stored !== null && visitorKey(stored) === key;
    });
  }

  return { list, insert, hasSigned };
}

/** A server-only client: the secret key bypasses row level security, so it must never reach a browser. */
export function createSupabaseGuestbookStore(url: string, secretKey: string): GuestbookStore {
  return createSupabaseStore(
    createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createTimedFetch(SUPABASE_TIMEOUT_MS) },
    }),
  );
}
