import type { LinkedinRole } from "@/types/phone";
import styles from "./linkedin.module.css";

/** Roles of a grouped experience, joined by a timeline of dots and a line. */
export function RoleList({ roles }: { roles: LinkedinRole[] }) {
  return (
    <ul className={styles.roles}>
      {roles.map((role) => (
        <li key={`${role.title}-${role.dates}`} className={styles.role}>
          <h4 className={styles.title}>{role.title}</h4>
          <p className={styles.line}>{role.type}</p>
          <p className={styles.meta}>{role.dates}</p>
        </li>
      ))}
    </ul>
  );
}
