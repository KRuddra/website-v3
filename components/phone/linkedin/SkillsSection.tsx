import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinSkill } from "@/types/phone";
import { ExpandableSection } from "./ExpandableSection";
import { ExternalLinkIcon } from "../appScreen/AppScreenIcons";
import { FolderIcon } from "./LinkedInIcons";
import styles from "./linkedin.module.css";

interface SkillsSectionProps {
  skills: LinkedinSkill[];
  total: number;
  profileUrl: string;
}

function SkillItem({ skill }: { skill: LinkedinSkill }) {
  if (!skill.context) {
    return (
      <li className={`${styles.skill} ${styles.skillPlain}`}>
        <h3 className={styles.skillName}>{skill.name}</h3>
      </li>
    );
  }
  return (
    <li className={styles.skill}>
      <h3 className={styles.skillName}>{skill.name}</h3>
      <p className={styles.skillContext}>
        <FolderIcon />
        <span>{skill.context}</span>
      </p>
    </li>
  );
}

export function SkillsSection({ skills, total, profileUrl }: SkillsSectionProps) {
  return (
    <ExpandableSection
      title="Skills"
      count={total}
      items={skills}
      totalCount={total}
      collapsedCount={LINKEDIN_SCREEN.collapsed.skills}
      getKey={(skill) => skill.name}
      renderItem={(skill) => <SkillItem skill={skill} />}
      noun="skills"
      listClassName={styles.listSkills}
      expandedFooter={
        <a
          className={styles.showAll}
          href={profileUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {`See all ${total} skills on LinkedIn`}
          <ExternalLinkIcon size={12} />
          <span className={styles.srOnly}> (opens in a new tab)</span>
        </a>
      }
    />
  );
}
