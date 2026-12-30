import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { isComposingKey } from "@/lib/folderDialog";
import { NAME_MAX } from "@/lib/guestbookLimits";
import { canPost, postMessage } from "@/lib/guestbookState";
import type { GuestbookAction, GuestbookState } from "@/types/guestbook";
import { DrawControls } from "./DrawControls";
import { DrawPad } from "./DrawPad";
import { CloseIcon } from "./SafariIcons";
import { WritePanel } from "./WritePanel";
import { usePostingLabel } from "./usePostingLabel";
import styles from "./safari.module.css";

interface SignSheetProps {
  state: GuestbookState;
  dispatch: (action: GuestbookAction) => void;
  onPost: () => void;
  /** The sheet's own root: the screen reads it to move focus back after closing. */
  sheetRef?: RefObject<HTMLDivElement | null>;
}

/** Focus the note field when the sheet opens. */
function focusNoteField(sheet: HTMLElement | null): void {
  const target = sheet?.querySelector<HTMLElement>("textarea");
  target?.focus({ preventScroll: true });
}

/**
 * The sign sheet: a modal dialog over the screen. It stays mounted while closed (inert, hidden after
 * the exit transition) so the slide is a plain CSS transition either way.
 */
export function SignSheet({ state, dispatch, onPost, sheetRef }: SignSheetProps) {
  const idBase = useId();
  const localRef = useRef<HTMLDivElement>(null);
  const root = sheetRef ?? localRef;
  const { sheetOpen } = state;
  const enabled = canPost(state);
  const pending = state.post === "pending";
  const postingLabel = usePostingLabel(pending, state.post === "idle");
  const message = postMessage(state.post);

  useEffect(() => {
    if (sheetOpen) focusNoteField(root.current);
  }, [sheetOpen, root]);

  function onNameKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== "Enter" || isComposingKey(event.nativeEvent)) return;
    event.preventDefault();
    if (enabled) onPost();
  }

  return (
    <>
      <div className={styles.scrim} data-open={sheetOpen} aria-hidden="true" onClick={() => dispatch({ type: "closeSheet" })} />
      <div
        ref={root}
        className={styles.sheet}
        data-open={sheetOpen}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idBase}-title`}
        inert={!sheetOpen}
      >
        <div className={styles.sheetTop}>
          <h2 id={`${idBase}-title`} className={styles.sheetTitle}>
            Sign the guestbook
          </h2>
          <button type="button" className={styles.closeButton} aria-label="Close" onClick={() => dispatch({ type: "closeSheet" })}>
            <CloseIcon />
          </button>
        </div>
        <div className={styles.panel}>
          <DrawPad strokes={state.strokes} dispatch={dispatch} locked={pending} />
        </div>
        <DrawControls
          pen={state.pen}
          size={state.size}
          eraser={state.eraser}
          hasStrokes={state.strokes.length > 0}
          onPen={(pen) => dispatch({ type: "setPen", pen })}
          onSize={(size) => dispatch({ type: "setSize", size })}
          onEraser={(on) => dispatch({ type: "setEraser", on })}
          onUndo={() => dispatch({ type: "undoStroke" })}
          onClear={() => dispatch({ type: "clearStrokes" })}
          locked={pending}
        />
        <WritePanel note={state.note} onNote={(note) => dispatch({ type: "setNote", note })} readOnly={pending} />
        <div className={styles.nameBlock}>
          <input
            className={styles.nameField}
            aria-label="Your name"
            data-cursor-hover=""
            type="text"
            value={state.name}
            maxLength={NAME_MAX}
            readOnly={pending}
            placeholder="Anonymous"
            autoComplete="nickname"
            onChange={(event) => dispatch({ type: "setName", name: event.target.value })}
            onKeyDown={onNameKeyDown}
          />
        </div>
        <p className={styles.message} role="status" data-error={state.post === "rejected" ? "" : undefined}>
          {message}
        </p>
        <button type="button" className={styles.postButton} aria-disabled={!enabled} onClick={() => enabled && onPost()}>
          {postingLabel ? "Posting…" : "Post"}
        </button>
      </div>
    </>
  );
}
