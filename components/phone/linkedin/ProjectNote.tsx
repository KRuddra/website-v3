"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./linkedin.module.css";

interface ProjectNoteProps {
  /** Project title; makes the "…more" button's accessible name unique. */
  title: string;
  award: string;
  description: string;
}

/** The award line with an inline "…more" that reveals the description below it. */
export function ProjectNote({ title, award, description }: ProjectNoteProps) {
  const [expanded, setExpanded] = useState(false);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const id = useId();

  // The button unmounts on expand, so hand focus to the text it revealed.
  useEffect(() => {
    if (expanded) bodyRef.current?.focus({ preventScroll: true });
  }, [expanded]);

  return (
    <div className={styles.note}>
      <p className={styles.noteLine}>
        {award}
        {!expanded && (
          <>
            {" "}
            <button
              type="button"
              className={styles.more}
              aria-expanded={false}
              aria-controls={id}
              onClick={() => setExpanded(true)}
            >
              …more<span className={styles.srOnly}> about {title}</span>
            </button>
          </>
        )}
      </p>
      <p id={id} ref={bodyRef} tabIndex={expanded ? -1 : undefined} className={styles.noteBody} hidden={!expanded}>
        {description}
      </p>
    </div>
  );
}
