import type { DiscordPlatforms, DiscordPresence, DiscordStatus } from "@/types/discord";

/** Display helpers for the Discord screen. Pure. */

const STATUS_LABELS: Record<Exclude<DiscordStatus, "unknown">, string> = {
  online: "Online",
  idle: "Idle",
  dnd: "Do Not Disturb",
  offline: "Offline",
};

/** Wording of a known status; undefined while it is unknown (loading or unreachable). */
export function statusLabel(status: DiscordStatus): string | undefined {
  return status === "unknown" ? undefined : STATUS_LABELS[status];
}

/** True when the platform glyphs should show: only for a status that is actually active. */
export function showsPlatforms(status: DiscordStatus): boolean {
  return status === "online" || status === "idle" || status === "dnd";
}

/** True when the only active client is the phone app. */
export function isMobileOnly(platforms: DiscordPlatforms): boolean {
  return platforms.mobile && !platforms.desktop && !platforms.web;
}

function platformPhrase(platforms: DiscordPlatforms): string | undefined {
  const names: string[] = [];
  if (platforms.desktop) names.push("desktop");
  if (platforms.web) names.push("web");
  if (platforms.mobile) names.push("mobile");
  if (names.length === 0) return undefined;
  return `on ${names.join(" and ")}`;
}

/** "Status: Do Not Disturb, on desktop"; undefined while the status is unknown. */
export function statusSrText(presence: DiscordPresence): string | undefined {
  const label = statusLabel(presence.status);
  if (label === undefined) return undefined;
  const phrase = showsPlatforms(presence.status) ? platformPhrase(presence.platforms) : undefined;
  return phrase ? `Status: ${label}, ${phrase}` : `Status: ${label}`;
}

/** `m:ss`, or `h:mm:ss` from one hour. Whole seconds, never negative. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  if (hours === 0) return `${minutes}:${seconds}`;
  return `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`;
}

/** Fraction of a song played, from 0 to 1. A zero-length song counts as played. */
export function spotifyProgress(now: number, startMs: number, endMs: number): number {
  const length = endMs - startMs;
  if (length <= 0) return 1;
  return Math.min(1, Math.max(0, (now - startMs) / length));
}
