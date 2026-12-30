/** One academy in the myBJJ screen's "My academies" list. */
export interface BjjAcademy {
  id: string;
  name: string;
  city: string;
  /** The academy's website: an https URL, opened in a new tab. */
  url: string;
  /** Path under /public. */
  icon: string;
  /** Shown with an "Upcoming" pill: a gym he has not started at yet. */
  upcoming?: boolean;
}

/** The belt colours the profile card can draw. */
export type BjjBeltColor = "white";

export interface BjjBelt {
  color: BjjBeltColor;
  /** Whole number, 0 to 4. */
  stripes: number;
}

/** The person shown on the myBJJ profile card. */
export interface BjjProfile {
  name: string;
  age: number;
  belt: BjjBelt;
}

/** One white stripe on the belt's black bar, in percent of the bar's width. */
export interface BeltStripe {
  left: number;
  width: number;
}
