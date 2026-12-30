import type { Metadata } from "next";
import { PhoneSidebar } from "@/components/phone/PhoneSidebar";
import { WorkTiles } from "@/components/phone/WorkTiles";
import chrome from "@/components/phone/phoneChrome.module.css";
import styles from "@/components/phone/phone.module.css";
import { experience } from "@/lib/data";
import { PHONE_NAME } from "@/lib/phoneData";
import { PAGE_BG } from "@/lib/phoneLayout";
import { buildSidebarLinks } from "@/lib/phoneSidebar";
import { buildWorkTiles } from "@/lib/phoneWorkTiles";

export const metadata: Metadata = {
  title: "Work",
  description: "Where I've worked: internships, and the start-ups I co-founded.",
};

/** The jobs as tiles, each with its company's logo: the sibling of /projects1, with the same sidebar. */
export default function WorkTilesPage() {
  return (
    // Same full-viewport layer as /phone, over the root layout's nav, footer and container.
    <div className={chrome.layer} style={{ background: PAGE_BG }}>
      <div className={chrome.page}>
        <PhoneSidebar name={PHONE_NAME} links={buildSidebarLinks()} />
        {/* `.stage` gives this route the white cursor dot, as on /phone (phone.module.css). */}
        <main className={`${chrome.main} ${styles.stage}`}>
          <WorkTiles tiles={buildWorkTiles(experience)} />
        </main>
      </div>
    </div>
  );
}
