import type { LinkedinVolunteering } from "@/types/phone";
import { ClampedText } from "./ClampedText";
import { LinkedInEntry } from "./LinkedInEntry";
import { LinkedInSection } from "./LinkedInSection";
import styles from "./linkedin.module.css";

export function VolunteeringSection({ items }: { items: LinkedinVolunteering[] }) {
  return (
    <LinkedInSection title="Volunteering" count={items.length}>
      <ul className={styles.listCompact}>
        {items.map((entry) => (
          <LinkedInEntry key={entry.id} logo={entry.logo} glyph="building">
            <h3 className={styles.title}>{entry.role}</h3>
            <p className={styles.line}>{entry.organisation}</p>
            <p className={styles.meta}>{entry.dates}</p>
            <p className={styles.meta}>{entry.cause}</p>
            <ClampedText text={entry.description} label={entry.role} />
          </LinkedInEntry>
        ))}
      </ul>
    </LinkedInSection>
  );
}
