import { GridIcon, RepostsIcon, TaggedIcon } from "./InstagramIcons";
import styles from "./instagram.module.css";

/** Purely decorative: none of the tabs work, so the row is hidden from assistive technology. */
export function InstagramTabs() {
  return (
    <div className={styles.tabs} aria-hidden="true">
      <span className={`${styles.tab} ${styles.tabSelected}`}>
        <GridIcon />
      </span>
      <span className={`${styles.tab} ${styles.tabIdle}`}>
        <RepostsIcon />
      </span>
      <span className={`${styles.tab} ${styles.tabIdle}`}>
        <TaggedIcon />
      </span>
    </div>
  );
}
