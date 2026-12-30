import { LinkedInSection } from "./LinkedInSection";
import styles from "./linkedin.module.css";

export function LinkedInAbout({ text }: { text: string }) {
  return (
    <LinkedInSection title="About">
      <p className={styles.about}>{text}</p>
    </LinkedInSection>
  );
}
