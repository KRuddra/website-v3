import { useCallback, useEffect, useReducer, useRef } from "react";
import { canSend, chatReducer, historyForRequest, INITIAL_CHAT_STATE } from "@/lib/claudeChat";
import { CLIENT_TIMEOUT_MS, requestChatReply } from "@/lib/claudeChatClient";
import { FALLBACK_REPLY, scriptedReplyFor } from "@/lib/claudeScripted";
import type { ChatAction, ChatState } from "@/types/claudeChat";

export interface ClaudeChat {
  chat: ChatState;
  dispatch: (action: ChatAction) => void;
  send: () => void;
  newChat: () => void;
}

/**
 * Chat state plus the send path. A suggestion's scripted reply is delivered at once with no request.
 * Anything else goes to the chat route; every failure becomes the scripted fallback. The one request
 * in flight is cancelled by New chat and by unmount, and its late answer is dropped.
 */
export function useClaudeChat(): ClaudeChat {
  const [chat, dispatch] = useReducer(chatReducer, INITIAL_CHAT_STATE);
  // The request in flight. Cleared when it is cancelled, which is how a late answer is recognised.
  const inFlight = useRef<AbortController | null>(null);

  const cancel = useCallback((): void => {
    const controller = inFlight.current;
    inFlight.current = null;
    controller?.abort();
  }, []);

  useEffect(() => cancel, [cancel]);

  async function askModel(history: ReturnType<typeof historyForRequest>): Promise<void> {
    const controller = new AbortController();
    inFlight.current = controller;
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
    try {
      const text = await requestChatReply(history, controller.signal);
      if (inFlight.current === controller) dispatch({ type: "receive", text, source: "model" });
    } catch {
      // Any failure, including our own timeout, is shown as the fallback. A cancelled request is not.
      if (inFlight.current === controller) dispatch({ type: "receive", text: FALLBACK_REPLY, source: "fallback" });
    } finally {
      clearTimeout(timer);
      if (inFlight.current === controller) inFlight.current = null;
    }
  }

  function send(): void {
    if (!canSend(chat) || inFlight.current) return;
    const text = chat.draft.trim();
    dispatch({ type: "send" });
    const scripted = scriptedReplyFor(text);
    if (scripted !== null) {
      dispatch({ type: "receive", text: scripted, source: "scripted" });
      return;
    }
    void askModel(historyForRequest([...chat.messages, { role: "user", text, source: "user" as const }]));
  }

  function newChat(): void {
    cancel();
    dispatch({ type: "newChat" });
  }

  return { chat, dispatch, send, newChat };
}
