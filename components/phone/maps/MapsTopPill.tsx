import type { RefObject } from "react";
import { BackChevronIcon } from "./MapsIcons";
import styles from "./maps.module.css";

interface MapsTopPillProps {
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** The round back button at the start of the top row, before the chips. Its name keeps the screen's title. */
export function MapsTopPill({ backRef, onBack }: MapsTopPillProps) {
  return (
    <button ref={backRef} type="button" className={styles.back} aria-label="Where I've been, back to Home Screen" onClick={onBack}>
      <BackChevronIcon />
    </button>
  );
}
