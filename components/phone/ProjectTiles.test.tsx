import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectTiles } from "@/components/phone/ProjectTiles";
import { projects } from "@/lib/data";
import { buildProjectTiles, MAX_TILE_TAGS, ProjectTileError, splitIntoColumns } from "@/lib/phoneProjectTiles";
import type { Project } from "@/types";

const tiles = buildProjectTiles(projects);
const html = renderToStaticMarkup(<ProjectTiles tiles={tiles} />);

describe("ProjectTiles", () => {
  it("renders six links, each opening in a new tab", () => {
    const anchors = html.match(/<a [^>]*>/g) ?? [];
    expect(anchors).toHaveLength(6);
    for (const a of anchors) expect(a).toContain('rel="noopener noreferrer"');
  });

  it("shows no pictures", () => {
    expect(html).not.toContain("<img");
  });

  it("reserves each box's space with the design's aspect ratios", () => {
    expect(tiles.map((t) => t.aspectRatio)).toEqual(["1 / 1", "3 / 4", "4 / 5", "4 / 3", "4 / 3", "1 / 1"]);
    const boxes = html.match(/style="aspect-ratio:\d+ \/ \d+"/g) ?? [];
    expect(boxes).toHaveLength(6);
  });

  it("puts a 'Click me' in every box, hidden from screen readers, which hear where the link goes", () => {
    const ctas = html.match(/<span class="[^"]*tileCta[^"]*" aria-hidden="true">Click me/g) ?? [];
    expect(ctas).toHaveLength(6);
    expect(html.match(/View on GitHub, opens in a new tab/g) ?? []).toHaveLength(6);
  });

  it("renders titles, summaries and tags from the data", () => {
    for (const p of projects) {
      expect(html).toContain(p.name);
      expect(html.replace(/&#x27;/g, "'")).toContain(p.summary);
    }
    expect(tiles.every((t) => t.tags.length > 0 && t.tags.length <= MAX_TILE_TAGS)).toBe(true);
    for (const t of tiles) for (const tag of t.tags) expect(html).toContain(`>${tag}</li>`);
  });

  it("opens each project's GitHub repository, even when it has a demo", () => {
    const hrefs = Object.fromEntries(tiles.map((t) => [t.name, t.href]));
    expect(hrefs["LawRAG"]).toBe("https://github.com/KRuddra/LawRAG");
    expect(hrefs["FATELESS Studios"]).toBe("https://github.com/WhyILived/HTV");
    expect(hrefs["Symbiote"]).toBe("https://github.com/KRuddra/Symbiote");
    for (const t of tiles) expect(new URL(t.href).hostname).toBe("github.com");
  });

  it("falls back to the demo when a project has no GitHub link", () => {
    const noRepo: Project[] = projects.map((p) =>
      p.name === "BeyondSight" ? { ...p, links: p.links.filter((l) => l.label !== "GitHub") } : p,
    );
    const tile = buildProjectTiles(noRepo).find((t) => t.name === "BeyondSight");
    expect(tile?.href).toBe("https://devpost.com/software/beyondsight-589mh7");
    const markup = renderToStaticMarkup(<ProjectTiles tiles={buildProjectTiles(noRepo)} />);
    expect(markup).toContain("Open project, opens in a new tab");
  });

  it("deals tiles into three columns in the design's arrangement", () => {
    const columns = splitIntoColumns(tiles, 3).map((c) => c.map((t) => t.name));
    expect(columns).toEqual([
      ["LawRAG", "IntroSpectacle"],
      ["FATELESS Studios", "Symbiote"],
      ["BeyondSight", "NextImage AI"],
    ]);
  });

  it("throws a ProjectTileError when a project has no link", () => {
    const broken: Project[] = projects.map((p) => (p.name === "LawRAG" ? { ...p, links: [] } : p));
    expect(() => buildProjectTiles(broken)).toThrow(ProjectTileError);
  });

  it("throws a ProjectTileError when a project is missing from the data", () => {
    expect(() => buildProjectTiles(projects.slice(1))).toThrow(ProjectTileError);
  });
});
