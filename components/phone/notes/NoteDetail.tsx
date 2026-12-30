import type { RefObject, TransitionEvent } from "react";
import { isIsoDate } from "@/lib/notesData";
import type { Note } from "@/types/phone";
import { NoteDetailBar } from "./NotesTopBar";
import styles from "./notes.module.css";

interface NoteDetailProps {
  note: Note;
  /** False while it slides out: unreachable by keyboard and assistive technology. */
  active: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
  onTransitionEnd: (event: TransitionEvent<HTMLDivElement>) => void;
}

function NoteDate({ date }: { date: string | undefined }) {
  if (date === undefined) return null;
  if (isIsoDate(date)) {
    return (
      <time className={styles.detailDate} dateTime={date}>
        {date}
      </time>
    );
  }
  return <p className={styles.detailDate}>{date}</p>;
}

/** The reading view: date, title, then the body paragraphs as plain text. */
export function NoteDetail({ note, active, backRef, onBack, onTransitionEnd }: NoteDetailProps) {
  return (
    <div
      className={`${styles.page} ${styles.pageDetail}`}
      inert={!active}
      aria-hidden={active ? undefined : true}
      onTransitionEnd={onTransitionEnd}
    >
      <NoteDetailBar backRef={backRef} onBack={onBack} />
      <div className={`${styles.scroll} ${styles.detailScroll}`} role="region" aria-label={note.title} tabIndex={0}>
        <NoteDate date={note.date} />
        <h1 className={note.date === undefined ? `${styles.detailTitle} ${styles.detailTitleNoDate}` : styles.detailTitle}>{note.title}</h1>
        {note.body.map((paragraph, index) => (
          <p key={index} className={styles.detailBody}>
            {paragraph}
          </p>
        ))}
      </div>
    </div>
  );
}
