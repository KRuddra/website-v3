import { useEffect, useRef, useState } from "react";
import type { RefObject, UIEvent } from "react";
import type { ChatState } from "@/types/claudeChat";
import { ClaudeComposer } from "./ClaudeComposer";
import { ClaudeEmptyState } from "./ClaudeEmptyState";
import { ClaudeThread } from "./ClaudeThread";
import { ClaudeTopBar } from "./ClaudeTopBar";
import styles from "./claude.module.css";

interface ClaudeScreenProps {
  chat: ChatState;
  backRef: RefObject<HTMLButtonElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onBack: () => void;
  onNewChat: () => void;
  onSuggestion: (suggestionId: string) => void;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Top bar, the empty state or the thread, and the composer. */
export function ClaudeScreen({ chat, backRef, textareaRef, onBack, onNewChat, onSuggestion, onDraftChange, onSend }: ClaudeScreenProps) {
  const [ruled, setRuled] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const isEmpty = chat.messages.length === 0 && !chat.pending;

  function onScroll(event: UIEvent<HTMLDivElement>): void {
    setRuled(event.currentTarget.scrollTop > 0);
  }

  // Keep the newest message in view: after each message and when the pending row appears.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || isEmpty) return;
    body.scrollTo({ top: body.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [chat.messages.length, chat.pending, isEmpty]);

  return (
    <div className={styles.screen}>
      <ClaudeTopBar ruled={ruled} backRef={backRef} onBack={onBack} onNewChat={onNewChat} />
      <div ref={bodyRef} className={styles.body} onScroll={onScroll}>
        {isEmpty ? <ClaudeEmptyState onSuggestion={onSuggestion} /> : null}
        <ClaudeThread messages={chat.messages} pending={chat.pending} />
      </div>
      <ClaudeComposer draft={chat.draft} pending={chat.pending} textareaRef={textareaRef} onDraftChange={onDraftChange} onSend={onSend} />
    </div>
  );
}
