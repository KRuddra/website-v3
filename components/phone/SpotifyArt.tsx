"use client";

import { useEffect, useState } from "react";
import { SPOTIFY } from "@/lib/phoneLayout";
import styles from "./phone.module.css";

interface SpotifyArtProps {
  /** Validated album art URL; undefined shows the placeholder fill only. */
  url: string | undefined;
}

/**
 * Album art with the placeholder fill always underneath. A new image is stacked
 * above the old one and fades in once loaded; the old one is removed after the
 * fade. A failed load drops the art, so the placeholder shows (never a broken icon).
 */
export function SpotifyArt({ url }: SpotifyArtProps) {
  const [shown, setShown] = useState<string | undefined>(undefined);
  const [loaded, setLoaded] = useState<string | undefined>(undefined);
  const [failedUrl, setFailedUrl] = useState<string | undefined>(undefined);

  // Once the pending image has loaded and faded in, it becomes the base image.
  useEffect(() => {
    if (url === undefined || loaded !== url || shown === url) return;
    const timer = window.setTimeout(() => setShown(url), SPOTIFY.fadeMs + 40);
    return () => window.clearTimeout(timer);
  }, [url, loaded, shown]);

  const usable = url !== undefined && failedUrl !== url;
  const base = usable ? shown : undefined;
  const pending = usable && url !== shown ? url : undefined;

  return (
    <>
      {base !== undefined && <ArtImage key={`base-${base}`} src={base} visible />}
      {pending !== undefined && (
        <ArtImage
          key={`pending-${pending}`}
          src={pending}
          visible={loaded === pending}
          onLoad={() => setLoaded(pending)}
          onError={() => setFailedUrl(pending)}
        />
      )}
    </>
  );
}

interface ArtImageProps {
  src: string;
  visible: boolean;
  onLoad?: () => void;
  onError?: () => void;
}

function ArtImage({ src, visible, onLoad, onError }: ArtImageProps) {
  return (
    // Plain <img>: a fixed 54px box fed by Spotify's CDN; next/image would proxy a third-party host.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={SPOTIFY.art.width}
      height={SPOTIFY.art.height}
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      className={styles.spotifyArtImg}
      data-visible={visible}
      onLoad={onLoad}
      onError={onError}
    />
  );
}
