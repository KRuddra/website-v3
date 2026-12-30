import type { CSSProperties } from "react";
import { TEXT } from "@/lib/phoneLayout";
import type { PhoneSocialLink, PhoneTextSegment } from "@/types/phone";
import { SocialIcon } from "./SocialIcon";
import styles from "./phone.module.css";

interface PhoneInfoColumnProps {
  paragraphs: PhoneTextSegment[][];
  socials: PhoneSocialLink[];
}

function Segment({ segment }: { segment: PhoneTextSegment }) {
  if (!segment.href) return <>{segment.text}</>;
  const external = segment.href.startsWith("http");
  return (
    <a
      className={segment.shakesPhone ? `${styles.infoLink} ${styles.heroLink} ${styles.tapAround}` : `${styles.infoLink} ${styles.heroLink}`}
      href={segment.href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {segment.text}
    </a>
  );
}

/** The text beside the phone: the intro paragraphs and the social icons. The page's h1 is the sidebar's name. */
export function PhoneInfoColumn({ paragraphs, socials }: PhoneInfoColumnProps) {
  return (
    <div className={styles.infoColumn}>
      <div className={styles.infoBody}>
        {paragraphs.map((p, i) => (
          <p key={i} className={styles.infoParagraph}>
            {p.map((segment, j) => (
              <Segment key={j} segment={segment} />
            ))}
          </p>
        ))}
      </div>
      <nav
        aria-label="Social links"
        className={styles.infoSocials}
        style={{
          gap: TEXT.socialGap,
          ...({ "--social-rest-opacity": TEXT.socialOpacity } as CSSProperties),
        }}
      >
        {socials.map((s) => (
          <a
            key={s.label}
            className={styles.socialLink}
            href={s.href}
            aria-label={s.label}
            style={{ width: TEXT.socialSize, height: TEXT.socialSize }}
            {...(s.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            <SocialIcon label={s.label} />
          </a>
        ))}
      </nav>
    </div>
  );
}
