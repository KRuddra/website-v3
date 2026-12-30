import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CertificationsSection } from "@/components/phone/linkedin/CertificationsSection";
import { EducationSection } from "@/components/phone/linkedin/EducationSection";
import { ExperienceSection } from "@/components/phone/linkedin/ExperienceSection";
import { LinkedInAbout } from "@/components/phone/linkedin/LinkedInAbout";
import { LinkedInHeader } from "@/components/phone/linkedin/LinkedInHeader";
import { LinkedInLogo } from "@/components/phone/linkedin/LinkedInLogo";
import { LinkedInScreen } from "@/components/phone/linkedin/LinkedInScreen";
import { LinkedInTopBar } from "@/components/phone/linkedin/LinkedInTopBar";
import { ProjectsSection } from "@/components/phone/linkedin/ProjectsSection";
import { SkillsSection } from "@/components/phone/linkedin/SkillsSection";
import { VolunteeringSection } from "@/components/phone/linkedin/VolunteeringSection";
import { LINKEDIN_PROFILE as P } from "@/lib/linkedinProfile";
import { LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import type { LinkedinExperience } from "@/types/phone";

// The screen only mounts its body after an open transition starts (client-side
// effects), which a static render never reaches. So the body is rendered as the
// screen composes it: the same sections, in the same order.
function renderBody(): string {
  return renderToStaticMarkup(
    <>
      <LinkedInTopBar
        name={P.name}
        profileUrl={P.profileUrl}
        ruled={false}
        titleVisible={false}
        backRef={createRef<HTMLButtonElement>()}
        onBack={() => undefined}
      />
      <LinkedInHeader profile={P} nameRef={createRef<HTMLHeadingElement>()} />
      <LinkedInAbout text={P.about} />
      <ExperienceSection items={P.experience} />
      <EducationSection items={P.education} />
      <CertificationsSection items={P.certifications} />
      <ProjectsSection items={P.projects} />
      <VolunteeringSection items={P.volunteering} />
      <SkillsSection skills={P.skills} total={P.skillsTotal} profileUrl={P.profileUrl} />
    </>,
  );
}

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");

const FORBIDDEN = [
  "Daksh", "Suhani", "mutual", "Endorse", "endorsement", "1st", "Credential",
  "KARAJU", "Highlights", "You both", "Isaac", "Mushfiqur", "Contributors",
];

const body = renderBody();

describe("LinkedInScreen body", () => {
  it("renders the name as the page heading with the headline", () => {
    expect(body).toMatch(/<h1[^>]*>Ruddra Kantaria<\/h1>/);
    expect(textOf(body)).toContain("CS @ UWaterloo | Prev @ Amazon");
    expect(textOf(body)).not.toContain("followers");
    expect(textOf(body)).toContain("500+ connections");
  });

  it("renders every section heading", () => {
    const headings = [...body.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => textOf(m[1] ?? "").trim());
    for (const title of ["About", "Experience", "Education", "Skills"]) {
      expect(headings.some((h) => h.startsWith(title))).toBe(true);
    }
    expect(headings.some((h) => /licenses|certifications/i.test(h))).toBe(true);
    expect(headings.some((h) => h.startsWith("Projects"))).toBe(true);
    expect(headings.some((h) => /Volunteering/i.test(h))).toBe(true);
  });

  it("shows the Present pill for the current role only", () => {
    expect(body.split(">Present<").length - 1).toBe(1);
  });

  it("does not render any viewer-specific or private text", () => {
    const text = textOf(body);
    for (const word of FORBIDDEN) expect(text).not.toContain(word);
  });
});

describe("Experience section collapsed state", () => {
  const html = renderToStaticMarkup(<ExperienceSection items={P.experience} />);

  it("shows only the first five experiences", () => {
    const shown = P.experience.slice(0, LINKEDIN_SCREEN.collapsed.experience);
    expect(shown).toHaveLength(5);
    for (const e of shown) expect(html).toContain(`>${e.title}<`);
    for (const e of P.experience.slice(5)) expect(html).not.toContain(`>${e.title}<`);
    expect(html.split("<li ").length - 1).toBeGreaterThanOrEqual(5);
  });

  it("offers a collapsed Show all control that names the total", () => {
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>/);
    expect(html).toContain('aria-label="Show all 8 experiences"');
    expect(textOf(html)).toContain("Show all");
    expect(textOf(html)).not.toContain("Show less");
  });

  it("renders BlueDot's grouped roles under the first five", () => {
    expect(html).toContain(">Data Engineer<");
    expect(html).toContain(">Software Engineer<");
  });

  it("renders no Show all control when everything fits", () => {
    const few = renderToStaticMarkup(<ExperienceSection items={P.experience.slice(0, 3)} />);
    expect(few).not.toContain("<button");
  });
});

describe("Skills section", () => {
  it("shows three skills collapsed and the total in the heading", () => {
    const html = renderToStaticMarkup(<SkillsSection skills={P.skills} total={P.skillsTotal} profileUrl={P.profileUrl} />);
    expect(html.split(">MCP<").length - 1).toBe(1);
    expect(html).toContain(">Veo3<");
    expect(html).not.toContain(">Engineering<");
    expect(textOf(html)).toContain("35");
    expect(html).toContain('aria-label="Show 17 more skills"');
    // The out-link only appears once expanded.
    expect(html).not.toContain("See all 35 skills on LinkedIn");
  });
});

describe("external links", () => {
  const anchors = [...body.matchAll(/<a\s[^>]*>/g)].map((m) => m[0]);

  it("has at least the top bar and header links", () => {
    expect(anchors.length).toBeGreaterThanOrEqual(2);
  });

  it("opens each in a new tab with noopener and noreferrer", () => {
    for (const tag of anchors) {
      expect(tag).toContain('target="_blank"');
      expect(tag).toMatch(/rel="[^"]*\bnoopener\b[^"]*"/);
      expect(tag).toMatch(/rel="[^"]*\bnoreferrer\b[^"]*"/);
      expect(tag).toContain(`href="${P.profileUrl}"`);
    }
  });

  it("names them with their visible text and says they open a new tab", () => {
    const named = [...body.matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
    const header = named.find((a) => textOf(a).includes("Open in LinkedIn"));
    expect(header).toBeDefined();
    expect(header).not.toContain("aria-label");
    expect(textOf(header ?? "")).toContain("Open in LinkedIn (opens in a new tab)");
  });

  it("labels the icon-only top bar link with the profile name", () => {
    expect(body).toContain('aria-label="Open Ruddra Kantaria on LinkedIn (opens in a new tab)"');
  });
});

describe("top bar", () => {
  it("has a labelled Back button and a decorative title", () => {
    expect(body).toContain('aria-label="Back to Social folder"');
    expect(body).toMatch(/<span[^>]*aria-hidden="true"[^>]*>Ruddra Kantaria<\/span>/);
  });
});

describe("LinkedInLogo", () => {
  it("renders the image decoratively when a logo is given", () => {
    const html = renderToStaticMarkup(<LinkedInLogo src="/phone/linkedin/amazon.png" glyph="building" />);
    expect(html).toContain('src="/phone/linkedin/amazon.png"');
    expect(html).toContain('alt=""');
  });

  it("renders a hidden default glyph, not an image, when there is no logo", () => {
    for (const glyph of ["building", "school"] as const) {
      const html = renderToStaticMarkup(<LinkedInLogo glyph={glyph} />);
      expect(html).not.toContain("<img");
      expect(html).toContain("<svg");
      expect(html).toContain('aria-hidden="true"');
    }
  });

  it("draws different glyphs for building and school", () => {
    const a = renderToStaticMarkup(<LinkedInLogo glyph="building" />);
    const b = renderToStaticMarkup(<LinkedInLogo glyph="school" />);
    expect(a).not.toBe(b);
  });
});

describe("entries without a logo", () => {
  it("falls back to the default glyph for the University of Toronto and lifeguard roles", () => {
    const noLogo: LinkedinExperience[] = P.experience.filter((e) => !e.logo);
    expect(noLogo.map((e) => e.id)).toEqual(["uoft-research", "lifeguard"]);
    const html = renderToStaticMarkup(<ExperienceSection items={P.experience.slice(0, 5).concat(noLogo)} />);
    // Collapsed view shows five entries; render the no-logo ones on their own for a direct check.
    const only = renderToStaticMarkup(<ExperienceSection items={noLogo} />);
    expect(only).not.toContain("<img");
    expect(only.split("<svg").length - 1).toBeGreaterThanOrEqual(noLogo.length);
    expect(html).toContain("<img");
  });

  it("uses the school glyph for Northview Heights in Education", () => {
    const html = renderToStaticMarkup(<EducationSection items={P.education.filter((e) => !e.logo)} />);
    expect(html).toContain("Northview Heights Secondary School");
    expect(html).not.toContain("<img");
    expect(html).toContain("<svg");
  });
});

describe("LinkedInScreen when closed", () => {
  it("renders nothing until opened, so no dialog exists in a closed folder", () => {
    const html = renderToStaticMarkup(
      <LinkedInScreen open={false} profile={P} originIndex={0} onBack={() => undefined} />,
    );
    expect(html).toBe("");
  });
});

describe("project '…more' buttons", () => {
  it("name the project so each button is distinguishable", () => {
    const html = renderToStaticMarkup(<ProjectsSection items={P.projects} />);
    for (const project of P.projects) {
      expect(textOf(html)).toContain(`…more about ${project.title}`);
    }
  });
});
