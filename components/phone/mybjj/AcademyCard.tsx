import type { BjjAcademy } from "@/types/bjj";
import styles from "./mybjj.module.css";

interface AcademyCardProps {
  academy: BjjAcademy;
}

/**
 * The whole card is the link. Its accessible name is built from its text, so the visible words
 * stay part of it: "Name, City[, upcoming] (opens in a new tab)". The pill is hidden from
 * assistive technology so "upcoming" is read once.
 */
export function AcademyCard({ academy }: AcademyCardProps) {
  const { name, city, url, icon, upcoming } = academy;
  return (
    <a className={styles.card} href={url} target="_blank" rel="noopener noreferrer">
      <span className={styles.tile}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" width={36} height={36} draggable={false} className={styles.icon} />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>{name}</span>
        <span className={styles.srOnly}>, </span>
        <span className={styles.city}>{city}</span>
        {upcoming ? <span className={styles.srOnly}>, upcoming</span> : null}
        <span className={styles.srOnly}> (opens in a new tab)</span>
      </span>
      {upcoming ? (
        <span className={styles.pill} aria-hidden="true">
          Upcoming
        </span>
      ) : null}
    </a>
  );
}
