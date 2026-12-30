import type { Place, PlaceCategory } from "@/types/places";

/** Raised when the places data is malformed. */
export class MapsDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MapsDataError";
  }
}

export const PLACE_CATEGORIES: readonly PlaceCategory[] = ["coop", "school", "living"];

function assertText(place: Place, field: "name" | "city" | "role"): void {
  if (typeof place[field] !== "string" || place[field].trim() === "") throw new MapsDataError(`Place "${place.id}" has an empty ${field}`);
}

function assertPeriod(place: Place): void {
  if (place.period !== undefined && place.period.trim() === "") throw new MapsDataError(`Place "${place.id}" has an empty period`);
}

function assertCoordinate(place: Place, field: "lat" | "lng", limit: number): void {
  const value = place[field];
  if (!Number.isFinite(value) || Math.abs(value) > limit) {
    throw new MapsDataError(`Place "${place.id}" has an invalid ${field}: ${value}`);
  }
}

// Privacy rule, enforced in code: a place where he lives is only ever a city.
function assertLivingIsCityLevel(place: Place): void {
  if (place.category === "living" && place.precision !== "city") {
    throw new MapsDataError(`Place "${place.id}" is a living place and must have city precision`);
  }
}

/** Two decimal places is about 1 km: a living place can never be pinned closer than a city. */
const LIVING_MAX_DECIMALS = 2;

function hasAtMostDecimals(value: number, decimals: number): boolean {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale === value;
}

function assertLivingIsCoarse(place: Place): void {
  if (place.category !== "living") return;
  if (!hasAtMostDecimals(place.lat, LIVING_MAX_DECIMALS) || !hasAtMostDecimals(place.lng, LIVING_MAX_DECIMALS)) {
    throw new MapsDataError(`Place "${place.id}" is a living place and its coordinates must have at most 2 decimal places`);
  }
}

/** Logos are bundled files under /phone/: never an external URL, and never a path that climbs out of that folder. */
const LOGO_PREFIX = "/phone/";

function assertLogo(place: Place): void {
  if (place.logo === undefined) return;
  if (!place.logo.startsWith(LOGO_PREFIX) || place.logo.split("/").includes("..")) {
    throw new MapsDataError(`Place "${place.id}" has an invalid logo "${place.logo}": it must be a path under ${LOGO_PREFIX}`);
  }
}

function assertPlace(place: Place): void {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(place.id)) throw new MapsDataError(`Place id "${place.id}" must be kebab-case`);
  if (!PLACE_CATEGORIES.includes(place.category)) {
    throw new MapsDataError(`Place "${place.id}" has an unknown category "${place.category}"`);
  }
  assertText(place, "name");
  assertText(place, "city");
  assertText(place, "role");
  assertPeriod(place);
  assertCoordinate(place, "lat", 90);
  assertCoordinate(place, "lng", 180);
  assertLivingIsCityLevel(place);
  assertLivingIsCoarse(place);
  assertLogo(place);
}

// Ids are React keys, so they must be unique.
function assertUniqueIds(places: readonly Place[]): void {
  const seen = new Set<string>();
  for (const place of places) {
    if (seen.has(place.id)) throw new MapsDataError(`Duplicate place id "${place.id}"`);
    seen.add(place.id);
  }
}

/** Returns the places unchanged once every field, id and the living-place rule check out. */
export function validatePlaces(places: readonly Place[]): readonly Place[] {
  for (const place of places) assertPlace(place);
  assertUniqueIds(places);
  return places;
}

/*
 * The owner chose these three places and where each pin sits (2026-11-30). The period and detail text
 * is still seeded from lib/linkedinProfile.ts and unconfirmed, so every entry keeps `draft: true`.
 * The UI never shows the flag.
 *
 * - Work: Amazon sits in downtown Vancouver, at the office building known as The Post (West Georgia
 *   St). Essos is pinned on the Banksy Museum in New York (277 Canal St), as the owner asked. Both
 *   coordinates are approximate, from memory, not geocoded.
 *   Atelier is at the centre of Miami Beach and is labelled "Co-founder", not "Co-op". BlueDot is in
 *   downtown Toronto beside Union Station (LinkedIn lists it as remote; the owner chose the spot).
 * - Study: University of Waterloo main campus.
 * - Home: Vaughan, near Canada's Wonderland. Rounded to 2 decimals (about 1 km) on purpose:
 *   validatePlaces enforces that for living places, so no home address can be published.
 *
 * Order is the display order: by category (co-op, school, living), newest first within each.
 */
export const PLACES: readonly Place[] = validatePlaces([
  { id: "essos", name: "Essos", category: "coop", city: "New York, NY", lat: 40.7192, lng: -74.0018, logo: "/phone/linkedin/essos.png", role: "Software Engineering Intern", period: "Jan – Apr 2027", draft: true, precision: "office" },
  { id: "amazon", name: "Amazon", category: "coop", city: "Vancouver, BC", lat: 49.2815, lng: -123.1152, logo: "/phone/linkedin/amazon.png", role: "Software Development Engineer", period: "May – Aug 2026", draft: true, precision: "office" },
  { id: "atelier", name: "Atelier", category: "coop", roleLabel: "Co-founder", city: "Miami Beach, FL", lat: 25.7907, lng: -80.13, logo: "/phone/linkedin/atelier.png", role: "Co-founder", period: "Dec 2025 – Apr 2026", detail: "Telora fellowship, backed by YC alum", draft: true, precision: "city" },
  { id: "bluedot", name: "BlueDot", category: "coop", city: "Toronto, ON", lat: 43.646, lng: -79.38, logo: "/phone/linkedin/bluedot.png", role: "Software and Data Engineer", period: "May – Nov 2025", draft: true, precision: "office" },
  { id: "uwaterloo", name: "University of Waterloo", category: "school", city: "Waterloo, ON", lat: 43.4723, lng: -80.5449, logo: "/phone/linkedin/uwaterloo.png", role: "Bachelors of Computer Science", period: "2024 – Apr 2028", draft: true, precision: "campus" },
  { id: "living-vaughan", name: "Home", category: "living", city: "Vaughan, ON", lat: 43.84, lng: -79.54, role: "Vaughan, ON", draft: true, precision: "city" },
]);
