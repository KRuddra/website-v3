import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { socialLinks } from "@/lib/data";
import { LINKEDIN_PROFILE } from "@/lib/linkedinProfile";

const PUBLIC_DIR = path.join(process.cwd(), "public");

// Viewer-specific or sensitive content that the brief says must never be modelled.
const FORBIDDEN = [
  "Daksh",
  "Suhani",
  "mutual",
  "Endorse",
  "endorsement",
  "1st",
  "Credential",
  "KARAJU",
  "Highlights",
  "You both",
  "Isaac",
  "Mushfiqur",
  "Contributors",
];

function imagePaths(): string[] {
  const p = LINKEDIN_PROFILE;
  return [
    p.banner,
    p.avatar,
    ...p.experience.map((e) => e.logo),
    ...p.education.map((e) => e.logo),
    ...p.certifications.map((c) => c.logo),
    ...p.projects.map((x) => x.image),
    ...p.volunteering.map((v) => v.logo),
  ].filter((s): s is string => typeof s === "string");
}

describe("LINKEDIN_PROFILE content", () => {
  it("has the expected number of entries per section", () => {
    expect(LINKEDIN_PROFILE.experience).toHaveLength(8);
    expect(LINKEDIN_PROFILE.education).toHaveLength(3);
    expect(LINKEDIN_PROFILE.certifications).toHaveLength(4);
    expect(LINKEDIN_PROFILE.projects).toHaveLength(2);
    expect(LINKEDIN_PROFILE.volunteering).toHaveLength(2);
    expect(LINKEDIN_PROFILE.skills).toHaveLength(20);
  });

  it("claims more skills in total than it lists", () => {
    expect(LINKEDIN_PROFILE.skillsTotal).toBe(35);
    expect(LINKEDIN_PROFILE.skillsTotal).toBeGreaterThan(LINKEDIN_PROFILE.skills.length);
  });

  it("has the exact header strings", () => {
    expect(LINKEDIN_PROFILE.name).toBe("Ruddra Kantaria");
    expect(LINKEDIN_PROFILE.headline).toBe("CS @ UWaterloo | Prev @ Amazon");
    expect(LINKEDIN_PROFILE).not.toHaveProperty("followers");
    expect(LINKEDIN_PROFILE.connections).toBe("500+ connections");
  });

  it("links to the LinkedIn social link", () => {
    const link = socialLinks.find((l) => l.label === "LinkedIn");
    expect(link).toBeDefined();
    expect(LINKEDIN_PROFILE.profileUrl).toBe(link?.href);
  });

  it("groups BlueDot's two roles under one entry with a total duration", () => {
    const grouped = LINKEDIN_PROFILE.experience.filter((e) => e.roles);
    expect(grouped.map((e) => e.id)).toEqual(["bluedot"]);
    const [blueDot] = grouped;
    expect(blueDot?.title).toBe("BlueDot");
    expect(blueDot?.duration).toBe("7 mos");
    expect(blueDot?.roles?.map((r) => r.title)).toEqual(["Data Engineer", "Software Engineer"]);
  });

  it("marks only the first experience as current", () => {
    expect(LINKEDIN_PROFILE.experience.filter((e) => e.current).map((e) => e.id)).toEqual(["essos"]);
  });

  it("has unique ids within each section", () => {
    const p = LINKEDIN_PROFILE;
    for (const list of [p.experience, p.education, p.certifications, p.projects, p.volunteering]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const names = p.skills.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps project image dimensions positive", () => {
    for (const project of LINKEDIN_PROFILE.projects) {
      expect(project.imageWidth).toBeGreaterThan(0);
      expect(project.imageHeight).toBeGreaterThan(0);
    }
  });
});

describe("LINKEDIN_PROFILE privacy", () => {
  const serialised = JSON.stringify(LINKEDIN_PROFILE);

  it.each(FORBIDDEN)("does not contain %s", (word) => {
    expect(serialised).not.toContain(word);
  });
});

describe("LINKEDIN_PROFILE images", () => {
  it("references at least a banner, an avatar and the entry logos", () => {
    expect(imagePaths().length).toBeGreaterThan(10);
  });

  it.each(imagePaths())("%s exists under public/", (src) => {
    expect(src.startsWith("/")).toBe(true);
    expect(existsSync(path.join(PUBLIC_DIR, src))).toBe(true);
  });
});
