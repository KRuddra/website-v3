import type { RefObject } from "react";
import { noteCountLabel } from "@/lib/notesData";
import { NotesChevronIcon, NotesDotsIcon } from "./NotesIcons";
import styles from "./notes.module.css";

interface NotesListBarProps {
  count: number;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** List bar: Back (to the Home Screen), the title block and the decorative "...". */
export function NotesListBar({ count, backRef, onBack }: NotesListBarProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.nav}>
        <button ref={backRef} type="button" className={styles.iconButton} aria-label="Back to Home Screen" onClick={onBack}>
          <span className={styles.circle}>
            <NotesChevronIcon />
          </span>
        </button>
        {/* The page's visually hidden h1 says the same, so this block is skipped by assistive technology. */}
        <div className={styles.titleBlock} aria-hidden="true">
          <span className={styles.titleName}>Notes</span>
          <span className={styles.titleCount}>{noteCountLabel(count)}</span>
        </div>
        <span className={`${styles.circle} ${styles.more}`} aria-hidden="true">
          <NotesDotsIcon />
        </span>
      </div>
    </div>
  );
}

interface NoteDetailBarProps {
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Detail bar: the "Notes" back pill. */
export function NoteDetailBar({ backRef, onBack }: NoteDetailBarProps) {
  return (
    <div className={styles.bar}>
      <div className={styles.detailNav}>
        <button ref={backRef} type="button" className={styles.backPill} aria-label="Back to Notes" onClick={onBack}>
          <span className={styles.pillFace}>
            <NotesChevronIcon />
            <span className={styles.pillLabel}>Notes</span>
          </span>
        </button>
      </div>
    </div>
  );
}
