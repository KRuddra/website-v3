import { FILTER_OPTIONS, filterLabel } from "@/lib/placesView";
import type { PlaceFilter } from "@/types/places";
import styles from "./maps.module.css";

interface CategoryChipsProps {
  filter: PlaceFilter;
  onChange: (filter: PlaceFilter) => void;
}

/** Exactly one chip is pressed; pressing it again does nothing. */
export function CategoryChips({ filter, onChange }: CategoryChipsProps) {
  return (
    <div className={styles.chips} role="group" aria-label="Filter places by category">
      {FILTER_OPTIONS.map((option) => {
        const pressed = option === filter;
        return (
          <button key={option} type="button" className={styles.chip} aria-pressed={pressed} onClick={() => onChange(option)}>
            {filterLabel(option)}
          </button>
        );
      })}
    </div>
  );
}
