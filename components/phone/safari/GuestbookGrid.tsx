import { memo } from "react";
import type { GuestbookEntry } from "@/types/guestbook";
import { GuestbookStrokes } from "./GuestbookStrokes";
import styles from "./safari.module.css";

/** The accessible name of a tile: who made it, what it is and its number. */
export function tileLabel(entry: GuestbookEntry): string {
  const what = entry.strokes ? (entry.note ? "Drawing and note" : "Drawing") : "Note";
  return `${what} by ${entry.name}, No. ${entry.number}`;
}

interface GuestbookTileProps {
  entry: GuestbookEntry;
  onPick: (id: string) => void;
}

/** One cell: the drawing when there is one, otherwise the note's first lines. No name, date or number inside: tapping opens the entry in the list. */
const GuestbookTile = memo(function GuestbookTile({ entry, onPick }: GuestbookTileProps) {
  const { note, strokes } = entry;
  const className = strokes ? styles.tile : `${styles.tile} ${styles.tileNote}`;
  return (
    <li className={styles.tileItem}>
      <button type="button" className={className} aria-label={tileLabel(entry)} onClick={() => onPick(entry.id)}>
        {strokes ? <GuestbookStrokes strokes={strokes} /> : <span className={styles.tileText}>{note}</span>}
      </button>
    </li>
  );
});

interface GuestbookGridProps {
  entries: GuestbookEntry[];
  onPick: (id: string) => void;
}

/** The wall as two columns of small tiles, newest first. */
export function GuestbookGrid({ entries, onPick }: GuestbookGridProps) {
  return (
    <ol className={styles.grid} aria-label="Guestbook entries, newest first, grid">
      {entries.map((entry) => (
        <GuestbookTile key={entry.id} entry={entry} onPick={onPick} />
      ))}
    </ol>
  );
}
