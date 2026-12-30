import type { BjjAcademy } from "@/types/bjj";

/** Raised when the myBJJ academy data is malformed. */
export class BjjDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BjjDataError";
  }
}

const ICON_DIR = "/phone/mybjj/";

function assertHttpsUrl(academy: BjjAcademy): void {
  let protocol: string;
  try {
    protocol = new URL(academy.url).protocol;
  } catch {
    throw new BjjDataError(`Academy "${academy.id}" has an invalid URL: ${academy.url}`);
  }
  if (protocol !== "https:") throw new BjjDataError(`Academy "${academy.id}" must link to an https URL`);
}

function assertIcon(academy: BjjAcademy): void {
  if (!academy.icon.startsWith(ICON_DIR)) {
    throw new BjjDataError(`Academy "${academy.id}" icon must be under ${ICON_DIR}`);
  }
}

// At most one: once he starts at the upcoming academy, dropping its flag leaves none, which is fine.
function assertAtMostOneUpcoming(academies: readonly BjjAcademy[]): void {
  const count = academies.filter((academy) => academy.upcoming).length;
  if (count > 1) throw new BjjDataError(`Expected at most one upcoming academy, found ${count}`);
}

// Ids are React keys, so they must be unique.
function assertUniqueIds(academies: readonly BjjAcademy[]): void {
  const seen = new Set<string>();
  for (const academy of academies) {
    if (seen.has(academy.id)) throw new BjjDataError(`Duplicate academy id "${academy.id}"`);
    seen.add(academy.id);
  }
}

/** Returns the academies unchanged once every URL, icon, id and the upcoming flag check out. */
export function validateAcademies(academies: readonly BjjAcademy[]): readonly BjjAcademy[] {
  for (const academy of academies) {
    assertHttpsUrl(academy);
    assertIcon(academy);
  }
  assertUniqueIds(academies);
  assertAtMostOneUpcoming(academies);
  return academies;
}

/** In display order. Add an academy here; the screen renders whatever is listed. */
export const BJJ_ACADEMIES: readonly BjjAcademy[] = validateAcademies([
  { id: "chesswood", name: "Chesswood BJJ", city: "Toronto", url: "https://chesswoodbjj.com/", icon: `${ICON_DIR}toronto.png` },
  { id: "lions-mma", name: "Lions MMA", city: "Vancouver", url: "https://www.lionsmma.ca/", icon: `${ICON_DIR}vancouver.png` },
  { id: "the-lab", name: "The Lab Jiu Jitsu", city: "Waterloo", url: "https://labjiujitsu.com/", icon: `${ICON_DIR}waterloo.png` },
  {
    id: "masterskya-hq",
    name: "Masterskya HQ",
    city: "New York City",
    url: "https://masterskya.com/masterskya-hq-nyc/",
    icon: `${ICON_DIR}nyc.png`,
    upcoming: true,
  },
]);
