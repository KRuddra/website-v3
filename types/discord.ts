/** Presence as the screen shows it. `unknown` is loading or unreachable: the status is not claimed. */
export type DiscordStatus = "online" | "idle" | "dnd" | "offline" | "unknown";

/** Badges the screen can draw. Only those derivable from `public_flags` are modelled. */
export type DiscordBadgeId = "hypesquad-balance";

export type DiscordConnectionService = "spotify" | "steam" | "youtube";

export interface DiscordPlatforms {
  desktop: boolean;
  mobile: boolean;
  web: boolean;
}

export interface DiscordCustomStatus {
  /** Unicode emoji, or the name of a custom emoji. */
  emojiName?: string;
  /** Present for a custom emoji; the image is `cdn.discordapp.com/emojis/{id}.png`. */
  emojiId?: string;
  text?: string;
}

/** A game being played. Only its name and start time: never its details or state text. */
export interface DiscordGame {
  kind: "game";
  name: string;
  /** Epoch ms. */
  startedAt?: number;
  /** Validated image URL (Discord CDN hosts only). */
  artUrl?: string;
}

export interface DiscordSpotify {
  kind: "spotify";
  song: string;
  /** Artists joined with ", ". */
  artist: string;
  /** Validated i.scdn.co URL. */
  artUrl?: string;
  /** Epoch ms. */
  startMs: number;
  endMs: number;
}

export type DiscordActivity = DiscordGame | DiscordSpotify;

/** What the UI needs from Lanyard. Unreachable is `status: "unknown"` with everything else absent. */
export interface DiscordPresence {
  status: DiscordStatus;
  platforms: DiscordPlatforms;
  customStatus?: DiscordCustomStatus;
  activity?: DiscordActivity;
  /** The user's current avatar hash, when it is a valid one. */
  avatarHash?: string;
  /** From `public_flags`. Meaningless while the status is `unknown`. */
  badges: DiscordBadgeId[];
  /** Epoch ms when this was received. */
  fetchedAt: number;
}

export interface DiscordConnection {
  service: DiscordConnectionService;
  /** Display name, not a URL: the handles are not verified links. */
  name: string;
}

/** Content that is not in any API. */
export interface DiscordProfileStatic {
  /** Display name (global name). */
  name: string;
  username: string;
  userId: string;
  profileUrl: string;
  bio: string;
  /** `<time datetime>` value and its display text. */
  memberSinceIso: string;
  memberSince: string;
  /** Same-origin avatar shown at first paint. */
  avatarSrc: string;
  /** Hash of that avatar: a different live hash is swapped in once it has loaded. */
  avatarHash: string;
  /** Shown while presence is unknown, so the row exists at first paint. */
  badges: DiscordBadgeId[];
  connections: DiscordConnection[];
}
