/** Where a message came from. `fallback` is the scripted reply shown when the model could not answer. */
export type ChatMessageSource = "user" | "scripted" | "model" | "fallback";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  source: ChatMessageSource;
}

export interface ChatState {
  messages: readonly ChatMessage[];
  /** What is typed in the composer. In memory only. */
  draft: string;
  /** True from the moment a question is sent until its reply arrives. */
  pending: boolean;
  /** Counter the next message id comes from, so the reducer stays pure. */
  nextId: number;
}

/** A chip on the empty state: `label` is shown, `prompt` fills the composer when tapped. */
export interface ChatSuggestion {
  id: string;
  label: string;
  prompt: string;
}

/** A reply that can be received: everything but the user's own message. */
export type ReplySource = Exclude<ChatMessageSource, "user">;

/** One turn as the chat route expects it. */
export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export type ChatAction =
  | { type: "setDraft"; draft: string }
  | { type: "applySuggestion"; suggestionId: string }
  | { type: "clearDraft" }
  | { type: "send" }
  | { type: "receive"; text: string; source: ReplySource }
  | { type: "newChat" };
