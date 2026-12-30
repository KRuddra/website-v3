import type { CSSProperties } from "react";

interface PhoneIconProps {
  src: string;
  /** Empty string marks the image decorative. */
  alt: string;
  style: CSSProperties;
}

/**
 * Plain <img>: the icons are 48px/10px renders of 512px sources and next/image
 * would re-encode them to 32w/64w lossy variants, which softens the tiny sizes.
 */
export function PhoneIcon({ src, alt, style }: PhoneIconProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      aria-hidden={alt === "" ? true : undefined}
      draggable={false}
      style={{ position: "absolute", display: "block", objectFit: "cover", ...style }}
    />
  );
}
