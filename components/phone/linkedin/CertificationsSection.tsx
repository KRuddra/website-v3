import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinCertification } from "@/types/phone";
import { ExpandableSection } from "./ExpandableSection";
import { LinkedInEntry } from "./LinkedInEntry";
import styles from "./linkedin.module.css";

export function CertificationsSection({ items }: { items: LinkedinCertification[] }) {
  return (
    <ExpandableSection
      title="Licenses & certifications"
      count={items.length}
      items={items}
      collapsedCount={LINKEDIN_SCREEN.collapsed.licenses}
      getKey={(entry) => entry.id}
      renderItem={(entry) => (
        <LinkedInEntry logo={entry.logo} glyph="building">
          <h3 className={styles.title}>{entry.name}</h3>
          <p className={styles.line}>{entry.issuer}</p>
          <p className={styles.meta}>{entry.issued}</p>
        </LinkedInEntry>
      )}
      noun="licenses"
      listClassName={styles.listCompact}
    />
  );
}
