import { BACK_LABEL } from "../appScreen/AppTopBar";
import type { RefObject } from "react";
import { ChevronLeftIcon } from "../appScreen/AppScreenIcons";
import appStyles from "../appScreen/appScreen.module.css";
import styles from "./instagram.module.css";

interface InstagramTopBarProps {
  username: string;
  ruled: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
}

/** Left-aligned username bar; the "..." is for looks only, so it is hidden from assistive technology. */
export function InstagramTopBar({ username, ruled, backRef, onBack }: InstagramTopBarProps) {
  return (
    <div className={appStyles.topBar} data-ruled={ruled}>
      <div className={appStyles.nav}>
        <button ref={backRef} type="button" className={appStyles.navButton} aria-label={BACK_LABEL} onClick={onBack}>
          <ChevronLeftIcon />
        </button>
        <h1 className={styles.username}>{username}</h1>
        <span className={styles.more} aria-hidden="true">
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </span>
      </div>
    </div>
  );
}
