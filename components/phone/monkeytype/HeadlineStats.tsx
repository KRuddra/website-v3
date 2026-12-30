import { formatTestCount } from "@/lib/monkeytype";
import { formatClockDuration } from "@/lib/monkeytypeFormat";
import type { AppStats } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

/** Tests started, tests completed and total time typing. */
export function HeadlineStats({ stats }: { stats: AppStats }) {
  return (
    <dl className={styles.headline} aria-label="Typing totals">
      <div>
        <dt className={styles.label}>started</dt>
        <dd className={styles.stat}>{formatTestCount(stats.started)}</dd>
      </div>
      <div>
        <dt className={styles.label}>completed</dt>
        <dd className={styles.stat}>{formatTestCount(stats.completed)}</dd>
      </div>
      <div>
        <dt className={styles.label}>time typing</dt>
        <dd className={styles.stat}>{formatClockDuration(stats.timeTypingSeconds)}</dd>
      </div>
    </dl>
  );
}
