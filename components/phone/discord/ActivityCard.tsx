"use client";

import { formatClock, spotifyProgress } from "@/lib/discordFormat";
import type { DiscordActivity, DiscordGame, DiscordSpotify } from "@/types/discord";
import { ControllerIcon } from "./DiscordIcons";
import { useLastDefined } from "./useLastDefined";
import { useNow } from "./useNow";
import styles from "./discord.module.css";

interface ActivityCardProps {
  activity: DiscordActivity | undefined;
  /** True only while the screen is fully open: the clock does not run during transitions. */
  ticking: boolean;
}

function hasClock(activity: DiscordActivity | undefined): boolean {
  if (!activity) return false;
  return activity.kind === "spotify" || activity.startedAt !== undefined;
}

function Art({ url, children }: { url: string | undefined; children?: React.ReactNode }) {
  return (
    <div className={styles.activityTile}>
      {url !== undefined ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" width={56} height={56} draggable={false} />
      ) : (
        children
      )}
    </div>
  );
}

function GameBody({ game, now }: { game: DiscordGame; now: number }) {
  return (
    <div className={styles.activityMedia}>
      <Art url={game.artUrl}>
        <span className={styles.controller}>
          <ControllerIcon />
        </span>
      </Art>
      <div className={styles.activityColumn}>
        <span className={styles.activityTitle}>{game.name}</span>
        {game.startedAt !== undefined && (
          <span className={styles.activityElapsed} aria-hidden="true">
            {formatClock(now - game.startedAt)} elapsed
          </span>
        )}
      </div>
    </div>
  );
}

function SpotifyBody({ track, now }: { track: DiscordSpotify; now: number }) {
  const progress = spotifyProgress(now, track.startMs, track.endMs);
  return (
    <div className={styles.activityMedia}>
      <Art url={track.artUrl} />
      <div className={styles.activityColumn}>
        <span className={styles.activityTitle}>{track.song}</span>
        <span className={styles.activityArtist}>{track.artist}</span>
        {/* Everything that changes every second is hidden from assistive technology. */}
        <div className={styles.progress} aria-hidden="true">
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
          </div>
          <div className={styles.progressTimes}>
            <span>{formatClock(Math.min(now, track.endMs) - track.startMs)}</span>
            <span>{formatClock(track.endMs - track.startMs)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * What he is playing or listening to, one fixed height for both. The wrapper stays
 * mounted and collapses with the grid trick, so arrival and departure never jump.
 */
export function ActivityCard({ activity, ticking }: ActivityCardProps) {
  const shown = useLastDefined(activity);
  const now = useNow(ticking && hasClock(activity));
  return (
    <div className={styles.activityWrap} data-state={activity ? "open" : "closed"} inert={!activity} aria-hidden={activity ? undefined : true}>
      <div className={styles.activityInner}>
        {shown && (
          <section className={styles.activityCard}>
            <h2 className={`${styles.label} ${styles.activityLabel}`}>
              {shown.kind === "spotify" ? "Listening to Spotify" : "Playing a game"}
            </h2>
            {shown.kind === "spotify" ? <SpotifyBody track={shown} now={now} /> : <GameBody game={shown} now={now} />}
          </section>
        )}
      </div>
    </div>
  );
}
