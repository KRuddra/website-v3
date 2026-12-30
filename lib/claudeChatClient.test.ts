import { describe, expect, it, vi } from "vitest";
import { CHAT_ENDPOINT, ChatClientError, requestChatReply } from "./claudeChatClient";

const turns = [{ role: "user" as const, text: "hi" }];
const signal = new AbortController().signal;

function fakeFetch(response: Response | Error) {
  return vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("requestChatReply", () => {
  it("posts the turns as JSON and returns the reply", async () => {
    const fetchImpl = fakeFetch(Response.json({ reply: "Hello" }));
    await expect(requestChatReply(turns, signal, fetchImpl)).resolves.toBe("Hello");
    const [url, init] = fetchImpl.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe(CHAT_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ messages: turns });
    expect(init.signal).toBe(signal);
  });

  it.each([400, 429, 502, 503])("throws ChatClientError for status %i", async (status) => {
    const fetchImpl = fakeFetch(Response.json({ error: "x" }, { status }));
    await expect(requestChatReply(turns, signal, fetchImpl)).rejects.toThrow(ChatClientError);
  });

  it.each([[{}], [{ reply: 5 }], [{ reply: "  " }], [null]])("throws for the malformed body %j", async (body) => {
    await expect(requestChatReply(turns, signal, fakeFetch(Response.json(body)))).rejects.toThrow(ChatClientError);
  });

  it("throws for a non-JSON 200", async () => {
    await expect(requestChatReply(turns, signal, fakeFetch(new Response("<html>", { status: 200 })))).rejects.toThrow(ChatClientError);
  });

  it("lets a network error through", async () => {
    await expect(requestChatReply(turns, signal, fakeFetch(new TypeError("offline")))).rejects.toThrow("offline");
  });
});
