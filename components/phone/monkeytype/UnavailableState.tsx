import { OpenButton } from "./OpenButton";
import styles from "./monkeytype.module.css";

/** Shown when the stats could not be loaded: no numbers, only the link out. */
export function UnavailableState({ profileUrl }: { profileUrl: string }) {
  return (
    <div className={styles.unavailable}>
      <p className={styles.unavailableTitle}>stats unavailable</p>
      <p className={styles.unavailableText}>couldn&apos;t load monkeytype stats right now.</p>
      <OpenButton href={profileUrl} className={styles.unavailableButton} />
    </div>
  );
}
