import { beltLabel, beltStripes } from "@/lib/bjjProfile";
import type { BjjProfile } from "@/types/bjj";
import styles from "./mybjj.module.css";

const FIGURE_SRC = "/phone/mybjj/figure.png";

interface ProfileCardProps {
  profile: BjjProfile;
}

/** Cream card: figure tile, "Name, age", and the belt flush to the bottom edge. Visuals are decorative. */
export function ProfileCard({ profile }: ProfileCardProps) {
  const { name, age, belt } = profile;
  return (
    <div className={styles.profileCard}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={FIGURE_SRC} alt="" width={110} height={110} draggable={false} className={styles.figure} />
      <p className={styles.profileName}>
        {name}, {age}
      </p>
      <div className={styles.belt}>
        <span className={styles.srOnly}>{beltLabel(belt)}</span>
        <div className={styles.beltBand} aria-hidden="true">
          <span className={styles.beltEnd} />
          <span className={styles.beltBar}>
            {beltStripes(belt.stripes).map((stripe) => (
              <span key={stripe.left} className={styles.stripe} style={{ left: `${stripe.left}%`, width: `${stripe.width}%` }} />
            ))}
          </span>
          <span className={styles.beltEnd} />
        </div>
      </div>
    </div>
  );
}
