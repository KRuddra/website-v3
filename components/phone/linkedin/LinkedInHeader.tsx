import type { RefObject } from "react";
import type { LinkedinProfile } from "@/types/phone";
import { ExternalLinkIcon } from "../appScreen/AppScreenIcons";
import { VerifiedIcon } from "./LinkedInIcons";
import styles from "./linkedin.module.css";

interface LinkedInHeaderProps {
  profile: LinkedinProfile;
  /** Watched so the top bar can show the name once this heading scrolls away. */
  nameRef: RefObject<HTMLHeadingElement | null>;
}

/** Banner, avatar, name, headline, location, stats and the link out. */
export function LinkedInHeader({ profile, nameRef }: LinkedInHeaderProps) {
  return (
    <section className={`${styles.section} ${styles.header}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.banner} src={profile.banner} alt="" width={1179} height={290} draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.avatar}
        src={profile.avatar}
        alt={`Profile photo of ${profile.name}`}
        width={80}
        height={80}
        draggable={false}
      />
      <div className={styles.headerText}>
        <div className={styles.nameRow}>
          <h1 ref={nameRef} className={styles.name}>
            {profile.name}
          </h1>
          <span className={styles.verified}>
            <VerifiedIcon />
          </span>
          <span className={styles.pronouns}>{profile.pronouns}</span>
        </div>
        <p className={styles.headline}>{profile.headline}</p>
        <p className={styles.school}>{profile.school}</p>
        <p className={styles.location}>{profile.location}</p>
        <p className={styles.stats}>
          <span className={styles.connections}>{profile.connections}</span>
        </p>
        <a
          className={styles.cta}
          href={profile.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open in LinkedIn
          <ExternalLinkIcon size={12} />
          <span className={styles.srOnly}> (opens in a new tab)</span>
        </a>
      </div>
    </section>
  );
}
