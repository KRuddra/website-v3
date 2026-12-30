import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import sample from "@/lib/__fixtures__/lanyardDnd.json";
import { DISCORD_PROFILE as P } from "@/lib/discordProfile";
import { UNKNOWN_PRESENCE } from "@/lib/discordState";
import { parseLanyardData, toPresenceView } from "@/lib/lanyard";
import type { DiscordPresence, DiscordProfileStatic } from "@/types/discord";
import { AppTopBar } from "../appScreen/AppTopBar";
import { AboutCard } from "./AboutCard";
import { ActivityCard } from "./ActivityCard";
import { ConnectionsCard } from "./ConnectionsCard";
import { DiscordHeader } from "./DiscordHeader";
import { DiscordScreen } from "./DiscordScreen";
import { MemberSinceCard } from "./MemberSinceCard";

// next/font is a build-time transform, so the loader is not callable under Vitest.
vi.mock("./discordFont", () => ({ discordFallbackFont: { variable: "font-discord-fallback" } }));

const NOW = Date.now();

function present(overrides: Record<string, unknown> = {}, features = { customStatus: true, activity: true }): DiscordPresence {
  return toPresenceView(parseLanyardData({ ...structuredClone(sample.data), ...overrides }), NOW, features);
}

const SPOTIFY = {
  song: "Midnight City",
  artist: "M83; Someone Else",
  album_art_url: "https://i.scdn.co/image/ab67616d0000b273abc123",
  timestamps: { start: NOW - 60_000, end: NOW + 180_000 },
};
const GAME = { type: 0, name: "Hollow Knight", details: "Secret Project", state: "Private lobby", timestamps: { start: NOW - 3_725_000 } };

const spotifyPresence = () => present({ discord_status: "online", listening_to_spotify: true, spotify: SPOTIFY });
const gamePresence = () => present({ discord_status: "online", activities: [{ type: 4, state: "hi" }, GAME] });
const offlinePresence = () => present({ discord_status: "offline", activities: [], active_on_discord_desktop: false });

// The screen mounts its body only after an open transition starts (client effects),
// which a static render never reaches, so the body is rendered as the screen composes it.
function renderBody(presence: DiscordPresence, profile: DiscordProfileStatic = P): string {
  return renderToStaticMarkup(
    <>
      <AppTopBar
        title={profile.name}
        linkHref={profile.profileUrl}
        linkLabel={`Open ${profile.name} on Discord (opens in a new tab)`}
        ruled={false}
        titleVisible={false}
        backRef={createRef<HTMLButtonElement>()}
        onBack={() => undefined}
      />
      <DiscordHeader profile={profile} presence={presence} nameRef={createRef<HTMLHeadingElement>()} />
      <ActivityCard activity={presence.activity} ticking={false} />
      <AboutCard bio={profile.bio} />
      <MemberSinceCard profile={profile} />
      <ConnectionsCard connections={profile.connections} />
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

const FORBIDDEN = ["Message", "Add pronouns", "Server Tag", "Wishlist", "Board"];

describe("Discord screen body", () => {
  describe("static content", () => {
    const html = renderBody(spotifyPresence());
    const text = textOf(html);

    it("shows the name as the one h1 and the username", () => {
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html).toMatch(/<h1[^>]*>Chrome_<\/h1>/);
      expect(text).toContain("chrome.0");
    });

    it("renders the bio under About Me", () => {
      expect(text).toContain("About Me");
      expect(text).toContain("Never lie to you, life ain't perfect, we just live it");
    });

    it("renders Member Since Feb 13, 2020 with a machine-readable date", () => {
      expect(text).toContain("Member Since");
      expect(html).toMatch(/<time dateTime="2020-02-13">Feb 13, 2020<\/time>/);
    });

    it("renders the three connections as plain text rows, not links", () => {
      expect(text).toContain("Spotify: ruddrak_");
      expect(text).toContain("Steam: Chrome_");
      expect(text).toContain("YouTube: Chrome_");
      const connections = html.slice(html.indexOf("Connections"));
      expect(connections.match(/<li/g)).toHaveLength(3);
      expect(connections).not.toContain("<a ");
      expect(connections).not.toContain("href=");
    });

    it("shows the HypeSquad badge", () => {
      const header = renderToStaticMarkup(
        <DiscordHeader profile={P} presence={spotifyPresence()} nameRef={createRef<HTMLHeadingElement>()} />,
      );
      expect(header).toContain("svg");
      expect(spotifyPresence().badges).toEqual(["hypesquad-balance"]);
    });

    it.each([
      ["online + Spotify", spotifyPresence()],
      ["playing a game", gamePresence()],
      ["offline", offlinePresence()],
      ["unreachable", UNKNOWN_PRESENCE],
    ])("never shows the removed items (%s)", (_name, presence) => {
      const rendered = textOf(renderBody(presence));
      for (const forbidden of FORBIDDEN) expect(rendered).not.toContain(forbidden);
    });
  });

  describe("Open in Discord link", () => {
    const html = renderBody(UNKNOWN_PRESENCE);
    const anchors = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);

    it("has the header link and the top bar link, both to the profile", () => {
      const links = anchors.filter((a) => a.includes(`href="${P.profileUrl}"`));
      expect(links).toHaveLength(2);
    });

    it("opens each in a new tab, safely", () => {
      for (const a of anchors) {
        expect(a).toContain('target="_blank"');
        expect(a).toContain('rel="noopener noreferrer"');
      }
    });

    it("keeps the visible text in the header link's accessible name, with the new tab note", () => {
      const header = [...html.matchAll(/<a [^>]*>(?:(?!<\/a>)[\s\S])*Open in Discord(?:(?!<\/a>)[\s\S])*<\/a>/g)].map((m) => m[0]);
      expect(header).toHaveLength(1);
      expect(header[0]).not.toContain("aria-label");
      expect(header[0]).toMatch(/<span class="[^"]*">\s*\(opens in a new tab\)<\/span>/);
    });

    it("labels the icon-only top bar link with the destination and the new tab", () => {
      expect(html).toContain("Open in Discord");
      expect(html).toContain('aria-label="Open Chrome_ on Discord (opens in a new tab)"');
    });

    it("has no other links on the screen", () => {
      expect(anchors).toHaveLength(2);
    });
  });

  describe("online with Spotify", () => {
    const html = renderBody(spotifyPresence());
    const text = textOf(html);

    it("shows the listening card with the song, artists joined by commas, and art", () => {
      expect(text).toContain("Listening to Spotify");
      expect(text).toContain("Midnight City");
      expect(text).toContain("M83, Someone Else");
      expect(html).toContain(`src="${SPOTIFY.album_art_url}"`);
    });

    it("shows a progress readout, hidden from assistive technology, with the track length", () => {
      expect(html).toContain('aria-hidden="true"');
      expect(text).toContain("4:00");
      expect(html).toMatch(/scaleX\(0\.\d+\)/);
    });

    it("opens the activity card (not inert)", () => {
      expect(html).toContain('data-state="open"');
    });

    it("says the status in screen reader text, with the platform", () => {
      expect(text).toContain("Status: Online, on desktop");
      expect(html).toContain('data-status="online"');
    });
  });

  describe("playing a game", () => {
    const html = renderBody(gamePresence());
    const text = textOf(html);

    it("shows the game name and elapsed time only", () => {
      expect(text).toContain("Playing a game");
      expect(text).toContain("Hollow Knight");
      expect(text).toMatch(/1:02:\d\d elapsed/);
    });

    it("never shows the game's details or state", () => {
      expect(html).not.toContain("Secret Project");
      expect(html).not.toContain("Private lobby");
    });

    it("shows no elapsed clock when the game has no start time", () => {
      const noStart = textOf(renderBody(present({ activities: [{ type: 0, name: "Chess" }] })));
      expect(noStart).toContain("Chess");
      expect(noStart).not.toContain("elapsed");
    });
  });

  describe("offline", () => {
    const html = renderBody(offlinePresence());

    it("has a grey (offline) dot, no platform glyphs and no activity card content", () => {
      expect(html).toContain('data-status="offline"');
      expect(html).not.toContain("Listening to Spotify");
      expect(html).not.toContain("Playing a game");
      expect(html).toContain('data-state="closed"');
    });

    it("says Offline without a platform", () => {
      expect(textOf(html)).toContain("Status: Offline");
    });
  });

  describe("unreachable (unknown)", () => {
    const html = renderBody(UNKNOWN_PRESENCE);
    const text = textOf(html);

    it("shows the static profile with the unknown (grey) dot", () => {
      expect(html).toContain('data-status="unknown"');
      expect(text).toContain("Chrome_");
      expect(text).toContain(P.bio);
      expect(text).toContain("Feb 13, 2020");
    });

    it("claims no status and shows no error text", () => {
      expect(text).not.toContain("Status:");
      expect(text).not.toMatch(/error|unreachable|unavailable|failed|try again|offline|online/i);
    });

    it("keeps the bundled badge row so the layout does not pop", () => {
      const header = renderToStaticMarkup(
        <DiscordHeader profile={P} presence={UNKNOWN_PRESENCE} nameRef={createRef<HTMLHeadingElement>()} />,
      );
      expect(header).toContain("svg");
    });

    it("uses the bundled avatar", () => {
      expect(html).toContain(`src="${P.avatarSrc}"`);
      expect(html).toContain('alt="Profile picture of Chrome_"');
    });
  });

  describe("custom status", () => {
    const TEXT = "I would like to confirm 2 fanta lites and the assist token brev";

    it("shows the emoji and text beside the avatar when present", () => {
      const html = renderBody(present());
      expect(textOf(html)).toContain(TEXT);
      expect(html).toContain("\u{1F379}");
      expect(html).toContain('data-state="open"');
    });

    it("is absent when the switch is off, text and emoji both", () => {
      const html = renderBody(present({}, { customStatus: false, activity: true }));
      expect(html).not.toContain(TEXT);
      expect(html).not.toContain("\u{1F379}");
    });

    it("is absent when the user has none", () => {
      expect(renderBody(present({ activities: [] }))).not.toContain(TEXT);
    });

    it("renders a custom emoji as an image from Discord's CDN", () => {
      const html = renderBody(present({ activities: [{ type: 4, state: "party", emoji: { name: "pog", id: "555" } }] }));
      expect(html).toContain('src="https://cdn.discordapp.com/emojis/555.png?size=32"');
      expect(html).toContain('alt="pog"');
    });

    it("escapes markup in the text rather than rendering it", () => {
      const html = renderBody(present({ activities: [{ type: 4, state: "<img src=x onerror=alert(1)>" }] }));
      expect(html).not.toContain("<img src=x");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    });
  });

  describe("feature switch for activity", () => {
    it("renders no activity content when the switch is off", () => {
      const html = renderBody(present({ listening_to_spotify: true, spotify: SPOTIFY }, { customStatus: true, activity: false }));
      expect(html).not.toContain("Midnight City");
      expect(html).toContain('data-state="closed"');
    });
  });

  describe("avatar", () => {
    it("shows a phone-shaped status when only the mobile app is active", () => {
      const html = renderBody(present({ discord_status: "online", active_on_discord_desktop: false, active_on_discord_mobile: true }));
      expect(html).toContain('data-shape="phone"');
      expect(textOf(html)).toContain("Status: Online, on mobile");
    });

    it("shows a round status for desktop", () => {
      expect(renderBody(present())).toContain('data-shape="round"');
    });
  });
});

describe("DiscordScreen shell", () => {
  it("renders closed without throwing and without leaking profile content", () => {
    const html = renderToStaticMarkup(
      <DiscordScreen open={false} profile={P} presence={UNKNOWN_PRESENCE} originIndex={1} onBack={() => undefined} />,
    );
    for (const forbidden of FORBIDDEN) expect(textOf(html)).not.toContain(forbidden);
  });
});
