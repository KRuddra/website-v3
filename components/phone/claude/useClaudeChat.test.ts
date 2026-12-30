import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_REPLY, SCRIPTED_REPLIES } from "@/lib/claudeScripted";
import { CHAT_SUGGESTIONS } from "@/lib/claudeChat";
import { CLIENT_TIMEOUT_MS } from "@/lib/claudeChatClient";
import type { ChatAction, ChatState } from "@/types/claudeChat";

// A minimal stand-in for the React hooks the chat hook uses, so it runs in the node environment.
// `rerender()` plays the part of a re-render: it calls the hook again and sees the latest state.
const harness = vi.hoisted(() => ({
  state: undefined as unknown,
  refs: [] as { current: unknown }[],
  refIndex: 0,
  cleanups: [] as (() => void)[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useReducer: (reducer: (s: unknown, a: unknown) => unknown, initial: unknown) => {
      if (harness.state === undefined) harness.state = initial;
      return [harness.state, (action: unknown) => void (harness.state = reducer(harness.state, action))];
    },
    useRef: (initial: unknown) => {
      const slot = (harness.refs[harness.refIndex] ??= { current: initial });
      harness.refIndex += 1;
      return slot;
    },
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect();
      if (cleanup) harness.cleanups.push(cleanup);
    },
  };
});

import { useClaudeChat } from "./useClaudeChat";

// Called through a plain alias: this is a test harness, not a component.
const callHook: () => ReturnType<typeof useClaudeChat> = useClaudeChat;

function rerender() {
  harness.refIndex = 0;
  return callHook();
}

function typeAndSend(text: string) {
  rerender().dispatch({ type: "setDraft", draft: text } satisfies ChatAction);
  rerender().send();
  return rerender();
}

const state = () => harness.state as ChatState;

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  harness.state = undefined;
  harness.refs = [];
  harness.cleanups = [];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useClaudeChat", () => {
  it("answers a suggestion from the script at once, with no request", () => {
    const prompt = CHAT_SUGGESTIONS[0]!.prompt;
    typeAndSend(prompt);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state().pending).toBe(false);
    expect(state().messages.map((m) => [m.role, m.source])).toEqual([["user", "user"], ["assistant", "scripted"]]);
    expect(state().messages[1]!.text).toBe(SCRIPTED_REPLIES.building);
  });

  it("sends other questions to the route and shows the model's reply", async () => {
    fetchMock.mockResolvedValue(Response.json({ reply: "From the model" }));
    typeAndSend("Where did he intern?");
    expect(state().pending).toBe(true);
    await vi.waitFor(() => expect(state().pending).toBe(false));
    expect(state().messages[1]).toMatchObject({ role: "assistant", text: "From the model", source: "model" });
    const body = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string);
    expect(body.messages).toEqual([{ role: "user", text: "Where did he intern?" }]);
  });

  it.each([
    ["a 503", () => Response.json({ error: "not_configured" }, { status: 503 })],
    ["a 429", () => Response.json({ error: "rate_limited" }, { status: 429 })],
    ["a malformed body", () => Response.json({ nope: true })],
  ])("shows the fallback for %s", async (_name, make) => {
    fetchMock.mockResolvedValue(make());
    typeAndSend("Something else");
    await vi.waitFor(() => expect(state().pending).toBe(false));
    expect(state().messages[1]).toMatchObject({ text: FALLBACK_REPLY, source: "fallback" });
  });

  it("shows the fallback for a network error", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    typeAndSend("Something else");
    await vi.waitFor(() => expect(state().pending).toBe(false));
    expect(state().messages[1]!.source).toBe("fallback");
  });

  it("aborts after 25 seconds and shows the fallback", async () => {
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    typeAndSend("Slow question");
    await vi.advanceTimersByTimeAsync(CLIENT_TIMEOUT_MS);
    await vi.waitFor(() => expect(state().pending).toBe(false));
    expect(state().messages[1]!.source).toBe("fallback");
  });

  it("drops a reply that arrives after New chat, and aborts the request", async () => {
    let resolve!: (r: Response) => void;
    let signal!: AbortSignal;
    fetchMock.mockImplementation((_url, init) => {
      signal = init!.signal!;
      return new Promise((r) => (resolve = r));
    });
    typeAndSend("Question");
    rerender().newChat();
    expect(signal.aborted).toBe(true);
    resolve(Response.json({ reply: "too late" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(state().messages).toHaveLength(0);
    expect(state().pending).toBe(false);
  });

  it("does not send a second request while one is pending", () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    typeAndSend("First");
    rerender().dispatch({ type: "setDraft", draft: "Second" });
    rerender().send();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts the request on unmount", () => {
    let signal!: AbortSignal;
    fetchMock.mockImplementation((_url, init) => {
      signal = init!.signal!;
      return new Promise(() => undefined);
    });
    typeAndSend("Question");
    for (const cleanup of harness.cleanups) cleanup();
    expect(signal.aborted).toBe(true);
  });

  it("ignores Send with a blank draft", () => {
    rerender().send();
    expect(state().messages).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
