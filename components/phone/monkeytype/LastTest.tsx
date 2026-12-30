"use client";

import { formatWpm } from "@/lib/monkeytype";
import { formatLastTestTime, formatWholePercent } from "@/lib/monkeytypeFormat";
import { lastTestHeading } from "@/lib/monkeytypeView";
import type { AppLastTest } from "@/types/monkeytypeApp";
import { LastTestChart } from "./LastTestChart";
import { useMountedNow } from "./useMountedNow";
import styles from "./monkeytype.module.css";

type Chars = NonNullable<AppLastTest["chars"]>;

const CHAR_LABELS: ReadonlyArray<readonly [keyof Chars, string]> = [
  ["correct", "correct"],
  ["incorrect", "incorrect"],
  ["extra", "extra"],
  ["missed", "missed"],
];

function CharCounts({ chars }: { chars: Chars }) {
  return (
    <dl className={styles.chars}>
      {CHAR_LABELS.map(([key, label]) => (
        <div key={key}>
          <dt className={styles.axisText}>{label}</dt>
          <dd className={key === "incorrect" && chars.incorrect > 0 ? `${styles.smallValue13} ${styles.errorText}` : styles.smallValue13}>
            {chars[key]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The most recent test. The time is the absolute date until mount, then "2 days ago": the server
 * and the first client render match, and the relative text is computed in an effect.
 */
export function LastTest({ test }: { test: AppLastTest }) {
  const now = useMountedNow();
  return (
    <section className={styles.section} aria-labelledby="mt-last-heading">
      <h2 id="mt-last-heading" className={styles.sectionLabel}>
        last test
      </h2>
      <div className={styles.card}>
        <div className={styles.lastHeader}>
          <span className={styles.meta}>{lastTestHeading(test)}</span>
          <time className={styles.meta} dateTime={new Date(test.timestamp).toISOString()}>
            {formatLastTestTime(test.timestamp, now)}
          </time>
        </div>
        <div className={styles.lastBig}>
          <div>
            <span className={styles.label}>wpm</span>
            <span className={styles.bigAccent}>{formatWpm(test.wpm)}</span>
          </div>
          <div>
            <span className={styles.label}>acc</span>
            <span className={styles.bigText}>{formatWholePercent(test.accuracy)}</span>
          </div>
        </div>
        <p className={styles.lastRow}>
          <span>raw {formatWpm(test.raw)}</span>
          {test.consistency === null ? null : <span>consistency {formatWholePercent(test.consistency)}</span>}
        </p>
        {test.chars ? <CharCounts chars={test.chars} /> : null}
        {test.series ? <LastTestChart series={test.series} /> : null}
      </div>
    </section>
  );
}
