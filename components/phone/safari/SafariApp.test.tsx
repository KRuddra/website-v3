import type * as React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BOTH_ENTRY, DRAWING_ENTRY, NOTE_ENTRY, SCRIPT_ENTRY } from "@/lib/__fixtures__/guestbookEntries";
import { GuestbookErrorBoundary } from "./GuestbookErrorBoundary";
import { GuestbookEntryItem } from "./GuestbookEntryItem";
import { GuestbookWall } from "./GuestbookWall";
import { tileLabel } from "./GuestbookGrid";
import { WallBar, viewForKey } from "./WallBar";
import { centreEntry, centredScrollTop } from "./centreEntry";
import { INITIAL_GUESTBOOK_STATE } from "@/lib/guestbookState";
import { TapTargets } from "@/components/phone/TapTargets";
import { SAFARI_TAP_ID, buildTapTargets } from "@/lib/phoneLayout";
import type { GuestbookState, Stroke } from "@/types/guestbook";
import { replayTimings } from "@/lib/guestbookStrokes";
import { GuestbookStrokes } from "./GuestbookStrokes";
import { SafariApp } from "./SafariApp";
import { SafariScreen } from "./SafariScreen";
import type { Guestbook } from "./useGuestbook";

// A static render never runs effects, so PhoneAppScreen stays "closed" and renders nothing.
// Starting that one state at "open" serialises the open dialog without a DOM.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === "closed" ? "open" : initial) };
});

const noop = () => undefined;
const tagsOf = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "g"))].map((m) => m[0]);
const tagWith = (html: string, name: string, needle: string) => tagsOf(html, name).find((t) => t.includes(needle));

function screen(state: Partial<GuestbookState> = {}): string {
  const guestbook: Guestbook = { state: { ...INITIAL_GUESTBOOK_STATE, load: "ready", ...state }, dispatch: noop, submit: noop, reload: noop };
  return renderToStaticMarkup(<SafariScreen guestbook={guestbook} backRef={createRef<HTMLButtonElement>()} onBack={noop} />);
}

describe("SafariApp host", () => {
  const html = renderToStaticMarkup(<SafariApp />);

  it("renders the dock button named Open Safari", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open Safari"/);
    expect(html).toContain('aria-haspopup="dialog"');
  });

  it("renders the app dialog with its names when open", () => {
    expect(html).toContain("data-safari-screen");
    expect(html).toContain("Safari, Ruddra&#x27;s guestbook");
    expect(html).toContain("Close Safari");
    expect(html).toContain("Back to Home Screen");
  });
});

describe("TapTargets with the Safari icon skipped", () => {
  it("renders one span fewer", () => {
    const all = renderToStaticMarkup(<TapTargets />).split("<span").length - 1;
    const skipped = renderToStaticMarkup(<TapTargets skipIds={[SAFARI_TAP_ID]} />).split("<span").length - 1;
    expect(all).toBe(buildTapTargets().length);
    expect(skipped).toBe(all - 1);
  });
});

describe("SafariScreen page", () => {
  it("has one h1 and the Sign button", () => {
    const html = screen();
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Guestbook<\/h1>/);
    expect(html).toMatch(/<button[^>]*>Sign the guestbook<\/button>/);
  });

  it("shows the Safari bar with an aria-hidden address and no other browser controls", () => {
    const html = screen();
    expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*>ruddrakantaria\.com<\/div>/);
    expect(html).not.toMatch(/Reload|Share|Tabs/);
  });

  it("makes the page and bar inert only while the sheet is open", () => {
    const inertDivs = (html: string) => tagsOf(html, "div").filter((t) => /\binert=""/.test(t));
    // Closed: only the sheet is inert. Open: the page and the bar are, the sheet is not.
    expect(inertDivs(screen())).toHaveLength(1);
    expect(inertDivs(screen())[0]).toContain('role="dialog"');
    const open = inertDivs(screen({ sheetOpen: true }));
    expect(open).toHaveLength(2);
    expect(open.some((t) => t.includes('role="dialog"'))).toBe(false);
  });

  it("keeps the h1 alone in the header: the count lives in the wall bar", () => {
    const header = screen({ entries: [NOTE_ENTRY, DRAWING_ENTRY] }).match(/<header[^>]*>.*?<\/header>/)?.[0] ?? "";
    expect(header).toMatch(/^<header[^>]*><h1[^>]*>Guestbook<\/h1><\/header>$/);
  });
});

describe("the wall", () => {
  it("shows nothing at first while loading (the skeleton waits 300ms)", () => {
    const html = screen({ load: "loading" });
    expect(html).not.toContain("<ol");
    expect(html).not.toContain("Nobody has signed yet.");
  });

  it("shows the empty line", () => {
    expect(screen()).toContain("Nobody has signed yet.");
  });

  it("shows the error and a Try again button", () => {
    const html = screen({ load: "error" });
    expect(html).toContain("The guestbook didn&#x27;t load.");
    expect(html).toMatch(/<button[^>]*>Try again<\/button>/);
  });

  it("lists entries in an ol with the newest-first label", () => {
    const html = screen({ entries: [NOTE_ENTRY, DRAWING_ENTRY] });
    expect(html).toContain('aria-label="Guestbook entries, newest first"');
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("renders a note with its name and number, leaving the date empty until mount", () => {
    const html = screen({ entries: [NOTE_ENTRY] });
    expect(html).toContain("Nice site\nsecond line");
    expect(html).toContain(">Ada<");
    expect(html).toContain("No. 2");
    expect(html).not.toContain("days ago");
  });

  it("renders a drawing as a labelled button with one path per stroke", () => {
    const html = screen({ entries: [DRAWING_ENTRY] });
    expect(html).toContain('aria-label="Replay the drawing by Grace"');
    expect(html).toContain('viewBox="0 0 1000 750"');
    // At rest: one filled outline per stroke, in the pen's colour, and no replay mask.
    expect(html.match(/<path[^>]*style="fill:#[0-9a-f]{6}"/g)).toHaveLength(3);
    expect(html).not.toContain("<mask");
    expect(html).not.toContain("pathLength");
    expect(html).not.toContain("data-replay");
  });

  it("renders an entry with both: the drawing first, then the note, then the signature", () => {
    const html = screen({ entries: [BOTH_ENTRY] });
    const drawing = html.indexOf("Replay the drawing by Linus");
    const note = html.indexOf("A cat, drawn badly");
    const signature = html.indexOf(">Linus<");
    expect(drawing).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(drawing);
    expect(signature).toBeGreaterThan(note);
    expect(html.match(/<path[^>]*style="fill:#[0-9a-f]{6}"/g)).toHaveLength(3);
  });

  it("renders a note-only entry without a drawing and a drawing-only entry without a note paragraph", () => {
    const noteOnly = screen({ entries: [NOTE_ENTRY] });
    expect(noteOnly).not.toContain("Replay the drawing");
    const drawingOnly = screen({ entries: [DRAWING_ENTRY] });
    expect(drawingOnly).not.toMatch(/<p class="[^"]*\bnote\b/);
    expect(drawingOnly).not.toContain("noteBelowDrawing");
  });

  it("escapes visitor text", () => {
    const html = screen({ entries: [SCRIPT_ENTRY] });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>Eve");
    expect(html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
  });

  it("announces a new entry", () => {
    const html = screen({ entries: [NOTE_ENTRY], justPostedId: NOTE_ENTRY.id });
    expect(html).toContain("Posted. Your entry is No. 2.");
  });
});

describe("sign sheet", () => {
  it("is a modal dialog, kept mounted and inert when closed", () => {
    const html = screen();
    const sheet = tagWith(html, "div", 'role="dialog"');
    expect(sheet).toContain('aria-modal="true"');
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(sheet ?? "")?.[1];
    expect(labelledBy).toBeDefined();
    expect(html).toMatch(new RegExp(`<h2[^>]*id="${labelledBy}"[^>]*>Sign the guestbook</h2>`));
    expect(sheet).toContain('data-open="false"');
    expect(sheet).toMatch(/inert=""/);
    expect(screen({ sheetOpen: true }).match(/<div[^>]*role="dialog"[^>]*>/)?.[0]).not.toMatch(/inert/);
  });

  it("is one sheet with no tabs: a title, a Close button, the pad, the pens, the note and the name", () => {
    const html = screen({ sheetOpen: true });
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('role="tab"');
    expect(html).not.toContain('role="tabpanel"');
    expect(html).not.toMatch(/>Write<|>Draw<(?!\s*here)/);
    expect(html).toMatch(/<button[^>]*aria-label="Close"/);
    expect(html).toContain('aria-label="Drawing pad. 0 strokes."');
    expect(tagWith(html, "div", 'aria-label="Pen colour"')).toContain('role="radiogroup"');
    expect(tagWith(html, "div", 'aria-label="Pen size"')).toContain('role="radiogroup"');
    expect(tagWith(html, "textarea", 'aria-label="Your note"')).toBeDefined();
    expect(tagWith(html, "input", 'placeholder="Anonymous"')).toBeDefined();
    const order = ["Sign the guestbook</h2>", 'aria-label="Close"', "Drawing pad", 'aria-label="Pen colour"', 'aria-label="Pen size"', 'aria-label="Eraser"', "<textarea", 'aria-label="Your name"', "role=\"status\"", ">Post</button>"].map((needle) =>
      html.indexOf(needle, html.indexOf('role="dialog"')),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });

  it("has a labelled note field, a named Name field with no visible label, a pad with its hint, and a disabled Post when both are empty", () => {
    const html = screen({ sheetOpen: true });
    expect(tagWith(html, "textarea", 'aria-label="Your note"')).toContain('maxLength="280"');
    expect(tagWith(html, "textarea", "Say something")).toContain('data-cursor-hover=""');
    expect(html).not.toContain("<label");
    expect(html).not.toMatch(/>Name</);
    const name = tagWith(html, "input", 'placeholder="Anonymous"');
    expect(name).toContain('aria-label="Your name"');
    expect(name).toContain('autoComplete="nickname"');
    expect(name).toContain('maxLength="40"');
    expect(html).toContain("Draw here");
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Post<\/button>/);
  });

  it("keeps Post disabled for a whitespace-only note, and enables it for a drawing alone", () => {
    expect(screen({ sheetOpen: true, note: "  \n " })).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Post<\/button>/);
    const html = screen({ sheetOpen: true, strokes: [{ pen: "red", size: 1, points: [5, 5] }] });
    expect(html).toMatch(/<button[^>]*aria-disabled="false"[^>]*>Post<\/button>/);
  });

  it("enables Post when the note has text", () => {
    const html = screen({ sheetOpen: true, note: "hello" });
    const post = [...html.matchAll(/<button[^>]*>Post<\/button>/g)][0]?.[0];
    expect(post).toContain('aria-disabled="false"');
  });

  it("shows the remaining count only at 40 or fewer left", () => {
    expect(screen({ sheetOpen: true, note: "x".repeat(239) })).not.toMatch(/aria-live="polite">\d/);
    expect(screen({ sheetOpen: true, note: "x".repeat(240) })).toMatch(/aria-live="polite"[^>]*>40</);
  });

  it("shows the colour radiogroup with the eight colours, in order, one checked", () => {
    const html = screen({ sheetOpen: true });
    const group = html.slice(html.indexOf('aria-label="Pen colour"'), html.indexOf('aria-label="Pen size"'));
    const radios = tagsOf(group, "button");
    expect(radios.map((t) => /aria-label="(\w+)"/.exec(t)?.[1])).toEqual(["Black", "Grey", "Red", "Orange", "Yellow", "Green", "Blue", "Purple"]);
    expect(radios.every((t) => t.includes('role="radio"'))).toBe(true);
    expect(radios.filter((t) => t.includes('aria-checked="true"'))).toHaveLength(1);
  });

  it("shows the size radiogroup with thin, medium and thick, the eraser toggle, and disabled Undo and Clear when nothing is drawn", () => {
    const html = screen({ sheetOpen: true });
    const group = html.slice(html.indexOf('aria-label="Pen size"'), html.indexOf('aria-label="Eraser"'));
    const radios = tagsOf(group, "button");
    expect(radios.map((t) => /aria-label="(\w+)"/.exec(t)?.[1])).toEqual(["Thin", "Medium", "Thick"]);
    expect(radios.map((t) => t.includes('aria-checked="true"'))).toEqual([true, false, false]);
    expect(tagWith(html, "button", 'aria-label="Eraser"')).toContain('aria-pressed="false"');
    expect(html).toMatch(/aria-disabled="true"[^>]*>Undo/);
    expect(html).toMatch(/aria-disabled="true"[^>]*>Clear/);
  });

  it("shows the chosen size and the eraser toggle as pressed", () => {
    const html = screen({ sheetOpen: true, size: 3, eraser: true });
    const group = html.slice(html.indexOf('aria-label="Pen size"'), html.indexOf('aria-label="Eraser"'));
    expect(tagsOf(group, "button").map((t) => t.includes('aria-checked="true"'))).toEqual([false, false, true]);
    expect(tagWith(html, "button", 'aria-label="Eraser"')).toContain('aria-pressed="true"');
  });

  it("keeps the colour checked while the eraser is on, with its ring dimmed", () => {
    const on = screen({ sheetOpen: true, pen: "green", eraser: true });
    const green = tagWith(on, "button", 'aria-label="Green"') ?? "";
    expect(green).toContain('aria-checked="true"');
    expect(on).toMatch(/data-selected="true" data-dim=""/);
    expect(screen({ sheetOpen: true, pen: "green" })).not.toContain("data-dim");
  });

  it("draws the size dots in the current colour", () => {
    const html = screen({ sheetOpen: true, pen: "purple" });
    const sizes = html.slice(html.indexOf('aria-label="Pen size"'), html.indexOf('aria-label="Eraser"'));
    expect(sizes.match(/--pen:#9333ea/g)).toHaveLength(3);
  });

  it("with strokes: no hint, enabled Undo, Post enabled, and the pad draws the strokes beside the note field", () => {
    const html = screen({ sheetOpen: true, strokes: DRAWING_ENTRY.strokes ?? [] });
    expect(html).not.toContain("Draw here");
    expect(html).toContain("Drawing pad. 3 strokes.");
    expect(html).toMatch(/aria-disabled="false"[^>]*>Undo/);
    expect(html).toMatch(/<button[^>]*aria-disabled="false"[^>]*>Post<\/button>/);
    expect(html).toContain("<textarea");
  });

  it("marks the selected colour", () => {
    const html = screen({ sheetOpen: true, pen: "blue" });
    const group = html.slice(html.indexOf('aria-label="Pen colour"'), html.indexOf('aria-label="Pen size"'));
    const radios = tagsOf(group, "button");
    expect(radios.map((t) => /aria-checked="true"/.test(t))).toEqual([false, false, false, false, false, false, true, false]);
    // Roving tabindex: only the checked colour is in the tab order.
    expect(radios.map((t) => /tabindex="(-?\d)"/.exec(t)?.[1])).toEqual(["-1", "-1", "-1", "-1", "-1", "-1", "0", "-1"]);
  });

  it("lets Post stay disabled for a drawing of eraser strokes alone", () => {
    const html = screen({ sheetOpen: true, strokes: [{ pen: "eraser", size: 2, points: [5, 5, 60, 60] }] });
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Post<\/button>/);
    expect(html).toContain("Drawing pad. 1 stroke.");
    const withNote = screen({ sheetOpen: true, note: "hi", strokes: [{ pen: "eraser", size: 2, points: [5, 5, 60, 60] }] });
    expect(withNote).toMatch(/<button[^>]*aria-disabled="false"[^>]*>Post<\/button>/);
  });

  it.each([
    ["rejected", "That can&#x27;t go on the wall."],
    ["rate_limited", "That&#x27;s enough for today."],
    ["already_signed", "One post per person!"],
    ["failed", "It didn&#x27;t post. Try again."],
  ] as const)("shows the %s message in a status line", (post, text) => {
    const html = screen({ sheetOpen: true, note: "hi", post });
    expect(html).toContain(`>${text}</p>`);
    expect(new RegExp(`<p[^>]*data-error[^>]*>${text}</p>`).test(html)).toBe(post === "rejected");
  });

  it("disables Post while pending; the label stays Post until 300ms have passed", () => {
    const html = screen({ sheetOpen: true, note: "hi", post: "pending" });
    expect(html).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Post<\/button>/);
  });
});

describe("wall bar", () => {
  const bar = (state: Partial<GuestbookState> = {}) => screen({ entries: [NOTE_ENTRY, DRAWING_ENTRY], total: 2, ...state });
  const radios = (html: string) => tagsOf(html, "button").filter((t) => t.includes('role="radio"') && /aria-label="(List|Grid)"/.test(t));

  it("shows the count and a View radiogroup with List and Grid radios", () => {
    const html = bar();
    expect(html).toContain(">2 signed<");
    expect(tagWith(html, "div", 'aria-label="View"')).toContain('role="radiogroup"');
    expect(radios(html).map((t) => /aria-label="(\w+)"/.exec(t)?.[1])).toEqual(["List", "Grid"]);
  });

  it("shows the number who signed, not the number of entries loaded", () => {
    expect(bar({ total: 340 })).toContain(">340 signed<");
    expect(bar({ entries: [NOTE_ENTRY], total: 1 })).toContain(">1 signed<");
  });

  it("marks the selected view with a roving tabindex", () => {
    const list = radios(bar());
    expect(list.map((t) => /aria-checked="true"/.test(t))).toEqual([true, false]);
    expect(list.map((t) => /tabindex="(-?\d)"/.exec(t)?.[1])).toEqual(["0", "-1"]);
    const grid = radios(bar({ view: "grid" }));
    expect(grid.map((t) => /aria-checked="true"/.test(t))).toEqual([false, true]);
    expect(grid.map((t) => /tabindex="(-?\d)"/.exec(t)?.[1])).toEqual(["-1", "0"]);
  });

  it("is absent while loading, on error and with no entries", () => {
    const states: Partial<GuestbookState>[] = [{ load: "loading" }, { load: "error" }, { entries: [] }];
    for (const state of states) {
      const html = bar(state);
      expect(html).not.toContain('aria-label="View"');
      expect(html).not.toMatch(/\d signed/);
    }
  });

  it("maps arrow keys to the other view and ignores any other key", () => {
    expect(viewForKey("ArrowRight", "list")).toBe("grid");
    expect(viewForKey("ArrowDown", "list")).toBe("grid");
    expect(viewForKey("ArrowLeft", "grid")).toBe("list");
    expect(viewForKey("ArrowLeft", "list")).toBe("grid");
    expect(viewForKey("Enter", "list")).toBeNull();
  });

  it("is memoised", () => {
    expect((WallBar as unknown as { $$typeof?: symbol }).$$typeof).toBe(Symbol.for("react.memo"));
  });
});

describe("grid view", () => {
  const grid = (entries = [NOTE_ENTRY, DRAWING_ENTRY]) => screen({ entries, view: "grid" });

  it("renders an ol labelled as the grid, one li with one button tile per entry", () => {
    const html = grid();
    expect(html).toContain('aria-label="Guestbook entries, newest first, grid"');
    expect(html).not.toContain('aria-label="Guestbook entries, newest first"');
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html.match(/<li[^>]*><button/g)).toHaveLength(2);
  });

  it("labels tiles by kind, name and number", () => {
    const html = grid([NOTE_ENTRY, DRAWING_ENTRY, BOTH_ENTRY]);
    expect(html).toContain('aria-label="Drawing and note by Linus, No. 4"');
    expect(tileLabel(BOTH_ENTRY)).toBe("Drawing and note by Linus, No. 4");
    expect(tileLabel(DRAWING_ENTRY)).toBe("Drawing by Grace, No. 1");
    expect(html).toContain('aria-label="Note by Ada, No. 2"');
    expect(html).toContain('aria-label="Drawing by Grace, No. 1"');
    expect(tileLabel(NOTE_ENTRY)).toBe("Note by Ada, No. 2");
  });

  it("shows the drawing, not the note, on the tile of an entry that has both", () => {
    const html = grid([BOTH_ENTRY]);
    expect(html.match(/<path[^>]*style="fill:#[0-9a-f]{6}"/g)).toHaveLength(3);
    expect(html).not.toContain("A cat, drawn badly");
  });

  it("shows a note's text in the clamped element and a drawing as a static svg, with no name, date or number inside", () => {
    const html = grid();
    expect(html).toMatch(/<span class="[^"]*tileText[^"]*">Nice site\nsecond line<\/span>/);
    expect(html.match(/<path[^>]*style="fill:#[0-9a-f]{6}"/g)).toHaveLength(3);
    expect(html).not.toContain("data-replay");
    expect(html).not.toContain("<bdi>");
    expect(html).not.toContain("No. 2<");
    expect(html).not.toContain("Replay the drawing");
  });

  it("escapes visitor text", () => {
    const html = grid([SCRIPT_ENTRY]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("keeps the same skeleton, empty and error states", () => {
    expect(screen({ load: "loading", view: "grid" })).not.toContain("<ol");
    expect(screen({ view: "grid" })).toContain("Nobody has signed yet.");
    expect(screen({ load: "error", view: "grid" })).toContain("The guestbook didn&#x27;t load.");
  });

  it("renders no grid in list view", () => {
    expect(screen({ entries: [NOTE_ENTRY] })).not.toContain(", grid");
  });
});

describe("focusEntry flow", () => {
  it("makes list entries focusable by script only", () => {
    const html = screen({ entries: [NOTE_ENTRY] });
    expect(tagWith(html, "li", "<li")).toContain('tabindex="-1"');
  });

  it("centres an entry in its scroller with an instant jump, then focuses it without scrolling", () => {
    const scrollTo = vi.fn();
    const focus = vi.fn();
    centreEntry({ offsetTop: 1000, offsetHeight: 100, offsetParent: { clientHeight: 400, scrollTo }, focus });
    expect(scrollTo).toHaveBeenCalledWith({ top: 850, behavior: "auto" });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("never scrolls above the top, and still focuses with no scroller", () => {
    expect(centredScrollTop(10, 50, 400)).toBe(0);
    const focus = vi.fn();
    centreEntry({ offsetTop: 0, offsetHeight: 0, offsetParent: null, focus });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("is passed to the wall and entries as props: the focused entry is told to focus", () => {
    const calls: unknown[] = [];
    const wall = (GuestbookWall as unknown as { type: (p: unknown) => React.ReactElement<{ children: React.ReactElement<{ children: React.ReactElement<{ focus: boolean }>[] }> }> }).type({
      load: "ready", entries: [NOTE_ENTRY, DRAWING_ENTRY], view: "list", justPostedId: null, focusedEntryId: DRAWING_ENTRY.id, now: null, onRetry: noop, onPick: noop, onFocused: () => calls.push(1),
    });
    const items = wall.props.children as unknown as React.ReactElement<{ focus: boolean }>[];
    expect(items.map((i) => i.props.focus)).toEqual([false, true]);
  });
});

describe("review fixes", () => {
  const isMemo = (component: unknown) => (component as { $$typeof?: symbol }).$$typeof === Symbol.for("react.memo");

  it("renders the signature name inside bdi", () => {
    expect(screen({ entries: [SCRIPT_ENTRY] })).toContain("<bdi>&lt;b&gt;Eve&lt;/b&gt;</bdi>");
  });

  it("memoises the wall and its entries", () => {
    expect(isMemo(GuestbookWall)).toBe(true);
    expect(isMemo(GuestbookEntryItem)).toBe(true);
  });

  it("locks the draft while a post is pending: readOnly note and name, no enabled Undo or Clear", () => {
    const write = screen({ sheetOpen: true, note: "hi", post: "pending" });
    expect(tagWith(write, "textarea", 'aria-label="Your note"')).toContain('readOnly=""');
    expect(tagWith(write, "input", 'placeholder="Anonymous"')).toContain('readOnly=""');
    const open = screen({ sheetOpen: true, note: "hi" });
    expect(tagWith(open, "textarea", 'aria-label="Your note"')).not.toContain("readOnly");
    const draw = screen({ sheetOpen: true, strokes: [{ pen: "red", size: 1, points: [5, 5] }], post: "pending" });
    expect(tagWith(draw, "button", 'aria-label="Eraser"')).toBeDefined();
    expect(draw).toMatch(/aria-disabled="true"[^>]*>Undo/);
    expect(draw).toMatch(/aria-disabled="true"[^>]*>Clear/);
  });

  it("leaves the home indicator tabbable while the sheet is shut (the inert case is tested on the shell)", () => {
    const homeTag = (html: string) => tagWith(html, "button", 'aria-label="Close Safari"') ?? "";
    expect(renderToStaticMarkup(<SafariApp />)).toContain("Close Safari");
    expect(homeTag(renderToStaticMarkup(<SafariApp />))).not.toMatch(/inert/);
  });
});

describe("GuestbookErrorBoundary", () => {
  it("turns a caught error into a failed state and renders the load error with Try again", () => {
    expect(GuestbookErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const boundary = new GuestbookErrorBoundary({ onRetry: noop, children: <p>wall</p> });
    expect(renderToStaticMarkup(<>{boundary.render()}</>)).toContain("wall");
    boundary.state = { failed: true };
    const html = renderToStaticMarkup(<>{boundary.render()}</>);
    expect(html).toContain("The guestbook didn&#x27;t load.");
    expect(html).toMatch(/<button[^>]*>Try again<\/button>/);
  });

  it("retry resets the boundary and asks for a reload", () => {
    const onRetry = vi.fn();
    const boundary = new GuestbookErrorBoundary({ onRetry, children: null });
    const setState = vi.fn();
    boundary.setState = setState;
    boundary.state = { failed: true };
    const element = boundary.render() as React.ReactElement<{ onRetry: () => void }>;
    element.props.onRetry();
    expect(setState).toHaveBeenCalledWith({ failed: false });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Safari sources", () => {
  const dir = join(process.cwd(), "components", "phone", "safari");
  const sources = readdirSync(dir)
    .filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(".test."))
    .map((f) => ({ file: f, src: readFileSync(join(dir, f), "utf8") }));

  it.each(sources.map((s) => [s.file, s.src] as const))("%s has no process.env, no dangerous HTML, no network call", (_file, src) => {
    expect(src).not.toContain("process.env");
    expect(src).not.toContain("dangerouslySetInnerHTML");
    expect(src).not.toMatch(/\bfetch\(/);
  });

  it("never uses transition: all", () => {
    const css = sources.find((s) => s.file === "safari.module.css")?.src ?? "";
    expect(css).not.toMatch(/transition:\s*all/);
  });
});

describe("GuestbookStrokes", () => {
  const strokes: Stroke[] = [
    { pen: "red", size: 3, points: [100, 100, 300, 200, 500, 150] },
    { pen: "eraser", size: 2, points: [200, 100, 260, 200] },
    { pen: "blue", size: 1, points: [600, 600] },
  ];
  const timings = replayTimings(strokes);

  it("fills each stroke with its pen's colour, and the eraser with the paper variable", () => {
    const html = renderToStaticMarkup(<GuestbookStrokes strokes={strokes} />);
    expect(html).toContain('style="fill:#dc2626"');
    expect(html).toContain('style="fill:var(--gb-paper)"');
    expect(html).toContain('style="fill:#1d4ed8"');
    expect(html).not.toContain("stroke-width");
  });

  it("renders a single tap as a filled dot", () => {
    const html = renderToStaticMarkup(<GuestbookStrokes strokes={[{ pen: "blue", size: 2, points: [600, 600] }]} />);
    expect(html).toMatch(/<path d="M592,600a8,8 0 1 0 16,0a8,8 0 1 0 -16,0Z"/);
  });

  it("masks each stroke by its own centre line in a replay, with the CSS delay and duration", () => {
    const html = renderToStaticMarkup(<GuestbookStrokes strokes={strokes} timings={timings} baseDelayMs={440} />);
    expect(html).toContain("data-replay");
    const masks = [...html.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]!);
    expect(masks).toHaveLength(3);
    expect(new Set(masks).size).toBe(3);
    for (const id of masks) expect(html).toContain(`mask="url(#${id})"`);
    expect(html).toContain('pathLength="1"');
    expect(html.match(/--gb-delay:/g)).toHaveLength(3);
    expect(html).toContain("--gb-delay:440ms");
    // The mask line is at least the thickest ink plus 12 (sparse sharp strokes need more, see guestbookInk's maskGeometry), and covers its box in user space.
    const widths = [...html.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(widths).toHaveLength(3);
    expect(Math.max(...widths)).toBeGreaterThanOrEqual(42);
    expect(html).toContain('maskUnits="userSpaceOnUse"');
  });

  it("gives two drawings on the page different mask ids", () => {
    const html = renderToStaticMarkup(
      <>
        <GuestbookStrokes strokes={strokes} timings={timings} />
        <GuestbookStrokes strokes={strokes} timings={timings} />
      </>,
    );
    const masks = [...html.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]!);
    expect(masks).toHaveLength(6);
    expect(new Set(masks).size).toBe(6);
    expect(masks.every((id) => /^[A-Za-z0-9_-]+$/.test(id))).toBe(true);
  });

  it("draws no mask at rest", () => {
    expect(renderToStaticMarkup(<GuestbookStrokes strokes={strokes} />)).not.toContain("<mask");
  });
});
