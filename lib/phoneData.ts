import { bio, socialLinks } from "@/lib/data";
import { DISCORD_PROFILE } from "@/lib/discordProfile";
import { INSTAGRAM_PROFILE } from "@/lib/instagramProfile";
import { WEATHER } from "@/lib/phoneLayout";
import { PLACEHOLDER_ACCESSIBLE_NAME } from "@/lib/weatherState";
import type {
  PhoneApp,
  PhoneScreen,
  PhoneSocialFolder,
  PhoneSocialLink,
  PhoneTextSegment,
  SpotifyTrack,
  WeatherData,
} from "@/types/phone";

/** Raised when site data needed by the /phone page is missing. */
export class PhoneDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhoneDataError";
  }
}

// Icons shown on the Home Screen, at the versions the design uses.
const ICON_DIR = "/phone/icons";
const HOME_ICON_DIR = `${ICON_DIR}/home`;

function app(id: string, name: string, icon: string): PhoneApp {
  return { id, name, icon };
}

/** Apps on the grid; each id matches a slot id in `HOME_SLOTS`. */
export const PHONE_APPS: PhoneApp[] = [
  app("notes", "Notes", `${HOME_ICON_DIR}/notes.jpg`),
  app("mybjj", "myBJJ", `${ICON_DIR}/mybjj.jpg`),
  app("monkeytype", "Monkeytype", `${ICON_DIR}/monkeytype.png`),
];

export const PHONE_DOCK: PhoneApp[] = [
  app("claude", "Claude", `${HOME_ICON_DIR}/claude.jpg`),
  app("safari", "Safari", `${HOME_ICON_DIR}/safari.jpg`),
  app("maps", "Google Maps", `${HOME_ICON_DIR}/maps.jpg`),
];

const SOCIAL_FOLDER_TITLE = "Social Networking";

/** LinkedIn, Discord and Instagram open in-phone screens; each `href` is the fallback profile link. */
export const PHONE_SOCIAL_FOLDER: PhoneSocialFolder = {
  id: "folder-social",
  title: SOCIAL_FOLDER_TITLE,
  label: "Social",
  apps: [
    { id: "linkedin", name: "LinkedIn", icon: `${ICON_DIR}/linkedin.jpg`, href: linkFor("LinkedIn"), screen: "linkedin" },
    { id: "discord", name: "Discord", icon: `${ICON_DIR}/discord.jpg`, href: DISCORD_PROFILE.profileUrl, screen: "discord" },
    { id: "instagram", name: "Instagram", icon: `${ICON_DIR}/instagram.jpg`, href: INSTAGRAM_PROFILE.profileUrl, screen: "instagram" },
  ],
};

const WEATHER_DASH = "--";
const WEATHER_DASH_TEMPERATURE = `${WEATHER_DASH}\u00B0`;

/**
 * Server-rendered and first client state of the Weather widget, and what it shows
 * whenever weather is unavailable. Dashes, not a sample city: a made-up reading
 * must never pass for the visitor's own.
 */
export const PHONE_WEATHER: WeatherData = {
  status: "placeholder",
  isDay: true,
  city: WEATHER_DASH,
  source: null,
  temperature: WEATHER_DASH_TEMPERATURE,
  condition: "Weather",
  conditionGlyph: null,
  range: `H:${WEATHER_DASH_TEMPERATURE} L:${WEATHER_DASH_TEMPERATURE}`,
  hours: Array.from({ length: WEATHER.strip.columns }, () => ({
    label: WEATHER_DASH,
    glyph: null,
    temperature: WEATHER_DASH_TEMPERATURE,
  })),
  accessibleName: PLACEHOLDER_ACCESSIBLE_NAME,
};

/** Server-rendered and first client state of the Spotify widget, until live data arrives. */
export const PHONE_SPOTIFY_PLACEHOLDER: SpotifyTrack = {
  title: "Spotify",
  artists: ["Unavailable"],
  status: "unavailable",
};

export const PHONE_SCREEN: PhoneScreen = {
  apps: PHONE_APPS,
  socialFolder: PHONE_SOCIAL_FOLDER,
  dock: PHONE_DOCK,
  weather: PHONE_WEATHER,
  spotify: PHONE_SPOTIFY_PLACEHOLDER,
};

export const PHONE_NAME = bio.name;

/** Element id of the phone, the target of the "tap around" link. */
export const PHONE_ANCHOR_ID = "home-screen";

/** Link from `lib/data` by label. Throws PhoneDataError when missing. */
export function linkFor(label: string): string {
  const match = socialLinks.find((l) => l.label === label);
  if (!match) throw new PhoneDataError(`Missing social link: ${label}`);
  return match.href;
}

function bioLink(text: string): string {
  const match = bio.intro.find((s) => s.text === text);
  if (!match?.href) throw new PhoneDataError(`Missing bio link: ${text}`);
  return match.href;
}

export const PHONE_PARAGRAPHS: PhoneTextSegment[][] = [
  [
    { text: "I'm a computer science student at the " },
    { text: "University of Waterloo", href: bioLink("University of Waterloo") },
    { text: ", and from January to April 2027 I'm a software engineering intern at " },
    { text: "Essos", href: bioLink("Essos") },
    { text: "." },
  ],
  [
    { text: "I've interned at Amazon this summer where I worked on Arbor, built data pipelines at BlueDot and co-founded Atelier." },
  ],
  [
    { text: "Feel free to " },
    { text: "tap around", href: `#${PHONE_ANCHOR_ID}`, shakesPhone: true },
    { text: " or " },
    { text: "get in touch", href: linkFor("Email") },
    { text: " and thanks for stopping by." },
  ],
];

/** Profile the GitHub widget links to. */
export const PHONE_GITHUB_URL = linkFor("GitHub");

export const PHONE_SOCIALS: PhoneSocialLink[] = [
  { label: "GitHub", href: PHONE_GITHUB_URL },
  { label: "LinkedIn", href: linkFor("LinkedIn") },
  { label: "Email", href: linkFor("Email") },
];
