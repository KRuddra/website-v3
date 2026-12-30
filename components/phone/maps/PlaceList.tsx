"use client";

import { useEffect, useId, useRef } from "react";
import { countLabel, filterLabel, scrollTopToReveal, sheetTitle } from "@/lib/placesView";
import { MAPS_SCREEN } from "@/lib/phoneLayout";
import type { Place, PlaceFilter } from "@/types/places";
import { CategoryGlyph } from "./MapsIcons";
import { PlaceRow } from "./PlaceRow";
import styles from "./maps.module.css";

/** Just past the details' 220ms open transition in maps.module.css. */
const NOTE_REVEAL_MS = 260;

interface PlaceListProps {
  filter: PlaceFilter;
  places: readonly Place[];
  selectedId: string | null;
  onToggle: (id: string) => void;
  onShowAll: () => void;
}

function EmptyState({ filter, onShowAll }: { filter: PlaceFilter; onShowAll: () => void }) {
  const label = filterLabel(filter).toLowerCase();
  return (
    <div className={styles.empty}>
      {filter === "all" ? null : (
        <span className={styles.emptyGlyph} aria-hidden="true">
          <CategoryGlyph category={filter} size={32} strokeWidth={1.75} />
        </span>
      )}
      <p className={styles.emptyTitle}>No {label} places yet</p>
      <p className={styles.emptyBody}>Try another category.</p>
      <button type="button" className={styles.emptyButton} onClick={onShowAll}>
        Show all places
      </button>
    </div>
  );
}

/** The fixed-height sheet under the map: a heading and count above the scrolling list of places. */
export function PlaceList({ filter, places, selectedId, onToggle, onShowAll }: PlaceListProps) {
  const titleId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);

  // A pin tap selects a row that may be scrolled out of view: bring it in without moving focus.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || selectedId === null) return;
    const row = scroller.querySelector<HTMLElement>(`[data-place-id="${selectedId}"]`);
    if (!row) return;
    // The scroller's bottom padding sits under the home indicator, so it does not count as visible.
    const reveal = (): void => {
      scroller.scrollTop = scrollTopToReveal(scroller.scrollTop, scroller.clientHeight - MAPS_SCREEN.sheetBottomPad, row.offsetTop, row.offsetHeight);
    };
    reveal();
    // The row grows as its details open: reveal again once it has its full height.
    const timer = window.setTimeout(reveal, NOTE_REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [selectedId]);

  return (
    <section className={styles.sheet} aria-labelledby={titleId}>
      <header className={styles.sheetHeader}>
        <h2 id={titleId} className={styles.sheetTitle}>
          {sheetTitle(filter)}
        </h2>
        <span className={styles.sheetCount}>{countLabel(places.length)}</span>
      </header>
      <div ref={scrollerRef} className={styles.scroller}>
        {places.length === 0 ? (
          <EmptyState filter={filter} onShowAll={onShowAll} />
        ) : (
          <ul role="list" className={styles.list} key={filter}>
            {places.map((place) => (
              <PlaceRow key={place.id} place={place} selected={place.id === selectedId} onToggle={onToggle} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
