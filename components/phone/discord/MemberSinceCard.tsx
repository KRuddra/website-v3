import type { DiscordProfileStatic } from "@/types/discord";
import styles from "./discord.module.css";

export function MemberSinceCard({ profile }: { profile: DiscordProfileStatic }) {
  return (
    <section className={styles.card}>
      <h2 className={styles.label}>Member Since</h2>
      <p className={styles.value}>
        <time dateTime={profile.memberSinceIso}>{profile.memberSince}</time>
      </p>
    </section>
  );
}
