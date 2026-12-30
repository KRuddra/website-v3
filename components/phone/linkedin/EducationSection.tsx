import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinEducation } from "@/types/phone";
import { ExpandableSection } from "./ExpandableSection";
import { LinkedInEntry } from "./LinkedInEntry";
import styles from "./linkedin.module.css";

export function EducationSection({ items }: { items: LinkedinEducation[] }) {
  return (
    <ExpandableSection
      title="Education"
      count={items.length}
      items={items}
      collapsedCount={LINKEDIN_SCREEN.collapsed.education}
      getKey={(entry) => entry.id}
      renderItem={(entry) => (
        <LinkedInEntry logo={entry.logo} glyph="school">
          <h3 className={styles.title}>{entry.school}</h3>
          {entry.detail && <p className={`${styles.line} ${styles.preserve}`}>{entry.detail}</p>}
          {entry.dates && <p className={styles.meta}>{entry.dates}</p>}
        </LinkedInEntry>
      )}
      noun="educations"
      listClassName={styles.listCompact}
    />
  );
}
