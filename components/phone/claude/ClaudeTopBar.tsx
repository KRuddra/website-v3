import type { RefObject } from "react";
import { ChevronLeftIcon } from "../appScreen/AppScreenIcons";
import { NewChatIcon } from "./ClaudeIcons";
import styles from "./claude.module.css";

interface ClaudeTopBarProps {
  /** Show the bottom rule (the body has scrolled). */
  ruled: boolean;
  backRef: RefObject<HTMLButtonElement | null>;
  onBack: () => void;
  onNewChat: () => void;
}

/** Back to the Home Screen, the app name, and "new chat" (which clears the conversation). */
export function ClaudeTopBar({ ruled, backRef, onBack, onNewChat }: ClaudeTopBarProps) {
  return (
    <div className={styles.bar} data-ruled={ruled}>
      <div className={styles.nav}>
        <button ref={backRef} type="button" className={styles.navButton} aria-label="Back to Home Screen" onClick={onBack}>
          <span className={styles.navCircle}>
            <ChevronLeftIcon />
          </span>
        </button>
        <span className={styles.barTitle}>Claude</span>
        <button type="button" className={styles.navButton} aria-label="New chat" onClick={onNewChat}>
          <span className={styles.navCircle}>
            <NewChatIcon />
          </span>
        </button>
      </div>
    </div>
  );
}
