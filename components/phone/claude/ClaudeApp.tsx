"use client";

import { useRef } from "react";
import { flushSync } from "react-dom";
import { CLAUDE_DOCK_INDEX, CLAUDE_SCREEN, dockOrigin } from "@/lib/phoneLayout";
import { DockAppHost } from "../appScreen/DockAppHost";
import { PhoneAppScreen } from "../appScreen/PhoneAppScreen";
import { useAppScreenAt } from "../appScreen/useHomeAppScreen";
import { ClaudeScreen } from "./ClaudeScreen";
import { useClaudeChat } from "./useClaudeChat";
import styles from "./claude.module.css";

const CLAUDE_ORIGIN = dockOrigin(CLAUDE_DOCK_INDEX);

/** Put the caret at the end and focus without scrolling the phone. */
function focusAtEnd(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.setSelectionRange(el.value.length, el.value.length);
}

/**
 * The Claude dock icon's hover region and button, plus the chat screen that grows from it.
 * The conversation lives here, which also owns `open`, so it survives closing and reopening
 * within the page session. Sending is handled by `useClaudeChat`.
 */
export function ClaudeApp() {
  const { open, buttonRef, origin, openScreen, closeScreen } = useAppScreenAt(CLAUDE_ORIGIN);
  const { chat, dispatch, send, newChat } = useClaudeChat();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Commit the new draft first so the caret lands after the new text.
  function commitAndFocus(change: () => void): void {
    flushSync(change);
    focusAtEnd(textareaRef.current);
  }

  return (
    <>
      <DockAppHost index={CLAUDE_DOCK_INDEX} label="Open Claude" open={open} buttonRef={buttonRef} onOpen={openScreen} />
      <PhoneAppScreen
        kind="claude"
        open={open}
        metrics={CLAUDE_SCREEN}
        origin={origin}
        onBack={closeScreen}
        chrome="pages"
        label="Claude, ask about Ruddra"
        closeLabel="Close Claude"
        themeClass={styles.theme ?? ""}
      >
        {({ backRef }) => (
          <ClaudeScreen
            chat={chat}
            backRef={backRef}
            textareaRef={textareaRef}
            onBack={closeScreen}
            onNewChat={() => commitAndFocus(newChat)}
            onSuggestion={(suggestionId) => commitAndFocus(() => dispatch({ type: "applySuggestion", suggestionId }))}
            onDraftChange={(draft) => dispatch({ type: "setDraft", draft })}
            onSend={() => commitAndFocus(send)}
          />
        )}
      </PhoneAppScreen>
    </>
  );
}
