import type { RefObject } from "react";
import { ChevronLeftIcon } from "../appScreen/AppScreenIcons";
import styles from "./mybjj.module.css";

interface MyBjjTopBarProps {
  /** Show the bottom rule (the content has scrolled). */
  ruled: boolean;
  /** Show the title (the h1 has scrolled under the bar). */
  titleVisible: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Fixed bar: Back to the Home Screen and a title that fades in on scroll. Nothing at the right. */
export function MyBjjTopBar({ ruled, titleVisible, backRef, onBack }: MyBjjTopBarProps) {
  return (
    <div className={styles.bar} data-ruled={ruled}>
      <div className={styles.nav}>
        <button ref={backRef} type="button" className={styles.backButton} aria-label="Back to Home Screen" onClick={onBack}>
          <span className={styles.backCircle}>
            <ChevronLeftIcon />
          </span>
        </button>
        <span className={styles.barTitle} data-visible={titleVisible} aria-hidden="true">
          Profile
        </span>
      </div>
    </div>
  );
}
