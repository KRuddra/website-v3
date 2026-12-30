import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinExperience } from "@/types/phone";
import { ExpandableSection } from "./ExpandableSection";
import { ExperienceEntry } from "./ExperienceEntry";
import styles from "./linkedin.module.css";

export function ExperienceSection({ items }: { items: LinkedinExperience[] }) {
  return (
    <ExpandableSection
      title="Experience"
      items={items}
      collapsedCount={LINKEDIN_SCREEN.collapsed.experience}
      getKey={(entry) => entry.id}
      renderItem={(entry) => <ExperienceEntry entry={entry} />}
      noun="experiences"
      listClassName={styles.listExperience}
    />
  );
}
