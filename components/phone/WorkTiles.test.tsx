import { existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WorkDetails } from "@/components/phone/WorkDialog";
import { plateStyle, WorkTiles } from "@/components/phone/WorkTiles";
import { experience } from "@/lib/data";
import { buildWorkTiles, WorkTileError } from "@/lib/phoneWorkTiles";

const tiles = buildWorkTiles(experience);
const html = renderToStaticMarkup(<WorkTiles tiles={tiles} />);

describe("buildWorkTiles", () => {
  it("keeps every job, in the data's order", () => {
    expect(tiles.map((t) => t.company)).toEqual(experience.map((job) => job.company));
  });

  it("points every logo at a file that exists in public/", () => {
    const logos = tiles.flatMap((t) => (t.logo === undefined ? [] : [t.logo]));
    expect(logos.length).toBeGreaterThan(0);
    for (const logo of logos) expect(existsSync(path.join(process.cwd(), "public", logo)), logo).toBe(true);
  });

  it("paints a flat logo's picture box from the logo file, and a gradient logo's from its own gradient", () => {
    const plates = html.match(/<span class="[^"]*workPlate[^"]*"[^>]*>/g) ?? [];
    expect(plates).toHaveLength(tiles.length);
    for (const t of tiles.filter((tile) => tile.logo !== undefined && tile.plate === undefined)) {
      expect(html).toContain(`background-image:url(${t.logo})`);
    }
    for (const t of tiles.filter((tile) => tile.plate !== undefined)) expect(t.plate).toMatch(/^linear-gradient\(/);
    expect(tiles.filter((tile) => tile.logo === undefined && tile.plate !== undefined)).toEqual([]);
  });

  it("gives a job without a logo its company's initial", () => {
    const [tile] = buildWorkTiles([{ role: "Intern", company: " acme", dates: "2020", description: "Work." }, ...experience]);
    expect(tile?.logo).toBeUndefined();
    expect(tile?.initial).toBe("A");
  });

  it("throws when a logo's company is missing from the data", () => {
    expect(() => buildWorkTiles(experience.slice(1))).toThrow(WorkTileError);
  });
});

describe("WorkTiles", () => {
  it("is a labelled section showing each job's company, role, dates and description", () => {
    expect(html).toMatch(/^<section aria-label="Work"/);
    for (const job of experience) {
      for (const text of [job.company, job.dates]) expect(html).toContain(text);
    }
    expect(html).toContain(experience[0]?.description.slice(0, 40));
  });

  it("makes every tile a button that opens a window, not a link", () => {
    const buttons = html.match(/<button [^>]*>/g) ?? [];
    expect(buttons).toHaveLength(tiles.length);
    for (const b of buttons) {
      expect(b).toContain('type="button"');
      expect(b).toContain('aria-haspopup="dialog"');
    }
    expect(html).not.toContain("<a ");
  });

  it("puts a 'Click me', hidden from screen readers, in every tile's logo box", () => {
    expect(html.match(/<span class="[^"]*tileCta[^"]*" aria-hidden="true">Click me/g) ?? []).toHaveLength(tiles.length);
  });

  it("renders no window until a tile is clicked", () => {
    expect(html).not.toContain('role="dialog"');
  });

  it("draws each logo at a fixed size, as decoration beside the company's name", () => {
    const images = html.match(/<img [^>]*>/g) ?? [];
    expect(images).toHaveLength(tiles.filter((t) => t.logo !== undefined).length);
    for (const img of images) {
      expect(img).toContain('alt=""');
      expect(img).toContain('width="96"');
      expect(img).toContain('height="96"');
    }
  });

  it("shows an initial, hidden from assistive tech, for a company without a logo", () => {
    const missing = tiles.filter((t) => t.logo === undefined);
    expect(html.match(/<span aria-hidden="true" class="[^"]*workMark[^"]*">[A-Z]<\/span>/g) ?? []).toHaveLength(missing.length);
  });
});

describe("WorkTiles order", () => {
  it("numbers every tile by its place in time, so a narrow page can lay them out in order", () => {
    const byCompany = tiles.map((t, index) => ({ company: t.company, index }));
    for (const { company, index } of byCompany) {
      expect(html).toMatch(new RegExp(`style="--work-order:${index}"[^>]*>(?:(?!--work-order).)*?>${company}<`, "s"));
    }
  });
});

const byCompany = (company: string) => {
  const tile = tiles.find((t) => t.company === company);
  if (!tile) throw new Error(`no tile for ${company}`);
  return tile;
};
const details = (company: string) => {
  const tile = byCompany(company);
  return renderToStaticMarkup(<WorkDetails tile={tile} plate={plateStyle(tile)} titleId="t" />);
};

describe("WorkDetails (the job's window)", () => {
  it("lists every resume bullet for a job on the resume, in order", () => {
    const amazon = byCompany("Amazon");
    expect(amazon.highlights).toHaveLength(4);
    const markup = details("Amazon");
    const points = markup.match(/<li class="[^"]*workDialogPoint[^"]*">[^<]+<\/li>/g) ?? [];
    expect(points).toHaveLength(4);
    expect(points[0]).toContain("Shipped Arbor to production");
  });

  it("titles the window with the company, and shows role, dates, city and tools", () => {
    const markup = details("BlueDot");
    expect(markup).toContain('<h2 id="t"');
    expect(markup).toContain(">BlueDot</h2>");
    expect(markup).toContain("Software Engineer (Intern → Part-time)");
    expect(markup).toContain("May 2025 — Nov 2025 · Toronto, ON");
    for (const tool of ["Python", "Azure", "Selenium", "BeautifulSoup", "Docker"]) expect(markup).toContain(`>${tool}</li>`);
  });

  it("falls back to the description for a job not on the resume", () => {
    const quetzal = byCompany("Quetzal");
    expect(quetzal.highlights).toEqual([]);
    const markup = details("Quetzal");
    expect(markup).toContain(quetzal.description);
    expect(markup).not.toContain("workDialogPoints");
    expect(markup).not.toContain('aria-label="Tools"');
  });

  it("links to the company's site in a new tab only when there is one", () => {
    expect(details("Essos")).toMatch(/<a [^>]*href="https:\/\/www\.essos\.com\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    expect(details("ConneXU")).not.toContain("<a ");
  });

  it("gives every job with highlights the resume's bullets, none empty", () => {
    for (const t of tiles) for (const point of t.highlights) expect(point.trim().length).toBeGreaterThan(20);
    expect(tiles.filter((t) => t.highlights.length > 0).map((t) => t.company)).toEqual(["Essos", "Amazon", "Atelier", "BlueDot"]);
  });
});
