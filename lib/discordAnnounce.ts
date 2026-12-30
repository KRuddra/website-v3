import { statusLabel } from "@/lib/discordFormat";
import type { DiscordActivity, DiscordPresence } from "@/types/discord";

/**
 * What a screen reader is told when presence changes (the live region's policy).
 * Announced: a status change, and a new activity starting. Never announced: the first
 * response, any change to or from `unknown`, an activity ending, progress, custom
 * status text or platform changes.
 */

export interface Announcement {
  /** e.g. "Chrome_ is now Idle". */
  status?: string;
  /** e.g. "Now listening to Song by Artist". */
  activity?: string;
  /** True when `activity` is a song, which is rate limited. */
  isSong: boolean;
}

function activityKey(activity: DiscordActivity | undefined): string | undefined {
  if (!activity) return undefined;
  return activity.kind === "spotify" ? `spotify:${activity.song}\n${activity.artist}` : `game:${activity.name}`;
}

function activityText(activity: DiscordActivity): string {
  if (activity.kind === "spotify") return `Now listening to ${activity.song} by ${activity.artist}`;
  return `Now playing ${activity.name}`;
}

/** The announcement for going from `prev` to `next`, or undefined when there is nothing to say. */
export function announcementFor(prev: DiscordPresence, next: DiscordPresence, name: string): Announcement | undefined {
  if (prev.status === "unknown" || next.status === "unknown") return undefined;
  const label = prev.status !== next.status ? statusLabel(next.status) : undefined;
  const started =
    next.activity && activityKey(next.activity) !== activityKey(prev.activity) ? next.activity : undefined;
  if (label === undefined && !started) return undefined;
  return {
    ...(label !== undefined ? { status: `${name} is now ${label}` } : {}),
    ...(started ? { activity: activityText(started) } : {}),
    isSong: started?.kind === "spotify",
  };
}

/** One message from the pieces collected in a window. */
export function joinAnnouncement(parts: readonly (string | undefined)[]): string {
  return parts.filter((p): p is string => p !== undefined).join(". ");
}
