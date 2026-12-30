import { heatmapStep } from "@/lib/monkeytypeFormat";
import {
  HEATMAP_WEEKS,
  heatmapAriaLabel,
  heatmapMonthLabels,
  heatmapSummaryText,
  selectHeatmapWeeks,
  summariseHeatmap,
} from "@/lib/monkeytypeView";
import type { AppActivity } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

const STEPS = [0, 1, 2, 3, 4] as const;
/** Cell 8px plus gap 2px: a column's left offset is its index times this. */
const COLUMN_PITCH = 10;

/** The latest 26 weeks of tests per day, weeks as columns and Sunday to Saturday as rows. */
export function ActivityHeatmap({ activity }: { activity: AppActivity }) {
  const weeks = selectHeatmapWeeks(activity, HEATMAP_WEEKS);
  if (weeks.length === 0) return null;
  const summary = summariseHeatmap(weeks);
  const labels = heatmapMonthLabels(weeks);
  return (
    <section className={styles.section} aria-labelledby="mt-activity-heading">
      <h2 id="mt-activity-heading" className={styles.sectionLabel}>
        activity
      </h2>
      <div className={styles.heatmap} role="img" aria-label={heatmapAriaLabel(summary, weeks.length)}>
        <div className={styles.months} aria-hidden="true">
          {labels.map((m) => (
            <span key={m.column} className={styles.axisText} style={{ left: m.column * COLUMN_PITCH }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className={styles.heatBody} aria-hidden="true">
          <div className={styles.weekdays}>
            <span className={styles.axisText}>mon</span>
            <span className={styles.axisText}>wed</span>
            <span className={styles.axisText}>fri</span>
          </div>
          <div className={styles.heatGrid}>
            {weeks.flatMap((week, column) =>
              week.map((cell, row) => (
                <span
                  key={`${column}-${row}`}
                  className={styles.heatCell}
                  data-step={cell ? heatmapStep(cell.count) : undefined}
                  data-empty={cell ? undefined : "true"}
                />
              )),
            )}
          </div>
        </div>
      </div>
      <div className={styles.heatFooter}>
        <p className={styles.smallValue}>{heatmapSummaryText(summary, weeks.length)}</p>
        <div className={styles.legend} aria-hidden="true">
          <span className={styles.axisText}>less</span>
          {STEPS.map((step) => (
            <span key={step} className={styles.heatCell} data-step={step} />
          ))}
          <span className={styles.axisText}>more</span>
        </div>
      </div>
    </section>
  );
}
