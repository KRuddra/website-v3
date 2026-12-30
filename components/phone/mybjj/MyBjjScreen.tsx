import type { RefObject } from "react";
import { BJJ_ACADEMIES } from "@/lib/bjjAcademies";
import { BJJ_PROFILE } from "@/lib/bjjProfile";
import { AcademyCard } from "./AcademyCard";
import { ProfileCard } from "./ProfileCard";
import styles from "./mybjj.module.css";

interface MyBjjScreenProps {
  /** Attach to the h1: the top bar shows the title once it scrolls away. */
  nameRef: RefObject<HTMLHeadingElement | null>;
}

/** The scrolling content: the large title, the profile card and the academy cards. */
export function MyBjjScreen({ nameRef }: MyBjjScreenProps) {
  return (
    <>
      <h1 ref={nameRef} className={styles.title}>
        Profile
      </h1>
      <div className={styles.profileWrap}>
        <ProfileCard profile={BJJ_PROFILE} />
      </div>
      <h2 className={styles.sectionTitle}>My academies</h2>
      <ul className={styles.list}>
        {BJJ_ACADEMIES.map((academy) => (
          <li key={academy.id}>
            <AcademyCard academy={academy} />
          </li>
        ))}
      </ul>
      <div className={styles.endSpacer} aria-hidden="true" />
    </>
  );
}
