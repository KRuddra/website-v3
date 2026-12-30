import { sanitiseText } from "@/lib/sanitiseText";
import type { VisitorLocation } from "@/types/weather";

export const DEFAULT_LOCATION: VisitorLocation = {
  city: "Waterloo",
  latitude: 43.5,
  longitude: -80.5,
  country: "CA",
  source: "default",
};

const MAX_RAW_CITY_LENGTH = 200;
const MAX_CITY_CODE_POINTS = 40;

const CITY_CHARACTERS = /^[\p{L}\p{M}\p{N} .'’-]+$/u;
const HAS_LETTER = /\p{L}/u;
const COORDINATE = /^-?\d{1,3}(\.\d{1,10})?$/;
const COUNTRY = /^[A-Za-z]{2}$/;

/** `decodeURIComponent` that reports bad escapes as null instead of throwing. */
function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    // A malformed escape means the header is garbage; the caller treats it as invalid.
    return null;
  }
}

function truncateCity(city: string): string {
  const points = Array.from(city);
  if (points.length <= MAX_CITY_CODE_POINTS) return city;
  return `${points.slice(0, MAX_CITY_CODE_POINTS - 1).join("")}…`;
}

/** Decoded, sanitised, validated and length-capped city, or null. */
export function parseCity(raw: string | null): string | null {
  if (raw === null || raw.length > MAX_RAW_CITY_LENGTH) return null;
  const decoded = safeDecode(raw);
  if (decoded === null) return null;
  const city = sanitiseText(decoded);
  if (city === "" || !CITY_CHARACTERS.test(city) || !HAS_LETTER.test(city)) return null;
  return truncateCity(city);
}

/** Rounds to one decimal (about 11 km) and normalises -0 to 0. */
export function roundCoordinate(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function parseBoundedNumber(raw: string | null, limit: number): number | null {
  if (raw === null || !COORDINATE.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || Math.abs(value) > limit) return null;
  return value;
}

export function parseCountry(raw: string | null): string | null {
  if (raw === null || !COUNTRY.test(raw)) return null;
  return raw.toUpperCase();
}

/**
 * Reads the Vercel geolocation headers. All-or-nothing: any missing or invalid
 * piece yields null so the caller uses the default, never a mix. Never throws.
 */
export function parseVisitorLocation(headers: Headers): VisitorLocation | null {
  const city = parseCity(headers.get("x-vercel-ip-city"));
  const latitude = parseBoundedNumber(headers.get("x-vercel-ip-latitude"), 90);
  const longitude = parseBoundedNumber(headers.get("x-vercel-ip-longitude"), 180);
  const country = parseCountry(headers.get("x-vercel-ip-country"));
  if (city === null || latitude === null || longitude === null || country === null) return null;
  // Exactly (0, 0) is how a failed lookup is commonly reported.
  if (latitude === 0 && longitude === 0) return null;

  return {
    city,
    latitude: roundCoordinate(latitude),
    longitude: roundCoordinate(longitude),
    country,
    source: "headers",
  };
}
