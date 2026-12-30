import { describe, expect, it } from "vitest";
import type { ChatAction, ChatState } from "@/types/claudeChat";
import {
  CHAT_SUGGESTIONS,
  COMPOSER_TEXT,
  INITIAL_CHAT_STATE,
  MAX_DRAFT_LENGTH,
  applySuggestion,
  chatReducer,
  clearDraft,
  canSend,
  composerHeight,
  historyForRequest,
  newChat,
  promptFor,
  receiveReply,
  sendDraft,
  setDraft,
  sparkRays,
} from "./claudeChat";

describe("CHAT_SUGGESTIONS", () => {
  it("has 3 to 4 entries", () => {
    expect(CHAT_SUGGESTIONS.length).toBeGreaterThanOrEqual(3);
    expect(CHAT_SUGGESTIONS.length).toBeLessThanOrEqual(4);
  });

  it("has unique ids", () => {
    expect(new Set(CHAT_SUGGESTIONS.map((s) => s.id)).size).toBe(CHAT_SUGGESTIONS.length);
  });

  it("has non-empty labels and prompts", () => {
    for (const s of CHAT_SUGGESTIONS) {
      expect(s.id.trim()).not.toBe("");
      expect(s.label.trim()).not.toBe("");
      expect(s.prompt.trim()).not.toBe("");
    }
  });

  it("has prompts about Ruddra (by name or as him/his)", () => {
    for (const s of CHAT_SUGGESTIONS) {
      expect(s.prompt, s.id).toMatch(/Ruddra|\b(him|his)\b/i);
    }
  });
});

describe("promptFor", () => {
  it("returns the prompt of a known id", () => {
    for (const s of CHAT_SUGGESTIONS) expect(promptFor(s.id)).toBe(s.prompt);
  });

  it("returns undefined for unknown, empty and inherited-property ids", () => {
    expect(promptFor("nope")).toBeUndefined();
    expect(promptFor("")).toBeUndefined();
    expect(promptFor("toString")).toBeUndefined();
  });
});

describe("setDraft", () => {
  it("returns a new state with the draft and leaves the input untouched", () => {
    const before: ChatState = { ...INITIAL_CHAT_STATE, draft: "a" };
    const after = setDraft(before, "abc");
    expect(after).not.toBe(before);
    expect(after.draft).toBe("abc");
    expect(before.draft).toBe("a");
  });

  it("caps the draft at MAX_DRAFT_LENGTH", () => {
    const after = setDraft(INITIAL_CHAT_STATE, "x".repeat(MAX_DRAFT_LENGTH + 500));
    expect(after.draft).toHaveLength(MAX_DRAFT_LENGTH);
  });

  it("keeps a draft of exactly MAX_DRAFT_LENGTH whole", () => {
    const text = "y".repeat(MAX_DRAFT_LENGTH);
    expect(setDraft(INITIAL_CHAT_STATE, text).draft).toBe(text);
  });

  it("never touches messages", () => {
    const messages = [{ id: "1", role: "user", text: "hi", source: "user" }] as const;
    const after = setDraft({ ...INITIAL_CHAT_STATE, messages, draft: "" }, "hello");
    expect(after.messages).toBe(messages);
  });

  it("returns the same state when the draft is unchanged", () => {
    const state: ChatState = { ...INITIAL_CHAT_STATE, draft: "same" };
    expect(setDraft(state, "same")).toBe(state);
  });
});

describe("applySuggestion", () => {
  it("fills the draft with a known suggestion's prompt", () => {
    for (const s of CHAT_SUGGESTIONS) {
      expect(applySuggestion(INITIAL_CHAT_STATE, s.id).draft).toBe(s.prompt);
    }
  });

  it("replaces an existing draft", () => {
    const first = CHAT_SUGGESTIONS[0]!;
    expect(applySuggestion({ ...INITIAL_CHAT_STATE, draft: "old" }, first.id).draft).toBe(first.prompt);
  });

  it("leaves the state unchanged for an unknown id", () => {
    const state: ChatState = { ...INITIAL_CHAT_STATE, draft: "keep" };
    expect(applySuggestion(state, "unknown")).toBe(state);
  });
});

describe("clearDraft", () => {
  it("empties the draft in a new state", () => {
    const state: ChatState = { ...INITIAL_CHAT_STATE, draft: "text" };
    const after = clearDraft(state);
    expect(after.draft).toBe("");
    expect(after).not.toBe(state);
    expect(state.draft).toBe("text");
  });

  it("returns the same state when already empty", () => {
    expect(clearDraft(INITIAL_CHAT_STATE)).toBe(INITIAL_CHAT_STATE);
  });
});

describe("chatReducer", () => {
  const first = CHAT_SUGGESTIONS[0]!;

  it("handles setDraft", () => {
    expect(chatReducer(INITIAL_CHAT_STATE, { type: "setDraft", draft: "hi" }).draft).toBe("hi");
  });

  it("handles applySuggestion, known and unknown", () => {
    expect(chatReducer(INITIAL_CHAT_STATE, { type: "applySuggestion", suggestionId: first.id }).draft).toBe(first.prompt);
    expect(chatReducer(INITIAL_CHAT_STATE, { type: "applySuggestion", suggestionId: "zzz" })).toBe(INITIAL_CHAT_STATE);
  });

  it("handles clearDraft", () => {
    expect(chatReducer({ ...INITIAL_CHAT_STATE, draft: "x" }, { type: "clearDraft" }).draft).toBe("");
  });

  it("starts with no messages and an empty draft", () => {
    expect(INITIAL_CHAT_STATE).toEqual({ messages: [], draft: "", pending: false, nextId: 1 });
  });

  // None of the draft actions may add a message: only send and receive do.
  it("keeps messages empty under every draft action in every order", () => {
    const actions: ChatAction[] = [
      { type: "setDraft", draft: "hello" },
      { type: "setDraft", draft: "z".repeat(MAX_DRAFT_LENGTH * 2) },
      { type: "setDraft", draft: "" },
      ...CHAT_SUGGESTIONS.map((s): ChatAction => ({ type: "applySuggestion", suggestionId: s.id })),
      { type: "applySuggestion", suggestionId: "unknown" },
      { type: "clearDraft" },
    ];
    for (let offset = 0; offset < actions.length; offset++) {
      let state = INITIAL_CHAT_STATE;
      for (let i = 0; i < actions.length; i++) {
        state = chatReducer(state, actions[(i + offset) % actions.length]!);
        expect(state.messages).toHaveLength(0);
      }
    }
  });
});

describe("composerHeight", () => {
  const { lineHeight, minRows, maxRows } = COMPOSER_TEXT;

  it("gives one row at 0", () => {
    expect(composerHeight(0)).toBe(minRows * lineHeight);
  });

  it("gives one row for exactly one row of content", () => {
    expect(composerHeight(lineHeight)).toBe(lineHeight);
  });

  it("rounds between rows to the nearest row", () => {
    expect(composerHeight(lineHeight * 2 + 5)).toBe(lineHeight * 2);
    expect(composerHeight(lineHeight * 2 + 15)).toBe(lineHeight * 3);
  });

  it("gives exactly five rows at five rows of content", () => {
    expect(composerHeight(lineHeight * maxRows)).toBe(110);
  });

  it("clamps beyond five rows", () => {
    expect(composerHeight(lineHeight * maxRows + 1)).toBe(110);
    expect(composerHeight(10_000)).toBe(110);
    expect(composerHeight(Infinity)).toBeLessThanOrEqual(110);
  });

  it("falls back to one row for NaN and negative values", () => {
    expect(composerHeight(NaN)).toBe(lineHeight);
    expect(composerHeight(-50)).toBe(lineHeight);
    expect(composerHeight(-Infinity)).toBe(lineHeight);
  });

  it("is always a whole number of rows between 1 and 5", () => {
    for (const h of [0, 1, 10, 21, 23, 40, 66, 99, 109, 111, 500, NaN, -3]) {
      const rows = composerHeight(h) / lineHeight;
      expect(Number.isInteger(rows)).toBe(true);
      expect(rows).toBeGreaterThanOrEqual(1);
      expect(rows).toBeLessThanOrEqual(5);
    }
  });
});

describe("sparkRays", () => {
  const rays = sparkRays();

  it("has twelve rays", () => {
    expect(rays).toHaveLength(12);
  });

  it("has finite coordinates inside the 48x48 box", () => {
    for (const r of rays) {
      for (const v of [r.x1, r.y1, r.x2, r.y2]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(48);
      }
    }
  });

  it("starts each ray at radius 5 and ends alternately at 22 and 16", () => {
    rays.forEach((r, i) => {
      expect(Math.hypot(r.x1 - 24, r.y1 - 24)).toBeCloseTo(5, 1);
      expect(Math.hypot(r.x2 - 24, r.y2 - 24)).toBeCloseTo(i % 2 === 0 ? 22 : 16, 1);
    });
  });

  it("points the first ray straight up and the fourth to the right", () => {
    expect(rays[0]).toEqual({ x1: 24, y1: 19, x2: 24, y2: 2 });
    expect(rays[3]!.x2).toBeGreaterThan(24);
    expect(rays[3]!.y2).toBeCloseTo(24, 1);
  });
});

const typed = (draft: string): ChatState => ({ ...INITIAL_CHAT_STATE, draft });

describe("canSend", () => {
  it("needs a non-blank draft and nothing pending", () => {
    expect(canSend(typed("hi"))).toBe(true);
    expect(canSend(typed("   \n"))).toBe(false);
    expect(canSend(typed(""))).toBe(false);
    expect(canSend({ ...typed("hi"), pending: true })).toBe(false);
  });
});

describe("send", () => {
  it("appends the trimmed draft as a user message, clears the draft and sets pending", () => {
    const after = chatReducer(typed("  hello  "), { type: "send" });
    expect(after.messages).toEqual([{ id: "m1", role: "user", text: "hello", source: "user" }]);
    expect(after.draft).toBe("");
    expect(after.pending).toBe(true);
    expect(after.nextId).toBe(2);
  });

  it("is a no-op for a blank draft", () => {
    const state = typed("   ");
    expect(sendDraft(state)).toBe(state);
  });

  it("is a no-op while a reply is pending", () => {
    const state: ChatState = { ...typed("again"), pending: true };
    expect(chatReducer(state, { type: "send" })).toBe(state);
  });

  it("does not mutate the previous state", () => {
    const state = typed("hi");
    sendDraft(state);
    expect(state).toEqual(typed("hi"));
  });
});

describe("receive", () => {
  const waiting = sendDraft(typed("hi"));

  it.each(["scripted", "model", "fallback"] as const)("appends an assistant message from %s and clears pending", (source) => {
    const after = chatReducer(waiting, { type: "receive", text: "yo", source });
    expect(after.messages[1]).toEqual({ id: "m2", role: "assistant", text: "yo", source });
    expect(after.pending).toBe(false);
    expect(after.nextId).toBe(3);
  });

  it("drops a reply nobody is waiting for", () => {
    const state = typed("");
    expect(receiveReply(state, "late", "model")).toBe(state);
  });

  it("gives every message a unique id across a conversation", () => {
    let state = typed("one");
    state = chatReducer(state, { type: "send" });
    state = chatReducer(state, { type: "receive", text: "a", source: "model" });
    state = chatReducer(state, { type: "setDraft", draft: "two" });
    state = chatReducer(state, { type: "send" });
    state = chatReducer(state, { type: "receive", text: "b", source: "fallback" });
    const ids = state.messages.map((m) => m.id);
    expect(new Set(ids).size).toBe(4);
  });
});

describe("newChat", () => {
  it("empties messages and draft and clears pending, but keeps counting ids", () => {
    const state: ChatState = { ...sendDraft(typed("hi")), draft: "typing" };
    const after = chatReducer(state, { type: "newChat" });
    expect(after).toEqual({ messages: [], draft: "", pending: false, nextId: 2 });
  });

  it("makes a reply that arrives afterwards a no-op", () => {
    const after = newChat(sendDraft(typed("hi")));
    expect(chatReducer(after, { type: "receive", text: "late", source: "model" }).messages).toHaveLength(0);
  });
});

describe("historyForRequest", () => {
  type Source = "user" | "scripted" | "model" | "fallback";
  const user = (text: string) => ({ role: "user" as const, text, source: "user" as Source });
  const bot = (text: string, source: Source = "model") => ({ role: "assistant" as const, text, source });
  /** n exchanges followed by the current question: user, assistant, ..., user. */
  const thread = (exchanges: number) => [
    ...Array.from({ length: exchanges }, (_, i) => [user(`q${i}`), bot(`a${i}`)]).flat(),
    user("now"),
  ];
  const alternates = (turns: { role: string }[]) => turns.every((t, i) => t.role === (i % 2 === 0 ? "user" : "assistant"));

  it("returns the whole short thread", () => {
    expect(historyForRequest(thread(1)).map((t) => t.text)).toEqual(["q0", "a0", "now"]);
  });

  it.each([5, 6, 7, 10, 20])("starts with a user turn and alternates for a thread of %i exchanges", (exchanges) => {
    const turns = historyForRequest(thread(exchanges));
    expect(turns[0]!.role).toBe("user");
    expect(turns[turns.length - 1]!.text).toBe("now");
    expect(alternates(turns)).toBe(true);
    expect(turns.length).toBeLessThanOrEqual(12);
  });

  it("drops the leading assistant turn that a 13-message thread would otherwise start with", () => {
    const turns = historyForRequest(thread(6));
    expect(turns).toHaveLength(11);
    expect(turns[0]!.text).toBe("q1");
  });

  it("cuts a reply longer than 2000 characters", () => {
    const turns = historyForRequest([user("q"), bot("a".repeat(2500)), user("now")]);
    expect(turns[1]!.text).toHaveLength(2000);
  });

  it("keeps the total within 8000 characters and still starts with a user turn", () => {
    const big = "x".repeat(2000);
    const turns = historyForRequest([user(big), bot(big), user(big), bot(big), user(big)]);
    expect(turns.reduce((n, t) => n + t.text.length, 0)).toBeLessThanOrEqual(8000);
    expect(turns[0]!.role).toBe("user");
    expect(alternates(turns)).toBe(true);
    expect(turns).toHaveLength(3);
  });

  it("leaves out a fallback reply together with the question it answered", () => {
    const messages = [user("q0"), bot("a0"), user("failed"), bot("sorry", "fallback"), user("now")];
    expect(historyForRequest(messages).map((t) => t.text)).toEqual(["q0", "a0", "now"]);
  });

  it("handles several failed exchanges and keeps alternating", () => {
    const messages = [user("f1"), bot("s", "fallback"), user("f2"), bot("s", "fallback"), user("q"), bot("a"), user("f3"), bot("s", "fallback"), user("now")];
    const turns = historyForRequest(messages);
    expect(turns.map((t) => t.text)).toEqual(["q", "a", "now"]);
    expect(alternates(turns)).toBe(true);
  });

  it("keeps only the current question when every earlier exchange failed", () => {
    expect(historyForRequest([user("f"), bot("s", "fallback"), user("now")]).map((t) => t.text)).toEqual(["now"]);
  });

  it("keeps scripted replies", () => {
    expect(historyForRequest([user("q"), bot("a", "scripted"), user("now")])).toHaveLength(3);
  });

  it("gives an empty list for no messages", () => {
    expect(historyForRequest([])).toEqual([]);
  });
});
