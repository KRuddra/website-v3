import type { Metadata } from "next";
import { PhoneSidebar } from "@/components/phone/PhoneSidebar";
import { ResumeViewer } from "@/components/phone/ResumeViewer";
import chrome from "@/components/phone/phoneChrome.module.css";
import styles from "@/components/phone/phone.module.css";
import { PHONE_NAME } from "@/lib/phoneData";
import { PAGE_BG } from "@/lib/phoneLayout";
import { buildSidebarLinks } from "@/lib/phoneSidebar";

export const metadata: Metadata = {
  title: "Resume",
  description: "Ruddra Kantaria's resume: experience, projects and skills, to read here or download as a PDF.",
};

/** The resume in the page, beside the same sidebar as /work and /projects1. */
export default function ResumePage() {
  return (
    // Same full-viewport layer as /phone, over the root layout's nav, footer and container.
    <div className={chrome.layer} style={{ background: PAGE_BG }}>
      <div className={chrome.page}>
        <PhoneSidebar name={PHONE_NAME} links={buildSidebarLinks()} />
        {/* `.stage` gives this route the white cursor dot, as on /phone (phone.module.css). */}
        <main className={`${chrome.main} ${styles.stage}`}>
          <ResumeViewer />
        </main>
      </div>
    </div>
  );
}
