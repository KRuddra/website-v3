import { describe, expect, it } from "vitest";
import { announcementFor, joinAnnouncement } from "@/lib/discordAnnounce";
import { UNKNOWN_PRESENCE } from "@/lib/discordState";
import type { DiscordPresence } from "@/types/discord";

const NAME = "Chrome_";
const base: DiscordPresence = {
  status: "online",
  platforms: { desktop: true, mobile: false, web: false },
  badges: [],
  fetchedAt: 1,
};
const song = (title: string, artist = "Artist"): DiscordPresence["activity"] => ({
  kind: "spotify",
  song: title,
  artist,
  startMs: 1,
  endMs: 2,
});
const game = (name: string): DiscordPresence["activity"] => ({ kind: "game", name });
const with_ = (over: Partial<DiscordPresence>): DiscordPresence => ({ ...base, ...over });

describe("announcementFor", () => {
  it("says nothing for the first response (unknown to anything)", () => {
    expect(announcementFor(UNKNOWN_PRESENCE, base, NAME)).toBeUndefined();
    expect(announcementFor(UNKNOWN_PRESENCE, with_({ activity: game("G") }), NAME)).toBeUndefined();
  });

  it("says nothing when presence goes back to unknown (unreachable)", () => {
    expect(announcementFor(base, UNKNOWN_PRESENCE, NAME)).toBeUndefined();
  });

  it("announces a status change with the name and label", () => {
    expect(announcementFor(base, with_({ status: "idle" }), NAME)).toEqual({
      status: "Chrome_ is now Idle",
      isSong: false,
    });
    expect(announcementFor(base, with_({ status: "dnd" }), NAME)?.status).toBe("Chrome_ is now Do Not Disturb");
  });

  it("announces a game starting", () => {
    expect(announcementFor(base, with_({ activity: game("Hollow Knight") }), NAME)).toEqual({
      activity: "Now playing Hollow Knight",
      isSong: false,
    });
  });

  it("announces a song starting and flags it as a song", () => {
    expect(announcementFor(base, with_({ activity: song("Hey", "Me") }), NAME)).toEqual({
      activity: "Now listening to Hey by Me",
      isSong: true,
    });
  });

  it("announces a new song replacing another", () => {
    const next = announcementFor(with_({ activity: song("A") }), with_({ activity: song("B") }), NAME);
    expect(next?.activity).toBe("Now listening to B by Artist");
  });

  it("announces a status change and a new activity together", () => {
    const next = announcementFor(base, with_({ status: "idle", activity: game("G") }), NAME);
    expect(next).toEqual({ status: "Chrome_ is now Idle", activity: "Now playing G", isSong: false });
  });

  it("ignores a tick: the same presence refetched with a later time", () => {
    expect(announcementFor(base, with_({ fetchedAt: 99_999 }), NAME)).toBeUndefined();
  });

  it("ignores the same activity with a different progress or start", () => {
    const a = with_({ activity: song("A") });
    const b = with_({ activity: { kind: "spotify", song: "A", artist: "Artist", startMs: 50, endMs: 900 } });
    expect(announcementFor(a, b, NAME)).toBeUndefined();
  });

  it("ignores custom status text changes", () => {
    const a = with_({ customStatus: { text: "before" } });
    const b = with_({ customStatus: { text: "after", emojiName: "x" } });
    expect(announcementFor(a, b, NAME)).toBeUndefined();
    expect(announcementFor(base, b, NAME)).toBeUndefined();
  });

  it("ignores platform changes", () => {
    expect(announcementFor(base, with_({ platforms: { desktop: false, mobile: true, web: false } }), NAME)).toBeUndefined();
  });

  it("does not announce an activity ending", () => {
    expect(announcementFor(with_({ activity: game("G") }), base, NAME)).toBeUndefined();
  });

  it("announces only the status when an activity ends at the same time", () => {
    const next = announcementFor(with_({ activity: game("G") }), with_({ status: "offline" }), NAME);
    expect(next).toEqual({ status: "Chrome_ is now Offline", isSong: false });
  });
});

describe("joinAnnouncement", () => {
  it("joins the defined parts with a full stop", () => {
    expect(joinAnnouncement(["Chrome_ is now Idle", undefined, "Now playing G"])).toBe("Chrome_ is now Idle. Now playing G");
  });

  it("returns an empty string when there is nothing", () => {
    expect(joinAnnouncement([undefined, undefined])).toBe("");
    expect(joinAnnouncement([])).toBe("");
  });
});
