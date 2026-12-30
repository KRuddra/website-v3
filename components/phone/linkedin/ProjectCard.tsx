import type { LinkedinProject } from "@/types/phone";
import { DiamondIcon } from "./LinkedInIcons";
import { ProjectNote } from "./ProjectNote";
import styles from "./linkedin.module.css";

export function ProjectCard({ project }: { project: LinkedinProject }) {
  return (
    <li className={styles.card}>
      {/* Plain <img>, as the phone's other images; the title below names it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.cardImage}
        src={project.image}
        alt=""
        width={project.imageWidth}
        height={project.imageHeight}
        draggable={false}
        loading="lazy"
      />
      <h3 className={styles.cardTitle}>{project.title}</h3>
      <p className={styles.meta}>{project.dates}</p>
      <ProjectNote title={project.title} award={project.award} description={project.description} />
      <p className={styles.cardSkills}>
        <DiamondIcon />
        <span>{project.skills}</span>
      </p>
    </li>
  );
}
