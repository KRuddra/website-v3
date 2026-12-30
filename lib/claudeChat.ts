import { MAX_MESSAGES, MAX_MESSAGE_CHARS, MAX_TOTAL_CHARS } from "@/lib/claudeChatLimits";
import type { ChatAction, ChatMessage, ChatState, ChatSuggestion, ChatTurn, ReplySource } from "@/types/claudeChat";

export const CHAT_SUGGESTIONS: readonly ChatSuggestion[] = [
  { id: "building", label: "What is Ruddra building?", prompt: "What is Ruddra building right now?" },
  { id: "experience", label: "Tell me about his experience", prompt: "Tell me about Ruddra's work experience." },
  { id: "projects", label: "Show me his projects", prompt: "Show me Ruddra's projects." },
  { id: "contact", label: "How can I contact him?", prompt: "How can I contact Ruddra?" },
];

/** Textarea line height and row limits, in CSS px and rows. */
export const COMPOSER_TEXT = { lineHeight: 22, minRows: 1, maxRows: 5 } as const;

/** Upper bound on the draft so a paste cannot grow the state without limit. */
export const MAX_DRAFT_LENGTH = 2000;

export const INITIAL_CHAT_STATE: ChatState = { messages: [], draft: "", pending: false, nextId: 1 };

/** Prompt text for a suggestion id, or undefined when the id is unknown. */
export function promptFor(suggestionId: string): string | undefined {
  return CHAT_SUGGESTIONS.find((s) => s.id === suggestionId)?.prompt;
}

/** Replace the draft, capped at `MAX_DRAFT_LENGTH`. */
export function setDraft(state: ChatState, draft: string): ChatState {
  const next = draft.slice(0, MAX_DRAFT_LENGTH);
  if (next === state.draft) return state;
  return { ...state, draft: next };
}

/** Put a suggestion's prompt in the draft. Never sends. Unknown ids leave the state alone. */
export function applySuggestion(state: ChatState, suggestionId: string): ChatState {
  const prompt = promptFor(suggestionId);
  if (prompt === undefined) return state;
  return setDraft(state, prompt);
}

/** Empty the draft. */
export function clearDraft(state: ChatState): ChatState {
  if (state.draft === "") return state;
  return { ...state, draft: "" };
}

/** True when Send would do something: a non-blank draft and no reply pending. */
export function canSend(state: ChatState): boolean {
  return !state.pending && state.draft.trim() !== "";
}

function append(state: ChatState, role: ChatMessage["role"], text: string, source: ChatMessage["source"]): readonly ChatMessage[] {
  return [...state.messages, { id: `m${state.nextId}`, role, text, source }];
}

/** Add the trimmed draft as the user's message, clear the draft and wait for a reply. No-op when blank or pending. */
export function sendDraft(state: ChatState): ChatState {
  if (!canSend(state)) return state;
  return {
    ...state,
    messages: append(state, "user", state.draft.trim(), "user"),
    draft: "",
    pending: true,
    nextId: state.nextId + 1,
  };
}

/** Add the assistant's reply and stop waiting. A reply nobody is waiting for (after New chat) is dropped. */
export function receiveReply(state: ChatState, text: string, source: ReplySource): ChatState {
  if (!state.pending) return state;
  return { ...state, messages: append(state, "assistant", text, source), pending: false, nextId: state.nextId + 1 };
}

/** "New chat": no messages, no draft, nothing pending. Ids keep counting so a late reply can never reuse one. */
export function newChat(state: ChatState): ChatState {
  return { ...INITIAL_CHAT_STATE, nextId: state.nextId };
}

/**
 * The turns to send to the server: the newest that fit its limits (12 messages, 2000 characters each,
 * 8000 in all). Older ones are dropped whole, and an over-long reply is cut, so the server never
 * rejects a long conversation.
 */
export function historyForRequest(messages: readonly Pick<ChatMessage, "role" | "text" | "source">[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  messages = withoutFailedExchanges(messages);
  let total = 0;
  for (let i = messages.length - 1; i >= 0 && turns.length < MAX_MESSAGES; i--) {
    const message = messages[i]!;
    const text = message.text.trim().slice(0, MAX_MESSAGE_CHARS);
    if (text === "" || total + text.length > MAX_TOTAL_CHARS) break;
    turns.unshift({ role: message.role, text });
    total += text.length;
  }
  // The API wants the first turn from the user, and trimming can leave an assistant turn first.
  while (turns[0]?.role === "assistant") turns.shift();
  return turns;
}

/** Drops each fallback reply together with the question it answered, so the roles still alternate. */
function withoutFailedExchanges<T extends Pick<ChatMessage, "role" | "source">>(messages: readonly T[]): T[] {
  const kept: T[] = [];
  for (const message of messages) {
    if (message.source === "fallback" && kept[kept.length - 1]?.role === "user") kept.pop();
    else if (message.source !== "fallback") kept.push(message);
  }
  return kept;
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "setDraft":
      return setDraft(state, action.draft);
    case "applySuggestion":
      return applySuggestion(state, action.suggestionId);
    case "clearDraft":
      return clearDraft(state);
    case "send":
      return sendDraft(state);
    case "receive":
      return receiveReply(state, action.text, action.source);
    case "newChat":
      return newChat(state);
  }
}

/** Height in px for a textarea whose content is `scrollHeight` tall: 1 to 5 rows, then it scrolls. */
export function composerHeight(scrollHeight: number): number {
  const { lineHeight, minRows, maxRows } = COMPOSER_TEXT;
  const rows = Math.round(scrollHeight / lineHeight);
  const clamped = Math.min(maxRows, Math.max(minRows, Number.isFinite(rows) ? rows : minRows));
  return clamped * lineHeight;
}

/** Spark mark rays: twelve at 30 degree steps from (24,24), inner r=5, outer alternating 22 and 16. */
export function sparkRays(): { x1: number; y1: number; x2: number; y2: number }[] {
  const centre = 24;
  return Array.from({ length: 12 }, (_, i) => {
    const angle = (i * 30 * Math.PI) / 180;
    const outer = i % 2 === 0 ? 22 : 16;
    const point = (r: number) => ({ x: round(centre + r * Math.sin(angle)), y: round(centre - r * Math.cos(angle)) });
    const a = point(5);
    const b = point(outer);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  });
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
