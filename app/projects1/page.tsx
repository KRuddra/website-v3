import type { Metadata } from "next";
import { PhoneSidebar } from "@/components/phone/PhoneSidebar";
import { ProjectTiles } from "@/components/phone/ProjectTiles";
import chrome from "@/components/phone/phoneChrome.module.css";
import styles from "@/components/phone/phone.module.css";
import { projects } from "@/lib/data";
import { PHONE_NAME } from "@/lib/phoneData";
import { PAGE_BG } from "@/lib/phoneLayout";
import { buildProjectTiles } from "@/lib/phoneProjectTiles";
import { buildSidebarLinks } from "@/lib/phoneSidebar";

export const metadata: Metadata = {
  title: "Projects",
  description: "Things I've built: side projects, hackathon work, and tools I made for myself.",
};

/**
 * The project tiles that used to sit under the phone on /phone, on a page of their own with the
 * same sidebar. At /projects1 for now: /projects is still the older site's projects page.
 */
export default function ProjectTilesPage() {
  return (
    // Same full-viewport layer as /phone, over the root layout's nav, footer and container.
    <div className={chrome.layer} style={{ background: PAGE_BG }}>
      <div className={chrome.page}>
        <PhoneSidebar name={PHONE_NAME} links={buildSidebarLinks()} />
        {/* `.stage` gives this route the white cursor dot, as on /phone (phone.module.css). */}
        <main className={`${chrome.main} ${styles.stage}`}>
          <ProjectTiles tiles={buildProjectTiles(projects)} />
        </main>
      </div>
    </div>
  );
}
