/** The only module allowed to read process.env. */

// Ape keys are plain printable ASCII. Anything else (a stray newline from a bad
// paste, a zero-width space) would make fetch throw a header error that echoes
// the value back, so such keys are treated as absent rather than sent.
const PRINTABLE_ASCII = /^[\x21-\x7E]+$/;

export function isPrintableAscii(value: string): boolean {
  return PRINTABLE_ASCII.test(value);
}

function cleanSecret(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed || !isPrintableAscii(trimmed)) return undefined;
  return trimmed;
}

export function getMonkeytypeApiKey(): string | undefined {
  return cleanSecret(process.env.MONKEYTYPE_API_KEY);
}

/** Token for the GitHub contribution calendar. Optional: without it the GitHub widget shows an empty grid. */
export function getGithubToken(): string | undefined {
  return cleanSecret(process.env.GITHUB_CONTRIBUTIONS_TOKEN);
}

/** Gemini API key for the in-phone Claude chat (POST /api/claude/chat). Server-only and optional: without it the chat answers with its scripted fallback. */
export function getGeminiApiKey(): string | undefined {
  return cleanSecret(process.env.GEMINI_API_KEY);
}

/** Supabase project URL (`SUPABASE_URL`) for the guestbook. Server-only. Must be an https URL; returns its origin, so a pasted path is dropped. */
export function getSupabaseUrl(): string | undefined {
  const raw = process.env.SUPABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.origin : undefined;
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

/** Supabase SECRET key (`SUPABASE_SECRET_KEY`) for the guestbook. Server-only: it bypasses row level security. */
export function getSupabaseSecretKey(): string | undefined {
  return cleanSecret(process.env.SUPABASE_SECRET_KEY);
}

export interface SpotifyCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

/** All three Spotify values must be present and printable ASCII, otherwise the feature is off. */
export function getSpotifyCredentials(): SpotifyCredentials | undefined {
  const clientId = cleanSecret(process.env.SPOTIFY_CLIENT_ID);
  const clientSecret = cleanSecret(process.env.SPOTIFY_CLIENT_SECRET);
  const refreshToken = cleanSecret(process.env.SPOTIFY_REFRESH_TOKEN);
  if (!clientId || !clientSecret || !refreshToken) return undefined;
  return { clientId, clientSecret, refreshToken };
}

/**
 * True when GOOGLE_GENAI_DEBUG is defined at all. The Google SDK then logs every request header (including
 * the API key), the body and the response, so the chat route stays off while it is set.
 */
export function isGenAiDebugEnabled(): boolean {
  return process.env.GOOGLE_GENAI_DEBUG !== undefined;
}

/** Vercel sets `VERCEL=1` on every deployment; it is the only place the geolocation headers can be trusted. */
export function isRunningOnVercel(): boolean {
  return process.env.VERCEL === "1";
}

/**
 * Development-only override (`WEATHER_TRUST_GEO_HEADERS=1`) so the header path can be
 * tried locally. Never set it on a public deployment: any client could then forge its location.
 */
export function isGeoHeaderOverrideEnabled(): boolean {
  return process.env.WEATHER_TRUST_GEO_HEADERS === "1";
}

/** Whether `x-vercel-ip-*` headers may be believed: on Vercel, or with the development override. */
export function shouldTrustGeoHeaders(): boolean {
  return isRunningOnVercel() || isGeoHeaderOverrideEnabled();
}

/**
 * Browser key for the Maps JavaScript API (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`). Public by design:
 * `app/phone/page.tsx` reads it here and passes it to the client as a prop. Optional: without it the
 * Maps screen shows the place list and a sketch map and never contacts Google.
 */
export function getGoogleMapsApiKey(): string | undefined {
  return cleanSecret(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
}

/** Optional Cloud map ID (`NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`). When set, pins are advanced markers. */
export function getGoogleMapsMapId(): string | undefined {
  return cleanSecret(process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID);
}
