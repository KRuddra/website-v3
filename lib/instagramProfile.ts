import type { InstagramProfile } from "@/types/instagram";

/**
 * Instagram profile as shown in the phone. There is no API behind it: the counts
 * are hand-updated here, so edit them when they drift from the real profile.
 */
export const INSTAGRAM_PROFILE: InstagramProfile = {
  username: "ruddrak_",
  name: "Ruddra Kantaria",
  posts: 0,
  followers: 1109,
  following: 1038,
  bio: "uw cs",
  profileUrl: "https://www.instagram.com/ruddrak_/",
  isPrivate: true,
};
