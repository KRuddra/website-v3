import type { ChatTurn } from "@/types/claudeChat";

export const CHAT_ENDPOINT = "/api/claude/chat";
/** Longer than the server's own 20 s model timeout, so the server answers first when it can. */
export const CLIENT_TIMEOUT_MS = 25_000;

/** Raised for any answer from the chat route that is not a usable reply. Carries no server text. */
export class ChatClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatClientError";
  }
}

function replyFrom(body: unknown): string {
  const reply = typeof body === "object" && body !== null ? (body as { reply?: unknown }).reply : undefined;
  if (typeof reply !== "string" || reply.trim() === "") throw new ChatClientError("malformed reply");
  return reply;
}

/** Ask the chat route. Resolves with the reply text; every other outcome throws. */
export async function requestChatReply(
  turns: readonly ChatTurn[],
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(CHAT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: turns }),
    signal,
  });
  if (response.status !== 200) throw new ChatClientError(`status ${response.status}`);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ChatClientError("reply was not JSON");
  }
  return replyFrom(body);
}
