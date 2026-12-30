import type { ExperienceItem } from "@/types";

export interface WorkTile {
  company: string;
  role: string;
  dates: string;
  description: string;
  /** The company's site, when the data has one: the tile is a link only then. */
  href?: string;
  /** A square logo under `public/`, or none: the tile then shows the company's initial. */
  logo?: string;
  /**
   * CSS background for the logo's picture box, only for a logo with a transparent background. A
   * logo on its own flat colour needs none: the box is painted from the logo file itself (WorkTiles.tsx).
   */
  plate?: string;
  /** First letter of the company, for the tile without a logo. */
  initial: string;
  /** City, when the resume gives one. */
  location?: string;
  /** Tools used in the role; empty when the resume lists none. */
  stack: string[];
  /** The resume's bullet points for the role; empty when it is not on the resume (the description stands in). */
  highlights: string[];
}

/** Raised when a job cannot be shown as a tile (a logo assigned to a company the data does not have). */
export class WorkTileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkTileError";
  }
}

const LOGO_DIR = "/phone/linkedin";

/**
 * Logo for each company, from the square files the phone's LinkedIn app already uses. The files
 * are only 143px, too small to stretch across a tile, so the tile's picture box takes the logo's
 * background and the logo sits in its middle. The data has no logo field, so this presentational
 * choice lives here. A company without an entry is still shown.
 */
const WORK_LOGOS: Readonly<Record<string, { logo: string; plate?: string }>> = {
  Essos: { logo: `${LOGO_DIR}/essos.png` },
  Amazon: { logo: `${LOGO_DIR}/amazon.png` },
  Atelier: { logo: `${LOGO_DIR}/atelier.png` },
  // BlueDot's logo is a gradient, navy at the top right to teal at the bottom left, which cannot be
  // continued from the file. So the box is drawn with these stops (sampled from it), and the logo
  // is the white wordmark alone, cut out of the same file with a transparent background.
  BlueDot: { logo: `${LOGO_DIR}/bluedot-wordmark.png`, plate: "linear-gradient(205deg, #010068 8%, #0b0076 38%, #197cd1 72%, #08d8c9 100%)" },
  Quetzal: { logo: `${LOGO_DIR}/quetzal.png` },
};

function toTile(job: ExperienceItem): WorkTile {
  return {
    company: job.company,
    role: job.role,
    dates: job.dates,
    description: job.description,
    initial: job.company.trim().charAt(0).toUpperCase(),
    stack: job.stack ?? [],
    highlights: job.highlights ?? [],
    ...(job.location === undefined ? {} : { location: job.location }),
    ...(job.url === undefined ? {} : { href: job.url }),
    ...WORK_LOGOS[job.company],
  };
}

/** Every job as a tile, in the data's order (newest first). */
export function buildWorkTiles(jobs: readonly ExperienceItem[]): WorkTile[] {
  const companies = new Set(jobs.map((job) => job.company));
  for (const company of Object.keys(WORK_LOGOS)) {
    // A renamed company would silently lose its logo: fail loudly instead.
    if (!companies.has(company)) throw new WorkTileError(`A logo is assigned to "${company}", which is not in the experience data`);
  }
  return jobs.map(toTile);
}
