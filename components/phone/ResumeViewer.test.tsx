import { existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ResumePage, { metadata } from "@/app/resume/page";
import { ResumeViewer } from "@/components/phone/ResumeViewer";
import { RESUME_DOWNLOAD_NAME, RESUME_PDF, resumeViewerSrc } from "@/lib/resume";

const html = renderToStaticMarkup(<ResumeViewer />);

describe("resume file", () => {
  it("is served from public/", () => {
    expect(existsSync(path.join(process.cwd(), "public", RESUME_PDF))).toBe(true);
  });

  it("opens fitted to the frame's width", () => {
    expect(resumeViewerSrc()).toBe("/resume.pdf#view=FitH");
    expect(resumeViewerSrc("/x.pdf")).toBe("/x.pdf#view=FitH");
  });
});

describe("ResumeViewer", () => {
  it("shows the PDF in a titled frame", () => {
    expect(html).toMatch(/<iframe [^>]*src="\/resume\.pdf#view=FitH"/);
    expect(html).toMatch(/<iframe [^>]*title="[^"]*resume[^"]*"/i);
  });

  it("downloads under the owner's name", () => {
    expect(html).toMatch(new RegExp(`<a [^>]*href="/resume\\.pdf"[^>]*download="${RESUME_DOWNLOAD_NAME}"[^>]*>Download PDF</a>`));
  });

  it("opens the PDF in a new tab safely, saying so to screen readers", () => {
    expect(html).toMatch(/<a [^>]*href="\/resume\.pdf"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    expect(html).toContain(" in a new tab");
  });

  it("is a section labelled by its heading", () => {
    expect(html).toMatch(/<section aria-labelledby="resume-title"/);
    expect(html).toContain('<h2 id="resume-title"');
  });
});

describe("/resume page", () => {
  const page = renderToStaticMarkup(<ResumePage />);

  it("has the sidebar, with Resume among its links, and the viewer", () => {
    expect(page).toContain('aria-label="Primary"');
    expect(page).toMatch(/<a [^>]*href="\/resume\.pdf"[^>]*>Resume<\/a>/);
    expect(page).toContain("<iframe");
  });

  it("is titled Resume", () => {
    expect(metadata.title).toBe("Resume");
  });
});
