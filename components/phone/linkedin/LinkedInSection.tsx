import type { ReactNode, RefObject } from "react";
import styles from "./linkedin.module.css";

interface LinkedInSectionProps {
  title: string;
  /** Shown in parentheses after the title, where the app shows one. */
  count?: number;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}

/** A profile section: an `h2` and its content. Sections are separated by a band. */
export function LinkedInSection({ title, count, headingRef, children }: LinkedInSectionProps) {
  return (
    <section className={styles.section}>
      <h2 ref={headingRef} className={styles.sectionHeading}>
        {count === undefined ? title : `${title} (${count})`}
      </h2>
      {children}
    </section>
  );
}
