import type { ReactNode } from "react";
import { LinkedInLogo } from "./LinkedInLogo";
import styles from "./linkedin.module.css";

interface LinkedInEntryProps {
  logo?: string;
  glyph: "building" | "school";
  children: ReactNode;
  /** Full-width content under the logo and text, such as a grouped role timeline. */
  footer?: ReactNode;
}

/** One list entry: a 36px logo beside a text column. */
export function LinkedInEntry({ logo, glyph, children, footer }: LinkedInEntryProps) {
  return (
    <li className={styles.entry}>
      <LinkedInLogo src={logo} glyph={glyph} />
      <div className={styles.entryBody}>{children}</div>
      {footer}
    </li>
  );
}
