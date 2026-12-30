import type { LinkedinProject } from "@/types/phone";
import { LinkedInSection } from "./LinkedInSection";
import { ProjectCard } from "./ProjectCard";
import styles from "./linkedin.module.css";

export function ProjectsSection({ items }: { items: LinkedinProject[] }) {
  return (
    <LinkedInSection title="Projects" count={items.length}>
      <ul className={styles.cards}>
        {items.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </ul>
    </LinkedInSection>
  );
}
