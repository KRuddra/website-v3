import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BJJ_ACADEMIES } from "@/lib/bjjAcademies";
import { MYBJJ_SLOT_ID, NOTES_SLOT_ID, getSlot } from "@/lib/phoneLayout";
import { HomeAppHost } from "../appScreen/HomeAppHost";
import { useHomeAppScreen } from "../appScreen/useHomeAppScreen";
import { NotesApp } from "../notes/NotesApp";
import { AcademyCard } from "./AcademyCard";
import { MyBjjApp } from "./MyBjjApp";
import { MyBjjScreen } from "./MyBjjScreen";
import { MyBjjTopBar } from "./MyBjjTopBar";

const noop = () => undefined;
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const screenHtml = renderToStaticMarkup(<MyBjjScreen nameRef={createRef<HTMLHeadingElement>()} />);
const links = [...screenHtml.matchAll(/<a\b[^>]*>.*?<\/a>/g)].map((m) => m[0]);

describe("MyBjjApp (closed)", () => {
  const html = renderToStaticMarkup(
    <MyBjjApp app={{ id: "mybjj", name: "myBJJ", icon: "/phone/mybjj.png" }} slot={getSlot(MYBJJ_SLOT_ID)} />,
  );

  it("shows a collapsed Open myBJJ button", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open myBJJ"/);
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).toMatch(/aria-haspopup="dialog"/);
  });

  it("does not render the screen until opened", () => {
    expect(html).not.toContain("My academies");
    expect(html).not.toContain("Chesswood");
    expect(html).not.toContain("data-mybjj-screen");
  });
});

describe("MyBjjScreen", () => {
  it("has a single h1 reading Profile", () => {
    expect(screenHtml.match(/<h1/g)).toHaveLength(1);
    expect(screenHtml).toMatch(/<h1[^>]*>Profile<\/h1>/);
  });

  it("shows the profile card above an h2 My academies that precedes the four cards", () => {
    const text = textOf(screenHtml);
    expect(text).toContain("Ruddra, 20");
    expect(screenHtml).toMatch(/White belt, 1 stripe/);
    expect(screenHtml.match(/<h2[^>]*>My academies<\/h2>/g)).toHaveLength(1);
    const h2 = screenHtml.indexOf("<h2");
    expect(screenHtml.indexOf("Ruddra")).toBeLessThan(h2);
    expect(screenHtml.indexOf("White belt")).toBeLessThan(h2);
    expect(links).toHaveLength(4);
    for (const link of links) expect(screenHtml.indexOf(link)).toBeGreaterThan(h2);
  });

  it("renders one list item per academy, in order", () => {
    expect(links).toHaveLength(4);
    expect(screenHtml.match(/<li>/g)).toHaveLength(4);
    const hrefs = links.map((l) => /href="([^"]+)"/.exec(l)?.[1]);
    expect(hrefs).toEqual(BJJ_ACADEMIES.map((a) => a.url));
  });

  it("opens every card in a new tab safely", () => {
    for (const link of links) {
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
    }
  });

  it("builds each link name from name, city and the new-tab note", () => {
    const names = links.map((l) => textOf(l).replace(/\s+,/g, ",").replace(/Upcoming$/, "").trim());
    expect(names).toEqual([
      "Chesswood BJJ, Toronto (opens in a new tab)",
      "Lions MMA, Vancouver (opens in a new tab)",
      "The Lab Jiu Jitsu, Waterloo (opens in a new tab)",
      "Masterskya HQ, New York City, upcoming (opens in a new tab)",
    ]);
  });

  it("mentions upcoming only on Masterskya", () => {
    const flagged = links.filter((l) => /upcoming/i.test(l));
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toContain("Masterskya HQ");
  });

  it("hides the visible Upcoming pill from assistive tech", () => {
    expect(screenHtml.match(/<span[^>]*aria-hidden="true"[^>]*>Upcoming<\/span>/g)).toHaveLength(1);
  });

  it("marks the figure and icons decorative with empty alt", () => {
    const imgs = [...screenHtml.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
    expect(imgs).toHaveLength(5);
    for (const img of imgs) expect(img).toContain('alt=""');
    expect(imgs.map((i) => /src="([^"]+)"/.exec(i)?.[1])).toEqual(["/phone/mybjj/figure.png", ...BJJ_ACADEMIES.map((a) => a.icon)]);
  });

  it("shows none of the excluded sections", () => {
    const text = textOf(screenHtml);
    for (const word of [/Training activity/, /Coaches/, /Journal/, /records/, /\bAdd\b/]) {
      expect(text).not.toMatch(word);
    }
  });
});

describe("AcademyCard", () => {
  it("omits the upcoming pill for a regular academy", () => {
    const html = renderToStaticMarkup(<AcademyCard academy={BJJ_ACADEMIES[0]!} />);
    expect(html).not.toMatch(/upcoming/i);
  });
});

describe("MyBjjTopBar", () => {
  const html = renderToStaticMarkup(
    <MyBjjTopBar ruled={false} titleVisible={false} backRef={createRef<HTMLButtonElement>()} onBack={noop} />,
  );

  it("has a Back to Home Screen button", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Back to Home Screen"/);
  });

  it("has no link out at the right", () => {
    expect(html).not.toContain("<a");
  });

  it("hides the fading title from assistive tech", () => {
    expect(html).toMatch(/<span[^>]*data-visible="false"[^>]*aria-hidden="true"[^>]*>Profile<\/span>/);
  });

  it("reflects the scrolled state in data-ruled", () => {
    const ruled = renderToStaticMarkup(
      <MyBjjTopBar ruled titleVisible backRef={createRef<HTMLButtonElement>()} onBack={noop} />,
    );
    expect(ruled).toContain('data-ruled="true"');
    expect(ruled).toContain('data-visible="true"');
  });
});

describe("HomeAppHost and useHomeAppScreen", () => {
  function Probe({ slotId, label }: { slotId: string; label: string }) {
    const { open, buttonRef, origin, openScreen } = useHomeAppScreen(slotId);
    return (
      <>
        <HomeAppHost slot={getSlot(slotId)} label={label} open={open} buttonRef={buttonRef} onOpen={openScreen} />
        <i data-origin={`${origin.x},${origin.y}`} />
      </>
    );
  }

  it.each([
    [NOTES_SLOT_ID, "Open Notes"],
    [MYBJJ_SLOT_ID, "Open myBJJ"],
  ])("renders a closed host button for %s", (slotId, label) => {
    const html = renderToStaticMarkup(<Probe slotId={slotId} label={label} />);
    expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('aria-expanded="false"');
    // The hover dim (TapDim) finds the region by this id.
    expect(html).toContain(`data-tap-id="${slotId}"`);
    expect(html).toContain("--tile-size");
  });

  it("starts closed and gives each slot a distinct finite origin", () => {
    const origins = [NOTES_SLOT_ID, MYBJJ_SLOT_ID].map((id) => {
      const html = renderToStaticMarkup(<Probe slotId={id} label="x" />);
      return /data-origin="([^"]+)"/.exec(html)?.[1];
    });
    expect(origins[0]).not.toBe(origins[1]);
    for (const o of origins) expect(o).toMatch(/^-?[\d.]+,-?[\d.]+$/);
  });

  it("still renders Notes through the shared host", () => {
    const html = renderToStaticMarkup(
      <NotesApp app={{ id: "notes", name: "Notes", icon: "/phone/notes.jpg" }} slot={getSlot(NOTES_SLOT_ID)} />,
    );
    expect(html).toContain('aria-label="Open Notes"');
  });
});
