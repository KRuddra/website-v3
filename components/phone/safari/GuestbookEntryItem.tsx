import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AnimationEvent } from "react";
import { formatSignedDate } from "@/lib/guestbookDates";
import { replayTimings } from "@/lib/guestbookStrokes";
import type { GuestbookEntry, Stroke } from "@/types/guestbook";
import { centreEntry } from "./centreEntry";
import { GuestbookStrokes } from "./GuestbookStrokes";
import styles from "./safari.module.css";

/** The new entry's row opens after the sheet has left (200ms) and takes 240ms; its drawing replays after that. */
const FRESH_REPLAY_DELAY_MS = 440;

interface DrawingSheetProps {
  name: string;
  strokes: Stroke[];
  fresh: boolean;
}

/** A doodle on paper. Tapping it replays the drawing, restarting a replay in progress. */
function DrawingSheet({ name, strokes, fresh }: DrawingSheetProps) {
  const [replayKey, setReplayKey] = useState(fresh ? 1 : 0);
  const timings = useMemo(() => replayTimings(strokes), [strokes]);
  const playing = replayKey > 0;
  return (
    <button type="button" className={styles.paper} aria-label={`Replay the drawing by ${name}`} onClick={() => setReplayKey((key) => key + 1)}>
      <GuestbookStrokes
        strokes={strokes}
        timings={playing ? timings : undefined}
        replayKey={replayKey}
        baseDelayMs={fresh && replayKey === 1 ? FRESH_REPLAY_DELAY_MS : 0}
      />
    </button>
  );
}

interface SignatureProps {
  entry: GuestbookEntry;
  /** Null until the page has mounted: dates depend on the visitor's clock. */
  now: Date | null;
}

function Signature({ entry, now }: SignatureProps) {
  const date = now ? formatSignedDate(entry.createdAt, now) : "";
  return (
    <p className={styles.signature}>
      <span className={styles.signed}>
        <span className={styles.signName}>
          <bdi>{entry.name}</bdi>
        </span>
        {date === "" ? null : <span className={styles.signDate}>{` · ${date}`}</span>}
      </span>
      <span className={styles.signNumber}>No. {entry.number}</span>
    </p>
  );
}

interface GuestbookEntryItemProps {
  entry: GuestbookEntry;
  now: Date | null;
  /** Just posted by this visitor: the row opens in place and a drawing replays once. */
  fresh: boolean;
  /** A grid tap asked for this entry: centre it on the page and focus it once, then call `onFocused`. */
  focus?: boolean;
  onFocused?: () => void;
}

/** One signed, numbered entry: a drawing on a sheet of paper, then a note straight on the page, either of which may be missing. */
export const GuestbookEntryItem = memo(function GuestbookEntryItem({ entry, now, fresh, focus = false, onFocused }: GuestbookEntryItemProps) {
  const [opening, setOpening] = useState(fresh);
  const itemRef = useRef<HTMLLIElement>(null);
  const { note, strokes } = entry;

  // Before paint, so the list never shows a frame at the wrong scroll position.
  useLayoutEffect(() => {
    if (!focus || !itemRef.current) return;
    centreEntry(itemRef.current);
    onFocused?.();
  }, [focus, onFocused]);

  function onAnimationEnd(event: AnimationEvent<HTMLLIElement>): void {
    if (event.target === event.currentTarget) setOpening(false);
  }

  return (
    <li ref={itemRef} tabIndex={-1} className={styles.entry} data-fresh={opening ? "" : undefined} onAnimationEnd={onAnimationEnd}>
      <div className={styles.entryInner}>
        {strokes ? <DrawingSheet name={entry.name} strokes={strokes} fresh={fresh} /> : null}
        {note ? <p className={strokes ? `${styles.note} ${styles.noteBelowDrawing}` : styles.note}>{note}</p> : null}
        <Signature entry={entry} now={now} />
      </div>
    </li>
  );
});
