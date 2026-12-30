import type { LocationSource, WeatherGlyph } from "@/types/weather";

/** Axis-aligned box in CSS px. Coordinates are relative to the box's positioned parent. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PhoneApp {
  id: string;
  /** Visible name, also used as the image alt text. */
  name: string;
  /** Path under /public. */
  icon: string;
}

/** In-phone app screens that a Social folder item can open. */
export type AppScreenId = "linkedin" | "discord" | "instagram";

/** An item in the Social folder. Without an `href` it is shown but not a link. */
export interface PhoneSocialApp {
  id: string;
  name: string;
  /** Path under /public. */
  icon: string;
  href?: string;
  /** Opens an in-phone screen instead of following `href`, which stays as the fallback. */
  screen?: AppScreenId;
}

export interface PhoneSocialFolder {
  id: string;
  /** Title of the open folder, also the dialog's accessible name. */
  title: string;
  /** Short label under the closed tile. */
  label: string;
  apps: PhoneSocialApp[];
}

export type SlotKind = "wideWidget" | "squareWidget" | "app" | "folder";

/** A thing on the Home Screen grid. Position and span are in grid-cell units. */
export interface GridSlot {
  id: string;
  kind: SlotKind;
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

/** One column of the hourly strip, as display text. A `null` glyph draws the placeholder bar. */
export interface WeatherHourView {
  label: string;
  glyph: WeatherGlyph | null;
  temperature: string;
}

/**
 * What the Weather widget shows: display strings built from a `WeatherResponse`
 * (see `toWeatherData`), or the dash placeholder. The glyph names and the response
 * itself live in `types/weather.ts`.
 */
export interface WeatherData {
  status: "placeholder" | "live";
  /** Night gradient when false. The placeholder is always day. */
  isDay: boolean;
  city: string;
  /** Where the city came from; `"default"` is the fallback city, not the visitor's. `null` in the placeholder. */
  source: LocationSource | null;
  temperature: string;
  condition: string;
  /** `null` in the placeholder: no glyph in the corner. */
  conditionGlyph: WeatherGlyph | null;
  range: string;
  hours: WeatherHourView[];
  /** Full, untruncated description for assistive technology. */
  accessibleName: string;
}

/** GitHub's five contribution levels, from no activity to the most. */
export type GithubCellLevel = "none" | "low" | "medium" | "high" | "highest";

export interface GithubCell {
  row: number;
  col: number;
  level: GithubCellLevel;
  /** Which corner (if any) gets the large radius. */
  bigCorner?: "top-left" | "top-right" | "bottom-left";
}

export type SpotifyStatus = "playing" | "last-played" | "unavailable";

/** What the Spotify widget shows. `artUrl` and `url` are set only for the two live statuses. */
export interface SpotifyTrack {
  title: string;
  artists: string[];
  artUrl?: string;
  url?: string;
  status: SpotifyStatus;
}

export interface PhoneScreen {
  apps: PhoneApp[];
  socialFolder: PhoneSocialFolder;
  dock: PhoneApp[];
  weather: WeatherData;
  spotify: SpotifyTrack;
}

export interface PhoneTextSegment {
  text: string;
  href?: string;
  /** Hovering this link gives the phone a short shake, inviting a tap. */
  shakesPhone?: boolean;
}

export interface TapTarget {
  id: string;
  rect: Rect;
  /** Dock targets dim to the dock's colour, the rest to the wallpaper's. */
  zone: "screen" | "dock";
}

export interface PhoneSocialLink {
  label: string;
  href: string;
}

// ---- LinkedIn profile screen (display strings; no private or viewer-specific fields) ----

export interface LinkedinRole {
  title: string;
  /** Employment type, e.g. "Internship". */
  type: string;
  dates: string;
}

export interface LinkedinExperience {
  id: string;
  /** Role title, or the company name for a grouped entry. */
  title: string;
  company?: string;
  /** Employment type shown after the company, e.g. "Internship". */
  type?: string;
  dates?: string;
  /** Total tenure of a grouped entry, e.g. "7 mos". */
  duration?: string;
  location: string;
  note?: string;
  /** Shows the green "Present" pill. */
  current?: boolean;
  logo?: string;
  /** Roles of a grouped entry, newest first. */
  roles?: LinkedinRole[];
}

export interface LinkedinEducation {
  id: string;
  school: string;
  detail?: string;
  dates?: string;
  logo?: string;
}

export interface LinkedinCertification {
  id: string;
  name: string;
  issuer: string;
  /** e.g. "Issued Jun 2023" or "Issued Jul 2022 · Expired Jul 2024". */
  issued: string;
  logo?: string;
}

export interface LinkedinProject {
  id: string;
  title: string;
  dates: string;
  /** Path under /public; the cover image's natural size is given for layout. */
  image: string;
  imageWidth: number;
  imageHeight: number;
  award: string;
  description: string;
  skills: string;
}

export interface LinkedinVolunteering {
  id: string;
  role: string;
  organisation: string;
  dates: string;
  cause: string;
  description: string;
  logo?: string;
}

export interface LinkedinSkill {
  name: string;
  /** Where the skill was used; only the first few skills have one. */
  context?: string;
}

export interface LinkedinProfile {
  name: string;
  pronouns: string;
  headline: string;
  school: string;
  location: string;
  connections: string;
  banner: string;
  avatar: string;
  profileUrl: string;
  about: string;
  experience: LinkedinExperience[];
  education: LinkedinEducation[];
  certifications: LinkedinCertification[];
  projects: LinkedinProject[];
  volunteering: LinkedinVolunteering[];
  skills: LinkedinSkill[];
  /** Total skills on the real profile; more than `skills.length`. */
  skillsTotal: number;
}

// ---- Notes blog screen ----

export interface NoteCategory {
  id: string;
  /** Section header in the list. */
  name: string;
}

/** One blog post. `body` is plain paragraphs (no HTML), so it can later come from markdown. */
export interface Note {
  /** URL-safe slug, unique across notes. */
  id: string;
  title: string;
  categoryId: string;
  /** Display text, e.g. "Sep 2025". Omitted for notes with no date, such as gym notes. */
  date?: string;
  /** One line shown under the title in the list. */
  preview: string;
  body: string[];
}

/** A category with the notes that belong to it, in list order. */
export interface NoteGroup {
  category: NoteCategory;
  notes: Note[];
}
