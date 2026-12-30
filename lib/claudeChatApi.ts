import type { ChatRateLimiter } from "@/lib/chatRateLimit";
import { MAX_MESSAGES, MAX_MESSAGE_CHARS, MAX_TOTAL_CHARS } from "@/lib/claudeChatLimits";
import { SYSTEM_PROMPT } from "@/lib/claudePersona";
import { scrubGoogleKeys, scrubSecret } from "@/lib/scrubSecret";

export const CHAT_MODEL = "gemini-3.5-flash-lite";
export const MAX_REPLY_TOKENS = 600;
export const MAX_BODY_BYTES = 32 * 1024;
export const LOCAL_VISITOR = "local";
const MAX_VISITOR_LENGTH = 64;

/** Raised when the request body breaks the contract. The message is for logs only, never for the client. */
export class ChatRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatRequestError";
  }
}

/** Raised when the model answered but gave nothing usable to show (refusal or no text). */
export class ChatReplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatReplyError";
  }
}

/** Raised when the upstream call outlives our own deadline. */
export class ChatTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatTimeoutError";
  }
}

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

/** One text part of a turn, in the shape the Gemini Interactions API reads and writes. */
export interface ChatTextPart {
  type: "text";
  text: string;
}

/** A conversation step. Requests only hold user_input and model_output. Replies may also hold `thought` and others, which are never shown. */
export interface ChatStep {
  type: string;
  content?: ReadonlyArray<{ type: string; text?: string }>;
  error?: unknown;
}

export interface InteractionRequest {
  model: typeof CHAT_MODEL;
  input: Array<{ type: "user_input" | "model_output"; content: ChatTextPart[] }>;
  system_instruction: string;
  generation_config: { thinking_level: "minimal"; max_output_tokens: number };
  store: false;
}

export interface InteractionResult {
  status: string;
  steps?: readonly ChatStep[];
}

export type CreateInteraction = (request: InteractionRequest) => Promise<InteractionResult>;

export interface ChatHandlerDeps {
  /** Undefined when no key is configured. */
  apiKey: string | undefined;
  createInteraction: CreateInteraction;
  limiter: ChatRateLimiter;
  now: () => number;
  /** One scrubbed line per failure. */
  log: (line: string) => void;
  /** Whether `x-forwarded-for` may be believed (only on Vercel, which sets it). */
  trustForwardedFor: boolean;
}

// ---- validation ----

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTurn(raw: unknown, index: number): ChatTurn {
  if (!isRecord(raw)) throw new ChatRequestError(`message ${index} is not an object`);
  const { role, text } = raw;
  if (role !== "user" && role !== "assistant") throw new ChatRequestError(`message ${index} has an unknown role`);
  if (typeof text !== "string") throw new ChatRequestError(`message ${index} has no text`);
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_MESSAGE_CHARS) {
    throw new ChatRequestError(`message ${index} text must be 1 to ${MAX_MESSAGE_CHARS} characters`);
  }
  return { role, text: trimmed };
}

/** The API rejects a conversation that starts with an assistant turn: it must start and end with the user and alternate. */
function assertAlternating(turns: readonly ChatTurn[]): void {
  turns.forEach((turn, index) => {
    const expected = index % 2 === 0 ? "user" : "assistant";
    if (turn.role !== expected) throw new ChatRequestError("messages must start with the user and alternate");
  });
  if (turns[turns.length - 1]?.role !== "user") throw new ChatRequestError("the last message must be from the user");
}

/** Checks a parsed JSON body against the contract and returns the trimmed turns. */
export function parseChatRequest(body: unknown): ChatTurn[] {
  if (!isRecord(body) || !Array.isArray(body.messages)) throw new ChatRequestError("messages must be an array");
  const raw: unknown[] = body.messages;
  if (raw.length < 1 || raw.length > MAX_MESSAGES) throw new ChatRequestError(`messages must hold 1 to ${MAX_MESSAGES} entries`);
  const turns = raw.map(parseTurn);
  assertAlternating(turns);
  const total = turns.reduce((sum, turn) => sum + turn.text.length, 0);
  if (total > MAX_TOTAL_CHARS) throw new ChatRequestError(`the messages together exceed ${MAX_TOTAL_CHARS} characters`);
  return turns;
}

/** A stream error (the client aborting mid-upload) is a bad request, not a server fault. */
async function readChunk(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<ReadableStreamReadResult<Uint8Array>> {
  try {
    return await reader.read();
  } catch {
    throw new ChatRequestError("body stream failed");
  }
}

/** Reads the body as text, counting bytes as they arrive and stopping at the first chunk over the limit. */
async function readCapped(request: Request): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await readChunk(reader);
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ChatRequestError("body too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new ChatRequestError("body too large");
  const text = await readCapped(request);
  try {
    return JSON.parse(text);
  } catch {
    throw new ChatRequestError("body is not valid JSON");
  }
}

// ---- reply extraction ----

/** An interaction that ended in one of these states carries usable text. `incomplete` is the token cap. */
const USABLE_STATUSES: ReadonlySet<string> = new Set(["completed", "incomplete", "requires_continuation"]);

function stepsOfThisReply(steps: readonly ChatStep[]): readonly ChatStep[] {
  const lastInput = steps.map((step) => step.type).lastIndexOf("user_input");
  return steps.slice(lastInput + 1);
}

function textOfStep(step: ChatStep): string[] {
  return (step.content ?? []).flatMap((part) => (part.type === "text" && typeof part.text === "string" ? [part.text] : []));
}

/** Statuses worth naming in a log line. The status comes from upstream, so anything else is not echoed. */
const KNOWN_FAILURE_STATUSES: ReadonlySet<string> = new Set([
  "failed",
  "cancelled",
  "requires_action",
  "in_progress",
  "budget_exceeded",
  "queued",
  "idle",
]);

function loggableStatus(status: unknown): string {
  return typeof status === "string" && KNOWN_FAILURE_STATUSES.has(status) ? status : "unexpected-status";
}

/**
 * Joins the text parts of the model_output steps. Steps and parts are found by type, never by position,
 * so `thought` steps (and any other kind) are never shown. A failed or blocked interaction is an error,
 * and so is an empty one.
 */
export function extractReply(result: InteractionResult): string {
  if (!USABLE_STATUSES.has(result.status)) throw new ChatReplyError(`interaction ${loggableStatus(result.status)}`);
  const outputs = stepsOfThisReply(result.steps ?? []).filter((step) => step.type === "model_output");
  if (outputs.some((step) => step.error)) throw new ChatReplyError("model output carried an error");
  const text = outputs.flatMap(textOfStep).join("").trim();
  if (text === "") throw new ChatReplyError("model returned no text");
  return text;
}

// ---- request building ----

function toStep(turn: ChatTurn): InteractionRequest["input"][number] {
  return { type: turn.role === "user" ? "user_input" : "model_output", content: [{ type: "text", text: turn.text }] };
}

/** Stateless: the whole history goes every time and `store: false` stops Google keeping it. No sampling parameters (ignored on current models). */
export function buildRequest(turns: readonly ChatTurn[]): InteractionRequest {
  return {
    model: CHAT_MODEL,
    input: turns.map(toStep),
    system_instruction: SYSTEM_PROMPT,
    generation_config: { thinking_level: "minimal", max_output_tokens: MAX_REPLY_TOKENS },
    store: false,
  };
}

// ---- failures ----

function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  return typeof error.status === "number" ? error.status : undefined;
}

/**
 * Class and HTTP status only: upstream messages can echo request content, so they are never logged.
 * Quota exhaustion (429 / RESOURCE_EXHAUSTED) is the normal ceiling on the free tier and lands here like any other failure.
 */
export function describeFailure(error: unknown): string {
  if (error instanceof ChatReplyError) return `ChatReplyError ${error.message}`;
  if (!(error instanceof Error)) return "Unknown error";
  const status = statusOf(error);
  const name = error.constructor.name || error.name;
  return status === undefined ? name : `${name} ${status}`;
}

/**
 * Runs `work` with an AbortSignal and a hard deadline. The timer is the safety net: it rejects even if the
 * SDK ignores the signal. It is always cleared, and a late result of `work` is ignored.
 */
export function withDeadline<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new ChatTimeoutError(`no answer within ${ms} ms`));
    }, ms);
    work(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function json(body: Record<string, string>, status: number, extra: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra },
  });
}

/** 503 for a deployment where chat must stay off. One log line, no values. */
export function disabledResponse(log: (line: string) => void, reason: string): Response {
  log(`[claude-chat] 503 ${reason}`);
  return json({ error: "not_configured" }, 503);
}

export function visitorOf(request: Request, trustForwardedFor: boolean): string {
  if (!trustForwardedFor) return LOCAL_VISITOR;
  const first = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? visitorKey(first) : LOCAL_VISITOR;
}

const DOTTED_IPV4 = String.raw`\d{1,3}(?:\.\d{1,3}){3}`;
const IPV4_SHAPE = new RegExp(`^${DOTTED_IPV4}$`);
const IPV4_WITH_PORT = new RegExp(`^(${DOTTED_IPV4}):\\d{1,5}$`);
const IPV4_MAPPED = new RegExp(`^::ffff:(${DOTTED_IPV4})$`, "i");

/** Brackets, a `%zone`, a port after a dotted IPv4 and the `::ffff:` of a mapped IPv4 removed, so one address has one spelling. */
function cleanAddress(address: string): string {
  let clean = address.trim().slice(0, MAX_VISITOR_LENGTH);
  if (clean.startsWith("[")) clean = clean.slice(1).split("]", 1)[0] ?? "";
  clean = clean.split("%", 1)[0] ?? "";
  const mapped = IPV4_MAPPED.exec(clean);
  if (mapped?.[1]) return mapped[1];
  return IPV4_WITH_PORT.exec(clean)?.[1] ?? clean;
}

function isPlausibleIpv4(address: string): boolean {
  return IPV4_SHAPE.test(address) && address.split(".").every((octet) => Number(octet) <= 255);
}

/** Hex groups with at most one "::" and at most eight groups in all (a "::" stands for at least one). */
function isPlausibleIpv6(address: string): boolean {
  if (!/^[0-9a-f:]+$/i.test(address) || !address.includes(":")) return false;
  const halves = address.split("::");
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half === "" ? [] : half.split(":")));
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return false;
  return halves.length === 2 ? groups.length <= 7 : groups.length === 8;
}

/** The first four groups of a plausible IPv6 address, with "::" expanded, as a /64 key. */
function ipv6Prefix(address: string): string {
  const [head = "", tail = ""] = address.toLowerCase().split("::", 2);
  const groups = head.split(":").filter((g) => g !== "");
  if (address.includes("::")) {
    const rest = tail.split(":").filter((g) => g !== "");
    while (groups.length + rest.length < 8) groups.push("0");
    groups.push(...rest);
  }
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * IPv4 as is, with an IPv4-mapped IPv6 address (`::ffff:1.2.3.4`) sharing the key of its plain form. IPv6 by its /64
 * (first four groups), since one subscriber holds a whole /64 and can rotate inside it. Anything that is neither a
 * plausible IPv4 nor IPv6 is keyed by its cleaned text, never by a /64 built from garbage.
 */
export function visitorKey(address: string): string {
  const clean = cleanAddress(address);
  if (isPlausibleIpv4(clean)) return clean;
  return isPlausibleIpv6(clean) ? ipv6Prefix(clean) : clean;
}

/**
 * The POST handler with its collaborators injected, so tests never touch the network.
 * Order matters: validation, then key, then rate limit, then the API call. A bad body
 * must not spend quota, and a missing key must not spend it either.
 */
export function createChatHandler(deps: ChatHandlerDeps): (request: Request) => Promise<Response> {
  function fail(status: number, error: string, label: string, extra?: Record<string, string>): Response {
    const line = `[claude-chat] ${status} ${label}`;
    const scrubbed = scrubGoogleKeys(line);
    deps.log(deps.apiKey ? scrubSecret(scrubbed, deps.apiKey) : scrubbed);
    return json({ error }, status, extra);
  }

  async function ask(turns: ChatTurn[]): Promise<Response> {
    try {
      const reply = extractReply(await deps.createInteraction(buildRequest(turns)));
      return json({ reply }, 200);
    } catch (error) {
      return fail(502, "upstream", describeFailure(error));
    }
  }

  return async function handle(request: Request): Promise<Response> {
    let turns: ChatTurn[];
    try {
      turns = parseChatRequest(await readBody(request));
    } catch (error) {
      if (error instanceof ChatRequestError) return fail(400, "invalid_request", `ChatRequestError ${error.message}`);
      throw error;
    }
    if (!deps.apiKey) return fail(503, "not_configured", "no API key");

    const decision = deps.limiter.check(visitorOf(request, deps.trustForwardedFor), deps.now());
    if (!decision.allowed) {
      return fail(429, "rate_limited", "over the limit", { "Retry-After": String(decision.retryAfterSeconds) });
    }
    return ask(turns);
  };
}
