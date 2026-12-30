import { formatWpm } from "@/lib/monkeytype";
import { formatWholePercent } from "@/lib/monkeytypeFormat";
import { PB_TIME_MODES, PB_WORDS_MODES, pbCellLabel, pbSpokenLabel, type PbKind } from "@/lib/monkeytypeView";
import type { AppPb, AppPersonalBests } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

interface PbCellProps {
  kind: PbKind;
  mode2: string;
  pb: AppPb | null;
}

function PbCell({ kind, mode2, pb }: PbCellProps) {
  return (
    // The spoken text is a hidden span, not a role on the <li>: a role would stop it being a list item.
    <li className={styles.pbCell}>
      <span className={styles.srOnly}>{pbSpokenLabel(kind, mode2, pb)}</span>
      <span className={styles.meta} aria-hidden="true">
        {pbCellLabel(kind, mode2)}
      </span>
      {pb ? (
        <>
          <span className={styles.pbWpm} aria-hidden="true">
            {formatWpm(pb.wpm)}
          </span>
          <span className={styles.smallValue} aria-hidden="true">
            {formatWholePercent(pb.accuracy)}
          </span>
        </>
      ) : (
        <>
          <span className={`${styles.pbWpm} ${styles.pbMissing}`} aria-hidden="true">
            -
          </span>
          <span className={`${styles.smallValue} ${styles.pbMissing}`} aria-hidden="true">
            -
          </span>
        </>
      )}
    </li>
  );
}

function PbGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.pbGroup}>
      <div className={styles.pbHeading}>
        <h2 className={styles.label}>{title}</h2>
        <span className={styles.meta}>wpm / acc</span>
      </div>
      <ul className={styles.pbGrid}>{children}</ul>
    </div>
  );
}

/** Personal bests by time (15 to 120 seconds) and by words (10 to 100). A missing best shows "-". */
export function PersonalBests({ bests }: { bests: AppPersonalBests }) {
  return (
    <section className={styles.section} aria-label="Personal bests">
      <PbGroup title="time">
        {PB_TIME_MODES.map((mode2) => (
          <PbCell key={mode2} kind="time" mode2={mode2} pb={bests.time[mode2]} />
        ))}
      </PbGroup>
      <PbGroup title="words">
        {PB_WORDS_MODES.map((mode2) => (
          <PbCell key={mode2} kind="words" mode2={mode2} pb={bests.words[mode2]} />
        ))}
      </PbGroup>
    </section>
  );
}
