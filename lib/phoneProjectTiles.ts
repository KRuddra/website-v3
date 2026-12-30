import type { Project } from "@/types";

export interface ProjectTile {
  name: string;
  summary: string;
  /** The project's GitHub repository, or its first other link if it has none. */
  href: string;
  tags: string[];
  /** CSS aspect-ratio of the tile's box, e.g. "4 / 3". Varied, so the columns have uneven heights. */
  aspectRatio: string;
}

/** Raised when a project cannot be shown as a tile (no box assigned, or no link to open). */
export class ProjectTileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectTileError";
  }
}

export const TILE_COLUMNS = 3;

/** Chips shown over a tile's picture; more would cover it. */
export const MAX_TILE_TAGS = 2;

/**
 * The projects shown, and the shape of each one's box. The data has no field for this, so the
 * presentational choice lives here; the ratios are the design's (the old pictures' crops).
 */
const TILE_SHAPES: Readonly<Record<string, string>> = {
  LawRAG: "1 / 1",
  "FATELESS Studios": "3 / 4",
  BeyondSight: "4 / 5",
  IntroSpectacle: "4 / 3",
  Symbiote: "4 / 3",
  "NextImage AI": "1 / 1",
};

// A tile opens the source on GitHub; a demo only if there is no repository, and any other link last.
const LINK_PRIORITY = ["github", "demo"];

function priorityOf(label: string): number {
  const index = LINK_PRIORITY.indexOf(label.toLowerCase());
  return index === -1 ? LINK_PRIORITY.length : index;
}

export function primaryTileHref(project: Project): string {
  const [first] = [...project.links].sort((a, b) => priorityOf(a.label) - priorityOf(b.label));
  if (!first) throw new ProjectTileError(`Project "${project.name}" has no link`);
  return first.href;
}

function toTile(project: Project, aspectRatio: string): ProjectTile {
  return {
    name: project.name,
    summary: project.summary,
    href: primaryTileHref(project),
    tags: project.tags.slice(0, MAX_TILE_TAGS),
    aspectRatio,
  };
}

/** The projects that have a box assigned, in the data's order (newest first). */
export function buildProjectTiles(projects: readonly Project[]): ProjectTile[] {
  const tiles: ProjectTile[] = [];
  for (const project of projects) {
    const aspectRatio = TILE_SHAPES[project.name];
    if (aspectRatio) tiles.push(toTile(project, aspectRatio));
  }
  const expected = Object.keys(TILE_SHAPES).length;
  if (tiles.length !== expected) {
    throw new ProjectTileError(`Expected ${expected} projects, found ${tiles.length}`);
  }
  return tiles;
}

/** Deals items into `count` columns one at a time: 0 1 2 / 3 4 5 becomes [0 3] [1 4] [2 5]. */
export function splitIntoColumns<T>(items: readonly T[], count: number): T[][] {
  const columns: T[][] = Array.from({ length: count }, () => []);
  items.forEach((item, index) => {
    columns[index % count]?.push(item);
  });
  return columns;
}
