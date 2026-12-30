import type { InstagramProfile } from "@/types/instagram";
import { DefaultAvatar } from "./InstagramIcons";
import styles from "./instagram.module.css";

const formatCount = (value: number): string => value.toLocaleString("en-US");

interface InstagramHeaderProps {
  profile: InstagramProfile;
}

interface StatProps {
  value: number;
  label: string;
}

function Stat({ value, label }: StatProps) {
  return (
    <li className={styles.stat}>
      <span className={styles.statNumber}>{formatCount(value)}</span> <span className={styles.statLabel}>{label}</span>
    </li>
  );
}

/** Avatar, name, counts, bio and the Follow link out. No viewer-specific rows. */
export function InstagramHeader({ profile }: InstagramHeaderProps) {
  return (
    <section className={styles.header}>
      <div className={styles.identity}>
        <DefaultAvatar className={styles.avatar} />
        <div className={styles.summary}>
          <p className={styles.name}>{profile.name}</p>
          <ul className={styles.stats} aria-label="Profile stats">
            <Stat value={profile.posts} label="posts" />
            <Stat value={profile.followers} label="followers" />
            <Stat value={profile.following} label="following" />
          </ul>
        </div>
      </div>
      <p className={styles.bio}>{profile.bio}</p>
      <a
        className={styles.follow}
        href={profile.profileUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Follow ${profile.username} on Instagram (opens in a new tab)`}
      >
        Follow
      </a>
    </section>
  );
}
