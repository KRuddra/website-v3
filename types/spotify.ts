export type NowPlayingStatus = "playing" | "last-played" | "unavailable";

export interface NowPlayingTrack {
  title: string;
  /** All credited artists, joined with ", ". */
  artist: string;
  albumArtUrl: string;
  trackUrl: string;
}

/** Response of GET /api/spotify/now-playing. `track` is absent (not null) when unavailable. */
export type NowPlayingResponse =
  | { status: "playing" | "last-played"; track: NowPlayingTrack }
  | { status: "unavailable" };
