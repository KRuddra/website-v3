import styles from "./linkedin.module.css";
import { BuildingGlyph, SchoolGlyph } from "./LinkedInIcons";

interface LinkedInLogoProps {
  src?: string;
  /** Which default glyph to draw when there is no logo. */
  glyph: "building" | "school";
}

/** 36px logo; the name is always in the adjacent text, so it is decorative. */
export function LinkedInLogo({ src, glyph }: LinkedInLogoProps) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={styles.logo} src={src} alt="" draggable={false} width={36} height={36} />;
  }
  return (
    <span className={styles.logoGlyph} aria-hidden="true">
      {glyph === "school" ? <SchoolGlyph /> : <BuildingGlyph />}
    </span>
  );
}
