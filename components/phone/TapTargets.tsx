import { buildTapTargets } from "@/lib/phoneLayout";
import { rectStyle } from "./rectStyle";
import styles from "./phone.module.css";

const TARGETS = buildTapTargets();

interface TapTargetsProps {
  /** Targets drawn by another component (an interactive tile that is its own hover region). */
  skipIds?: readonly string[];
}

/** Invisible hover regions laid over the Home Screen; see `.tap` in the styles and TapDim. */
export function TapTargets({ skipIds = [] }: TapTargetsProps) {
  return (
    <>
      {TARGETS.filter((target) => !skipIds.includes(target.id)).map((target) => (
        <span
          key={target.id}
          aria-hidden="true"
          data-cursor-hover
          data-tap-id={target.id}
          className={styles.tap}
          style={rectStyle(target.rect)}
        />
      ))}
    </>
  );
}
