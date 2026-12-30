import { useLayoutEffect, useRef } from "react";
import type { ChangeEvent, KeyboardEvent, RefObject } from "react";
import { MAX_DRAFT_LENGTH, composerHeight } from "@/lib/claudeChat";
import { ArrowUpIcon, MicIcon, PlusIcon } from "./ClaudeIcons";
import styles from "./claude.module.css";

interface ClaudeComposerProps {
  draft: string;
  /** A reply is on its way: Send is off until it arrives. */
  pending: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onDraftChange: (draft: string) => void;
  onSend: () => void;
}

/** Fit the textarea to its content: 1 to 5 rows, then it scrolls. */
function fitHeight(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${composerHeight(el.scrollHeight)}px`;
}

/**
 * The message box. Enter sends, Shift+Enter inserts a newline, and Enter that confirms an IME
 * composition (for example a Japanese candidate) is left alone. Send is `aria-disabled`, not
 * `disabled`, so it stays focusable and keeps its place in the tab order while it is off.
 */
export function ClaudeComposer({ draft, pending, textareaRef, onDraftChange, onSend }: ClaudeComposerProps) {
  // Safari fires compositionend BEFORE the keydown that confirms the candidate, so isComposing is
  // already false then. Track it ourselves and also ignore keyCode 229 (an IME-handled key).
  const composing = useRef(false);
  const canSend = !pending && draft.trim() !== "";

  // Re-measure after every draft change, including the remount when the app reopens with a saved draft.
  useLayoutEffect(() => {
    if (textareaRef.current) fitHeight(textareaRef.current);
  }, [draft, textareaRef]);

  function onChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    onDraftChange(event.target.value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (canSend) onSend();
  }

  // Clear the flag after the confirming keydown has been seen, not before it.
  function onCompositionEnd(): void {
    setTimeout(() => {
      composing.current = false;
    }, 0);
  }

  function onSendClick(): void {
    if (canSend) onSend();
  }

  return (
    <div className={styles.composerWrap}>
      <div className={styles.composer}>
        <textarea
          ref={textareaRef}
          className={styles.textarea}
          data-cursor-hover=""
          rows={1}
          value={draft}
          maxLength={MAX_DRAFT_LENGTH}
          placeholder="Ask about Ruddra…"
          aria-label="Message about Ruddra"
          onChange={onChange}
          onKeyDown={onKeyDown}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={onCompositionEnd}
        />
        <span className={styles.composerIcon} aria-hidden="true">
          <PlusIcon />
        </span>
        <span className={styles.composerIcon} aria-hidden="true">
          <MicIcon />
        </span>
        <button type="button" className={styles.send} aria-label="Send" aria-disabled={!canSend} onClick={onSendClick}>
          <ArrowUpIcon />
        </button>
      </div>
    </div>
  );
}
