"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowRightIcon } from "./LinkedInIcons";
import { LinkedInSection } from "./LinkedInSection";
import styles from "./linkedin.module.css";

interface ExpandableSectionProps<T> {
  title: string;
  /** Count shown in the heading, where the app has one. */
  count?: number;
  items: readonly T[];
  collapsedCount: number;
  getKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Plural noun for the accessible label, e.g. "experiences". */
  noun: string;
  /** Count in the accessible label when the profile has more than `items`. */
  totalCount?: number;
  listClassName: string;
  /** Shown after the items, only while expanded. */
  expandedFooter?: ReactNode;
}

/** Bring the heading to the top of the scroll area when collapsing has left it above. */
function revealHeading(heading: HTMLElement | null): void {
  const scroller = heading?.closest<HTMLElement>("[data-linkedin-scroll]");
  if (!heading || !scroller) return;
  const offset = heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  if (offset < 0) scroller.scrollTop += offset;
}

/** A section whose list shows a few items, with an inline "Show all" / "Show less" row. */
export function ExpandableSection<T>({
  title,
  count,
  items,
  collapsedCount,
  getKey,
  renderItem,
  noun,
  totalCount = items.length,
  listClassName,
  expandedFooter,
}: ExpandableSectionProps<T>) {
  const [expanded, setExpanded] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const justCollapsed = useRef(false);
  const listId = useId();

  useEffect(() => {
    if (expanded || !justCollapsed.current) return;
    justCollapsed.current = false;
    revealHeading(headingRef.current);
  }, [expanded]);

  function toggle(): void {
    justCollapsed.current = expanded;
    setExpanded(!expanded);
  }

  const canExpand = items.length > collapsedCount;
  const visible = expanded ? items : items.slice(0, collapsedCount);
  // When the profile lists more than we carry, expanding shows only the rest of ours: say so.
  const partial = totalCount > items.length;
  const collapsedLabel = partial ? `Show ${items.length - collapsedCount} more` : "Show all";
  const collapsedName = partial ? `${collapsedLabel} ${noun}` : `Show all ${totalCount} ${noun}`;
  return (
    <LinkedInSection title={title} count={count} headingRef={headingRef}>
      <ul id={listId} className={listClassName}>
        {visible.map((item) => (
          <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
        ))}
      </ul>
      {expanded && expandedFooter}
      {canExpand && (
        <button
          type="button"
          className={styles.showAll}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-label={expanded ? undefined : collapsedName}
          onClick={toggle}
        >
          {expanded ? "Show less" : collapsedLabel}
          <ArrowRightIcon className={expanded ? styles.arrowUp : undefined} />
        </button>
      )}
    </LinkedInSection>
  );
}
