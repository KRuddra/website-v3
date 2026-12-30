import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DISCORD_PROFILE, DISCORD_USER_ID } from "@/lib/discordProfile";
import { DISCORD_FEATURES, DISCORD_SCREEN } from "@/lib/phoneLayout";

describe("DISCORD_PROFILE", () => {
  it("has the display name, username and id", () => {
    expect(DISCORD_PROFILE.name).toBe("Chrome_");
    expect(DISCORD_PROFILE.username).toBe("chrome.0");
    expect(DISCORD_PROFILE.userId).toBe(DISCORD_USER_ID);
    expect(DISCORD_USER_ID).toMatch(/^\d+$/);
  });

  it("links to the profile on discord.com by id", () => {
    expect(DISCORD_PROFILE.profileUrl).toBe(`https://discord.com/users/${DISCORD_USER_ID}`);
  });

  it("has the bio, verbatim", () => {
    expect(DISCORD_PROFILE.bio).toBe("Never lie to you, life ain't perfect, we just live it");
  });

  it("has a member-since date whose ISO value and display text agree", () => {
    expect(DISCORD_PROFILE.memberSince).toBe("Feb 13, 2020");
    expect(DISCORD_PROFILE.memberSinceIso).toBe("2020-02-13");
    const shown = new Date(`${DISCORD_PROFILE.memberSinceIso}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    expect(shown).toBe(DISCORD_PROFILE.memberSince);
  });

  it("has the three connections as display names with no URLs", () => {
    expect(DISCORD_PROFILE.connections).toEqual([
      { service: "spotify", name: "ruddrak_" },
      { service: "steam", name: "Chrome_" },
      { service: "youtube", name: "Chrome_" },
    ]);
  });

  it("shows the HypeSquad Balance badge before presence loads", () => {
    expect(DISCORD_PROFILE.badges).toEqual(["hypesquad-balance"]);
  });

  it("bundles a same-origin avatar with a 32 hex char hash", () => {
    expect(DISCORD_PROFILE.avatarSrc).toMatch(/^\/phone\/discord\/[\w.-]+$/);
    expect(DISCORD_PROFILE.avatarHash).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("bundled avatar", () => {
  it("exists in /public so the first paint never 404s", () => {
    expect(existsSync(join(process.cwd(), "public", DISCORD_PROFILE.avatarSrc))).toBe(true);
  });
});

describe("Discord layout constants", () => {
  it("turns both live features on", () => {
    expect(DISCORD_FEATURES).toEqual({ customStatus: true, activity: true });
  });

  it("has a 34px status clearance plus 44px nav bar, as designed", () => {
    expect(DISCORD_SCREEN.statusClearance + DISCORD_SCREEN.navHeight).toBe(78);
  });
});
