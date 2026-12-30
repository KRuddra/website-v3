import type { RefObject } from "react";
import { formatJoinDate, formatStreakDays, formatXpCaption, levelXp } from "@/lib/monkeytypeFormat";
import type { AppProfile } from "@/types/monkeytypeApp";
import styles from "./monkeytype.module.css";

interface ProfileHeaderProps {
  profile: AppProfile;
  /** Attach to the h1 so the shell can track when it scrolls away. */
  nameRef: RefObject<HTMLHeadingElement | null>;
}

function XpBar({ profile }: { profile: AppProfile }) {
  const xp = levelXp(profile.levelProgress, profile.xpForNextLevel);
  if (!xp) return null;
  const caption = formatXpCaption(xp.current, xp.total);
  return (
    <div className={styles.xp}>
      <div
        className={styles.xpTrack}
        role="progressbar"
        aria-label={`Experience towards level ${profile.level + 1}`}
        aria-valuemin={0}
        aria-valuemax={xp.total}
        aria-valuenow={xp.current}
        aria-valuetext={caption}
      >
        <div className={styles.xpFill} style={{ width: `${(xp.current / xp.total) * 100}%` }} />
      </div>
      <p className={styles.xpCaption}>{caption}</p>
    </div>
  );
}

function StreakRow({ profile }: { profile: AppProfile }) {
  if (profile.currentStreak === null && profile.bestStreak === null) return null;
  return (
    <dl className={styles.streaks}>
      <div>
        <dt className={styles.label}>streak</dt>
        <dd className={styles.smallValue13}>{formatStreakDays(profile.currentStreak)}</dd>
      </div>
      <div>
        <dt className={styles.label}>best</dt>
        <dd className={styles.smallValue13}>{formatStreakDays(profile.bestStreak)}</dd>
      </div>
    </dl>
  );
}

/** Name, level, join date, XP bar and streaks. */
export function ProfileHeader({ profile, nameRef }: ProfileHeaderProps) {
  return (
    <section className={styles.profileCard} aria-label="Profile">
      <div className={styles.profileTop}>
        <div className={styles.profileName}>
          <h1 ref={nameRef} className={styles.name}>
            {profile.name}
          </h1>
          {profile.joinedAt === null ? null : <p className={styles.meta}>joined {formatJoinDate(profile.joinedAt)}</p>}
        </div>
        <div className={styles.level}>
          <span className={styles.label}>lvl</span>
          <span className={styles.bigAccent}>{profile.level}</span>
        </div>
      </div>
      <XpBar profile={profile} />
      <StreakRow profile={profile} />
    </section>
  );
}
