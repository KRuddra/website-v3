import Image from "next/image";
import Link from "next/link";
import { emailFromHref } from "@/lib/copyEmail";
import { NOW, isExternalHref, isFileHref } from "@/lib/phoneSidebar";
import type { NowStatus, SidebarLink } from "@/lib/phoneSidebar";
import { ContactLink } from "./ContactLink";
import { SidebarClock } from "./SidebarClock";
import styles from "./phoneChrome.module.css";

interface PhoneSidebarProps {
  name: string;
  links: SidebarLink[];
}

function NavLink({ link }: { link: SidebarLink }) {
  const email = emailFromHref(link.href);
  if (email !== null) return <ContactLink label={link.label} href={link.href} email={email} />;
  if (isExternalHref(link.href)) {
    return (
      <a className={styles.link} href={link.href} target="_blank" rel="noopener noreferrer">
        {link.label}
      </a>
    );
  }
  if (link.href.startsWith("/") && !isFileHref(link.href)) {
    return (
      <Link className={styles.link} href={link.href}>
        {link.label}
      </Link>
    );
  }
  return (
    <a className={styles.link} href={link.href}>
      {link.label}
    </a>
  );
}

/** What the owner is doing currently: a small "Current" label, the role and company, then where and when. */
function NowBlock({ now }: { now: NowStatus }) {
  return (
    <section aria-label="Current" className={styles.now}>
      <p className={styles.nowLabel}>Current</p>
      <p className={styles.nowRole}>
        {now.role} at{" "}
        <a className={styles.nowCompany} href={now.companyHref} target="_blank" rel="noopener noreferrer">
          {now.company}
        </a>
      </p>
      <p className={styles.nowMeta}>
        {now.place} · {now.dates}
      </p>
    </section>
  );
}

/** The left column: the page's only h1 (the name), the links, what's happening now, a photo, then the clock. */
export function PhoneSidebar({ name, links }: PhoneSidebarProps) {
  return (
    <nav aria-label="Primary" className={styles.sidebar}>
      <div className={styles.sidebarTop}>
        <h1 className={styles.name}>{name}</h1>
        <ul className={styles.links}>
          {links.map((link) => (
            <li key={link.label}>
              <NavLink link={link} />
            </li>
          ))}
        </ul>
        <NowBlock now={NOW} />
      </div>
      {/* An instant print taped to the page: white border, a deeper one at the bottom, tape on top. */}
      <div data-sidebar-picture="" className={styles.picture}>
        <span aria-hidden="true" className={styles.tape} />
        <div className={styles.picturePhoto}>
          {/* The photo fills its window, cropped to it (cover), not stretched. */}
          <Image
            className={styles.pictureImage}
            src="/image.png"
            alt="Three friends in silhouette in front of a bright window"
            width={314}
            height={438}
            sizes="180px"
          />
        </div>
      </div>
      <SidebarClock />
    </nav>
  );
}
