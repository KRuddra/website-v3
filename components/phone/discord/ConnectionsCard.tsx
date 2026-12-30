import type { DiscordConnection } from "@/types/discord";
import { ServiceIcon } from "./DiscordIcons";
import styles from "./discord.module.css";

const SERVICE_NAMES = { spotify: "Spotify", steam: "Steam", youtube: "YouTube" } as const;

function ConnectionRow({ connection }: { connection: DiscordConnection }) {
  return (
    <li className={styles.connection}>
      <span className={styles.tile} aria-hidden="true">
        <ServiceIcon service={connection.service} />
      </span>
      <span className={styles.connectionName}>
        <span className={styles.srOnly}>{SERVICE_NAMES[connection.service]}: </span>
        {connection.name}
      </span>
    </li>
  );
}

/** Display names, not links, until a connection has a verified URL. */
export function ConnectionsCard({ connections }: { connections: DiscordConnection[] }) {
  if (connections.length === 0) return null;
  return (
    <section className={styles.card}>
      <h2 className={styles.label}>Connections</h2>
      <ul className={styles.connections}>
        {connections.map((connection) => (
          <ConnectionRow key={connection.service} connection={connection} />
        ))}
      </ul>
    </section>
  );
}
