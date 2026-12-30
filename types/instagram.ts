/** Static Instagram profile as shown in the phone. Counts are numbers; the UI formats them. */
export interface InstagramProfile {
  username: string;
  name: string;
  posts: number;
  followers: number;
  following: number;
  bio: string;
  profileUrl: string;
  /** Shows the "This profile is private" notice instead of posts. */
  isPrivate: boolean;
}
