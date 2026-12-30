import { formatLeaderboardPercent, formatOrdinalRank } from "@/lib/monkeytypeFormat";
import type { AppLeaderboardRank, AppLeaderboards } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

function spokenRank(seconds: string, entry: AppLeaderboardRank | null): string {
  if (!entry) return `${seconds} seconds: not ranked`;
  const percent = formatLeaderboardPercent(entry.rank, entry.total);
  return `${seconds} seconds: ${formatOrdinalRank(entry.rank)}${percent ? `, ${percent}` : ""}`;
}

function RankCell({ seconds, entry }: { seconds: string; entry: AppLeaderboardRank | null }) {
  const percent = entry ? formatLeaderboardPercent(entry.rank, entry.total) : null;
  return (
    // The spoken text is a hidden span, not a role on the <li>: a role would stop it being a list item.
    <li className={styles.rankCell}>
      <span className={styles.srOnly}>{spokenRank(seconds, entry)}</span>
      <span className={styles.meta} aria-hidden="true">
        {seconds}s
      </span>
      <span className={entry ? styles.rank : `${styles.rank} ${styles.pbMissing}`} aria-hidden="true">
        {entry ? formatOrdinalRank(entry.rank) : "-"}
      </span>
      {percent ? (
        <span className={styles.rankPercent} aria-hidden="true">
          {percent}
        </span>
      ) : null}
    </li>
  );
}

/** All-time English leaderboard ranks for 15 and 60 seconds. */
export function Leaderboards({ boards }: { boards: AppLeaderboards }) {
  return (
    <section className={styles.section} aria-labelledby="mt-leaderboard-heading">
      <h2 id="mt-leaderboard-heading" className={styles.sectionLabel}>
        all-time leaderboard · english
      </h2>
      <ul className={styles.rankGrid}>
        <RankCell seconds="15" entry={boards["15"]} />
        <RankCell seconds="60" entry={boards["60"]} />
      </ul>
    </section>
  );
}
