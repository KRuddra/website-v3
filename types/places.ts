export type PlaceCategory = "coop" | "school" | "living";

/** How exact a place's coordinates are. Living places must be `city`: no home addresses. */
export type PlacePrecision = "city" | "campus" | "office";

export interface Place {
  /** Unique, kebab-case. Used as a React key and a DOM hook. */
  id: string;
  name: string;
  category: PlaceCategory;
  /** Shown in place of the category's name on this place's row, e.g. "Co-founder". Filtering and the pin still use `category`. */
  roleLabel?: string;
  /** Display text, e.g. "Vancouver, BC". */
  city: string;
  lat: number;
  lng: number;
  /** The one line shown under the name, e.g. "Software Engineer". */
  role: string;
  /** Display text, never parsed: "Winter 2025", "Sep 2021 – Jun 2025". Absent for a place with no dates. */
  period?: string;
  /** Site-relative path of the place's own mark (under /phone/), shown on its pin and row. No logo: the category glyph is used. */
  logo?: string;
  /** One line, shown when the place is open. */
  detail?: string;
  /** True for a placeholder the owner has not confirmed. Never shown in the UI. */
  draft?: boolean;
  precision: PlacePrecision;
}

export type PlaceFilter = "all" | PlaceCategory;

export interface GeoBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** What the last state change was, so the live region can announce it once. */
export type MapsViewEvent = "none" | "filter" | "select" | "clear";

export interface MapsViewState {
  filter: PlaceFilter;
  selectedId: string | null;
  event: MapsViewEvent;
}

export type MapsViewAction =
  | { type: "setFilter"; filter: PlaceFilter }
  | { type: "toggleSelect"; id: string }
  | { type: "select"; id: string }
  | { type: "clearSelection" }
  | { type: "acknowledge" };
