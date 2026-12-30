// Pure helpers for scripts/spotify-auth.ts. Deliberately free of "@/" imports and
// of any process.env access so Node can run the script's imports natively.
import { timingSafeEqual } from "node:crypto";

export const SPOTIFY_AUTH_HOST = "127.0.0.1";
export const SPOTIFY_AUTH_PORT = 8888;
export const SPOTIFY_REDIRECT_URI = `http://${SPOTIFY_AUTH_HOST}:${SPOTIFY_AUTH_PORT}/callback`;
export const SPOTIFY_SCOPES = ["user-read-currently-playing", "user-read-recently-played"];

const AUTHORIZE_URL = "https://accounts.spotify.com/authorize";
const PRINTABLE_ASCII = /^[\x21-\x7E]+$/;

export function buildAuthorizeUrl(params: { clientId: string; state: string }): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("scope", SPOTIFY_SCOPES.join(" "));
  url.searchParams.set("redirect_uri", SPOTIFY_REDIRECT_URI);
  url.searchParams.set("state", params.state);
  return url.toString();
}

/** Constant-time comparison; a missing value never matches. */
export function statesMatch(expected: string, received: string | null | undefined): boolean {
  if (!received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function unquote(value: string): string {
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
    return value.slice(1, -1);
  }
  // Unquoted values end at an inline comment.
  const comment = value.search(/\s#/);
  return (comment === -1 ? value : value.slice(0, comment)).trim();
}

/** Parses one `KEY=value` line (optionally `export`-prefixed). Comments and junk give null. */
export function parseEnvLine(line: string): [string, string] | null {
  const trimmed = line.trim();
  if (trimmed === "" || trimmed.startsWith("#")) return null;
  const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
  if (!match) return null;
  const [, key, rawValue] = match;
  if (key === undefined || rawValue === undefined) return null;
  return [key, unquote(rawValue)];
}

export function parseEnvFile(content: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const entry = parseEnvLine(line);
    if (entry) values[entry[0]] = entry[1];
  }
  return values;
}

export interface AuthCredentials {
  clientId: string;
  clientSecret: string;
}

export type AuthCredentialsResult =
  | { ok: true; credentials: AuthCredentials }
  | { ok: false; missing: string[] };

function usable(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !PRINTABLE_ASCII.test(trimmed)) return undefined;
  return trimmed;
}

/** The real environment wins; the .env file only fills in what is missing. */
export function resolveAuthCredentials(
  env: Record<string, string | undefined>,
  fileValues: Record<string, string>,
): AuthCredentialsResult {
  const clientId = usable(env.SPOTIFY_CLIENT_ID) ?? usable(fileValues.SPOTIFY_CLIENT_ID);
  const clientSecret = usable(env.SPOTIFY_CLIENT_SECRET) ?? usable(fileValues.SPOTIFY_CLIENT_SECRET);
  const missing: string[] = [];
  if (!clientId) missing.push("SPOTIFY_CLIENT_ID");
  if (!clientSecret) missing.push("SPOTIFY_CLIENT_SECRET");
  if (!clientId || !clientSecret) return { ok: false, missing };
  return { ok: true, credentials: { clientId, clientSecret } };
}
