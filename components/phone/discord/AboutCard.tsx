import styles from "./discord.module.css";

export function AboutCard({ bio }: { bio: string }) {
  return (
    <section className={styles.card}>
      <h2 className={styles.label}>About Me</h2>
      <p className={styles.value}>{bio}</p>
    </section>
  );
}
