import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { INSTAGRAM_PROFILE } from "@/lib/instagramProfile";
import { LINKEDIN_PROFILE } from "@/lib/linkedinProfile";
import { DISCORD_PROFILE } from "@/lib/discordProfile";
import { UNKNOWN_PRESENCE } from "@/lib/discordState";
import { DISCORD_FONT_STACK, FRAME_FONT_STACK, LINKEDIN_SCREEN } from "@/lib/phoneLayout";
import { DiscordScreen } from "../discord/DiscordScreen";
import { InstagramScreen } from "../instagram/InstagramScreen";
import { LinkedInScreen } from "../linkedin/LinkedInScreen";
import { PhoneAppScreen } from "./PhoneAppScreen";

// next/font is a build-time transform, so the loader is not callable under Vitest.
vi.mock("../discord/discordFont", () => ({ discordFallbackFont: { variable: "font-discord-fallback" } }));

// A static render never runs effects, so PhoneAppScreen stays in its initial "closed" phase and renders
// nothing. Starting that one state at "open" lets the open markup be serialised without a DOM.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useState: (initial: unknown) => actual.useState(initial === "closed" ? "open" : initial),
  };
});

const noop = () => undefined;
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

/** The opening tag of the element carrying `marker`, and its `--app-font` value, unescaped. */
function rootTag(html: string, marker: string): string {
  const tag = html.match(new RegExp(`<div[^>]*${marker}[^>]*>`))?.[0];
  if (!tag) throw new Error(`no element with ${marker} in: ${html.slice(0, 200)}`);
  return tag;
}

function appFontOf(tag: string): string {
  const style = tag.match(/style="([^"]*)"/)?.[1] ?? "";
  const raw = style.match(/--app-font:(.*?);--app-ox/)?.[1];
  if (raw === undefined) throw new Error(`no --app-font in style: ${style}`);
  return raw.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}

describe("PhoneAppScreen font stack", () => {
  it("defaults --app-font to FRAME_FONT_STACK when fontStack is omitted", () => {
    const html = renderToStaticMarkup(
      <PhoneAppScreen
        kind="linkedin"
        open
        metrics={LINKEDIN_SCREEN}
        onBack={noop}
        label="Test"
        closeLabel="Close"
        themeClass="theme"
      >
        {() => <p>body</p>}
      </PhoneAppScreen>,
    );
    expect(appFontOf(rootTag(html, "data-linkedin-screen"))).toBe(FRAME_FONT_STACK);
  });

  it("writes an explicit fontStack to --app-font", () => {
    const html = renderToStaticMarkup(
      <PhoneAppScreen
        kind="linkedin"
        open
        metrics={LINKEDIN_SCREEN}
        onBack={noop}
        label="Test"
        closeLabel="Close"
        fontStack="Courier, monospace"
        themeClass="theme"
      >
        {() => <p>body</p>}
      </PhoneAppScreen>,
    );
    expect(appFontOf(rootTag(html, "data-linkedin-screen"))).toBe("Courier, monospace");
  });
});

describe("open app screens", () => {
  it("Discord carries the Discord stack and the font variable class on its screen root", () => {
    const html = renderToStaticMarkup(
      <DiscordScreen open profile={DISCORD_PROFILE} presence={UNKNOWN_PRESENCE} originIndex={1} onBack={noop} />,
    );
    const tag = rootTag(html, "data-discord-screen");
    expect(tag).toContain(escapeAttr(`--app-font:${DISCORD_FONT_STACK}`));
    expect(appFontOf(tag)).toBe(DISCORD_FONT_STACK);
    expect(tag).toMatch(/class="[^"]*\bfont-discord-fallback\b[^"]*"/);
  });

  it("LinkedIn keeps the system stack, not gg sans", () => {
    const html = renderToStaticMarkup(
      <LinkedInScreen open profile={LINKEDIN_PROFILE} originIndex={0} onBack={noop} />,
    );
    const font = appFontOf(rootTag(html, "data-linkedin-screen"));
    expect(font).toBe(FRAME_FONT_STACK);
    expect(font).not.toContain("gg sans");
  });

  it("Instagram keeps the system stack, not gg sans", () => {
    const html = renderToStaticMarkup(
      <InstagramScreen open profile={INSTAGRAM_PROFILE} originIndex={2} onBack={noop} />,
    );
    const font = appFontOf(rootTag(html, "data-instagram-screen"));
    expect(font).toBe(FRAME_FONT_STACK);
    expect(font).not.toContain("gg sans");
  });
});
