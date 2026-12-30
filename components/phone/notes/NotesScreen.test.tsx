import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BJJ_ACADEMIES } from "@/lib/bjjAcademies";
import { NOTES, academyToNote, groupNotes, noteCountLabel } from "@/lib/notesData";
import { NOTES_SLOT_ID, getSlot } from "@/lib/phoneLayout";
import type { Note } from "@/types/phone";
import { NoteDetail } from "./NoteDetail";
import { NotesApp } from "./NotesApp";
import { NotesList } from "./NotesList";
import { NotesPages } from "./NotesPages";

const noop = () => undefined;
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const renderList = (covered = false) =>
  renderToStaticMarkup(
    <NotesList
      groups={groupNotes()}
      covered={covered}
      backRef={createRef<HTMLButtonElement>()}
      onClose={noop}
      onOpenNote={noop}
      registerRow={noop}
    />,
  );

const renderDetail = (note: Note, active = true) =>
  renderToStaticMarkup(
    <NoteDetail note={note} active={active} backRef={createRef<HTMLButtonElement>()} onBack={noop} onTransitionEnd={noop} />,
  );

const sample: Note = {
  id: "s",
  title: "Sample title",
  categoryId: "projects",
  date: "Sep 2025",
  preview: "pv",
  body: ["First paragraph.", "Second paragraph."],
};

const rowsOf = (html: string) =>
  [...html.matchAll(/<li[^>]*><button type="button"[^>]*>(.*?)<\/button><\/li>/g)].map((m) => m[1] ?? "");
const gymNote = academyToNote(BJJ_ACADEMIES[0] ?? (() => { throw new Error("BJJ_ACADEMIES is empty"); })());

describe("NotesApp (closed)", () => {
  const html = renderToStaticMarkup(
    <NotesApp app={{ id: "notes", name: "Notes", icon: "/phone/notes.jpg" }} slot={getSlot(NOTES_SLOT_ID)} />,
  );

  it("shows an Open Notes button that is collapsed", () => {
    expect(html).toMatch(/<button[^>]*aria-label="Open Notes"/);
    expect(html).toMatch(/aria-expanded="false"/);
    expect(html).toMatch(/aria-haspopup="dialog"/);
  });

  it("does not render the pages until opened", () => {
    expect(html).not.toContain("Notes list");
    expect(html).not.toContain("BeyondSight");
  });
});

describe("NotesList", () => {
  const html = renderList();

  it("has the hidden h1 with the count", () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>([^<]*)<\/h1>/);
    expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe(`Notes, ${noteCountLabel(NOTES.length).toLowerCase()}`);
  });

  it("shows the visible count label", () => {
    expect(textOf(html)).toContain(noteCountLabel(NOTES.length));
  });

  it("has three h2 category headers in order", () => {
    const headings = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual(["Projects", "BJJ", "Experimentation"]);
  });

  it("labels each section by its heading", () => {
    expect(html).toContain('aria-labelledby="notes-category-projects"');
    expect(html).toContain('id="notes-category-projects"');
  });

  it("renders each note as a button with title, date and preview", () => {
    const rows = [...html.matchAll(/<li[^>]*><button type="button"[^>]*>(.*?)<\/button><\/li>/g)].map((m) => textOf(m[1] ?? "").trim());
    expect(rows).toHaveLength(NOTES.length);
    expect(rows[0]).toContain("BeyondSight");
    expect(rows[0]).toContain("Sep 2025");
    expect(rows[0]).toContain("Post coming soon");
    expect(rows[1]).toContain("BJJ");
    expect(rows[rows.length - 1]).toContain("ML");
  });

  it("renders a dateless gym row with title and preview but no date span or leading separator", () => {
    const row = rowsOf(html).find((r) => r.includes(gymNote.title)) ?? "";
    expect(row).toContain(gymNote.title);
    expect(row).toContain(gymNote.preview);
    expect(row).not.toContain("rowDate");
    expect(row).not.toContain(">. <");
    const spans = [...row.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(spans).toEqual([gymNote.title, gymNote.preview]);
    expect(textOf(row).trim().startsWith(".")).toBe(false);
  });

  it("keeps date, separator and preview on a dated row", () => {
    const row = rowsOf(html)[0] ?? "";
    expect(row).toContain("rowDate");
    expect(row).toContain(">. </span>");
    expect(textOf(row)).toMatch(/BeyondSight\s+Sep 2025\s+\.\s+Post coming soon/);
  });

  it("lists one row per academy under BJJ", () => {
    const gymRows = rowsOf(html).filter((r) => BJJ_ACADEMIES.some((a) => r.includes(`>${a.name}</span>`)));
    expect(gymRows).toHaveLength(BJJ_ACADEMIES.length);
  });

  it("offers Back to Home Screen", () => {
    expect(html).toContain('aria-label="Back to Home Screen"');
  });

  it("marks the decorative ellipsis and title block aria-hidden", () => {
    expect(html).toMatch(/<span class="[^"]*"[^>]*aria-hidden="true"[^>]*><svg/);
    expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*><span[^>]*>Notes<\/span><span[^>]*>([^<]*)<\/span>/);
    expect(html).toContain(`>${noteCountLabel(NOTES.length)}</span>`);
  });

  it("is reachable when not covered", () => {
    expect(html).not.toMatch(/<div[^>]*inert/);
  });

  it("is inert and hidden from assistive tech when covered by the detail", () => {
    const covered = renderList(true);
    expect(covered).toMatch(/aria-hidden="true"/);
    expect(covered).toMatch(/inert/);
  });
});

describe("NoteDetail", () => {
  it("shows date, one h1 title, and body paragraphs in order", () => {
    const html = renderDetail(sample);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Sample title<\/h1>/);
    expect(html.indexOf("Sep 2025")).toBeLessThan(html.indexOf("<h1"));
    const paragraphs = [...html.matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]);
    expect(paragraphs).toContain("First paragraph.");
    expect(paragraphs).toContain("Second paragraph.");
    expect(html.indexOf("First paragraph.")).toBeLessThan(html.indexOf("Second paragraph."));
  });

  it("has a Back control labelled to Notes", () => {
    const html = renderDetail(sample);
    expect(html).toMatch(/<button[^>]*aria-label="Back to Notes"/);
    expect(textOf(html)).toContain("Notes");
  });

  it("labels the scroll region with the note title", () => {
    expect(renderDetail(sample)).toMatch(/role="region"[^>]*aria-label="Sample title"/);
  });

  it("uses <time dateTime> for an ISO date and a paragraph otherwise", () => {
    expect(renderDetail({ ...sample, date: "2026-11-10" })).toContain('<time class="');
    expect(renderDetail({ ...sample, date: "2026-11-10" })).toContain('dateTime="2026-11-10"');
    expect(renderDetail(sample)).not.toContain("<time");
  });

  it("renders a gym note with no date element and the no-date title modifier", () => {
    const html = renderDetail(gymNote);
    expect(html).not.toContain("<time");
    expect(html).not.toContain("detailDate");
    expect(html).toMatch(/<h1 class="[^"]*detailTitleNoDate[^"]*">/);
    expect(html).toContain(`>${gymNote.title}</h1>`);
  });

  it("renders a dated note with its date element and without the no-date modifier", () => {
    const dated = renderDetail(sample);
    expect(dated).toContain("detailDate");
    expect(dated).toContain(">Sep 2025</p>");
    expect(dated).not.toContain("detailTitleNoDate");
    const iso = renderDetail({ ...sample, date: "2026-11-10" });
    expect(iso).toContain("<time");
    expect(iso).not.toContain("detailTitleNoDate");
  });

  it("renders body text as escaped text, not HTML", () => {
    const html = renderDetail({ ...sample, body: ["<b>bold</b>"] });
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt;");
  });

  it("is inert and aria-hidden when not active", () => {
    const html = renderDetail(sample, false);
    expect(html).toMatch(/aria-hidden="true"/);
    expect(html).toMatch(/inert/);
  });

  it("renders for every real note", () => {
    for (const { notes } of groupNotes()) {
      for (const n of notes) expect(renderDetail(n)).toContain(`>${n.title}</h1>`);
    }
  });
});

describe("NotesPages", () => {
  const props = { groups: groupNotes(), listBackRef: createRef<HTMLButtonElement>(), onOpenNote: noop, onBackToList: noop, onClose: noop };

  it("shows only the list on the list view", () => {
    const html = renderToStaticMarkup(<NotesPages {...props} nav={{ view: "list", slug: null }} />);
    expect(html).toContain('data-view="list"');
    expect(html).not.toContain('aria-label="Back to Notes"');
  });

  it("mounts only the list on first render even if nav asks for a detail (detail mounts via effects)", () => {
    const html = renderToStaticMarkup(<NotesPages {...props} nav={{ view: "detail", slug: "bjj-chesswood" }} />);
    expect(html).toContain('data-view="list"');
  });
});
