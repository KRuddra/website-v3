import { describe, expect, it } from "vitest";
import sample from "@/lib/__fixtures__/lanyardDnd.json";
import {
  LanyardError,
  MAX_TEXT_LENGTH,
  avatarUrl,
  badgesFromFlags,
  customEmojiUrl,
  isAllowedImageUrl,
  joinArtists,
  parseLanyardData,
  parseLanyardResponse,
  toPresenceView,
} from "@/lib/lanyard";

const NOW = 1_800_000_000_000;
const ALL_ON = { customStatus: true, activity: true };

/** A fresh copy of the sample's `data`, with overrides applied on top. */
function data(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...structuredClone(sample.data), ...overrides };
}

const SPOTIFY = {
  song: "Song",
  artist: "Artist One; Artist Two",
  album_art_url: "https://i.scdn.co/image/ab67616d0000b273abc123",
  timestamps: { start: 1_000, end: 241_000 },
};

const GAME = {
  type: 0,
  name: "Hollow Knight",
  details: "Editing secret-project.ts",
  state: "In a private lobby",
  timestamps: { start: 1_799_999_000_000 },
};

describe("parseLanyardData", () => {
  it("parses the recorded sample", () => {
    const parsed = parseLanyardResponse(sample);
    expect(parsed.status).toBe("dnd");
    expect(parsed.platforms).toEqual({ desktop: true, mobile: false, web: false });
    expect(parsed.userId).toBe("677534545045618708");
    expect(parsed.avatarHash).toBe("b352a0c9307bd9cfa4fd7ecae2aef736");
    expect(parsed.publicFlags).toBe(256);
    expect(parsed.listeningToSpotify).toBe(false);
    expect(parsed.spotify).toBeUndefined();
    expect(parsed.warnings).toEqual([]);
    expect(parsed.activities).toEqual([
      {
        type: 4,
        state: "I would like to confirm 2 fanta lites and the assist token brev",
        emoji: { name: "\u{1F379}" },
      },
    ]);
  });

  it.each([
    ["not an object", null],
    ["an array", []],
    ["a string", "online"],
  ])("throws LanyardError when the payload is %s", (_name, value) => {
    expect(() => parseLanyardData(value)).toThrow(LanyardError);
  });

  it.each([
    ["discord_status", { discord_status: "invisible" }],
    ["discord_status missing", { discord_status: undefined }],
    ["a platform flag", { active_on_discord_web: "yes" }],
    ["a missing platform flag", { active_on_discord_mobile: undefined }],
    ["activities", { activities: "none" }],
    ["activities missing", { activities: undefined }],
    ["discord_user", { discord_user: null }],
    ["discord_user.id", { discord_user: { id: "abc", avatar: null, public_flags: 0 } }],
    ["discord_user.id missing", { discord_user: { avatar: null } }],
  ])("throws LanyardError for an invalid %s", (_name, overrides) => {
    expect(() => parseLanyardData(data(overrides))).toThrow(LanyardError);
  });

  it("throws for a REST body that is not a success", () => {
    expect(() => parseLanyardResponse({ success: false, error: { code: "user_not_monitored" } })).toThrow(LanyardError);
    expect(() => parseLanyardResponse("nope")).toThrow(LanyardError);
    expect(() => parseLanyardResponse({ success: true })).toThrow(LanyardError);
  });

  it("accepts every documented status", () => {
    for (const status of ["online", "idle", "dnd", "offline"]) {
      expect(parseLanyardData(data({ discord_status: status })).status).toBe(status);
    }
  });

  it("drops an unusable avatar hash and bad public_flags instead of failing", () => {
    const parsed = parseLanyardData(
      data({ discord_user: { id: "1", avatar: "../../evil", public_flags: -5 } }),
    );
    expect(parsed.avatarHash).toBeUndefined();
    expect(parsed.publicFlags).toBe(0);
  });

  it("keeps an animated avatar hash", () => {
    const hash = `a_${"0123456789abcdef".repeat(2)}`;
    const parsed = parseLanyardData(data({ discord_user: { id: "1", avatar: hash, public_flags: 0 } }));
    expect(parsed.avatarHash).toBe(hash);
  });

  it("does not carry unvalidated fields through to the result", () => {
    const parsed = parseLanyardData(data({ kv: { secret: "x" } })) as unknown as Record<string, unknown>;
    expect(parsed).not.toHaveProperty("kv");
    expect(parsed).not.toHaveProperty("discord_user");
  });

  describe("optional parts", () => {
    it("drops a malformed activity with a warning and keeps the rest", () => {
      const parsed = parseLanyardData(
        data({ activities: ["junk", { type: "0", name: "x" }, { type: 0 }, { ...GAME }] }),
      );
      expect(parsed.activities).toHaveLength(1);
      expect(parsed.activities[0]).toMatchObject({ type: 0, name: "Hollow Knight" });
      expect(parsed.warnings).toHaveLength(3);
    });

    it("silently ignores activity types the screen does not use", () => {
      const parsed = parseLanyardData(data({ activities: [{ type: 2, name: "Spotify" }, { type: 3, name: "Stream" }] }));
      expect(parsed.activities).toEqual([]);
      expect(parsed.warnings).toEqual([]);
    });

    it("keeps only the name and start of a game, never details or state", () => {
      const [game] = parseLanyardData(data({ activities: [GAME] })).activities;
      expect(game).toEqual({ type: 0, name: "Hollow Knight", startedAt: 1_799_999_000_000 });
      expect(JSON.stringify(game)).not.toContain("secret-project");
      expect(JSON.stringify(game)).not.toContain("private lobby");
    });

    it("drops a game start time that is not a positive integer", () => {
      for (const start of [0, -1, 1.5, "1", null]) {
        const [game] = parseLanyardData(data({ activities: [{ type: 0, name: "G", timestamps: { start } }] })).activities;
        expect(game).toEqual({ type: 0, name: "G" });
      }
    });

    it("drops spotify that lacks a song, artist or sane times, with a warning", () => {
      const bad = [
        { ...SPOTIFY, song: undefined },
        { ...SPOTIFY, artist: "" },
        { ...SPOTIFY, timestamps: { start: 5, end: 5 } },
        { ...SPOTIFY, timestamps: { start: 10, end: 5 } },
        { ...SPOTIFY, timestamps: undefined },
        "not an object",
      ];
      for (const spotify of bad) {
        const parsed = parseLanyardData(data({ listening_to_spotify: true, spotify }));
        expect(parsed.spotify).toBeUndefined();
        expect(parsed.warnings.length).toBeGreaterThan(0);
        expect(parsed.status).toBe("dnd");
      }
    });

    it("treats null spotify as absent without a warning", () => {
      const parsed = parseLanyardData(data({ spotify: null }));
      expect(parsed.spotify).toBeUndefined();
      expect(parsed.warnings).toEqual([]);
    });

    it("keeps spotify art from i.scdn.co", () => {
      const parsed = parseLanyardData(data({ listening_to_spotify: true, spotify: SPOTIFY }));
      expect(parsed.spotify?.artUrl).toBe(SPOTIFY.album_art_url);
      expect(parsed.warnings).toEqual([]);
    });

    it.each([
      ["a non-allowlisted host", "https://evil.example.com/image/abc123"],
      ["a look-alike host", "https://i.scdn.co.evil.example/image/abc123"],
      ["http", "http://i.scdn.co/image/abc123"],
      ["embedded credentials", "https://user:pw@i.scdn.co/image/abc123"],
      ["a port", "https://i.scdn.co:8443/image/abc123"],
      ["a path outside /image/", "https://i.scdn.co/other/abc123"],
      ["a javascript: URL", "javascript:alert(1)"],
      ["whitespace", "https://i.scdn.co/image/abc 123"],
    ])("drops spotify art on %s with a warning but keeps the song", (_name, art) => {
      const parsed = parseLanyardData(
        data({ listening_to_spotify: true, spotify: { ...SPOTIFY, album_art_url: art } }),
      );
      expect(parsed.spotify).toMatchObject({ song: "Song" });
      expect(parsed.spotify?.artUrl).toBeUndefined();
      expect(parsed.warnings).toContain("spotify art URL is not allowed");
    });

    it("keeps game art on Discord's own hosts and drops other hosts", () => {
      const art = (large_image: string) =>
        parseLanyardData(
          data({ activities: [{ type: 0, name: "G", application_id: "123456", assets: { large_image } }] }),
        ).activities[0]?.artUrl;
      expect(art("mp:external/abc/https/example.com/x.png")).toBe(
        "https://media.discordapp.net/external/abc/https/example.com/x.png",
      );
      expect(art("98765")).toBe("https://cdn.discordapp.com/app-assets/123456/98765.png");
      expect(art("https://cdn.discordapp.com/app-assets/1/2.png")).toBe("https://cdn.discordapp.com/app-assets/1/2.png");
      expect(art("https://evil.example.com/x.png")).toBeUndefined();
      expect(art("spotify:abc")).toBeUndefined();
    });

    it("drops a custom emoji id that is not a snowflake", () => {
      const parsed = parseLanyardData(
        data({ activities: [{ type: 4, state: "hi", emoji: { name: "x", id: "../1" } }] }),
      );
      expect(parsed.activities[0]?.emoji).toEqual({ name: "x" });
    });

    it("cleans control characters out of text", () => {
      const parsed = parseLanyardData(data({ activities: [{ type: 4, state: "  hi\u0000‮  there\n" }] }));
      expect(parsed.activities[0]?.state).toBe("hi there");
    });
  });

  describe("length caps", () => {
    const exactly = "a".repeat(MAX_TEXT_LENGTH);
    const tooLong = "a".repeat(MAX_TEXT_LENGTH + 1);

    it("accepts text at the cap and drops text over it (never truncates)", () => {
      expect(parseLanyardData(data({ activities: [{ type: 4, state: exactly }] })).activities[0]?.state).toBe(exactly);
      expect(parseLanyardData(data({ activities: [{ type: 4, state: tooLong }] })).activities[0]?.state).toBeUndefined();
    });

    it("counts emoji as one character each, as a reader does", () => {
      const emoji = "\u{1F600}".repeat(MAX_TEXT_LENGTH);
      expect(parseLanyardData(data({ activities: [{ type: 4, state: emoji }] })).activities[0]?.state).toBe(emoji);
    });

    it("drops a game whose name is over the cap, with a warning", () => {
      const parsed = parseLanyardData(data({ activities: [{ type: 0, name: tooLong }] }));
      expect(parsed.activities).toEqual([]);
      expect(parsed.warnings).toHaveLength(1);
    });

    it("drops spotify whose song or artist is over the cap", () => {
      for (const field of ["song", "artist"]) {
        const parsed = parseLanyardData(data({ spotify: { ...SPOTIFY, [field]: tooLong } }));
        expect(parsed.spotify).toBeUndefined();
        expect(parsed.warnings.length).toBeGreaterThan(0);
      }
    });

    it("looks at no more than 25 activities", () => {
      const many = Array.from({ length: 40 }, (_, i) => ({ type: 0, name: `Game ${i}` }));
      expect(parseLanyardData(data({ activities: many })).activities).toHaveLength(25);
    });
  });
});

describe("isAllowedImageUrl", () => {
  it("rejects non-strings and garbage", () => {
    expect(isAllowedImageUrl(undefined, ["a.com"])).toBe(false);
    expect(isAllowedImageUrl(42, ["a.com"])).toBe(false);
    expect(isAllowedImageUrl("not a url", ["a.com"])).toBe(false);
    expect(isAllowedImageUrl("https://a.com/é", ["a.com"])).toBe(false);
  });

  it("accepts https on an allowed host", () => {
    expect(isAllowedImageUrl("https://a.com/x.png", ["a.com"])).toBe(true);
  });
});

describe("badgesFromFlags", () => {
  it("shows HypeSquad Balance for flag 256", () => {
    expect(badgesFromFlags(256)).toEqual(["hypesquad-balance"]);
  });

  it("shows it when 256 is one of several set bits", () => {
    expect(badgesFromFlags(256 | 64 | 1)).toEqual(["hypesquad-balance"]);
  });

  it.each([0, 1, 64, 128, 512, 4194304])("shows no badge for flags %i", (flags) => {
    expect(badgesFromFlags(flags)).toEqual([]);
  });
});

describe("avatarUrl", () => {
  const png = "b352a0c9307bd9cfa4fd7ecae2aef736";

  it("builds a png URL for a plain hash", () => {
    expect(avatarUrl("42", png)).toBe(`https://cdn.discordapp.com/avatars/42/${png}.png?size=256`);
  });

  it("stays a still png for an animated hash by default", () => {
    expect(avatarUrl("42", `a_${png}`)).toBe(`https://cdn.discordapp.com/avatars/42/a_${png}.png?size=256`);
  });

  it("honours the size", () => {
    expect(avatarUrl("42", png, 64)).toMatch(/size=64$/);
  });
});

describe("small helpers", () => {
  it("builds a custom emoji URL", () => {
    expect(customEmojiUrl("123")).toBe("https://cdn.discordapp.com/emojis/123.png?size=32");
  });

  it("joins Lanyard's '; ' separated artists with commas", () => {
    expect(joinArtists("A; B;C")).toBe("A, B, C");
    expect(joinArtists("Solo")).toBe("Solo");
    expect(joinArtists("A;; ;B")).toBe("A, B");
  });
});

describe("toPresenceView", () => {
  it("keeps the custom status of the sample and its status, platforms and badge", () => {
    const view = toPresenceView(parseLanyardResponse(sample), NOW);
    expect(view.status).toBe("dnd");
    expect(view.platforms).toEqual({ desktop: true, mobile: false, web: false });
    expect(view.badges).toEqual(["hypesquad-balance"]);
    expect(view.fetchedAt).toBe(NOW);
    expect(view.avatarHash).toBe("b352a0c9307bd9cfa4fd7ecae2aef736");
    expect(view.customStatus).toEqual({
      emojiName: "\u{1F379}",
      text: "I would like to confirm 2 fanta lites and the assist token brev",
    });
    expect(view.activity).toBeUndefined();
  });

  it("shows a game as its name and start only, never details or state", () => {
    const view = toPresenceView(parseLanyardData(data({ activities: [GAME] })), NOW);
    expect(view.activity).toEqual({ kind: "game", name: "Hollow Knight", startedAt: 1_799_999_000_000 });
    expect(JSON.stringify(view)).not.toContain("secret-project");
    expect(JSON.stringify(view)).not.toContain("private lobby");
  });

  it("shows Spotify with artists joined by commas", () => {
    const view = toPresenceView(parseLanyardData(data({ listening_to_spotify: true, spotify: SPOTIFY })), NOW);
    expect(view.activity).toEqual({
      kind: "spotify",
      song: "Song",
      artist: "Artist One, Artist Two",
      startMs: 1_000,
      endMs: 241_000,
      artUrl: SPOTIFY.album_art_url,
    });
  });

  it("prefers Spotify over a game when both are present", () => {
    const view = toPresenceView(
      parseLanyardData(data({ listening_to_spotify: true, spotify: SPOTIFY, activities: [GAME] })),
      NOW,
    );
    expect(view.activity?.kind).toBe("spotify");
  });

  it("ignores spotify data when listening_to_spotify is false", () => {
    const view = toPresenceView(parseLanyardData(data({ listening_to_spotify: false, spotify: SPOTIFY })), NOW);
    expect(view.activity).toBeUndefined();
  });

  it("has no custom status for an empty custom activity", () => {
    const view = toPresenceView(parseLanyardData(data({ activities: [{ type: 4 }] })), NOW);
    expect(view.customStatus).toBeUndefined();
    expect(view).not.toHaveProperty("customStatus");
  });

  it("supports a custom emoji with an id and no text", () => {
    const view = toPresenceView(
      parseLanyardData(data({ activities: [{ type: 4, emoji: { name: "party", id: "555" } }] })),
      NOW,
    );
    expect(view.customStatus).toEqual({ emojiName: "party", emojiId: "555" });
  });

  describe("DISCORD_FEATURES switches", () => {
    const full = parseLanyardData(
      data({ activities: [{ type: 4, state: "hello" }, GAME], listening_to_spotify: true, spotify: SPOTIFY }),
    );

    it("holds both pieces when on", () => {
      const view = toPresenceView(full, NOW, ALL_ON);
      expect(view.customStatus?.text).toBe("hello");
      expect(view.activity).toBeDefined();
    });

    it("drops the custom status entirely when its switch is off", () => {
      const view = toPresenceView(full, NOW, { customStatus: false, activity: true });
      expect(view).not.toHaveProperty("customStatus");
      expect(JSON.stringify(view)).not.toContain("hello");
      expect(view.activity).toBeDefined();
    });

    it("drops the activity entirely when its switch is off", () => {
      const view = toPresenceView(full, NOW, { customStatus: true, activity: false });
      expect(view).not.toHaveProperty("activity");
      expect(JSON.stringify(view)).not.toContain("Hollow Knight");
      expect(JSON.stringify(view)).not.toContain("Song");
      expect(view.customStatus?.text).toBe("hello");
    });

    it("uses the shipped switches by default (both on)", () => {
      expect(toPresenceView(full, NOW)).toEqual(toPresenceView(full, NOW, ALL_ON));
    });
  });
});
