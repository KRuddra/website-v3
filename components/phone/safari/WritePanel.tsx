import type { ChangeEvent } from "react";
import { NOTE_COUNT_THRESHOLD, NOTE_MAX } from "@/lib/guestbookLimits";
import styles from "./safari.module.css";

interface WritePanelProps {
  note: string;
  onNote: (note: string) => void;
  /** A post is in flight: the text stays as sent. */
  readOnly?: boolean;
}

/** Remaining characters, shown only when 40 or fewer are left. */
export function remainingLabel(length: number): string {
  const left = NOTE_MAX - length;
  return left <= NOTE_COUNT_THRESHOLD ? String(left) : "";
}

export function WritePanel({ note, onNote, readOnly = false }: WritePanelProps) {
  return (
    <div className={styles.noteWrap}>
      <textarea
        className={styles.noteField}
        data-cursor-hover=""
        value={note}
        maxLength={NOTE_MAX}
        readOnly={readOnly}
        placeholder="Say something"
        aria-label="Your note"
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onNote(event.target.value)}
      />
      <span className={styles.noteCount} aria-live="polite">
        {remainingLabel(note.length)}
      </span>
    </div>
  );
}
