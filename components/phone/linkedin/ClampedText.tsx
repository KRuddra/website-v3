"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useIsClamped } from "../appScreen/useIsClamped";
import styles from "./linkedin.module.css";

interface ClampedTextProps {
  text: string;
  /** What the text belongs to; makes each "…more" button's accessible name unique. */
  label: string;
}

/** Text cut at two lines with a "…more" button, shown only when the text really is cut. */
export function ClampedText({ text, label }: ClampedTextProps) {
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const clamped = useIsClamped(ref, !expanded);

  // The button unmounts on expand, so hand focus to the text it revealed.
  useEffect(() => {
    if (expanded) ref.current?.focus({ preventScroll: true });
  }, [expanded]);

  return (
    <div className={styles.clampWrap}>
      <p
        id={id}
        ref={ref}
        tabIndex={expanded ? -1 : undefined}
        className={expanded ? styles.desc : `${styles.desc} ${styles.clamp}`}
      >
        {text}
      </p>
      {clamped && (
        <button
          type="button"
          className={`${styles.more} ${styles.moreFloating}`}
          aria-expanded={false}
          aria-controls={id}
          onClick={() => setExpanded(true)}
        >
          …more<span className={styles.srOnly}> about {label}</span>
        </button>
      )}
    </div>
  );
}
