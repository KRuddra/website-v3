import type { DiscordProfileStatic } from "@/types/discord";

/** Public Discord user id: used for Lanyard and the profile link, never shown as text. */
export const DISCORD_USER_ID = "677534545045618708";

/**
 * Static Discord profile as shown in the phone. The handles under `connections`
 * are display names, not URLs, so none of them links out.
 */
export const DISCORD_PROFILE: DiscordProfileStatic = {
  name: "Chrome_",
  username: "chrome.0",
  userId: DISCORD_USER_ID,
  profileUrl: `https://discord.com/users/${DISCORD_USER_ID}`,
  bio: "Never lie to you, life ain't perfect, we just live it",
  memberSinceIso: "2020-02-13",
  memberSince: "Feb 13, 2020",
  avatarSrc: "/phone/discord/avatar.png",
  avatarHash: "b352a0c9307bd9cfa4fd7ecae2aef736",
  badges: ["hypesquad-balance"],
  connections: [
    { service: "spotify", name: "ruddrak_" },
    { service: "steam", name: "Chrome_" },
    { service: "youtube", name: "Chrome_" },
  ],
};
