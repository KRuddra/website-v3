import { sanitiseText } from "@/lib/sanitiseText";
import { DISCORD_FEATURES } from "@/lib/phoneLayout";
import type {
  DiscordActivity,
  DiscordBadgeId,
  DiscordCustomStatus,
  DiscordPlatforms,
  DiscordPresence,
  DiscordStatus,
} from "@/types/discord";

/**
 * Parsing and validation of Lanyard (https://github.com/Phineas/lanyard) presence,
 * which comes from outside the app, and the view the Discord screen shows of it.
 * Pure: no network, no DOM.
 */

export const LANYARD_REST_BASE = "https://api.lanyard.rest/v1/users";
export const LANYARD_SOCKET_URL = "wss://api.lanyard.rest/socket";

/** Longest song, artist, game name or status text kept, in characters as a reader counts them. */
export const MAX_TEXT_LENGTH = 200;
const MAX_EMOJI_NAME_LENGTH = 64;
const MAX_ACTIVITIES = 25;

const GAME_ART_HOSTS: readonly string[] = ["cdn.discordapp.com", "media.discordapp.net"];
const SPOTIFY_ART_HOSTS: readonly string[] = ["i.scdn.co"];
const SPOTIFY_ART_PATH = /^\/image\/[A-Za-z0-9_-]+$/;
const SNOWFLAKE = /^\d{1,25}$/;
const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/i;
/** Visible ASCII only: no whitespace, control characters or non-ASCII in a URL we put in src. */
const PLAIN_URL = /^[\x21-\x7e]+$/;

const STATUSES: readonly Exclude<DiscordStatus, "unknown">[] = ["online", "idle", "dnd", "offline"];

const ACTIVITY_PLAYING = 0;
const ACTIVITY_CUSTOM = 4;
const HYPESQUAD_BALANCE_FLAG = 256;

/** Thrown for a Lanyard payload that is not shaped as documented. */
export class LanyardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LanyardError";
  }
}

interface LanyardEmoji {
  name?: string;
  id?: string;
}

/** The two activity types the screen can use, validated. */
export interface LanyardActivity {
  type: number;
  name?: string;
  state?: string;
  emoji?: LanyardEmoji;
  /** Epoch ms. */
  startedAt?: number;
  artUrl?: string;
}

export interface LanyardSpotify {
  song: string;
  /** As Lanyard sends it: artists separated by "; ". */
  artist: string;
  artUrl?: string;
  startMs: number;
  endMs: number;
}

/** A validated Lanyard payload, rebuilt field by field. */
export interface LanyardData {
  status: Exclude<DiscordStatus, "unknown">;
  platforms: DiscordPlatforms;
  userId: string;
  avatarHash?: string;
  publicFlags: number;
  activities: LanyardActivity[];
  listeningToSpotify: boolean;
  spotify?: LanyardSpotify;
  /** Optional parts that were dropped for being malformed; the payload is still usable. */
  warnings: string[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** Cleaned text, or undefined when it is not a string, is empty or is too long. */
function cleanText(value: unknown, max = MAX_TEXT_LENGTH): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = sanitiseText(value);
  if (text === "" || codePointLength(text) > max) return undefined;
  return text;
}

function isEpochMs(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/** True only for an `https://` URL on one of `hosts`, with no credentials or port, and a path that matches. */
export function isAllowedImageUrl(value: unknown, hosts: readonly string[], path?: RegExp): value is string {
  if (typeof value !== "string" || !PLAIN_URL.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false; // not a URL at all; callers drop the image
  }
  if (url.protocol !== "https:" || !hosts.includes(url.hostname)) return false;
  if (url.username !== "" || url.password !== "" || url.port !== "") return false;
  return path ? path.test(url.pathname) : true;
}

function requireBoolean(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") throw new LanyardError(`${key} is not a boolean`);
  return value;
}

function parseStatus(value: unknown): Exclude<DiscordStatus, "unknown"> {
  const match = STATUSES.find((s) => s === value);
  if (!match) throw new LanyardError("discord_status is not online, idle, dnd or offline");
  return match;
}

function parseEmoji(value: unknown): LanyardEmoji | undefined {
  if (!isRecord(value)) return undefined;
  const name = cleanText(value.name, MAX_EMOJI_NAME_LENGTH);
  const id = typeof value.id === "string" && SNOWFLAKE.test(value.id) ? value.id : undefined;
  if (name === undefined && id === undefined) return undefined;
  return { ...(name !== undefined ? { name } : {}), ...(id !== undefined ? { id } : {}) };
}

/** Game art from `assets.large_image`: `mp:external/...` or an app asset, on Discord's own hosts only. */
function gameArtUrl(assets: unknown, applicationId: unknown): string | undefined {
  if (!isRecord(assets) || typeof assets.large_image !== "string") return undefined;
  const image = assets.large_image;
  let candidate: string | undefined;
  if (image.startsWith("mp:external/")) {
    candidate = `https://media.discordapp.net/${image.slice("mp:".length)}`;
  } else if (SNOWFLAKE.test(image) && typeof applicationId === "string" && SNOWFLAKE.test(applicationId)) {
    candidate = `https://cdn.discordapp.com/app-assets/${applicationId}/${image}.png`;
  } else if (image.startsWith("https://")) {
    candidate = image;
  }
  return isAllowedImageUrl(candidate, GAME_ART_HOSTS) ? candidate : undefined;
}

function startOf(timestamps: unknown): number | undefined {
  if (!isRecord(timestamps)) return undefined;
  return isEpochMs(timestamps.start) ? timestamps.start : undefined;
}

/** Undefined for types the screen does not use, and for a used type that is malformed (reported by the caller). */
function parseActivity(value: unknown): LanyardActivity | "malformed" | undefined {
  if (!isRecord(value) || typeof value.type !== "number") return "malformed";
  if (value.type === ACTIVITY_CUSTOM) {
    const state = cleanText(value.state);
    const emoji = parseEmoji(value.emoji);
    return { type: ACTIVITY_CUSTOM, ...(state !== undefined ? { state } : {}), ...(emoji ? { emoji } : {}) };
  }
  if (value.type !== ACTIVITY_PLAYING) return undefined;
  const name = cleanText(value.name);
  if (name === undefined) return "malformed";
  const startedAt = startOf(value.timestamps);
  const artUrl = gameArtUrl(value.assets, value.application_id);
  return {
    type: ACTIVITY_PLAYING,
    name,
    ...(startedAt !== undefined ? { startedAt } : {}),
    ...(artUrl !== undefined ? { artUrl } : {}),
  };
}

function parseActivities(value: unknown, warnings: string[]): LanyardActivity[] {
  if (!Array.isArray(value)) throw new LanyardError("activities is not an array");
  const out: LanyardActivity[] = [];
  for (const item of value.slice(0, MAX_ACTIVITIES)) {
    const parsed = parseActivity(item);
    if (parsed === "malformed") warnings.push("an activity is malformed and was dropped");
    else if (parsed) out.push(parsed);
  }
  return out;
}

function parseSpotify(value: unknown, warnings: string[]): LanyardSpotify | undefined {
  if (value === null || value === undefined) return undefined;
  if (!isRecord(value)) {
    warnings.push("spotify is not an object");
    return undefined;
  }
  const song = cleanText(value.song);
  const artist = cleanText(value.artist);
  const times = isRecord(value.timestamps) ? value.timestamps : undefined;
  const start = times?.start;
  const end = times?.end;
  if (song === undefined || artist === undefined || !isEpochMs(start) || !isEpochMs(end) || end <= start) {
    warnings.push("spotify is missing a song, an artist or valid times");
    return undefined;
  }
  const art = value.album_art_url;
  const artUrl = isAllowedImageUrl(art, SPOTIFY_ART_HOSTS, SPOTIFY_ART_PATH) ? art : undefined;
  if (art !== undefined && art !== null && artUrl === undefined) warnings.push("spotify art URL is not allowed");
  return { song, artist, startMs: start, endMs: end, ...(artUrl !== undefined ? { artUrl } : {}) };
}

function parseUser(value: unknown): { userId: string; avatarHash?: string; publicFlags: number } {
  if (!isRecord(value)) throw new LanyardError("discord_user is not an object");
  const { id, avatar, public_flags: flags } = value;
  if (typeof id !== "string" || !SNOWFLAKE.test(id)) throw new LanyardError("discord_user.id is not a valid id");
  const avatarHash = typeof avatar === "string" && AVATAR_HASH.test(avatar) ? avatar : undefined;
  const publicFlags = typeof flags === "number" && Number.isSafeInteger(flags) && flags >= 0 ? flags : 0;
  return { userId: id, publicFlags, ...(avatarHash !== undefined ? { avatarHash } : {}) };
}

/**
 * Validate the `data` object of a Lanyard response, or the `d` of a socket
 * INIT_STATE / PRESENCE_UPDATE event (same shape). Throws `LanyardError`.
 * The result is rebuilt field by field, so nothing unvalidated reaches the page.
 */
export function parseLanyardData(value: unknown): LanyardData {
  if (!isRecord(value)) throw new LanyardError("presence is not an object");
  const warnings: string[] = [];
  const user = parseUser(value.discord_user);
  const spotify = parseSpotify(value.spotify, warnings);
  return {
    status: parseStatus(value.discord_status),
    platforms: {
      desktop: requireBoolean(value, "active_on_discord_desktop"),
      mobile: requireBoolean(value, "active_on_discord_mobile"),
      web: requireBoolean(value, "active_on_discord_web"),
    },
    ...user,
    activities: parseActivities(value.activities, warnings),
    listeningToSpotify: value.listening_to_spotify === true,
    ...(spotify ? { spotify } : {}),
    warnings,
  };
}

/** Validate a REST response body: `{ success: true, data }`. Throws `LanyardError`. */
export function parseLanyardResponse(body: unknown): LanyardData {
  if (!isRecord(body)) throw new LanyardError("body is not an object");
  if (body.success !== true) throw new LanyardError("response is not a success");
  return parseLanyardData(body.data);
}

/** Badges derivable from `public_flags`. Only HypeSquad Balance is shown. */
export function badgesFromFlags(flags: number): DiscordBadgeId[] {
  return (flags & HYPESQUAD_BALANCE_FLAG) !== 0 ? ["hypesquad-balance"] : [];
}

/** CDN avatar URL. Always a still `png`, even for an animated (`a_`) hash. */
export function avatarUrl(userId: string, hash: string, size = 256): string {
  return `https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=${size}`;
}

/** Still image of a custom emoji. The id is a validated snowflake. */
export function customEmojiUrl(id: string): string {
  return `https://cdn.discordapp.com/emojis/${id}.png?size=32`;
}

/** "A; B" becomes "A, B". */
export function joinArtists(artist: string): string {
  return artist
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(", ");
}

function toCustomStatus(activities: readonly LanyardActivity[]): DiscordCustomStatus | undefined {
  const custom = activities.find((a) => a.type === ACTIVITY_CUSTOM);
  if (!custom) return undefined;
  const { state, emoji } = custom;
  if (state === undefined && emoji === undefined) return undefined;
  return {
    ...(emoji?.name !== undefined ? { emojiName: emoji.name } : {}),
    ...(emoji?.id !== undefined ? { emojiId: emoji.id } : {}),
    ...(state !== undefined ? { text: state } : {}),
  };
}

/** Spotify wins over a game. Only the game's name and start are kept, never its details or state. */
function toActivity(data: LanyardData): DiscordActivity | undefined {
  const { spotify } = data;
  if (data.listeningToSpotify && spotify) {
    return {
      kind: "spotify",
      song: spotify.song,
      artist: joinArtists(spotify.artist),
      startMs: spotify.startMs,
      endMs: spotify.endMs,
      ...(spotify.artUrl !== undefined ? { artUrl: spotify.artUrl } : {}),
    };
  }
  const game = data.activities.find((a) => a.type === ACTIVITY_PLAYING);
  if (!game || game.name === undefined) return undefined;
  return {
    kind: "game",
    name: game.name,
    ...(game.startedAt !== undefined ? { startedAt: game.startedAt } : {}),
    ...(game.artUrl !== undefined ? { artUrl: game.artUrl } : {}),
  };
}

/** The screen's view of a payload. Features that are switched off are not even held. */
export function toPresenceView(
  data: LanyardData,
  now: number,
  features: { customStatus: boolean; activity: boolean } = DISCORD_FEATURES,
): DiscordPresence {
  const customStatus = features.customStatus ? toCustomStatus(data.activities) : undefined;
  const activity = features.activity ? toActivity(data) : undefined;
  return {
    status: data.status,
    platforms: data.platforms,
    badges: badgesFromFlags(data.publicFlags),
    fetchedAt: now,
    ...(customStatus ? { customStatus } : {}),
    ...(activity ? { activity } : {}),
    ...(data.avatarHash !== undefined ? { avatarHash: data.avatarHash } : {}),
  };
}
