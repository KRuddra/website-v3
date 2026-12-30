import { describe, expect, it } from "vitest";
import { socialLinks } from "@/lib/data";
import { PHONE_SOCIAL_FOLDER, PhoneDataError, linkFor } from "@/lib/phoneData";

const appNamed = (name: string) => PHONE_SOCIAL_FOLDER.apps.find((a) => a.name === name);

describe("Social folder LinkedIn entry", () => {
  it("opens the in-phone screen and keeps the profile href as a fallback", () => {
    const linkedin = appNamed("LinkedIn");
    expect(linkedin?.screen).toBe("linkedin");
    expect(linkedin?.href).toBe(socialLinks.find((l) => l.label === "LinkedIn")?.href);
  });

  it("opens the in-phone screen for Discord", () => {
    expect(appNamed("Discord")?.screen).toBe("discord");
  });

  it("opens Instagram in-phone, keeping the profile URL as the fallback", () => {
    const app = appNamed("Instagram");
    expect(app).toBeDefined();
    expect(app?.screen).toBe("instagram");
    expect(app?.href).toBe("https://www.instagram.com/ruddrak_/");
  });

  it("lists LinkedIn, Discord and Instagram in that order", () => {
    expect(PHONE_SOCIAL_FOLDER.apps.map((a) => a.name)).toEqual(["LinkedIn", "Discord", "Instagram"]);
  });
});

describe("linkFor", () => {
  it("returns the href for a known label", () => {
    expect(linkFor("GitHub")).toBe(socialLinks.find((l) => l.label === "GitHub")?.href);
  });

  it("throws PhoneDataError naming the missing label", () => {
    expect(() => linkFor("Myspace")).toThrow(PhoneDataError);
    expect(() => linkFor("Myspace")).toThrow("Missing social link: Myspace");
  });

  it("is case-sensitive", () => {
    expect(() => linkFor("linkedin")).toThrow(PhoneDataError);
  });
});
