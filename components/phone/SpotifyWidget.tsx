"use client";

import type { CSSProperties } from "react";
import {
  isLive,
  joinArtists,
  spotifyAccessibleName,
  toSpotifyTrack,
} from "@/lib/nowPlayingState";
import {
  SPOTIFY,
  SPOTIFY_BG_MID,
  SPOTIFY_SLOT_ID,
  SPOTIFY_GRADIENT,
  WIDGET_SIZE,
  rectCenter,
  slotContentRect,
  slotLabelBaseline,
  slotRect,
  topForBaseline,
} from "@/lib/phoneLayout";
import type { GridSlot, SpotifyTrack } from "@/types/phone";
import { PhoneLabel } from "./PhoneLabel";
import { SpotifyArt } from "./SpotifyArt";
import { rectStyle } from "./rectStyle";
import { useNowPlaying } from "./useNowPlaying";
import styles from "./phone.module.css";

interface SpotifyWidgetProps {
  slot: GridSlot;
  /** Shown on the server and on the first client render, and whenever Spotify is unavailable. */
  placeholder: SpotifyTrack;
}

export function SpotifyWidget({ slot, placeholder }: SpotifyWidgetProps) {
  const track = toSpotifyTrack(useNowPlaying(), placeholder);
  const w = slotContentRect(slot);
  const block = slotRect(slot);
  const live = isLive(track);
  const name = spotifyAccessibleName(track);
  const fade = track.status !== "unavailable";

  return (
    <>
      <div
        // Live: the link below carries the name, so this copy is hidden from assistive tech.
        role={live ? undefined : "img"}
        aria-label={live ? undefined : name}
        aria-hidden={live ? true : undefined}
        data-placeholder={live ? undefined : "true"}
        style={{
          ...rectStyle(w),
          background: SPOTIFY_GRADIENT,
          borderRadius: WIDGET_SIZE.radius,
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,.10)",
          "--fade-ms": `${SPOTIFY.fadeMs}ms`,
        } as CSSProperties}
      >
        <div
          aria-hidden="true"
          className={styles.spotifyArt}
          style={{
            ...rectStyle({ x: SPOTIFY.art.x, y: SPOTIFY.art.y, width: SPOTIFY.art.width, height: SPOTIFY.art.height }),
            borderRadius: SPOTIFY.art.radius,
            background: `linear-gradient(135deg, #d8642a, ${SPOTIFY.artColor} 55%, #7d2c0a)`,
          }}
        >
          <SpotifyArt url={track.artUrl} />
        </div>
        <SpotifyLogo />
        <SpotifyControl paused={track.status === "playing"} />
        <SpotifyText key={`${track.status}|${track.title}|${joinArtists(track.artists)}`} track={track} fade={fade} />
      </div>
      <SpotifyHoverRegion live={live} url={track.url} name={name} block={block} widget={w} />
      <PhoneLabel centerX={rectCenter(w).x} baseline={slotLabelBaseline(slot)}>
        Spotify
      </PhoneLabel>
    </>
  );
}

interface HoverRegionProps {
  live: boolean;
  url: string | undefined;
  name: string;
  block: ReturnType<typeof slotRect>;
  widget: ReturnType<typeof slotContentRect>;
}

/**
 * The widget's hover region for the dimming layer, drawn here (not by TapTargets)
 * so that in the live states it can be the link itself and receive clicks.
 */
function SpotifyHoverRegion({ live, url, name, block, widget }: HoverRegionProps) {
  const vars = {
    ...rectStyle(block),
    "--ring-x": `${widget.x - block.x}px`,
    "--ring-y": `${widget.y - block.y}px`,
    "--ring-width": `${widget.width}px`,
    "--ring-height": `${widget.height}px`,
    "--ring-radius": `${WIDGET_SIZE.radius}px`,
  } as CSSProperties;
  if (!live || url === undefined) {
    return <span aria-hidden="true" className={styles.tap} data-tap-id={SPOTIFY_SLOT_ID} style={vars} />;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name}
      className={`${styles.tap} ${styles.tapLink}`}
      data-tap-id={SPOTIFY_SLOT_ID}
      style={vars}
    />
  );
}

function SpotifyLogo() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      style={{ position: "absolute", left: SPOTIFY.logo.x, top: SPOTIFY.logo.y, width: SPOTIFY.logo.size, height: SPOTIFY.logo.size }}
    >
      <circle cx="8" cy="8" r="8" fill="#fff" />
      <g fill="none" stroke={SPOTIFY_BG_MID} strokeLinecap="round">
        <path d="M3.8 5.7c2.6-.8 5.6-.6 8.2.9" strokeWidth="1.5" />
        <path d="M4.3 8c2.2-.6 4.6-.4 6.8.8" strokeWidth="1.2" />
        <path d="M4.8 10.1c1.8-.5 3.5-.3 5.1.5" strokeWidth="1" />
      </g>
    </svg>
  );
}

/** White circle with a pause glyph while playing, a play triangle otherwise. */
function SpotifyControl({ paused }: { paused: boolean }) {
  const { pause } = SPOTIFY;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${SPOTIFY.play.size} ${SPOTIFY.play.size}`}
      style={{ position: "absolute", left: SPOTIFY.play.x, top: SPOTIFY.play.y, width: SPOTIFY.play.size, height: SPOTIFY.play.size }}
    >
      <circle cx="15" cy="15" r="15" fill="#fff" />
      {paused ? (
        pause.xs.map((x) => (
          <rect key={x} x={x} y={pause.y} width={pause.barWidth} height={pause.barHeight} rx={pause.radius} fill={SPOTIFY_BG_MID} />
        ))
      ) : (
        <polygon points="11.3,10.5 18.8,15 11.3,19.5" fill={SPOTIFY_BG_MID} stroke={SPOTIFY_BG_MID} strokeWidth="3" strokeLinejoin="round" />
      )}
    </svg>
  );
}

/** Title (clamped) and artist (one line) in one block, so the artist follows however many lines the title takes. */
function SpotifyText({ track, fade }: { track: SpotifyTrack; fade: boolean }) {
  return (
    <div
      className={`${styles.spotifyText} ${fade ? styles.spotifyFade : ""}`}
      style={{
        left: SPOTIFY.textX,
        top: topForBaseline(SPOTIFY.titleBaseline, SPOTIFY.fontSize, SPOTIFY.lineHeight),
        width: SPOTIFY.textWidth,
        fontSize: SPOTIFY.fontSize,
        lineHeight: `${SPOTIFY.lineHeight}px`,
        letterSpacing: SPOTIFY.letterSpacing,
      }}
    >
      <div className={styles.spotifyTitle} style={{ WebkitLineClamp: SPOTIFY.maxTitleLines }}>
        {track.title}
      </div>
      <div className={styles.spotifyArtist}>{joinArtists(track.artists)}</div>
    </div>
  );
}
