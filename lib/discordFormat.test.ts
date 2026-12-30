import { describe, expect, it } from "vitest";
import {
  formatClock,
  isMobileOnly,
  showsPlatforms,
  spotifyProgress,
  statusLabel,
  statusSrText,
} from "@/lib/discordFormat";
import { UNKNOWN_PRESENCE } from "@/lib/discordState";
import type { DiscordPlatforms, DiscordPresence } from "@/types/discord";

const NONE: DiscordPlatforms = { desktop: false, mobile: false, web: false };
const presence = (status: DiscordPresence["status"], platforms: Partial<DiscordPlatforms> = {}): DiscordPresence => ({
  ...UNKNOWN_PRESENCE,
  status,
  platforms: { ...NONE, ...platforms },
});

describe("formatClock", () => {
  it.each([
    [0, "0:00"],
    [999, "0:00"],
    [1_000, "0:01"],
    [59_000, "0:59"],
    [60_000, "1:00"],
    [3_599_000, "59:59"],
    [3_600_000, "1:00:00"],
    [3_661_000, "1:01:01"],
    [36_000_000, "10:00:00"],
  ])("formats %i ms as %s", (ms, text) => {
    expect(formatClock(ms)).toBe(text);
  });

  it("never goes negative, e.g. when the clock is behind the start time", () => {
    expect(formatClock(-5_000)).toBe("0:00");
  });
});

describe("spotifyProgress", () => {
  it("is the fraction played", () => {
    expect(spotifyProgress(1_500, 1_000, 2_000)).toBe(0.5);
  });

  it("clamps to 0 before the start and 1 after the end", () => {
    expect(spotifyProgress(0, 1_000, 2_000)).toBe(0);
    expect(spotifyProgress(9_000, 1_000, 2_000)).toBe(1);
  });

  it("counts a zero or negative length song as fully played, avoiding a divide by zero", () => {
    expect(spotifyProgress(5, 10, 10)).toBe(1);
    expect(spotifyProgress(5, 10, 0)).toBe(1);
  });
});

describe("status wording", () => {
  it("labels each known status", () => {
    expect(statusLabel("online")).toBe("Online");
    expect(statusLabel("idle")).toBe("Idle");
    expect(statusLabel("dnd")).toBe("Do Not Disturb");
    expect(statusLabel("offline")).toBe("Offline");
  });

  it("claims no wording for unknown", () => {
    expect(statusLabel("unknown")).toBeUndefined();
    expect(statusSrText(UNKNOWN_PRESENCE)).toBeUndefined();
  });

  it("shows platform glyphs only for an active status", () => {
    expect(["online", "idle", "dnd"].every((s) => showsPlatforms(s as DiscordPresence["status"]))).toBe(true);
    expect(showsPlatforms("offline")).toBe(false);
    expect(showsPlatforms("unknown")).toBe(false);
  });

  it("detects mobile-only", () => {
    expect(isMobileOnly({ ...NONE, mobile: true })).toBe(true);
    expect(isMobileOnly({ ...NONE, mobile: true, web: true })).toBe(false);
    expect(isMobileOnly(NONE)).toBe(false);
  });

  it("builds the screen reader text with platforms", () => {
    expect(statusSrText(presence("dnd", { desktop: true }))).toBe("Status: Do Not Disturb, on desktop");
    expect(statusSrText(presence("online", { desktop: true, mobile: true }))).toBe("Status: Online, on desktop and mobile");
    expect(statusSrText(presence("idle", { web: true, mobile: true }))).toBe("Status: Idle, on web and mobile");
  });

  it("omits platforms for offline, or when none are active", () => {
    expect(statusSrText(presence("offline", { desktop: true }))).toBe("Status: Offline");
    expect(statusSrText(presence("online"))).toBe("Status: Online");
  });
});
