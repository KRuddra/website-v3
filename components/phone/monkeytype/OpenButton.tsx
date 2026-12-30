import { ExternalLinkIcon } from "../appScreen/AppScreenIcons";
import styles from "./monkeytype.module.css";

interface OpenButtonProps {
  href: string;
  className?: string;
}

/** Full-width link out to the Monkeytype profile. */
export function OpenButton({ href, className = "" }: OpenButtonProps) {
  return (
    <a className={`${styles.openButton} ${className}`} href={href} target="_blank" rel="noopener noreferrer">
      open in monkeytype
      <ExternalLinkIcon size={12} />
      <span className={styles.srOnly}> (opens in a new tab)</span>
    </a>
  );
}
