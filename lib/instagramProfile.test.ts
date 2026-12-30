import { describe, expect, it } from "vitest";
import { INSTAGRAM_PROFILE } from "@/lib/instagramProfile";
import { INSTAGRAM_SCREEN } from "@/lib/phoneLayout";
import { PHONE_SOCIAL_FOLDER } from "@/lib/phoneData";

describe("INSTAGRAM_PROFILE", () => {
  it("has the username, display name and bio, verbatim", () => {
    expect(INSTAGRAM_PROFILE.username).toBe("ruddrak_");
    expect(INSTAGRAM_PROFILE.name).toBe("Ruddra Kantaria");
    expect(INSTAGRAM_PROFILE.bio).toBe("uw cs");
  });

  it("has the hand-maintained counts as numbers", () => {
    expect(INSTAGRAM_PROFILE.posts).toBe(0);
    expect(INSTAGRAM_PROFILE.followers).toBe(1109);
    expect(INSTAGRAM_PROFILE.following).toBe(1038);
  });

  it("is a private profile", () => {
    expect(INSTAGRAM_PROFILE.isPrivate).toBe(true);
  });

  it("links to the profile on instagram.com, matching the username", () => {
    expect(INSTAGRAM_PROFILE.profileUrl).toBe("https://www.instagram.com/ruddrak_/");
    expect(INSTAGRAM_PROFILE.profileUrl).toContain(`/${INSTAGRAM_PROFILE.username}/`);
  });
});

describe("Instagram wiring", () => {
  it("shares the app-screen shell metrics", () => {
    expect(INSTAGRAM_SCREEN.zIndex).toBeGreaterThan(0);
    expect(INSTAGRAM_SCREEN.navHeight).toBeGreaterThan(0);
    expect(INSTAGRAM_SCREEN.motion.openMs).toBeGreaterThan(0);
  });

  it("is in the social folder as an in-phone screen using the profile URL as fallback href", () => {
    const item = PHONE_SOCIAL_FOLDER.apps.find((a) => a.id === "instagram");
    expect(item?.screen).toBe("instagram");
    expect(item?.href).toBe(INSTAGRAM_PROFILE.profileUrl);
  });
});
