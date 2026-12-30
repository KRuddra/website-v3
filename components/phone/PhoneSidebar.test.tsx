import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhoneSidebar } from "@/components/phone/PhoneSidebar";
import { bio } from "@/lib/data";
import { buildSidebarLinks, isFileHref } from "@/lib/phoneSidebar";

const html = renderToStaticMarkup(
  <PhoneSidebar name={bio.name} links={buildSidebarLinks()} />,
);

function anchorFor(label: string): string {
  const match = html.match(new RegExp(`<a [^>]*>${label}</a>`));
  if (!match) throw new Error(`No link labelled ${label}`);
  return match[0];
}

describe("PhoneSidebar", () => {
  it("is the Primary navigation landmark", () => {
    expect(html).toMatch(/^<nav aria-label="Primary"/);
  });

  it("renders the name as the only h1", () => {
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${bio.name}</h1>`));
  });

  it("renders About, Work, Projects, Resume and Contact, in that order, and nothing else", () => {
    expect(buildSidebarLinks().map((l) => l.label)).toEqual(["About", "Work", "Projects", "Resume", "Contact"]);
    expect(anchorFor("About")).toContain('href="/phone"');
    expect(anchorFor("Work")).toContain('href="/work"');
    expect(anchorFor("Projects")).toContain('href="/projects1"');
    expect(anchorFor("Resume")).toContain('href="/resume.pdf"');
    expect(anchorFor("Contact")).toContain('href="mailto:ruddra.kantaria@uwaterloo.ca"');
    const list = html.slice(html.indexOf("<ul"), html.indexOf("</ul>"));
    const anchors = list.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(5);
    // Nothing opens a new tab: the pages are the site's own, and an email opens the mail app.
    for (const a of anchors) expect(a).not.toContain("target=");
  });

  it("shows the photo between the links and the clock, with a description", () => {
    const picture = html.indexOf("data-sidebar-picture");
    expect(picture).toBeGreaterThan(html.indexOf("</ul>"));
    expect(picture).toBeLessThan(html.indexOf("<time"));
    const img = html.slice(picture).match(/<img [^>]*>/)?.[0] ?? "";
    expect(img).toMatch(/alt="[^"]+"/);
    expect(img).toContain("image.png");
  });

  it("has no experience list: just the name, the links and the clock, in that order", () => {
    expect(html.match(/<ul\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/_card_/);
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("<ul"));
    expect(html.indexOf("</ul>")).toBeLessThan(html.indexOf("<time"));
  });

  it("contains a <time> for the clock", () => {
    expect(html).toContain("<time");
  });
  it("says what's happening now under the links, with Essos linking out", () => {
    const now = html.indexOf('aria-label="Current"');
    expect(now).toBeGreaterThan(html.indexOf("</ul>"));
    expect(now).toBeLessThan(html.indexOf("data-sidebar-picture"));
    const block = html.slice(now, html.indexOf("</section>", now));
    expect(block).toContain(">Current</p>");
    expect(block).toContain("Software Engineering Intern at");
    expect(block).toMatch(/<a [^>]*href="https:\/\/www\.essos\.com\/"[^>]*target="_blank"[^>]*>Essos<\/a>/);
    expect(block).toContain("New York · Jan – Apr 2027");
  });
  it("puts a Copy email button next to Contact, and only there", () => {
    const buttons = html.match(/<button [^>]*>[^<]*<\/button>/g) ?? [];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('aria-label="Copy email address ruddra.kantaria@uwaterloo.ca"');
    expect(buttons[0]).toContain(">Copy email</button>");
    expect(html.indexOf("Copy email</button>")).toBeGreaterThan(html.indexOf(">Contact</a>"));
  });
});

describe("isFileHref", () => {
  it("is true for a file on the site, so it gets a plain link next/link can't break", () => {
    expect(isFileHref("/resume.pdf")).toBe(true);
    expect(isFileHref("/resume.pdf#view=FitH")).toBe(true);
    expect(isFileHref("/docs/a.PDF?v=2")).toBe(true);
  });
  it("is false for pages, emails and other sites", () => {
    expect(isFileHref("/resume")).toBe(false);
    expect(isFileHref("/projects1")).toBe(false);
    expect(isFileHref("mailto:a@b.co")).toBe(false);
    expect(isFileHref("https://example.com/a.pdf")).toBe(false);
  });
});
