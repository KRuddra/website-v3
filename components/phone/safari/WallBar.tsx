import { memo, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { GuestbookView } from "@/types/guestbook";
import { GridViewIcon, ListViewIcon } from "./SafariIcons";
import styles from "./safari.module.css";

const VIEWS: readonly { view: GuestbookView; label: string }[] = [
  { view: "list", label: "List" },
  { view: "grid", label: "Grid" },
];

interface WallBarProps {
  count: number;
  view: GuestbookView;
  onView: (view: GuestbookView) => void;
}

/** The next view for an arrow key (both are a two-item loop), or null for any other key. */
export function viewForKey(key: string, view: GuestbookView): GuestbookView | null {
  const index = VIEWS.findIndex((v) => v.view === view);
  const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0;
  if (step === 0) return null;
  return VIEWS[(index + step + VIEWS.length) % VIEWS.length]?.view ?? null;
}

/**
 * The count on the left, the List/Grid switch on the right. The switch is a radio group like the pen
 * picker: roving tabindex, arrow keys move and select. Memoised so drawing in the pad does not touch it.
 */
export const WallBar = memo(function WallBar({ count, view, onView }: WallBarProps) {
  const refs = useRef(new Map<GuestbookView, HTMLButtonElement>());

  function select(next: GuestbookView): void {
    if (next !== view) onView(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const next = viewForKey(event.key, view);
    if (next === null) return;
    event.preventDefault();
    select(next);
    refs.current.get(next)?.focus();
  }

  return (
    <div className={styles.wallBar}>
      <span className={styles.count}>{count} signed</span>
      <div className={styles.viewSwitch} role="radiogroup" aria-label="View">
        {VIEWS.map(({ view: id, label }) => (
          <button
            key={id}
            ref={(el) => {
              if (el) refs.current.set(id, el);
              else refs.current.delete(id);
            }}
            type="button"
            role="radio"
            aria-checked={view === id}
            aria-label={label}
            tabIndex={view === id ? 0 : -1}
            className={styles.viewButton}
            onClick={() => select(id)}
            onKeyDown={onKeyDown}
          >
            {id === "list" ? <ListViewIcon /> : <GridViewIcon />}
          </button>
        ))}
      </div>
    </div>
  );
});
