import { RESUME_PDF } from "./resume";

export interface SidebarLink {
  label: string;
  href: string;
}

/** The page with the project tiles. /projects is still the older site's page, so it is here for now. */
export const PROJECT_TILES_HREF = "/projects1";

/** Where "Work" goes: the job tiles, at /work (app/work/page.tsx). */
export const WORK_HREF = "/work";

/** Where "About" goes: the home page, the phone with the intro beside it (app/phone/page.tsx). */
export const ABOUT_HREF = "/phone";

/** Where "Resume" goes: straight to the PDF itself, in the browser's own viewer. */
export const RESUME_HREF = RESUME_PDF;

/** Where "Contact" goes: an email to the address the site already lists (lib/data.ts). */
export const CONTACT_HREF = "mailto:ruddra.kantaria@uwaterloo.ca";

/** The sidebar links, in order: About, Work, Projects, Resume, Contact. */
export function buildSidebarLinks(): SidebarLink[] {
  return [
    { label: "About", href: ABOUT_HREF },
    { label: "Work", href: WORK_HREF },
    { label: "Projects", href: PROJECT_TILES_HREF },
    { label: "Resume", href: RESUME_HREF },
    { label: "Contact", href: CONTACT_HREF },
  ];
}

/** True for a link that leaves the site and opens in a new tab (mailto: stays in the mail client). */
export function isExternalHref(href: string): boolean {
  return /^https?:\/\//.test(href);
}

/**
 * True for a link to a file on the site, such as /resume.pdf: a plain link, since client-side
 * navigation (next/link) is only for pages and can't open a file.
 */
export function isFileHref(href: string): boolean {
  return /^\/[^?#]*\.[a-z0-9]+(?:[?#].*)?$/i.test(href);
}

/** The "Now" block under the links: what the owner is up to at the moment. */
export interface NowStatus {
  role: string;
  company: string;
  companyHref: string;
  place: string;
  dates: string;
}

/** Update when the term changes. */
export const NOW: NowStatus = {
  role: "Software Engineering Intern",
  company: "Essos",
  companyHref: "https://www.essos.com/",
  place: "New York",
  dates: "Jan – Apr 2027",
};
