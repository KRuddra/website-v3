import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INSTAGRAM_PROFILE as P } from "@/lib/instagramProfile";
import type { InstagramProfile } from "@/types/instagram";
import { InstagramHeader } from "./InstagramHeader";
import { InstagramScreen } from "./InstagramScreen";
import { InstagramTabs } from "./InstagramTabs";
import { InstagramTopBar } from "./InstagramTopBar";
import { PrivateNotice } from "./PrivateNotice";

// The screen mounts its body only after an open transition starts (client effects),
// which a static render never reaches, so the body is rendered as the screen composes it.
function renderBody(profile: InstagramProfile = P): string {
  return renderToStaticMarkup(
    <>
      <InstagramTopBar username={profile.username} ruled={false} backRef={createRef<HTMLButtonElement>()} onBack={() => undefined} />
      <InstagramHeader profile={profile} />
      <InstagramTabs />
      {profile.isPrivate && <PrivateNotice />}
    </>,
  );
}

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

describe("Instagram screen body", () => {
  const html = renderBody();
  const text = textOf(html);

  describe("top bar", () => {
    it("shows the username as the one h1", () => {
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html).toMatch(/<h1[^>]*>ruddrak_<\/h1>/);
    });

    it("has a labelled Back button of type button", () => {
      expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-label="Back to Social folder"/);
    });

    it("hides the decorative ellipsis from assistive technology", () => {
      expect(html).toMatch(/<span[^>]*aria-hidden="true"[^>]*><span[^>]*><\/span><span[^>]*><\/span><span[^>]*><\/span><\/span>/);
    });
  });

  describe("header", () => {
    it("renders the name, bio and formatted counts", () => {
      expect(text).toContain("Ruddra Kantaria");
      expect(text).toContain("uw cs");
      expect(text).toContain("0 posts");
      expect(text).toContain("1,109 followers");
      expect(text).toContain("1,038 following");
    });

    it("formats large counts with thousands separators and small ones plainly", () => {
      const big = textOf(renderToStaticMarkup(<InstagramHeader profile={{ ...P, posts: 7, followers: 1234567, following: 999 }} />));
      expect(big).toContain("7 posts");
      expect(big).toContain("1,234,567 followers");
      expect(big).toContain("999 following");
    });

    it("labels the stats list", () => {
      expect(html).toContain('aria-label="Profile stats"');
    });
  });

  describe("Follow link", () => {
    const anchors = [...html.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

    it("is the only link on the screen", () => {
      expect(anchors).toHaveLength(1);
      expect(html.match(/href=/g)).toHaveLength(1);
    });

    it("opens the profile in a new tab safely", () => {
      const [a] = anchors;
      expect(a).toContain('href="https://www.instagram.com/ruddrak_/"');
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
    });

    it("shows exactly 'Follow' and has an accessible name containing Follow", () => {
      const [a] = anchors;
      expect(a?.replace(/<[^>]+>/g, "")).toBe("Follow");
      expect(a).toMatch(/aria-label="Follow ruddrak_ on Instagram \(opens in a new tab\)"/);
    });

    it("uses the href from the profile data", () => {
      const custom = renderToStaticMarkup(<InstagramHeader profile={{ ...P, profileUrl: "https://www.instagram.com/other/" }} />);
      expect(custom).toContain('href="https://www.instagram.com/other/"');
    });
  });

  describe("tabs", () => {
    it("is hidden from assistive technology and has no interactive elements", () => {
      const tabs = renderToStaticMarkup(<InstagramTabs />);
      expect(tabs).toMatch(/^<div[^>]*aria-hidden="true"/);
      expect(tabs).not.toMatch(/<(a|button)\b/);
      expect(tabs).not.toContain("tabindex");
      expect(tabs.match(/<svg/g)).toHaveLength(3);
    });
  });

  describe("private notice", () => {
    it("renders the title as h2 and the explanation", () => {
      expect(html).toMatch(/<h2[^>]*>This profile is private<\/h2>/);
      expect(text).toContain("Follow this profile to see their photos and videos.");
    });

    it("is omitted for a public profile", () => {
      const pub = renderBody({ ...P, isPrivate: false });
      expect(pub).not.toContain("This profile is private");
      expect(pub).not.toContain("photos and videos");
    });

    it("hides the lock icon from assistive technology", () => {
      const notice = renderToStaticMarkup(<PrivateNotice />);
      expect(notice).toMatch(/<span[^>]*aria-hidden="true"[^>]*><svg[^>]*aria-hidden="true"/);
    });
  });

  describe("avatar and icons", () => {
    it("exposes the avatar svg as a labelled image", () => {
      expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Default profile picture"/);
    });

    it("exposes no other svg to assistive technology", () => {
      const svgs = [...html.matchAll(/<svg[^>]*>/g)].map((m) => m[0]);
      const exposed = svgs.filter((s) => !s.includes('aria-hidden="true"'));
      expect(svgs.length).toBeGreaterThan(1);
      expect(exposed).toHaveLength(1);
      expect(exposed[0]).toContain('role="img"');
    });

    it("keeps hidden svgs out of the tab order", () => {
      const hidden = [...html.matchAll(/<svg[^>]*aria-hidden="true"[^>]*>/g)].map((m) => m[0]);
      for (const s of hidden) expect(s).toContain('focusable="false"');
    });
  });

  describe("privacy: nothing personal to the original viewer", () => {
    it.each(["Followed by", "jai.0325", "yashpchal", "56 others", "Follow back"])("does not contain %s", (forbidden) => {
      expect(html).not.toContain(forbidden);
      expect(text).not.toContain(forbidden);
    });

    it("does not render any <img> (avatar is inline svg)", () => {
      expect(html).not.toContain("<img");
    });
  });
});

describe("InstagramScreen (closed)", () => {
  it("renders nothing visible and no screen marker until opened", () => {
    const closed = renderToStaticMarkup(<InstagramScreen open={false} profile={P} originIndex={2} onBack={() => undefined} />);
    expect(closed).not.toContain("This profile is private");
    expect(closed).not.toContain("<a ");
  });
});

describe("SocialFolder wiring", () => {
  const source = readFileSync(join(process.cwd(), "components/phone/SocialFolder.tsx"), "utf8");

  it("treats [data-instagram-screen] as inside an app screen", () => {
    expect(source).toMatch(/el\.closest\("[^"]*\[data-instagram-screen\][^"]*"\)/);
  });

  it("mounts InstagramScreen with the instagram prop and its folder index", () => {
    expect(source).toContain("<InstagramScreen");
    expect(source).toContain('openScreen === "instagram"');
    expect(source).toContain('folder.apps.findIndex((a) => a.screen === "instagram")');
  });
});
