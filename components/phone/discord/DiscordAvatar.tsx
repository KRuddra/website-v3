"use client";

import { useEffect, useState } from "react";
import { avatarUrl } from "@/lib/lanyard";
import { isMobileOnly, showsPlatforms } from "@/lib/discordFormat";
import type { DiscordPresence, DiscordProfileStatic } from "@/types/discord";
import { report } from "../discordSession";
import styles from "./discord.module.css";

interface DiscordAvatarProps {
  profile: DiscordProfileStatic;
  presence: DiscordPresence;
}

/** The live avatar URL, only when it differs from the bundled copy. */
function liveAvatarUrl(profile: DiscordProfileStatic, presence: DiscordPresence): string | undefined {
  const { avatarHash } = presence;
  if (avatarHash === undefined || avatarHash === profile.avatarHash) return undefined;
  return avatarUrl(profile.userId, avatarHash);
}

/** Shows `initial`, then swaps to `live` once it has loaded, so the picture never flashes empty. */
function useSwappedSrc(initial: string, live: string | undefined): string {
  const [src, setSrc] = useState(initial);
  useEffect(() => {
    if (live === undefined || live === src) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setSrc(live);
    };
    image.onerror = () => report("avatar image failed to load, keeping the bundled one");
    image.src = live;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [live, src]);
  return src;
}

/** Avatar ring with the status dot cut out of its lower right. The dot is decoration: the status is also text. */
export function DiscordAvatar({ profile, presence }: DiscordAvatarProps) {
  const src = useSwappedSrc(profile.avatarSrc, liveAvatarUrl(profile, presence));
  const shape = showsPlatforms(presence.status) && isMobileOnly(presence.platforms) ? "phone" : "round";
  return (
    <div className={styles.avatarBox}>
      <div className={styles.avatarRing}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.avatarImage} src={src} alt={`Profile picture of ${profile.name}`} width={70} height={70} draggable={false} />
      </div>
      <span className={styles.cutout} data-shape={shape} aria-hidden="true" />
      <span className={styles.dot} data-status={presence.status} data-shape={shape} aria-hidden="true" />
    </div>
  );
}
