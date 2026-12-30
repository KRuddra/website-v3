import type { RefObject } from "react";
import { BackChevronIcon } from "./SafariIcons";
import styles from "./safari.module.css";

interface SafariBarProps {
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** The Safari bar: Back to the Home Screen and a decorative address pill. No other browser controls. */
export function SafariBar({ backRef, onBack }: SafariBarProps) {
  return (
    <div className={styles.safariBar}>
      <button ref={backRef} type="button" className={styles.backButton} aria-label="Back to Home Screen" onClick={onBack}>
        <BackChevronIcon />
      </button>
      <div className={styles.address} aria-hidden="true">
        ruddrakantaria.com
      </div>
    </div>
  );
}
