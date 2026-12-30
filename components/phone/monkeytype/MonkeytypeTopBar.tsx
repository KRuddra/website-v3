import type { RefObject } from "react";
import { ChevronLeftIcon, ExternalLinkIcon } from "../appScreen/AppScreenIcons";
import styles from "./monkeytype.module.css";

interface MonkeytypeTopBarProps {
  /** Show the bottom rule (the content has scrolled). */
  ruled: boolean;
  profileUrl: string;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Fixed bar: Back to the Home Screen, the app title (always shown) and the link to the profile. */
export function MonkeytypeTopBar({ ruled, profileUrl, backRef, onBack }: MonkeytypeTopBarProps) {
  return (
    <div className={styles.bar} data-ruled={ruled}>
      <div className={styles.nav}>
        <button ref={backRef} type="button" className={styles.backButton} aria-label="Back to Home Screen" onClick={onBack}>
          <span className={styles.backCircle}>
            <ChevronLeftIcon />
          </span>
        </button>
        <span className={styles.barTitle}>monkeytype</span>
        <a className={styles.linkButton} href={profileUrl} target="_blank" rel="noopener noreferrer" aria-label="Open Monkeytype profile (opens in a new tab)">
          <ExternalLinkIcon size={16} />
        </a>
      </div>
    </div>
  );
}
