import { memo, useEffect, useState } from "react";
import { SKELETON_DELAY_MS } from "@/lib/guestbookLimits";
import type { GuestbookEntry, GuestbookView, LoadStatus } from "@/types/guestbook";
import { GuestbookEntryItem } from "./GuestbookEntryItem";
import { GuestbookGrid } from "./GuestbookGrid";
import styles from "./safari.module.css";

/** True once `ms` have passed since mount. */
function useAfterDelay(ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setElapsed(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);
  return elapsed;
}

/** Three note-sized skeleton rows, shown only if loading takes longer than a moment. */
function LoadingRows() {
  const visible = useAfterDelay(SKELETON_DELAY_MS);
  if (!visible) return null;
  return (
    <div className={styles.skeletons} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className={styles.skeleton}>
          <span className={styles.bar} />
          <span className={`${styles.bar} ${styles.barShort}`} />
        </div>
      ))}
    </div>
  );
}

interface LoadErrorProps {
  onRetry: () => void;
}

/** "The guestbook didn't load." with a way to try again. */
export function LoadError({ onRetry }: LoadErrorProps) {
  return (
    <div className={styles.loadError}>
      <p className={styles.errorText}>The guestbook didn&apos;t load.</p>
      <button type="button" className={styles.textButton} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

interface GuestbookWallProps {
  load: LoadStatus;
  entries: GuestbookEntry[];
  view: GuestbookView;
  justPostedId: string | null;
  /** The entry to centre and focus after a grid tap. */
  focusedEntryId: string | null;
  now: Date | null;
  onRetry: () => void;
  /** A grid tile was tapped. Must be stable, or the memoisation is lost. */
  onPick: (id: string) => void;
  /** The list has applied `focusedEntryId`. Must be stable too. */
  onFocused: () => void;
}

/**
 * The wall: loading, error, empty, or the entries newest first as a list or a grid. Memoised on its own props, so drawing
 * on the sheet (which changes other state on every pointer move) does not re-render it.
 */
export const GuestbookWall = memo(function GuestbookWall({
  load,
  entries,
  view,
  justPostedId,
  focusedEntryId,
  now,
  onRetry,
  onPick,
  onFocused,
}: GuestbookWallProps) {
  if (load === "loading") return <LoadingRows />;
  if (load === "error") return <LoadError onRetry={onRetry} />;
  if (entries.length === 0) return <p className={styles.emptyText}>Nobody has signed yet.</p>;
  if (view === "grid") return <GuestbookGrid entries={entries} onPick={onPick} />;
  return (
    <ol className={styles.wall} aria-label="Guestbook entries, newest first">
      {entries.map((entry) => (
        <GuestbookEntryItem
          key={entry.id}
          entry={entry}
          now={now}
          fresh={entry.id === justPostedId}
          focus={entry.id === focusedEntryId}
          onFocused={onFocused}
        />
      ))}
    </ol>
  );
});
