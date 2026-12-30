import { DOCK, DOCK_ICON, dockIconPosition } from "@/lib/phoneLayout";
import type { PhoneApp } from "@/types/phone";
import { PhoneIcon } from "./PhoneIcon";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

interface DockProps {
  apps: PhoneApp[];
}

export function Dock({ apps }: DockProps) {
  return (
    <>
      <div
        aria-hidden="true"
        className={styles.glassStrong}
        style={{ ...rectStyle(DOCK), borderRadius: DOCK.radius }}
      >
        <span className={styles.glassStrongRim} />
      </div>
      {apps.map((a, i) => (
        <PhoneIcon
          key={a.id}
          src={a.icon}
          alt={a.name}
          style={{ ...rectStyle(dockIconPosition(i)), borderRadius: DOCK_ICON.radius }}
        />
      ))}
    </>
  );
}
