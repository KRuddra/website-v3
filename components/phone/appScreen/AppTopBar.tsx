import type { RefObject } from "react";
import { ChevronLeftIcon, ExternalLinkIcon } from "./AppScreenIcons";
import styles from "./appScreen.module.css";

/** Accessible name of every app screen's Back button. */
export const BACK_LABEL = "Back to Social folder";

export interface AppTopBarProps {
  /** Shown centred once the screen's heading has scrolled under the bar. */
  title: string;
  /** Where the icon at the right goes (a new tab). */
  linkHref: string;
  linkLabel: string;
  /** Show the bottom rule (the content has scrolled). */
  ruled: boolean;
  titleVisible: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Fixed bar: back button, title that fades in on scroll, and the link out. */
export function AppTopBar({ title, linkHref, linkLabel, ruled, titleVisible, backRef, onBack }: AppTopBarProps) {
  return (
    <div className={styles.topBar} data-ruled={ruled}>
      <div className={styles.nav}>
        <button ref={backRef} type="button" className={styles.navButton} aria-label={BACK_LABEL} onClick={onBack}>
          <ChevronLeftIcon />
        </button>
        <span className={styles.navTitle} data-visible={titleVisible} aria-hidden="true">
          {title}
        </span>
        <a className={styles.navButton} href={linkHref} target="_blank" rel="noopener noreferrer" aria-label={linkLabel}>
          <ExternalLinkIcon size={14} />
        </a>
      </div>
    </div>
  );
}
