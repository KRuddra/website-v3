import type { LinkedinExperience } from "@/types/phone";
import { LinkedInEntry } from "./LinkedInEntry";
import { RoleList } from "./RoleList";
import styles from "./linkedin.module.css";

function companyLine(entry: LinkedinExperience): string | undefined {
  if (entry.duration) return entry.duration;
  if (!entry.company) return undefined;
  return entry.type ? `${entry.company} · ${entry.type}` : entry.company;
}

export function ExperienceEntry({ entry }: { entry: LinkedinExperience }) {
  const line = companyLine(entry);
  return (
    <LinkedInEntry
      logo={entry.logo}
      glyph="building"
      footer={entry.roles ? <RoleList roles={entry.roles} /> : undefined}
    >
      <h3 className={entry.current ? `${styles.title} ${styles.titleWithPill}` : styles.title}>{entry.title}</h3>
      {entry.current && (
        <span className={styles.present} aria-hidden="true">
          Present
        </span>
      )}
      {line && <p className={styles.line}>{line}</p>}
      {entry.dates && <p className={styles.meta}>{entry.dates}</p>}
      <p className={styles.meta}>{entry.location}</p>
      {entry.note && <p className={styles.desc}>{entry.note}</p>}
    </LinkedInEntry>
  );
}
