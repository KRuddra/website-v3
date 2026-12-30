import { afterEach, describe, expect, it, vi } from "vitest";
import { createChatRateLimiter } from "./chatRateLimit";
import type { ChatRateLimiter } from "./chatRateLimit";
import { CHAT_MODEL, MAX_REPLY_TOKENS, visitorKey, createChatHandler, extractReply, parseChatRequest, ChatRequestError, ChatReplyError, ChatTimeoutError, withDeadline } from "./claudeChatApi";
import type { ChatHandlerDeps, ChatStep, CreateInteraction, InteractionResult } from "./claudeChatApi";
import { SYSTEM_PROMPT } from "./claudePersona";

const KEY = "AIzaSyTestSecret_1234567890abcdefghijklmn";

function interaction(steps: ChatStep[], status = "completed"): InteractionResult {
  return { status, steps };
}

const text = (t: string) => ({ type: "text", text: t });
const output = (...parts: Array<{ type: string; text?: string }>): ChatStep => ({ type: "model_output", content: parts });
const thought: ChatStep = { type: "thought" };

function setup(overrides: Partial<ChatHandlerDeps> = {}, reply: InteractionResult = interaction([output(text("Hello there"))])) {
  const createInteraction = vi.fn<CreateInteraction>(async () => reply);
  const logs: string[] = [];
  const check = vi.fn<ChatRateLimiter["check"]>(() => ({ allowed: true }));
  const deps: ChatHandlerDeps = {
    apiKey: KEY,
    createInteraction,
    limiter: { check },
    now: () => 1_000,
    log: (line) => logs.push(line),
    trustForwardedFor: false,
    ...overrides,
  };
  return { handle: createChatHandler(deps), createInteraction, check, logs };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  return new Request("http://localhost/api/claude/chat", { method: "POST", body: raw, headers: { "content-type": "application/json", ...headers } });
}

const valid = { messages: [{ role: "user", text: "Where does Ruddra study?" }] };

/** Stands in for the SDK's error classes, which are not exported: a named Error with a numeric status. */
function upstreamError(name: string, status: number | undefined, message: string): Error {
  const Class = { [name]: class extends Error {} }[name]!;
  const error = new Class(message);
  if (status !== undefined) Object.assign(error, { status });
  return error;
}

describe("POST handler: statuses", () => {
  it("200 with the reply, no-store", async () => {
    const { handle } = setup();
    const res = await handle(post(valid));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: "Hello there" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it.each([
    ["not JSON", "{nope"],
    ["no messages", {}],
    ["empty array", { messages: [] }],
    ["bad role", { messages: [{ role: "system", text: "x" }] }],
    ["blank text", { messages: [{ role: "user", text: "   " }] }],
    ["text too long", { messages: [{ role: "user", text: "a".repeat(2001) }] }],
    ["too many messages", { messages: Array.from({ length: 13 }, () => ({ role: "user", text: "x" })) }],
    ["last from assistant", { messages: [{ role: "user", text: "x" }, { role: "assistant", text: "y" }] }],
    ["total too long", { messages: Array.from({ length: 5 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: "a".repeat(1900) })) }],
    ["array body", []],
  ])("400 invalid_request for %s", async (_name, body) => {
    const { handle } = setup();
    const res = await handle(post(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("400 for a body over 32 KB, by content-length and by actual size", async () => {
    const { handle, createInteraction } = setup();
    const big = JSON.stringify({ messages: [{ role: "user", text: "x" }], pad: "p".repeat(33 * 1024) });
    expect((await handle(post(big))).status).toBe(400);
    expect((await handle(post(valid, { "content-length": "99999" }))).status).toBe(400);
    expect(createInteraction).not.toHaveBeenCalled();
  });

  it("ignores unknown extra fields", async () => {
    const { handle } = setup();
    expect((await handle(post({ ...valid, extra: 1 }))).status).toBe(200);
  });

  it("503 not_configured without a key", async () => {
    const { handle, createInteraction } = setup({ apiKey: undefined });
    const res = await handle(post(valid));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    expect(createInteraction).not.toHaveBeenCalled();
  });

  it("429 rate_limited with Retry-After", async () => {
    const { handle, createInteraction } = setup({ limiter: { check: () => ({ allowed: false, retryAfterSeconds: 321 }) } });
    const res = await handle(post(valid));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(res.headers.get("Retry-After")).toBe("321");
    expect(createInteraction).not.toHaveBeenCalled();
  });

  it.each([
    ["a failed interaction", interaction([output(text("partial"))], "failed")],
    ["a cancelled interaction", interaction([output(text("partial"))], "cancelled")],
    ["a model output carrying an error", interaction([{ ...output(text("x")), error: { code: 3 } }])],
    ["empty text", interaction([output(text("   "))])],
    ["no steps", interaction([])],
    ["only a thought", interaction([thought, output()])],
  ])("502 upstream for %s", async (_name, reply) => {
    const { handle } = setup({}, reply);
    const res = await handle(post(valid));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "upstream" });
  });

  it.each([
    ["quota exhausted (429 RateLimitError)", () => upstreamError("RateLimitError", 429, "RESOURCE_EXHAUSTED: quota AIzaSyTestSecret_1234567890abcdefghijklmn")],
    ["an authentication error", () => upstreamError("AuthenticationError", 401, "bad key")],
    ["a connection error", () => upstreamError("APIConnectionError", undefined, "offline")],
    ["a server error", () => upstreamError("InternalServerError", 500, "boom")],
    ["a plain Error", () => new Error("weird")],
    ["a thrown string", () => "weird"],
  ])("502 upstream when the SDK throws %s, with one scrubbed log line and no upstream text in the body", async (_name, make) => {
    const createInteraction = vi.fn<CreateInteraction>(() => Promise.reject(make()));
    const { handle, logs } = setup({ createInteraction });
    const res = await handle(post(valid));
    expect(res.status).toBe(502);
    const body = await res.text();
    expect(body).toBe('{"error":"upstream"}');
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toContain(KEY);
    expect(logs[0]).not.toMatch(/AIza|RESOURCE_EXHAUSTED|quota|bad key|offline|boom|weird/);
    expect(logs[0]).toMatch(/^\[claude-chat\] 502 /);
  });

  it("logs the class and status of a quota error", async () => {
    const createInteraction = vi.fn<CreateInteraction>(() => Promise.reject(upstreamError("RateLimitError", 429, "x")));
    const { handle, logs } = setup({ createInteraction });
    await handle(post(valid));
    expect(logs).toEqual(["[claude-chat] 502 RateLimitError 429"]);
  });

  it("scrubs a Google key even when it is not the configured one", async () => {
    const { handle, logs } = setup({ apiKey: "other" }, interaction([], "failed AIzaSyOtherKey_1234567890abcdefghijklmnop"));
    await handle(post(valid));
    expect(logs[0]).not.toContain("AIza");
  });
});

describe("POST handler: check order", () => {
  it("an invalid body does not spend quota or call the API", async () => {
    const { handle, check, createInteraction } = setup();
    await handle(post({ messages: [] }));
    expect(check).not.toHaveBeenCalled();
    expect(createInteraction).not.toHaveBeenCalled();
  });

  it("no key spends no quota", async () => {
    const { handle, check } = setup({ apiKey: undefined });
    await handle(post(valid));
    expect(check).not.toHaveBeenCalled();
  });

  it("a rate-limited request makes no API call", async () => {
    const limiter = createChatRateLimiter({ perVisitor: 1 });
    const { handle, createInteraction } = setup({ limiter });
    await handle(post(valid));
    const second = await handle(post(valid));
    expect(second.status).toBe(429);
    expect(createInteraction).toHaveBeenCalledTimes(1);
  });
});

describe("visitor identity", () => {
  it("uses the first x-forwarded-for entry only when trusted", async () => {
    const trusted = setup({ trustForwardedFor: true });
    await trusted.handle(post(valid, { "x-forwarded-for": " 1.2.3.4 , 5.6.7.8" }));
    expect(trusted.check).toHaveBeenCalledWith("1.2.3.4", 1_000);

    const untrusted = setup({ trustForwardedFor: false });
    await untrusted.handle(post(valid, { "x-forwarded-for": "1.2.3.4" }));
    expect(untrusted.check).toHaveBeenCalledWith("local", 1_000);
  });

  it("falls back to the shared visitor when the header is missing", async () => {
    const { handle, check } = setup({ trustForwardedFor: true });
    await handle(post(valid));
    expect(check).toHaveBeenCalledWith("local", 1_000);
  });
});

describe("the request sent to the model", () => {
  it("has the exact model, token cap, system prompt, thinking level, no storage and no sampling params", async () => {
    const { handle, createInteraction } = setup();
    await handle(post({ messages: [{ role: "user", text: "  hi  " }, { role: "assistant", text: "hello" }, { role: "user", text: "and?" }] }));
    const params = createInteraction.mock.calls[0]![0];
    expect(params.model).toBe("gemini-3.5-flash-lite");
    expect(CHAT_MODEL).toBe("gemini-3.5-flash-lite");
    expect(params.generation_config).toEqual({ thinking_level: "minimal", max_output_tokens: 600 });
    expect(MAX_REPLY_TOKENS).toBe(600);
    expect(params.system_instruction).toBe(SYSTEM_PROMPT);
    expect(params.store).toBe(false);
    for (const forbidden of ["temperature", "top_p", "top_k"]) {
      expect(params).not.toHaveProperty(forbidden);
      expect(params.generation_config).not.toHaveProperty(forbidden);
    }
    expect(params.input).toEqual([
      { type: "user_input", content: [{ type: "text", text: "hi" }] },
      { type: "model_output", content: [{ type: "text", text: "hello" }] },
      { type: "user_input", content: [{ type: "text", text: "and?" }] },
    ]);
  });
});

describe("extractReply", () => {
  it("reads the text part by type, after a leading thought step and a non-text part", () => {
    const reply = extractReply(interaction([thought, output({ type: "thought_summary", text: "hidden" }, text("The answer"))]));
    expect(reply).toBe("The answer");
  });

  it("never returns thought text", () => {
    const reply = extractReply(interaction([{ type: "thought", content: [text("secret reasoning")] }, output(text("Shown"))]));
    expect(reply).toBe("Shown");
  });

  it("ignores steps that belong to the input", () => {
    const reply = extractReply(interaction([{ type: "user_input", content: [text("question")] }, output(text("Answer"))]));
    expect(reply).toBe("Answer");
  });

  it("keeps a reply cut off by the token cap", () => {
    expect(extractReply(interaction([output(text("Partial"))], "incomplete"))).toBe("Partial");
  });

  it("is a ChatReplyError for no text", () => {
    expect(() => extractReply(interaction([], "incomplete"))).toThrow(ChatReplyError);
  });
});

describe("parseChatRequest", () => {
  it("trims each text", () => {
    expect(parseChatRequest({ messages: [{ role: "user", text: " a " }] })).toEqual([{ role: "user", text: "a" }]);
  });

  it("throws ChatRequestError", () => {
    expect(() => parseChatRequest(null)).toThrow(ChatRequestError);
  });

  it("accepts exactly the limits", () => {
    // 11 turns is the most an alternating, user-first, user-last history can hold under the 12 cap.
    const messages = Array.from({ length: 11 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", text: "a".repeat(700) }));
    expect(() => parseChatRequest({ messages })).not.toThrow();
  });

  it.each([
    ["starts with an assistant turn", [["assistant", "a"], ["user", "b"]]],
    ["two user turns in a row", [["user", "a"], ["user", "b"]]],
    ["two assistant turns in a row", [["user", "a"], ["assistant", "b"], ["assistant", "c"], ["user", "d"]]],
    ["even count ending on the assistant", [["user", "a"], ["assistant", "b"]]],
  ])("rejects a history that %s", (_name, pairs) => {
    const messages = (pairs as string[][]).map(([role, text]) => ({ role, text }));
    expect(() => parseChatRequest({ messages })).toThrow(ChatRequestError);
  });

  it("accepts a strictly alternating history that starts and ends with the user", () => {
    const messages = [{ role: "user", text: "a" }, { role: "assistant", text: "b" }, { role: "user", text: "c" }];
    expect(parseChatRequest({ messages })).toHaveLength(3);
  });
});

describe("body size without content-length", () => {
  function streamed(chunks: Uint8Array[]): { request: Request; cancelled: () => boolean } {
    let cancelled = false;
    let i = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (i < chunks.length) controller.enqueue(chunks[i++]);
        else controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request("http://localhost/api/claude/chat", { method: "POST", body, duplex: "half" } as RequestInit);
    return { request, cancelled: () => cancelled };
  }

  it("cancels the stream at the first chunk over 32 KB and answers 400", async () => {
    const { handle, createInteraction } = setup();
    const chunk = new Uint8Array(20 * 1024).fill(97);
    const { request, cancelled } = streamed([chunk, chunk, chunk, chunk]);
    expect(request.headers.get("content-length")).toBeNull();
    const res = await handle(request);
    expect(res.status).toBe(400);
    expect(cancelled()).toBe(true);
    expect(createInteraction).not.toHaveBeenCalled();
  });

  it("still reads a small streamed body, split across chunks", async () => {
    const { handle } = setup();
    const bytes = new TextEncoder().encode(JSON.stringify(valid));
    const { request } = streamed([bytes.slice(0, 10), bytes.slice(10)]);
    expect((await handle(request)).status).toBe(200);
  });
});

describe("visitorKey", () => {
  it("leaves IPv4 unchanged", () => {
    expect(visitorKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("keys full IPv6 by its /64", () => {
    expect(visitorKey("2001:0db8:85a3:0001:aaaa:bbbb:cccc:dddd")).toBe(visitorKey("2001:db8:85a3:1:1:2:3:4"));
    expect(visitorKey("2001:db8:85a3:1::9")).toBe("2001:db8:85a3:1::/64");
    expect(visitorKey("2001:db8:85a3:2::9")).not.toBe(visitorKey("2001:db8:85a3:1::9"));
  });

  it("keys compressed IPv6 by its /64", () => {
    expect(visitorKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(visitorKey("2001:DB8::ffff:1")).toBe(visitorKey("2001:db8::2"));
    expect(visitorKey("::1")).toBe("0:0:0:0::/64");
  });

  it("gives an IPv4-mapped IPv6 address the key of the plain IPv4, in any case", () => {
    expect(visitorKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(visitorKey("::FFFF:1.2.3.4")).toBe(visitorKey("1.2.3.4"));
    expect(visitorKey("[::ffff:1.2.3.4]")).toBe("1.2.3.4");
  });

  it("does not put a mapped address and ::1 in one shared /64", () => {
    expect(visitorKey("::ffff:1.2.3.4")).not.toBe(visitorKey("::1"));
    expect(visitorKey("::ffff:1.2.3.4")).not.toBe(visitorKey("::ffff:5.6.7.8"));
  });

  it("strips a port after a dotted IPv4 instead of reading it as IPv6", () => {
    expect(visitorKey("1.2.3.4:443")).toBe("1.2.3.4");
    expect(visitorKey("[::ffff:1.2.3.4]:443")).toBe("1.2.3.4");
  });

  it("strips brackets, a port after them and a %zone from IPv6", () => {
    expect(visitorKey("[2001:db8:1:2::9]")).toBe("2001:db8:1:2::/64");
    expect(visitorKey("[2001:db8:1:2::9]:8080")).toBe("2001:db8:1:2::/64");
    expect(visitorKey("fe80::1%eth0")).toBe(visitorKey("fe80::2"));
    expect(visitorKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it.each(["unknown", "not-an-ip", "1.2.3", "999.1.1.1.1", "2001:db8::1::2", "1:2:3:4:5:6:7:8:9", "12345::1", "gggg::1", "1:2:3"])(
    "keys %s by its cleaned text, never by a /64",
    (raw) => {
      expect(visitorKey(raw)).toBe(raw);
      expect(visitorKey(raw)).not.toContain("/64");
    },
  );

  it("keys two different odd strings differently", () => {
    expect(visitorKey("unknown")).not.toBe(visitorKey("not-an-ip"));
  });
});

describe("log hygiene for upstream-controlled text", () => {
  it("logs a known interaction status by name", async () => {
    const { handle, logs } = setup({}, interaction([], "budget_exceeded"));
    await handle(post(valid));
    expect(logs).toEqual(["[claude-chat] 502 ChatReplyError interaction budget_exceeded"]);
  });

  it("logs unexpected-status for a status outside the fixed set", async () => {
    const { handle, logs } = setup({}, interaction([], "evil\nforged log line RESOURCE_EXHAUSTED"));
    await handle(post(valid));
    expect(logs).toEqual(["[claude-chat] 502 ChatReplyError interaction unexpected-status"]);
  });

  it("keeps an SDK-shaped wrapped error (body, rawResponse, headers) out of the log and the response", async () => {
    const error = Object.assign(new (class RateLimitError extends Error {})("429 RESOURCE_EXHAUSTED " + KEY), {
      status: 429,
      headers: { "x-goog-api-key": KEY, "retry-after": "30" },
      body: { error: { status: "RESOURCE_EXHAUSTED", message: `quota for key AIzaSyLeakedKey_1234567890abcdefghijk` } },
      rawResponse: { status: 429, statusText: "RESOURCE_EXHAUSTED", url: `https://x/?key=${KEY}` },
    });
    const createInteraction = vi.fn<CreateInteraction>(() => Promise.reject(error));
    const { handle, logs } = setup({ createInteraction });
    const res = await handle(post(valid));
    const body = await res.text();
    expect(res.status).toBe(502);
    expect(body).toBe('{"error":"upstream"}');
    expect(logs).toEqual(["[claude-chat] 502 RateLimitError 429"]);
    for (const text of [body, ...logs, JSON.stringify([...res.headers])]) {
      expect(text).not.toMatch(/AIza|RESOURCE_EXHAUSTED|quota|x-goog-api-key|rawResponse/);
    }
  });
});

describe("request body stream errors", () => {
  it("answers 400 with no-store when the client aborts mid-upload", async () => {
    const { handle, createInteraction, logs } = setup();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError("terminated"));
      },
    });
    const request = new Request("http://localhost/api/claude/chat", { method: "POST", body, duplex: "half" } as RequestInit);
    const res = await handle(request);
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(createInteraction).not.toHaveBeenCalled();
    expect(logs).toEqual(["[claude-chat] 400 ChatRequestError body stream failed"]);
  });
});

describe("withDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects with ChatTimeoutError and aborts the signal when the work never settles", async () => {
    vi.useFakeTimers();
    let seen: AbortSignal | undefined;
    const result = withDeadline((signal) => {
      seen = signal;
      return new Promise<never>(() => {});
    }, 1_000);
    const assertion = expect(result).rejects.toBeInstanceOf(ChatTimeoutError);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    expect(seen?.aborted).toBe(true);
  });

  it("clears its timer when the work settles first, on success and on failure", async () => {
    vi.useFakeTimers();
    await expect(withDeadline(async () => "ok", 1_000)).resolves.toBe("ok");
    await expect(withDeadline(() => Promise.reject(new Error("x")), 1_000)).rejects.toThrow("x");
    expect(vi.getTimerCount()).toBe(0);
  });
});
