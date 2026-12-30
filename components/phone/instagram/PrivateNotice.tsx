import { LockIcon } from "./InstagramIcons";
import styles from "./instagram.module.css";

export function PrivateNotice() {
  return (
    <div className={styles.notice}>
      <span className={styles.lockRing} aria-hidden="true">
        <LockIcon />
      </span>
      <h2 className={styles.noticeTitle}>This profile is private</h2>
      <p className={styles.noticeText}>Follow this profile to see their photos and videos.</p>
    </div>
  );
}
