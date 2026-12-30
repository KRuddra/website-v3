import type { RefObject } from "react";
import { noteCountLabel } from "@/lib/notesData";
import type { Note, NoteGroup } from "@/types/phone";
import { NotesListBar } from "./NotesTopBar";
import styles from "./notes.module.css";

interface NotesListProps {
  groups: readonly NoteGroup[];
  /** Hidden from assistive technology and unreachable while the detail page is shown. */
  covered: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onOpenNote: (slug: string) => void;
  registerRow: (slug: string, element: HTMLButtonElement | null) => void;
}

function countNotes(groups: readonly NoteGroup[]): number {
  return groups.reduce((total, group) => total + group.notes.length, 0);
}

interface NoteRowProps {
  note: Note;
  onOpen: (slug: string) => void;
  registerRow: (slug: string, element: HTMLButtonElement | null) => void;
}

function NoteDateLabel({ date }: { date: string | undefined }) {
  if (date === undefined) return null;
  return (
    <>
      <span className={styles.rowDate}>{date}</span>
      <span className={styles.srOnly}>. </span>
    </>
  );
}

function NoteRow({ note, onOpen, registerRow }: NoteRowProps) {
  return (
    <li className={styles.item}>
      <button
        ref={(element) => registerRow(note.id, element)}
        type="button"
        className={styles.row}
        onClick={() => onOpen(note.id)}
      >
        {/* A span, not a heading: headings inside a button are dropped from its name. */}
        <span className={styles.rowTitle}>{note.title}</span>
        <span className={styles.rowMeta}>
          <NoteDateLabel date={note.date} />
          <span className={styles.rowPreview}>{note.preview}</span>
        </span>
      </button>
    </li>
  );
}

/** The list page: bar plus categories, each a card of note rows. */
export function NotesList({ groups, covered, backRef, onClose, onOpenNote, registerRow }: NotesListProps) {
  const count = countNotes(groups);
  return (
    <div
      className={`${styles.page} ${styles.pageList}`}
      inert={covered}
      aria-hidden={covered ? true : undefined}
    >
      <NotesListBar count={count} backRef={backRef} onBack={onClose} />
      <div className={`${styles.scroll} ${styles.listScroll}`} role="region" aria-label="Notes list" tabIndex={0}>
        <h1 className={styles.srOnly}>{`Notes, ${noteCountLabel(count).toLowerCase()}`}</h1>
        {groups.map(({ category, notes }) => {
          const headingId = `notes-category-${category.id}`;
          return (
            <section key={category.id} className={styles.section} aria-labelledby={headingId}>
              <h2 id={headingId} className={styles.sectionTitle}>
                {category.name}
              </h2>
              <ul className={styles.card}>
                {notes.map((note) => (
                  <NoteRow key={note.id} note={note} onOpen={onOpenNote} registerRow={registerRow} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
